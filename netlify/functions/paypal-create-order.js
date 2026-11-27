/**
 * Netlify Serverless Function: Authoritative PayPal Order Creation
 * Endpoint: POST /.netlify/functions/paypal-create-order
 */

const AUTHORITATIVE_CATALOG = {
  'candy-apple-lip-liner': { name: 'Candy Apple Lip Liner', price_cents: 700 },
  'honey-love-lip-liner': { name: 'Honey Love Lip Liner', price_cents: 700 },
  'narcissist-lip-liner': { name: 'Narcissist Lip Liner', price_cents: 700 },
  'cupids-bow-lip-liner': { name: 'Cupids Bow Lip Liner', price_cents: 700 },
  'chestnut-lip-liner': { name: 'Chestnut Lip Liner', price_cents: 700 },
  'strawberry-rose': { name: 'Strawberry Rose Lip Gloss', price_cents: 700 },
  'maple': { name: 'Maple Lip Gloss', price_cents: 700 },
  'caramel': { name: 'Caramel Lip Gloss', price_cents: 700 },
  'ruby-red': { name: 'Ruby Red Lipstick', price_cents: 700 },
  'sand': { name: 'Sand Lipstick', price_cents: 700 },
  'lilac': { name: 'Lilac Lipstick', price_cents: 700 },
  'scarlet': { name: 'Scarlet Lipstick', price_cents: 700 },
  'unbutton': { name: 'Unbutton Lipstick', price_cents: 700 },
  'lip-oils': { name: 'Lip Oils Collection', price_cents: 700 },
  'berry-sweet': { name: 'Berry Sweet Lip Gloss', price_cents: 700 },
  'roxanne': { name: 'Roxanne Lip Gloss', price_cents: 700 },
  'pink-satin': { name: 'Pink Satin Lip Gloss', price_cents: 700 },
  'frost': { name: 'Frost Lip Gloss', price_cents: 700 },
  'glosses-lipsticks-oil-set': { name: 'Glosses & Lipsticks & Lip Oil Set', price_cents: 700 },
  'ultimate-lip-liners': { name: 'Ultimate Lip Liners Collection', price_cents: 700 },
  'cupids-bow-lip-liner-2': { name: 'Cupids Bow - Lip Liner', price_cents: 700 },
  'ultimate-lip-liner-narcissist': { name: 'Ultimate Lip Liner Narcissist', price_cents: 700 },
  'ultimate-lip-liner': { name: 'Ultimate Lip Liner', price_cents: 700 },
  'glass-slippers-lip-oils': { name: 'Glass Slippers - Lip Oils', price_cents: 700 }
};

async function getPayPalAccessToken(clientId, clientSecret, isSandbox) {
  const host = isSandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const res = await fetch(`${host}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`PayPal OAuth token failure: ${data.error_description || data.error || 'Authentication failed'}`);
  }
  return { token: data.access_token, host };
}

exports.handler = async function (event, context) {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Method Not Allowed' })
    };
  }

  try {
    const clientId = process.env.PAYPAL_CLIENT_ID;
    const clientSecret = process.env.PAYPAL_CLIENT_SECRET;
    const isSandbox = process.env.PAYPAL_ENVIRONMENT === 'sandbox';
    const deployContext = process.env.CONTEXT || 'development';
    const isProduction = deployContext === 'production';

    // Strict credential existence check
    if (!clientId || !clientSecret) {
      return {
        statusCode: 503,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'PayPal credentials are not configured in this deployment environment. Set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in Netlify settings.'
        })
      };
    }

    // Strict environment consistency check
    if (!isProduction && !isSandbox) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'Security Mismatch: Live PayPal environment detected in non-production deployment context. Staging requires PAYPAL_ENVIRONMENT=sandbox.'
        })
      };
    }

    if (isProduction && isSandbox) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'Configuration Mismatch: PayPal Sandbox environment detected in production deployment context. Production requires PAYPAL_ENVIRONMENT=production.'
        })
      };
    }

    const payload = JSON.parse(event.body || '{}');
    const { items, customer } = payload;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Cart is empty.' })
      };
    }

    // Authoritative Server-Side Price Calculation
    let calculatedSubtotalCents = 0;
    const paypalPurchaseItems = [];

    for (const item of items) {
      const verifiedProduct = AUTHORITATIVE_CATALOG[item.id];
      if (!verifiedProduct) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: `Invalid item: ${item.id}` })
        };
      }
      const qty = parseInt(item.quantity, 10) || 1;
      calculatedSubtotalCents += verifiedProduct.price_cents * qty;

      paypalPurchaseItems.push({
        name: `${verifiedProduct.name} (${item.shadeName || 'Default'})`.substring(0, 127),
        unit_amount: {
          currency_code: 'USD',
          value: (verifiedProduct.price_cents / 100).toFixed(2)
        },
        quantity: qty.toString()
      });
    }

    // Proposed shipping rules (awaiting Lisa's confirmation)
    const shippingCents = calculatedSubtotalCents >= 5000 ? 0 : 500;
    const totalCents = calculatedSubtotalCents + shippingCents;
    const orderPrefix = isProduction ? 'LISA-' : 'TEST-';
    const internalInvoiceId = orderPrefix + Math.floor(100000 + Math.random() * 900000);

    const { token, host } = await getPayPalAccessToken(clientId, clientSecret, isSandbox);

    const orderRes = await fetch(`${host}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{
          custom_id: internalInvoiceId,
          invoice_id: internalInvoiceId,
          description: isProduction ? 'Lisa Nicole Storefront Purchase' : 'Lisa Nicole [SANDBOX TEST ORDER]',
          amount: {
            currency_code: 'USD',
            value: (totalCents / 100).toFixed(2),
            breakdown: {
              item_total: { currency_code: 'USD', value: (calculatedSubtotalCents / 100).toFixed(2) },
              shipping: { currency_code: 'USD', value: (shippingCents / 100).toFixed(2) }
            }
          },
          items: paypalPurchaseItems
        }]
      })
    });

    const orderData = await orderRes.json();
    if (!orderRes.ok) {
      throw new Error(`PayPal Order Creation failed: ${orderData.message || JSON.stringify(orderData)}`);
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderID: orderData.id,
        internalRef: internalInvoiceId,
        isTestMode: isSandbox
      })
    };
  } catch (err) {
    console.error('PayPal Order Create Error:', err);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message || 'Internal error creating PayPal order.' })
    };
  }
};
