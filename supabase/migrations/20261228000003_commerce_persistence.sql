BEGIN;

-- Public catalog exposes saleable variants and a stock flag, without inventory counts.
CREATE FUNCTION public.read_published_catalog()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(item) ORDER BY item.name, item.sort_order, item.variant_id), '[]'::jsonb)
  FROM (
    SELECT p.id AS product_id, p.slug, p.name, p.description, p.price_cents AS regular_price_cents,
           c.slug AS category, v.id AS variant_id, v.shade_name, v.color_hex, v.sort_order,
           v.sku, coalesce(v.price_override_cents, p.sale_price_cents, p.price_cents) AS price_cents,
           coalesce(v.image_url, (SELECT pi.public_url FROM public.product_images pi
             WHERE pi.product_id = p.id ORDER BY pi.position, pi.id LIMIT 1)) AS image_url,
           coalesce(i.quantity > i.reserved_quantity, false) AS available
    FROM public.products p
    JOIN public.product_variants v ON v.product_id = p.id
    LEFT JOIN public.categories c ON c.id = p.category_id
    LEFT JOIN public.inventory i ON i.variant_id = v.id
    WHERE p.status = 'published'
  ) AS item;
$$;

CREATE FUNCTION public.save_commerce_product(
  p_product_id uuid, p_variant_id uuid, p_product jsonb, p_variant jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid := p_product_id;
  v_category uuid;
  v_price integer := (p_product->>'price_cents')::integer;
  v_sale integer := (p_product->>'sale_price_cents')::integer;
  v_status text := p_product->>'status';
  v_override integer := (p_variant->>'price_override_cents')::integer;
BEGIN
  IF NOT public.can_manage_commerce() THEN RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501'; END IF;
  IF coalesce(btrim(p_product->>'name'), '') = '' OR length(p_product->>'name') > 160
     OR v_price IS NULL OR v_price < 0 OR v_sale < 0 OR v_sale > v_price OR v_override < 0
     OR v_status IS NULL OR v_status NOT IN ('draft','published','archived')
     OR coalesce(btrim(p_variant->>'shade_name'), '') = ''
     OR coalesce(p_variant->>'color_hex', '') !~ '^#[[:xdigit:]]{6}$' THEN
    RAISE EXCEPTION 'Invalid product or variant' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO STRICT v_category FROM public.categories WHERE slug = p_product->>'category';

  IF v_id IS NULL THEN
    v_id := gen_random_uuid();
    INSERT INTO public.products(id, category_id, slug, name, description, price_cents, sale_price_cents, sku, status, is_featured)
    VALUES (v_id, v_category, 'product-' || v_id, btrim(p_product->>'name'),
      p_product->>'description', v_price, v_sale, nullif(btrim(p_product->>'sku'), ''), v_status,
      coalesce((p_product->>'featured')::boolean, false));
  ELSE
    UPDATE public.products SET category_id = v_category, name = btrim(p_product->>'name'),
      description = p_product->>'description', price_cents = v_price, sale_price_cents = v_sale,
      sku = nullif(btrim(p_product->>'sku'), ''), status = v_status,
      is_featured = coalesce((p_product->>'featured')::boolean, false), updated_at = now()
    WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found' USING ERRCODE = 'P0002'; END IF;
  END IF;

  IF p_variant_id IS NULL THEN
    INSERT INTO public.product_variants(product_id, shade_name, color_hex, sku, image_url, price_override_cents)
    VALUES (v_id, btrim(p_variant->>'shade_name'), p_variant->>'color_hex',
            nullif(btrim(p_variant->>'sku'), ''), nullif(btrim(p_variant->>'image_url'), ''), v_override)
    RETURNING id INTO p_variant_id;
    INSERT INTO public.inventory(variant_id, quantity) VALUES (p_variant_id, 0);
  ELSE
    UPDATE public.product_variants SET shade_name = btrim(p_variant->>'shade_name'), color_hex = p_variant->>'color_hex',
      sku = nullif(btrim(p_variant->>'sku'), ''), image_url = nullif(btrim(p_variant->>'image_url'), ''),
      price_override_cents = v_override
    WHERE id = p_variant_id AND product_id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Variant not found' USING ERRCODE = 'P0002'; END IF;
  END IF;

  INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'save_product', 'product', v_id::text, jsonb_build_object('variant_id', p_variant_id));
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.adjust_commerce_inventory(
  p_variant_id uuid, p_expected_quantity integer, p_quantity integer, p_reason text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_inventory public.inventory%ROWTYPE;
BEGIN
  IF NOT public.can_manage_commerce() THEN RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501'; END IF;
  IF p_quantity IS NULL OR p_quantity < 0 OR coalesce(btrim(p_reason), '') = '' OR length(p_reason) > 500 THEN
    RAISE EXCEPTION 'Quantity and adjustment reason are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_inventory FROM public.inventory WHERE variant_id = p_variant_id FOR UPDATE;
  IF v_inventory.quantity IS DISTINCT FROM p_expected_quantity OR p_quantity < v_inventory.reserved_quantity THEN
    RAISE EXCEPTION 'Inventory changed or requested stock is below active reservations' USING ERRCODE = '40001';
  END IF;
  IF p_quantity = v_inventory.quantity THEN RETURN p_quantity; END IF;

  UPDATE public.inventory SET quantity = p_quantity, updated_at = now() WHERE id = v_inventory.id;
  INSERT INTO public.inventory_movements(variant_id, movement_type, quantity_delta, reason)
  VALUES (p_variant_id, 'adjustment', p_quantity - v_inventory.quantity, btrim(p_reason));
  INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'adjust_inventory', 'variant', p_variant_id::text,
    jsonb_build_object('before', v_inventory.quantity, 'after', p_quantity, 'reason', btrim(p_reason)));
  RETURN p_quantity;
END;
$$;

-- Staff fulfillment can advance a paid order. Refunds and cancellations require
-- their own payment and stock reconciliation workflow.
CREATE FUNCTION public.update_commerce_fulfillment(
  p_order_id uuid, p_expected_status text, p_expected_tracking text, p_new_status text, p_tracking text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_tracking text := nullif(btrim(p_tracking), '');
BEGIN
  IF NOT public.can_manage_commerce() THEN RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO STRICT v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.fulfilment_status IS DISTINCT FROM p_expected_status OR v_order.tracking_number IS DISTINCT FROM nullif(btrim(p_expected_tracking), '') THEN
    RAISE EXCEPTION 'Order status changed' USING ERRCODE = '40001';
  END IF;
  IF v_order.payment_status <> 'paid' OR strpos(coalesce(v_order.internal_notes,''),'[STOCK REVIEW]') > 0 OR length(v_tracking) > 120 OR p_new_status IS NULL OR
     NOT (p_new_status = v_order.fulfilment_status OR
       (v_order.fulfilment_status, p_new_status) IN (('unfulfilled','processing'),('processing','shipped'),('shipped','delivered')))
     OR v_order.fulfilment_status = 'cancelled' THEN
    RAISE EXCEPTION 'Invalid fulfillment update' USING ERRCODE = '22023';
  END IF;
  IF p_new_status = v_order.fulfilment_status AND v_tracking IS NOT DISTINCT FROM v_order.tracking_number THEN RETURN p_order_id; END IF;

  UPDATE public.orders SET fulfilment_status = p_new_status, tracking_number = v_tracking, updated_at = now()
    WHERE id = p_order_id;
  INSERT INTO public.order_status_history(order_id, previous_fulfilment_status, new_fulfilment_status, changed_by, notes)
  VALUES (p_order_id, v_order.fulfilment_status, p_new_status, auth.uid()::text, 'Staff fulfillment update');
  INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'update_fulfillment', 'order', p_order_id::text,
    jsonb_build_object('from',v_order.fulfilment_status,'to',p_new_status,'tracking_changed',v_tracking IS DISTINCT FROM v_order.tracking_number));
  RETURN p_order_id;
END;
$$;

-- Keep writes on the audited paths. Service-role order/payment functions retain their grants.
REVOKE INSERT, UPDATE, DELETE ON public.orders, public.order_status_history, public.payments,
  public.inventory, public.inventory_reservations, public.inventory_movements FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.products, public.product_variants FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.read_published_catalog() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_commerce_product(uuid,uuid,jsonb,jsonb),
  public.adjust_commerce_inventory(uuid,integer,integer,text),
  public.update_commerce_fulfillment(uuid,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_published_catalog() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_commerce_product(uuid,uuid,jsonb,jsonb),
  public.adjust_commerce_inventory(uuid,integer,integer,text),
  public.update_commerce_fulfillment(uuid,text,text,text,text) TO authenticated;

COMMIT;
