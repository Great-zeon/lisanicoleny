const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const axe = require.resolve('axe-core');

const base = process.env.LN_TEST_URL || 'http://127.0.0.1:8769';
const output = process.env.LN_SCREENSHOTS || '/tmp/lisa-stage1-browser';
const staffId = 'browser-fixture-staff';
const validSession = {
  user: { id: staffId }, access_token: 'browser-only',
  expires_at: Math.floor(Date.now() / 1000) + 300
};

async function open(browser, width, state, demo = false) {
  const page = await browser.newPage({ viewport: { width, height: 940 }, reducedMotion: 'reduce' });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.includes('cdn.jsdelivr.net/npm/@supabase/')) {
      return route.fulfill({ contentType: 'text/javascript', body: '' });
    }
    if (url.endsWith('/assets/js/public-config.js')) {
      return route.fulfill({
        contentType: 'text/javascript',
        body: 'window.LN_PUBLIC_CONFIG = {supabaseUrl:"https://browser-fixture.invalid",supabaseAnonKey:"browser-only"};'
      });
    }
    return url.startsWith(base + '/') ? route.continue() : route.abort();
  });
  await page.addInitScript(installFixture, { state, demo, validSession, staffId });
  return page;
}

function installFixture({ state, demo, validSession, staffId, pauseForValidation = true }) {
  const products = demo ? [{
    id: 'sample-product', name: 'Candy Apple Lip Liner', slug: 'sample-liner',
    price_cents: 1000, sale_price_cents: 700, sku: 'DEMO-01', status: 'published',
    categories: { slug: 'lip-liners' },
    product_variants: [{
      id: 'sample-variant', shade_name: 'Candy Apple', color_hex: '#9a362a',
      image_url: 'assets/images/lisa/lip1 (13).jpeg', inventory: { quantity: 14, reserved_quantity: 2 }
    }]
  }] : [];
  const orders = demo ? [1, 2, 3, 5, 7, 8, 11, 14, 15, 19, 22, 25, 26].map((ago, index) => ({
    id: 'sample-order-' + index, order_number: 'DEMO-' + (1010 + index),
    customer_name: 'Sample customer ' + ((index % 4) + 1),
    customer_email: 'fixture' + (index % 4) + '@example.invalid',
    total_cents: (index % 3 + 1) * 700, subtotal_cents: (index % 3 + 1) * 700,
    shipping_cents: 0, payment_status: index % 7 === 0 ? 'pending' : 'paid',
    fulfilment_status: ['processing', 'delivered', 'shipped', 'unfulfilled'][index % 4],
    created_at: new Date(Date.now() - ago * 86400000).toISOString(),
    order_items: [{ product_id: 'sample-product', product_name_snapshot: 'Candy Apple Lip Liner',
      shade_name_snapshot: 'Candy Apple', quantity: index % 3 + 1, unit_price_cents: 700 }]
  })) : [];
  const session = state === 'anonymous' ? null : {
    ...validSession,
    expires_at: state === 'expired' ? 1 : validSession.expires_at
  };
  window.fixtureRequests = [];
  window.supabase = {
    createClient() {
      return {
        auth: {
          onAuthStateChange(callback) {
            window.fixtureAuth = callback;
            callback('INITIAL_SESSION', session);
          },
          async getUser() {
            window.fixtureRequests.push('getUser');
            if (pauseForValidation && !window.fixtureUserReleased) await new Promise(resolve => { window.releaseFixtureUser = resolve; });
            return state === 'invalid' ? { error: { message: 'Invalid session' } } : { data: { user: { id: staffId } } };
          },
          async updateUser() {
            window.fixtureRequests.push('updateUser');
            return { error: null };
          },
          async signOut() {
            window.fixtureAuth('SIGNED_OUT', null);
            return { error: null };
          }
        },
        async rpc(name) {
          return name === 'read_commerce_customers' ? { data: [] } : { error: { message: 'Unavailable in the fixture' } };
        },
        from(table) {
          window.fixtureRequests.push(table);
          const query = {
            select: () => query, eq: () => query, order: () => query, limit: () => query,
            single: async () => ({ data: { id: staffId, full_name: 'Lisa Nicole', role: state === 'customer' ? 'customer' : 'owner' } }),
            then(resolve) {
              resolve(state === 'failed-read' && table === 'orders'
                ? { error: { message: 'unavailable' } }
                : { data: ({ products, orders })[table] || [], error: null });
            }
          };
          return query;
        }
      };
    }
  };
  if (demo || state === 'owner') document.addEventListener('DOMContentLoaded', () => {
    const label = document.createElement('p');
    label.textContent = 'Local dashboard preview · sample data';
    label.style.cssText = 'padding:5px 12px;background:#f3ddae;color:#171717;text-align:center;font:700 12px Satoshi,sans-serif;';
    document.querySelector('.admin-header')?.after(label);
  });
}

async function signInView(page) {
  await page.goto(base + '/admin/index.html');
  await page.waitForFunction(() => window.fixtureAuth);
  assert.equal(await page.locator('#admin-app-root').isHidden(), true, 'before staff validation');
  await page.evaluate(() => { window.fixtureUserReleased = true; window.releaseFixtureUser?.(); });
}

async function screenshot(page, name) {
  await page.screenshot({
    path: path.join(output, name + '.png'), animations: 'disabled',
    fullPage: name.startsWith('dashboard-') || name === 'empty-analytics'
  });
}

async function auditPage(page, name) {
  await page.addScriptTag({ path: axe });
  const result = await page.evaluate(async () => (
    await axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })
  ).violations.map(v => ({ rule: v.id, targets: v.nodes.map(node => node.target) })));
  return { name, result };
}

async function run() {
  fs.mkdirSync(output, { recursive: true });
  const chrome = await chromium.launch({ channel: 'chrome' });
  const audits = [];
  try {
    for (const state of ['anonymous', 'expired', 'invalid', 'customer']) {
      const page = await open(chrome, 1440, state);
      await signInView(page);
      assert.equal(await page.locator('#admin-app-root').isHidden(), true, state + ' before validation');
      await page.waitForFunction(() => !document.querySelector('#admin-login-form button[type=submit]').disabled);
      assert.equal(await page.locator('#admin-app-root').isHidden(), true, state);
      assert.equal(await page.evaluate(() => window.fixtureRequests.includes('orders')), false, state);
      if (state === 'anonymous') {
        await screenshot(page, 'sign-in');
        audits.push(await auditPage(page, 'sign-in'));
      }
      await page.close();
      console.log('PASS staff gate: ' + state);
    }

    const invite = await open(chrome, 1440, 'owner');
    await invite.goto(base + '/admin/index.html#type=invite&access_token=browser-only');
    await invite.getByRole('button', { name: 'Set new password' }).waitFor();
    assert.equal(await invite.locator('#admin-app-root').isHidden(), true);
    assert.deepEqual(await invite.evaluate(() => window.fixtureRequests), []);
    await invite.locator('#login-password').fill('browser-fixture-password');
    await invite.getByRole('button', { name: 'Set new password' }).click();
    await invite.getByText('Password updated. Sign in with your new password.').waitFor();
    assert.deepEqual(await invite.evaluate(() => window.fixtureRequests), ['updateUser']);
    assert.equal(await invite.locator('#admin-app-root').isHidden(), true);
    await invite.close();
    console.log('PASS invited staff can set a password before opening the dashboard');

    for (const width of [768, 390, 320, 1024, 1280, 1440, 1920]) {
      const page = await open(chrome, width, 'owner', true);
      await signInView(page);
      await page.locator('.trend-plot').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'overflow ' + width);
      await screenshot(page, 'dashboard-' + width);
      if (width === 1440) {
        audits.push(await auditPage(page, 'dashboard'));
        const dashboardViews = [['products', 'products'], ['inventory', 'inventory'], ['orders', 'orders'], ['settings', 'settings']];
        for (const [view, filename] of dashboardViews) {
          await page.locator(`.sidebar-nav [data-view="${view}"]`).click();
          await screenshot(page, filename);
          if (view === 'products') {
            await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
            await page.getByRole('dialog', { name: 'Edit Product' }).waitFor();
            await screenshot(page, 'product-editor');
            await page.keyboard.press('Escape');
          }
        }
        await page.locator('.sidebar-nav [data-view=overview]').click();
        await page.locator('[data-order-ref]').first().click();
        await page.getByRole('dialog', { name: /^Order DEMO-/ }).waitFor();
        await screenshot(page, 'order-details');
        await page.keyboard.press('Escape');

        await page.evaluate(() => localStorage.setItem('ln_admin_orders_v1', '[{"legacy":true}]'));
        await page.locator('#admin-logout-btn').click();
        await page.locator('#auth-screen').waitFor();
        assert.equal(await page.locator('#admin-app-root').isHidden(), true);
        assert.equal(await page.evaluate(() => localStorage.getItem('ln_admin_orders_v1')), null);
        assert.equal(await page.locator('#order-details-body').textContent(), '');
      }
      if (width <= 768) {
        await page.locator('#sidebar-open-btn').click();
        assert.equal(await page.locator('#sidebar-open-btn').getAttribute('aria-expanded'), 'true');
        await page.waitForFunction(() => document.activeElement.id === 'sidebar-close-btn', null, { timeout: 3500 });
        await page.keyboard.press('Shift+Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'admin-logout-btn');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.activeElement.id === 'sidebar-open-btn');
      }
      await page.close();
      console.log('PASS dashboard width: ' + width);
    }

    for (const state of ['owner', 'failed-read']) {
      const page = await open(chrome, 1440, state);
      await signInView(page);
      await page.getByText(state === 'owner' ? 'No paid orders yet' : 'Some workspace records could not be loaded.').waitFor();
      assert.equal(await page.locator('.trend-plot').count(), 0);
      if (state === 'owner') await screenshot(page, 'empty-analytics');
      await page.close();
      console.log('PASS dashboard state: ' + state);
    }

    const service = await open(chrome, 390, 'anonymous');
    const errors = [];
    service.on('pageerror', error => errors.push(error.message));
    await service.goto(base + '/service.html');
    await service.locator('.service-coverage').scrollIntoViewIfNeeded();
    await screenshot(service, 'services-mobile');
    audits.push(await auditPage(service, 'services'));
    assert.equal(errors.length, 0, errors.join(', '));
    await service.evaluate(() => window.scrollTo(0, 0));
    const opener = service.locator('button.wionmenu-toggle').filter({ visible: true }).first();
    await opener.click();
    assert.equal(await opener.getAttribute('aria-expanded'), 'true');
    await service.keyboard.press('Escape');
    assert.equal(await opener.getAttribute('aria-expanded'), 'false');
    await service.close();
    console.log('PASS services and mobile navigation');

    const shop = await open(chrome, 390, 'anonymous');
    const requests = [];
    shop.on('request', request => requests.push(request.url()));
    await shop.goto(base + '/shop.html');
    await shop.locator('.btn-add-to-cart').first().click();
    await shop.locator('#shop-cart-drawer').getByText('Online checkout is temporarily unavailable').waitFor();
    assert.equal(requests.some(url => /paypal|stripe|checkout/.test(url)), false);
    await shop.reload();
    await shop.evaluate(() => window.LisaShopCart.openDrawer());
    assert.equal(await shop.locator('#shop-cart-drawer .cart-item-row').count(), 1);
    await screenshot(shop, 'checkout-unavailable');
    await shop.close();
    console.log('PASS shopping bag persists and checkout stays unavailable');
  } finally {
    await chrome.close();
  }

  const safari = await webkit.launch();
  try {
    const nav = await open(safari, 390, 'owner', true);
    await signInView(nav);
    await nav.locator('.trend-plot').waitFor();
    assert.equal(await nav.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await nav.close();
    const shop = await open(safari, 390, 'anonymous');
    await shop.goto(base + '/shop.html');
    audits.push(await auditPage(shop, 'storefront-webkit'));
    await shop.close();
    console.log('PASS WebKit dashboard and storefront');
  } finally {
    await safari.close();
  }
  fs.writeFileSync(path.join(output, 'accessibility.json'), JSON.stringify(audits, null, 2) + '\n');
}
module.exports = { installFixture };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
