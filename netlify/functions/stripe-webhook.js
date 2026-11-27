/**
 * Netlify Serverless Function: Stripe Signed Webhook Handler
 * Endpoint: POST /.netlify/functions/stripe-webhook
 */

const { createClient } = require('@supabase/supabase-js');

exports.handler = async function (event, context) {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Method Not Allowed' })
    };
  }

  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeKey || !webhookSecret) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Stripe webhook secrets are not configured in this environment.' })
    };
  }

  const stripe = require('stripe')(stripeKey);
  const sig = event.headers['stripe-signature'];

  if (!sig) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing stripe-signature header.' })
    };
  }

  let stripeEvent;

  try {
    // Cryptographically verify webhook signature against raw unparsed body
    stripeEvent = stripe.webhooks.constructEvent(event.body, sig, webhookSecret);
  } catch (err) {
    console.error('Stripe Webhook signature verification failed:', err.message);
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: `Webhook Error: ${err.message}` })
    };
  }

  // Idempotency & Event Processing
  const eventId = stripeEvent.id;
  const eventType = stripeEvent.type;

  console.log(`Processing verified Stripe webhook event: ${eventType} (${eventId})`);

  if (eventType === 'checkout.session.completed') {
    const session = stripeEvent.data.object;
    const orderNumber = session.metadata?.order_number;

    if (!orderNumber) {
      console.warn('Webhook received checkout session without order_number metadata.');
      return { statusCode: 200, body: JSON.stringify({ received: true, note: 'No order_number' }) };
    }

    // Connect to Supabase if configured with Service Role Key
    if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

      // 1. Idempotency Check in payment_events
      const { data: existingEvent } = await supabase
        .from('payment_events')
        .select('id')
        .eq('provider', 'stripe')
        .eq('event_id', eventId)
        .single();

      if (existingEvent) {
        console.log(`Event ${eventId} already processed. Returning 200 OK.`);
        return {
          statusCode: 200,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ received: true, duplicate: true })
        };
      }

      // Record event
      await supabase.from('payment_events').insert({
        provider: 'stripe',
        event_id: eventId,
        event_type: eventType,
        payload: session,
        processed_status: 'processed'
      });

      // 2. Authoritatively record payment as 'paid'
      await supabase
        .from('orders')
        .update({
          payment_status: 'paid',
          fulfilment_status: 'processing'
        })
        .eq('order_number', orderNumber);

      // 3. Finalize stock deduction via stored procedure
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

        // 4. Create in-dashboard notification
        const isTestOrder = session.metadata?.is_test_order === 'true';
        const noticeTitle = isTestOrder
          ? `[SANDBOX TEST] Order #${orderNumber}`
          : `New Verified Order #${orderNumber}`;

        await supabase.from('notifications').insert({
          type: isTestOrder ? 'system_alert' : 'new_order',
          title: noticeTitle,
          message: `Stripe payment completed for $${(session.amount_total / 100).toFixed(2)} USD`,
          related_entity_id: orderRecord.id
        });
      }
    }
  }

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ received: true })
  };
};
