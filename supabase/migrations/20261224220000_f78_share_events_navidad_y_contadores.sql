-- F78 · PROPUESTA de Claude (24 dic 2026). No aplicar sin OK de Jack, y solo después del merge.
BEGIN;
-- RF-78.6: contar las imágenes de Navidad de Promociona.
ALTER TABLE public.share_events DROP CONSTRAINT IF EXISTS share_events_style_check;
ALTER TABLE public.share_events ADD CONSTRAINT share_events_style_check
  CHECK (style = ANY (ARRAY['etiqueta','editorial','marco-color','oferta','catalogo','navidad']::text[]));

-- RF-78.7: contadores viejos sin uso en la aplicación; las métricas usan record_store_event.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname IN ('increment_views','increment_whatsapp_clicks') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
COMMIT;

-- MARCHA ATRÁS (comentada):
-- BEGIN;
-- ALTER TABLE public.share_events DROP CONSTRAINT IF EXISTS share_events_style_check;
-- ALTER TABLE public.share_events ADD CONSTRAINT share_events_style_check
--   CHECK (style = ANY (ARRAY['etiqueta','editorial','marco-color','oferta','catalogo','navidad']::text[])) NOT VALID;
--   (se deja 'navidad': quitarla fallaría si ya hay filas con ese valor)
-- GRANT EXECUTE ON FUNCTION public.increment_views(text), public.increment_whatsapp_clicks(text) TO anon, authenticated;
-- COMMIT;
