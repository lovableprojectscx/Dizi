-- F76 · Enlaces anteriores de la tienda. PROPUESTA: no aplicar sin revisión de Claude y OK de Jack.
BEGIN;

CREATE TABLE IF NOT EXISTS public.store_slug_history (
  slug text PRIMARY KEY CHECK (slug = lower(slug) AND length(slug) BETWEEN 1 AND 100),
  store_id text NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_store_slug_history_store ON public.store_slug_history (store_id, created_at);
ALTER TABLE public.store_slug_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_slug_history FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.store_slug_history TO service_role;

-- Dos tiendas no pueden tener el mismo enlace con distinta mayúscula.
CREATE UNIQUE INDEX IF NOT EXISTS stores_slug_lower_key ON public.stores (lower(slug));

-- Una sola puerta: vale para el registro (INSERT) y para Configuración (UPDATE).
CREATE OR REPLACE FUNCTION public.handle_store_slug_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_new text := lower(trim(COALESCE(NEW.slug, '')));
  v_old text;
  v_owner text;
  v_super boolean := COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'super_admin';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old := lower(trim(COALESCE(OLD.slug, '')));
    IF v_new = v_old THEN
      NEW.slug := OLD.slug;
      RETURN NEW;
    END IF;
  END IF;

  IF v_new !~ '^[a-z0-9-]{3,60}$' THEN
    RAISE EXCEPTION 'slug_invalido' USING ERRCODE = '22023';
  END IF;

  -- Evita que dos operaciones simultáneas se cuelen entre las dos tablas.
  PERFORM pg_advisory_xact_lock(hashtextextended(k, 76))
  FROM (SELECT DISTINCT x AS k FROM unnest(ARRAY[v_new, v_old]) x WHERE x IS NOT NULL ORDER BY 1) q;

  SELECT store_id INTO v_owner FROM public.store_slug_history WHERE slug = v_new;
  IF v_owner IS NOT NULL AND v_owner <> NEW.id THEN
    RAISE EXCEPTION 'slug_reservado' USING ERRCODE = '23505', CONSTRAINT = 'stores_slug_key';
  END IF;
  NEW.slug := v_new;

  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;

  IF NOT v_super AND current_setting('request.jwt.claims', true) IS NOT NULL
     AND (SELECT count(*) FROM public.store_slug_history
          WHERE store_id = NEW.id AND created_at > now() - interval '24 hours') >= 3 THEN
    RAISE EXCEPTION 'slug_demasiados_cambios' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.store_slug_history WHERE slug = v_new AND store_id = NEW.id;

  -- "Pausar y liberar URL" del super: el enlace queda libre a propósito.
  IF NOT (v_super AND OLD.active AND NOT NEW.active) THEN
    INSERT INTO public.store_slug_history (slug, store_id) VALUES (v_old, NEW.id)
    ON CONFLICT (slug) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_store_slug_change ON public.stores;
CREATE TRIGGER trg_store_slug_change BEFORE INSERT OR UPDATE OF slug ON public.stores
FOR EACH ROW EXECUTE FUNCTION public.handle_store_slug_change();

-- Los referidos guardan el enlace como texto: si cambia, se perdería el premio de 30 días.
CREATE OR REPLACE FUNCTION public.handle_store_slug_referrals()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE public.stores SET referred_by = NEW.slug WHERE referred_by = OLD.slug;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_store_slug_referrals ON public.stores;
CREATE TRIGGER trg_store_slug_referrals AFTER UPDATE OF slug ON public.stores
FOR EACH ROW WHEN (OLD.slug IS DISTINCT FROM NEW.slug)
EXECUTE FUNCTION public.handle_store_slug_referrals();

-- Un enlace de invitación viejo (/register?ref=viejo) se guarda con el enlace actual.
CREATE OR REPLACE FUNCTION public.normalize_referred_by()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_actual text;
BEGIN
  IF NEW.referred_by IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.stores WHERE slug = NEW.referred_by) THEN
    SELECT s.slug INTO v_actual FROM public.store_slug_history h
    JOIN public.stores s ON s.id = h.store_id WHERE h.slug = lower(trim(NEW.referred_by));
    NEW.referred_by := COALESCE(v_actual, NEW.referred_by);
  END IF;
  RETURN NEW;
END $$;
-- El nombre empieza con "trg_z" para correr después de trg_protect_store_billing_columns.
DROP TRIGGER IF EXISTS trg_z_normalize_referred_by ON public.stores;
CREATE TRIGGER trg_z_normalize_referred_by BEFORE INSERT OR UPDATE OF referred_by ON public.stores
FOR EACH ROW EXECUTE FUNCTION public.normalize_referred_by();

-- MISMA firma de hoy. No agregar un segundo parámetro: crearía otra función y rompería el registro.
CREATE OR REPLACE FUNCTION public.check_slug_available(p_slug text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(length(trim(p_slug)) >= 3, false)
     AND NOT EXISTS (SELECT 1 FROM public.stores WHERE lower(slug) = lower(trim(p_slug)))
     AND NOT EXISTS (SELECT 1 FROM public.store_slug_history WHERE slug = lower(trim(p_slug)));
$$;

-- Para Configuración: la dueña puede volver a un enlace que fue suyo.
CREATE OR REPLACE FUNCTION public.check_store_slug_available(p_store_id text, p_slug text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.check_slug_available(p_slug) OR EXISTS (
    SELECT 1 FROM public.store_slug_history h JOIN public.stores s ON s.id = h.store_id
    WHERE h.slug = lower(trim(p_slug)) AND h.store_id = p_store_id
      AND (s.owner_id = auth.uid()
           OR COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'super_admin'));
$$;
REVOKE ALL ON FUNCTION public.check_store_slug_available(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_store_slug_available(text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.resolve_store_slug(p_slug text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s.slug FROM public.store_slug_history h JOIN public.stores s ON s.id = h.store_id
  WHERE h.slug = lower(trim(p_slug)) AND s.active AND s.is_published;
$$;
REVOKE ALL ON FUNCTION public.resolve_store_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_store_slug(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.handle_store_slug_change(), public.handle_store_slug_referrals(), public.normalize_referred_by() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
