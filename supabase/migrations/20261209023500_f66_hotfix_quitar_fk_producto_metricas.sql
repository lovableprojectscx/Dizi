-- ==============================================================================
-- F66 Hotfix: quitar FK de store_product_metrics_daily.product_id -> products(id)
-- Motivo: PostgREST detectaba store_product_metrics_daily como tabla puente
--   stores <-> products (tenía FK a stores y a products dentro de su PK) y
--   respondía HTTP 300 (PGRST201, relación ambigua) al embed
--   stores?select=*,categories(*),products(*) del panel admin.
-- Hotfix ya aplicado en producción por Claude (2026-12-08) y registrado como
-- versión 20261209023500 (f66_hotfix_quitar_fk_producto_metricas).
-- ==============================================================================

ALTER TABLE public.store_product_metrics_daily
  DROP CONSTRAINT IF EXISTS store_product_metrics_daily_product_id_fkey;

NOTIFY pgrst, 'reload schema';

-- ==============================================================================
-- REVERSIÓN (solo si se necesita restaurar la FK; requiere sin filas huérfanas
-- y que el cliente use hints explícitos de FK en PostgREST):
--
-- ALTER TABLE public.store_product_metrics_daily
--   ADD CONSTRAINT store_product_metrics_daily_product_id_fkey
--   FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
-- NOTIFY pgrst, 'reload schema';
-- ==============================================================================
