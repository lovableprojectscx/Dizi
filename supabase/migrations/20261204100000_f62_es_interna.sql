-- ============================================================================
-- F62 (RF-62.1, RF-62.2): Columna `stores.es_interna`
-- Identifica las 13 tiendas internas de demos y pruebas de Jack para:
--   1. Excluirlas de `semilla_sunset_targets` y `apply_semilla_sunset` (25 dic).
--   2. Mantenerlas siempre en estado `'activa'` en `store_access_state`.
--   3. Proteger la columna en `protect_store_billing_columns` (solo super/sistema).
--
-- ORDEN DE DESPLIEGUE OBLIGATORIO:
--   1. Guardar respaldo de funciones (`pg_get_functiondef`) en `_respaldos/`.
--   2. Aplicar ESTA migración en producción ANTES del merge de `f62-internas`.
--   3. Luego hacer merge de `f62-internas` a `master`.
--
-- Nota: `get_public_store` NO se modifica (no se expone `es_interna` al público).
-- Definiciones base tomadas de las últimas migraciones vigentes en `master c920b02`:
--   - `protect_store_billing_columns()`: `20261203100000_f61_estilo_anterior.sql`
--   - `store_access_state(text)`: `20261123180000_f57_sin_plan_gratis.sql`
--   - `semilla_sunset_targets(date)` y `apply_semilla_sunset()`: `20261124120000_f57_1_sunset_targets.sql`
-- ============================================================================

-- 1. Agregar columna con default false
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS es_interna boolean NOT NULL DEFAULT false;

-- 2. Backfill exacto de las 13 tiendas confirmadas por Jack (4 dic 2026)
UPDATE public.stores
SET es_interna = true
WHERE slug IN (
  'ahorro',
  'aura',
  'grano-miga',
  'aura-botanicals',
  'nova-setup',
  'na',
  'floresta',
  'jackjack',
  'prrrr',
  'prueba-meta-ads',
  'tienda-prueba-norte',
  'zapatillasidezasite',
  'pequeididenzasitet'
);

-- 3. Proteger `es_interna` en `protect_store_billing_columns()` (conservando `estilo_anterior` de F61)
CREATE OR REPLACE FUNCTION public.protect_store_billing_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Super admin y roles del sistema tienen acceso total
  IF current_user IN ('postgres', 'supabase_admin', 'service_role')
     OR (COALESCE(((SELECT auth.jwt()) -> 'app_metadata' ->> 'role'), '') = 'super_admin') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.plan := 'pro';
    NEW.plan_expires_at := now() + interval '7 days';
    NEW.subscription_status := 'trial';
    NEW.custom_price := NULL;
    NEW.plan_duration_months := NULL;
    NEW.cancelled_at := NULL;
    NEW.views := 0;
    NEW.whatsapp_clicks := 0;
    NEW.referral_rewarded := false;
    NEW.egress_bytes := 0;
    NEW.show_dizi_branding := NULL;
    NEW.estilo_anterior := false;
    NEW.es_interna := false;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.plan IS DISTINCT FROM OLD.plan THEN
      RAISE EXCEPTION 'columna protegida: plan' USING ERRCODE = '42501';
    END IF;
    IF NEW.plan_expires_at IS DISTINCT FROM OLD.plan_expires_at THEN
      RAISE EXCEPTION 'columna protegida: plan_expires_at' USING ERRCODE = '42501';
    END IF;
    IF NEW.subscription_status IS DISTINCT FROM OLD.subscription_status THEN
      RAISE EXCEPTION 'columna protegida: subscription_status' USING ERRCODE = '42501';
    END IF;
    IF NEW.custom_price IS DISTINCT FROM OLD.custom_price THEN
      RAISE EXCEPTION 'columna protegida: custom_price' USING ERRCODE = '42501';
    END IF;
    IF NEW.plan_duration_months IS DISTINCT FROM OLD.plan_duration_months THEN
      RAISE EXCEPTION 'columna protegida: plan_duration_months' USING ERRCODE = '42501';
    END IF;
    IF NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at THEN
      RAISE EXCEPTION 'columna protegida: cancelled_at' USING ERRCODE = '42501';
    END IF;
    IF NEW.views IS DISTINCT FROM OLD.views THEN
      RAISE EXCEPTION 'columna protegida: views' USING ERRCODE = '42501';
    END IF;
    IF NEW.whatsapp_clicks IS DISTINCT FROM OLD.whatsapp_clicks THEN
      RAISE EXCEPTION 'columna protegida: whatsapp_clicks' USING ERRCODE = '42501';
    END IF;
    IF NEW.referral_rewarded IS DISTINCT FROM OLD.referral_rewarded THEN
      RAISE EXCEPTION 'columna protegida: referral_rewarded' USING ERRCODE = '42501';
    END IF;
    IF NEW.egress_bytes IS DISTINCT FROM OLD.egress_bytes THEN
      RAISE EXCEPTION 'columna protegida: egress_bytes' USING ERRCODE = '42501';
    END IF;
    IF NEW.legacy_model IS DISTINCT FROM OLD.legacy_model THEN
      RAISE EXCEPTION 'columna protegida: legacy_model' USING ERRCODE = '42501';
    END IF;
    IF NEW.legacy_niche IS DISTINCT FROM OLD.legacy_niche THEN
      RAISE EXCEPTION 'columna protegida: legacy_niche' USING ERRCODE = '42501';
    END IF;
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
      RAISE EXCEPTION 'columna protegida: owner_id' USING ERRCODE = '42501';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'columna protegida: id' USING ERRCODE = '42501';
    END IF;
    IF NEW.estilo_anterior IS DISTINCT FROM OLD.estilo_anterior THEN
      RAISE EXCEPTION 'columna protegida: estilo_anterior' USING ERRCODE = '42501';
    END IF;
    IF NEW.es_interna IS DISTINCT FROM OLD.es_interna THEN
      RAISE EXCEPTION 'columna protegida: es_interna' USING ERRCODE = '42501';
    END IF;

    -- referred_by: solo se permite asignar si antes era NULL y la tienda fue creada en los últimos 10 minutos
    IF NEW.referred_by IS DISTINCT FROM OLD.referred_by THEN
      IF OLD.referred_by IS NOT NULL OR OLD.created_at < (now() - interval '10 minutes') THEN
        RAISE EXCEPTION 'columna protegida: referred_by' USING ERRCODE = '42501';
      END IF;
    END IF;

    -- show_dizi_branding: solo falla si el valor cambia a false en plan semilla o degradado
    IF NEW.show_dizi_branding IS FALSE
       AND OLD.show_dizi_branding IS DISTINCT FROM NEW.show_dizi_branding
       AND (OLD.plan = 'semilla' OR public.effective_product_limit(OLD.id) <= 20) THEN
      RAISE EXCEPTION 'columna protegida: show_dizi_branding' USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$function$;

-- 4. Actualizar `public.store_access_state(p_store_id text)` para respetar `es_interna`
CREATE OR REPLACE FUNCTION public.store_access_state(p_store_id text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_store public.stores%ROWTYPE;
  v_pausa_activa boolean := false;
  v_pausa_desde timestamptz := NULL;
  v_raw_val jsonb;
  v_now timestamptz;
BEGIN
  SELECT * INTO v_store FROM public.stores WHERE id = p_store_id;
  IF NOT FOUND THEN
    RETURN 'pausa';
  END IF;

  -- 1. Excepciones que nunca entran en pausa
  -- (0) Tiendas internas marcadas explícitamente en BD (F62)
  IF COALESCE(v_store.es_interna, false) IS TRUE THEN
    RETURN 'activa';
  END IF;
  -- (a) Demos (*-demo)
  IF v_store.slug LIKE '%-demo' THEN
    RETURN 'activa';
  END IF;
  -- (b) Auditorías y pruebas continuas (zz-*)
  IF v_store.slug LIKE 'zz-%' THEN
    RETURN 'activa';
  END IF;
  -- (c) Cuentas internas con plan ilimitado sin vencimiento
  IF v_store.plan = 'ilimitado' AND v_store.plan_expires_at IS NULL THEN
    RETURN 'activa';
  END IF;

  -- 2. Regla Semilla (F57.2): Una Semilla NUNCA pasa a 'pausa' directamente
  -- La pausa solo llega después de que apply_semilla_sunset la convierte en prueba y esa prueba vence + 3 días.
  IF v_store.plan = 'semilla' THEN
    RETURN 'activa';
  END IF;

  -- 3. Leer configuración desde public.app_config
  BEGIN
    SELECT value INTO v_raw_val FROM public.app_config WHERE key = 'pausa_activa';
    IF v_raw_val IS NOT NULL THEN
      IF jsonb_typeof(v_raw_val) = 'boolean' THEN
        v_pausa_activa := (v_raw_val)::boolean;
      ELSE
        v_pausa_activa := (v_raw_val #>> '{}') = 'true';
      END IF;
    END IF;

    SELECT value INTO v_raw_val FROM public.app_config WHERE key = 'pausa_desde';
    IF v_raw_val IS NOT NULL AND jsonb_typeof(v_raw_val) != 'null' THEN
      BEGIN
        v_pausa_desde := (v_raw_val #>> '{}')::timestamptz;
      EXCEPTION WHEN OTHERS THEN
        v_pausa_desde := NULL;
      END;
    END IF;
  EXCEPTION WHEN undefined_table THEN
    v_pausa_activa := false;
    v_pausa_desde := NULL;
  END;

  -- 4. Si el interruptor general está apagado (false), todo es idéntico a hoy (activa)
  IF NOT v_pausa_activa THEN
    RETURN 'activa';
  END IF;

  -- 5. Tiendas sin fecha de expiración
  IF v_store.plan_expires_at IS NULL THEN
    RETURN 'activa';
  END IF;

  -- 6. Tiendas pagadas que vencieron ANTES de pausa_desde (Milance, Giosathi, etc.)
  -- Si plan <> 'semilla' y (plan_expires_at + 3 días) < pausa_desde -> 'activa' (régimen anterior: como Semilla efectiva)
  IF v_pausa_desde IS NOT NULL AND (v_store.plan_expires_at + interval '3 days') < v_pausa_desde THEN
    RETURN 'activa';
  END IF;

  -- 7. Régimen nuevo (con pausa_activa = true):
  -- Evaluación con tolerancia de 3 días (período de gracia)
  v_now := now();
  IF v_now <= v_store.plan_expires_at THEN
    RETURN 'activa';
  ELSIF v_now <= (v_store.plan_expires_at + interval '3 days') THEN
    RETURN 'gracia';
  ELSE
    RETURN 'pausa';
  END IF;
END;
$function$;

COMMENT ON FUNCTION public.store_access_state(text) IS
  'Calcula el estado de acceso comercial de una tienda: activa, gracia o pausa. F62: es_interna siempre activa.';

-- 5. Actualizar `public.semilla_sunset_targets(p_s date)` excluyendo `es_interna = true`
CREATE OR REPLACE FUNCTION public.semilla_sunset_targets(p_s date)
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT s.id
  FROM public.stores s
  WHERE p_s IS NOT NULL
    AND (
      s.plan = 'semilla'
      OR (
        s.plan <> 'semilla'
        AND s.plan_expires_at IS NOT NULL
        AND (s.plan_expires_at + interval '3 days') < (p_s::timestamp AT TIME ZONE 'America/Lima')
      )
    )
    AND COALESCE(s.es_interna, false) = false
    AND s.slug NOT LIKE '%-demo'
    AND s.slug NOT LIKE 'zz-%'
    AND NOT (s.plan = 'ilimitado' AND s.plan_expires_at IS NULL)
  ORDER BY s.id;
$function$;

COMMENT ON FUNCTION public.semilla_sunset_targets(date) IS
  'F57.1 + F62: Devuelve los IDs de tiendas en plan gratis efectivo al inicio del día S en Lima, excluyendo es_interna, *-demo, zz-* e ilimitado sin vencimiento.';

REVOKE EXECUTE ON FUNCTION public.semilla_sunset_targets(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.semilla_sunset_targets(date) TO service_role;

-- 6. Recrear `public.apply_semilla_sunset()` idéntica a producción (usa `semilla_sunset_targets`)
CREATE OR REPLACE FUNCTION public.apply_semilla_sunset()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_semilla_fin date := NULL;
  v_today_lima date;
  v_raw_val jsonb;
  v_migrated_ids text[] := '{}';
  v_migrated_count integer := 0;
  v_new_expiry timestamptz;
BEGIN
  -- 1. Leer semilla_fin desde public.app_config
  BEGIN
    SELECT value INTO v_raw_val FROM public.app_config WHERE key = 'semilla_fin';
    IF v_raw_val IS NOT NULL AND jsonb_typeof(v_raw_val) != 'null' THEN
      BEGIN
        v_semilla_fin := (v_raw_val #>> '{}')::date;
      EXCEPTION WHEN OTHERS THEN
        v_semilla_fin := NULL;
      END;
    END IF;
  EXCEPTION WHEN undefined_table THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tabla public.app_config no existe');
  END;

  -- 2. Si semilla_fin es NULL, no hay transición
  IF v_semilla_fin IS NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'migrated_count', 0,
      'reason', 'semilla_fin no configurada (NULL); no se aplica transición'
    );
  END IF;

  -- 3. Evaluar con fecha oficial de Lima
  v_today_lima := (now() AT TIME ZONE 'America/Lima')::date;
  IF v_today_lima < v_semilla_fin THEN
    RETURN jsonb_build_object(
      'success', true,
      'migrated_count', 0,
      'reason', format('Fecha actual de Lima (%s) es anterior a semilla_fin (%s)', v_today_lima, v_semilla_fin)
    );
  END IF;

  -- 4. Expiración calculada a 7 días en UTC timestamptz
  v_new_expiry := now() + interval '7 days';

  -- 5. Migrar el grupo único definido por public.semilla_sunset_targets(v_semilla_fin)
  WITH targets AS (
    SELECT target_id AS id
    FROM public.semilla_sunset_targets(v_semilla_fin) AS target_id
  ),
  updated AS (
    UPDATE public.stores s
    SET
      plan = 'pro',
      subscription_status = 'trial',
      plan_expires_at = v_new_expiry,
      updated_at = now()
    FROM targets t
    WHERE s.id = t.id
    RETURNING s.id
  )
  SELECT array_agg(id), count(*) INTO v_migrated_ids, v_migrated_count FROM updated;

  RETURN jsonb_build_object(
    'success', true,
    'migrated_count', COALESCE(v_migrated_count, 0),
    'migrated_ids', COALESCE(v_migrated_ids, '{}'::text[]),
    'new_plan', 'pro',
    'new_status', 'trial',
    'plan_expires_at', v_new_expiry
  );
END;
$function$;

COMMENT ON FUNCTION public.apply_semilla_sunset() IS
  'Aplica la transición de Semilla y vencidas al inicio del día S a prueba Pro de 7 días usando semilla_sunset_targets. Idempotente. Solo actúa si semilla_fin ya llegó en hora Lima.';

REVOKE EXECUTE ON FUNCTION public.apply_semilla_sunset() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_semilla_sunset() TO service_role;

-- ============================================================================
-- ROLLBACK (ejecutar EN ESTE ORDEN si se requiere revertir):
--   1. Restaurar `public.apply_semilla_sunset()`, `public.semilla_sunset_targets(date)`,
--      `public.store_access_state(text)` y `public.protect_store_billing_columns()`
--      desde el respaldo guardado en `_respaldos/` (o migraciones F57/F57.1/F61).
--   2. Reaplicar `REVOKE/GRANT` en `semilla_sunset_targets` y `apply_semilla_sunset`.
--   3. Eliminar la columna:
--      ALTER TABLE public.stores DROP COLUMN IF EXISTS es_interna;
-- ============================================================================
