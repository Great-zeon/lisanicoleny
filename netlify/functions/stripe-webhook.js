/**
 * Netlify Serverless Function: Stripe Signed Webhook Handler
 * Endpoint: POST /.netlify/functions/stripe-webhook
 *
 * Security validation layers:
 *   1. Validate deploy context & Stripe secret key alignment (guard.isProduction).
 *   2. Require endpoint-specific STRIPE_WEBHOOK_SECRET (no prefix assumption).
 *   3. Cryptographically verify signature against exact raw request body bytes.
 *   4. Enforce verified stripeEvent.livemode === guard.isProduction so test-mode
 *      events never touch production and live-mode events never touch staging.
 */

const { createClient } = require('@supabase/supabase-js');
const { validateRuntimeEnvironment } = require('./_shared/context-guard');

function getHeader(headers, name) {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return headers[k];
  }
  return '';
}

exports.handler = async function (event, context) {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Method Not Allowed' })
    };
  }

  // Fail closed BEFORE verifying webhook or opening Supabase connection
  const guard = validateRuntimeEnvironment({
    requireStripe: true,
    requireStripeWebhook: true,
    requireSupabase: true
  });
  if (!guard.ok) {
    return {
      statusCode: guard.statusCode,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: guard.error })
    };
  }

  const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const sig = getHeader(event.headers, 'stripe-signature');

  if (!sig) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing stripe-signature header.' })
    };
  }

  // Preserve exact raw body when Lambda delivers base64-encoded request body
  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : (event.body || '');

  let stripeEvent;
  try {
    stripeEvent = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err) {
    console.error('Stripe Webhook signature verification failed:', err.message);
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: `Webhook Error: ${err.message}` })
    };
  }

  // Authoritative livemode check against deployment environment
  if (typeof stripeEvent.livemode !== 'boolean') {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Rejected Stripe webhook: verified event missing boolean livemode attribute.' })
    };
  }

  const expectedLivemode = guard.isProduction === true;
  if (stripeEvent.livemode !== expectedLivemode) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        error: `Environment Mismatch: Stripe event livemode=${stripeEvent.livemode} rejected in ${guard.resolvedEnv} context (expected livemode=${expectedLivemode}).`
      })
    };
  }

  const eventId = stripeEvent.id;
  const eventType = stripeEvent.type;
  console.log(`Processing verified Stripe webhook (${guard.resolvedEnv}, livemode=${stripeEvent.livemode}): ${eventType} (${eventId})`);

  if (eventType === 'checkout.session.completed') {
    const session = stripeEvent.data.object;
    const orderNumber = session.metadata && session.metadata.order_number;

    if (!orderNumber) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ received: true, note: 'No order_number in session metadata' })
      };
    }

    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

    // 1. Idempotency Check in payment_events
    const { data: existingEvent } = await supabase
      .from('payment_events')
      .select('id')
      .eq('provider', 'stripe')
      .eq('event_id', eventId)
      .single();

    if (existingEvent) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ received: true, duplicate: true })
      };
    }

    await supabase.from('payment_events').insert({
      provider: 'stripe',
      event_id: eventId,
      event_type: eventType,
      payload: session,
      processed_status: 'processed'
    });

    // 2. Authoritatively mark order payment_status as 'paid'
    await supabase
      .from('orders')
      .update({
        payment_status: 'paid',
        fulfilment_status: 'processing',
        is_test_order: !guard.isProduction || (session.metadata && session.metadata.is_test_order === 'true')
      })
      .eq('order_number', orderNumber);

    // 3. Finalize atomic inventory deduction (preserves paid state on late-payment conflict)
    const { data: orderRecord } = await supabase
      .from('orders')
      .select('id')
      .eq('order_number', orderNumber)
      .single();

    if (orderRecord) {
      const { data: finalizeResult, error: finalizeError } = await supabase.rpc(
        'finalize_inventory_deduction',
        { p_order_id: orderRecord.id }
      );

      if (finalizeError) {
        console.error('Error executing finalize_inventory_deduction:', finalizeError);
      }

      const hasStockConflict = finalizeResult && finalizeResult.status === 'conflict_insufficient_stock';
      const isTestOrder = !guard.isProduction || (session.metadata && session.metadata.is_test_order === 'true');

      if (!hasStockConflict) {
        await supabase.from('notifications').insert({
          type: isTestOrder ? 'system_alert' : 'new_order',
          title: isTestOrder ? `[SANDBOX TEST] Order #${orderNumber}` : `New Verified Order #${orderNumber}`,
          message: `Stripe payment completed for $${((session.amount_total || 0) / 100).toFixed(2)} USD`,
          related_entity_id: orderRecord.id
        });
      }
    }
  }

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      received: true,
      resolvedEnv: guard.resolvedEnv,
      livemode: stripeEvent.livemode
    })
  };
};
