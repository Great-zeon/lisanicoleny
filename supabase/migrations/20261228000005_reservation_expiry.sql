BEGIN;

CREATE OR REPLACE FUNCTION public.release_expired_reservations()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_reservation record;
  v_released_quantity integer;
  v_released_count integer := 0;
BEGIN
  FOR v_reservation IN
    SELECT id, variant_id
    FROM public.inventory_reservations
    WHERE status = 'active' AND expires_at <= now()
    ORDER BY variant_id, id
    LIMIT 100
  LOOP
    -- Inventory writers serialize on the variant before changing its hold.
    PERFORM 1 FROM public.inventory WHERE variant_id = v_reservation.variant_id FOR UPDATE;

    UPDATE public.inventory_reservations
    SET status = 'expired'
    WHERE id = v_reservation.id AND status = 'active' AND expires_at <= now()
    RETURNING quantity INTO v_released_quantity;
    IF NOT FOUND THEN CONTINUE; END IF;

    UPDATE public.inventory
    SET reserved_quantity = reserved_quantity - v_released_quantity, updated_at = now()
    WHERE variant_id = v_reservation.variant_id;

    INSERT INTO public.inventory_movements (variant_id, movement_type, quantity_delta, reason)
    VALUES (v_reservation.variant_id, 'release', v_released_quantity, 'Expired reservation released');

    v_released_count := v_released_count + 1;
  END LOOP;

  RETURN v_released_count;
END;
$$;

COMMIT;
