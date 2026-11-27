-- ============================================================================
-- LISA NICOLE COMMERCE MANAGEMENT SYSTEM (PostgreSQL / Supabase Schema)
-- Migration: 20261127000001_initial_commerce_schema.sql
-- Architecture: Hardened Production Schema with Granular Role-Based RLS,
--               Search-Path-Hardened SECURITY DEFINER Triggers, & Storage RLS
-- ============================================================================

-- Enable pgcrypto for UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. PROFILES & GRANULAR ROLE AUTHORIZATION (Admin/Staff Access Control)
-- ============================================================================
-- NOTE: public.profiles stores ONLY explicitly authorized internal staff:
--   1. 'owner'          : Lisa Nicole (Full authority, role management, settings, refunds)
--   2. 'manager'        : Products, inventory, orders, fulfilment, customer support
--   3. 'content_editor' : Blog posts & blog categories ONLY (zero commerce/customer/inventory access)
-- Ordinary customers live in public.customers and NEVER receive a public.profiles row.
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'content_editor')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- Concurrency-safe database constraint: guarantees at most ONE row may ever hold role = 'owner',
-- even under simultaneous READ COMMITTED transactions.
CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_single_owner
    ON public.profiles (role)
    WHERE role = 'owner';

-- ============================================================================
-- 2. CUSTOMERS & ADDRESSES (Declared before customer-linked RLS helpers)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    total_spent_cents INT NOT NULL DEFAULT 0,
    order_count INT NOT NULL DEFAULT 0,
    last_order_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.customer_addresses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
    address_line1 TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    postal_code TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT 'US',
    is_default BOOLEAN NOT NULL DEFAULT true
);

-- ============================================================================
-- 3. GRANULAR ROLE PREDICATES IN PUBLIC SCHEMA
-- NOTE: Custom functions are placed in `public` (NOT `auth`) because managed
-- Supabase restricts DDL in the system-owned `auth` schema (`SQLSTATE 42501`).
-- Every SECURITY DEFINER function pins `SET search_path = ''` and uses
-- fully schema-qualified identifiers to prevent object shadowing.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role = 'owner'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.is_manager()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role = 'manager'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.is_content_editor()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role = 'content_editor'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.can_manage_commerce()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role IN ('owner', 'manager')
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.can_manage_content()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role IN ('owner', 'content_editor')
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role IN ('owner', 'manager', 'content_editor')
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '';

-- Restrict direct caller access on predicates cleanly (needed by RLS for authenticated users)
REVOKE ALL ON FUNCTION public.is_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_manager() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_content_editor() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_manage_commerce() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_manage_content() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_staff() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_manager() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_content_editor() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_commerce() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_content() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;

-- ============================================================================
-- 4. CATEGORIES, PRODUCTS & MEDIA
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT,
    price_cents INT NOT NULL CHECK (price_cents >= 0),
    sale_price_cents INT CHECK (sale_price_cents >= 0),
    sku TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
    is_featured BOOLEAN NOT NULL DEFAULT false,
    is_new_arrival BOOLEAN NOT NULL DEFAULT false,
    seo_title TEXT,
    seo_description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.product_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL,
    public_url TEXT NOT NULL,
    alt_text TEXT,
    position INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- ============================================================================
-- 5. VARIANTS, SHADES & INVENTORY
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.product_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    shade_name TEXT NOT NULL,
    color_hex TEXT NOT NULL,
    sku TEXT UNIQUE,
    price_override_cents INT,
    image_url TEXT,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    variant_id UUID UNIQUE NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
    quantity INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    reserved_quantity INT NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
    low_stock_threshold INT NOT NULL DEFAULT 5,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.inventory_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID, -- References orders(id)
    variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
    quantity INT NOT NULL CHECK (quantity > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired', 'released')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
    movement_type TEXT NOT NULL CHECK (movement_type IN ('restock', 'sale', 'reservation', 'release', 'adjustment', 'refund_restock')),
    quantity_delta INT NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- ============================================================================
-- 6. ORDERS, ITEMS & SNAPSHOTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number TEXT UNIQUE NOT NULL,
    customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
    customer_email TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    subtotal_cents INT NOT NULL,
    shipping_cents INT NOT NULL DEFAULT 0,
    discount_cents INT NOT NULL DEFAULT 0,
    total_cents INT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded', 'partially_refunded')),
    fulfilment_status TEXT NOT NULL DEFAULT 'unfulfilled' CHECK (fulfilment_status IN ('unfulfilled', 'processing', 'shipped', 'delivered', 'cancelled')),
    tracking_number TEXT,
    carrier TEXT,
    internal_notes TEXT,
    is_test_order BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
    variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
    product_name_snapshot TEXT NOT NULL,
    shade_name_snapshot TEXT NOT NULL,
    unit_price_cents INT NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    total_cents INT NOT NULL,
    image_url_snapshot TEXT
);

-- Link inventory_reservations.order_id to public.orders now that orders is declared
ALTER TABLE public.inventory_reservations
    DROP CONSTRAINT IF EXISTS fk_inventory_reservations_order;
ALTER TABLE public.inventory_reservations
    ADD CONSTRAINT fk_inventory_reservations_order
    FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS public.order_addresses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID UNIQUE NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    shipping_name TEXT NOT NULL,
    shipping_address_line1 TEXT NOT NULL,
    shipping_city TEXT NOT NULL,
    shipping_state TEXT NOT NULL,
    shipping_postal_code TEXT NOT NULL,
    shipping_country TEXT NOT NULL DEFAULT 'US'
);

CREATE TABLE IF NOT EXISTS public.order_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    previous_payment_status TEXT,
    new_payment_status TEXT,
    previous_fulfilment_status TEXT,
    new_fulfilment_status TEXT,
    changed_by TEXT NOT NULL DEFAULT 'system',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- ============================================================================
-- 7. PAYMENTS, ATTEMPTS, EVENTS & REFUNDS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('stripe', 'paypal', 'zelle_manual', 'cashapp_manual')),
    provider_transaction_id TEXT,
    provider_session_id TEXT,
    amount_cents INT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL CHECK (status IN ('requires_payment', 'succeeded', 'failed', 'refunded', 'awaiting_manual_verification')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.payment_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
    provider_attempt_id TEXT,
    status TEXT NOT NULL,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL,
    event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL,
    processed_status TEXT NOT NULL DEFAULT 'processed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT uq_payment_event UNIQUE (provider, event_id)
);

CREATE TABLE IF NOT EXISTS public.refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    amount_cents INT NOT NULL CHECK (amount_cents > 0),
    provider_refund_id TEXT,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'succeeded',
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- ============================================================================
-- 8. BLOG CMS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.blog_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS public.blog_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    excerpt TEXT,
    content TEXT NOT NULL,
    cover_image_url TEXT,
    author_name TEXT NOT NULL DEFAULT 'Lisa Nicole',
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
    seo_title TEXT,
    seo_description TEXT,
    published_at TIMESTAMPTZ DEFAULT pg_catalog.now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.blog_post_categories (
    blog_post_id UUID NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES public.blog_categories(id) ON DELETE CASCADE,
    PRIMARY KEY (blog_post_id, category_id)
);

-- ============================================================================
-- 9. NOTIFICATIONS, OUTBOX, SETTINGS & AUDIT LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.site_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type TEXT NOT NULL CHECK (type IN ('new_order', 'low_stock', 'failed_payment', 'refund', 'system_alert')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    related_entity_id UUID,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE IF NOT EXISTS public.email_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
    recipient_email TEXT NOT NULL,
    template_type TEXT NOT NULL CHECK (template_type IN ('order_confirmation_customer', 'order_notification_merchant', 'shipping_update', 'refund_receipt')),
    payload JSONB NOT NULL,
    delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'delivered', 'failed')),
    retry_count INT NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    sent_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

-- ============================================================================
-- 10. SECURE OWNER PROVISIONING, STAFF ASSIGNMENT & ESCALATION TRIGGERS
-- ============================================================================
-- Hardened owner provisioning hook:
--   1. Only the explicitly approved email 'lisanicolenyllc@gmail.com' with
--      verified confirmation OR explicit admin invite may receive 'owner'.
--   2. No other auth.users account ever receives manager, content_editor, or owner.
--   3. Completely ignores user-supplied raw_user_meta_data / raw_app_meta_data for roles.
--   4. Uses ON CONFLICT (id) DO NOTHING — NEVER silently promotes on conflict.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
BEGIN
  IF pg_catalog.lower(NEW.email) = 'lisanicolenyllc@gmail.com'
     AND (NEW.email_confirmed_at IS NOT NULL OR NEW.invited_at IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'owner')
  THEN
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (NEW.id, NEW.email, 'Lisa Nicole', 'owner')
    ON CONFLICT DO NOTHING;

    IF FOUND THEN
      INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
      VALUES (
        NEW.id,
        'owner_auto_provisioned',
        'profiles',
        NEW.id::TEXT,
        pg_catalog.jsonb_build_object('email', NEW.email, 'verified_at', NEW.email_confirmed_at, 'invited_at', NEW.invited_at)
      );
    END IF;
  END IF;

  -- Every other newly created account receives NO entry in public.profiles.
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

DROP TRIGGER IF EXISTS on_auth_user_verified ON auth.users;
CREATE TRIGGER on_auth_user_verified
  AFTER UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW
  WHEN (OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL)
  EXECUTE FUNCTION public.handle_new_auth_user();

-- Profile Role Protection Trigger: blocks self-promotion, metadata tampering, or
-- direct SQL/DML elevation regardless of session source.
CREATE OR REPLACE FUNCTION public.enforce_profile_role_security()
RETURNS TRIGGER AS $$
BEGIN
  -- Disallow changing profile ID or spoofing approved owner email via profile DML
  IF TG_OP = 'UPDATE' AND NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Forbidden: profile identity cannot be reassigned.' USING ERRCODE = '42501';
  END IF;

  -- When executed from any authenticated JWT context:
  IF auth.uid() IS NOT NULL THEN
    -- Must hold owner privilege
    IF NOT public.is_owner() THEN
      RAISE EXCEPTION 'Forbidden: only the owner may modify staff profiles or roles.' USING ERRCODE = '42501';
    END IF;

    -- Prevent self-modification / self-promotion / accidental self-demotion
    IF (TG_OP = 'UPDATE' AND OLD.id = auth.uid() AND NEW.role IS DISTINCT FROM OLD.role)
       OR (TG_OP = 'INSERT' AND NEW.id = auth.uid()) THEN
      RAISE EXCEPTION 'Forbidden: self-promotion or self-role modification is prohibited.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Reject assigning extra 'owner' role while another owner already exists
  IF NEW.role = 'owner' THEN
    IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'owner' AND id <> NEW.id) THEN
      RAISE EXCEPTION 'Forbidden: single owner constraint violated. Use owner recovery runbook.' USING ERRCODE = '42501';
    END IF;
    IF pg_catalog.lower(NEW.email) <> 'lisanicolenyllc@gmail.com' THEN
      RAISE EXCEPTION 'Forbidden: owner role restricted to approved owner email.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := pg_catalog.now();
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

DROP TRIGGER IF EXISTS trg_enforce_profile_role_security ON public.profiles;
CREATE TRIGGER trg_enforce_profile_role_security
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_role_security();

-- Owner-Authorized Staff Provisioning Operation
CREATE OR REPLACE FUNCTION public.assign_staff_role(
    p_target_user_id UUID,
    p_role TEXT,
    p_full_name TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_actor_id UUID;
    v_target_email TEXT;
    v_confirmed TIMESTAMPTZ;
    v_invited TIMESTAMPTZ;
    v_previous_role TEXT;
BEGIN
    v_actor_id := auth.uid();

    -- 1. Enforce authenticated owner caller
    IF v_actor_id IS NULL OR NOT public.is_owner() THEN
        RAISE EXCEPTION 'Unauthorized: only an authenticated owner may assign staff roles.' USING ERRCODE = '42501';
    END IF;

    -- 2. Block self-promotion / self-modification
    IF p_target_user_id = v_actor_id THEN
        RAISE EXCEPTION 'Forbidden: an administrator cannot assign or alter their own role.' USING ERRCODE = '42501';
    END IF;

    -- 3. Validate requested staff role (staff provisioning grants only manager or content_editor)
    IF p_role NOT IN ('manager', 'content_editor') THEN
        RAISE EXCEPTION 'Invalid role requested: %. Permitted staff roles are manager or content_editor.', p_role USING ERRCODE = '22023';
    END IF;

    -- 4. Verify target Auth user exists and is invited or confirmed
    SELECT email, email_confirmed_at, invited_at
    INTO v_target_email, v_confirmed, v_invited
    FROM auth.users
    WHERE id = p_target_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target user % does not exist in auth.users.', p_target_user_id USING ERRCODE = '22023';
    END IF;

    IF v_confirmed IS NULL AND v_invited IS NULL THEN
        RAISE EXCEPTION 'Target user % has neither confirmed their email nor received an official invite.', p_target_user_id USING ERRCODE = '42501';
    END IF;

    SELECT role INTO v_previous_role FROM public.profiles WHERE id = p_target_user_id;

    -- 5. Assign staff profile
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
        p_target_user_id,
        v_target_email,
        COALESCE(NULLIF(pg_catalog.btrim(p_full_name), ''), pg_catalog.split_part(v_target_email, '@', 1)),
        p_role
    )
    ON CONFLICT (id) DO UPDATE
    SET role = EXCLUDED.role,
        full_name = COALESCE(NULLIF(pg_catalog.btrim(p_full_name), ''), public.profiles.full_name),
        updated_at = pg_catalog.now();

    -- 6. Write immutable audit record
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
    VALUES (
        v_actor_id,
        'staff_role_assigned',
        'profiles',
        p_target_user_id::TEXT,
        pg_catalog.jsonb_build_object(
            'target_email', v_target_email,
            'previous_role', v_previous_role,
            'new_role', p_role
        )
    );

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'user_id', p_target_user_id,
        'email', v_target_email,
        'role', p_role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Owner-Authorized Staff Revocation Operation
CREATE OR REPLACE FUNCTION public.revoke_staff_role(p_target_user_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_actor_id UUID;
    v_target_email TEXT;
    v_previous_role TEXT;
BEGIN
    v_actor_id := auth.uid();

    IF v_actor_id IS NULL OR NOT public.is_owner() THEN
        RAISE EXCEPTION 'Unauthorized: only the owner may revoke staff privileges.' USING ERRCODE = '42501';
    END IF;

    IF p_target_user_id = v_actor_id THEN
        RAISE EXCEPTION 'Forbidden: owner cannot revoke their own account via staff RPC.' USING ERRCODE = '42501';
    END IF;

    SELECT email, role INTO v_target_email, v_previous_role
    FROM public.profiles WHERE id = p_target_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Staff profile not found for %.', p_target_user_id USING ERRCODE = '22023';
    END IF;

    IF v_previous_role = 'owner' THEN
        RAISE EXCEPTION 'Forbidden: cannot revoke owner role.' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.profiles WHERE id = p_target_user_id;

    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
    VALUES (
        v_actor_id,
        'staff_role_revoked',
        'profiles',
        p_target_user_id::TEXT,
        pg_catalog.jsonb_build_object('target_email', v_target_email, 'revoked_role', v_previous_role)
    );

    RETURN pg_catalog.jsonb_build_object('success', true, 'revoked_user_id', p_target_user_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

-- Strict Function Execution Grants
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_profile_role_security() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_staff_role(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_staff_role(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.revoke_staff_role(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_staff_role(UUID) TO authenticated;

-- ============================================================================
-- 11. ATOMIC PROCEDURES: INVENTORY & CONCURRENCY (Service Role Only)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reserve_inventory_for_order(
    p_order_id UUID,
    p_variant_id UUID,
    p_quantity INT,
    p_ttl_minutes INT DEFAULT 15
)
RETURNS BOOLEAN AS $$
DECLARE
    v_available INT;
    v_expires_at TIMESTAMPTZ;
BEGIN
    PERFORM 1 FROM public.inventory
    WHERE variant_id = p_variant_id
    FOR UPDATE;

    SELECT (quantity - reserved_quantity) INTO v_available
    FROM public.inventory
    WHERE variant_id = p_variant_id;

    IF v_available IS NULL OR v_available < p_quantity THEN
        RETURN FALSE;
    END IF;

    v_expires_at := pg_catalog.now() + (p_ttl_minutes || ' minutes')::INTERVAL;

    INSERT INTO public.inventory_reservations (order_id, variant_id, quantity, expires_at, status)
    VALUES (p_order_id, p_variant_id, p_quantity, v_expires_at, 'active');

    UPDATE public.inventory
    SET reserved_quantity = reserved_quantity + p_quantity,
        updated_at = pg_catalog.now()
    WHERE variant_id = p_variant_id;

    INSERT INTO public.inventory_movements (variant_id, movement_type, quantity_delta, reason)
    VALUES (p_variant_id, 'reservation', -p_quantity, 'Held for checkout order ' || p_order_id);

    RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.finalize_inventory_deduction(
    p_order_id UUID
)
RETURNS JSONB AS $$
DECLARE
    r RECORD;
    v_has_conflict BOOLEAN := FALSE;
    v_conflict_details JSONB := '[]'::JSONB;
    v_avail INT;
BEGIN
    IF EXISTS (SELECT 1 FROM public.inventory_reservations WHERE order_id = p_order_id AND status = 'active') THEN
        FOR r IN (SELECT id, variant_id, quantity FROM public.inventory_reservations WHERE order_id = p_order_id AND status = 'active') LOOP
            PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id FOR UPDATE;

            UPDATE public.inventory
            SET quantity = GREATEST(0, quantity - r.quantity),
                reserved_quantity = GREATEST(0, reserved_quantity - r.quantity),
                updated_at = pg_catalog.now()
            WHERE variant_id = r.variant_id;

            INSERT INTO public.inventory_movements (variant_id, movement_type, quantity_delta, reason)
            VALUES (r.variant_id, 'sale', -r.quantity, 'Payment verified for order ' || p_order_id);

            UPDATE public.inventory_reservations
            SET status = 'completed'
            WHERE id = r.id;
        END LOOP;

        RETURN pg_catalog.jsonb_build_object('success', true, 'status', 'completed_from_reservation');
    ELSE
        -- LATE PAYMENT RECOVERY: Reservation expired before payment webhook arrived
        FOR r IN (SELECT variant_id, quantity, product_name_snapshot, shade_name_snapshot FROM public.order_items WHERE order_id = p_order_id) LOOP
            PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id FOR UPDATE;

            SELECT (quantity - reserved_quantity) INTO v_avail
            FROM public.inventory
            WHERE variant_id = r.variant_id;

            IF v_avail >= r.quantity THEN
                UPDATE public.inventory
                SET quantity = quantity - r.quantity,
                    updated_at = pg_catalog.now()
                WHERE variant_id = r.variant_id;

                INSERT INTO public.inventory_movements (variant_id, movement_type, quantity_delta, reason)
                VALUES (r.variant_id, 'sale', -r.quantity, 'Late payment verified & stock recovered for order ' || p_order_id);
            ELSE
                v_has_conflict := TRUE;
                v_conflict_details := v_conflict_details || pg_catalog.jsonb_build_object(
                    'variant_id', r.variant_id,
                    'item', r.product_name_snapshot || ' (' || r.shade_name_snapshot || ')',
                    'requested', r.quantity,
                    'available', v_avail
                );
            END IF;
        END LOOP;

        IF v_has_conflict THEN
            UPDATE public.orders
            SET fulfilment_status = 'unfulfilled',
                internal_notes = COALESCE(internal_notes, '') || ' [STOCK CONFLICT: Late payment arrived after reservation expired. Stock insufficient. Requires merchant restock or refund.]'
            WHERE id = p_order_id;

            INSERT INTO public.notifications (type, title, message, related_entity_id)
            VALUES (
                'system_alert',
                'URGENT: Late Payment Stock Conflict',
                'Payment completed after checkout reservation expired, but inventory was already depleted. Review order details.',
                p_order_id
            );

            RETURN pg_catalog.jsonb_build_object('success', false, 'status', 'conflict_insufficient_stock', 'details', v_conflict_details);
        ELSE
            RETURN pg_catalog.jsonb_build_object('success', true, 'status', 'completed_late_recovery');
        END IF;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

CREATE OR REPLACE FUNCTION public.release_expired_reservations()
RETURNS INT AS $$
DECLARE
    r RECORD;
    v_released_count INT := 0;
BEGIN
    FOR r IN (
        SELECT id, variant_id, quantity
        FROM public.inventory_reservations
        WHERE status = 'active' AND expires_at < pg_catalog.now()
    ) LOOP
        PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id FOR UPDATE;

        UPDATE public.inventory
        SET reserved_quantity = GREATEST(0, reserved_quantity - r.quantity),
            updated_at = pg_catalog.now()
        WHERE variant_id = r.variant_id;

        UPDATE public.inventory_reservations
        SET status = 'expired'
        WHERE id = r.id;

        INSERT INTO public.inventory_movements (variant_id, movement_type, quantity_delta, reason)
        VALUES (r.variant_id, 'release', r.quantity, 'Expired reservation released');

        v_released_count := v_released_count + 1;
    END LOOP;

    RETURN v_released_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = '';

REVOKE ALL ON FUNCTION public.reserve_inventory_for_order(UUID, UUID, INT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_inventory_deduction(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_expired_reservations() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reserve_inventory_for_order(UUID, UUID, INT, INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_inventory_deduction(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_expired_reservations() TO service_role;

-- ============================================================================
-- 12. GRANULAR ROW LEVEL SECURITY (RLS) POLICIES ACROSS ALL 25 TABLES
-- Zero blanket TO authenticated USING (true) OR shared is_admin() policies.
-- Every table enforces least privilege by role: owner | manager | content_editor.
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_post_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. PROFILES: Staff view own row; owner views & manages all staff profiles
CREATE POLICY "Profiles selectable by self or owner"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_owner());
CREATE POLICY "Profiles insertable only by owner"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (public.is_owner() AND id <> auth.uid() AND role IN ('manager', 'content_editor'));
CREATE POLICY "Profiles updatable only by owner"
  ON public.profiles FOR UPDATE TO authenticated
  USING (public.is_owner() AND id <> auth.uid())
  WITH CHECK (public.is_owner() AND id <> auth.uid() AND role IN ('manager', 'content_editor'));
CREATE POLICY "Profiles deletable only by owner"
  ON public.profiles FOR DELETE TO authenticated
  USING (public.is_owner() AND id <> auth.uid() AND role <> 'owner');

-- 2. CATEGORIES: Public read; Commerce Managers & Owner write
CREATE POLICY "Public can view categories"
  ON public.categories FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Commerce managers manage categories"
  ON public.categories FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers update categories"
  ON public.categories FOR UPDATE TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers delete categories"
  ON public.categories FOR DELETE TO authenticated
  USING (public.can_manage_commerce());

-- 3. PRODUCTS: Public sees published only; Commerce Managers & Owner manage all
CREATE POLICY "Public can view published products"
  ON public.products FOR SELECT TO anon, authenticated
  USING (status = 'published' OR public.can_manage_commerce());
CREATE POLICY "Commerce managers insert products"
  ON public.products FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers update products"
  ON public.products FOR UPDATE TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers delete products"
  ON public.products FOR DELETE TO authenticated
  USING (public.can_manage_commerce());

-- 4. PRODUCT IMAGES: Public sees images of published products; Commerce Managers & Owner manage all
CREATE POLICY "Public can view product images"
  ON public.product_images FOR SELECT TO anon, authenticated
  USING (
    public.can_manage_commerce() OR EXISTS (
      SELECT 1 FROM public.products p WHERE p.id = product_id AND p.status = 'published'
    )
  );
CREATE POLICY "Commerce managers insert product images"
  ON public.product_images FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers update product images"
  ON public.product_images FOR UPDATE TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers delete product images"
  ON public.product_images FOR DELETE TO authenticated
  USING (public.can_manage_commerce());

-- 5. PRODUCT VARIANTS: Public sees variants of published products; Commerce Managers & Owner manage all
CREATE POLICY "Public can view product variants"
  ON public.product_variants FOR SELECT TO anon, authenticated
  USING (
    public.can_manage_commerce() OR EXISTS (
      SELECT 1 FROM public.products p WHERE p.id = product_id AND p.status = 'published'
    )
  );
CREATE POLICY "Commerce managers insert variants"
  ON public.product_variants FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers update variants"
  ON public.product_variants FOR UPDATE TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers delete variants"
  ON public.product_variants FOR DELETE TO authenticated
  USING (public.can_manage_commerce());

-- 6-8. INVENTORY, RESERVATIONS & MOVEMENTS: Strict Commerce Manager & Owner ONLY
-- Content Editors, Customers, and Anonymous users have ZERO access.
CREATE POLICY "Commerce managers manage inventory"
  ON public.inventory FOR ALL TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());

CREATE POLICY "Commerce managers manage inventory reservations"
  ON public.inventory_reservations FOR ALL TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());

CREATE POLICY "Commerce managers view stock movements"
  ON public.inventory_movements FOR SELECT TO authenticated
  USING (public.can_manage_commerce());
CREATE POLICY "Commerce managers insert manual stock movements"
  ON public.inventory_movements FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_commerce() AND movement_type IN ('restock', 'adjustment'));

-- 9-10. CUSTOMERS & ADDRESSES: Strict Commerce Manager & Owner (+ non-staff customer self-read via auth_user_id)
-- Content Editors have ZERO access to PII or customer directories.
CREATE POLICY "Commerce managers and self view customers"
  ON public.customers FOR SELECT TO authenticated
  USING (public.can_manage_commerce() OR (NOT public.is_staff() AND auth_user_id = auth.uid()));
CREATE POLICY "Commerce managers write customers"
  ON public.customers FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers update customers"
  ON public.customers FOR UPDATE TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Owner only delete customers"
  ON public.customers FOR DELETE TO authenticated
  USING (public.is_owner());

CREATE POLICY "Commerce managers and self view customer addresses"
  ON public.customer_addresses FOR SELECT TO authenticated
  USING (
    public.can_manage_commerce() OR (
      NOT public.is_staff() AND EXISTS (
        SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.auth_user_id = auth.uid()
      )
    )
  );
CREATE POLICY "Commerce managers write customer addresses"
  ON public.customer_addresses FOR ALL TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());

-- 11-14. ORDERS, ITEMS, ADDRESSES & HISTORY: Strict Commerce Manager & Owner (+ non-staff customer own-order read)
-- Content Editors have ZERO access.
CREATE POLICY "Commerce managers and self view orders"
  ON public.orders FOR SELECT TO authenticated
  USING (
    public.can_manage_commerce() OR (
      NOT public.is_staff() AND EXISTS (
        SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.auth_user_id = auth.uid()
      )
    )
  );
CREATE POLICY "Commerce managers insert orders"
  ON public.orders FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Commerce managers update orders"
  ON public.orders FOR UPDATE TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());
CREATE POLICY "Owner only delete orders"
  ON public.orders FOR DELETE TO authenticated
  USING (public.is_owner());

CREATE POLICY "Commerce managers and self view order items"
  ON public.order_items FOR SELECT TO authenticated
  USING (
    public.can_manage_commerce() OR (
      NOT public.is_staff() AND EXISTS (
        SELECT 1 FROM public.orders o
        JOIN public.customers c ON c.id = o.customer_id
        WHERE o.id = order_id AND c.auth_user_id = auth.uid()
      )
    )
  );
CREATE POLICY "Commerce managers write order items"
  ON public.order_items FOR ALL TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());

CREATE POLICY "Commerce managers and self view order addresses"
  ON public.order_addresses FOR SELECT TO authenticated
  USING (
    public.can_manage_commerce() OR (
      NOT public.is_staff() AND EXISTS (
        SELECT 1 FROM public.orders o
        JOIN public.customers c ON c.id = o.customer_id
        WHERE o.id = order_id AND c.auth_user_id = auth.uid()
      )
    )
  );
CREATE POLICY "Commerce managers write order addresses"
  ON public.order_addresses FOR ALL TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());

CREATE POLICY "Commerce managers view order history"
  ON public.order_status_history FOR SELECT TO authenticated
  USING (public.can_manage_commerce());
CREATE POLICY "Commerce managers insert order history"
  ON public.order_status_history FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_commerce());

-- 15-18. PAYMENTS, ATTEMPTS, EVENTS & REFUNDS: Strict separation
-- Content Editors: ZERO access.
-- Managers: Read-only support visibility on payments/attempts/refunds; ZERO refund execution or webhook write.
-- Owner: Full authority including refund authorization & payment event inspection.
CREATE POLICY "Commerce managers and self view payments"
  ON public.payments FOR SELECT TO authenticated
  USING (
    public.can_manage_commerce() OR (
      NOT public.is_staff() AND EXISTS (
        SELECT 1 FROM public.orders o
        JOIN public.customers c ON c.id = o.customer_id
        WHERE o.id = order_id AND c.auth_user_id = auth.uid()
      )
    )
  );
CREATE POLICY "Owner manages payments"
  ON public.payments FOR ALL TO authenticated
  USING (public.is_owner()) WITH CHECK (public.is_owner());

CREATE POLICY "Commerce managers view payment attempts"
  ON public.payment_attempts FOR SELECT TO authenticated
  USING (public.can_manage_commerce());
CREATE POLICY "Owner manages payment attempts"
  ON public.payment_attempts FOR ALL TO authenticated
  USING (public.is_owner()) WITH CHECK (public.is_owner());

CREATE POLICY "Owner views payment events"
  ON public.payment_events FOR SELECT TO authenticated
  USING (public.is_owner());

CREATE POLICY "Commerce managers and self view refunds"
  ON public.refunds FOR SELECT TO authenticated
  USING (
    public.can_manage_commerce() OR (
      NOT public.is_staff() AND EXISTS (
        SELECT 1 FROM public.orders o
        JOIN public.customers c ON c.id = o.customer_id
        WHERE o.id = order_id AND c.auth_user_id = auth.uid()
      )
    )
  );
CREATE POLICY "Owner authorizes refunds"
  ON public.refunds FOR INSERT TO authenticated
  WITH CHECK (public.is_owner());
CREATE POLICY "Owner updates refunds"
  ON public.refunds FOR UPDATE TO authenticated
  USING (public.is_owner()) WITH CHECK (public.is_owner());

-- 19-21. BLOG CMS: Public sees published; Content Editors & Owner manage all; Managers read-only
CREATE POLICY "Public can view blog categories"
  ON public.blog_categories FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Content managers manage blog categories"
  ON public.blog_categories FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_content());
CREATE POLICY "Content managers update blog categories"
  ON public.blog_categories FOR UPDATE TO authenticated
  USING (public.can_manage_content()) WITH CHECK (public.can_manage_content());
CREATE POLICY "Content managers delete blog categories"
  ON public.blog_categories FOR DELETE TO authenticated
  USING (public.can_manage_content());

CREATE POLICY "Public can view published blog posts"
  ON public.blog_posts FOR SELECT TO anon, authenticated
  USING (status = 'published' OR public.can_manage_content());
CREATE POLICY "Content managers insert blog posts"
  ON public.blog_posts FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_content());
CREATE POLICY "Content managers update blog posts"
  ON public.blog_posts FOR UPDATE TO authenticated
  USING (public.can_manage_content()) WITH CHECK (public.can_manage_content());
CREATE POLICY "Content managers delete blog posts"
  ON public.blog_posts FOR DELETE TO authenticated
  USING (public.can_manage_content());

CREATE POLICY "Public can view blog post categories"
  ON public.blog_post_categories FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Content managers manage blog post categories"
  ON public.blog_post_categories FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_content());
CREATE POLICY "Content managers delete blog post categories"
  ON public.blog_post_categories FOR DELETE TO authenticated
  USING (public.can_manage_content());

-- 22. SITE SETTINGS (Shipping, Tax, Business Rules): Owner-ONLY mutations
CREATE POLICY "Public can view non-internal settings"
  ON public.site_settings FOR SELECT TO anon, authenticated
  USING (setting_key NOT LIKE 'internal_%');
CREATE POLICY "Commerce managers view all settings"
  ON public.site_settings FOR SELECT TO authenticated
  USING (public.can_manage_commerce());
CREATE POLICY "Owner only manages site settings"
  ON public.site_settings FOR ALL TO authenticated
  USING (public.is_owner()) WITH CHECK (public.is_owner());

-- 23. NOTIFICATIONS: Commerce Managers & Owner only
CREATE POLICY "Commerce managers manage notifications"
  ON public.notifications FOR ALL TO authenticated
  USING (public.can_manage_commerce()) WITH CHECK (public.can_manage_commerce());

-- 24. EMAIL OUTBOX: Commerce Managers read-only; Owner manages
CREATE POLICY "Commerce managers view email outbox"
  ON public.email_outbox FOR SELECT TO authenticated
  USING (public.can_manage_commerce());
CREATE POLICY "Owner manages email outbox"
  ON public.email_outbox FOR ALL TO authenticated
  USING (public.is_owner()) WITH CHECK (public.is_owner());

-- 25. AUDIT LOGS: Owner read-only; immutable from client sessions
CREATE POLICY "Owner only views audit logs"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_owner());

-- ============================================================================
-- 13. INDEXES FOR REFERENTIAL INTEGRITY PERFORMANCE & RLS SUBQUERY SPEED
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_products_category_status ON public.products(category_id, status);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON public.product_images(product_id, position);
CREATE INDEX IF NOT EXISTS idx_product_variants_product ON public.product_variants(product_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_order ON public.inventory_reservations(order_id);
CREATE INDEX IF NOT EXISTS idx_inventory_reservations_expiry ON public.inventory_reservations(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_variant ON public.inventory_movements(variant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customers_auth_user ON public.customers(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer ON public.customer_addresses(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(payment_status, fulfilment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_payment ON public.payment_attempts(payment_id);
CREATE INDEX IF NOT EXISTS idx_refunds_order ON public.refunds(order_id);
CREATE INDEX IF NOT EXISTS idx_blog_posts_status_pub ON public.blog_posts(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_outbox_pending ON public.email_outbox(delivery_status, retry_count, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id, created_at DESC);

-- ============================================================================
-- 14. SUPABASE STORAGE BUCKETS & OBJECT RLS POLICIES
-- Note: Supabase enables RLS on storage.objects by default and restricts
-- DDL table alterations to supabase_storage_admin; only policies are added here.
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('product-media', 'product-media', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('blog-media', 'blog-media', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Public read access to product and blog media"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id IN ('product-media', 'blog-media'));

CREATE POLICY "Commerce managers upload product media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-media' AND public.can_manage_commerce());

CREATE POLICY "Commerce managers update product media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'product-media' AND public.can_manage_commerce())
  WITH CHECK (bucket_id = 'product-media' AND public.can_manage_commerce());

CREATE POLICY "Commerce managers delete product media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'product-media' AND public.can_manage_commerce());

CREATE POLICY "Content managers upload blog media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'blog-media' AND public.can_manage_content());

CREATE POLICY "Content managers update blog media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'blog-media' AND public.can_manage_content())
  WITH CHECK (bucket_id = 'blog-media' AND public.can_manage_content());

CREATE POLICY "Content managers delete blog media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'blog-media' AND public.can_manage_content());
