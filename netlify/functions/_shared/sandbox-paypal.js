const { createHash } = require('node:crypto');

const sandboxHost = 'https://api-m.sandbox.paypal.com';
const uuidPattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const providerIdPattern = /^[A-Z0-9]{1,64}$/;

function sessionHash(secret) {
  return typeof secret === 'string' && /^[0-9a-f]{64}$/i.test(secret)
    ? createHash('sha256').update(secret.toLowerCase()).digest('hex')
    : null;
}

function usdCents(value) {
  if (typeof value !== 'string' || !/^\d{1,8}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

async function getSandboxToken() {
  const basic = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString('base64');
  const response = await fetch(sandboxHost + '/v1/oauth2/token', {
    method: 'POST', redirect: 'error',
    headers: { Authorization: 'Basic ' + basic, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials'
  });
  if (!response.ok) throw new Error('PayPal sandbox OAuth failed');
  const { access_token: token } = await response.json();
  if (typeof token !== 'string' || !token) throw new Error('Missing PayPal sandbox token');
  return token;
}

async function readProviderOrder(token, providerId, captureRequestId) {
  if (typeof providerId !== 'string' || !providerIdPattern.test(providerId)) throw new Error('Invalid PayPal order ID');
  const headers = { Authorization: 'Bearer ' + token };
  if (captureRequestId) {
    headers['PayPal-Request-Id'] = captureRequestId;
    headers.Prefer = 'return=representation';
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(sandboxHost + '/v2/checkout/orders/' + providerId + (captureRequestId ? '/capture' : ''), {
    method: captureRequestId ? 'POST' : 'GET', headers, redirect: 'error',
    ...(captureRequestId ? { body: '{}' } : {})
  });
  if (!response.ok) throw new Error('PayPal sandbox order request failed');
  const order = await response.json();
  if (order.id !== providerId || order.purchase_units?.length !== 1) throw new Error('Unexpected PayPal order');
  return order;
}

function matchesQuote(order, quote) {
  const unit = order.purchase_units[0];
  return unit.reference_id === quote.checkout_id && unit.custom_id === quote.order_id &&
    unit.amount?.currency_code === quote.currency && usdCents(unit.amount?.value) === quote.total_cents;
}

async function reconcileCapture(database, order, eventId = null, expectedCapture = null) {
  const unit = order.purchase_units[0];
  const captures = unit.payments?.captures || [];
  const completed = captures.filter(capture => capture.status === 'COMPLETED');
  if (!completed.length && !expectedCapture) {
    if (captures.some(capture => capture.status === 'PENDING')) return 'pending';
    if (captures.some(capture => ['DECLINED', 'FAILED'].includes(capture.status))) return 'declined';
    if (order.status === 'VOIDED') return 'cancelled';
    return 'unconfirmed';
  }
  if (completed.length !== 1 || (expectedCapture && completed[0]?.id !== expectedCapture)) {
    throw new Error('PayPal capture could not be confirmed');
  }
  const capture = completed[0];
  if (!uuidPattern.test(unit.reference_id || '') || !uuidPattern.test(unit.custom_id || '') ||
      !providerIdPattern.test(capture.id || '') || usdCents(capture.amount?.value) === null ||
      typeof capture.amount?.currency_code !== 'string') throw new Error('Invalid PayPal capture representation');
  const { data, error } = await database.rpc('reconcile_sandbox_paypal_capture', {
    p_provider_order: order.id, p_checkout: unit.reference_id, p_order: unit.custom_id,
    p_capture: capture.id, p_amount: usdCents(capture.amount.value),
    p_currency: capture.amount.currency_code, p_event: eventId
  });
  if (error || typeof data !== 'string') throw new Error('Capture reconciliation requires retry');
  return data;
}

module.exports = { getSandboxToken, matchesQuote, readProviderOrder, reconcileCapture, sandboxHost, sessionHash, uuidPattern };
