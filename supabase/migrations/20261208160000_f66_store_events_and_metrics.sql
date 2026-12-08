-- ==============================================================================
-- Migración: F66 PR 1 - Tablas de métricas de tienda, RPC anti-inflado y retención
-- Archivo: supabase/migrations/20261208160000_f66_store_events_and_metrics.sql
-- Fecha: 2026-12-08
-- Estado: SOLO ARCHIVO (NO APLICAR EN PRODUCCIÓN HASTA MERGE Y OK DE JACK)
--
-- Contenido:
--   1. Tablas: public.store_events (retención 30 días),
--              public.store_metrics_daily (retención 13 meses, fecha Lima),
--              public.store_product_metrics_daily (retención 13 meses, fecha Lima).
--   2. Índices para consultas anti-inflado, lectura por tienda/fecha y purga.
--   3. RLS en las 3 tablas: solo SELECT para dueño y super_admin; 0 escritura directa.
--   4. RPC public.record_store_event (SECURITY DEFINER, search_path fijo) con:
--      - Lista blanca de eventos y validación de session_hash (sin PII).
--      - Validación silenciosa de tienda existente/activa y producto perteneciente a la tienda.
--      - Anti-inflado: store_view 1/30 min, product_view 1/30 min por producto,
--        add_to_cart y whatsapp_click 1/60 s por producto, máx. 30/min por sesión,
--        y tope global 600/min por tienda.
--      - Suma atómica en resúmenes diarios (hora Lima) y sincronización de
--        stores.views / stores.whatsapp_clicks ("Histórico total").
--   5. Función public.cleanup_old_store_metrics() y job pg_cron
--      dizi_store_events_retention (04:30 Lima = 30 9 * * * UTC).
--   6. Script de reversión comentado al final en orden estricto.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Tablas
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.store_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  store_id text NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('store_view', 'product_view', 'add_to_cart', 'whatsapp_click')),
  product_id text REFERENCES public.products(id) ON DELETE SET NULL,
  session_hash text NOT NULL CHECK (char_length(session_hash) BETWEEN 16 AND 64),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.store_metrics_daily (
  store_id text NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  store_views int NOT NULL DEFAULT 0 CHECK (store_views >= 0),
  product_views int NOT NULL DEFAULT 0 CHECK (product_views >= 0),
  add_to_cart int NOT NULL DEFAULT 0 CHECK (add_to_cart >= 0),
  whatsapp_clicks int NOT NULL DEFAULT 0 CHECK (whatsapp_clicks >= 0),
  PRIMARY KEY (store_id, metric_date)
);

CREATE TABLE IF NOT EXISTS public.store_product_metrics_daily (
  store_id text NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  product_views int NOT NULL DEFAULT 0 CHECK (product_views >= 0),
  add_to_cart int NOT NULL DEFAULT 0 CHECK (add_to_cart >= 0),
  whatsapp_clicks int NOT NULL DEFAULT 0 CHECK (whatsapp_clicks >= 0),
  PRIMARY KEY (store_id, product_id, metric_date)
);

-- ------------------------------------------------------------------------------
-- 2. Índices
-- ------------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_store_events_store_created
  ON public.store_events (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_store_events_dedup
  ON public.store_events (store_id, session_hash, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_store_events_created_at
  ON public.store_events (created_at);

CREATE INDEX IF NOT EXISTS idx_store_metrics_daily_date
  ON public.store_metrics_daily (metric_date);

CREATE INDEX IF NOT EXISTS idx_store_product_metrics_daily_date
  ON public.store_product_metrics_daily (metric_date);

-- ------------------------------------------------------------------------------
-- 3. Row Level Security (solo SELECT para dueño y super_admin; sin escritura directa)
-- ------------------------------------------------------------------------------

ALTER TABLE public.store_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_metrics_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_product_metrics_daily ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.store_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.store_metrics_daily FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.store_product_metrics_daily FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.store_events TO authenticated;
GRANT SELECT ON public.store_metrics_daily TO authenticated;
GRANT SELECT ON public.store_product_metrics_daily TO authenticated;

-- store_events
DROP POLICY IF EXISTS "store_events_owner_select" ON public.store_events;
CREATE POLICY "store_events_owner_select" ON public.store_events
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.stores
    WHERE stores.id = store_events.store_id
      AND stores.owner_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "store_events_superadmin_select" ON public.store_events;
CREATE POLICY "store_events_superadmin_select" ON public.store_events
FOR SELECT TO authenticated
USING (
  COALESCE(((SELECT auth.jwt()) -> 'app_metadata' ->> 'role'), '') = 'super_admin'
);

-- store_metrics_daily
DROP POLICY IF EXISTS "store_metrics_daily_owner_select" ON public.store_metrics_daily;
CREATE POLICY "store_metrics_daily_owner_select" ON public.store_metrics_daily
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.stores
    WHERE stores.id = store_metrics_daily.store_id
      AND stores.owner_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "store_metrics_daily_superadmin_select" ON public.store_metrics_daily;
CREATE POLICY "store_metrics_daily_superadmin_select" ON public.store_metrics_daily
FOR SELECT TO authenticated
USING (
  COALESCE(((SELECT auth.jwt()) -> 'app_metadata' ->> 'role'), '') = 'super_admin'
);

-- store_product_metrics_daily
DROP POLICY IF EXISTS "store_product_metrics_daily_owner_select" ON public.store_product_metrics_daily;
CREATE POLICY "store_product_metrics_daily_owner_select" ON public.store_product_metrics_daily
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.stores
    WHERE stores.id = store_product_metrics_daily.store_id
      AND stores.owner_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "store_product_metrics_daily_superadmin_select" ON public.store_product_metrics_daily;
CREATE POLICY "store_product_metrics_daily_superadmin_select" ON public.store_product_metrics_daily
FOR SELECT TO authenticated
USING (
  COALESCE(((SELECT auth.jwt()) -> 'app_metadata' ->> 'role'), '') = 'super_admin'
);

-- ------------------------------------------------------------------------------
-- 4. RPC public.record_store_event (SECURITY DEFINER + anti-inflado + resúmenes)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_store_event(
  p_store_id text,
  p_event_type text,
  p_session_hash text,
  p_product_id text DEFAULT NULL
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
BEGIN
  -- 1. Validar lista blanca de eventos y formato de session_hash (sin filtrar info)
  IF p_store_id IS NULL OR length(trim(p_store_id)) = 0 THEN
    RETURN;
  END IF;

  IF p_event_type NOT IN ('store_view', 'product_view', 'add_to_cart', 'whatsapp_click') THEN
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

  -- 4. Tope global por tienda: máx. 600 eventos/minuto por store_id
  SELECT count(*) INTO v_store_min_count
  FROM public.store_events
  WHERE store_id = p_store_id
    AND created_at >= now() - interval '1 minute';

  IF v_store_min_count >= 600 THEN
    RETURN;
  END IF;

  -- 5. Tope por sesión: máx. 30 eventos/minuto por (store_id, session_hash)
  SELECT count(*) INTO v_session_min_count
  FROM public.store_events
  WHERE store_id = p_store_id
    AND session_hash = p_session_hash
    AND created_at >= now() - interval '1 minute';

  IF v_session_min_count >= 30 THEN
    RETURN;
  END IF;

  -- 6. Deduplicación anti-inflado por tipo de evento
  IF p_event_type = 'store_view' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.store_events
      WHERE store_id = p_store_id
        AND session_hash = p_session_hash
        AND event_type = 'store_view'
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

  -- 7. Registrar evento + suma atómica en resúmenes diarios (fecha Lima) + histórico en stores
  v_lima_date := (now() AT TIME ZONE 'America/Lima')::date;

  INSERT INTO public.store_events (store_id, event_type, product_id, session_hash)
  VALUES (p_store_id, p_event_type, p_product_id, p_session_hash);

  INSERT INTO public.store_metrics_daily (
    store_id,
    metric_date,
    store_views,
    product_views,
    add_to_cart,
    whatsapp_clicks
  )
  VALUES (
    p_store_id,
    v_lima_date,
    CASE WHEN p_event_type = 'store_view' THEN 1 ELSE 0 END,
    CASE WHEN p_event_type = 'product_view' THEN 1 ELSE 0 END,
    CASE WHEN p_event_type = 'add_to_cart' THEN 1 ELSE 0 END,
    CASE WHEN p_event_type = 'whatsapp_click' THEN 1 ELSE 0 END
  )
  ON CONFLICT (store_id, metric_date) DO UPDATE
  SET
    store_views = public.store_metrics_daily.store_views + EXCLUDED.store_views,
    product_views = public.store_metrics_daily.product_views + EXCLUDED.product_views,
    add_to_cart = public.store_metrics_daily.add_to_cart + EXCLUDED.add_to_cart,
    whatsapp_clicks = public.store_metrics_daily.whatsapp_clicks + EXCLUDED.whatsapp_clicks;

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

REVOKE ALL ON FUNCTION public.record_store_event(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_store_event(text, text, text, text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Retención nocturna: store_events > 30 días, resúmenes > 13 meses (04:30 Lima)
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

  RETURN jsonb_build_object(
    'deleted_events', v_deleted_events,
    'deleted_daily', v_deleted_daily,
    'deleted_product_daily', v_deleted_product_daily
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cleanup_old_store_metrics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_old_store_metrics() TO service_role;

-- Programar job nocturno en pg_cron (04:30 Lima = 09:30 UTC -> '30 9 * * *')
DO $$
DECLARE
  v_job_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO v_job_id
    FROM cron.job
    WHERE jobname = 'dizi_store_events_retention'
    LIMIT 1;

    IF v_job_id IS NOT NULL THEN
      PERFORM cron.unschedule(v_job_id);
    END IF;

    PERFORM cron.schedule(
      'dizi_store_events_retention',
      '30 9 * * *',
      'SELECT public.cleanup_old_store_metrics();'
    );
  END IF;
END;
$$;

-- ==============================================================================
-- SQL PARA REVERTIR (en orden estricto, comentado)
-- ==============================================================================
-- DO $$
-- DECLARE v_job_id bigint;
-- BEGIN
--   IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
--     SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'dizi_store_events_retention' LIMIT 1;
--     IF v_job_id IS NOT NULL THEN PERFORM cron.unschedule(v_job_id); END IF;
--   END IF;
-- END; $$;
-- DROP FUNCTION IF EXISTS public.cleanup_old_store_metrics();
-- DROP FUNCTION IF EXISTS public.record_store_event(text, text, text, text);
-- DROP TABLE IF EXISTS public.store_product_metrics_daily;
-- DROP TABLE IF EXISTS public.store_metrics_daily;
-- DROP TABLE IF EXISTS public.store_events;
