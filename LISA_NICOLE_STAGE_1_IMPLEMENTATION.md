# Lisa Nicole NY Stage 1 implementation

Branch `lisa/commerce-readiness` from audited commit `2ba0373`. Recoverable checkpoint at `/tmp/lisa-stage1-checkpoint.ZZQt9n` contains the prior tracked patch and status inventory, plus the existing untracked database helper and original current-state report. Existing changes were carried onto the branch. The untracked helper was reviewed and left unused. Its multi-request order persistence and compensation should be evaluated against a transactional order/reservation contract in the next stage.

## Safeguards

- The staff workspace starts hidden. The browser verifies the session token against Supabase Auth and checks the matching profile and role before revealing a staff view. Session changes revalidate identity. Sign-out hides the workspace, invalidates outstanding reads and clears old browser caches. Auth startup, expired/invalid sessions and ordinary customer roles have local browser coverage. The tests mock Supabase and cannot verify deployed RLS or provider-issued sessions.
- Client cart stays usable and explains checkout unavailability. Server create endpoints and PayPal capture reject unapproved checkout before contacting a provider. Valid staging credentials alone are insufficient. Only the exact staging deploy context with `LN_SANDBOX_CHECKOUT_FIXTURE=enabled` can take the existing sandbox path. Shipping and tax in that path are isolated test fixtures. Readiness displays the current unverified/pending state.
- Dashboard financial totals derive from the paid portion of the actual order feed. The filter uses New York calendar days. When the 100-order feed cannot cover the period, period totals and charts show unavailable. Rankings join through actual order item product IDs. Payment status remains separate from fulfillment. Credentials alone never drive a readiness badge.

## Public website

Service coverage has a reusable opaque foreground/background contract, a semantic title, responsive labels and local CTA contrast repairs. Shared fixes include visible focus, original-price and portal-link contrast, named service icon links, independent mobile submenu controls and reduced-motion handling. Optional Slick, AOS, Swiper, GSAP, Google Maps and custom scrollbar initializers check availability, and the bad relative Typekit import was removed. Three obsolete gloss image references point to an existing product image. Unapproved shipping claims and manual payment options were removed from the shop purchase flow.

The nine articles and two legal pages already exist in the repository. The controlled production build includes all of them, copies robots and sitemap files, and now validates that every sitemap path resolves to a file or flat HTML route in the actual published tree. The existing canonical host and redirect remain in place. Local pages use Lisa Nicole attribution. The public host still needs deploy provenance and route checks after a separately authorized deployment. Merchant contact numbers were preserved.

## Dashboard and verification

The dashboard follows the approved composition with a 228px charcoal rail, original logo, Satoshi, locally bundled Remix icons, ivory workspace, editorial imagery, compact KPI row, asymmetric chart and records grid, and readiness strip. Real business activity can populate the same components that browser tests exercise with explicitly labeled test responses. Mobile tables keep the order details and statuses readable. The empty-state and sign-in screenshots use the same application without demo transaction values.

Run `python3 test_seo.py` and `python3 test_commerce_security.py` for the baseline and mocked checkout/build gates. Run `scripts/verify-stage1-browser.cjs` with Playwright and axe-core installed and `LN_TEST_URL` pointing at a local, read-only static server. Use `LN_SCREENSHOTS` to choose an evidence destination. Fixture injection exists only in that test script outside the publish allowlist.

### Results and screenshots

| Verification | Result |
|---|---|
| SEO baseline | 26 passed, 0 failed. |
| Commerce/security baseline and checkout regressions | 49 passed, 0 failed. Includes local production and staging builds and six mocked endpoint checks for zero provider calls when checkout is closed. |
| Syntax and diff | First-party changed JavaScript syntax and `git diff --check` passed. |
| Chromium | Seven overview viewports from 320 to 1920px, initial staff gate in four denied-session cases, keyboard drawer, dialog controls, sign-out and cache cleanup, genuine-empty and failed-read states, services navigation, and shopping-bag persistence. |
| WebKit | Targeted mobile dashboard and storefront passed. |
| axe | Zero violations in the selected automated rules for the sampled sign-in, dashboard, services and WebKit storefront views. Full WCAG acceptance remains a staging task. |
| Live read-only checks | The live robots, sitemap, representative missing article and legal URL still returned HTTP 404. The local build repair requires deployment approval and live verification afterward. |

- [Desktop 1440](audit-evidence/stage-1/dashboard-1440.png), [desktop 1920](audit-evidence/stage-1/dashboard-1920.png), [1280](audit-evidence/stage-1/dashboard-1280.png), [1024](audit-evidence/stage-1/dashboard-1024.png)
- [Tablet 768](audit-evidence/stage-1/dashboard-768.png), [mobile 390](audit-evidence/stage-1/dashboard-390.png), [mobile 320](audit-evidence/stage-1/dashboard-320.png)
- [Sign-in](audit-evidence/stage-1/sign-in.png), [products](audit-evidence/stage-1/products.png), [product editor](audit-evidence/stage-1/product-editor.png), [inventory](audit-evidence/stage-1/inventory.png)
- [Orders](audit-evidence/stage-1/orders.png), [order details](audit-evidence/stage-1/order-details.png), [settings](audit-evidence/stage-1/settings.png), [empty analytics](audit-evidence/stage-1/empty-analytics.png)
- [Mobile services](audit-evidence/stage-1/services-mobile.png), [checkout unavailable](audit-evidence/stage-1/checkout-unavailable.png), [browser results](audit-evidence/stage-1/browser-results.txt), [axe results](audit-evidence/stage-1/accessibility.json)

## Files changed in this stage

- Admin shell, views and client behavior in `admin/index.html`, `admin/assets/js/admin.js` and `admin/assets/css/admin.css`, plus the local Remix icon subset and license.
- Public component and frontend changes in `service.html`, `shop.html`, `about-01.html`, `about-03.html`, `index-03.html`, `assets/css/main.css`, `assets/css/shop.css`, `assets/css/skn8ash.css`, `assets/js/app.js`, `assets/js/menu/menu.js` and `assets/js/shop-cart.js`.
- Checkout gate in `netlify/functions/_shared/checkout-availability.js`, checked by the Stripe and PayPal create handlers and the PayPal capture handler.
- Build and checks in `scripts/build-site.py`, `test_commerce_security.py` and `scripts/verify-stage1-browser.cjs`. Documentation includes the current state, this report and the Stage 1 screenshots.

## Next stage

Persistent published catalog and product/variant writes, inventory movements and order fulfillment should use the existing roles, schema and RPCs. Introduce a database-backed quote, durable checkout and transactional reservation before provider creation. Reconcile capture amount, currency and final status against that snapshot. Use verified webhook deduplication and recoverable order, stock and outbox processing. Add reporting aggregates beyond the bounded order feed.

The revised estimate is **36–60 engineering hours** for persistence, payment reconciliation and acceptance, assuming the isolated staging project and sandbox identities are ready. Real Postgres migrations and role assertions, independent browser acceptance with real staff accounts, signed PayPal events and sandbox purchases remain unverified. Merchant-owned PayPal setup, shipping rates/zones/schedule, tax policy, final catalog/stock and notification/refund decisions remain launch dependencies. Production was not deployed.
