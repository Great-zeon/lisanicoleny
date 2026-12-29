const { validateRuntimeEnvironment } = require('./_shared/context-guard');
const { checkoutUnavailable, sandboxQuote } = require('./_shared/checkout-availability');

function reply(statusCode, status) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify({ status })
  };
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return checkoutUnavailable(405);
  const guard = validateRuntimeEnvironment({ requirePayPal: true, requireSupabase: true });
  if (!guard.ok) return checkoutUnavailable(guard.statusCode);
  if ((!guard.verifiedStagingProject || !sandboxQuote(guard, 0))) return checkoutUnavailable();

  const { getSandboxToken, matchesQuote, readProviderOrder, reconcileCapture, sessionHash, uuidPattern } = require('./_shared/sandbox-paypal');
  let input;
  try { input = JSON.parse(event.body || ''); } catch { return reply(400, 'invalid_checkout'); }
  const hash = sessionHash(input?.sessionSecret);
  if (!hash || typeof input.checkoutId !== 'string' || !uuidPattern.test(input.checkoutId)) {
    return reply(400, 'invalid_checkout');
  }

  try {
    const { createClient } = require('@supabase/supabase-js');
    const database = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const checkout = await database.rpc('read_sandbox_paypal_checkout', {
      p_id: input.checkoutId, p_session_hash: hash
    });
    if (checkout.error) return reply(503, 'retry_required');
    if (!checkout.data) return reply(404, 'checkout_not_found');
    const quote = checkout.data;
    const token = await getSandboxToken();
    let order = await readProviderOrder(token, quote.provider_order_id);
    let result = await reconcileCapture(database, order);
    if (result === 'unconfirmed') {
      if (!matchesQuote(order, quote)) return reply(409, 'quote_mismatch');
      if (quote.payment_status === 'pending' && Date.parse(quote.expires_at) <= Date.now()) return reply(409, 'expired');
      if (!quote.can_capture) return reply(409, 'checkout_unavailable');
      if (order.status !== 'APPROVED') return reply(409, 'approval_required');
      order = await readProviderOrder(token, quote.provider_order_id, quote.capture_request_id);
      result = await reconcileCapture(database, order);
    }
    if (result === 'paid') return reply(200, result);
    if (['declined', 'cancelled'].includes(result)) return reply(409, result);
    return reply(202, result);
  } catch {
    return reply(503, 'reconciliation_required');
  }
};
