const { validateRuntimeEnvironment } = require('./_shared/context-guard');
const { checkoutUnavailable } = require('./_shared/checkout-availability');

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return checkoutUnavailable(405);
  const guard = validateRuntimeEnvironment({ requirePayPal: true, requireSupabase: true });
  if (!guard.ok) return checkoutUnavailable(guard.statusCode);

  // Enable only after atomic capture reconciliation validates the linked
  // reservation, currency, settled amount and capture identifier.
  return checkoutUnavailable();
};
