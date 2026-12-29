BEGIN;

CREATE FUNCTION public.read_commerce_report(p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'America/New_York')::date;
  v_result jsonb;
BEGIN
  IF NOT public.can_manage_commerce() THEN RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501'; END IF;
  IF p_days IS NULL OR p_days NOT IN (7,30,90) THEN
    RAISE EXCEPTION 'Unsupported reporting period' USING ERRCODE = '22023';
  END IF;
  WITH orders AS MATERIALIZED (
    SELECT id, (created_at AT TIME ZONE 'America/New_York')::date AS day,
      customer_email, total_cents, payment_status, fulfilment_status
    FROM public.orders
    WHERE NOT is_test_order
      AND created_at >= ((v_today + 1 - p_days)::timestamp AT TIME ZONE 'America/New_York')
      AND created_at < ((v_today + 1)::timestamp AT TIME ZONE 'America/New_York')
  ), daily AS (
    SELECT day, sum(total_cents) AS cents FROM orders WHERE payment_status = 'paid' GROUP BY day
  ), statuses AS (
    SELECT fulfilment_status AS status, count(*) AS quantity FROM orders GROUP BY fulfilment_status
  ), ranked AS (
    SELECT i.product_id, coalesce(max(p.name),max(i.product_name_snapshot)) AS name,
      sum(i.quantity) AS units, sum(i.total_cents) AS cents
    FROM orders o JOIN public.order_items i ON i.order_id = o.id
    LEFT JOIN public.products p ON p.id = i.product_id
    WHERE o.payment_status = 'paid' AND i.product_id IS NOT NULL
    GROUP BY i.product_id ORDER BY units DESC,i.product_id LIMIT 4
  )
  SELECT jsonb_build_object(
    'today', v_today, 'orders', count(*),
    'paid', count(*) FILTER (WHERE payment_status = 'paid'),
    'total_cents', coalesce(sum(total_cents) FILTER (WHERE payment_status = 'paid'),0),
    'customers', count(DISTINCT nullif(lower(btrim(customer_email)),'')),
    'daily', coalesce((SELECT jsonb_object_agg(day,cents) FROM daily),'{}'::jsonb),
    'statuses', coalesce((SELECT jsonb_object_agg(status,quantity) FROM statuses),'{}'::jsonb),
    'top_products', coalesce((SELECT jsonb_agg(to_jsonb(ranked) ORDER BY units DESC,product_id) FROM ranked),'[]'::jsonb)
  ) INTO v_result FROM orders;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.read_commerce_report(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_commerce_report(integer) TO authenticated;

CREATE FUNCTION public.read_commerce_customers(p_sandbox boolean)
RETURNS TABLE(email text,name text,phone text,orders bigint,spent_cents bigint,last_order timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.can_manage_commerce() THEN RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY WITH activity AS (
    SELECT lower(btrim(o.customer_email)) AS address,
      (array_agg(o.customer_name ORDER BY o.created_at DESC,o.id))[1] AS buyer,
      (array_agg(nullif(o.customer_phone,'') ORDER BY o.created_at DESC,o.id))[1] AS telephone,
      count(*) AS orders, coalesce(sum(o.total_cents) FILTER (WHERE o.payment_status = 'paid'),0) AS spent,
      max(o.created_at) AS last_order
    FROM public.orders o
    WHERE o.is_test_order = p_sandbox AND btrim(o.customer_email) <> ''
    GROUP BY lower(btrim(o.customer_email))
  ), profiles AS (
    SELECT DISTINCT ON (lower(btrim(c.email))) lower(btrim(c.email)) AS address,c.name,c.phone
    FROM public.customers c
    WHERE EXISTS (SELECT 1 FROM activity a WHERE a.address = lower(btrim(c.email)))
    ORDER BY lower(btrim(c.email)),c.created_at DESC,c.id
  )
  SELECT a.address,coalesce(p.name,a.buyer),coalesce(p.phone,a.telephone),a.orders,a.spent,a.last_order
  FROM activity a LEFT JOIN profiles p USING(address) ORDER BY a.last_order DESC,a.address LIMIT 100;
END;
$$;
REVOKE ALL ON FUNCTION public.read_commerce_customers(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_commerce_customers(boolean) TO authenticated;

COMMIT;
