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

## Stage 1 local implementation

The working branch is `lisa/commerce-readiness`, based on `2ba0373`. Staff UI starts hidden and requires Supabase user verification and an allowed profile role. The dashboard uses genuine role-scoped reads with explicit empty and failed-read states. Product, stock, fulfillment and settings drafts remain session-scoped pending persistent writes. Blog editing retains its Supabase path.

Online checkout is unavailable on the storefront and gated in the provider create/capture handlers. An explicitly enabled staging-only fixture can exercise the existing sandbox paths. Production activation requires the approved merchant policies and the durable checkout integration. The [stage implementation report](LISA_NICOLE_STAGE_1_IMPLEMENTATION.md) records verification and open release dependencies.
