import { test, expect, type Page } from "@playwright/test";
import { DESIGN_STRUCTURES } from "../../src/lib/design-catalog";
import { THEME_PRESETS } from "../../src/lib/theme-presets";
import { applyThemePresetToDesignState } from "../../src/lib/design-panel-state";
import { getContrastRatio } from "../../src/lib/brand-cover";

test.use({ serviceWorkers: "block" });

const TINY_IMG = "/images/demos/boutique-demo/prod_01_polera_crop_jogger_amarillo.webp";

function makeFakeJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: "00000000-0000-0000-0000-000000000078",
      email: "zz-audit-f78-remate@testdizi.com",
      exp: 9999999999,
      app_metadata: { role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Tienda Remate F78" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-sig`;
}

async function seedAdminSession(page: Page) {
  const session = {
    access_token: makeFakeJwt(),
    token_type: "bearer",
    expires_in: 3600000,
    expires_at: 9999999999,
    refresh_token: "pw-mock-refresh-f78-remate",
    user: {
      id: "00000000-0000-0000-0000-000000000078",
      email: "zz-audit-f78-remate@testdizi.com",
      aud: "authenticated",
      role: "authenticated",
      app_metadata: { role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Tienda Remate F78" },
    },
  };
  await page.addInitScript((s) => {
    localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify({ ...s, currentSession: s }));
    localStorage.setItem("dizi_bono_navideno_dismissed_2026", "1");
  }, session);
}

function makeProducts(count: number, catResolver: (i: number) => string, priceResolver?: (i: number) => number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    store_id: "s_remate",
    name: `Prod ${String(i + 1).padStart(3, "0")}`,
    description: "",
    price: priceResolver ? priceResolver(i) : 10 + (i % 50),
    original_price: null,
    is_on_sale: false,
    image: TINY_IMG,
    variations: [],
    visible: true,
    is_sample: false,
    sort_order: i + 1,
    category_id: catResolver(i),
    created_at: "2026-10-01T00:00:00Z",
  }));
}

async function setupCatalogMock(
  page: Page,
  opts: {
    slug: string;
    products: ReturnType<typeof makeProducts>;
    categories: Array<{ id: string; name: string; product_count: number }>;
    initialCount?: number;
    priceFilterEnabled?: boolean;
    onProductsCall?: (body: any) => void;
  },
) {
  const initialCount = opts.initialCount ?? 36;
  await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", async (r) => {
    const u = r.request().url();
    const b = r.request().postDataJSON?.() || {};
    if (u.includes("get_public_store_products")) {
      opts.onProductsCall?.(b);
      let L = opts.products.filter((p) => !b.p_category_id || p.category_id === b.p_category_id);
      if (b.p_search_query) {
        const q = String(b.p_search_query).toLowerCase();
        L = L.filter((p) => p.name.toLowerCase().includes(q));
      }
      if (b.p_min_price != null && b.p_max_price != null) {
        L = L.filter((p) => p.price >= Number(b.p_min_price) && p.price <= Number(b.p_max_price));
      }
      return r.fulfill({ json: L.slice(b.p_page_offset, b.p_page_offset + b.p_page_limit) });
    }
    if (u.includes("/rpc/get_public_store")) {
      return r.fulfill({
        json: {
          id: "s_remate",
          slug: opts.slug,
          name: "ZZ Remate",
          phone: "51999888777",
          country_code: "51",
          country_iso: "PE",
          plan: "pro",
          plan_expires_at: "2027-06-01T00:00:00Z",
          subscription_status: "active",
          active: true,
          is_published: true,
          paused: false,
          model: "grid",
          niche: "general",
          price_filter_enabled: Boolean(opts.priceFilterEnabled),
          price_bounds: { min: 10, max: 100 },
          created_at: "2026-10-01T00:00:00Z",
          categories: opts.categories,
          products: opts.products.slice(0, initialCount),
          total_products_count: opts.products.length,
        },
      });
    }
    return r.fulfill({ json: [] });
  });
}

async function clickCategoryButton(page: Page, re: string) {
  const clicked = await page.evaluate((pattern) => {
    const b = [...document.querySelectorAll("button")].find((el) =>
      new RegExp(pattern, "i").test((el.textContent || "").trim()),
    ) as HTMLElement | undefined;
    b?.click();
    return Boolean(b);
  }, re);
  expect(clicked, `Botón de categoría ${re}`).toBe(true);
}

async function loadAllPages(page: Page, maxClicks = 35) {
  for (let i = 0; i < maxClicks; i++) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(220);
    const btn = page.getByTestId("catalog-load-more-btn");
    const visible = await btn.isVisible().catch(() => false);
    if (visible) {
      const disabled = await btn.isDisabled().catch(() => false);
      if (!disabled) {
        await btn.click({ force: true }).catch(() => {});
      }
      await page.waitForTimeout(250);
      continue;
    }
    const autoSpinner = await page.getByText(/Cargando productos \(/i).isVisible().catch(() => false);
    if (!autoSpinner && i >= 2) break;
  }
}

function parseRgbCss(cssColor: string): { r: number; g: number; b: number } | null {
  const m = cssColor.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (!m) return null;
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
}

test.describe("F78 Remate · Paginación por vista, orden y cintillo", () => {
  for (const conCat of [false, true]) {
    test(`18: 96 productos (cat=${conCat}) → 0 faltantes, sin repetidos, orden sort_order y botón oculto`, async ({
      page,
    }) => {
      test.setTimeout(60000);
      const P = makeProducts(96, (i) => (i >= 78 ? "cB" : "cA"));
      await page.setViewportSize({ width: 375, height: 812 });
      await setupCatalogMock(page, {
        slug: `zz-salto-${conCat ? "cat" : "all"}`,
        products: P,
        categories: [
          { id: "cA", name: "Uno", product_count: 78 },
          { id: "cB", name: "Dos", product_count: 18 },
        ],
      });

      await page.goto(`/t/zz-salto-${conCat ? "cat" : "all"}`);
      await page.getByText("Prod 001").first().waitFor({ timeout: 15000 });

      if (conCat) {
        await clickCategoryButton(page, "^dos");
        await page.getByText("Prod 079").first().waitFor({ timeout: 10000 });
        await clickCategoryButton(page, "^(todos?|ver todo|inicio)");
        await page.getByText("Prod 001").first().waitFor({ timeout: 10000 });
      }

      await loadAllPages(page, 25);

      const renderedNames = await page.evaluate(() => {
        const matches = document.body.innerText.match(/Prod \d{3}/g) || [];
        return matches;
      });

      const missing = P.filter((p) => !renderedNames.includes(p.name)).map((p) => p.name);
      expect(missing).toEqual([]);
      expect(new Set(renderedNames).size).toBe(96);
      // Verificar orden canónico sort_order (001 .. 096)
      const uniqueInOrder = [...new Set(renderedNames)];
      expect(uniqueInOrder.slice(0, 5)).toEqual(["Prod 001", "Prod 002", "Prod 003", "Prod 004", "Prod 005"]);
      expect(uniqueInOrder.indexOf("Prod 037")).toBeLessThan(uniqueInOrder.indexOf("Prod 079"));
      await expect(page.getByTestId("catalog-load-more-btn")).toHaveCount(0);
    });
  }

  test("19: 96 productos tras búsqueda y filtro de precio antes de volver a Todos → 0 faltantes", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const P = makeProducts(
      96,
      (i) => (i >= 78 ? "cB" : "cA"),
      (i) => (i >= 80 ? 95 : 20),
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await setupCatalogMock(page, {
      slug: "zz-remate-19",
      products: P,
      categories: [
        { id: "cA", name: "Uno", product_count: 78 },
        { id: "cB", name: "Dos", product_count: 18 },
      ],
      priceFilterEnabled: true,
    });

    await page.goto("/t/zz-remate-19");
    await page.getByText("Prod 001").first().waitFor({ timeout: 15000 });

    // 1. Búsqueda que trae productos fuera del primer lote (Prod 085)
    const searchInput = page.locator('input[placeholder*="buscando"], input[type="search"]').first();
    await searchInput.fill("085");
    await page.getByText("Prod 085").first().waitFor({ timeout: 10000 });
    await searchInput.fill("");
    await page.getByText("Prod 001").first().waitFor({ timeout: 10000 });

    // 2. Filtro de precio (si existe el botón Filtros, abrir y filtrar)
    const filtrosBtn = page.getByRole("button", { name: /Filtros/i }).first();
    if (await filtrosBtn.isVisible().catch(() => false)) {
      await filtrosBtn.click();
      await page.waitForTimeout(300);
      const minSlider = page.locator('input[type="range"]').first();
      if (await minSlider.isVisible().catch(() => false)) {
        await minSlider.fill("80");
        await page.waitForTimeout(500);
      }
      const clearBtn = page.getByRole("button", { name: /Limpiar|Quitar|Ver todo/i }).first();
      if (await clearBtn.isVisible().catch(() => false)) {
        await clearBtn.click();
        await page.waitForTimeout(300);
      }
      await page.keyboard.press("Escape").catch(() => {});
    }

    await loadAllPages(page, 25);
    const bodyText = await page.evaluate(() => document.body.innerText);
    const missing = P.filter((p) => !bodyText.includes(p.name)).map((p) => p.name);
    expect(missing).toEqual([]);
  });

  test("20: dos categorías seguidas y volver a Todos → 0 faltantes", async ({ page }) => {
    test.setTimeout(60000);
    const P = makeProducts(96, (i) => (i >= 80 ? "cC" : i >= 60 ? "cB" : "cA"));
    await page.setViewportSize({ width: 375, height: 812 });
    await setupCatalogMock(page, {
      slug: "zz-remate-20",
      products: P,
      categories: [
        { id: "cA", name: "Uno", product_count: 60 },
        { id: "cB", name: "Dos", product_count: 20 },
        { id: "cC", name: "Tres", product_count: 16 },
      ],
    });

    await page.goto("/t/zz-remate-20");
    await page.getByText("Prod 001").first().waitFor({ timeout: 15000 });

    await clickCategoryButton(page, "^dos");
    await page.getByText("Prod 061").first().waitFor({ timeout: 10000 });
    await clickCategoryButton(page, "^tres");
    await page.getByText("Prod 081").first().waitFor({ timeout: 10000 });
    await clickCategoryButton(page, "^(todos?|ver todo|inicio)");
    await page.getByText("Prod 001").first().waitFor({ timeout: 10000 });

    await loadAllPages(page, 25);
    const bodyText = await page.evaluate(() => document.body.innerText);
    const missing = P.filter((p) => !bodyText.includes(p.name)).map((p) => p.name);
    expect(missing).toEqual([]);
  });

  test("21: categoría de 78 productos después de una búsqueda dentro de ella → aparecen los 78", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const P = makeProducts(96, (i) => (i >= 78 ? "cB" : "cA"));
    await page.setViewportSize({ width: 375, height: 812 });
    await setupCatalogMock(page, {
      slug: "zz-remate-21",
      products: P,
      categories: [
        { id: "cA", name: "Uno", product_count: 78 },
        { id: "cB", name: "Dos", product_count: 18 },
      ],
    });

    await page.goto("/t/zz-remate-21");
    await page.getByText("Prod 001").first().waitFor({ timeout: 15000 });

    await clickCategoryButton(page, "^uno");
    await page.getByText("Prod 001").first().waitFor({ timeout: 10000 });

    // Búsqueda dentro de la categoría Uno que trae Prod 070
    const searchInput = page.locator('input[placeholder*="buscando"], input[type="search"]').first();
    await searchInput.fill("070");
    await page.getByText("Prod 070").first().waitFor({ timeout: 10000 });
    await searchInput.fill("");
    await page.getByText("Prod 001").first().waitFor({ timeout: 10000 });

    await loadAllPages(page, 20);
    const bodyText = await page.evaluate(() => document.body.innerText);
    const catA = P.slice(0, 78);
    const missing = catA.filter((p) => !bodyText.includes(p.name)).map((p) => p.name);
    expect(missing).toEqual([]);
  });

  test("23: 60 productos sin tocar categorías → exactamente 1 petición paginada tras lote inicial de 36", async ({
    page,
  }) => {
    test.setTimeout(45000);
    const P = makeProducts(60, () => "cA");
    let rpcCalls = 0;
    await page.setViewportSize({ width: 375, height: 812 });
    await setupCatalogMock(page, {
      slug: "zz-remate-23",
      products: P,
      categories: [{ id: "cA", name: "Uno", product_count: 60 }],
      onProductsCall: () => {
        rpcCalls += 1;
      },
    });

    await page.goto("/t/zz-remate-23");
    await page.getByText("Prod 001").first().waitFor({ timeout: 15000 });
    await loadAllPages(page, 12);

    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(P.filter((p) => !bodyText.includes(p.name))).toEqual([]);
    expect(rpcCalls).toBe(1);
  });

  test("24: 251 productos, 20 categorías, visitar 5 y volver a Todos → aparecen los 251", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const categories = Array.from({ length: 20 }, (_, c) => ({
      id: `cat_${c + 1}`,
      name: `Cat ${String(c + 1).padStart(2, "0")}`,
      product_count: c < 19 ? 12 : 23,
    }));
    const P = makeProducts(251, (i) => {
      const catIdx = Math.min(19, Math.floor(i / 12));
      return `cat_${catIdx + 1}`;
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await setupCatalogMock(page, {
      slug: "zz-remate-24",
      products: P,
      categories,
    });

    await page.goto("/t/zz-remate-24");
    await page.getByText("Prod 001").first().waitFor({ timeout: 15000 });

    // Visitar 5 categorías fuera del lote inicial de 36 (Cat 10, Cat 12, Cat 15, Cat 18, Cat 20)
    for (const num of ["10", "12", "15", "18", "20"]) {
      await clickCategoryButton(page, `^cat ${num}`);
      await page.waitForTimeout(350);
    }
    await clickCategoryButton(page, "^(todos?|ver todo|inicio)");
    await page.getByText("Prod 001").first().waitFor({ timeout: 10000 });

    await loadAllPages(page, 45);
    const bodyText = await page.evaluate(() => document.body.innerText);
    const missing = P.filter((p) => !bodyText.includes(p.name)).map((p) => p.name);
    expect(missing).toEqual([]);
    await expect(page.getByTestId("catalog-load-more-btn")).toHaveCount(0);
  });

  test("25: cintillo de categoría a producto sin aviso falso + recuperación al volver + catálogo no tocable sin destino", async ({
    page,
  }) => {
    test.setTimeout(45000);
    await seedAdminSession(page);
    const adminStore = {
      id: "s_f78_cintillo",
      owner_id: "00000000-0000-0000-0000-000000000078",
      slug: "zz-f78-cintillo",
      name: "Tienda Cintillo",
      phone: "51999888777",
      country_code: "51",
      country_iso: "PE",
      model: "grid",
      plan: "pro",
      subscription_status: "active",
      plan_expires_at: "2027-06-01T00:00:00Z",
      active: true,
      is_published: true,
      show_dizi_branding: false,
      onboarding_completed: true,
      promo_bar_enabled: true,
      promo_bar_text: "Envío gratis hoy",
      promo_bar_action_type: "category",
      promo_bar_action_value: "cat_1",
      created_at: "2026-10-01T00:00:00Z",
      categories: [{ id: "cat_1", store_id: "s_f78_cintillo", name: "Polos|shirt", sort_order: 0 }],
      products: [
        {
          id: "prod_1",
          store_id: "s_f78_cintillo",
          category_id: "cat_1",
          name: "Polo Urbano",
          price: 45,
          image: TINY_IMG,
          visible: true,
          is_sample: false,
          sort_order: 1,
          variations: [],
        },
      ],
    };

    await page.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() } }));
    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", async (r) => {
      const u = r.request().url();
      if (u.includes("/rest/v1/stores")) return r.fulfill({ json: [adminStore] });
      if (u.includes("/rest/v1/products")) return r.fulfill({ json: adminStore.products });
      if (u.includes("/rest/v1/categories")) return r.fulfill({ json: adminStore.categories });
      return r.fulfill({ json: [] });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Módulos/i }).first().click();

    const typeSelect = page.getByTestId("promo-bar-action-type");
    await expect(typeSelect).toHaveValue("category");
    await expect(page.getByTestId("promo-bar-category-select")).toHaveValue("cat_1");

    // Cambiar a "product" → NO debe salir aviso falso "Ese producto ya no existe"
    await typeSelect.selectOption("product");
    await expect(page.getByTestId("promo-bar-missing-notice")).toHaveCount(0);

    // Volver a "category" → recupera "cat_1"
    await typeSelect.selectOption("category");
    await expect(page.getByTestId("promo-bar-category-select")).toHaveValue("cat_1");

    // En catálogo público: tipo "product" con valor vacío → cintillo NO tocable y sin badge "Ver"
    await page.unroute("https://zkqzdwxjthjdjchimmds.supabase.co/**");
    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", async (r) => {
      if (r.request().url().includes("/rpc/get_public_store")) {
        return r.fulfill({
          json: {
            ...adminStore,
            promo_bar_action_type: "product",
            promo_bar_action_value: "",
            total_products_count: 1,
          },
        });
      }
      return r.fulfill({ json: [] });
    });
    await page.goto("/t/zz-f78-cintillo", { waitUntil: "networkidle" });
    const barContent = page.getByTestId("promo-bar-content");
    await expect(barContent).toBeVisible();
    await expect(barContent).toHaveAttribute("data-clickable", "false");
    await expect(barContent).not.toContainText("Ver");
  });
});

test.describe("F78 Agregado 25 dic · Temas, fondo medio, brand_color null y Configuración", () => {
  for (const preset of THEME_PRESETS) {
    test(`Agregado #1 (${preset.id} × 17 diseños): texto contra fondo y tarjeta >= 4.5 en catálogo pintado`, async ({
      page,
    }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width: 375, height: 812 });

      const baseCurrent = {
        brandColor: "#4f46e5",
        bgColor: "#ffffff",
        textColor: "#18181b",
        cardBg: "#ffffff",
        accentColor: "#e2e8f0",
        borderRadius: "12px",
        imgShape: "rounded" as const,
        isDark: false,
        typography: "sans" as const,
        cardStyle: "standard" as const,
      };

      const payloadsBySlug = new Map<string, any>();
      for (const struct of DESIGN_STRUCTURES) {
        const applied = applyThemePresetToDesignState(baseCurrent, preset.values, struct.spec);
        const slug = `zz-p1-${struct.id}-${preset.id}`;
        payloadsBySlug.set(slug, {
          id: `s_${struct.id}_${preset.id}`,
          slug,
          name: `Demo ${struct.id}`,
          phone: "51999888777",
          country_code: "51",
          country_iso: "PE",
          plan: "pro",
          plan_expires_at: "2027-06-01T00:00:00Z",
          subscription_status: "active",
          active: true,
          is_published: true,
          paused: false,
          model: struct.id,
          niche: struct.niche || "general",
          brand_color: applied.brandColor,
          bg_color: applied.bgColor,
          text_color: applied.textColor,
          card_bg: applied.cardBg,
          accent_color: applied.accentColor,
          is_dark: applied.isDark,
          created_at: "2026-10-01T00:00:00Z",
          categories: [{ id: "c1", name: "Cat", product_count: 2 }],
          products: makeProducts(2, () => "c1"),
          total_products_count: 2,
        });
      }

      await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", async (r) => {
        if (r.request().url().includes("/rpc/get_public_store")) {
          const body = r.request().postDataJSON?.() || {};
          const payload = payloadsBySlug.get(body.store_slug || body.p_store_slug);
          return r.fulfill({ json: payload ?? null });
        }
        return r.fulfill({ json: [] });
      });

      const failures: string[] = [];

      for (const struct of DESIGN_STRUCTURES) {
        const slug = `zz-p1-${struct.id}-${preset.id}`;
        await page.goto(`/t/${slug}`, { waitUntil: "domcontentloaded" });
        await page.getByText("Prod 001").first().waitFor({ timeout: 12000 });

        const colors = await page.evaluate(() => {
          const root = document.querySelector("[translate='no']") as HTMLElement | null;
          if (!root) return null;
          const probe = document.createElement("div");
          probe.style.position = "fixed";
          probe.style.visibility = "hidden";
          probe.innerHTML = `
            <span id="p-bg" style="background-color: var(--background); color: var(--foreground);">x</span>
            <span id="p-card" style="background-color: var(--card); color: var(--card-foreground);">x</span>
          `;
          root.appendChild(probe);
          const bgEl = probe.querySelector("#p-bg") as HTMLElement;
          const cardEl = probe.querySelector("#p-card") as HTMLElement;
          const res = {
            bg: getComputedStyle(bgEl).backgroundColor,
            fg: getComputedStyle(bgEl).color,
            card: getComputedStyle(cardEl).backgroundColor,
            cardFg: getComputedStyle(cardEl).color,
          };
          probe.remove();
          return res;
        });

        expect(colors).not.toBeNull();
        const bgRgb = parseRgbCss(colors!.bg);
        const fgRgb = parseRgbCss(colors!.fg);
        const cardRgb = parseRgbCss(colors!.card);
        const cardFgRgb = parseRgbCss(colors!.cardFg);
        expect(bgRgb && fgRgb && cardRgb && cardFgRgb).toBeTruthy();

        const crBg = getContrastRatio(fgRgb!, bgRgb!);
        const crCard = getContrastRatio(cardFgRgb!, cardRgb!);
        if (crBg < 4.5 || crCard < 4.5) {
          failures.push(
            `${struct.id} × ${preset.id}: crBg=${crBg.toFixed(2)} (${colors!.fg} on ${colors!.bg}), crCard=${crCard.toFixed(2)} (${colors!.cardFg} on ${colors!.card})`,
          );
        }
      }

      expect(failures).toEqual([]);
    });
  }

  test("Agregado #2 y #3: #526f69 pasa a oscuro; tienda con brand_color=null guarda portada sin enviar brand_color", async ({
    page,
  }) => {
    test.setTimeout(45000);
    await seedAdminSession(page);

    const storeNullBrand = {
      id: "s_null_brand",
      owner_id: "00000000-0000-0000-0000-000000000078",
      slug: "zz-null-brand",
      name: "Tienda Sin Marca",
      phone: "51999888777",
      country_code: "51",
      country_iso: "PE",
      model: "grid",
      niche: "general",
      plan: "pro",
      subscription_status: "active",
      plan_expires_at: "2027-06-01T00:00:00Z",
      active: true,
      is_published: true,
      brand_color: null,
      bg_color: null,
      text_color: null,
      card_bg: null,
      accent_color: null,
      is_dark: null,
      banner_title: "Título inicial",
      onboarding_completed: true,
      created_at: "2026-10-01T00:00:00Z",
      categories: [{ id: "c1", store_id: "s_null_brand", name: "Ramos", sort_order: 0 }],
      products: [],
    };

    const patchPayloads: Array<Record<string, any>> = [];
    await page.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() } }));
    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", async (r) => {
      const u = r.request().url();
      const method = r.request().method();
      if (u.includes("/rest/v1/stores") && method === "PATCH") {
        const body = r.request().postDataJSON?.() || {};
        patchPayloads.push(body);
        return r.fulfill({ status: 200, json: [{ ...storeNullBrand, ...body }] });
      }
      if (u.includes("/rest/v1/stores")) return r.fulfill({ json: [storeNullBrand] });
      if (u.includes("/rest/v1/products")) return r.fulfill({ json: [] });
      if (u.includes("/rest/v1/categories")) return r.fulfill({ json: storeNullBrand.categories });
      return r.fulfill({ json: [] });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/admin/diseno", { waitUntil: "networkidle" });

    // Agregado #3: editar solo título de portada (en 2. Tema & Colores) y guardar → PATCH NO lleva brand_color
    await page.getByRole("button", { name: /Tema & Colores/i }).first().click();
    const titleInput = page.locator('input[placeholder*="Colección Primavera"]').first();
    await titleInput.scrollIntoViewIfNeeded();
    await titleInput.waitFor({ state: "visible", timeout: 10000 });
    await titleInput.fill("Nuevo Título Portada");

    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();
    await expect.poll(() => patchPayloads.length, { timeout: 10000 }).toBe(1);
    expect(patchPayloads[0]).not.toHaveProperty("brand_color");
    expect(patchPayloads[0].banner_title).toBe("Nuevo Título Portada");

    // Agregado #2: elegir #526f69 en color de fondo (en la misma pestaña 2. Tema & Colores) → pasa a oscuro (#f4f4f5)
    const bgPicker = page.locator('input[type="color"]').nth(1);
    await bgPicker.waitFor({ state: "visible", timeout: 10000 });
    await bgPicker.evaluate((el: HTMLInputElement) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(el, "#526f69");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();
    await expect.poll(() => patchPayloads.length, { timeout: 10000 }).toBe(2);
    expect(patchPayloads[1].bg_color).toBe("#526f69");
    expect(patchPayloads[1].is_dark).toBe(true);
    expect(patchPayloads[1].text_color).toBe("#f4f4f5");
  });

  test("Agregado #4: Configuración a 360, 375 y 412 px → ningún campo pasa el borde de la tarjeta y selector de país abre completo", async ({
    page,
  }) => {
    test.setTimeout(45000);
    await seedAdminSession(page);

    const cfgStore = {
      id: "s_cfg_360",
      owner_id: "00000000-0000-0000-0000-000000000078",
      slug: "zz-cfg-360",
      name: "Mi Tienda de Prueba Muy Larga",
      phone: "51999888777",
      country_code: "51",
      country_iso: "PE",
      model: "grid",
      plan: "pro",
      subscription_status: "active",
      plan_expires_at: "2027-06-01T00:00:00Z",
      active: true,
      is_published: true,
      onboarding_completed: true,
      created_at: "2026-10-01T00:00:00Z",
      categories: [],
      products: [],
    };

    await page.route("**/api/time", (r) => r.fulfill({ json: { now: Date.now() } }));
    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", async (r) => {
      if (r.request().url().includes("/rest/v1/stores")) return r.fulfill({ json: [cfgStore] });
      return r.fulfill({ json: [] });
    });

    for (const width of [360, 375, 412]) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto("/admin/configuracion", { waitUntil: "networkidle" });
      await page.locator("#config-name-input").waitFor({ state: "visible", timeout: 15000 });

      const metrics = await page.evaluate(() => {
        const nameInput = document.getElementById("config-name-input")!;
        const phoneField = document.getElementById("config-phone-field")!;
        const telInput = phoneField.querySelector('input[type="tel"]') as HTMLElement;
        const countryBtn = phoneField.querySelector('button[aria-label="Seleccionar país"]') as HTMLElement;
        const card = nameInput.closest('[class*="rounded-"]') as HTMLElement;
        // Subir hasta el contenedor Card (el que tiene border-border/50)
        let cardRoot: HTMLElement | null = nameInput.parentElement;
        while (cardRoot && !cardRoot.className.includes("border-border/50")) {
          cardRoot = cardRoot.parentElement;
        }
        const cardRect = (cardRoot || card).getBoundingClientRect();
        const nameRect = nameInput.getBoundingClientRect();
        const telRect = telInput.getBoundingClientRect();
        const btnRect = countryBtn.getBoundingClientRect();
        return {
          cardLeft: cardRect.left,
          cardRight: cardRect.right,
          nameRight: nameRect.right,
          telRight: telRect.right,
          btnLeft: btnRect.left,
        };
      });

      expect(metrics.nameRight, `width=${width} nameRight <= cardRight`).toBeLessThanOrEqual(metrics.cardRight + 0.5);
      expect(metrics.telRight, `width=${width} telRight <= cardRight`).toBeLessThanOrEqual(metrics.cardRight + 0.5);
      expect(metrics.btnLeft, `width=${width} btnLeft >= cardLeft`).toBeGreaterThanOrEqual(metrics.cardLeft - 0.5);

      // Abrir selector de país y comprobar que el Popover abre completo dentro del viewport
      await page.getByRole("button", { name: "Seleccionar país" }).click();
      const searchCountry = page.locator('input[placeholder*="Buscar país"]');
      await expect(searchCountry).toBeVisible({ timeout: 5000 });
      const popRect = await searchCountry.evaluate((el) => {
        const pop = el.closest('[data-radix-popper-content-wrapper]') || el.parentElement;
        const r = pop!.getBoundingClientRect();
        return { left: r.left, right: r.right, height: r.height };
      });
      expect(popRect.right, `width=${width} popover right <= viewport`).toBeLessThanOrEqual(width + 1);
      expect(popRect.height, `width=${width} popover height > 100`).toBeGreaterThan(100);
      await page.keyboard.press("Escape");
    }
  });
});
