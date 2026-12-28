'use strict';

function checkoutUnavailable(statusCode = 503) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify({ error: 'Checkout is temporarily unavailable.' })
  };
}

function sandboxQuote(context, subtotalCents) {
  if (context.resolvedEnv !== 'staging' || !context.isSandbox ||
      process.env.LN_SANDBOX_CHECKOUT_FIXTURE !== 'enabled') return null;

  // A fixed, explicitly enabled sandbox fixture. Production requires a
  // durable quote integration with merchant-approved shipping and tax.
  return { shippingCents: subtotalCents >= 5000 ? 0 : 500, taxCents: 0 };
}

module.exports = { checkoutUnavailable, sandboxQuote };
