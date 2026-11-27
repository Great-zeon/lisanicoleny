/**
 * Netlify Serverless Function: Create Authoritative Stripe Checkout Session
 * Endpoint: POST /.netlify/functions/create-stripe-checkout
 */

const { createClient } = require('@supabase/supabase-js');

// Authoritative catalog prices in minor currency units (cents)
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
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      return {
        statusCode: 503,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'Stripe payments are not configured in this deployment environment. Set STRIPE_SECRET_KEY in Netlify settings.'
        })
      };
    }

    const deployContext = process.env.CONTEXT || 'development';
    const isProduction = deployContext === 'production';
    const isTestKey = stripeKey.startsWith('sk_test_');
    const isLiveKey = stripeKey.startsWith('sk_live_');

    // Strict Environment Boundary Enforcement
    if (!isProduction && isLiveKey) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'Security Mismatch: Live Stripe secret key detected in non-production deployment context. Staging requires sk_test_ keys.'
        })
      };
    }

    if (isProduction && isTestKey) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          error: 'Configuration Mismatch: Stripe Test key detected in production deployment context. Production requires sk_live_ keys.'
        })
      };
    }

    const stripe = require('stripe')(stripeKey);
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

    // Proposed Shipping Rules (Awaiting Lisa Nicole's formal business confirmation)
    // Default threshold: $50.00 free shipping, otherwise $5.00 standard shipping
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

    // Order Number Identification
    const orderPrefix = isProduction ? 'LISA-' : 'TEST-';
    const orderNumber = orderPrefix + Math.floor(100000 + Math.random() * 900000);
    const siteUrl = process.env.URL || (isProduction ? 'https://lisanicoleny.com' : 'https://staging.lisanicoleny.com');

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
        customer_phone: customer.phone || '',
        customer_address: customer.address,
        is_test_order: isProduction ? 'false' : 'true',
        deploy_context: deployContext
      }
    });

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: true,
        sessionId: session.id,
        url: session.url,
        orderNumber: orderNumber,
        isTestOrder: !isProduction
      })
    };
  } catch (error) {
    console.error('Stripe Checkout Error:', error);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: error.message || 'Internal server error processing Stripe checkout.' })
    };
  }
};
