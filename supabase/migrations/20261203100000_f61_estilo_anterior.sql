-- ============================================================================
-- F61 (RF-61.5): Columna `stores.estilo_anterior`
-- Reemplaza la lista hardcodeada TIENDAS_CON_ESTILO_ANTERIOR en frontend.
--
-- ORDEN DE DESPLIEGUE OBLIGATORIO:
--   1. Aplicar ESTA migración en producción ANTES del merge de `f61-diseno`.
--   2. Luego hacer merge de `f61-diseno` a `master`.
--   (Si el código sale antes que la migración, las 4 tiendas con estilo
--    anterior perderían su estilo hasta que se aplique el SQL.)
--
-- Definiciones base obtenidas con `pg_get_functiondef` desde producción
-- (proyecto zkqzdwxjthjdjchimmds) el 2026-12-03.
-- ============================================================================

-- 1. Agregar columna con default false (tiendas nuevas nacen con estilo_anterior = false)
ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS estilo_anterior boolean NOT NULL DEFAULT false;

-- 2. Backfill exacto para las 4 tiendas existentes antes de N3a (22 oct 2026)
UPDATE public.stores
SET estilo_anterior = true
WHERE slug IN ('jhoselynperu', 'onfeet', 'aura-botanicals', 'emessentials');

-- 3. Proteger `estilo_anterior` en `protect_store_billing_columns()`
--    El dueño no puede modificarla; solo super_admin o roles del sistema pueden cambiarla.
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

-- 4. Exponer `estilo_anterior` en `get_public_store` (resto 100% idéntico a producción)
CREATE OR REPLACE FUNCTION public.get_public_store(store_slug text, page_limit integer DEFAULT 36, page_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  store_row record;
  store_plan text;
  effective_limit int;
  effective_model text;
  effective_banner text;
  total_prod_count int;
  actual_limit int;
  effective_main_active boolean;
  max_extra_sellers int;
  result jsonb;
  v_access_state text;
BEGIN
  SELECT * INTO store_row FROM stores WHERE slug = store_slug AND active = true LIMIT 1;
  IF store_row IS NULL THEN
    RETURN NULL;
  END IF;

  -- F57: Evaluar estado de acceso comercial
  v_access_state := public.store_access_state(store_row.id);
  IF v_access_state = 'pausa' THEN
    RETURN jsonb_build_object(
      'id', store_row.id,
      'name', store_row.name,
      'slug', store_row.slug,
      'phone', store_row.phone,
      'country_code', store_row.country_code,
      'country_iso', COALESCE(store_row.country_iso, 'PE'),
      'logo', store_row.logo,
      'brand_color', store_row.brand_color,
      'bg_color', store_row.bg_color,
      'text_color', store_row.text_color,
      'active', store_row.active,
      'is_published', store_row.is_published,
      'plan', store_row.plan,
      'paused', true,
      'products', '[]'::jsonb,
      'categories', '[]'::jsonb,
      'total_products_count', 0
    );
  END IF;

  -- Calcular plan efectivo (criterio unificado con protect_store_billing_columns / effective_product_limit:
  -- supabase/migrations/20260929160000_fase1c_blindaje.sql L44, L144)
  IF store_row.plan = 'semilla' THEN
    store_plan := 'semilla';
  ELSIF store_row.plan_expires_at IS NOT NULL AND now() > store_row.plan_expires_at + interval '3 days' THEN
    store_plan := 'semilla';
  ELSE
    store_plan := store_row.plan;
  END IF;

  IF store_plan = 'semilla' THEN
    effective_limit := 20;
  ELSIF store_plan = 'emprendedor' THEN
    effective_limit := 100;
  ELSIF store_plan = 'pro' THEN
    effective_limit := 300;
  ELSIF store_plan = 'ilimitado' THEN
    effective_limit := 1000;
  ELSE
    effective_limit := 1000;
  END IF;

  -- Regla F39b: Plan bajado o vencido: si el plan solo permite 1, el catálogo usa el principal
  -- aunque esté apagado. La tienda nunca se queda sin WhatsApp y no se borra nada guardado.
  IF store_plan IN ('semilla', 'emprendedor') THEN
    effective_main_active := true;
    max_extra_sellers := 0;
  ELSIF store_plan = 'ilimitado' THEN
    effective_main_active := COALESCE(store_row.main_seller_active, true);
    IF effective_main_active THEN
      max_extra_sellers := 4;
    ELSE
      max_extra_sellers := 5;
    END IF;
  ELSIF store_plan = 'pro' THEN
    effective_main_active := COALESCE(store_row.main_seller_active, true);
    IF effective_main_active THEN
      max_extra_sellers := 2;
    ELSE
      max_extra_sellers := 3;
    END IF;
  ELSE
    effective_main_active := true;
    max_extra_sellers := 0;
  END IF;

  effective_model := COALESCE(store_row.model, 'minimalista');

  IF store_row.banners IS NOT NULL AND array_length(store_row.banners, 1) > 0 THEN
    effective_banner := array_to_string(store_row.banners, '|||');
  ELSE
    effective_banner := store_row.banner_image;
  END IF;

  SELECT LEAST(count(*), effective_limit) INTO total_prod_count
  FROM products
  WHERE store_id = store_row.id AND visible = true AND COALESCE(is_sample, false) = false;

  actual_limit := LEAST(COALESCE(page_limit, 36), effective_limit);

  SELECT jsonb_build_object(
    'id', store_row.id,
    'slug', store_row.slug,
    'name', store_row.name,
    'main_seller_name', store_row.main_seller_name,
    'main_seller_active', effective_main_active,
    'phone', store_row.phone,
    'country_code', store_row.country_code,
    'country_iso', COALESCE(store_row.country_iso, 'PE'),
    'logo', store_row.logo,
    'brand_color', store_row.brand_color,
    'bg_color', store_row.bg_color,
    'text_color', store_row.text_color,
    'card_bg', store_row.card_bg,
    'accent_color', store_row.accent_color,
    'border_radius', store_row.border_radius,
    'img_shape', store_row.img_shape,
    'photo_format', store_row.photo_format,
    'header_style', COALESCE(store_row.header_style, 'standard'),
    'is_dark', store_row.is_dark,
    'banner_image', effective_banner,
    'banner_title', store_row.banner_title,
    'banner_style', COALESCE(store_row.banner_style, 'direct'),
    'niche', COALESCE(store_row.niche, 'general'),
    'catalog_typography', COALESCE(store_row.catalog_typography, 'sans'),
    'card_style', COALESCE(store_row.card_style, 'standard'),
    'plan', store_plan,
    'model', effective_model,
    'active', store_row.active,
    'is_published', store_row.is_published,
    'created_at', store_row.created_at,
    'whatsapp_clicks', COALESCE(store_row.whatsapp_clicks, 0),
    'views', COALESCE(store_row.views, 0),
    'price_filter_enabled', store_row.price_filter_enabled,
    'libro_reclamaciones_activo', store_row.libro_reclamaciones_activo,
    'empresa_ruc', store_row.empresa_ruc,
    'empresa_razon_social', store_row.empresa_razon_social,
    'empresa_direccion', store_row.empresa_direccion,
    'total_products_count', COALESCE(total_prod_count, 0)
  ) || jsonb_build_object(
    'plan_expires_at', store_row.plan_expires_at,
    'subscription_status', store_row.subscription_status,
    'cancelled_at', store_row.cancelled_at,
    'cancel_reason', store_row.cancel_reason,
    'plan_duration_months', store_row.plan_duration_months,
    'bio_description', store_row.bio_description,
    'bio_links_enabled', COALESCE(store_row.bio_links_enabled, false),
    'bio_banner', store_row.bio_banner,
    'bio_logo', store_row.bio_logo,
    'bio_theme', store_row.bio_theme,
    'bio_typography', store_row.bio_typography,
    'bio_show_catalog_button', store_row.bio_show_catalog_button,
    'bio_button_style', store_row.bio_button_style,
    'bio_button_color', store_row.bio_button_color,
    'bio_button_text_color', store_row.bio_button_text_color,
    'bio_bg_image', store_row.bio_bg_image,
    'bio_bg_color', store_row.bio_bg_color,
    'quick_links', (
      CASE WHEN store_plan = 'semilla' THEN
          COALESCE((SELECT jsonb_agg(value) FROM (SELECT value FROM jsonb_array_elements(COALESCE(store_row.quick_links, '[]'::jsonb)) LIMIT 3) t), '[]'::jsonb)
      ELSE
          COALESCE(store_row.quick_links, '[]'::jsonb)
      END
    ),
    'sellers', (
      CASE
        WHEN max_extra_sellers <= 0 THEN '[]'::jsonb
        ELSE COALESCE((
          SELECT jsonb_agg(elem.val)
          FROM (
            SELECT val
            FROM jsonb_array_elements(COALESCE(store_row.sellers, '[]'::jsonb)) WITH ORDINALITY AS t(val, ord)
            WHERE (val->>'active')::boolean IS TRUE
            ORDER BY ord ASC
            LIMIT max_extra_sellers
          ) elem
        ), '[]'::jsonb)
      END
    ),
    'location_lat', store_row.location_lat,
    'location_lng', store_row.location_lng,
    'location_address', store_row.location_address,
    'profile_tags', COALESCE(store_row.profile_tags, '[]'::jsonb),
    'banner_tagline', store_row.banner_tagline,
    'banner_bottom_tag', store_row.banner_bottom_tag,
    'show_dizi_branding', store_row.show_dizi_branding,
    'estilo_anterior', COALESCE(store_row.estilo_anterior, false),
    'show_featured', COALESCE(store_row.show_featured, true),
    'show_discount_pct', COALESCE(store_row.show_discount_pct, false),
    'wholesale_enabled', CASE WHEN store_plan = 'semilla' THEN false ELSE COALESCE(store_row.wholesale_enabled, false) END,
    'order_link_enabled', CASE WHEN store_plan IN ('pro', 'ilimitado') THEN COALESCE(store_row.order_link_enabled, false) ELSE false END,
    'promo_bar_enabled', store_row.promo_bar_enabled,
    'promo_bar_text', store_row.promo_bar_text,
    'promo_bar_action_type', store_row.promo_bar_action_type,
    'promo_bar_action_value', store_row.promo_bar_action_value,
    'promo_bar_bg_color', store_row.promo_bar_bg_color,
    'promo_bar_text_color', store_row.promo_bar_text_color,
    'promo_bar_is_marquee', store_row.promo_bar_is_marquee,
    'price_bounds', (
      WITH bounded_prods AS (
        SELECT price, variations
        FROM products
        WHERE store_id = store_row.id AND visible = true AND COALESCE(is_sample, false) = false
        ORDER BY sort_order ASC NULLS LAST, created_at DESC
        LIMIT effective_limit
      ),
      price_vals AS (
        SELECT price::numeric AS val
        FROM bounded_prods
        WHERE price IS NOT NULL AND price > 0
        UNION ALL
        SELECT TRIM(v->>'price')::numeric AS val
        FROM bounded_prods
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(variations) = 'array' THEN variations ELSE '[]'::jsonb END
        ) v
        WHERE (v->>'price') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$'
          AND TRIM(v->>'price')::numeric > 0
      )
      SELECT CASE
        WHEN MIN(val) IS NOT NULL AND MAX(val) IS NOT NULL
          THEN jsonb_build_object('min', FLOOR(MIN(val)), 'max', CEIL(MAX(val)))
        ELSE NULL
      END
      FROM price_vals
    ),
    'categories', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'product_count', (
          SELECT count(*)::int FROM products p
          WHERE p.store_id = store_row.id AND p.category_id = c.id AND p.visible = true AND COALESCE(p.is_sample, false) = false
        )
      )), '[]'::jsonb)
      FROM categories c
      WHERE c.store_id = store_row.id
    ),
    'products', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id,
        'name', name,
        'price', price,
        'category_id', category_id,
        'image', image,
        'description', description,
        'is_on_sale', is_on_sale,
        'original_price', original_price,
        'visible', visible,
        'is_sample', is_sample,
        'sort_order', sort_order,
        'variations', COALESCE(variations, '[]'::jsonb),
        'wholesale_tiers', COALESCE(wholesale_tiers, '[]'::jsonb),
        'created_at', created_at
      ) || CASE
        WHEN card_image_ext IS NOT NULL THEN jsonb_build_object('card_image_ext', card_image_ext)
        ELSE '{}'::jsonb
      END), '[]'::jsonb)
      FROM (
        SELECT * FROM products
        WHERE store_id = store_row.id AND visible = true AND COALESCE(is_sample, false) = false
        ORDER BY sort_order ASC NULLS LAST, created_at DESC
        LIMIT actual_limit
        OFFSET COALESCE(page_offset, 0)
      ) p
    )
  ) INTO result;

  RETURN result;
END;
$function$;

-- ============================================================================
-- ROLLBACK (ejecutar EN ESTE ORDEN si se requiere revertir):
--   1. Restaurar `public.get_public_store` sin la clave `'estilo_anterior'`
--      (copia exacta previa de 20261130153000_f59c_card_image_ext.sql / respaldo).
--   2. Restaurar `public.protect_store_billing_columns` sin las líneas de
--      `NEW.estilo_anterior`.
--   3. Eliminar la columna:
--      ALTER TABLE public.stores DROP COLUMN IF EXISTS estilo_anterior;
-- ============================================================================
