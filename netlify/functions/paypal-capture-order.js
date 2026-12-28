const { checkoutUnavailable, sandboxQuote } = require('./_shared/checkout-availability');
/**
 * Netlify Serverless Function: Authoritative PayPal Order Capture
 * Endpoint: POST /.netlify/functions/paypal-capture-order
 */

const { validateRuntimeEnvironment } = require('./_shared/context-guard');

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
    throw new Error(`PayPal OAuth failure: ${data.error_description || data.error || 'Authentication failed'}`);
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

  // Fail closed BEFORE PayPal capture or DB operations
  const guard = validateRuntimeEnvironment({
    requirePayPal: true,
    requireSupabase: true
  });
  if (!guard.ok) return checkoutUnavailable(guard.statusCode);

  if (!sandboxQuote(guard, 0)) return checkoutUnavailable();

  try {
    const { orderID } = JSON.parse(event.body || '{}');
    if (!orderID) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'orderID is required' })
      };
    }

    const { token, host } = await getPayPalAccessToken(
      process.env.PAYPAL_CLIENT_ID,
      process.env.PAYPAL_CLIENT_SECRET,
      guard.isSandbox
    );

    const captureRes = await fetch(`${host}/v2/checkout/orders/${orderID}/capture`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    const captureData = await captureRes.json();

    if (captureData.status === 'COMPLETED') {
      const capture = captureData.purchase_units?.[0]?.payments?.captures?.[0];
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: true,
          status: 'COMPLETED',
          captureId: capture ? capture.id : captureData.id,
          payerName: `${captureData.payer?.name?.given_name || ''} ${captureData.payer?.name?.surname || ''}`.trim(),
          payerEmail: captureData.payer?.email_address,
          isSandbox: guard.isSandbox,
          resolvedEnv: guard.resolvedEnv
        })
      };
    } else {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: false,
          status: captureData.status,
          details: captureData
        })
      };
    }
  } catch (err) {
    console.error('PayPal Capture Error:', err);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message || 'Internal PayPal capture error.' })
    };
  }
};
