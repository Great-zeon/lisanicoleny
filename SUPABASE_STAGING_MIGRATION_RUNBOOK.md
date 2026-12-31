# SUPABASE STAGING PROJECT & DATABASE MIGRATION RUNBOOK
**Project:** Lisa Nicole Commerce Management System  
**Target Staging Project:** `Lisa Prohect` (ref: vvzexdqycxtkjxxorktr) (Completely isolated from production)  
**Source Branch:** `staging`  
**Production Domain (Untouched):** `https://www.lisanicoleny.com`

## Current staging dashboard setup

Use [the recorded Supabase project](https://supabase.com/dashboard/project/vvzexdqycxtkjxxorktr), the [Netlify environment settings](https://app.netlify.com/projects/lisamockup/configuration/env), and the [staging dashboard](https://staging--lisamockup.netlify.app/admin/). Staff sign-in can be staged independently of PayPal. The older Phase 14 sequence below describes the initial schema and seed. The current staging branch also includes migrations `20261228000003` through `20261228000007`.

1. Sign into Supabase and confirm the project is active, the API URL matches the recorded staging project, and the project is separate from production. If the project is paused, check its restore status in Supabase. Check the migration history and existing schema before applying anything. Some earlier Stage 2 revisions used the same migration IDs. Compare any already-applied Stage 2 migration with the current SQL and use a forward migration for differences. For an empty project, apply the seven files in timestamp order using the CLI so migration history is recorded. [Supabase migration workflow](https://supabase.com/docs/guides/deployment/database-migrations)
2. In staging Supabase Auth, enable email sign-in, turn off public signup and set the Site URL and allowed redirect URL to `https://staging--lisamockup.netlify.app/admin/index.html`. Check whether the intended staff account already exists. Invite Lisa only when authorized to email her, or create an approved temporary staging staff account. The owner trigger recognizes Lisa's verified or invited email. Other accounts need a staff role assigned through the approved owner or operator workflow. Test invitation/password setup, sign-in, reload and sign-out. Verify an authenticated non-staff user cannot open the dashboard.
3. Add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `STAGING_SUPABASE_PROJECT_REF` to the named `staging` branch in Netlify. The dashboard reads the URL and public anon key from the generated browser config, so make both available to **Builds**. Also make those variables available to **Functions** for the server endpoints. Keep `SUPABASE_SERVICE_ROLE_KEY` in **Functions** only, if server-side staging tests need it. Rebuild the staging branch and check the generated configuration and signed-in dashboard. Enable the staging catalog separately after confirming the seed and project identity. Checkout needs the separate PayPal sandbox app, webhook and explicit checkout fixture settings.
4. Run the database verification script in a transaction on staging before inviting real staff, or account for its disposable owner fixture when planning the run. Then verify hosted role access, the dashboard’s catalog and inventory, and the [reservation cleanup schedule](#stage-2-reservation-cleanup).

### Where PayPal credentials go

A Netlify Function is backend code deployed with the site. This repo has functions that create PayPal orders, capture payments and receive PayPal's signed event notifications. The storefront calls the functions over HTTPS. In **Netlify → lisamockup → Project configuration → Environment variables**, add the `PAYPAL_CLIENT_ID` in **Builds and Functions**, and `PAYPAL_CLIENT_SECRET` and `PAYPAL_WEBHOOK_ID` in **Functions** only. Use the `staging` branch context for sandbox values and the **Production** context for the live app at release time. Save credentials in Netlify and redeploy the applicable context. Register each webhook on its matching PayPal app and deploy URL. The current code gates production checkout pending the approved quote and launch work. [Netlify Functions overview](https://docs.netlify.com/build/functions/overview/) · [Function environment variables](https://docs.netlify.com/build/functions/environment-variables/) · [PayPal go-live checklist](https://developer.paypal.com/api/rest/production/)

> [!CAUTION]
> **STRICT EXECUTION & SECRET SAFETY RULES**
> - NEVER execute staging tests, seed scripts, or diagnostic queries against a production database.
> - NEVER commit database passwords, `SUPABASE_SERVICE_ROLE_KEY`, payment secret keys, webhook secrets, or `RESEND_API_KEY` to Git, `netlify.toml`, reports, or chat logs.
> - Configure secrets directly in Supabase Dashboard / Netlify Dashboard scoped strictly to `staging` and `deploy-preview` contexts.

---

## 1. Staging Project Creation Guide (`Lisa Prohect` (ref: vvzexdqycxtkjxxorktr))

1. Sign in to the Supabase Dashboard (`https://supabase.com/dashboard`) under the authorized owner organization.
2. Click **New Project**:
   * **Name:** `Lisa Prohect` (ref: vvzexdqycxtkjxxorktr)
   * **Region:** Select **US East (N. Virginia — `us-east-1`)** to minimize network latency to Netlify serverless functions and Charlotte NC / NYC / Long Island customers.
   * **Database Password:** Generate a strong 24+ character random password stored directly in the owner's password manager (never in repo or chat).
   * **Environment Separation:** Confirm there are zero links or peering connections to any production database. Record only the non-secret 20-character staging project reference `<staging-ref>` from `https://<staging-ref>.supabase.co`.
3. **Authentication Hardening Settings (`Authentication > Providers & Settings`):**
   * **Providers > Email:** Enable Email provider; set **Confirm email = ON**.
   * **User Signups (`Authentication > Sign In / Providers > User Signups`):** Set **Allow new users to sign up = OFF** (even though DB triggers block privilege escalation independently, disable public registration as defense-in-depth).
   * **Site URL & Redirect URLs:** Set Site URL to the staging Netlify URL (`https://staging--<site>.netlify.app` or custom staging URL); do NOT add `https://www.lisanicoleny.com` in the staging Supabase project.
   * **JWT Expiry:** Keep default `3600` seconds (1 hour) with automatic refresh token rotation enabled.
4. **API Settings (`Project Settings > API`):**
   * Copy `Project URL` (`https://<staging-ref>.supabase.co`) and `anon public` key for **Staging Builds + Functions**.
   * Copy `service_role` secret key for **Netlify Functions Only (`staging` & `deploy-preview` scopes — NEVER in frontend JS or Builds)**.
5. **Backups & Recovery:**
   * Note Supabase free/starter tiers provide daily snapshots (or point-in-time recovery on Pro+); before running schema changes on future production launch, take an explicit manual SQL dump backup (`pg_dump` or Supabase Backup) first.

---

## 2. Authoritative Migration Sequence

Execute migrations strictly in exact lexical timestamp order in the **Staging SQL Editor** (or `supabase db push` linked exclusively to `Lisa Prohect` (ref: vvzexdqycxtkjxxorktr)):

| Step | Migration File | Purpose |
| :---: | :--- | :--- |
| **1** | `supabase/migrations/20261127000001_initial_commerce_schema.sql` | Creates `pgcrypto` extension, 25 public commerce/auth/outbox/audit tables, concurrency-safe single-owner partial unique index `uq_profiles_single_owner`, FK `fk_inventory_reservations_order`, 17 performance indexes, hardened `public.*` role predicates (`SET search_path = ''`), `handle_new_auth_user()` & `enforce_profile_role_security()` triggers, owner-only `assign_staff_role()`/`revoke_staff_role()` RPCs, atomic inventory locking RPCs (`service_role` only), granular RLS policies across all 25 tables, and `storage.buckets` (`product-media`, `blog-media`, 5 MB max, strict MIME allowlist) + `storage.objects` policies. |
| **2** | `supabase/migrations/20261127000002_seed_existing_catalog_and_blog.sql` | Idempotent staging seed (`ON CONFLICT DO NOTHING`) for 5 categories, 24 products (synthetic 30-unit staging stock explicitly flagged in `site_settings.internal_inventory_seed_mode`), 10 blog categories, and 10 blog posts. Contains zero unapproved tax/shipping rates or hardcoded owner UIDs. |

---

## 3. Step-by-Step Staging Execution Runbook (Wait for Phase 14 Approval Before Running)

1. **Create Staging Supabase Project:** Provision `Lisa Prohect` (ref: vvzexdqycxtkjxxorktr) per Section 1. Record non-secret project ref.
2. **Verify Clean Empty Connection:** Confirm `SELECT current_database(), current_user;` shows staging instance.
3. **Apply Schema Migration:** Paste and execute `20261127000001_initial_commerce_schema.sql` in `Lisa Prohect` (ref: vvzexdqycxtkjxxorktr) SQL Editor.
   * *Expected:* Zero errors; confirm `permission denied for schema auth` or `must be owner of table objects` does NOT occur (custom helpers reside in `public`, and `ALTER TABLE storage.objects` is omitted).
4. **Apply Seed Data Migration:** Paste and execute `20261127000002_seed_existing_catalog_and_blog.sql`.
   * *Expected:* 5 categories, 24 products, 24 variants, 24 inventory rows, 10 blog categories, 10 blog posts inserted idempotently.
5. **Run PostgreSQL Verification Suite (`scripts/verify_postgres_phase14.sql`):**
   * Execute inside SQL Editor. Note the script runs inside `BEGIN; ... ROLLBACK;` so test accounts leave no leftover records.
   * *Expected:* `NOTICE: PASS [Part 1]` and `PASS [Part 2]: All 10 Owner Provisioning & Role Escalation cases passed against PostgreSQL!`.
6. **Provision Lisa Nicole's Real Owner Account:**
   * Go to **Authentication > Users > Add user > Send invitation** for `Lisanicolenyllc@gmail.com`.
   * Verify trigger execution: `SELECT id, email, role FROM public.profiles;` shows Lisa's UUID with `role = 'owner'`, and `SELECT action, details FROM public.audit_logs;` shows `owner_auto_provisioned`.
   * Lisa accepts the invite email and sets her password.
7. **Execute Live PostgREST & Storage HTTP Verification (`scripts/verify_postgrest_rls.py`):**
   * Create temporary non-privileged test users (customer, editor, manager) in staging only; promote editor & manager via `assign_staff_role(...)` signed in as Lisa; obtain JWTs; execute `python3 scripts/verify_postgrest_rls.py` to test real HTTP authorization across all 5 identities. Clean up temporary staff/customer test users afterwards.
8. **Verify Admin Login on `/admin/index.html`:**
   * Load staging site `/admin/index.html`, authenticate as Lisa Nicole (`Lisanicolenyllc@gmail.com`), verify dashboard views load per `owner` permissions, verify logout clears JWT, and verify customer/unauthorized login is rejected.
9. **Verify Storage Buckets & Object Policies:**
   * Confirm `product-media` and `blog-media` exist in Supabase Storage with 5 MB max size and allowed MIME types `image/jpeg, image/png, image/webp, image/avif` (blocking HTML/SVG uploads).
10. **Confirm Production Isolation:** Verify Netlify `staging` deploy env vars contain ONLY `<staging-ref>` and `PROD_SUPABASE_PROJECT_REF` is set so any cross-connection fails closed.

---

## 4. Owner Recovery & Rollback Procedures

### A. Owner Account Recovery (Without Data Loss)
If Lisa cannot access her account or an auth mismatch occurred:
1. Never delete customer, order, audit, or payment rows (`customers.auth_user_id` and `audit_logs.actor_id` use `ON DELETE SET NULL`, never cascading deletes onto business records).
2. Use Supabase's standard password reset (`resetPasswordForEmail`) first if Lisa simply forgot her password.
3. If her old `auth.users` identity is permanently compromised:
   * Ban/disable the compromised `auth.users` record immediately in Supabase Dashboard (`Banned until = forever`).
   * Invite/create Lisa's verified replacement `auth.users` account (`Lisanicolenyllc@gmail.com` or approved alias).
   * In a single audited SQL transaction as `postgres`: update `public.profiles` linking the new verified `auth.users.id` (disabling old staff access) and log an explicit `'owner_manual_recovery'` row in `public.audit_logs`.

### B. Staging Database Migration Rollback
If a schema defect appears during initial `Lisa Prohect` (ref: vvzexdqycxtkjxxorktr) testing before any real usage:
* Reset staging cleanly by dropping/recreating the staging project or executing an inverse DDL teardown (`DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users; DROP TRIGGER IF EXISTS on_auth_user_verified ON auth.users;`) and dropping `public` commerce tables in reverse FK dependency order, restoring from pre-migration backup snapshot if seed/test data must be kept.

---

## 5. Resend Transactional Email Verification Checklist (Pre-Phase 17)

Configuring `RESEND_API_KEY` in Netlify does **not** prove delivery capability. Before enabling email testing in Phase 17:
1. **Domain DNS Verification:** Verify `lisanicoleny.com` SPF, DKIM, and DMARC records inside Resend Dashboard (`Domains > Verified`).
2. **Sender Identity (`RESEND_FROM_EMAIL`):** Must belong to the verified domain (default `Lisa Nicole NY <orders@lisanicoleny.com>`).
3. **Staging Recipient Restriction:** Staging serverless worker (`netlify/functions/send-transactional-email.js`) requires `STAGING_ALLOWED_RECIPIENTS` (comma-separated test addresses) in non-production contexts and blocks/marks failed any non-allowlisted recipient so staging tests never spam real clients.
4. **Duplicate Prevention & Retries:** Worker tracks `delivery_status` (`pending` -> `delivered` / `failed`), retries up to 5 times, logs `provider_id:<resend_id>`, prefixes staging subjects `[SANDBOX TEST]`, and inserts an urgent `system_alert` notification into `public.notifications` if max retries are exhausted.

---

## 6. Phase 15 Required Implementation: Checkout-to-Database Integration Blueprint

Currently (`create-stripe-checkout.js`, `paypal-create-order.js`, `paypal-capture-order.js`), server pricing still reads the in-memory `AUTHORITATIVE_CATALOG` dictionary and does not yet write `pending` orders + inventory holds into Supabase before creating the Stripe/PayPal checkout session. **Before live payments or Phase 17 acceptance testing, Phase 15 must implement:**

1. Read live product, variant (`variant_id`), and current `COALESCE(sale_price_cents, price_cents)` prices directly from Supabase `products` & `product_variants` (ignoring any browser price input).
2. Read approved shipping/free-shipping/tax config cleanly from `site_settings` once approved by Lisa Nicole.
3. Validate availability and create a `customers` + `orders` (`payment_status = 'pending'`, `fulfilment_status = 'unfulfilled'`, `is_test_order = true` in staging) + `order_items` + `order_addresses` record using `SUPABASE_SERVICE_ROLE_KEY`.
4. Call `reserve_inventory_for_order(order_id, variant_id, quantity, 15)` atomically; roll back/cancel the pending order and return HTTP `409 Conflict` if any requested shade lacks stock (BEFORE creating Stripe Session or PayPal Order).
5. Create Stripe Checkout Session or PayPal Order and persist `provider_session_id` / PayPal `orderID` + `payments` (`requires_payment`) row linked to `order_id`.
6. Execute `finalize_inventory_deduction(order_id)` inside verified `stripe-webhook.js` and PayPal `paypal-webhook.js` / capture handlers, preserving `payment_status = 'paid'` + flagging `unfulfilled` & `[STOCK CONFLICT]` alerts if late payment arrives after 15-minute reservation expiry, and scheduling `release_expired_reservations()` cleanup.
7. Queue transactional confirmation & merchant alert emails into `public.email_outbox` cleanly on authoritative payment completion.

### Stage 2 reservation cleanup

On the verified staging project `vvzexdqycxtkjxxorktr`, enable Supabase Cron and run the following in its SQL editor after the Stage 2 migrations have been applied. Five-minute UTC intervals reclaim the 15-minute holds in batches of up to 100. The function runs inside Postgres, and execution is restricted to the database operator and service role. See [Supabase Cron](https://supabase.com/docs/guides/cron).

```sql
SELECT cron.schedule(
  'lisa-staging-reservation-expiry',
  '*/5 * * * *',
  $$SELECT public.release_expired_reservations()$$
);

SELECT run.status, run.start_time, run.end_time
FROM cron.job_run_details run
JOIN cron.job job USING (jobid)
WHERE job.jobname = 'lisa-staging-reservation-expiry'
ORDER BY run.start_time DESC LIMIT 10;
```

Verify a successful run against an expired test reservation, then verify a subsequent run produces no duplicate release movement. To stop the staging schedule, run `SELECT cron.unschedule('lisa-staging-reservation-expiry');`.
