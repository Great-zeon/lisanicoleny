const { createClient } = require('@supabase/supabase-js');
const { validateRuntimeEnvironment } = require('./_shared/context-guard');
const { checkoutUnavailable, sandboxQuote } = require('./_shared/checkout-availability');


function json(statusCode, data) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(data)
  };
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed.' });
  const guard = validateRuntimeEnvironment({ requirePayPal: true, requireSupabase: true });
  if (!guard.ok) return checkoutUnavailable(guard.statusCode);
  if ((!guard.verifiedStagingProject || !sandboxQuote(guard, 0))) return checkoutUnavailable();

  let input;
  try {
    input = JSON.parse(event.body || '');
  } catch {
    return json(400, { error: 'Invalid checkout request.' });
  }
  if (typeof input?.checkoutId !== 'string' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.checkoutId) ||
      !Array.isArray(input.items) || input.items.length < 1 || input.items.length > 20 ||
      !input.buyer || typeof input.buyer !== 'object') {
    return json(400, { error: 'Invalid checkout request.' });
  }
  const { sandboxHost, sessionHash, getSandboxToken, readProviderOrder, matchesQuote } = require('./_shared/sandbox-paypal');
  const hash = sessionHash(input.sessionSecret);
  if (!hash) return json(400, { error: 'Invalid checkout session.' });
  const checkoutId = input.checkoutId.toLowerCase();
  const { name, email, address, city, state, postal_code } = input.buyer;
  const buyer = { name, email, address, city, state, postal_code };
  if (Object.values(buyer).some(value => typeof value !== 'string' || value.length > 254)) {
    return json(400, { error: 'Invalid checkout request.' });
  }

  try {
    const database = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data: quote, error } = await database.rpc('create_sandbox_checkout_quote', {
      p_key: checkoutId, p_items: input.items, p_buyer: buyer, p_session_hash: hash
    });
    if (error || !quote) {
      if (['22023', 'P0002', '23514', '23505'].includes(error?.code)) {
        return json(409, { error: 'The checkout could not be reserved. Review your cart and try again.' });
      }
      return checkoutUnavailable();
    }
    if (quote.provider_order_id) return json(200, { orderID: quote.provider_order_id, checkoutId, isTestMode: true });
    if (quote.currency !== 'USD' || !Number.isSafeInteger(quote.total_cents) || quote.total_cents < 1) {
      return checkoutUnavailable();
    }

    const accessToken = await getSandboxToken();

    const response = await fetch(sandboxHost + '/v2/checkout/orders', {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': checkoutId,
        Prefer: 'return=representation'
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{
          custom_id: quote.order_id,
          reference_id: checkoutId,
          amount: { currency_code: quote.currency, value: (quote.total_cents / 100).toFixed(2) },
          shipping: {
            name: { full_name: buyer.name },
            address: {
              address_line_1: buyer.address, admin_area_2: buyer.city,
              admin_area_1: buyer.state, postal_code: buyer.postal_code, country_code: 'US'
            }
          }
        }],
        payment_source: { paypal: { experience_context: { shipping_preference: 'SET_PROVIDED_ADDRESS' } } }
      })
    });
    if (!response.ok) return checkoutUnavailable();
    const order = await response.json();
    if (typeof order.id !== 'string' || !/^[A-Z0-9]{1,64}$/.test(order.id)) return checkoutUnavailable();

    const provider = order.purchase_units?.length === 1 ? order : await readProviderOrder(accessToken, order.id);
    if (!matchesQuote(provider, quote)) return checkoutUnavailable();

    const binding = await database.rpc('bind_sandbox_paypal_order', {
      p_checkout_id: checkoutId, p_provider_order_id: order.id
    });
    if (binding.error || binding.data !== order.id) return checkoutUnavailable();
    return json(200, { orderID: binding.data, checkoutId, isTestMode: true });
  } catch {
    return checkoutUnavailable();
  }
};
