/**
 * Netlify Serverless Function: PayPal Webhook Verification Handler
 * Endpoint: POST /.netlify/functions/paypal-webhook
 *
 * Security controls:
 *   1. Strict deploy-context & sandbox/production alignment via validateRuntimeEnvironment().
 *   2. SSRF-hardened PAYPAL-CERT-URL validation: requires strict HTTPS, zero userinfo (@),
 *      zero non-default ports, zero path traversal, exact PayPal cert path prefix, and exact
 *      environment-locked host ('api.sandbox.paypal.com' in sandbox vs 'api.paypal.com' live).
 *   3. Disables HTTP redirects (redirect: 'manual') on outbound PayPal calls.
 *   4. Validates all 5 transmission headers & verifies cryptographically via PayPal postback API.
 */

const { createClient } = require('@supabase/supabase-js');
const { validateRuntimeEnvironment } = require('./_shared/context-guard');
const { sandboxQuote } = require('./_shared/checkout-availability');

function getHeader(headers, name) {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return headers[k];
  }
  return '';
}

function validatePayPalCertUrl(certUrl, isSandbox) {
  if (!certUrl || typeof certUrl !== 'string') {
    return { ok: false, error: 'Missing PayPal certificate URL.' };
  }
  const trimmed = certUrl.trim();
  if (!trimmed || trimmed !== certUrl || /[\s\\]/.test(trimmed)) {
    return { ok: false, error: 'Rejected malformed PayPal cert URL characters.' };
  }
  if (!trimmed.startsWith('https://')) {
    return { ok: false, error: 'Rejected non-HTTPS PayPal cert_url.' };
  }

  const m = trimmed.match(/^https:\/\/([^/?#]+)(\/[^?#]*)?$/);
  if (!m) {
    return { ok: false, error: 'Rejected invalid PayPal cert_url format or unexpected query/fragment.' };
  }

  const authority = m[1];
  const path = m[2] || '/';

  // Block userinfo spoofing (@) and unexpected ports (:) or IP literals
  if (authority.includes('@') || authority.includes(':') || authority.includes('[') || authority.includes(']')) {
    return { ok: false, error: 'Rejected authority spoofing, userinfo, or explicit port in PayPal cert_url.' };
  }

  const host = authority.toLowerCase();
  const expectedCertHost = isSandbox ? 'api.sandbox.paypal.com' : 'api.paypal.com';
  if (host !== expectedCertHost) {
    return {
      ok: false,
      error: `Rejected untrusted or cross-environment PayPal cert_url hostname ("${host}"). Expected "${expectedCertHost}".`
    };
  }

  if (path.includes('..') || path.toLowerCase().includes('%2e') || !path.startsWith('/v1/notifications/certs/')) {
    return { ok: false, error: 'Rejected invalid certificate path in PayPal cert_url.' };
  }

  return { ok: true, host, path };
}

async function getPayPalAccessToken(clientId, clientSecret, isSandbox) {
  const host = isSandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const res = await fetch(`${host}/v1/oauth2/token`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });

  if (res.status >= 300 && res.status < 400) {
    throw new Error('Rejected untrusted redirect during PayPal OAuth request.');
  }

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

  // Validate required PayPal transmission headers before external verify call
  const transmissionId = getHeader(event.headers, 'paypal-transmission-id');
  const transmissionTime = getHeader(event.headers, 'paypal-transmission-time');
  const certUrl = getHeader(event.headers, 'paypal-cert-url');
  const authAlgo = getHeader(event.headers, 'paypal-auth-algo');
  const transmissionSig = getHeader(event.headers, 'paypal-transmission-sig');

  if (!transmissionId || !transmissionTime || !certUrl || !authAlgo || !transmissionSig) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing required PayPal webhook transmission verification headers.' })
    };
  }

  const certCheck = validatePayPalCertUrl(certUrl, guard.isSandbox);
  if (!certCheck.ok) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: certCheck.error })
    };
  }

  let body;
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : (event.body || '');
    body = JSON.parse(rawBody || '{}');
  } catch (e) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Invalid JSON payload in PayPal webhook.' })
    };
  }

  if (typeof body.id !== 'string' || !/^[A-Za-z0-9-]{1,128}$/.test(body.id) ||
      typeof body.event_type !== 'string' || !/^[A-Z0-9_.]{1,80}$/.test(body.event_type)) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'PayPal webhook payload missing id or event_type.' })
    };
  }

  // Cross-check event resource links against expected sandbox vs live origin if present
  const links = Array.isArray(body.links)
    ? body.links.concat(body.resource && Array.isArray(body.resource.links) ? body.resource.links : [])
    : [];
  for (const lnk of links) {
    if (lnk && typeof lnk.href === 'string') {
      const isSandboxHref = lnk.href.includes('.sandbox.paypal.com');
      const isLiveHref = /^https:\/\/api(?:-m)?\.paypal\.com\//i.test(lnk.href);
      if (guard.isSandbox && isLiveHref) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: 'Environment Mismatch: Production PayPal webhook event rejected in staging sandbox context.' })
        };
      }
      if (!guard.isSandbox && isSandboxHref) {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: 'Environment Mismatch: Sandbox PayPal webhook event rejected in production context.' })
        };
      }
    }
  }

  try {
    const { token, host } = await getPayPalAccessToken(
      process.env.PAYPAL_CLIENT_ID,
      process.env.PAYPAL_CLIENT_SECRET,
      guard.isSandbox
    );

    const verifyRes = await fetch(`${host}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        transmission_id: transmissionId,
        transmission_time: transmissionTime,
        cert_url: certUrl,
        auth_algo: authAlgo,
        transmission_sig: transmissionSig,
        webhook_id: process.env.PAYPAL_WEBHOOK_ID,
        webhook_event: body
      })
    });

    if (verifyRes.status >= 300 && verifyRes.status < 400) {
      throw new Error('Rejected untrusted redirect during PayPal webhook signature verification.');
    }

    const verifyData = await verifyRes.json();
    if (!verifyRes.ok) throw new Error('PayPal webhook verifier unavailable');
    if (verifyData.verification_status !== 'SUCCESS') {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'PayPal webhook signature verification failed.' })
      };
    }

    const eventId = body.id;
    const eventType = body.event_type;
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

    const providerOrder = body.resource?.supplementary_data?.related_ids?.order_id;
    const reconcileSandbox = guard.verifiedStagingProject && sandboxQuote(guard, 0);
    if (reconcileSandbox && eventType === 'PAYMENT.CAPTURE.COMPLETED') {
      const captureId = body.resource?.id;
      if (typeof captureId !== 'string' || !/^[A-Z0-9]{1,64}$/.test(captureId) ||
          typeof providerOrder !== 'string' || !/^[A-Z0-9]{1,64}$/.test(providerOrder)) {
        throw new Error('Missing capture references');
      }
      const { readProviderOrder, reconcileCapture } = require('./_shared/sandbox-paypal');
      const provider = await readProviderOrder(token, providerOrder);
      await reconcileCapture(supabase, provider, eventId, captureId);
    } else if (reconcileSandbox) {
      const captureRef = body.resource?.supplementary_data?.related_ids?.capture_id ||
        (eventType.startsWith('PAYMENT.CAPTURE.') && eventType !== 'PAYMENT.CAPTURE.REFUNDED' ? body.resource?.id : null);
      const safeId = id => typeof id === 'string' && /^[A-Z0-9]{1,64}$/.test(id) ? id : null;
      const { error } = await supabase.rpc('observe_sandbox_paypal_event', {
        p_event: eventId, p_type: eventType, p_provider_order: safeId(providerOrder), p_capture: safeId(captureRef)
      });
      if (error) throw new Error('PayPal event storage failed');
    } else {
      const { error } = await supabase.from('payment_events').upsert({
        provider: 'paypal',
        event_id: eventId,
        event_type: eventType,
        payload: typeof providerOrder === 'string' && /^[A-Z0-9]{1,64}$/.test(providerOrder)
          ? { provider_order_id: providerOrder } : {},
        processed_status: 'observed'
      }, { onConflict: 'provider,event_id', ignoreDuplicates: true });
      if (error) throw new Error('PayPal event storage failed');
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ received: true })
    };
  } catch (err) {
    console.error('PayPal webhook processing requires retry');
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'PayPal webhook processing requires retry.' })
    };
  }
};
