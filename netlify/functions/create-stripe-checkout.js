/**
 * Netlify Serverless Function: Create Authoritative Stripe Checkout Session
 * Endpoint: POST /.netlify/functions/create-stripe-checkout
 */

const stripe = process.env.STRIPE_SECRET_KEY ? require('stripe')(process.env.STRIPE_SECRET_KEY) : null;
const { createClient } = require('@supabase/supabase-js');

// Fallback authoritative catalog prices in minor currency units (cents)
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

exports.handler = async function (event, context) {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Method Not Allowed' })
    };
  }

  try {
    const payload = JSON.parse(event.body || '{}');
    const { items, customer } = payload;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Cart is empty. Please add products.' })
      };
    }

    if (!customer || !customer.name || !customer.email || !customer.address) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Valid customer name, email, and delivery address are required.' })
      };
    }

    // Authoritative Server-Side Price Calculation & Line Item Construction
    let calculatedSubtotalCents = 0;
    const stripeLineItems = [];

    for (const item of items) {
      const verifiedProduct = AUTHORITATIVE_CATALOG[item.id];
      if (!verifiedProduct) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: `Invalid product in cart: ${item.id}` })
        };
      }

      const qty = parseInt(item.quantity, 10);
      if (isNaN(qty) || qty <= 0) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: `Invalid quantity for ${verifiedProduct.name}` })
        };
      }

      calculatedSubtotalCents += verifiedProduct.price_cents * qty;

      stripeLineItems.push({
        price_data: {
          currency: 'usd',
          product_data: {
            name: `${verifiedProduct.name} (${item.shadeName || 'Default'})`,
            images: item.image ? [item.image.startsWith('http') ? item.image : `https://lisanicoleny.com/${item.image.replace(/^\.\.\//, '')}`] : []
          },
          unit_amount: verifiedProduct.price_cents
        },
        quantity: qty
      });
    }

    // Shipping rules: Free shipping if >= $50.00 (5000 cents), otherwise $5.00 (500 cents)
    const isFreeShipping = calculatedSubtotalCents >= 5000;
    if (!isFreeShipping) {
      stripeLineItems.push({
        price_data: {
          currency: 'usd',
          product_data: {
            name: 'Standard Regional Shipping (Charlotte, Atlanta, Long Island & NYC)'
          },
          unit_amount: 500
        },
        quantity: 1
      });
    }

    const orderNumber = 'LISA-' + Math.floor(100000 + Math.random() * 900000);
    const siteUrl = process.env.URL || 'https://lisanicoleny.com';

    // If Stripe is configured with live or test keys
    if (stripe) {
      const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        customer_email: customer.email,
        line_items: stripeLineItems,
        mode: 'payment',
        success_url: `${siteUrl}/shop.html?order_success=true&order_ref=${orderNumber}`,
        cancel_url: `${siteUrl}/shop.html?order_cancelled=true`,
        metadata: {
          order_number: orderNumber,
          customer_name: customer.name,
          customer_phone: customer.phone,
          customer_address: customer.address
        }
      });

      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: true,
          sessionId: session.id,
          url: session.url,
          orderNumber: orderNumber
        })
      };
    } else {
      // In staging/offline simulation mode before live keys are supplied in Netlify UI
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          success: true,
          mode: 'staging_simulation',
          orderNumber: orderNumber,
          calculated_subtotal: `$${(calculatedSubtotalCents / 100).toFixed(2)} USD`,
          shipping: isFreeShipping ? '$0.00 (Free Shipping)' : '$5.00',
          message: 'Stripe backend verified authoritative prices. Connect STRIPE_SECRET_KEY in Netlify UI for live card redirection.'
        })
      };
    }
  } catch (error) {
    console.error('Stripe Checkout Error:', error);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: error.message || 'Internal server error processing checkout.' })
    };
  }
};
