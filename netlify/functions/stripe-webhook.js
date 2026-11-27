/**
 * Netlify Serverless Function: Stripe Signed Webhook Handler
 * Endpoint: POST /.netlify/functions/stripe-webhook
 */

const { createClient } = require('@supabase/supabase-js');
const { validateRuntimeEnvironment } = require('./_shared/context-guard');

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
  const sig = event.headers && (event.headers['stripe-signature'] || event.headers['Stripe-Signature']);

  if (!sig) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing stripe-signature header.' })
    };
  }

  let stripeEvent;
  try {
    stripeEvent = stripe.webhooks.constructEvent(event.body, sig, webhookSecret);
  } catch (err) {
    console.error('Stripe Webhook signature verification failed:', err.message);
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: `Webhook Error: ${err.message}` })
    };
  }

  const eventId = stripeEvent.id;
  const eventType = stripeEvent.type;
  console.log(`Processing verified Stripe webhook (${guard.resolvedEnv}): ${eventType} (${eventId})`);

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
    body: JSON.stringify({ received: true, resolvedEnv: guard.resolvedEnv })
  };
};
