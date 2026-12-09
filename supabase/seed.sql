-- ==============================================================================
-- Semilla de pruebas CI (Nivel 1 — Supabase local real)
-- Solo tiendas ficticias zz-ci-* para validación de PostgREST, RPCs y RLS.
-- Idempotente: se ejecuta automáticamente en `supabase start` / `supabase db reset`.
-- ==============================================================================

INSERT INTO public.stores (
  id,
  slug,
  name,
  phone,
  country_code,
  country_iso,
  plan,
  subscription_status,
  plan_expires_at,
  model,
  active,
  is_published,
  order_link_enabled
)
VALUES
  (
    's_zz_ci_a',
    'zz-ci-tienda-a',
    'ZZ CI Tienda A',
    '51987654321',
    '51',
    'PE',
    'pro',
    'active',
    now() + interval '30 days',
    'minimalista',
    true,
    true,
    true
  ),
  (
    's_zz_ci_b',
    'zz-ci-tienda-b',
    'ZZ CI Tienda B Privada',
    '51987654322',
    '51',
    'PE',
    'pro',
    'active',
    now() + interval '30 days',
    'minimalista',
    true,
    false,
    true
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, store_id, name)
VALUES
  ('cat_zz_ci_a1', 's_zz_ci_a', 'Novedades CI'),
  ('cat_zz_ci_b1', 's_zz_ci_b', 'Privada CI')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (
  id,
  store_id,
  category_id,
  name,
  price,
  image,
  description,
  visible,
  is_sample,
  sort_order,
  variations
)
VALUES
  (
    'prod_zz_ci_a1',
    's_zz_ci_a',
    'cat_zz_ci_a1',
    'Polo CI Prueba',
    49.90,
    '/images/sin-foto.svg',
    'Producto sembrado para pruebas de contrato PostgREST y RPCs.',
    true,
    false,
    0,
    '[{"id":"var_zz_ci_m","name":"Talla M","price":49.90}]'::jsonb
  ),
  (
    'prod_zz_ci_b1',
    's_zz_ci_b',
    'cat_zz_ci_b1',
    'Producto Privado B',
    29.90,
    '/images/sin-foto.svg',
    'Producto de tienda B para verificar aislamiento RLS.',
    true,
    false,
    0,
    '[]'::jsonb
  )
ON CONFLICT (id) DO NOTHING;
