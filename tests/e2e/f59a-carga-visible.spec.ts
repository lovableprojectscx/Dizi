import { test, expect } from "@playwright/test";

const SUPABASE_IMG_BASE =
  "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);

function buildMockStore(total = 14) {
  const products = Array.from({ length: total }, (_, idx) => ({
    id: `p_${idx + 1}`,
    name: idx < 7 ? `Zapatilla Alpha ${idx + 1}` : `Bolso Beta ${idx + 1}`,
    price: 100 + idx * 5,
    category_id: idx < 7 ? "cat_zapatillas" : "cat_bolsos",
    image: `${SUPABASE_IMG_BASE}/s_f59a2/products/item_${idx + 1}.jpg`,
    description: `Descripción producto ${idx + 1}`,
    is_on_sale: idx < 8,
    original_price: idx < 8 ? 180 : null,
    visible: true,
    is_sample: false,
    sort_order: idx + 1,
    variations: [],
    wholesale_tiers: [],
    created_at: "2026-11-20T00:00:00Z",
  }));

  return {
    id: "s_f59a2",
    slug: "f59a2-demo",
    name: "Tienda F59a2",
    phone: "51987654321",
    country_code: "51",
    country_iso: "PE",
    logo: `${SUPABASE_IMG_BASE}/s_f59a2/logo.jpg`,
    plan: "pro",
    model: "bloom_general",
    brand_color: "#059669",
    bg_color: "#ffffff",
    text_color: "#111827",
    banner_image: `${SUPABASE_IMG_BASE}/s_f59a2/banner_1.jpg`,
    active: true,
    is_published: true,
    paused: false,
    show_featured: true,
    total_products_count: total,
    categories: [
      { id: "cat_zapatillas", name: "Zapatillas", product_count: 7 },
      { id: "cat_bolsos", name: "Bolsos", product_count: 7 },
    ],
    products,
  };
}

test.describe("F59a Carga visible: primer render liviano, scroll completo, búsqueda, categorías y detalle", () => {
  test.use({ serviceWorkers: "block" });

  test("E1 primer render monta solo visibles + 1 fila extra y carrusel parcial; scroll carga TODOS los productos", async ({
    page,
  }) => {
    const store = buildMockStore(14);

    await page.route("**/rest/v1/rpc/get_public_store", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(store),
      });
    });

    await page.route(/s_f59a2\//, async (route) => {
      await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
    });

    await page.goto("/t/f59a2-demo", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Zapatilla Alpha 1").first()).toBeVisible({ timeout: 15000 });

    // En primer render sin scroll: el carrusel de ofertas monta solo 3 tarjetas (no las 8)
    const carouselCardsInitial = await page
      .locator("[data-carousel-scroll] > div > div")
      .count();
    expect(carouselCardsInitial).toBe(3);

    // La grilla inicial monta 4 productos (visibles + 1 fila extra), no los 14
    const initialGridCards = await page.locator("article").count();
    expect(initialGridCards).toBe(4);

    // Solo UNA imagen en la página tiene fetchPriority="high" (el banner principal)
    const highPriorityCount = await page.evaluate(
      () => document.querySelectorAll('img[fetchpriority="high"]').length,
    );
    expect(highPriorityCount).toBe(1);

    // Al hacer scroll hasta el final, se cargan TODOS los 14 productos visibles
    for (let step = 0; step < 6; step++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(350);
    }
    await expect.poll(() => page.locator("article").count(), { timeout: 10000 }).toBe(14);
  });

  test("E2 búsqueda, filtro de categoría y modal de detalle con foto original siguen funcionando", async ({
    page,
  }) => {
    const store = buildMockStore(14);
    const requestedUrls: string[] = [];

    await page.route("**/rest/v1/rpc/get_public_store", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(store),
      });
    });

    await page.route(/s_f59a2\//, async (route) => {
      requestedUrls.push(route.request().url());
      await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG });
    });

    await page.goto("/t/f59a2-demo", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Zapatilla Alpha 1").first()).toBeVisible({ timeout: 15000 });

    // Filtrar por categoría "Bolsos"
    await page.getByRole("button", { name: /Bolsos/i }).first().click();
    await expect(page.getByText("Bolso Beta 8").first()).toBeVisible({ timeout: 8000 });

    // Buscar un producto específico
    const searchInput = page.locator('input[placeholder*="busca" i]').first();
    await searchInput.fill("Beta 12");
    await expect(page.getByText("Bolso Beta 12").first()).toBeVisible({ timeout: 8000 });
    expect(await page.locator("article").count()).toBe(1);

    // Abrir detalle -> carga la foto original item_12.jpg
    await page.getByText("Bolso Beta 12").first().click();
    await expect
      .poll(() => requestedUrls.some((u) => u.endsWith("item_12.jpg")), { timeout: 8000 })
      .toBe(true);
  });
});
