-- ==============================================================================
-- Nivel 3 · Verificación post-migración (SOLO LECTURA)
-- Ejecutar tras aplicar cualquier migración en producción (o local) y luego de
-- `NOTIFY pgrst, 'reload schema';`.
--
-- Regla de salida:
--   - 0 filas = TODO LIMPIO (ningún problema detectado).
--   - >= 1 fila = REVISAR antes de dar la migración por buena.
--
-- Acompañar con:
--   1. `npx supabase migration list --linked` (verificar paridad 1:1 con
--      `supabase/migrations/`).
--   2. Revisión de logs de PostgREST (`/rest/v1/stores`, `get_public_store`,
--      `record_store_event`, `create_public_order`) durante 10 minutos
--      (PENDIENTES-DIZI.md §J).
-- ==============================================================================

WITH
-- 1. Anomalías en supabase_migrations.schema_migrations
--    (versiones vacías, formato distinto a 14 dígitos o versión huérfana conocida)
migration_history_issues AS (
  SELECT
    'migration_history'::text AS check_name,
    COALESCE(version, '<NULL>') AS object_name,
    CASE
      WHEN version = '20260824212841' THEN 'Versión huérfana histórica detectada'
      ELSE 'Formato de versión inesperado en schema_migrations'
    END AS detail
  FROM supabase_migrations.schema_migrations
  WHERE version IS NULL
     OR version !~ '^[0-9]{14}$'
     OR version = '20260824212841'
),

-- 2. Regla anti-ambigüedad PostgREST (PGRST201 / HTTP 300):
--    Ninguna tabla en `public` debe tener FK a `stores` y a `products`/`categories`
--    simultáneamente dentro de su PRIMARY KEY (PostgREST la interpreta como tabla puente).
pk_cols AS (
  SELECT c.conrelid, unnest(c.conkey) AS attnum
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public' AND c.contype = 'p'
),
fk_in_pk AS (
  SELECT
    c.conrelid::regclass::text AS table_name,
    c.confrelid::regclass::text AS ref_table
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND c.contype = 'f'
    AND EXISTS (
      SELECT 1
      FROM unnest(c.conkey) AS k(attnum)
      JOIN pk_cols p ON p.conrelid = c.conrelid AND p.attnum = k.attnum
    )
),
ambiguous_join_tables AS (
  SELECT
    'postgrest_ambiguous_join_table'::text AS check_name,
    table_name AS object_name,
    'FKs en PK hacia: ' || string_agg(DISTINCT ref_table, ', ' ORDER BY ref_table) AS detail
  FROM fk_in_pk
  GROUP BY table_name
  HAVING 'stores' = ANY(array_agg(DISTINCT ref_table))
     AND (
       'products' = ANY(array_agg(DISTINCT ref_table))
       OR 'categories' = ANY(array_agg(DISTINCT ref_table))
     )
),

-- 3. Funciones SECURITY DEFINER en `public` sin `SET search_path` fijo
secdef_without_search_path AS (
  SELECT
    'security_definer_no_search_path'::text AS check_name,
    p.oid::regprocedure::text AS object_name,
    'Función SECURITY DEFINER sin search_path configurado (proconfig=' || COALESCE(array_to_string(p.proconfig, ','), 'NULL') || ')' AS detail
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND NOT EXISTS (
      SELECT 1
      FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg
      WHERE cfg LIKE 'search_path=%'
    )
),

-- 4. Tablas ordinarias en `public` sin Row Level Security (RLS) activada
tables_without_rls AS (
  SELECT
    'public_table_without_rls'::text AS check_name,
    c.relname::text AS object_name,
    'Tabla en esquema public con rowsecurity = false' AS detail
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relrowsecurity = false
),

-- 5. Grants de `anon` en tablas nuevas o restringidas de `public`
--    (alerta si una migración nueva olvidó `REVOKE ALL ON <table> FROM PUBLIC, anon`
--    o si se reintroducen grants a anon en `orders`, `store_events`, `store_metrics_daily`,
--    `store_product_metrics_daily`).
--    Las 11 tablas preexistentes listadas abajo nacieron con GRANT ALL por defecto de
--    Supabase/baseline y están protegidas por RLS (verificada en el chequeo #4).
anon_unexpected_grants AS (
  SELECT
    'anon_unexpected_table_grant'::text AS check_name,
    tp.table_name::text AS object_name,
    'anon tiene privilegio ' || tp.privilege_type || ' en public.' || tp.table_name AS detail
  FROM information_schema.table_privileges tp
  WHERE tp.table_schema = 'public'
    AND tp.grantee = 'anon'
    AND tp.table_name NOT IN (
      'stores',
      'categories',
      'products',
      'invites',
      'reclamaciones',
      'v_expiring_subscriptions',
      'app_config',
      'share_events',
      'signup_funnel_events',
      'store_rewards',
      'survey_responses'
    )
)

SELECT check_name, object_name, detail FROM migration_history_issues
UNION ALL
SELECT check_name, object_name, detail FROM ambiguous_join_tables
UNION ALL
SELECT check_name, object_name, detail FROM secdef_without_search_path
UNION ALL
SELECT check_name, object_name, detail FROM tables_without_rls
UNION ALL
SELECT check_name, object_name, detail FROM anon_unexpected_grants
ORDER BY check_name, object_name;
