import { test, expect, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";

const DEMO_IMAGES = [
  "/images/demos/boutique-demo/prod_01_polera_crop_jogger_amarillo.webp",
  "/images/demos/boutique-demo/prod_02_abrigo_celeste_largo.webp",
  "/images/demos/boutique-demo/prod_03_vestido_envolvente_floral.webp",
  "/images/demos/boutique-demo/prod_04_vestido_midi_rojo_floral.webp",
  "/images/demos/boutique-demo/prod_05_conjunto_top_lentejuelas.webp",
  "/images/demos/boutique-demo/prod_06_abrigo_negro_volantes.webp",
];

function makeProducts(count: number, storeId: string, opts: {
  noImage?: boolean;
  onSale?: boolean;
  featured?: boolean;
  withVariations?: boolean;
  wholesale?: boolean;
  nullPrice?: boolean;
  desc?: string;
} = {}) {
  return Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    store_id: storeId,
    category_id: "cat-1",
    name: `Producto ${i + 1}${opts.featured && i === 0 ? " #destacado" : ""}`,
    description: opts.desc ?? (i === 0 ? "Tela suave y ligera." : ""),
    price: opts.nullPrice && i === count - 1 ? null : 69 + i * 10,
    original_price: opts.onSale && i === count - 1 ? 119 : null,
    is_on_sale: Boolean(opts.onSale && i === count - 1),
    wholesale_price: opts.wholesale && i === count - 1 ? 55 : null,
    wholesale_min_qty: opts.wholesale && i === count - 1 ? 3 : null,
    image: opts.noImage ? "" : DEMO_IMAGES[i % DEMO_IMAGES.length],
    images: opts.noImage ? [] : [DEMO_IMAGES[i % DEMO_IMAGES.length]],
    card_image_ext: null,
    variations:
      opts.withVariations && i === count - 1
        ? [
            { name: "S", price: 69 },
            { name: "M", price: 69 },
            { name: "L", price: 75 },
          ]
        : [],
    visible: true,
    is_sample: false,
    stock_status: "in_stock",
    sort_order: i + 1,
  }));
}

async function mockStore(page: Page, overrides: Record<string, any> = {}, productOpts: Parameters<typeof makeProducts>[2] = {}) {
  const slug = overrides.slug || "zz-audit-f73b";
  const count = overrides.count ?? 1;
  const storeId = `mock-${slug}`;
  const products = overrides.products ?? makeProducts(count, storeId, productOpts);
  const payload = {
    id: storeId,
    slug,
    name: overrides.name || "Tienda F73-B",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "trial",
    active: true,
    is_published: true,
    paused: false,
    estilo_anterior: false,
    model: "grid",
    niche: "ropa",
    brand_color: "#4f46e5",
    bg_color: "#ffffff",
    card_bg: "#ffffff",
    accent_color: "#e2e8f0",
    text_color: "#18181b",
    is_dark: false,
    photo_format: "square",
    show_featured: true,
    show_discount_pct: true,
    wholesale_enabled: false,
    price_filter_enabled: false,
    show_dizi_branding: false,
    created_at: "2026-12-27T12:00:00.000Z",
    categories: [{ id: "cat-1", name: "Colección", sort_order: 1, product_count: products.length }],
    products,
    total_products_count: overrides.total_products_count ?? products.length,
    catalog_total_count: overrides.total_products_count ?? products.length,
    ...overrides,
  };

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();
    if (url.includes("/rpc/get_public_store_products")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload.products) });
    }
    if (url.includes("/rpc/get_public_store")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) });
    }
    if (url.includes("/rpc/record_store_event")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

async function computeContrast(page: Page, selector: string) {
  return page.evaluate((sel) => {
    function parse(str: string) {
      const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/);
      if (!m) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
    }
    function blend(fg: any, bg: any) {
      const a = fg.a + bg.a * (1 - fg.a);
      if (!a) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    }
    function effBg(el: Element) {
      const layers: any[] = [];
      let cur: Element | null = el;
      while (cur) {
        const bg = parse(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0) layers.push(bg);
        if (bg && bg.a >= 0.999) break;
        cur = cur.parentElement;
      }
      let acc = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) acc = blend(layers[i], acc);
      return acc;
    }
    function lum(c: any) {
      const f = (v: number) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    }
    const el = document.querySelector(sel);
    if (!el) return 0;
    const fg = parse(getComputedStyle(el).color);
    if (!fg) return 0;
    const bg = effBg(el);
    const l1 = lum(fg);
    const l2 = lum(bg);
    return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
  }, selector);
}

test.describe("F73-B · Catálogo corto y precio legible (Escenarios 8–22)", () => {
  test("Escenario 8: color de marca ilegible (cmtech oscuro, #7bc740 claro, #526f69 nature) se lee >= 4.5:1", async ({ page }) => {
    // Oscuro sobre oscuro (cmtech)
    await mockStore(page, {
      slug: "zz-esc8-dark",
      model: "bloom_general",
      is_dark: true,
      brand_color: "#1e293b",
      bg_color: "#0f172a",
      card_bg: "#1e293b",
      text_color: "#f8fafc",
      count: 1,
    });
    await page.goto("/t/zz-esc8-dark", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    const darkRatio = await computeContrast(page, "article span.font-semibold.font-sans");
    expect(darkRatio).toBeGreaterThanOrEqual(4.5);

    // Claro sobre blanco (#7bc740)
    await mockStore(page, {
      slug: "zz-esc8-light",
      model: "grid",
      is_dark: false,
      brand_color: "#7bc740",
      bg_color: "#ffffff",
      card_bg: "#ffffff",
      text_color: "#18181b",
      count: 1,
    });
    await page.goto("/t/zz-esc8-light", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    const lightRatio = await computeContrast(page, "article span.font-black.text-primary");
    expect(lightRatio).toBeGreaterThanOrEqual(4.5);

    // Nature sobre fondo medio (#526f69 — emessentials)
    await mockStore(page, {
      slug: "zz-esc8-nature",
      model: "nature",
      is_dark: false,
      brand_color: "#0d9488",
      bg_color: "#526f69",
      card_bg: "#ffffff",
      text_color: "#18181b",
      count: 1,
    });
    await page.goto("/t/zz-esc8-nature", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    const naturePriceRatio = await computeContrast(page, "article span.font-semibold.font-sans");
    expect(naturePriceRatio).toBeGreaterThanOrEqual(4.5);
  });

  test("Escenario 9: Bloom, Nature y Bite con 1 producto no muestran carrusel aunque esté #destacado o en oferta", async ({ page }) => {
    for (const model of ["bloom_general", "nature", "bite"]) {
      await mockStore(page, { slug: `zz-esc9-${model}`, model, count: 1, show_featured: true }, { featured: true, onSale: true });
      await page.goto(`/t/zz-esc9-${model}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("article");
      await expect(page.locator("[data-carousel]")).toHaveCount(0);
    }
  });

  test("Escenario 10: 1 producto a todo ancho; 3 y 5 con tarjeta horizontal; hueco entre 16 y 32 px", async ({ page }) => {
    await mockStore(page, { slug: "zz-esc10-1", model: "grid", count: 1 });
    await page.goto("/t/zz-esc10-1", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    const cardBox = await page.locator("article").first().boundingBox();
    const stripeBox = await page.getByTestId("contact-stripe").boundingBox();
    expect(cardBox!.width).toBeGreaterThan(300);
    const gap = Math.round(stripeBox!.y - (cardBox!.y + cardBox!.height));
    expect(gap).toBeGreaterThanOrEqual(16);
    expect(gap).toBeLessThanOrEqual(32);

    // 3 productos => último horizontal
    await mockStore(page, { slug: "zz-esc10-3", model: "grid", count: 3 });
    await page.goto("/t/zz-esc10-3", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("short-catalog-horizontal-card")).toBeVisible();
  });

  test("Escenario 12: tienda existente (antes del corte) conserva buscador y carrusel", async ({ page }) => {
    await mockStore(page, {
      slug: "zz-esc12-old",
      model: "bloom_general",
      count: 1,
      show_featured: true,
      created_at: "2026-11-15T12:00:00.000Z",
    });
    await page.goto("/t/zz-esc12-old", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    await expect(page.locator("[data-carousel]")).toHaveCount(1);
    await expect(page.locator("input[placeholder*='buscas']")).toBeVisible();
    await expect(page.locator('[data-short-contact="true"]')).toHaveCount(0);
  });

  test("Escenario 15: con cuadrada, vertical y completa, el precio de 1 producto entra en los primeros 700 px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const fmt of ["square", "portrait", "contain"]) {
      await mockStore(page, { slug: `zz-esc15-${fmt}`, model: "grid", count: 1, photo_format: fmt });
      await page.goto(`/t/zz-esc15-${fmt}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("article");
      const priceBox = await page.locator("article span.font-black").first().boundingBox();
      expect(priceBox!.y + priceBox!.height).toBeLessThanOrEqual(700);
    }
  });

  test("Escenario 16: tienda de 20 productos con búsqueda de 1 resultado usa tarjeta normal (no ancha)", async ({ page }) => {
    const products = makeProducts(20, "mock-zz-esc16");
    await mockStore(page, { slug: "zz-esc16", model: "grid", products, total_products_count: 20 });
    await page.goto("/t/zz-esc16", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    await page.locator("input[placeholder*='buscando']").fill("Producto 15");
    await page.waitForTimeout(250);
    const cardBox = await page.locator("article").first().boundingBox();
    expect(cardBox!.width).toBeLessThan(220);
  });

  test("Escenario 18: un solo producto sin foto usa tarjeta horizontal", async ({ page }) => {
    await mockStore(page, { slug: "zz-esc18", model: "grid", count: 1 }, { noImage: true });
    await page.goto("/t/zz-esc18", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("short-catalog-horizontal-card")).toBeVisible();
  });

  test("Escenario 19: Semilla con 5 productos y publicidad mantiene layout normal (sin tarjeta horizontal)", async ({ page }) => {
    await mockStore(page, { slug: "zz-esc19", model: "grid", plan: "semilla", count: 5 });
    await page.goto("/t/zz-esc19", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    await expect(page.getByTestId("short-catalog-horizontal-card")).toHaveCount(0);
  });

  test("Escenario 20: computadora (1280 px) con 1 producto centra la tarjeta (max-w-420px)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockStore(page, { slug: "zz-esc20", model: "grid", count: 1 });
    await page.goto("/t/zz-esc20", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    const box = await page.locator("article").first().boundingBox();
    expect(box!.width).toBeLessThanOrEqual(422);
    const center = box!.x + box!.width / 2;
    expect(Math.abs(center - 640)).toBeLessThan(40);
  });

  test("Escenario 21: tarjeta horizontal con oferta, mayorista, tallas y 'A consultar' cabe en 360 px sin desborde", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await mockStore(
      page,
      { slug: "zz-esc21", model: "grid", count: 3, wholesale_enabled: true },
      { onSale: true, withVariations: true, wholesale: true, nullPrice: true },
    );
    await page.goto("/t/zz-esc21", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("short-catalog-horizontal-card")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    const btns = page.getByTestId("short-catalog-horizontal-card").locator("button");
    const countBtns = await btns.count();
    for (let i = 0; i < countBtns; i++) {
      const b = await btns.nth(i).boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("Escenario 22: con 5 productos no hay buscador; con 6 sí aparece", async ({ page }) => {
    await mockStore(page, { slug: "zz-esc22-5", model: "grid", count: 5 });
    await page.goto("/t/zz-esc22-5", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    await expect(page.locator("input[placeholder*='buscando']")).toHaveCount(0);

    await mockStore(page, { slug: "zz-esc22-6", model: "grid", count: 6 });
    await page.goto("/t/zz-esc22-6", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    await expect(page.locator("input[placeholder*='buscando']")).toBeVisible();
  });

  test("Error #1: con 5 productos se pintan los 5 desde el inicio y el 5to es horizontal (sin deslizar)", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await mockStore(page, { slug: "zz-err1-5", model: "grid", count: 5 });
    await page.goto("/t/zz-err1-5", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    const visibleCount = await page.locator("article:visible").count();
    expect(visibleCount).toBe(5);
    const horiz = page.getByTestId("short-catalog-horizontal-card");
    await expect(horiz).toBeVisible();
    await expect(horiz).toContainText("Producto 5");
  });

  test("Error #2: Bloom, Nature y Bite con 3 productos y 1 #destacado pintan 2 columnas iguales (sin acostado)", async ({ page }) => {
    for (const model of ["bloom_general", "nature", "bite"]) {
      await mockStore(
        page,
        { slug: `zz-err2-${model}`, model, count: 3, show_featured: true },
        { featured: true },
      );
      await page.goto(`/t/zz-err2-${model}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("article");
      await expect(page.getByTestId("short-catalog-horizontal-card")).toHaveCount(0);
    }
  });

  test("Ajuste #8: sin brand_color, el precio conserva el morado propio de Grilla (#4f46e5) en vez de negro", async ({ page }) => {
    await mockStore(page, {
      slug: "zz-aj8-grid",
      model: "grid",
      brand_color: null,
      count: 1,
    });
    await page.goto("/t/zz-aj8-grid", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    const color = await page.locator("article span.font-black").first().evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(79, 70, 229)");
  });

  test("Arch (3 y 5 productos, 360 px): último con mismo arco, mismo ancho (±1 px) y centrado (±1 px), sin horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const count of [2, 3, 4, 5]) {
      await mockStore(page, { slug: `zz-arch-${count}`, model: "arch", count });
      await page.goto(`/t/zz-arch-${count}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("article");
      await page.waitForTimeout(150);
      await expect(page.getByTestId("short-catalog-horizontal-card")).toHaveCount(0);
      if (count === 3 || count === 5) {
        const articles = page.locator("article");
        expect(await articles.count()).toBe(count);
        const firstBox = await articles.first().boundingBox();
        const lastBox = await articles.last().boundingBox();
        expect(Math.abs(lastBox!.width - firstBox!.width)).toBeLessThanOrEqual(1);
        const lastCenter = lastBox!.x + lastBox!.width / 2;
        expect(Math.abs(lastCenter - 180)).toBeLessThanOrEqual(1);
      }
      if (process.env.F73_ARCH_CAPTURAS_DIR) {
        await page.screenshot({
          path: `${process.env.F73_ARCH_CAPTURAS_DIR}/arch_${count}_360.png`,
          fullPage: true,
        });
      }
    }
  });

  test("Arch (1 producto sin foto, 360 px): sí usa tarjeta horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockStore(page, { slug: "zz-arch-noimg", model: "arch", count: 1 }, { noImage: true });
    await page.goto("/t/zz-arch-noimg", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("short-catalog-horizontal-card")).toBeVisible();
  });

  test("Arch (3 productos, 1280 px): una fila de tres sin horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockStore(page, { slug: "zz-arch-desktop-3", model: "arch", count: 3 });
    await page.goto("/t/zz-arch-desktop-3", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    await expect(page.getByTestId("short-catalog-horizontal-card")).toHaveCount(0);
    const b0 = await page.locator("article").nth(0).boundingBox();
    const b1 = await page.locator("article").nth(1).boundingBox();
    const b2 = await page.locator("article").nth(2).boundingBox();
    expect(Math.abs(b0!.y - b1!.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(b1!.y - b2!.y)).toBeLessThanOrEqual(2);
    if (process.env.F73_ARCH_CAPTURAS_DIR) {
      await page.screenshot({
        path: `${process.env.F73_ARCH_CAPTURAS_DIR}/arch_3_1280.png`,
        fullPage: false,
      });
    }
  });

  test("Arch (3 productos, creada 15 nov 2026): tienda existente sin cambios (puerta apagada)", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mockStore(page, {
      slug: "zz-arch-old-3",
      model: "arch",
      count: 3,
      created_at: "2026-11-15T12:00:00.000Z",
    });
    await page.goto("/t/zz-arch-old-3", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("article");
    await expect(page.getByTestId("short-catalog-horizontal-card")).toHaveCount(0);
    const firstBox = await page.locator("article").first().boundingBox();
    const lastBox = await page.locator("article").last().boundingBox();
    // Tienda vieja: último queda alineado a la izquierda (igual que el primero), NO centrado
    expect(Math.abs(lastBox!.x - firstBox!.x)).toBeLessThanOrEqual(1);
    await expect(page.locator("input[placeholder*='buscando']")).toBeVisible();
  });
});
