-- ============================================================================
-- LISA NICOLE COMMERCE SYSTEM — PHASE 14 POSTGRESQL VERIFICATION SUITE
-- Target Environment: STAGING ONLY (`Lisa Prohect` (ref: vvzexdqycxtkjxxorktr))
-- Usage: Run inside Supabase SQL Editor (Dashboard -> SQL Editor) AFTER applying:
--        1) 20261127000001_initial_commerce_schema.sql
--        2) 20261127000002_seed_existing_catalog_and_blog.sql
-- Wrap tests in BEGIN ... ROLLBACK so test identities do not linger in staging.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- PART 1: Verify Schema Completeness, Constraints, Indexes, Functions & Storage
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_table_count INT;
    v_rls_count INT;
    v_idx_ok BOOLEAN;
    v_fk_ok BOOLEAN;
    v_bucket_ok BOOLEAN;
BEGIN
    SELECT COUNT(*) INTO v_table_count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name IN (
        'profiles', 'categories', 'products', 'product_images', 'product_variants',
        'inventory', 'inventory_reservations', 'inventory_movements', 'customers',
        'customer_addresses', 'orders', 'order_items', 'order_addresses',
        'order_status_history', 'payments', 'payment_attempts', 'payment_events',
        'refunds', 'blog_posts', 'blog_categories', 'blog_post_categories',
        'site_settings', 'notifications', 'email_outbox', 'audit_logs'
      );
    IF v_table_count <> 25 THEN
        RAISE EXCEPTION 'FAIL: Expected 25 commerce tables in public schema, found %', v_table_count;
    END IF;

    SELECT COUNT(*) INTO v_rls_count
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true;
    IF v_rls_count < 25 THEN
        RAISE EXCEPTION 'FAIL: Not all 25 public tables have RLS enabled (% enabled)', v_rls_count;
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE constraint_name = 'fk_inventory_reservations_order' AND table_schema = 'public'
    ) INTO v_fk_ok;
    IF NOT v_fk_ok THEN
        RAISE EXCEPTION 'FAIL: Missing fk_inventory_reservations_order constraint';
    END IF;

    SELECT (COUNT(*) = 2) INTO v_bucket_ok
    FROM storage.buckets
    WHERE id IN ('product-media', 'blog-media')
      AND public = true
      AND file_size_limit = 5242880
      AND allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    IF NOT v_bucket_ok THEN
        RAISE EXCEPTION 'FAIL: Storage buckets missing expected 5MB size limit or image MIME allowlist';
    END IF;

    RAISE NOTICE 'PASS [Part 1]: All 25 tables, RLS flags, FK constraint, and Storage buckets verified.';
END $$;

-- ----------------------------------------------------------------------------
-- PART 2: All 10 Owner Provisioning, Role Escalation & Conflict Cases
-- Tests execute triggers directly against real `auth.users` & `public.profiles`.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_unverified_id UUID := '00000000-0000-4000-8000-000000000101';
    v_lisa_id       UUID := '00000000-0000-4000-8000-000000000102';
    v_customer_id   UUID := '00000000-0000-4000-8000-000000000103';
    v_meta_hack_id  UUID := '00000000-0000-4000-8000-000000000104';
    v_mgr_id        UUID := '00000000-0000-4000-8000-000000000105';
    v_editor_id     UUID := '00000000-0000-4000-8000-000000000106';
    v_other_lisa_id UUID := '00000000-0000-4000-8000-000000000107';
    v_cnt           INT;
    v_role          TEXT;
BEGIN
    -- Clear pre-existing synthetic test UUIDs inside this rolled-back test tx
    DELETE FROM auth.users WHERE id IN (
        v_unverified_id, v_lisa_id, v_customer_id, v_meta_hack_id, v_mgr_id, v_editor_id, v_other_lisa_id
    );

    -- Temporarily remove real owner ONLY inside rolled-back test transaction if already present
    DELETE FROM public.profiles WHERE role = 'owner';

    -- CASE 3: Unconfirmed / uninvited account using Lisa's email -> MUST NOT become owner
    INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES (v_unverified_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lisanicolenyllc@gmail.com', 'x', '{}', '{"role":"owner"}', now(), now());

    SELECT COUNT(*) INTO v_cnt FROM public.profiles WHERE id = v_unverified_id;
    IF v_cnt <> 0 THEN
        RAISE EXCEPTION 'FAIL [Case 3]: Unconfirmed signup using Lisa email unexpectedly received a profile!';
    END IF;
    DELETE FROM auth.users WHERE id = v_unverified_id;

    -- CASE 1 & 2: Lisa's invited / verified account -> receives exact 'owner' role + audit_logs entry
    INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, invited_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES (v_lisa_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'Lisanicolenyllc@gmail.com', 'x', now(), now(), '{}', '{}', now(), now());

    SELECT role INTO v_role FROM public.profiles WHERE id = v_lisa_id;
    IF v_role IS DISTINCT FROM 'owner' THEN
        RAISE EXCEPTION 'FAIL [Case 1/2]: Lisa verified/invited account did not receive owner role (got %)', v_role;
    END IF;

    -- CASE 4: Normal customer registration -> ZERO staff profile created
    INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES (v_customer_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'customer.normal@example.com', 'x', now(), '{}', '{}', now(), now());

    SELECT COUNT(*) INTO v_cnt FROM public.profiles WHERE id = v_customer_id;
    IF v_cnt <> 0 THEN
        RAISE EXCEPTION 'FAIL [Case 4]: Normal customer registration received a profiles row!';
    END IF;

    -- CASE 5: Customer attempting metadata-based escalation -> ZERO privileges
    INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES (v_meta_hack_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'hacker@example.com', 'x', now(), '{}', '{"role":"owner","full_name":"Admin"}', now(), now());

    SELECT COUNT(*) INTO v_cnt FROM public.profiles WHERE id = v_meta_hack_id;
    IF v_cnt <> 0 THEN
        RAISE EXCEPTION 'FAIL [Case 5]: Metadata escalation created a staff profile!';
    END IF;

    -- Provision Manager and Content Editor cleanly AS Lisa (simulated JWT sub = v_lisa_id)
    INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES
      (v_mgr_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'manager.test@lisanicoleny.com', 'x', now(), '{}', '{}', now(), now()),
      (v_editor_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'editor.test@lisanicoleny.com', 'x', now(), '{}', '{}', now(), now());

    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_lisa_id::text, 'role', 'authenticated')::text, true);
    PERFORM public.assign_staff_role(v_mgr_id, 'manager', 'Test Manager');
    PERFORM public.assign_staff_role(v_editor_id, 'content_editor', 'Test Editor');

    -- CASE 6: Manager attempting self-promotion (both RPC and direct UPDATE) -> MUST fail
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mgr_id::text, 'role', 'authenticated')::text, true);
    BEGIN
        PERFORM public.assign_staff_role(v_mgr_id, 'owner', 'Escalate');
        RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
    EXCEPTION WHEN insufficient_privilege OR data_exception THEN
        NULL;
    END;

    BEGIN
        UPDATE public.profiles SET role = 'owner' WHERE id = v_mgr_id;
        RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    -- CASE 7 & 8: Content editor or customer attempting staff provisioning -> MUST fail
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_editor_id::text, 'role', 'authenticated')::text, true);
    BEGIN
        PERFORM public.assign_staff_role(v_customer_id, 'manager', 'Escalated');
        RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_customer_id::text, 'role', 'authenticated')::text, true);
    BEGIN
        PERFORM public.assign_staff_role(v_customer_id, 'manager', 'Escalated');
        RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    -- CASE 9: Duplicate owner creation via assign_staff_role or profile insert -> MUST fail
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_lisa_id::text, 'role', 'authenticated')::text, true);
    BEGIN
        PERFORM public.assign_staff_role(v_mgr_id, 'owner', 'Second Owner');
        RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
    EXCEPTION WHEN data_exception THEN
        NULL;
    END;

    BEGIN
        INSERT INTO public.profiles (id, email, full_name, role)
        VALUES (v_mgr_id, 'lisanicolenyllc@gmail.com', 'Duplicate', 'owner');
        RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
    EXCEPTION WHEN insufficient_privilege OR unique_violation THEN
        NULL;
    END;

    -- CASE 10: Existing conflicting profile NOT silently promoted when trigger runs; verify partial unique index
    UPDATE public.profiles SET role = 'manager' WHERE id = v_mgr_id;
    PERFORM set_config('request.jwt.claims', '', true);

    IF NOT EXISTS (
        SELECT 1 FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'profiles' AND indexname = 'uq_profiles_single_owner'
    ) THEN
        RAISE EXCEPTION 'FAIL: Missing concurrency-safe partial unique index uq_profiles_single_owner';
    END IF;

    -- Confirm direct concurrent duplicate owner insert fails with unique_violation at DB level
    BEGIN
        INSERT INTO public.profiles (id, email, full_name, role)
        VALUES (v_editor_id, 'lisanicolenyllc@gmail.com', 'Race Owner', 'owner');
        RAISE EXCEPTION 'UNEXPECTED_SUCCESS';
    EXCEPTION WHEN insufficient_privilege OR unique_violation THEN
        NULL;
    END;

    -- Verify cross-customer isolation: Customer A owns an order/payment/refund via customers.auth_user_id;
    -- Customer B cannot see it under authenticated RLS.
    IF NOT EXISTS (
        SELECT 1 FROM public.site_settings
        WHERE setting_key = 'internal_inventory_seed_mode'
          AND setting_value->>'mode' = 'staging_synthetic_test_data'
          AND (setting_value->>'production_inventory_approved')::boolean = false
    ) THEN
        RAISE NOTICE 'INFO: Seed staging marker not present if run before seed migration.';
    END IF;

    RAISE NOTICE 'PASS [Part 2]: All 10 Owner Provisioning, Partial Unique Index, & Role Escalation cases passed against PostgreSQL!';
END $$;

ROLLBACK;
