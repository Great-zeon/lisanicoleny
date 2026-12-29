# Lisa Nicole NY current state

Audit checkpoint, December 28, 2026. The project root is `/Users/macos/Downloads/lisanicole`. The checked-out branch is `staging` at `2ba0373`, a seed UUID correction following the Phase 14 isolation and database hardening commits. Local `main` points to `68234c8`. Public HTML differs from the working tree. The deployed commit and dashboard hosting configuration could not be established from public responses. The public root, `/service`, and `/shop` returned HTTP 200. `/admin/` returned 404.

The working tree already had extensive public and admin changes and an untracked `netlify/functions/_shared/db-helpers.js`. The audit used this working tree and the public deployment as separate evidence sources. The proposed implementation branch is `lisa/commerce-readiness`, created after approval from a reviewed checkpoint of the existing edits. Keep a local diff and inventory of untracked files before branching or staging changes. No branch operation was needed for the audit.

| Layer | Current implementation |
|---|---|
| Public site | Static HTML with shared CSS, jQuery plugins, AOS, Satoshi and Remix Icon. Shop markup and cart logic are predominantly static. |
| Staff administration | Vanilla JS in `admin/`. Supabase Auth login/reset and staff profile checks exist, but the working tree unconditionally opens a synthetic owner view before session validation. Product, shade, inventory, order, customer, blog, notification and settings views vary in persistence. |
| API and hosting | Netlify Functions and a controlled `dist/` build via `scripts/build-site.py`. The repository also contains Apache-style rewrite/cache settings. Hosting and deploy provenance need confirmation. |
| Database | Supabase Postgres with RLS, staff RBAC, catalog/images/variants, reservations, customer and order snapshots, payment events, refunds, settings, notifications and an outbox. See both migrations and the staging runbook. |
| Integrations | PayPal Orders v2, Stripe Checkout, Resend worker, EmailJS inquiry forms. Integration configuration and deployed behavior need staging evidence. |

Preserve route URLs and metadata, booking links, cart persistence and swatch selection, staff role definitions and RLS, separate payment and fulfillment statuses, CMS editing, inventory RPCs, webhook signature verification and deploy-environment isolation. Preserve current design work through review of the existing diff. The fixture inventory seeded for staging requires explicit production exclusion.

## December 29 Stage 2 checkpoint

The implementation branch is `lisa/commerce-readiness`. Stage 1 is recoverable at `254560e`. The initial Stage 2 database checkpoint is `0c2e2e66f27bafc152aeab2c2ecbafed84b74eb5`. The public release candidate is `93e5068d5a23300baa12efa02be7e3a80b72cfe1`. It passed the production-context build independently of the later Stage 2 capture and admin work. The candidate build publishes 45 HTML files and controlled assets, including the articles, legal pages, robots and sitemap. Checkout renders as unavailable. No deploy or publication was performed.

### Public release and Calendly

| Check | Observed result |
|---|---|
| Hosting | Netlify response headers on the live custom domain. The Git checkout has no remotes and no linked Netlify project. The deploy ID and installed revision remain unverified. |
| Homepage, services and shop | HTTP 200. The live www URLs redirect to the apex. Both services URLs serve markup that differs from the reviewed local markup. Live contrast remains unverified. |
| Missing routes | All nine article URLs and both legal URLs previously identified still return HTTP 404. Both crawler files return HTTP 404. The existing [route inventory](audit-evidence/live-route-results.json) identifies the affected pages. |
| Live checkout exposure | The live shop serves an older script containing a checkout button and PayPal SDK integration. The live public config URL returned 404. Provider usability was not established and no transaction was attempted. The reviewed production candidate has the checkout gate. |
| Booking entries | Service and footer booking calls to action route through the contact page. Templates also configure a Calendly floating badge. The local shared script adds a normal hosted link when the widget is included and a footer booking link exists. The only Calendly event destination found is the existing 30-minute event. |
| Hosted booking and assets | The [Calendly event](https://calendly.com/lisanicolenyllc/30min) and [Calendly widget script](https://assets.calendly.com/assets/external/widget.js) returned HTTP 200. Event metadata reads “30 Minute Meeting – Lisa Findlay.” |
| Booking browser journey | Both browser access attempts failed because the browser host was unavailable. Desktop and mobile interactions, widget accessibility, date and time selection, timezone, appointment form, and browser errors remain unverified. |

To publish the candidate, provide the exact private GitHub repository URL and branch-write access, plus authenticated access to the Netlify project that owns the custom domain. The operator should record the currently published deploy ID and confirm the old deployment includes a safe checkout gate before selecting it as a rollback target. Publish the tested public revision through the existing site's production pipeline after a draft smoke test. If the previous deploy exposes checkout, use a known gated deploy for rollback. See [Netlify deploy management](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/).

### Persistent commerce

- Catalog and variant management, stock adjustments, and paid fulfillment/tracking use staff-authorized PostgreSQL operations. The storefront published catalog is an explicit staging feature. The production release continues to gate checkout.
- Checkout creates the quote, order, lines and stock reservations in one transaction. A session secret binds the checkout to the buyer's tab, while separate stable PayPal create and capture IDs support retries. Binding is unique and verified against the internal IDs and amount.
- Capture and authenticated completion webhooks converge on the same database transaction. A completed capture has its integer cents, currency and references checked. That transaction records payment, stock movement, order history and one sandbox outbox row. Late captures after release and discrepancies surface in staff notifications. Refund and reversal events are recorded for review. Staff still need an approved stock-resolution or refund workflow. The sandbox outbox uses a reserved test address and the worker skips it.
- Staff reporting reads full date-range aggregates. Paid purchase records connect to persisted customer profiles. Authorized staff can see tracking and order history, with test orders visible only in the staging dashboard mode. Merchant settings stay read-only pending approval. Independent hosted staff-session verification remains open.
- Cleanup releases up to 100 expired holds per execution. A five-minute Supabase Cron setup and job-history check are in the [staging runbook](SUPABASE_STAGING_MIGRATION_RUNBOOK.md). The schedule has not been installed in hosted staging.

### Verification and remaining work

Local verification passed 26 SEO checks, 49 commerce and security checks, 77 PostgreSQL assertions, 8 mocked PayPal handler tests, and syntax checks on 10 changed JavaScript files. Controlled staging and production builds passed. Independent PostgreSQL sessions covered cleanup overlap, capture-first and expiry-first races, and concurrent capture and webhook finalization. The public-only candidate separately passed all 26 SEO checks and a check of 16 required release files. Hosted PostgREST, real PayPal sandbox purchase and webhook delivery, scheduled execution, and browser acceptance remain open.

Hosted staging needs access to the verified project `vvzexdqycxtkjxxorktr`, two authorized staff sessions, and a staging Netlify deployment. Configure the project URL and service role and anon keys securely, plus `STAGING_SUPABASE_PROJECT_REF`, staging-only PayPal client ID and secret, sandbox buyer credentials, and the sandbox webhook ID. The staging fixture also requires `LN_STAGING_CATALOG_ENABLED=true` and `LN_SANDBOX_CHECKOUT_FIXTURE=enabled`. Apply the migrations only after confirming the staging identity. Use test-only catalog data. Production configuration still needs merchant approval of catalog, stock, shipping, delivery, tax, refund policies, and notification recipients.

Estimated remaining effort after access is restored is 12–20 engineering hours for the public release, Calendly journey, staging setup and lifecycle validation, plus 8–16 hours for release acceptance and reconciliation refinements. Merchant sign-off and account access are separate dependencies.
