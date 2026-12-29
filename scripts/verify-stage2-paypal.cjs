const assert = require('node:assert/strict');
const { afterEach, beforeEach, test } = require('node:test');

const fixtureEnv = {
  CONTEXT: 'branch-deploy', BRANCH: 'staging', LN_DEPLOY_ENV: 'staging',
  PAYPAL_CLIENT_ID: 'fixture-id', PAYPAL_CLIENT_SECRET: 'fixture-secret',
  PAYPAL_ENVIRONMENT: 'sandbox', PAYPAL_WEBHOOK_ID: 'fixture-webhook',
  SUPABASE_URL: 'https://fixturestage.supabase.co',
  STAGING_SUPABASE_PROJECT_REF: 'fixturestage', SUPABASE_SERVICE_ROLE_KEY: 'fixture-role',
  LN_SANDBOX_CHECKOUT_FIXTURE: 'enabled'
};
const checkoutId = '00000000-0000-4000-8000-000000000001';
const orderId = '00000000-0000-4000-8000-000000000002';
const requestId = '00000000-0000-4000-8000-000000000003';
const sessionSecret = 'a'.repeat(64);
const quote = {
  checkout_id: checkoutId, order_id: orderId, provider_order_id: 'PROVIDER1',
  capture_request_id: requestId, total_cents: 1900, currency: 'USD', can_capture: true
};
const completed = { id: 'CAPTURE1', status: 'COMPLETED', amount: { value: '19.00', currency_code: 'USD' } };
const capture = require('../netlify/functions/paypal-capture-order').handler;
const supabasePath = require.resolve('@supabase/supabase-js');
const savedSupabase = require.cache[supabasePath];
const originalEnv = { ...process.env };
const originalFetch = global.fetch;
let calls;
let database;

beforeEach(() => {
  Object.assign(process.env, fixtureEnv);
  calls = [];
  database = {
    async rpc(name, parameters) {
      calls.push([name, parameters]);
      if (name === 'read_sandbox_paypal_checkout') return { data: quote };
      return { data: 'paid' };
    }
  };
  require.cache[supabasePath] = { exports: { createClient: () => database } };
});

afterEach(() => {
  for (const key of Object.keys(fixtureEnv)) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  if (savedSupabase) require.cache[supabasePath] = savedSupabase;
  else delete require.cache[supabasePath];
  global.fetch = originalFetch;
});

function request(extra = {}) {
  return { httpMethod: 'POST', body: JSON.stringify({ checkoutId, sessionSecret, ...extra }) };
}

function providerOrder(captures = [], changes = {}) {
  return {
    id: 'PROVIDER1',
    status: 'APPROVED',
    purchase_units: [{
      reference_id: checkoutId, custom_id: orderId,
      amount: { value: '19.00', currency_code: 'USD' },
      payments: { captures }, ...changes
    }]
  };
}

function mockProvider(...orders) {
  global.fetch = async (url, options) => {
    assert.match(url, /^https:\/\/api-m\.sandbox\.paypal\.com\//);
    assert.equal(options.redirect, 'error');
    calls.push([url, options]);
    const payload = url.endsWith('/token') ? { access_token: 'fixture-token' } : orders.shift();
    assert.ok(payload);
    return Response.json(payload);
  };
}

test('production and unverified staging are gated before database or PayPal access', async () => {
  Object.assign(process.env, { CONTEXT: 'production', BRANCH: 'main', LN_DEPLOY_ENV: 'production',
    PAYPAL_ENVIRONMENT: 'production', SUPABASE_URL: 'https://fixtureprod.supabase.co' });
  assert.equal((await capture(request())).statusCode, 503);
  Object.assign(process.env, fixtureEnv, { STAGING_SUPABASE_PROJECT_REF: 'otherproject' });
  assert.equal((await capture(request())).statusCode, 503);
  assert.deepEqual(calls, []);
});

test('uses only the persisted PayPal order and a stable capture request identifier', async () => {
  mockProvider(providerOrder(), providerOrder([completed]));
  const result = await capture(request({ orderID: 'UNRELATED' }));
  assert.equal(result.statusCode, 200);
  const post = calls.find(([url]) => url.endsWith('/capture'));
  assert.match(post[0], /PROVIDER1\/capture$/);
  assert.equal(post[1].headers['PayPal-Request-Id'], requestId);
  assert.equal(calls.at(-1)[1].p_amount, 1900);
});

test('rejects an unauthorized session before contacting PayPal', async () => {
  database.rpc = async () => ({ data: null });
  assert.equal((await capture(request())).statusCode, 404);
  assert.deepEqual(calls, []);
});

test('prevents a new capture when the provider quote differs', async () => {
  mockProvider(providerOrder([], { amount: { value: '18.00', currency_code: 'USD' } }));
  assert.equal(JSON.parse((await capture(request())).body).status, 'quote_mismatch');
  assert.equal(calls.some(([url]) => url.endsWith('/capture')), false);
});

test('keeps pending captures pending without finalizing or issuing another capture', async () => {
  mockProvider(providerOrder([{ ...completed, status: 'PENDING' }]));
  assert.equal(JSON.parse((await capture(request())).body).status, 'pending');
  assert.equal(calls.some(([key]) => key === 'reconcile_sandbox_paypal_capture' || key.endsWith('/capture')), false);
});

test('does not report failure or repeat capture when a successful provider result needs a database retry', async () => {
  mockProvider(providerOrder([completed]), providerOrder([completed]));
  const rpc = database.rpc;
  let fail = true;
  database.rpc = async (name, parameters) => {
    if (name === 'reconcile_sandbox_paypal_capture' && fail) {
      fail = false;
      return { error: { code: '08006' } };
    }
    return rpc(name, parameters);
  };
  assert.equal(JSON.parse((await capture(request())).body).status, 'reconciliation_required');
  assert.equal((await capture(request())).statusCode, 200);
  assert.equal(calls.some(([url]) => url.endsWith('/capture')), false);
});

test('retries PayPal creation with the same request key after a binding write fails', async () => {
  const create = require('../netlify/functions/paypal-create-order').handler;
  let failBinding = true;
  database.rpc = async (name, parameters) => {
    calls.push([name, parameters]);
    if (name === 'create_sandbox_checkout_quote') return { data: { ...quote, provider_order_id: null } };
    if (failBinding) {
      failBinding = false;
      return { error: { code: '08006' } };
    }
    return { data: 'PROVIDER1' };
  };
  mockProvider(providerOrder(), providerOrder());
  const input = request({
    items: [{ variant_id: orderId, quantity: 2, price_cents: 1 }],
    buyer: { name: 'Fixture', email: 'buyer@example.invalid', address: 'Test', city: 'Test', state: 'NY', postal_code: '10001' }
  });
  assert.equal((await create(input)).statusCode, 503);
  assert.equal((await create(input)).statusCode, 200);
  const writes = calls.filter(([key]) => key.endsWith('/v2/checkout/orders'));
  assert.equal(writes.length, 2);
  for (const [, options] of writes) {
    assert.equal(options.headers['PayPal-Request-Id'], checkoutId);
    assert.equal(JSON.parse(options.body).purchase_units[0].amount.value,'19.00');
  }
});

test('verified completed webhook invokes the same reconciliation RPC and retries database failure', async () => {
  const webhook = require('../netlify/functions/paypal-webhook').handler;
  const input = {
    httpMethod: 'POST',
    headers: {
      'paypal-transmission-id': 'fixture-transmission',
      'paypal-transmission-time': 'fixture-time',
      'paypal-cert-url': 'https://api.sandbox.paypal.com/v1/notifications/certs/FIXTURE',
      'paypal-auth-algo': 'fixture-algorithm',
      'paypal-transmission-sig': 'fixture-signature'
    },
    body: JSON.stringify({
      id: 'WH-FIXTURE', event_type: 'PAYMENT.CAPTURE.COMPLETED',
      resource: { id: completed.id, supplementary_data: { related_ids: { order_id: 'PROVIDER1' } } }
    })
  };
  let failure = true;
  database.rpc = async (name, params) => {
    calls.push([name, params]);
    return failure ? { error: { code: '08006' } } : { data: 'paid' };
  };
  global.fetch = async url => {
    if (url.endsWith('/token')) return Response.json({ access_token: 'fixture-token' });
    if (url.endsWith('/verify-webhook-signature')) return Response.json({ verification_status: 'SUCCESS' });
    assert.match(url, /\/v2\/checkout\/orders\/PROVIDER1$/);
    return Response.json(providerOrder([completed]));
  };
  assert.equal((await webhook(input)).statusCode, 500);
  failure = false;
  assert.equal((await webhook(input)).statusCode, 200);
  assert.equal(calls.at(-1)[0], 'reconcile_sandbox_paypal_capture');
  assert.equal(calls.at(-1)[1].p_event, 'WH-FIXTURE');
});
