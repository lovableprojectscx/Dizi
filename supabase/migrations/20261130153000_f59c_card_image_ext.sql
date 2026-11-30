-- Migración: 20261130153000_f59c_card_image_ext.sql
-- F59c · Miniaturas de tarjeta de 900 px (products.card_image_ext)
--
-- Cambios:
-- 1. Agrega products.card_image_ext text NULL CHECK (card_image_ext IN ('webp', 'jpg')).
-- 2. Expone card_image_ext en public.get_public_store_products y public.get_public_store
--    solo cuando no es NULL (jsonb || '{}'::jsonb cuando es NULL), manteniendo el md5
--    del catálogo 100% idéntico mientras la columna esté en NULL.
--
-- NOTA DE PASO 1: Este archivo NO se aplica en producción en el Paso 1.
-- Se aplicará recién en el Paso 2 con OK explícito de Jack.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Columna products.card_image_ext
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS card_image_ext text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'products_card_image_ext_check'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_card_image_ext_check
      CHECK (card_image_ext IN ('webp', 'jpg'));
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. public.get_public_store_products (desde pg_get_functiondef de producción)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_public_store_products(
  p_store_slug text,
  p_page_offset integer DEFAULT 0,
  p_page_limit integer DEFAULT 24,
  p_category_id text DEFAULT NULL::text,
  p_search_query text DEFAULT NULL::text,
  p_min_price numeric DEFAULT NULL::numeric,
  p_max_price numeric DEFAULT NULL::numeric
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_store_row record;
  v_effective_limit int;
  v_page_offset int;
  v_page_limit int;
  v_fetch_limit int;
  result jsonb;
BEGIN
  SELECT id INTO v_store_row FROM stores WHERE slug = p_store_slug AND active = true LIMIT 1;
  IF v_store_row IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  -- Calcular límite efectivo considerando días de gracia
  v_effective_limit := public.effective_product_limit(v_store_row.id);

  v_page_offset := GREATEST(COALESCE(p_page_offset, 0), 0);
  v_page_limit := GREATEST(COALESCE(p_page_limit, 24), 0);

  -- Si el offset ya superó el total permitido, retornar array vacío
  IF v_page_offset >= v_effective_limit THEN
    RETURN '[]'::jsonb;
  END IF;

  -- El límite de la página no puede superar los productos restantes hasta el tope del plan
  v_fetch_limit := LEAST(v_page_limit, v_effective_limit - v_page_offset);

  WITH bounded_catalog AS (
    SELECT *
    FROM products
    WHERE store_id = v_store_row.id
      AND visible = true
      AND COALESCE(is_sample, false) = false
    ORDER BY sort_order ASC NULLS LAST, created_at DESC
    LIMIT v_effective_limit
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'price', p.price,
    'category_id', p.category_id,
    'image', p.image,
    'description', p.description,
    'is_on_sale', p.is_on_sale,
    'original_price', p.original_price,
    'visible', p.visible,
    'is_sample', p.is_sample,
    'sort_order', p.sort_order,
    'variations', COALESCE(p.variations, '[]'::jsonb),
    'wholesale_tiers', COALESCE(p.wholesale_tiers, '[]'::jsonb),
    'created_at', p.created_at
  ) || CASE
    WHEN p.card_image_ext IS NOT NULL THEN jsonb_build_object('card_image_ext', p.card_image_ext)
    ELSE '{}'::jsonb
  END), '[]'::jsonb) INTO result
  FROM (
    SELECT * FROM bounded_catalog
    WHERE (p_category_id IS NULL OR p_category_id = '' OR p_category_id = 'all' OR bounded_catalog.category_id = p_category_id)
      AND (
        p_search_query IS NULL
        OR p_search_query = ''
        OR bounded_catalog.name ILIKE '%' || p_search_query || '%'
        OR COALESCE(bounded_catalog.description, '') ILIKE '%' || p_search_query || '%'
      )
      AND (
        (p_min_price IS NULL AND p_max_price IS NULL)
        OR (
          (
            bounded_catalog.price IS NOT NULL
            AND bounded_catalog.price > 0
            AND (p_min_price IS NULL OR bounded_catalog.price >= p_min_price)
            AND (p_max_price IS NULL OR bounded_catalog.price <= p_max_price)
          )
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(bounded_catalog.variations) = 'array' THEN bounded_catalog.variations ELSE '[]'::jsonb END
            ) v
            WHERE (v->>'price') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$'
              AND TRIM(v->>'price')::numeric > 0
              AND (p_min_price IS NULL OR TRIM(v->>'price')::numeric >= p_min_price)
              AND (p_max_price IS NULL OR TRIM(v->>'price')::numeric <= p_max_price)
          )
        )
      )
    ORDER BY sort_order ASC NULLS LAST, created_at DESC
    LIMIT v_fetch_limit
    OFFSET v_page_offset
  ) p;

  RETURN result;
END;
$function$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. public.get_public_store (desde pg_get_functiondef de producción)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_public_store(
  store_slug text,
  page_limit integer DEFAULT 36,
  page_offset integer DEFAULT 0
)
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

-- ─────────────────────────────────────────────────────────────────────────────
-- REVERSIÓN EXACTA (copiar y ejecutar si se necesita revertir F59c)
-- ─────────────────────────────────────────────────────────────────────────────
/*
-- 1. Restaurar public.get_public_store_products (definición exacta pre-F59c):
CREATE OR REPLACE FUNCTION public.get_public_store_products(
  p_store_slug text,
  p_page_offset integer DEFAULT 0,
  p_page_limit integer DEFAULT 24,
  p_category_id text DEFAULT NULL::text,
  p_search_query text DEFAULT NULL::text,
  p_min_price numeric DEFAULT NULL::numeric,
  p_max_price numeric DEFAULT NULL::numeric
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_store_row record;
  v_effective_limit int;
  v_page_offset int;
  v_page_limit int;
  v_fetch_limit int;
  result jsonb;
BEGIN
  SELECT id INTO v_store_row FROM stores WHERE slug = p_store_slug AND active = true LIMIT 1;
  IF v_store_row IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  v_effective_limit := public.effective_product_limit(v_store_row.id);
  v_page_offset := GREATEST(COALESCE(p_page_offset, 0), 0);
  v_page_limit := GREATEST(COALESCE(p_page_limit, 24), 0);
  IF v_page_offset >= v_effective_limit THEN
    RETURN '[]'::jsonb;
  END IF;
  v_fetch_limit := LEAST(v_page_limit, v_effective_limit - v_page_offset);
  WITH bounded_catalog AS (
    SELECT * FROM products
    WHERE store_id = v_store_row.id AND visible = true AND COALESCE(is_sample, false) = false
    ORDER BY sort_order ASC NULLS LAST, created_at DESC
    LIMIT v_effective_limit
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'price', p.price, 'category_id', p.category_id,
    'image', p.image, 'description', p.description, 'is_on_sale', p.is_on_sale,
    'original_price', p.original_price, 'visible', p.visible, 'is_sample', p.is_sample,
    'sort_order', p.sort_order, 'variations', COALESCE(p.variations, '[]'::jsonb),
    'wholesale_tiers', COALESCE(p.wholesale_tiers, '[]'::jsonb), 'created_at', p.created_at
  )), '[]'::jsonb) INTO result
  FROM (
    SELECT * FROM bounded_catalog
    WHERE (p_category_id IS NULL OR p_category_id = '' OR p_category_id = 'all' OR bounded_catalog.category_id = p_category_id)
      AND (p_search_query IS NULL OR p_search_query = '' OR bounded_catalog.name ILIKE '%' || p_search_query || '%' OR COALESCE(bounded_catalog.description, '') ILIKE '%' || p_search_query || '%')
      AND (
        (p_min_price IS NULL AND p_max_price IS NULL)
        OR (
          (bounded_catalog.price IS NOT NULL AND bounded_catalog.price > 0 AND (p_min_price IS NULL OR bounded_catalog.price >= p_min_price) AND (p_max_price IS NULL OR bounded_catalog.price <= p_max_price))
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(bounded_catalog.variations) = 'array' THEN bounded_catalog.variations ELSE '[]'::jsonb END) v
            WHERE (v->>'price') ~ '^\s*[0-9]+(\.[0-9]+)?\s*$' AND TRIM(v->>'price')::numeric > 0
              AND (p_min_price IS NULL OR TRIM(v->>'price')::numeric >= p_min_price)
              AND (p_max_price IS NULL OR TRIM(v->>'price')::numeric <= p_max_price)
          )
        )
      )
    ORDER BY sort_order ASC NULLS LAST, created_at DESC
    LIMIT v_fetch_limit OFFSET v_page_offset
  ) p;
  RETURN result;
END;
$function$;

-- 2. Restaurar public.get_public_store sin el bloque `|| CASE WHEN card_image_ext ...`
--    (quitando únicamente las 4 líneas del `|| CASE WHEN card_image_ext IS NOT NULL ... END` dentro de 'products').

-- 3. Eliminar constraint y columna:
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_card_image_ext_check;
ALTER TABLE public.products DROP COLUMN IF EXISTS card_image_ext;
*/
