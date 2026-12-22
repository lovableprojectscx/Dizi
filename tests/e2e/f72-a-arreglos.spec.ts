import { test, expect, type Page } from "@playwright/test";

const WHITE_PIXEL_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#ffffff"/></svg>',
  );

const BANNER_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><rect width="1200" height="400" fill="#0f766e"/></svg>',
  );

function makePublicStorePayload(overrides: Record<string, any> = {}) {
  return {
    id: "00000000-0000-4000-8000-0000000f72a0",
    slug: "zz-audit-f72a",
    name: "Tienda Audit F72A",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "active",
    active: true,
    is_published: true,
    model: "bloom_general",
    niche: "tech",
    brand_color: "#2563eb",
    bg_color: "#f8fafc",
    text_color: "#0f172a",
    card_bg: "#ffffff",
    accent_color: "#eff6ff",
    border_radius: "16px",
    img_shape: "rounded",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: BANNER_SVG,
    banners: [BANNER_SVG],
    banner_title: "Ofertas F72A",
    banner_tagline: "Calidad garantizada",
    banner_bottom_tag: "Envíos a todo el Perú",
    banner_style: "direct",
    show_featured: true,
    show_discount_pct: true,
    show_dizi_branding: false,
    estilo_anterior: false,
    paused: false,
    price_filter_enabled: false,
    categories: [
      { id: "cat-1", name: "JEANS & PANTALONES|SHIRT", sort_order: 1, product_count: 2 },
      { id: "cat-2", name: "POLOS|TAG", sort_order: 2, product_count: 2 },
    ],
    products: [
      {
        id: "p-1",
        name: "Cargador Rápido",
        description: "Carga rápida #destacado",
        price: 9.9,
        original_price: null,
        is_on_sale: false,
        image: WHITE_PIXEL_SVG,
        category_id: "cat-1",
        visible: true,
        sort_order: 1,
      },
      {
        id: "p-2",
        name: "Audífonos Pro",
        description: "Cancelación de ruido #destacado",
        price: 380,
        original_price: null,
        is_on_sale: false,
        image: WHITE_PIXEL_SVG,
        category_id: "cat-1",
        visible: true,
        sort_order: 2,
      },
      {
        id: "p-3",
        name: "iPhone 15 Pro Max",
        description: "256GB Titanio #destacado",
        price: 1299,
        original_price: 1599,
        is_on_sale: true,
        image: WHITE_PIXEL_SVG,
        category_id: "cat-2",
        visible: true,
        sort_order: 3,
      },
      {
        id: "p-4",
        name: "Laptop Ultrabook Oferta",
        description: "16GB RAM #destacado",
        price: 1299,
        original_price: 1599,
        is_on_sale: true,
        image: WHITE_PIXEL_SVG,
        category_id: "cat-2",
        visible: true,
        sort_order: 4,
      },
    ],
    total_products_count: 4,
    ...overrides,
  };
}

async function mockPublicStore(page: Page, payload: Record<string, any>) {
  await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });
  await page.route("**/rest/v1/rpc/get_public_store_products*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload.products || []),
    });
  });
  await page.route("**/rest/v1/rpc/record_store_event*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
}

test.describe("F72 Parte A — Arreglos A1–A5 en catálogo público", () => {
  test("A1: Bloom carrusel de destacados nunca trunca precios (9.90, 380.00, 1,299.00 y oferta)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockPublicStore(page, makePublicStorePayload({ model: "bloom_general", banner_style: "direct" }));
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("main");

    // Verificar los 4 precios en el DOM sin truncamiento ni salto de línea
    const expectedPrices = ["S/ 9.90", "S/ 380.00", "S/ 1,299.00", "S/ 1,599.00"];
    for (const label of expectedPrices) {
      const loc = page.locator("span", { hasText: label }).first();
      await expect(loc).toBeVisible();
      const metrics = await loc.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        rects: el.getClientRects().length,
        text: (el.textContent || "").trim(),
      }));
      expect(metrics.text).toBe(label);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
      expect(metrics.rects).toBe(1);
    }
  });

  test("A2: Nature imprime categoría limpia sin |icono en destacados y grilla", async ({ page }) => {
    await mockPublicStore(page, makePublicStorePayload({ model: "nature", banner_style: "curved" }));
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("main");

    await expect(
      page.locator("main").getByText("JEANS & PANTALONES", { exact: false }).locator("visible=true").first(),
    ).toBeVisible();
    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).toContain("JEANS & PANTALONES");
    expect(bodyText).not.toContain("|SHIRT");
    expect(bodyText).not.toContain("|TAG");
  });

  test("A3: Overlay a 360 px no parte precio con oferta en 2 líneas ni desborda la tarjeta", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockPublicStore(
      page,
      makePublicStorePayload({
        model: "overlay",
        products: [
          {
            id: "ov-1",
            name: "Mochila étnica",
            description: "Tejida a mano",
            price: 24,
            original_price: 35,
            is_on_sale: true,
            image: WHITE_PIXEL_SVG,
            category_id: "cat-1",
            visible: true,
            sort_order: 1,
          },
          {
            id: "ov-2",
            name: "Sombrero con flores",
            description: "Verano",
            price: 1299,
            original_price: 1599,
            is_on_sale: true,
            image: WHITE_PIXEL_SVG,
            category_id: "cat-1",
            visible: true,
            sort_order: 2,
          },
        ],
      }),
    );
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("article");

    const check = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll("article"));
      const issues: string[] = [];
      for (const card of cards) {
        const cardRect = card.getBoundingClientRect();
        const spans = Array.from(card.querySelectorAll("span")).filter((s) =>
          /^S\/\s*[\d,.]+$/.test((s.textContent || "").trim()),
        );
        for (const s of spans) {
          const rects = s.getClientRects();
          if (rects.length > 1) {
            issues.push(`split:${s.textContent?.trim()}`);
          }
          const r = s.getBoundingClientRect();
          if (r.right > cardRect.right + 1) {
            issues.push(`overflow:${s.textContent?.trim()}`);
          }
        }
      }
      return { cardCount: cards.length, issues };
    });

    expect(check.cardCount).toBe(2);
    expect(check.issues).toEqual([]);
  });

  test("A4: Magazine mantiene contraste WCAG AA >= 4.5:1 sobre fotos blancas en 3 productos", async ({
    page,
  }) => {
    await mockPublicStore(page, makePublicStorePayload({ model: "magazine" }));
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("article");

    // Verificar que los 3 primeros productos tienen el scrim inferior reforzado
    // y calcular contraste efectivo de texto blanco (#fff) sobre foto blanca (#fff) + scrim rgba(0,0,0,0.62..0.82)
    const scrimCheck = await page.evaluate(() => {
      const articles = Array.from(document.querySelectorAll("article")).slice(0, 3);
      return articles.map((art) => {
        const overlay = Array.from(art.querySelectorAll("div")).find((d) =>
          getComputedStyle(d).backgroundImage.includes("linear-gradient"),
        );
        const bg = overlay ? getComputedStyle(overlay).backgroundImage : "";
        return { hasGradient: bg.includes("linear-gradient"), bg };
      });
    });

    expect(scrimCheck.length).toBe(3);
    for (const item of scrimCheck) {
      expect(item.hasGradient).toBe(true);
      // Extraer opacidades del gradiente y comprobar contraste WCAG de #fff sobre foto #fff con scrim
      const matches = [...item.bg.matchAll(/rgba\(\s*0,\s*0,\s*0,\s*([\d.]+)\)/g)].map((m) =>
        Number(m[1]),
      );
      expect(matches.length).toBeGreaterThanOrEqual(2);
      const minTextZoneAlpha = Math.min(matches[0], matches[1]);
      // Sobre blanco puro (#fff), canal sRGB resultante = 1 - alpha
      const c = 1 - minTextZoneAlpha;
      const lin = c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      const contrast = (1 + 0.05) / (lin + 0.05);
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("A5: quita pt-6 SOLO en bloom direct con banner; mantiene pt-6 en curved, framed, nature y bite", async ({
    page,
  }) => {
    // 1. Bloom direct con banner -> pt = 0
    await mockPublicStore(page, makePublicStorePayload({ model: "bloom_general", banner_style: "direct" }));
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("main");
    expect(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("main")!).paddingTop))).toBe(0);

    // 2. Bloom framed con banner -> pt = 24
    await page.unrouteAll();
    await mockPublicStore(page, makePublicStorePayload({ model: "bloom_general", banner_style: "framed" }));
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("main");
    expect(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("main")!).paddingTop))).toBe(24);

    // 3. Bloom curved con banner -> pt = 24
    await page.unrouteAll();
    await mockPublicStore(page, makePublicStorePayload({ model: "bloom_general", banner_style: "curved" }));
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("main");
    expect(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("main")!).paddingTop))).toBe(24);

    // 4. Nature con banner -> pt = 24
    await page.unrouteAll();
    await mockPublicStore(page, makePublicStorePayload({ model: "nature", banner_style: "direct" }));
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("main");
    expect(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("main")!).paddingTop))).toBe(24);

    // 5. Bite con banner -> pt = 24
    await page.unrouteAll();
    await mockPublicStore(page, makePublicStorePayload({ model: "bite", banner_style: "direct" }));
    await page.goto("/t/zz-audit-f72a");
    await page.waitForSelector("main");
    expect(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("main")!).paddingTop))).toBe(24);
  });
});
