-- ==============================================================================
-- Migración: F66 PR 1b - Fuente, dispositivo, entry, bio_view, búsquedas y valor de pedidos
-- Archivo: supabase/migrations/20261211100000_f66_pr1b_fuente_busquedas_pedidos.sql
-- Fecha: 2026-12-11
-- Estado: SOLO ARCHIVO (NO APLICAR EN PRODUCCIÓN HASTA OK DE JACK / CLAUDE)
--
-- Contenido:
--   1. Nuevas columnas en public.store_events: source, device, entry, search_term,
--      y ampliación de event_type (bio_view, search, order_sent).
--   2. Nuevas columnas en public.store_metrics_daily: bio_views, orders_sent, orders_value.
--   3. Nuevas tablas diarias (retención 13 meses, solo FK a stores, NUNCA a products):
--      - public.store_source_daily (store_id, metric_date, source, device, entry, visits, bio_views, whatsapp_clicks)
--      - public.store_search_daily (store_id, metric_date, term, searches, zero_results)
--   4. Índices + RLS estricta (solo SELECT dueño y super_admin; REVOKE ALL FROM PUBLIC, anon, authenticated).
--   5. RPC public.record_store_event ampliada con parámetros opcionales DEFAULT NULL
--      (compatible con llamadas viejas de 4 parámetros), validaciones en servidor y anti-inflado.
--   6. Actualización de public.cleanup_old_store_metrics() para purgar las nuevas tablas > 13 meses.
--   7. NOTIFY pgrst, 'reload schema' + SQL de reversión comentado al final en orden estricto.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Ampliar public.store_events (sin datos personales)
-- ------------------------------------------------------------------------------

ALTER TABLE public.store_events
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS device text,
  ADD COLUMN IF NOT EXISTS entry text,
  ADD COLUMN IF NOT EXISTS search_term text;

ALTER TABLE public.store_events
  DROP CONSTRAINT IF EXISTS store_events_event_type_check;

ALTER TABLE public.store_events
  ADD CONSTRAINT store_events_event_type_check
  CHECK (event_type IN (
    'store_view',
    'bio_view',
    'product_view',
    'add_to_cart',
    'whatsapp_click',
    'search',
    'order_sent'
  ));

ALTER TABLE public.store_events
  DROP CONSTRAINT IF EXISTS store_events_source_check;

ALTER TABLE public.store_events
  ADD CONSTRAINT store_events_source_check
  CHECK (source IS NULL OR source IN (
    'instagram',
    'tiktok',
    'facebook',
    'whatsapp',
    'google',
    'otro',
    'directo'
  ));

ALTER TABLE public.store_events
  DROP CONSTRAINT IF EXISTS store_events_device_check;

ALTER TABLE public.store_events
  ADD CONSTRAINT store_events_device_check
  CHECK (device IS NULL OR device IN ('celular', 'pc', 'tablet', 'otro'));

ALTER TABLE public.store_events
  DROP CONSTRAINT IF EXISTS store_events_entry_check;

ALTER TABLE public.store_events
  ADD CONSTRAINT store_events_entry_check
  CHECK (entry IS NULL OR entry IN ('bio', 'catalogo'));

ALTER TABLE public.store_events
  DROP CONSTRAINT IF EXISTS store_events_search_term_check;

ALTER TABLE public.store_events
  ADD CONSTRAINT store_events_search_term_check
  CHECK (search_term IS NULL OR char_length(search_term) BETWEEN 1 AND 40);

-- ------------------------------------------------------------------------------
-- 2. Ampliar public.store_metrics_daily
-- ------------------------------------------------------------------------------

ALTER TABLE public.store_metrics_daily
  ADD COLUMN IF NOT EXISTS bio_views int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS orders_sent int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS orders_items int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS orders_value numeric(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.store_metrics_daily
  DROP CONSTRAINT IF EXISTS store_metrics_daily_bio_views_check;

ALTER TABLE public.store_metrics_daily
  ADD CONSTRAINT store_metrics_daily_bio_views_check
  CHECK (bio_views >= 0);

ALTER TABLE public.store_metrics_daily
  DROP CONSTRAINT IF EXISTS store_metrics_daily_orders_sent_check;

ALTER TABLE public.store_metrics_daily
  ADD CONSTRAINT store_metrics_daily_orders_sent_check
  CHECK (orders_sent >= 0);

ALTER TABLE public.store_metrics_daily
  DROP CONSTRAINT IF EXISTS store_metrics_daily_orders_items_check;

ALTER TABLE public.store_metrics_daily
  ADD CONSTRAINT store_metrics_daily_orders_items_check
  CHECK (orders_items >= 0);

ALTER TABLE public.store_metrics_daily
  DROP CONSTRAINT IF EXISTS store_metrics_daily_orders_value_check;

ALTER TABLE public.store_metrics_daily
  ADD CONSTRAINT store_metrics_daily_orders_value_check
  CHECK (orders_value >= 0);

-- ------------------------------------------------------------------------------
-- 3. Nuevas tablas diarias (solo FK a stores; cero FK a products/categories)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.store_source_daily (
  store_id text NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  source text NOT NULL CHECK (source IN (
    'instagram',
    'tiktok',
    'facebook',
    'whatsapp',
    'google',
    'otro',
    'directo'
  )),
  device text NOT NULL CHECK (device IN ('celular', 'pc', 'tablet', 'otro')),
  entry text NOT NULL DEFAULT 'catalogo' CHECK (entry IN ('bio', 'catalogo')),
  visits int NOT NULL DEFAULT 0 CHECK (visits >= 0),
  bio_views int NOT NULL DEFAULT 0 CHECK (bio_views >= 0),
  whatsapp_clicks int NOT NULL DEFAULT 0 CHECK (whatsapp_clicks >= 0),
  PRIMARY KEY (store_id, metric_date, source, device, entry)
);

CREATE TABLE IF NOT EXISTS public.store_search_daily (
  store_id text NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  term text NOT NULL CHECK (char_length(term) BETWEEN 1 AND 40),
  searches int NOT NULL DEFAULT 0 CHECK (searches >= 0),
  zero_results int NOT NULL DEFAULT 0 CHECK (zero_results >= 0),
  PRIMARY KEY (store_id, metric_date, term)
);

-- ------------------------------------------------------------------------------
-- 4. Índices
-- ------------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_store_source_daily_date
  ON public.store_source_daily (metric_date);

CREATE INDEX IF NOT EXISTS idx_store_search_daily_date
  ON public.store_search_daily (metric_date);

CREATE INDEX IF NOT EXISTS idx_store_events_search_dedup
  ON public.store_events (store_id, session_hash, search_term, created_at DESC)
  WHERE event_type = 'search' AND search_term IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 5. Row Level Security en las nuevas tablas (igual que PR 1)
-- ------------------------------------------------------------------------------

ALTER TABLE public.store_source_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_search_daily ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.store_source_daily FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.store_search_daily FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.store_source_daily TO authenticated;
GRANT SELECT ON public.store_search_daily TO authenticated;

-- store_source_daily
DROP POLICY IF EXISTS "store_source_daily_owner_select" ON public.store_source_daily;
CREATE POLICY "store_source_daily_owner_select" ON public.store_source_daily
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.stores
    WHERE stores.id = store_source_daily.store_id
      AND stores.owner_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "store_source_daily_superadmin_select" ON public.store_source_daily;
CREATE POLICY "store_source_daily_superadmin_select" ON public.store_source_daily
FOR SELECT TO authenticated
USING (
  COALESCE(((SELECT auth.jwt()) -> 'app_metadata' ->> 'role'), '') = 'super_admin'
);

-- store_search_daily
DROP POLICY IF EXISTS "store_search_daily_owner_select" ON public.store_search_daily;
CREATE POLICY "store_search_daily_owner_select" ON public.store_search_daily
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.stores
    WHERE stores.id = store_search_daily.store_id
      AND stores.owner_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "store_search_daily_superadmin_select" ON public.store_search_daily;
CREATE POLICY "store_search_daily_superadmin_select" ON public.store_search_daily
FOR SELECT TO authenticated
USING (
  COALESCE(((SELECT auth.jwt()) -> 'app_metadata' ->> 'role'), '') = 'super_admin'
);

-- ------------------------------------------------------------------------------
-- 6. RPC public.record_store_event (retrocompatible con llamadas de 4 args)
-- ------------------------------------------------------------------------------

-- Eliminar sobrecarga vieja de 4 args para evitar ambigüedad con DEFAULT NULL
DROP FUNCTION IF EXISTS public.record_store_event(text, text, text, text);

CREATE OR REPLACE FUNCTION public.record_store_event(
  p_store_id text,
  p_event_type text,
  p_session_hash text,
  p_product_id text DEFAULT NULL,
  p_source text DEFAULT NULL,
  p_device text DEFAULT NULL,
  p_entry text DEFAULT NULL,
  p_term text DEFAULT NULL,
  p_zero_results boolean DEFAULT NULL,
  p_items int DEFAULT NULL,
  p_value numeric DEFAULT NULL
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
  -- 1. Validar lista blanca de eventos y formato de session_hash (sin filtrar info)
  IF p_store_id IS NULL OR length(trim(p_store_id)) = 0 THEN
    RETURN;
  END IF;

  IF p_event_type NOT IN (
    'store_view',
    'bio_view',
    'product_view',
    'add_to_cart',
    'whatsapp_click',
    'search',
    'order_sent'
  ) THEN
    RETURN;
  END IF;

  IF p_session_hash IS NULL OR p_session_hash !~ '^[A-Za-z0-9_-]{16,64}$' THEN
    RETURN;
  END IF;

  -- 2. Verificar que la tienda exista y esté activa (silencioso si no existe)
  SELECT EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = p_store_id
      AND COALESCE(s.active, true) = true
  ) INTO v_store_exists;

  IF NOT v_store_exists THEN
    RETURN;
  END IF;

  -- 3. Verificar pertenencia del producto a la tienda
  IF p_event_type IN ('product_view', 'add_to_cart') THEN
    IF p_product_id IS NULL OR length(trim(p_product_id)) = 0 THEN
      RETURN;
    END IF;
  END IF;

  IF p_product_id IS NOT NULL AND length(trim(p_product_id)) > 0 THEN
    SELECT EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = p_product_id
        AND p.store_id = p_store_id
    ) INTO v_product_exists;

    IF NOT v_product_exists THEN
      RETURN;
    END IF;
  ELSE
    p_product_id := NULL;
  END IF;

  -- 4. Validar y normalizar parámetros nuevos en servidor
  -- 4a. Fuente (lista blanca; valor fuera de lista -> 'otro')
  IF p_source IS NOT NULL AND length(trim(p_source)) > 0 THEN
    v_source := lower(trim(p_source));
    IF v_source NOT IN ('instagram', 'tiktok', 'facebook', 'whatsapp', 'google', 'otro', 'directo') THEN
      v_source := 'otro';
    END IF;
  END IF;

  -- 4b. Dispositivo (lista blanca; valor fuera de lista -> 'otro')
  IF p_device IS NOT NULL AND length(trim(p_device)) > 0 THEN
    v_device := lower(trim(p_device));
    IF v_device NOT IN ('celular', 'pc', 'tablet', 'otro') THEN
      v_device := 'otro';
    END IF;
  END IF;

  -- 4c. Entry (página de entrada de la sesión: 'bio' | 'catalogo')
  IF p_entry IS NOT NULL AND length(trim(p_entry)) > 0 THEN
    v_entry := lower(trim(p_entry));
    IF v_entry NOT IN ('bio', 'catalogo') THEN
      v_entry := NULL;
    END IF;
  END IF;

  IF v_entry IS NULL AND (v_source IS NOT NULL OR v_device IS NOT NULL OR p_event_type = 'bio_view') THEN
    v_entry := CASE WHEN p_event_type = 'bio_view' THEN 'bio' ELSE 'catalogo' END;
  END IF;

  -- 4d. Búsqueda: limpiar tildes, dejar solo [a-z0-9 ], colapsar espacios, máx. 40 chars
  IF p_event_type = 'search' THEN
    IF p_term IS NULL OR length(trim(p_term)) = 0 THEN
      RETURN;
    END IF;

    v_term := translate(
      lower(trim(p_term)),
      'áéíóúüñàèìòùâêîôûäëïöüÁÉÍÓÚÜÑÀÈÌÒÙÂÊÎÔÛÄËÏÖÜ',
      'aeiouunaeiouaeiouaeiouaeiouunaeiouaeiouaeiou'
    );
    v_term := regexp_replace(v_term, '[^a-z0-9 ]+', ' ', 'g');
    v_term := trim(regexp_replace(v_term, '\s+', ' ', 'g'));
    v_term := left(v_term, 40);

    IF length(v_term) < 2 THEN
      RETURN;
    END IF;

    v_zero_results := COALESCE(p_zero_results, false);
  END IF;

  -- 4e. Pedido enviado: items entre 0 y 1000, valor entre 0 y 100000; fuera de rango = 0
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

  -- 5. Tope global por tienda: máx. 600 eventos/minuto por store_id
  SELECT count(*) INTO v_store_min_count
  FROM public.store_events
  WHERE store_id = p_store_id
    AND created_at >= now() - interval '1 minute';

  IF v_store_min_count >= 600 THEN
    RETURN;
  END IF;

  -- 6. Tope por sesión: máx. 30 eventos/minuto por (store_id, session_hash)
  SELECT count(*) INTO v_session_min_count
  FROM public.store_events
  WHERE store_id = p_store_id
    AND session_hash = p_session_hash
    AND created_at >= now() - interval '1 minute';

  IF v_session_min_count >= 30 THEN
    RETURN;
  END IF;

  -- 7. Deduplicación anti-inflado por tipo de evento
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
    -- add_to_cart y whatsapp_click: máx. 1 por (store, product, session) cada 60 s
    SELECT EXISTS (
      SELECT 1 FROM public.store_events
      WHERE store_id = p_store_id
        AND session_hash = p_session_hash
        AND event_type = p_event_type
        AND COALESCE(product_id, '') = COALESCE(p_product_id, '')
        AND created_at >= now() - interval '60 seconds'
    ) INTO v_is_dup;
  END IF;

  IF v_is_dup THEN
    RETURN;
  END IF;

  -- 8. Registrar evento + suma atómica en resúmenes diarios (fecha Lima) + histórico en stores
  v_lima_date := (now() AT TIME ZONE 'America/Lima')::date;

  INSERT INTO public.store_events (
    store_id,
    event_type,
    product_id,
    session_hash,
    source,
    device,
    entry,
    search_term
  )
  VALUES (
    p_store_id,
    p_event_type,
    p_product_id,
    p_session_hash,
    v_source,
    v_device,
    v_entry,
    v_term
  );

  -- 8a. Resumen diario general (store_metrics_daily)
  IF p_event_type IN ('store_view', 'bio_view', 'product_view', 'add_to_cart', 'whatsapp_click', 'order_sent') THEN
    INSERT INTO public.store_metrics_daily (
      store_id,
      metric_date,
      store_views,
      bio_views,
      product_views,
      add_to_cart,
      whatsapp_clicks,
      orders_sent,
      orders_items,
      orders_value
    )
    VALUES (
      p_store_id,
      v_lima_date,
      CASE WHEN p_event_type = 'store_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'bio_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'product_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'add_to_cart' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'whatsapp_click' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'order_sent' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'order_sent' THEN v_order_items ELSE 0 END,
      CASE WHEN p_event_type = 'order_sent' THEN v_order_value ELSE 0 END
    )
    ON CONFLICT (store_id, metric_date) DO UPDATE
    SET
      store_views = public.store_metrics_daily.store_views + EXCLUDED.store_views,
      bio_views = public.store_metrics_daily.bio_views + EXCLUDED.bio_views,
      product_views = public.store_metrics_daily.product_views + EXCLUDED.product_views,
      add_to_cart = public.store_metrics_daily.add_to_cart + EXCLUDED.add_to_cart,
      whatsapp_clicks = public.store_metrics_daily.whatsapp_clicks + EXCLUDED.whatsapp_clicks,
      orders_sent = public.store_metrics_daily.orders_sent + EXCLUDED.orders_sent,
      orders_items = public.store_metrics_daily.orders_items + EXCLUDED.orders_items,
      orders_value = public.store_metrics_daily.orders_value + EXCLUDED.orders_value;
  END IF;

  -- 8b. Resumen diario por producto (store_product_metrics_daily)
  IF p_product_id IS NOT NULL AND p_event_type IN ('product_view', 'add_to_cart', 'whatsapp_click') THEN
    INSERT INTO public.store_product_metrics_daily (
      store_id,
      product_id,
      metric_date,
      product_views,
      add_to_cart,
      whatsapp_clicks
    )
    VALUES (
      p_store_id,
      p_product_id,
      v_lima_date,
      CASE WHEN p_event_type = 'product_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'add_to_cart' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'whatsapp_click' THEN 1 ELSE 0 END
    )
    ON CONFLICT (store_id, product_id, metric_date) DO UPDATE
    SET
      product_views = public.store_product_metrics_daily.product_views + EXCLUDED.product_views,
      add_to_cart = public.store_product_metrics_daily.add_to_cart + EXCLUDED.add_to_cart,
      whatsapp_clicks = public.store_product_metrics_daily.whatsapp_clicks + EXCLUDED.whatsapp_clicks;
  END IF;

  -- 8c. Resumen diario por fuente, dispositivo y página de entrada (store_source_daily)
  --     Registra SIEMPRE store_view / bio_view / whatsapp_click con COALESCE seguro
  IF p_event_type IN ('store_view', 'bio_view', 'whatsapp_click') THEN
    INSERT INTO public.store_source_daily (
      store_id,
      metric_date,
      source,
      device,
      entry,
      visits,
      bio_views,
      whatsapp_clicks
    )
    VALUES (
      p_store_id,
      v_lima_date,
      COALESCE(v_source, 'directo'),
      COALESCE(v_device, 'otro'),
      COALESCE(v_entry, 'catalogo'),
      CASE WHEN p_event_type = 'store_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'bio_view' THEN 1 ELSE 0 END,
      CASE WHEN p_event_type = 'whatsapp_click' THEN 1 ELSE 0 END
    )
    ON CONFLICT (store_id, metric_date, source, device, entry) DO UPDATE
    SET
      visits = public.store_source_daily.visits + EXCLUDED.visits,
      bio_views = public.store_source_daily.bio_views + EXCLUDED.bio_views,
      whatsapp_clicks = public.store_source_daily.whatsapp_clicks + EXCLUDED.whatsapp_clicks;
  END IF;

  -- 8d. Resumen diario de búsquedas (store_search_daily)
  IF p_event_type = 'search' AND v_term IS NOT NULL THEN
    INSERT INTO public.store_search_daily (
      store_id,
      metric_date,
      term,
      searches,
      zero_results
    )
    VALUES (
      p_store_id,
      v_lima_date,
      v_term,
      1,
      CASE WHEN v_zero_results THEN 1 ELSE 0 END
    )
    ON CONFLICT (store_id, metric_date, term) DO UPDATE
    SET
      searches = public.store_search_daily.searches + EXCLUDED.searches,
      zero_results = public.store_search_daily.zero_results + EXCLUDED.zero_results;
  END IF;

  -- 8e. Mantener sincronizados totales históricos en stores (solo store_view y whatsapp_click)
  IF p_event_type = 'store_view' THEN
    UPDATE public.stores
    SET views = COALESCE(views, 0) + 1
    WHERE id = p_store_id;
  ELSIF p_event_type = 'whatsapp_click' THEN
    UPDATE public.stores
    SET whatsapp_clicks = COALESCE(whatsapp_clicks, 0) + 1
    WHERE id = p_store_id;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_store_event(
  text, text, text, text, text, text, text, text, boolean, int, numeric
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.record_store_event(
  text, text, text, text, text, text, text, text, boolean, int, numeric
) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 7. Retención nocturna: agregar store_source_daily y store_search_daily (13 meses)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cleanup_old_store_metrics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_deleted_events int := 0;
  v_deleted_daily int := 0;
  v_deleted_product_daily int := 0;
  v_deleted_source_daily int := 0;
  v_deleted_search_daily int := 0;
  v_cutoff_date date;
BEGIN
  v_cutoff_date := ((now() AT TIME ZONE 'America/Lima')::date - interval '13 months')::date;

  DELETE FROM public.store_events
  WHERE created_at < now() - interval '30 days';
  GET DIAGNOSTICS v_deleted_events = ROW_COUNT;

  DELETE FROM public.store_metrics_daily
  WHERE metric_date < v_cutoff_date;
  GET DIAGNOSTICS v_deleted_daily = ROW_COUNT;

  DELETE FROM public.store_product_metrics_daily
  WHERE metric_date < v_cutoff_date;
  GET DIAGNOSTICS v_deleted_product_daily = ROW_COUNT;

  DELETE FROM public.store_source_daily
  WHERE metric_date < v_cutoff_date;
  GET DIAGNOSTICS v_deleted_source_daily = ROW_COUNT;

  DELETE FROM public.store_search_daily
  WHERE metric_date < v_cutoff_date;
  GET DIAGNOSTICS v_deleted_search_daily = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_events', v_deleted_events,
    'deleted_daily', v_deleted_daily,
    'deleted_product_daily', v_deleted_product_daily,
    'deleted_source_daily', v_deleted_source_daily,
    'deleted_search_daily', v_deleted_search_daily
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cleanup_old_store_metrics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_old_store_metrics() TO service_role;

NOTIFY pgrst, 'reload schema';

-- ==============================================================================
-- SQL PARA REVERTIR (en orden estricto, comentado)
-- ==============================================================================
-- 1. Restaurar record_store_event de 4 args (de 20261208160000_f66_store_events_and_metrics.sql)
--    y cleanup_old_store_metrics sin las 2 tablas nuevas:
-- DROP FUNCTION IF EXISTS public.record_store_event(text, text, text, text, text, text, text, text, boolean, int, numeric);
-- -- (Re-aplicar CREATE OR REPLACE FUNCTION public.record_store_event(text, text, text, text) y cleanup_old_store_metrics() de 20261208160000)
--
-- 2. Borrar tablas diarias nuevas:
-- DROP TABLE IF EXISTS public.store_search_daily;
-- DROP TABLE IF EXISTS public.store_source_daily;
--
-- 3. Quitar columnas nuevas de store_metrics_daily y store_events:
-- ALTER TABLE public.store_metrics_daily
--   DROP COLUMN IF EXISTS orders_value,
--   DROP COLUMN IF EXISTS orders_items,
--   DROP COLUMN IF EXISTS orders_sent,
--   DROP COLUMN IF EXISTS bio_views;
--
-- DROP INDEX IF EXISTS public.idx_store_events_search_dedup;
-- ALTER TABLE public.store_events
--   DROP CONSTRAINT IF EXISTS store_events_search_term_check,
--   DROP CONSTRAINT IF EXISTS store_events_entry_check,
--   DROP CONSTRAINT IF EXISTS store_events_device_check,
--   DROP CONSTRAINT IF EXISTS store_events_source_check,
--   DROP CONSTRAINT IF EXISTS store_events_event_type_check;
-- ALTER TABLE public.store_events
--   DROP COLUMN IF EXISTS search_term,
--   DROP COLUMN IF EXISTS entry,
--   DROP COLUMN IF EXISTS device,
--   DROP COLUMN IF EXISTS source;
-- DELETE FROM public.store_events WHERE event_type NOT IN ('store_view', 'product_view', 'add_to_cart', 'whatsapp_click');
-- ALTER TABLE public.store_events
--   ADD CONSTRAINT store_events_event_type_check
--   CHECK (event_type IN ('store_view', 'product_view', 'add_to_cart', 'whatsapp_click'));
-- NOTIFY pgrst, 'reload schema';
