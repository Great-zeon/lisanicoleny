BEGIN;

CREATE UNIQUE INDEX uq_sandbox_paypal_capture ON public.payments(provider_transaction_id)
WHERE provider = 'paypal' AND provider_transaction_id IS NOT NULL;

CREATE FUNCTION public.read_sandbox_paypal_checkout(p_id uuid, p_session_hash text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object('checkout_id', q.id, 'order_id', o.id, 'provider_order_id', q.provider_order_id,
    'total_cents', o.total_cents, 'currency', q.currency, 'capture_request_id', q.capture_request_id,
    'expires_at', q.expires_at, 'can_capture', q.expires_at > now() AND o.payment_status = 'pending'
      AND o.fulfilment_status = 'unfulfilled', 'payment_status', o.payment_status)
  FROM public.checkout_quotes q JOIN public.orders o ON o.id = q.order_id
  WHERE q.id = p_id AND q.session_hash = p_session_hash AND q.provider_order_id IS NOT NULL AND o.is_test_order;
$$;

CREATE FUNCTION public.reconcile_sandbox_paypal_capture(
  p_provider_order text, p_checkout uuid, p_order uuid, p_capture text,
  p_amount integer, p_currency text, p_event text
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_quote public.checkout_quotes%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_customer_id uuid;
  v_line record;
  v_result text := 'paid';
BEGIN
  IF coalesce(p_capture,'') !~ '^[A-Z0-9]{1,64}$' OR p_amount IS NULL OR p_currency IS NULL THEN
    RAISE EXCEPTION 'Invalid capture confirmation' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO STRICT v_quote FROM public.checkout_quotes WHERE provider_order_id = p_provider_order FOR UPDATE;
  SELECT * INTO STRICT v_order FROM public.orders WHERE id = v_quote.order_id AND is_test_order FOR UPDATE;
  SELECT * INTO STRICT v_payment FROM public.payments
    WHERE order_id = v_order.id AND provider = 'paypal' AND provider_session_id = p_provider_order FOR UPDATE;

  IF p_checkout IS DISTINCT FROM v_quote.id OR p_order IS DISTINCT FROM v_order.id OR
     p_amount <> v_order.total_cents OR p_amount <> v_payment.amount_cents OR
     p_currency <> v_quote.currency OR p_currency <> v_payment.currency THEN
    v_result := 'capture_mismatch';
  ELSIF v_payment.status = 'succeeded' AND v_payment.provider_transaction_id = p_capture THEN
    v_result := CASE WHEN v_order.payment_status <> 'paid' THEN 'review'
      WHEN EXISTS (SELECT 1 FROM public.inventory_reservations WHERE order_id = v_order.id AND status = 'completed')
      THEN 'paid' ELSE 'stock_review' END;
  ELSIF v_order.payment_status <> 'pending' OR v_payment.status <> 'requires_payment' OR
    EXISTS (SELECT 1 FROM public.payments WHERE provider = 'paypal' AND provider_transaction_id = p_capture) THEN
    v_result := 'capture_conflict';
  ELSE
    -- The expiry worker locks the same inventory rows in variant order.
    PERFORM i.variant_id FROM public.inventory i
      JOIN (SELECT DISTINCT variant_id FROM public.order_items WHERE order_id = v_order.id) line
      ON i.variant_id = line.variant_id ORDER BY i.variant_id FOR UPDATE OF i;

    IF v_order.fulfilment_status = 'cancelled' OR
      NOT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = v_order.id) OR EXISTS (
      SELECT 1 FROM public.order_items oi
      LEFT JOIN public.inventory_reservations r ON r.order_id = oi.order_id AND r.variant_id = oi.variant_id
        AND r.quantity = oi.quantity AND r.status = 'active'
      LEFT JOIN public.inventory i ON i.variant_id = oi.variant_id
      WHERE oi.order_id = v_order.id AND
        (r.id IS NULL OR i.variant_id IS NULL OR i.reserved_quantity < oi.quantity OR i.quantity < oi.quantity)
    ) THEN
      v_result := 'stock_review';
    ELSE
      FOR v_line IN
        SELECT id,variant_id,quantity FROM public.inventory_reservations
        WHERE order_id = v_order.id AND status = 'active' ORDER BY variant_id,id
      LOOP
        UPDATE public.inventory SET quantity = quantity - v_line.quantity,
          reserved_quantity = reserved_quantity - v_line.quantity, updated_at = now()
          WHERE variant_id = v_line.variant_id;
        UPDATE public.inventory_reservations SET status = 'completed' WHERE id = v_line.id;
        INSERT INTO public.inventory_movements(variant_id,movement_type,quantity_delta,reason)
          VALUES(v_line.variant_id,'sale',-v_line.quantity,'PayPal sandbox capture for order ' || v_order.id);
      END LOOP;
    END IF;

    UPDATE public.payments SET status = 'succeeded', provider_transaction_id = p_capture WHERE id = v_payment.id;
    INSERT INTO public.customers(email,name,total_spent_cents,order_count,last_order_at)
      VALUES(lower(btrim(v_order.customer_email)),v_order.customer_name,p_amount,1,now())
      ON CONFLICT (email) DO UPDATE SET
        total_spent_cents = public.customers.total_spent_cents + excluded.total_spent_cents,
        order_count = public.customers.order_count + 1,
        last_order_at = greatest(public.customers.last_order_at,excluded.last_order_at)
      RETURNING id INTO v_customer_id;
    UPDATE public.orders SET payment_status = 'paid', customer_id = v_customer_id, updated_at = now(),
      internal_notes = CASE WHEN v_result = 'stock_review'
        THEN concat_ws(' ',internal_notes,'[STOCK REVIEW] PayPal captured payment without a fulfillable stock allocation.')
        ELSE internal_notes END WHERE id = v_order.id;
    INSERT INTO public.order_status_history(order_id,previous_payment_status,new_payment_status,notes)
      VALUES(v_order.id,'pending','paid',v_result);
    -- The database queues a sandbox confirmation without sending to real addresses.
    IF v_result = 'paid' THEN
      INSERT INTO public.email_outbox(order_id,recipient_email,template_type,payload)
        VALUES(v_order.id,'sandbox-buyer@example.invalid','order_confirmation_customer',
          jsonb_build_object('subject','Sandbox order confirmation','order_number',v_order.order_number,
            'total_cents',v_order.total_cents,'is_test_order',true));
    END IF;
  END IF;

  IF v_result IN ('capture_mismatch','capture_conflict','stock_review') THEN
    INSERT INTO public.payment_events(provider,event_id,event_type,payload,processed_status)
    VALUES('paypal','review:' || p_provider_order || ':' || p_capture || ':' || v_result,
      'SANDBOX.CAPTURE.REVIEW',jsonb_build_object('order_id',v_order.id,'capture_id',p_capture,
        'amount_cents',p_amount,'currency',p_currency,'result',v_result),'review')
    ON CONFLICT (provider,event_id) DO NOTHING;
    IF FOUND THEN
      INSERT INTO public.notifications(type,title,message,related_entity_id)
      VALUES('system_alert','Sandbox PayPal capture needs review',v_order.order_number || ': ' || v_result,v_order.id);
    END IF;
  END IF;
  IF p_event IS NOT NULL THEN
    INSERT INTO public.payment_events(provider,event_id,event_type,payload,processed_status)
    VALUES('paypal',p_event,'PAYMENT.CAPTURE.COMPLETED',
      jsonb_build_object('order_id',v_order.id,'capture_id',p_capture,'result',v_result),v_result)
    ON CONFLICT (provider,event_id) DO NOTHING;
  END IF;
  RETURN v_result;
END;
$$;

CREATE FUNCTION public.observe_sandbox_paypal_event(
  p_event text, p_type text, p_provider_order text, p_capture text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_order uuid;
  v_review boolean;
BEGIN
  SELECT q.order_id INTO v_order
  FROM public.checkout_quotes q JOIN public.orders o ON o.id = q.order_id
  JOIN public.payments p ON p.order_id = q.order_id AND p.provider = 'paypal'
  WHERE o.is_test_order AND (
    q.provider_order_id = p_provider_order OR
    (p_provider_order IS NULL AND p.provider_transaction_id = p_capture)
  );
  v_review := v_order IS NOT NULL AND p_type IN ('PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED');
  INSERT INTO public.payment_events(provider,event_id,event_type,payload,processed_status)
  VALUES('paypal',p_event,p_type,jsonb_strip_nulls(jsonb_build_object(
    'order_id',v_order,'provider_order_id',p_provider_order,'capture_id',p_capture)),
    CASE WHEN v_review THEN 'review' ELSE 'observed' END)
  ON CONFLICT (provider,event_id) DO NOTHING;
  IF FOUND AND v_review THEN
    INSERT INTO public.notifications(type,title,message,related_entity_id)
    VALUES('system_alert','Sandbox PayPal adjustment needs review',p_type,v_order);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.observe_sandbox_paypal_event(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.observe_sandbox_paypal_event(text,text,text,text) TO service_role;

REVOKE ALL ON FUNCTION public.read_sandbox_paypal_checkout(uuid,text),
  public.reconcile_sandbox_paypal_capture(text,uuid,uuid,text,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_sandbox_paypal_checkout(uuid,text),
  public.reconcile_sandbox_paypal_capture(text,uuid,uuid,text,integer,text,text) TO service_role;

COMMIT;
