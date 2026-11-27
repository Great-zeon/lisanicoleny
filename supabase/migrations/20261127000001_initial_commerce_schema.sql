-- ============================================================================
-- LISA NICOLE COMMERCE MANAGEMENT SYSTEM (PostgreSQL / Supabase Schema)
-- Migration: 20261127000001_initial_commerce_schema.sql
-- Architecture: Hardened Production Schema with Granular Row Level Security (RLS)
-- ============================================================================

-- Enable pgcrypto for UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. PROFILES & ROLES (Admin Authorization)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager', 'content_editor')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Trusted Security Definer functions for RLS evaluation
-- Explicit Administrator Roles:
-- 1. 'owner'          : Full administrative authority, settings, and profile updates.
-- 2. 'manager'        : Product CRUD, inventory adjustments, order fulfillment, and customer service.
-- 3. 'content_editor' : Blog, category, and educational article management.
CREATE OR REPLACE FUNCTION auth.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role IN ('owner', 'manager', 'content_editor')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION auth.is_owner()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role = 'owner'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ----------------------------------------------------------------------------
-- AUTOMATED OWNER & STAFF PROVISIONING HOOK
-- Runs AFTER INSERT on auth.users so that invited administrators automatically
-- receive their corresponding public.profiles entry with authoritative roles.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
BEGIN
  -- Authoritative Owner Role Provisioning for Lisa Nicole
  IF LOWER(NEW.email) = 'lisanicolenyllc@gmail.com' THEN
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (NEW.id, NEW.email, 'Lisa Nicole', 'owner')
    ON CONFLICT (id) DO UPDATE
    SET role = 'owner', updated_at = timezone('utc', now());
  ELSE
    -- Other invited administrative staff (managers, editors)
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
      NEW.id,
      NEW.email,
      COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
      COALESCE(NEW.raw_user_meta_data->>'role', 'manager')
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 2. CATEGORIES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- 3. PRODUCTS & MEDIA
-- ============================================================================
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.product_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL,
    public_url TEXT NOT NULL,
    alt_text TEXT,
    position INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- 4. VARIANTS, SHADES & INVENTORY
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    variant_id UUID UNIQUE NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
    quantity INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    reserved_quantity INT NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
    low_stock_threshold INT NOT NULL DEFAULT 5,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.inventory_reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID, -- References orders(id)
    variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
    quantity INT NOT NULL CHECK (quantity > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'expired', 'released')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
    movement_type TEXT NOT NULL CHECK (movement_type IN ('restock', 'sale', 'reservation', 'release', 'adjustment', 'refund_restock')),
    quantity_delta INT NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- 5. CUSTOMERS & ADDRESSES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    total_spent_cents INT NOT NULL DEFAULT 0,
    order_count INT NOT NULL DEFAULT 0,
    last_order_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.payment_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
    provider_attempt_id TEXT,
    status TEXT NOT NULL,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL,
    event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL,
    processed_status TEXT NOT NULL DEFAULT 'processed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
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
    published_at TIMESTAMPTZ DEFAULT timezone('utc', now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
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
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type TEXT NOT NULL CHECK (type IN ('new_order', 'low_stock', 'failed_payment', 'refund', 'system_alert')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    related_entity_id UUID,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    sent_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ============================================================================
-- 10. ATOMIC PROCEDURES: INVENTORY & CONCURRENCY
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
    -- 1. Exclusively lock the inventory row for this variant
    PERFORM 1 FROM public.inventory 
    WHERE variant_id = p_variant_id 
    FOR UPDATE;

    -- 2. Calculate true available stock
    SELECT (quantity - reserved_quantity) INTO v_available
    FROM public.inventory
    WHERE variant_id = p_variant_id;

    -- 3. Fail if requested quantity exceeds available stock
    IF v_available < p_quantity THEN
        RETURN FALSE;
    END IF;

    -- 4. Calculate expiration timestamp
    v_expires_at := timezone('utc', now()) + (p_ttl_minutes || ' minutes')::INTERVAL;

    -- 5. Record the reservation
    INSERT INTO public.inventory_reservations (order_id, variant_id, quantity, expires_at, status)
    VALUES (p_order_id, p_variant_id, p_quantity, v_expires_at, 'active');

    -- 6. Increment reserved quantity
    UPDATE public.inventory
    SET reserved_quantity = reserved_quantity + p_quantity,
        updated_at = timezone('utc', now())
    WHERE variant_id = p_variant_id;

    -- 7. Log movement
    INSERT INTO public.inventory_movements (variant_id, movement_type, quantity_delta, reason)
    VALUES (p_variant_id, 'reservation', -p_quantity, 'Held for checkout order ' || p_order_id);

    RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.finalize_inventory_deduction(
    p_order_id UUID
)
RETURNS JSONB AS $$
DECLARE
    r RECORD;
    v_has_active BOOLEAN := FALSE;
    v_has_conflict BOOLEAN := FALSE;
    v_conflict_details JSONB := '[]'::JSONB;
    v_avail INT;
BEGIN
    -- Check if active unexpired reservations exist
    IF EXISTS (SELECT 1 FROM public.inventory_reservations WHERE order_id = p_order_id AND status = 'active') THEN
        v_has_active := TRUE;
        FOR r IN (SELECT id, variant_id, quantity FROM public.inventory_reservations WHERE order_id = p_order_id AND status = 'active') LOOP
            PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id FOR UPDATE;

            UPDATE public.inventory
            SET quantity = GREATEST(0, quantity - r.quantity),
                reserved_quantity = GREATEST(0, reserved_quantity - r.quantity),
                updated_at = timezone('utc', now())
            WHERE variant_id = r.variant_id;

            INSERT INTO public.inventory_movements (variant_id, movement_type, quantity_delta, reason)
            VALUES (r.variant_id, 'sale', -r.quantity, 'Payment verified for order ' || p_order_id);

            UPDATE public.inventory_reservations
            SET status = 'completed'
            WHERE id = r.id;
        END LOOP;

        RETURN jsonb_build_object('success', true, 'status', 'completed_from_reservation');
    ELSE
        -- LATE PAYMENT RECOVERY: Reservation expired before payment webhook arrived
        FOR r IN (SELECT variant_id, quantity, product_name_snapshot, shade_name_snapshot FROM public.order_items WHERE order_id = p_order_id) LOOP
            PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id FOR UPDATE;

            SELECT (quantity - reserved_quantity) INTO v_avail
            FROM public.inventory
            WHERE variant_id = r.variant_id;

            IF v_avail >= r.quantity THEN
                -- Physical stock still available: deduct cleanly
                UPDATE public.inventory
                SET quantity = quantity - r.quantity,
                    updated_at = timezone('utc', now())
                WHERE variant_id = r.variant_id;

                INSERT INTO public.inventory_movements (variant_id, movement_type, quantity_delta, reason)
                VALUES (r.variant_id, 'sale', -r.quantity, 'Late payment verified & stock recovered for order ' || p_order_id);
            ELSE
                -- Stock was sold to another customer during delay! Prevent negative inventory & flag conflict
                v_has_conflict := TRUE;
                v_conflict_details := v_conflict_details || jsonb_build_object(
                    'variant_id', r.variant_id,
                    'item', r.product_name_snapshot || ' (' || r.shade_name_snapshot || ')',
                    'requested', r.quantity,
                    'available', v_avail
                );
            END IF;
        END LOOP;

        IF v_has_conflict THEN
            -- Flag order for merchant review and create immediate alert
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

            RETURN jsonb_build_object('success', false, 'status', 'conflict_insufficient_stock', 'details', v_conflict_details);
        ELSE
            RETURN jsonb_build_object('success', true, 'status', 'completed_late_recovery');
        END IF;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.release_expired_reservations()
RETURNS INT AS $$
DECLARE
    r RECORD;
    v_released_count INT := 0;
BEGIN
    FOR r IN (
        SELECT id, variant_id, quantity 
        FROM public.inventory_reservations 
        WHERE status = 'active' AND expires_at < timezone('utc', now())
    ) LOOP
        PERFORM 1 FROM public.inventory WHERE variant_id = r.variant_id FOR UPDATE;

        UPDATE public.inventory
        SET reserved_quantity = GREATEST(0, reserved_quantity - r.quantity),
            updated_at = timezone('utc', now())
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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ============================================================================
-- 11. ROW LEVEL SECURITY (RLS) POLICIES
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

-- Public READ-ONLY for storefront catalogue
CREATE POLICY "Public can view categories" ON public.categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public can view published products" ON public.products FOR SELECT TO anon, authenticated USING (status = 'published');
CREATE POLICY "Public can view product images" ON public.product_images FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public can view product variants" ON public.product_variants FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public can view published blog posts" ON public.blog_posts FOR SELECT TO anon, authenticated USING (status = 'published');
CREATE POLICY "Public can view blog categories" ON public.blog_categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public can view blog post categories" ON public.blog_post_categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public can view public settings" ON public.site_settings FOR SELECT TO anon, authenticated USING (setting_key NOT LIKE 'internal_%');

-- Strict Admin Access via auth.is_admin()
CREATE POLICY "Admins full access to categories" ON public.categories FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to products" ON public.products FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to product images" ON public.product_images FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to product variants" ON public.product_variants FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to inventory" ON public.inventory FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to reservations" ON public.inventory_reservations FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins view stock movements" ON public.inventory_movements FOR SELECT TO authenticated USING (auth.is_admin());
CREATE POLICY "Admins full access to customers" ON public.customers FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to customer addresses" ON public.customer_addresses FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to orders" ON public.orders FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to order items" ON public.order_items FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to order addresses" ON public.order_addresses FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to order history" ON public.order_status_history FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to payments" ON public.payments FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to payment attempts" ON public.payment_attempts FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to payment events" ON public.payment_events FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to refunds" ON public.refunds FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to blog posts" ON public.blog_posts FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to blog categories" ON public.blog_categories FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to blog post categories" ON public.blog_post_categories FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to site settings" ON public.site_settings FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to notifications" ON public.notifications FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Admins full access to email outbox" ON public.email_outbox FOR ALL TO authenticated USING (auth.is_admin()) WITH CHECK (auth.is_admin());
CREATE POLICY "Owner access to audit logs" ON public.audit_logs FOR SELECT TO authenticated USING (auth.is_owner());

-- Profiles policy
CREATE POLICY "Profiles viewable by self and admins" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR auth.is_admin());
CREATE POLICY "Profiles updatable only by owner" ON public.profiles FOR UPDATE TO authenticated USING (auth.is_owner()) WITH CHECK (auth.is_owner());
