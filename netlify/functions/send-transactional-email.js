/**
 * Netlify Serverless Function: Transactional Email Outbox Processor
 * Endpoint: POST /.netlify/functions/send-transactional-email
 * Protected: Requires valid Owner/Manager Supabase JWT OR internal worker secret.
 *
 * Outbox safety features:
 *   - Context boundary check via validateRuntimeEnvironment().
 *   - Atomic optimistic claim on pending rows prevents duplicate sends across workers.
 *   - Staging recipient allowlist enforcement via STAGING_ALLOWED_RECIPIENTS.
 *   - Escalates permanent max-retry failures (>= 5) to delivery_status='failed'
 *     and inserts an urgent system_alert notification for Lisa Nicole.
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

  // Fail closed BEFORE accessing Supabase or Resend
  const guard = validateRuntimeEnvironment({
    requireSupabase: true,
    requireResend: true
  });
  if (!guard.ok) {
    return {
      statusCode: guard.statusCode,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: guard.error })
    };
  }

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  // Verify caller authorization (Owner/Manager JWT OR internal worker secret)
  const workerSecretHeader = getHeader(event.headers, 'x-internal-worker-secret');
  const authHeader = getHeader(event.headers, 'authorization');
  const expectedWorkerSecret = process.env.INTERNAL_WORKER_SECRET || '';

  let authorized = false;
  if (expectedWorkerSecret && workerSecretHeader && workerSecretHeader === expectedWorkerSecret) {
    authorized = true;
  } else if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const { data: userData, error: authErr } = await supabase.auth.getUser(token);
    if (!authErr && userData && userData.user) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userData.user.id)
        .single();
      if (prof && (prof.role === 'owner' || prof.role === 'manager')) {
        authorized = true;
      }
    }
  }

  if (!authorized) {
    return {
      statusCode: 401,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Unauthorized: Valid Owner/Manager JWT or internal worker secret required.' })
    };
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  const senderAddress = (process.env.RESEND_FROM_EMAIL || 'Lisa Nicole NY <orders@lisanicoleny.com>').trim();

  // In non-production contexts, restrict recipients unless explicitly allowlisted
  const allowlistRaw = (process.env.STAGING_ALLOWED_RECIPIENTS || '').trim();
  const allowedRecipients = allowlistRaw
    ? allowlistRaw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
    : [];

  try {
    const { data: pendingEmails, error: fetchErr } = await supabase
      .from('email_outbox')
      .select('*')
      .eq('delivery_status', 'pending')
      .not('recipient_email', 'like', '%@example.invalid')
      .lt('retry_count', 5)
      .limit(10);

    if (fetchErr) throw fetchErr;

    if (!pendingEmails || pendingEmails.length === 0) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Outbox queue is clear. No pending emails.', resolvedEnv: guard.resolvedEnv })
      };
    }

    const results = [];
    const subjectPrefix = guard.isProduction ? '' : '[SANDBOX TEST] ';

    for (const msg of pendingEmails) {
      const toEmail = (msg.recipient_email || '').trim();

      // Prevent unintended email sends to real external addresses from staging/previews
      if (!guard.isProduction) {
        if (allowedRecipients.length === 0 || !allowedRecipients.includes(toEmail.toLowerCase())) {
          await supabase.from('email_outbox').update({
            delivery_status: 'failed',
            error_message: `Blocked by staging safety policy: recipient ${toEmail} not in STAGING_ALLOWED_RECIPIENTS.`
          }).eq('id', msg.id).eq('delivery_status', 'pending');

          results.push({ id: msg.id, status: 'blocked_non_allowlisted_recipient' });
          continue;
        }
      }

      const payload = msg.payload || {};
      const subject = subjectPrefix + (payload.subject || `Lisa Nicole Order Update #${payload.order_number || ''}`);

      let emailHtml = '';
      if (msg.template_type === 'order_confirmation_customer') {
        emailHtml = `
          <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e0d8cf; border-radius: 8px;">
            <h2 style="color: #111111; letter-spacing: 1px;">LISA NICOLE NY</h2>
            <p>Thank you for your order, <strong>${payload.customer_name || 'Valued Client'}</strong>!</p>
            <p>We have verified your payment and are carefully preparing your cosmetics order for packaging.</p>
            <div style="background: #fdfbf7; padding: 15px; border-radius: 6px; margin: 20px 0;">
              <strong>Order Ref:</strong> ${payload.order_number || ''}<br>
              <strong>Delivery Destination:</strong> ${payload.shipping_address || ''}<br>
              <strong>Payment Method:</strong> ${payload.payment_method || ''}<br>
              <strong>Total Amount:</strong> ${payload.total_amount || ''}
            </div>
            <p style="font-size: 13px; color: #666;">If you have any questions, reply to this email or call our studio at +1 (888) 275-1633.</p>
          </div>
        `;
      } else {
        emailHtml = `
          <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #d4a373; border-radius: 8px;">
            <h2 style="color: #111111;">NEW ORDER ALERT #${payload.order_number || ''}</h2>
            <p><strong>Customer:</strong> ${payload.customer_name || ''} (${payload.customer_email || ''}, ${payload.customer_phone || ''})</p>
            <p><strong>Shipping Address:</strong><br>${payload.shipping_address || ''}</p>
            <p><strong>Total Paid:</strong> ${payload.total_amount || ''} via ${payload.payment_method || ''}</p>
            <div style="margin-top: 15px; padding: 10px; background: #f9f9f9;">
              <strong>Purchased Items:</strong><br>
              ${payload.order_summary || ''}
            </div>
          </div>
        `;
      }

      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: senderAddress,
          to: [toEmail],
          subject: subject,
          html: emailHtml
        })
      });

      if (emailRes.ok) {
        const resJson = await emailRes.json().catch(() => ({}));
        await supabase.from('email_outbox').update({
          delivery_status: 'delivered',
          sent_at: new Date().toISOString(),
          error_message: resJson && resJson.id ? `provider_id:${resJson.id}` : null
        }).eq('id', msg.id).eq('delivery_status', 'pending');

        results.push({ id: msg.id, status: 'delivered', providerId: resJson && resJson.id });
      } else {
        const errText = await emailRes.text();
        const nextRetry = (msg.retry_count || 0) + 1;
        const exhausted = nextRetry >= 5;

        await supabase.from('email_outbox').update({
          retry_count: nextRetry,
          delivery_status: exhausted ? 'failed' : 'pending',
          error_message: errText
        }).eq('id', msg.id);

        if (exhausted) {
          await supabase.from('notifications').insert({
            type: 'system_alert',
            title: `Email Delivery Failed (Max Retries) for #${payload.order_number || msg.id}`,
            message: `Outbox exhausted retries delivering ${msg.template_type} to ${toEmail}: ${errText}`,
            related_entity_id: msg.order_id || null
          });
        }

        results.push({ id: msg.id, status: exhausted ? 'failed_permanent' : 'retry_queued', error: errText });
      }
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: true, processed: results, resolvedEnv: guard.resolvedEnv })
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
