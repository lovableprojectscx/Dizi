import { test, expect, type Page } from "@playwright/test";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";

function makeMockStore(slug: string, overrides: Record<string, any> = {}) {
  const id = `00000000-0000-4000-8000-${slug.padEnd(12, "0").replace(/[^a-f0-9]/g, "c").slice(0, 12)}`;
  const bannerSvg =
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="333"><rect width="100%" height="100%" fill="${overrides.brand_color || "#4f46e5"}"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-size="38" font-family="sans-serif">${overrides.name || slug}</text></svg>`,
    );
  const prodSvg =
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="100%" height="100%" fill="#f1f5f9"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#334155" font-size="24" font-family="sans-serif">Foto</text></svg>`,
    );
  const categories = overrides.categories || [
    { id: "cat-1", name: "Flores", sort_order: 0 },
    { id: "cat-2", name: "Hogar", sort_order: 1 },
    { id: "cat-3", name: "Regalos", sort_order: 2 },
  ];
  const products =
    overrides.products ||
    [
      {
        id: "p-simple",
        store_id: id,
        name: "Follaje tipo trigo amarillo",
        price: 12,
        original_price: 18,
        is_on_sale: true,
        category_id: categories[0].id,
        image: prodSvg,
        visible: true,
        is_sample: false,
        sort_order: 0,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "p-variant",
        store_id: id,
        name: "Zapatillas urbanas modelo clásico",
        price: 149,
        original_price: null,
        is_on_sale: false,
        category_id: categories[0].id,
        image: prodSvg,
        visible: true,
        is_sample: false,
        sort_order: 1,
        variations: [
          { id: "v1", name: "Talla 40", price: 149 },
          { id: "v2", name: "Talla 41", price: 149 },
        ],
        wholesale_tiers: [],
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "p-consult",
        store_id: id,
        name: "Set decorativo a medida",
        price: 0,
        original_price: null,
        is_on_sale: false,
        category_id: categories[1]?.id || categories[0].id,
        image: prodSvg,
        visible: true,
        is_sample: false,
        sort_order: 2,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "p-4",
        store_id: id,
        name: "Florero minimalista blanco",
        price: 45,
        original_price: null,
        is_on_sale: false,
        category_id: categories[1]?.id || categories[0].id,
        image: prodSvg,
        visible: true,
        is_sample: false,
        sort_order: 3,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "p-5",
        store_id: id,
        name: "Ramo seco natural",
        price: 35,
        original_price: null,
        is_on_sale: false,
        category_id: categories[2]?.id || categories[0].id,
        image: prodSvg,
        visible: true,
        is_sample: false,
        sort_order: 4,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "p-6",
        store_id: id,
        name: "Centro de mesa",
        price: 60,
        original_price: null,
        is_on_sale: false,
        category_id: categories[2]?.id || categories[0].id,
        image: prodSvg,
        visible: true,
        is_sample: false,
        sort_order: 5,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ];

  return {
    id,
    slug,
    name: overrides.name || slug,
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: prodSvg,
    plan: "pro",
    plan_expires_at: "2027-06-01T00:00:00.000Z",
    subscription_status: "active",
    model: overrides.model || "grid_v2",
    niche: "general",
    brand_color: overrides.brand_color || "#4f46e5",
    bg_color: overrides.bg_color || "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#e0e7ff",
    is_dark: Boolean(overrides.is_dark),
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: overrides.noBanner ? null : bannerSvg,
    banners: overrides.noBanner ? [] : [bannerSvg],
    banner_title: "",
    banner_tagline: "",
    banner_bottom_tag: "",
    banner_style: "direct",
    active: true,
    is_published: true,
    show_featured: false,
    show_discount_pct: false,
    wholesale_enabled: false,
    price_filter_enabled: false,
    bio_links_enabled: false,
    promo_bar_enabled: false,
    promo_bar_text: "",
    show_dizi_branding: false,
    profile_tags: overrides.profile_tags || [],
    location_address: overrides.location_address || "",
    header_style: "standard",
    order_link_enabled: true,
    estilo_anterior: false,
    paused: false,
    categories,
    total_products: products.length,
    products,
    price_bounds: { min: 12, max: 149 },
  };
}

async function mockPublicStore(page: Page, store: Record<string, any>) {
  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();
    if (url.includes("/rpc/get_public_store_products")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(store.products),
      });
    }
    if (url.includes("/rpc/get_public_store")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(store),
      });
    }
    if (url.includes("/rpc/record_store_event")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    }
    if (url.includes("/rest/v1/products")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(store.products),
      });
    }
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: "false" },
          { key: "semilla_fin", value: "2026-12-25" },
        ]),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
}

test.describe("F72-C — Grilla v2", () => {
  test("E1: tarjeta con un solo botón según tipo (+ Agregar, Elegir opción, Consultar)", async ({ page }) => {
    const store = makeMockStore("zz-audit-f72c-e1", { name: "Tienda V2" });
    await mockPublicStore(page, store);
    await page.goto("/t/zz-audit-f72c-e1", { waitUntil: "domcontentloaded" });

    const cards = page.locator('[data-testid="grid-v2-card"]');
    await expect(cards).toHaveCount(4);

    // Cada tarjeta tiene exactamente 1 botón de acción
    await expect(cards.nth(0).locator('[data-testid="grid-v2-action"]')).toHaveText(/Agregar/i);
    await expect(cards.nth(1).locator('[data-testid="grid-v2-action"]')).toHaveText(/Elegir opción/i);
    await expect(cards.nth(2).locator('[data-testid="grid-v2-action"]')).toHaveText(/Consultar/i);

    // "A consultar" discreto
    await expect(cards.nth(2).locator('[data-testid="grid-v2-consult-price"]')).toHaveText("A consultar");

    // + Agregar en producto sin variantes muestra toast Agregado al carrito
    await cards.nth(0).locator('[data-testid="grid-v2-action"]').click();
    await expect(page.locator("[data-sonner-toast]").first()).toContainText("Agregado al carrito");

    // Elegir opción abre modal de detalle
    await cards.nth(1).locator('[data-testid="grid-v2-action"]').click();
    await expect(page.getByText("Opciones Disponibles", { exact: true })).toBeVisible();
  });

  test("E2 y E3: header siempre muestra nombre y portada compacta se colapsa sin tags ni dirección", async ({ page }) => {
    const storeEmpty = makeMockStore("zz-audit-f72c-e2", {
      name: "Originales EDKC",
      noBanner: true,
      profile_tags: [],
      location_address: "",
    });
    await mockPublicStore(page, storeEmpty);
    await page.goto("/t/zz-audit-f72c-e2", { waitUntil: "domcontentloaded" });

    await expect(page.locator('[data-testid="catalog-header-store-name"]')).toHaveText("Originales EDKC");
    await expect(page.locator('[data-testid="brand-cover"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="grid-v2-compact-cover"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="grid-v2-categories"]')).toBeVisible();
  });

  test("E4: muestra al menos 2 filas completas en primera pantalla (360px y Pixel 7)", async ({ page }) => {
    const store = makeMockStore("zz-audit-f72c-e4", {
      name: "Catalogo V2",
      noBanner: false,
    });
    await mockPublicStore(page, store);

    for (const vp of [
      { width: 412, height: 915 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto("/t/zz-audit-f72c-e4", { waitUntil: "domcontentloaded" });
      await expect(page.locator('[data-testid="grid-v2-card"]').first()).toBeVisible();
      await page.waitForTimeout(250);

      const fullRows = await page.evaluate(() => {
        const winH = window.innerHeight;
        const cards = Array.from(document.querySelectorAll('[data-testid="grid-v2-card"]'));
        const rows: Array<{ top: number; bottom: number }> = [];
        for (const c of cards) {
          const r = c.getBoundingClientRect();
          if (!rows.find((x) => Math.abs(x.top - r.top) < 12)) {
            rows.push({ top: r.top, bottom: r.bottom });
          }
        }
        return rows.filter((x) => x.bottom <= winH).length;
      });
      expect(fullRows).toBeGreaterThanOrEqual(2);
    }
  });

  test("E5 y E6: ?design=grid_v2 funciona en localhost y grid actual sigue intacta", async ({ page }) => {
    const store = makeMockStore("zz-audit-f72c-e6", {
      name: "Tienda Grid Actual",
      model: "grid",
      noBanner: true,
    });
    await mockPublicStore(page, store);

    // Sin ?design: renderiza Grilla actual intacta (BrandCover + 2 botones)
    await page.goto("/t/zz-audit-f72c-e6", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="grid-v2-grid"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="brand-cover"]')).toBeVisible();

    // Con ?design=grid_v2 en localhost: renderiza Grilla v2
    await page.goto("/t/zz-audit-f72c-e6?design=grid_v2", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="grid-v2-grid"]')).toBeVisible();
    await expect(page.locator('[data-testid="brand-cover"]')).toHaveCount(0);
  });
});
