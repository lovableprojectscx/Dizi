import { test, expect, type Page } from "@playwright/test";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";

function makeMockStore(slug: string, overrides: Record<string, any> = {}) {
  const id = `00000000-0000-4000-8000-${slug.padEnd(12, "0").replace(/[^a-f0-9]/g, "a").slice(0, 12)}`;
  const bannerSvg =
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420"><rect width="100%" height="100%" fill="${overrides.brand_color || "#2563eb"}"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-size="40" font-family="sans-serif">${overrides.name || slug}</text></svg>`,
    );
  const prodSvg =
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="100%" height="100%" fill="#f1f5f9"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#334155" font-size="28" font-family="sans-serif">Producto</text></svg>`,
    );
  const categories = overrides.categories || [
    { id: "cat-carteras", name: "Carteras", sort_order: 0 },
    { id: "cat-mochilas", name: "Mochilas", sort_order: 1 },
  ];
  const products =
    overrides.products ||
    Array.from({ length: 8 }, (_, i) => ({
      id: `prod-${slug}-${i + 1}`,
      store_id: id,
      name: i === 0 ? "iPhone 17 Pro Max" : i === 3 ? "Mochila Urbana Negra" : `Producto ${i + 1}`,
      price: i === 0 ? 3800 : 120 + i * 25,
      original_price: i === 0 ? 4200 : null,
      is_on_sale: i === 0,
      category_id: i === 3 ? categories[1]?.id || categories[0].id : categories[0].id,
      image: prodSvg,
      card_image_ext: null,
      description: `Descripción del producto ${i + 1}.`,
      visible: true,
      is_sample: false,
      sort_order: i,
      variations:
        i === 0
          ? [
              { id: "v1", name: "Azul", price: 3800 },
              { id: "v2", name: "Negro", price: 3850 },
            ]
          : [],
      wholesale_tiers: [],
      created_at: "2026-12-01T00:00:00.000Z",
    }));

  return {
    id,
    slug,
    name: overrides.name || slug,
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-06-01T00:00:00.000Z",
    subscription_status: "active",
    model: overrides.model || "grid",
    niche: overrides.niche || "general",
    brand_color: overrides.brand_color || "#2563eb",
    bg_color: overrides.bg_color || "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#dbeafe",
    is_dark: Boolean(overrides.is_dark),
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: overrides.noBanner ? null : bannerSvg,
    banners: overrides.noBanner ? [] : [bannerSvg],
    banner_title: "",
    banner_tagline: "",
    banner_bottom_tag: "",
    banner_style: overrides.banner_style || "direct",
    active: true,
    is_published: true,
    show_featured: Boolean(overrides.show_featured),
    show_discount_pct: false,
    wholesale_enabled: false,
    price_filter_enabled: false,
    bio_links_enabled: false,
    promo_bar_enabled: Boolean(overrides.promo_bar_enabled),
    promo_bar_text: overrides.promo_bar_text || "",
    promo_bar_bg_color: overrides.promo_bar_bg_color || "#0d9488",
    promo_bar_text_color: "#ffffff",
    promo_bar_action_type: "none",
    promo_bar_action_value: "",
    promo_bar_is_marquee: false,
    show_dizi_branding: false,
    profile_tags: ["Delivery", "Yape / Plin"],
    header_style: "standard",
    order_link_enabled: true,
    estilo_anterior: false,
    paused: false,
    categories,
    total_products: products.length,
    products,
    price_bounds: { min: 120, max: 3800 },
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
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

test.describe("F72-A2 — Bugs de carrito/búsqueda + sticky cinta + buscador Bloom", () => {
  test("B1 y B2: aviso solo al tocar Añadir sin opción, toast arriba y sin conteo engañoso", async ({ page }) => {
    const store = makeMockStore("zz-audit-f72-b1", {
      name: "SmartPeru Test",
      model: "bloom_general",
      banner_style: "direct",
      show_featured: true,
    });
    await mockPublicStore(page, store);
    await page.goto("/t/zz-audit-f72-b1", { waitUntil: "domcontentloaded" });

    // Botón Añadir del carrusel abre el modal sin resaltar ni agregar en silencio
    const featuredAddBtn = page.getByRole("button", { name: /Añadir/i }).first();
    await featuredAddBtn.click();

    await expect(page.getByText("Opciones Disponibles", { exact: true })).toBeVisible();
    await expect(page.locator('[data-testid="choose-option-alert"]')).toHaveCount(0);

    // Tocar Añadir al carrito dentro del modal sin elegir variante muestra aviso + toast arriba
    await page.getByRole("button", { name: /Añadir al carrito/i }).last().click();
    await expect(page.locator('[data-testid="choose-option-alert"]')).toHaveText(
      "Elige una opción para agregar",
    );
    const toastEl = page.locator("[data-sonner-toast]").first();
    await expect(toastEl).toContainText("Elige una opción para agregar");
    const toastBox = await toastEl.boundingBox();
    expect(toastBox).not.toBeNull();
    expect(toastBox!.top).toBeLessThan(120);

    // Elegir opción Azul y añadir abre el carrito
    await page.getByRole("button", { name: /^Azul$/i }).click();
    await page.getByRole("button", { name: /Añadir al carrito/i }).last().click();
    await expect(page.getByText("Enviar pedido por WhatsApp")).toBeVisible();
  });

  test("B3: buscar dentro de categoría activa ofrece Buscar en toda la tienda conservando query", async ({ page }) => {
    const store = makeMockStore("zz-audit-f72-b3", {
      name: "Evka Test",
      model: "bloom_general",
      banner_style: "direct",
    });
    await mockPublicStore(page, store);
    await page.goto("/t/zz-audit-f72-b3", { waitUntil: "domcontentloaded" });

    await page.getByRole("button", { name: /Carteras/i }).first().click();
    await page.getByPlaceholder(/¿Qué buscas hoy\?/i).fill("mochila");

    await expect(page.locator('[data-testid="no-results-view"]')).toContainText(
      "No encontramos “mochila” en Carteras",
    );
    await page.locator('[data-testid="search-all-store-btn"]').first().click();
    await expect(page.getByText("Mochila Urbana Negra").first()).toBeVisible();
  });

  test("B4: cinta promocional no tapa el header fijo en perfil ni sticky en otros diseños", async ({ page }) => {
    const store = makeMockStore("zz-audit-f72-b4", {
      name: "Somile Test",
      model: "perfil",
      promo_bar_enabled: true,
      promo_bar_text: "Envíos a todo el Perú · Yape/Plin",
      promo_bar_bg_color: "#0d9488",
    });
    await mockPublicStore(page, store);
    await page.goto("/t/zz-audit-f72-b4", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollBy(0, 600));
    await page.waitForTimeout(400);

    const promoBox = await page.locator('[data-testid="promo-bar"]').boundingBox();
    const headerBox = await page.locator('[data-testid="catalog-header"]').boundingBox();
    expect(promoBox).not.toBeNull();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.y).toBeGreaterThanOrEqual(promoBox!.y + promoBox!.height - 1);
  });

  test("B5: buscador en Bloom está en el header sticky arriba del banner y con pt-0 en direct", async ({ page }) => {
    const store = makeMockStore("zz-audit-f72-b5", {
      name: "SmartPeru B5",
      model: "bloom_general",
      banner_style: "direct",
      show_featured: true,
    });
    await mockPublicStore(page, store);
    await page.goto("/t/zz-audit-f72-b5", { waitUntil: "domcontentloaded" });

    const inp = page.getByPlaceholder(/¿Qué buscas hoy\?/i);
    await expect(inp).toBeVisible();
    const metrics = await page.evaluate(() => {
      const search = document.querySelector('input[placeholder*="buscas" i]');
      const main = document.querySelector("main");
      return {
        inHeader: Boolean(search?.closest("header")),
        top: search ? Math.round(search.getBoundingClientRect().top) : 999,
        mainPt: main ? getComputedStyle(main).paddingTop : null,
      };
    });
    expect(metrics.inHeader).toBe(true);
    expect(metrics.top).toBeLessThan(150);
    expect(metrics.mainPt).toBe("0px");
  });
});
