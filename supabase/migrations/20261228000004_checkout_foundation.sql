BEGIN;

-- Service-only tracking stores the normalized request for idempotent retries.
-- This RPC creates staging fixture orders only. A production policy resolver
-- must establish approved shipping, tax and customer authorization separately.
CREATE TABLE public.checkout_quotes (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  request_snapshot jsonb NOT NULL,
  session_hash text NOT NULL CHECK (session_hash ~ '^[0-9a-f]{64}$'),
  capture_request_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  tax_cents integer NOT NULL CHECK (tax_cents >= 0),
  currency text NOT NULL CHECK (currency = 'USD'),
  expires_at timestamptz NOT NULL,
  provider_order_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.checkout_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.checkout_quotes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.checkout_quotes TO service_role;

CREATE FUNCTION public.create_sandbox_checkout_quote(p_key uuid, p_items jsonb, p_buyer jsonb, p_session_hash text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_product record;
  v_previous public.checkout_quotes%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_lines jsonb := '[]'::jsonb;
  v_requested jsonb;
  v_variant uuid;
  v_quantity integer;
  v_subtotal bigint := 0;
  v_shipping integer;
  v_expiry timestamptz := now() + interval '15 minutes';
BEGIN
  IF p_key IS NULL OR coalesce(p_session_hash,'') !~ '^[0-9a-f]{64}$' OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_buyer) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid checkout request' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 OR
     coalesce(length(btrim(p_buyer->>'name')),0) NOT BETWEEN 1 AND 120 OR
     coalesce(length(btrim(p_buyer->>'email')),0) NOT BETWEEN 3 AND 254 OR
     coalesce(p_buyer->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' OR
     coalesce(length(btrim(p_buyer->>'address')),0) NOT BETWEEN 1 AND 200 OR
     coalesce(length(btrim(p_buyer->>'city')),0) NOT BETWEEN 1 AND 100 OR
     coalesce(p_buyer->>'state','') !~ '^[A-Z]{2}$' OR
     coalesce(p_buyer->>'postal_code','') !~ '^[0-9]{5}(-[0-9]{4})?$' THEN
    RAISE EXCEPTION 'Invalid sandbox buyer or cart' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT x FROM jsonb_array_elements(p_items) AS items(x) LOOP
    IF coalesce(v_item->>'variant_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
       OR jsonb_typeof(v_item->'quantity') IS DISTINCT FROM 'number'
       OR coalesce(v_item->>'quantity','') !~ '^([1-9]|10)$' THEN
      RAISE EXCEPTION 'Invalid variant or quantity' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  SELECT jsonb_agg(jsonb_build_object('variant_id', v, 'quantity', q) ORDER BY v)
  INTO v_requested FROM (
    SELECT (x->>'variant_id')::uuid AS v, sum((x->>'quantity')::int) AS q
    FROM jsonb_array_elements(p_items) AS items(x) GROUP BY 1
  ) AS normalized;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
  SELECT * INTO v_previous FROM public.checkout_quotes WHERE id = p_key;
  IF FOUND THEN
    IF v_previous.session_hash IS DISTINCT FROM p_session_hash OR v_previous.request_snapshot IS DISTINCT FROM jsonb_build_object('items',v_requested,'buyer',p_buyer)
       OR v_previous.expires_at <= now() THEN
      RAISE EXCEPTION 'Checkout key conflict or expired quote' USING ERRCODE = '23505';
    END IF;
    SELECT * INTO STRICT v_order FROM public.orders WHERE id = v_previous.order_id;
    RETURN jsonb_build_object('checkout_id',p_key,'order_id',v_order.id,'order_number',v_order.order_number,
      'total_cents',v_order.total_cents,'currency','USD','expires_at',v_previous.expires_at,
      'provider_order_id',v_previous.provider_order_id);
  END IF;

  FOR v_item IN SELECT x FROM jsonb_array_elements(v_requested) AS items(x) LOOP
    v_variant := (v_item->>'variant_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    IF v_quantity > 10 THEN RAISE EXCEPTION 'Variant quantity limit exceeded' USING ERRCODE = '22023'; END IF;
    SELECT p.id, p.name, v.shade_name, v.image_url,
           coalesce(v.price_override_cents,p.sale_price_cents,p.price_cents) AS price
    INTO STRICT v_product FROM public.products p JOIN public.product_variants v ON v.product_id = p.id
    WHERE v.id = v_variant AND p.status = 'published' FOR SHARE OF p,v;
    IF v_product.price < 0 THEN RAISE EXCEPTION 'Invalid catalog price' USING ERRCODE = '22023'; END IF;
    v_subtotal := v_subtotal + v_product.price::bigint * v_quantity;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('product_id',v_product.id,'variant_id',v_variant,
      'name',v_product.name,'shade',v_product.shade_name,'image',v_product.image_url,'price',v_product.price,'quantity',v_quantity));
  END LOOP;
  IF v_subtotal NOT BETWEEN 1 AND 10000000 THEN RAISE EXCEPTION 'Checkout amount out of bounds' USING ERRCODE = '22023'; END IF;
  v_shipping := CASE WHEN v_subtotal >= 5000 THEN 0 ELSE 500 END;

  INSERT INTO public.orders(order_number, customer_email, customer_name, customer_phone, subtotal_cents,
    shipping_cents, total_cents, is_test_order)
  VALUES ('TEST-' || p_key, btrim(p_buyer->>'email'), btrim(p_buyer->>'name'), '',
    v_subtotal, v_shipping, v_subtotal + v_shipping, true) RETURNING * INTO v_order;
  INSERT INTO public.order_addresses(order_id, shipping_name, shipping_address_line1, shipping_city, shipping_state, shipping_postal_code)
  VALUES (v_order.id, btrim(p_buyer->>'name'), btrim(p_buyer->>'address'), btrim(p_buyer->>'city'),
    p_buyer->>'state',p_buyer->>'postal_code');

  FOR v_item IN SELECT x FROM jsonb_array_elements(v_lines) AS items(x) LOOP
    v_variant := (v_item->>'variant_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    IF NOT public.reserve_inventory_for_order(v_order.id,v_variant,v_quantity,15) THEN
      RAISE EXCEPTION 'One or more variants have insufficient stock' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.order_items(order_id, product_id, variant_id, product_name_snapshot, shade_name_snapshot,
      unit_price_cents, quantity, total_cents, image_url_snapshot)
    VALUES (v_order.id,(v_item->>'product_id')::uuid,v_variant,v_item->>'name',v_item->>'shade',
      (v_item->>'price')::integer,v_quantity,(v_item->>'price')::integer * v_quantity,v_item->>'image');
  END LOOP;
  INSERT INTO public.checkout_quotes(id,order_id,request_snapshot,session_hash,tax_cents,currency,expires_at)
  VALUES (p_key,v_order.id,jsonb_build_object('items',v_requested,'buyer',p_buyer),p_session_hash,0,'USD',v_expiry);
  RETURN jsonb_build_object('checkout_id',p_key,'order_id',v_order.id,'order_number',v_order.order_number,
    'total_cents',v_order.total_cents,'currency','USD','expires_at',v_expiry,'provider_order_id',null);
END;
$$;
REVOKE ALL ON FUNCTION public.create_sandbox_checkout_quote(uuid,jsonb,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_sandbox_checkout_quote(uuid,jsonb,jsonb,text) TO service_role;


CREATE FUNCTION public.bind_sandbox_paypal_order(p_checkout_id uuid, p_provider_order_id text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_quote public.checkout_quotes%ROWTYPE;
BEGIN
  IF coalesce(p_provider_order_id,'') !~ '^[A-Z0-9]{1,64}$' THEN
    RAISE EXCEPTION 'Invalid provider order ID' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO STRICT v_quote FROM public.checkout_quotes WHERE id = p_checkout_id FOR UPDATE;
  IF v_quote.provider_order_id = p_provider_order_id THEN RETURN p_provider_order_id; END IF;
  IF v_quote.provider_order_id IS NOT NULL OR v_quote.expires_at <= now() THEN
    RAISE EXCEPTION 'Checkout already linked or expired' USING ERRCODE = '23505';
  END IF;
  UPDATE public.checkout_quotes SET provider_order_id = p_provider_order_id WHERE id = p_checkout_id;
  INSERT INTO public.payments(order_id,provider,provider_session_id,amount_cents,currency,status)
  SELECT id,'paypal',p_provider_order_id,total_cents,'USD','requires_payment' FROM public.orders WHERE id = v_quote.order_id;
  RETURN p_provider_order_id;
END;
$$;
REVOKE ALL ON FUNCTION public.bind_sandbox_paypal_order(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.bind_sandbox_paypal_order(uuid,text) TO service_role;

COMMIT;
