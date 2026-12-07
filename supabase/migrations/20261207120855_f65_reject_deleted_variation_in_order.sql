-- ============================================================================
-- Migración F65 (RF-65.6): Rechazar en create_public_order variantes borradas
-- Base: definición real de producción (pg_get_functiondef) al 2026-12-06.
-- Cambio único: si llega variation_id y no existe en prod_row.variations,
--   RAISE EXCEPTION 'Una opción de tu pedido ya no está disponible.' USING ERRCODE = '22023';
-- NO APLICAR SIN OK DE JACK Y RESPALDO.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_public_order(
  p_store_id text,
  p_items jsonb,
  p_seller_name text DEFAULT NULL::text,
  p_seller_phone text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  store_row public.stores%ROWTYPE;
  store_plan text;
  v_store_wholesale boolean;
  v_elem jsonb;
  v_product_id text;
  v_variation_id text;
  v_qty int;
  v_total_prod_qty int;
  prod_row public.products%ROWTYPE;
  v_var_elem jsonb;
  v_variation_name text;
  v_var_price numeric;
  v_var_image text;
  v_regular_price numeric;
  v_unit_price numeric;
  v_is_wholesale boolean;
  v_has_disparate_vars boolean;
  v_best_tier_price numeric;
  v_line_total numeric;
  v_clean_items jsonb := '[]'::jsonb;
  v_total_sum numeric := 0;
  v_regular_sum numeric := 0;
  v_has_quote_items boolean := false;
  v_wholesale_savings numeric := 0;
  v_final_total numeric;
  v_final_regular numeric;
  v_clean_seller_name text;
  v_clean_seller_phone text;
  v_raw_image text;
  v_compact_image text;
  v_storage_prefix constant text := 'https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/';
  v_daily_limit int;
  v_recent_daily_count int;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
  v_idx int;
  v_attempts int := 0;
  v_order_id uuid;
  v_created_at timestamptz;
  v_expires_at timestamptz;
  i int;
BEGIN
  IF p_store_id IS NULL OR length(trim(p_store_id)) = 0 THEN
    RAISE EXCEPTION 'Identificador de tienda requerido.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO store_row
  FROM public.stores
  WHERE id = p_store_id
    AND active = true
    AND is_published = true
  LIMIT 1;

  IF store_row.id IS NULL THEN
    RAISE EXCEPTION 'Tienda no disponible.' USING ERRCODE = 'P0002';
  END IF;

  -- Plan efectivo con regla unificada de 3 días de gracia
  IF store_row.plan = 'semilla' THEN
    store_plan := 'semilla';
  ELSIF store_row.plan_expires_at IS NOT NULL AND now() > store_row.plan_expires_at + interval '3 days' THEN
    store_plan := 'semilla';
  ELSE
    store_plan := store_row.plan;
  END IF;

  IF store_plan NOT IN ('pro', 'ilimitado') OR COALESCE(store_row.order_link_enabled, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'El link de pedido no está habilitado para esta tienda.' USING ERRCODE = '42501';
  END IF;

  -- Tope diario holgado anti-spam por tienda (sin afectar operación normal)
  v_daily_limit := CASE WHEN store_plan = 'ilimitado' THEN 3000 ELSE 1000 END;
  SELECT count(*)::int INTO v_recent_daily_count
  FROM public.orders
  WHERE store_id = store_row.id
    AND created_at > now() - interval '24 hours';
  IF v_recent_daily_count >= v_daily_limit THEN
    RAISE EXCEPTION 'Límite diario temporal de enlaces de pedido alcanzado.' USING ERRCODE = 'P0001';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) != 'array' OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'El pedido debe contener entre 1 y 100 artículos.' USING ERRCODE = '22023';
  END IF;

  v_store_wholesale := (store_plan != 'semilla') AND COALESCE(store_row.wholesale_enabled, false);

  -- Primera pasada: validar estructura básica y cantidades de cada línea
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(v_elem) != 'object' THEN
      RAISE EXCEPTION 'Cada artículo debe ser un objeto válido.' USING ERRCODE = '22023';
    END IF;
    v_product_id := NULLIF(trim(COALESCE(v_elem->>'product_id', '')), '');
    IF v_product_id IS NULL THEN
      RAISE EXCEPTION 'Falta product_id en un artículo del pedido.' USING ERRCODE = '22023';
    END IF;
    BEGIN
      v_qty := (v_elem->>'qty')::int;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Cantidad inválida en el pedido.' USING ERRCODE = '22023';
    END;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 9999 THEN
      RAISE EXCEPTION 'La cantidad por artículo debe estar entre 1 y 9999.' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- Segunda pasada: validar pertenencia a la tienda, resolver variaciones y precios reales
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product_id := trim(v_elem->>'product_id');
    v_qty := (v_elem->>'qty')::int;
    v_variation_id := NULLIF(trim(COALESCE(v_elem->>'variation_id', '')), '');

    SELECT * INTO prod_row
    FROM public.products
    WHERE id = v_product_id
      AND store_id = store_row.id
      AND visible = true
      AND COALESCE(is_sample, false) = false
    LIMIT 1;

    IF prod_row.id IS NULL THEN
      RAISE EXCEPTION 'Producto no disponible en esta tienda: %', v_product_id USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(SUM((it->>'qty')::int), 0)::int INTO v_total_prod_qty
    FROM jsonb_array_elements(p_items) it
    WHERE trim(COALESCE(it->>'product_id', '')) = v_product_id;

    v_variation_name := NULL;
    v_var_price := NULL;
    v_var_image := NULL;
    v_var_elem := NULL;

    IF v_variation_id IS NOT NULL THEN
      IF prod_row.variations IS NOT NULL AND jsonb_typeof(prod_row.variations) = 'array' THEN
        SELECT ve INTO v_var_elem
        FROM jsonb_array_elements(prod_row.variations) ve
        WHERE ve->>'id' = v_variation_id
        LIMIT 1;
      END IF;

      IF v_var_elem IS NULL THEN
        RAISE EXCEPTION 'Una opción de tu pedido ya no está disponible.' USING ERRCODE = '22023';
      END IF;

      v_variation_name := NULLIF(left(trim(COALESCE(v_var_elem->>'name', '')), 120), '');
      IF v_var_elem->>'price' IS NOT NULL AND trim(v_var_elem->>'price') != '' THEN
        v_var_price := (v_var_elem->>'price')::numeric;
      END IF;
      v_var_image := NULLIF(trim(COALESCE(v_var_elem->>'image', '')), '');
    END IF;

    v_regular_price := COALESCE(v_var_price, prod_row.price);
    IF v_regular_price IS NOT NULL AND v_regular_price <= 0 THEN
      v_regular_price := NULL;
    END IF;

    v_unit_price := v_regular_price;
    v_is_wholesale := false;

    IF v_regular_price IS NOT NULL AND v_regular_price > 0 AND v_store_wholesale THEN
      SELECT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(COALESCE(prod_row.variations, '[]'::jsonb)) ve
        WHERE ve->>'price' IS NOT NULL
          AND trim(ve->>'price') != ''
          AND (ve->>'price')::numeric != COALESCE(prod_row.price, 0)
      ) INTO v_has_disparate_vars;

      IF NOT v_has_disparate_vars
         AND prod_row.price IS NOT NULL
         AND prod_row.price > 0
         AND prod_row.wholesale_tiers IS NOT NULL
         AND jsonb_typeof(prod_row.wholesale_tiers) = 'array' THEN
        SELECT (t->>'price')::numeric INTO v_best_tier_price
        FROM jsonb_array_elements(prod_row.wholesale_tiers) t
        WHERE (t->>'min_qty')::int >= 2
          AND (t->>'price')::numeric > 0
          AND (t->>'price')::numeric < prod_row.price
          AND v_total_prod_qty >= (t->>'min_qty')::int
        ORDER BY (t->>'price')::numeric ASC
        LIMIT 1;

        IF v_best_tier_price IS NOT NULL AND v_best_tier_price < v_regular_price THEN
          v_unit_price := v_best_tier_price;
          v_is_wholesale := true;
        END IF;
      END IF;
    END IF;

    IF v_unit_price IS NOT NULL AND v_unit_price > 0 THEN
      v_line_total := round(v_unit_price * v_qty, 2);
      v_total_sum := v_total_sum + (v_unit_price * v_qty);
      v_regular_sum := v_regular_sum + (COALESCE(v_regular_price, v_unit_price) * v_qty);
    ELSE
      v_line_total := NULL;
      v_has_quote_items := true;
    END IF;

    v_raw_image := COALESCE(v_var_image, prod_row.image, '');
    IF v_raw_image LIKE v_storage_prefix || '%' THEN
      v_compact_image := substr(split_part(v_raw_image, '?', 1), length(v_storage_prefix) + 1);
    ELSE
      v_compact_image := v_raw_image;
    END IF;

    v_clean_items := v_clean_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', prod_row.id,
        'name', left(prod_row.name, 200),
        'image', v_compact_image,
        'variation_id', v_variation_id,
        'variation_name', v_variation_name,
        'qty', v_qty,
        'regular_price', v_regular_price,
        'unit_price', v_unit_price,
        'line_total', v_line_total,
        'is_wholesale', v_is_wholesale
      )
    );
  END LOOP;

  v_wholesale_savings := GREATEST(0, round(v_regular_sum - v_total_sum, 2));
  v_final_total := CASE WHEN v_total_sum > 0 THEN round(v_total_sum, 2) ELSE NULL END;
  v_final_regular := CASE WHEN v_regular_sum > 0 THEN round(v_regular_sum, 2) ELSE NULL END;

  v_clean_seller_name := NULLIF(left(trim(COALESCE(p_seller_name, '')), 60), '');
  v_clean_seller_phone := NULLIF(left(regexp_replace(COALESCE(p_seller_phone, ''), '[^0-9]', '', 'g'), 20), '');

  -- Idempotencia ante doble clic / reintento inmediato (ventana de 15 segundos)
  SELECT o.id, o.code, o.created_at, o.expires_at
  INTO v_order_id, v_code, v_created_at, v_expires_at
  FROM public.orders o
  WHERE o.store_id = store_row.id
    AND o.created_at > now() - interval '15 seconds'
    AND o.items = v_clean_items
    AND COALESCE(o.seller_name, '') = COALESCE(v_clean_seller_name, '')
    AND COALESCE(o.seller_phone, '') = COALESCE(v_clean_seller_phone, '')
  ORDER BY o.created_at DESC
  LIMIT 1;

  IF v_order_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'id', v_order_id,
      'code', v_code,
      'created_at', v_created_at,
      'expires_at', v_expires_at
    );
  END IF;

  -- Vigencia diferenciada por plan efectivo: 90 días en Pro, 180 días en Ilimitado
  v_expires_at := CASE
    WHEN store_plan = 'ilimitado' THEN now() + interval '180 days'
    ELSE now() + interval '90 days'
  END;

  -- Generar código único corto no predecible (10 chars base32 sin caracteres ambiguos)
  LOOP
    v_attempts := v_attempts + 1;
    v_bytes := extensions.gen_random_bytes(10);
    v_code := '';
    FOR i IN 0..9 LOOP
      v_idx := (get_byte(v_bytes, i) % 32) + 1;
      v_code := v_code || substr(v_alphabet, v_idx, 1);
    END LOOP;

    BEGIN
      INSERT INTO public.orders (
        code,
        store_id,
        seller_name,
        seller_phone,
        items,
        subtotal_regular,
        wholesale_savings,
        total,
        has_quote_items,
        expires_at
      ) VALUES (
        v_code,
        store_row.id,
        v_clean_seller_name,
        v_clean_seller_phone,
        v_clean_items,
        v_final_regular,
        v_wholesale_savings,
        v_final_total,
        v_has_quote_items,
        v_expires_at
      )
      RETURNING id, created_at, expires_at INTO v_order_id, v_created_at, v_expires_at;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempts >= 5 THEN
        RAISE;
      END IF;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'code', v_code,
    'created_at', v_created_at,
    'expires_at', v_expires_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_public_order(text, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_order(text, jsonb, text, text) TO anon, authenticated;

-- ============================================================================
-- REVERSIÓN: restaurar el bloque anterior en create_public_order reemplazando
-- el bloque IF v_variation_id IS NOT NULL ... END IF; por:
--
--     IF v_variation_id IS NOT NULL AND prod_row.variations IS NOT NULL AND jsonb_typeof(prod_row.variations) = 'array' THEN
--       SELECT ve INTO v_var_elem
--       FROM jsonb_array_elements(prod_row.variations) ve
--       WHERE ve->>'id' = v_variation_id
--       LIMIT 1;
--
--       IF v_var_elem IS NOT NULL THEN
--         v_variation_name := NULLIF(left(trim(COALESCE(v_var_elem->>'name', '')), 120), '');
--         IF v_var_elem->>'price' IS NOT NULL AND trim(v_var_elem->>'price') != '' THEN
--           v_var_price := (v_var_elem->>'price')::numeric;
--         END IF;
--         v_var_image := NULLIF(trim(COALESCE(v_var_elem->>'image', '')), '');
--       END IF;
--     END IF;
-- ============================================================================
