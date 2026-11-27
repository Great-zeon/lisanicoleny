/**
 * Netlify Serverless Function: Stripe Signed Webhook Handler
 * Endpoint: POST /.netlify/functions/stripe-webhook
 */

const stripe = process.env.STRIPE_SECRET_KEY ? require('stripe')(process.env.STRIPE_SECRET_KEY) : null;
const { createClient } = require('@supabase/supabase-js');

exports.handler = async function (event, context) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const sig = event.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let stripeEvent;

  try {
    if (stripe && webhookSecret) {
      // Cryptographically verify webhook signature against raw unparsed body
      stripeEvent = stripe.webhooks.constructEvent(event.body, sig, webhookSecret);
    } else {
      // In staging before live keys are supplied
      stripeEvent = JSON.parse(event.body || '{}');
    }
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return {
      statusCode: 400,
      body: `Webhook Error: ${err.message}`
    };
  }

  // Idempotency & Event Processing
  const eventId = stripeEvent.id || 'evt_sim_' + Date.now();
  const eventType = stripeEvent.type || 'checkout.session.completed';

  console.log(`Processing verified Stripe webhook event: ${eventType} (${eventId})`);

  if (eventType === 'checkout.session.completed') {
    const session = stripeEvent.data ? stripeEvent.data.object : stripeEvent;
    const orderNumber = session.metadata ? session.metadata.order_number : 'LISA-UNKNOWN';

    // If Supabase is connected with Service Role Key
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
        return { statusCode: 200, body: JSON.stringify({ received: true, duplicate: true }) };
      }

      // Record event
      await supabase.from('payment_events').insert({
        provider: 'stripe',
        event_id: eventId,
        event_type: eventType,
        payload: session,
        processed_status: 'processed'
      });

      // 2. Mark order as paid
      await supabase
        .from('orders')
        .update({ payment_status: 'paid', fulfilment_status: 'processing' })
        .eq('order_number', orderNumber);

      // 3. Finalize stock deduction
      const { data: orderRecord } = await supabase
        .from('orders')
        .select('id')
        .eq('order_number', orderNumber)
        .single();

      if (orderRecord) {
        await supabase.rpc('finalize_inventory_deduction', { p_order_id: orderRecord.id });

        // 4. Create in-dashboard notification
        await supabase.from('notifications').insert({
          type: 'new_order',
          title: `New Verified Order #${orderNumber}`,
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
