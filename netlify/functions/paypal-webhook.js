/**
 * Netlify Serverless Function: PayPal Webhook Verification Handler
 * Endpoint: POST /.netlify/functions/paypal-webhook
 */

const { createClient } = require('@supabase/supabase-js');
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
    throw new Error('PayPal OAuth failed during webhook verification');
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

  // Fail closed BEFORE webhook verification or Supabase queries
  const guard = validateRuntimeEnvironment({
    requirePayPal: true,
    requirePayPalWebhook: true,
    requireSupabase: true
  });
  if (!guard.ok) {
    return {
      statusCode: guard.statusCode,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: guard.error })
    };
  }

  const body = JSON.parse(event.body || '{}');

  try {
    const { token, host } = await getPayPalAccessToken(
      process.env.PAYPAL_CLIENT_ID,
      process.env.PAYPAL_CLIENT_SECRET,
      guard.isSandbox
    );

    const verifyRes = await fetch(`${host}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        transmission_id: event.headers['paypal-transmission-id'],
        transmission_time: event.headers['paypal-transmission-time'],
        cert_url: event.headers['paypal-cert-url'],
        auth_algo: event.headers['paypal-auth-algo'],
        transmission_sig: event.headers['paypal-transmission-sig'],
        webhook_id: process.env.PAYPAL_WEBHOOK_ID,
        webhook_event: body
      })
    });

    const verifyData = await verifyRes.json();
    if (verifyData.verification_status !== 'SUCCESS') {
      console.error('PayPal Webhook verification failed:', verifyData);
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'PayPal webhook signature verification failed.' })
      };
    }

    const eventId = body.id;
    const eventType = body.event_type;
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

    const { data: existing } = await supabase
      .from('payment_events')
      .select('id')
      .eq('provider', 'paypal')
      .eq('event_id', eventId)
      .single();

    if (existing) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ received: true, duplicate: true })
      };
    }

    await supabase.from('payment_events').insert({
      provider: 'paypal',
      event_id: eventId,
      event_type: eventType,
      payload: body,
      processed_status: 'processed'
    });

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'success', resolvedEnv: guard.resolvedEnv })
    };
  } catch (err) {
    console.error('PayPal Webhook Handler Error:', err);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message || 'Internal error handling PayPal webhook.' })
    };
  }
};
