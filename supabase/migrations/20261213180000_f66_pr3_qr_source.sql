-- ==============================================================================
-- Migración: F66 PR 3 - Fuente 'qr' en store_events, store_source_daily y record_store_event
-- Archivo: supabase/migrations/20261213180000_f66_pr3_qr_source.sql
-- Fecha: 2026-12-13
-- Estado: SOLO ARCHIVO (NO APLICAR EN PRODUCCIÓN HASTA OK DE JACK / CLAUDE)
--
-- Contenido (aditivo e idempotente):
--   1. Agregar 'qr' al CHECK constraint store_events_source_check en public.store_events.
--   2. Agregar 'qr' al CHECK constraint store_source_daily_source_check en public.store_source_daily.
--   3. CREATE OR REPLACE FUNCTION public.record_store_event (misma firma de 11 parámetros,
--      basada en pg_get_functiondef de producción; único cambio: aceptar 'qr' en v_source).
--   4. NOTIFY pgrst, 'reload schema' + bloque SQL de reversión comentado en orden estricto.
-- ==============================================================================

-- 1. Ampliar CHECK de public.store_events.source
ALTER TABLE public.store_events
  DROP CONSTRAINT IF EXISTS store_events_source_check;

ALTER TABLE public.store_events
  ADD CONSTRAINT store_events_source_check
  CHECK (
    source IS NULL
    OR source = ANY (
      ARRAY[
        'instagram'::text,
        'tiktok'::text,
        'facebook'::text,
        'whatsapp'::text,
        'google'::text,
        'qr'::text,
        'otro'::text,
        'directo'::text
      ]
    )
  );

-- 2. Ampliar CHECK de public.store_source_daily.source
ALTER TABLE public.store_source_daily
  DROP CONSTRAINT IF EXISTS store_source_daily_source_check;

ALTER TABLE public.store_source_daily
  ADD CONSTRAINT store_source_daily_source_check
  CHECK (
    source = ANY (
      ARRAY[
        'instagram'::text,
        'tiktok'::text,
        'facebook'::text,
        'whatsapp'::text,
        'google'::text,
        'qr'::text,
        'otro'::text,
        'directo'::text
      ]
    )
  );

-- 3. Actualizar public.record_store_event (misma firma de 11 args que producción)
CREATE OR REPLACE FUNCTION public.record_store_event(
  p_store_id text,
  p_event_type text,
  p_session_hash text,
  p_product_id text DEFAULT NULL::text,
  p_source text DEFAULT NULL::text,
  p_device text DEFAULT NULL::text,
  p_entry text DEFAULT NULL::text,
  p_term text DEFAULT NULL::text,
  p_zero_results boolean DEFAULT NULL::boolean,
  p_items integer DEFAULT NULL::integer,
  p_value numeric DEFAULT NULL::numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_store_exists boolean;
  v_product_exists boolean;
  v_store_min_count int;
  v_session_min_count int;
  v_is_dup boolean := false;
  v_lima_date date;
  v_source text := NULL;
  v_device text := NULL;
  v_entry text := NULL;
  v_term text := NULL;
  v_zero_results boolean := false;
  v_order_items int := 0;
  v_order_value numeric(12,2) := 0;
BEGIN
  IF p_store_id IS NULL OR length(trim(p_store_id)) = 0 THEN RETURN; END IF;
  IF p_event_type NOT IN ('store_view','bio_view','product_view','add_to_cart','whatsapp_click','search','order_sent') THEN RETURN; END IF;
  IF p_session_hash IS NULL OR p_session_hash !~ '^[A-Za-z0-9_-]{16,64}$' THEN RETURN; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = p_store_id AND COALESCE(s.active, true) = true
  ) INTO v_store_exists;
  IF NOT v_store_exists THEN RETURN; END IF;

  IF p_event_type IN ('product_view', 'add_to_cart') THEN
    IF p_product_id IS NULL OR length(trim(p_product_id)) = 0 THEN RETURN; END IF;
  END IF;

  IF p_product_id IS NOT NULL AND length(trim(p_product_id)) > 0 THEN
    SELECT EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = p_product_id AND p.store_id = p_store_id
    ) INTO v_product_exists;
    IF NOT v_product_exists THEN RETURN; END IF;
  ELSE
    p_product_id := NULL;
  END IF;

  IF p_source IS NOT NULL AND length(trim(p_source)) > 0 THEN
    v_source := lower(trim(p_source));
    IF v_source NOT IN ('instagram','tiktok','facebook','whatsapp','google','qr','otro','directo') THEN
      v_source := 'otro';
    END IF;
  END IF;

  IF p_device IS NOT NULL AND length(trim(p_device)) > 0 THEN
    v_device := lower(trim(p_device));
    IF v_device NOT IN ('celular', 'pc', 'tablet', 'otro') THEN
      v_device := 'otro';
    END IF;
  END IF;

  IF p_entry IS NOT NULL AND length(trim(p_entry)) > 0 THEN
    v_entry := lower(trim(p_entry));
    IF v_entry NOT IN ('bio', 'catalogo') THEN
      v_entry := NULL;
    END IF;
  END IF;

  IF v_entry IS NULL AND (v_source IS NOT NULL OR v_device IS NOT NULL OR p_event_type = 'bio_view') THEN
    v_entry := CASE WHEN p_event_type = 'bio_view' THEN 'bio' ELSE 'catalogo' END;
  END IF;

  IF p_event_type = 'search' THEN
    IF p_term IS NULL OR length(trim(p_term)) = 0 THEN RETURN; END IF;
    v_term := translate(
      lower(trim(p_term)),
      'áéíóúüñàèìòùâêîôûäëïöüÁÉÍÓÚÜÑÀÈÌÒÙÂÊÎÔÛÄËÏÖÜ',
      'aeiouunaeiouaeiouaeiouaeiouunaeiouaeiouaeiou'
    );
    v_term := regexp_replace(v_term, '[^a-z0-9 ]+', ' ', 'g');
    v_term := trim(regexp_replace(v_term, '\s+', ' ', 'g'));
    v_term := left(v_term, 40);
    IF length(v_term) < 2 THEN RETURN; END IF;
    v_zero_results := COALESCE(p_zero_results, false);
  END IF;

  IF p_event_type = 'order_sent' THEN
    IF p_items IS NOT NULL AND p_items >= 0 AND p_items <= 1000 THEN
      v_order_items := p_items;
    ELSE
      v_order_items := 0;
    END IF;
    IF p_value IS NOT NULL AND p_value >= 0 AND p_value <= 100000 THEN
      v_order_value := round(p_value, 2);
    ELSE
      v_order_value := 0;
    END IF;
  END IF;

  SELECT count(*) INTO v_store_min_count
  FROM public.store_events
  WHERE store_id = p_store_id AND created_at >= now() - interval '1 minute';
  IF v_store_min_count >= 600 THEN RETURN; END IF;

  SELECT count(*) INTO v_session_min_count
  FROM public.store_events
  WHERE store_id = p_store_id
    AND session_hash = p_session_hash
    AND created_at >= now() - interval '1 minute';
  IF v_session_min_count >= 30 THEN RETURN; END IF;

  IF p_event_type IN ('store_view', 'bio_view') THEN
    SELECT EXISTS (
      SELECT 1 FROM public.store_events
      WHERE store_id = p_store_id
        AND session_hash = p_session_hash
        AND event_type = p_event_type
        AND created_at >= now() - interval '30 minutes'
    ) INTO v_is_dup;
  ELSIF p_event_type = 'product_view' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.store_events
      WHERE store_id = p_store_id
        AND session_hash = p_session_hash
        AND event_type = 'product_view'
        AND product_id = p_product_id
        AND created_at >= now() - interval '30 minutes'
    ) INTO v_is_dup;
  ELSIF p_event_type = 'search' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.store_events
      WHERE store_id = p_store_id
        AND session_hash = p_session_hash
        AND event_type = 'search'
        AND search_term = v_term
        AND created_at >= now() - interval '30 minutes'
    ) INTO v_is_dup;
  ELSIF p_event_type = 'order_sent' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.store_events
      WHERE store_id = p_store_id
        AND session_hash = p_session_hash
        AND event_type = 'order_sent'
        AND created_at >= now() - interval '60 seconds'
    ) INTO v_is_dup;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.store_events
      WHERE store_id = p_store_id
        AND session_hash = p_session_hash
        AND event_type = p_event_type
        AND COALESCE(product_id, '') = COALESCE(p_product_id, '')
        AND created_at >= now() - interval '60 seconds'
    ) INTO v_is_dup;
  END IF;
  IF v_is_dup THEN RETURN; END IF;

  v_lima_date := (now() AT TIME ZONE 'America/Lima')::date;

  INSERT INTO public.store_events (
    store_id, event_type, product_id, session_hash, source, device, entry, search_term
  ) VALUES (
    p_store_id, p_event_type, p_product_id, p_session_hash, v_source, v_device, v_entry, v_term
  );

  IF p_event_type IN ('store_view','bio_view','product_view','add_to_cart','whatsapp_click','order_sent') THEN
    INSERT INTO public.store_metrics_daily (
      store_id, metric_date, store_views, bio_views, product_views, add_to_cart,
      whatsapp_clicks, orders_sent, orders_items, orders_value
    )
    VALUES (
      p_store_id, v_lima_date,
      CASE WHEN p_event_type = 'store_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'bio_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'product_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'add_to_cart' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'whatsapp_click' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'order_sent' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'order_sent' THEN v_order_items ELSE 0 END,
      CASE WHEN p_event_type = 'order_sent' THEN v_order_value ELSE 0 END
    )
    ON CONFLICT (store_id, metric_date) DO UPDATE SET
      store_views     = public.store_metrics_daily.store_views     + EXCLUDED.store_views,
      bio_views       = public.store_metrics_daily.bio_views       + EXCLUDED.bio_views,
      product_views   = public.store_metrics_daily.product_views   + EXCLUDED.product_views,
      add_to_cart     = public.store_metrics_daily.add_to_cart     + EXCLUDED.add_to_cart,
      whatsapp_clicks = public.store_metrics_daily.whatsapp_clicks + EXCLUDED.whatsapp_clicks,
      orders_sent     = public.store_metrics_daily.orders_sent     + EXCLUDED.orders_sent,
      orders_items    = public.store_metrics_daily.orders_items    + EXCLUDED.orders_items,
      orders_value    = public.store_metrics_daily.orders_value    + EXCLUDED.orders_value;
  END IF;

  IF p_product_id IS NOT NULL AND p_event_type IN ('product_view', 'add_to_cart', 'whatsapp_click') THEN
    INSERT INTO public.store_product_metrics_daily (
      store_id, product_id, metric_date, product_views, add_to_cart, whatsapp_clicks
    )
    VALUES (
      p_store_id, p_product_id, v_lima_date,
      CASE WHEN p_event_type = 'product_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'add_to_cart' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'whatsapp_click' THEN 1 ELSE 0 END
    )
    ON CONFLICT (store_id, product_id, metric_date) DO UPDATE SET
      product_views   = public.store_product_metrics_daily.product_views   + EXCLUDED.product_views,
      add_to_cart     = public.store_product_metrics_daily.add_to_cart     + EXCLUDED.add_to_cart,
      whatsapp_clicks = public.store_product_metrics_daily.whatsapp_clicks + EXCLUDED.whatsapp_clicks;
  END IF;

  IF p_event_type IN ('store_view', 'bio_view', 'whatsapp_click') THEN
    INSERT INTO public.store_source_daily (
      store_id, metric_date, source, device, entry, visits, bio_views, whatsapp_clicks
    )
    VALUES (
      p_store_id, v_lima_date,
      COALESCE(v_source, 'directo'),
      COALESCE(v_device, 'otro'),
      COALESCE(v_entry, 'catalogo'),
      CASE WHEN p_event_type = 'store_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'bio_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'whatsapp_click' THEN 1 ELSE 0 END
    )
    ON CONFLICT (store_id, metric_date, source, device, entry) DO UPDATE SET
      visits          = public.store_source_daily.visits          + EXCLUDED.visits,
      bio_views       = public.store_source_daily.bio_views       + EXCLUDED.bio_views,
      whatsapp_clicks = public.store_source_daily.whatsapp_clicks + EXCLUDED.whatsapp_clicks;
  END IF;

  IF p_event_type = 'search' AND v_term IS NOT NULL THEN
    INSERT INTO public.store_search_daily (
      store_id, metric_date, term, searches, zero_results
    )
    VALUES (
      p_store_id, v_lima_date, v_term, 1,
      CASE WHEN v_zero_results THEN 1 ELSE 0 END
    )
    ON CONFLICT (store_id, metric_date, term) DO UPDATE SET
      searches     = public.store_search_daily.searches     + EXCLUDED.searches,
      zero_results = public.store_search_daily.zero_results + EXCLUDED.zero_results;
  END IF;

  IF p_event_type = 'store_view' THEN
    UPDATE public.stores SET views = COALESCE(views, 0) + 1 WHERE id = p_store_id;
  ELSIF p_event_type = 'whatsapp_click' THEN
    UPDATE public.stores SET whatsapp_clicks = COALESCE(whatsapp_clicks, 0) + 1 WHERE id = p_store_id;
  END IF;
END;
$function$;

NOTIFY pgrst, 'reload schema';

-- ==============================================================================
-- SQL PARA REVERTIR (en orden estricto, comentado)
-- ==============================================================================
-- 1. Primero restaurar public.record_store_event sin 'qr' en la lista blanca
--    (vuelve a mapear 'qr' -> 'otro'):
-- CREATE OR REPLACE FUNCTION public.record_store_event(
--   p_store_id text,
--   p_event_type text,
--   p_session_hash text,
--   p_product_id text DEFAULT NULL::text,
--   p_source text DEFAULT NULL::text,
--   p_device text DEFAULT NULL::text,
--   p_entry text DEFAULT NULL::text,
--   p_term text DEFAULT NULL::text,
--   p_zero_results boolean DEFAULT NULL::boolean,
--   p_items integer DEFAULT NULL::integer,
--   p_value numeric DEFAULT NULL::numeric
-- )
-- ... (cambiar IF v_source NOT IN ('instagram','tiktok','facebook','whatsapp','google','otro','directo')) ...
--
-- 2. Si existen filas registradas con source = 'qr', reclasificarlas antes de restaurar los CHECK:
-- UPDATE public.store_events SET source = 'otro' WHERE source = 'qr';
-- -- En store_source_daily, consolidar posibles colisiones con source = 'otro' si ya hubiera filas iguales:
-- INSERT INTO public.store_source_daily (store_id, metric_date, source, device, entry, visits, bio_views, whatsapp_clicks)
-- SELECT store_id, metric_date, 'otro', device, entry, visits, bio_views, whatsapp_clicks
-- FROM public.store_source_daily
-- WHERE source = 'qr'
-- ON CONFLICT (store_id, metric_date, source, device, entry) DO UPDATE SET
--   visits          = public.store_source_daily.visits          + EXCLUDED.visits,
--   bio_views       = public.store_source_daily.bio_views       + EXCLUDED.bio_views,
--   whatsapp_clicks = public.store_source_daily.whatsapp_clicks + EXCLUDED.whatsapp_clicks;
-- DELETE FROM public.store_source_daily WHERE source = 'qr';
--
-- 3. Restaurar los CHECK constraints originales de 7 fuentes:
-- ALTER TABLE public.store_events DROP CONSTRAINT IF EXISTS store_events_source_check;
-- ALTER TABLE public.store_events ADD CONSTRAINT store_events_source_check
--   CHECK (source IS NULL OR source = ANY (ARRAY['instagram'::text,'tiktok'::text,'facebook'::text,'whatsapp'::text,'google'::text,'otro'::text,'directo'::text]));
-- ALTER TABLE public.store_source_daily DROP CONSTRAINT IF EXISTS store_source_daily_source_check;
-- ALTER TABLE public.store_source_daily ADD CONSTRAINT store_source_daily_source_check
--   CHECK (source = ANY (ARRAY['instagram'::text,'tiktok'::text,'facebook'::text,'whatsapp'::text,'google'::text,'otro'::text,'directo'::text]));
--
-- NOTIFY pgrst, 'reload schema';
