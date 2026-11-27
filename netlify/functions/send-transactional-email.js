/**
 * Netlify Serverless Function: Transactional Email Outbox Processor
 * Endpoint: POST /.netlify/functions/send-transactional-email
 * Sends customer order confirmations, merchant alerts, and shipping updates.
 */

const { createClient } = require('@supabase/supabase-js');

exports.handler = async function (event, context) {
  // Can be invoked via background worker or administrative order trigger
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resendApiKey = process.env.RESEND_API_KEY;
  const sendgridApiKey = process.env.SENDGRID_API_KEY;

  if (!supabaseUrl || !serviceKey) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'pending_configuration',
        message: 'Supabase credentials not configured in Netlify environment variables.'
      })
    };
  }

  const supabase = createClient(supabaseUrl, serviceKey);

  try {
    // 1. Fetch pending outbox emails (limit 10 per batch to prevent timeout)
    const { data: pendingEmails, error: fetchErr } = await supabase
      .from('email_outbox')
      .select('*')
      .eq('delivery_status', 'pending')
      .lt('retry_count', 5)
      .limit(10);

    if (fetchErr) throw fetchErr;

    if (!pendingEmails || pendingEmails.length === 0) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Outbox queue is clear. No pending emails.' })
      };
    }

    const results = [];

    for (const msg of pendingEmails) {
      const payload = msg.payload || {};
      const subject = payload.subject || `Lisa Nicole Order Update #${payload.order_number || ''}`;
      const toEmail = msg.recipient_email;

      let emailHtml = '';
      if (msg.template_type === 'order_confirmation_customer') {
        emailHtml = `
          <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e0d8cf; border-radius: 8px;">
            <h2 style="color: #111111; letter-spacing: 1px;">LISA NICOLE NY</h2>
            <p>Thank you for your order, <strong>${payload.customer_name}</strong>!</p>
            <p>We have verified your payment and are carefully preparing your cosmetics order for packaging.</p>
            <div style="background: #fdfbf7; padding: 15px; border-radius: 6px; margin: 20px 0;">
              <strong>Order Ref:</strong> ${payload.order_number}<br>
              <strong>Delivery Destination:</strong> ${payload.shipping_address}<br>
              <strong>Payment Method:</strong> ${payload.payment_method}<br>
              <strong>Total Amount:</strong> ${payload.total_amount}
            </div>
            <p style="font-size: 13px; color: #666;">If you have any questions, reply to this email or call our studio at +1 (888) 275-1633.</p>
          </div>
        `;
      } else if (msg.template_type === 'order_notification_merchant') {
        emailHtml = `
          <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #d4a373; border-radius: 8px;">
            <h2 style="color: #111111;">NEW ORDER ALERT #${payload.order_number}</h2>
            <p><strong>Customer:</strong> ${payload.customer_name} (${payload.customer_email}, ${payload.customer_phone})</p>
            <p><strong>Shipping Address:</strong><br>${payload.shipping_address}</p>
            <p><strong>Total Paid:</strong> ${payload.total_amount} via ${payload.payment_method}</p>
            <div style="margin-top: 15px; padding: 10px; background: #f9f9f9;">
              <strong>Purchased Items:</strong><br>
              ${payload.order_summary}
            </div>
          </div>
        `;
      }

      // Check if email provider is configured
      if (resendApiKey) {
        // Dispatch via Resend API
        const emailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: 'Lisa Nicole NY <orders@lisanicoleny.com>',
            to: [toEmail],
            subject: subject,
            html: emailHtml
          })
        });

        if (emailRes.ok) {
          await supabase.from('email_outbox').update({
            delivery_status: 'delivered',
            sent_at: new Date().toISOString()
          }).eq('id', msg.id);

          results.push({ id: msg.id, status: 'delivered' });
        } else {
          const errText = await emailRes.text();
          await supabase.from('email_outbox').update({
            retry_count: msg.retry_count + 1,
            error_message: errText
          }).eq('id', msg.id);

          results.push({ id: msg.id, status: 'retry_queued', error: errText });
        }
      } else {
        // Log pending provider key
        results.push({
          id: msg.id,
          status: 'pending_provider_key',
          message: 'Email queued in outbox. Configure RESEND_API_KEY or SENDGRID_API_KEY in Netlify UI to enable active delivery.'
        });
      }
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: true, processed: results })
    };
  } catch (error) {
    console.error('Email Outbox Processor Error:', error);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: error.message })
    };
  }
};
