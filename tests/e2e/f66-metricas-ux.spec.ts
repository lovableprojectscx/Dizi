import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f668";
const STORE_ID = "00000000-0000-4000-8000-00000000f669";

const SAVE_CAPTURAS = process.env.F66_SAVE_CAPTURAS === "1";
const CAPTURE_PHASE = process.env.F66_CAPTURE_PHASE || "despues";
const CAPTURAS_DIR = path.join(
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f66-pr2b",
  CAPTURE_PHASE,
);

function savePath(filename: string): string | null {
  if (!SAVE_CAPTURAS) return null;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  return path.join(CAPTURAS_DIR, filename);
}

function getLimaTodayKey(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "12";
  const d = parts.find((p) => p.type === "day")?.value || "13";
  return `${y}-${m}-${d}`;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f66ux@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F66 UX" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f66ux",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f66ux@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F66 UX" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

interface ProfileMockOpts {
  storeOverrides: Record<string, any>;
  dailyRows: Array<Record<string, any>>;
  productRows: Array<Record<string, any>>;
  sourceRows: Array<Record<string, any>>;
  searchRows: Array<Record<string, any>>;
}

async function setupProfileMocks(page: Page, opts: ProfileMockOpts) {
  const session = makeAuthSession();
  const today = getLimaTodayKey();
  const storeData = {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f66ux",
    name: "Tienda Prueba UX",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    currency: "PEN",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "active",
    model: "grid",
    niche: "moda",
    brand_color: "#3F37C9",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#e0e7ff",
    border_radius: "12px",
    img_shape: "rounded",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: null,
    banners: [],
    banner_title: "",
    banner_tagline: "",
    banner_bottom_tag: "",
    banner_style: "framed",
    active: true,
    is_published: true,
    created_at: "2026-09-15T15:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    whatsapp_clicks: 186,
    views: 1248,
    show_featured: true,
    show_discount_pct: false,
    wholesale_enabled: false,
    promo_bar_enabled: false,
    promo_bar_text: "",
    promo_bar_action_type: "none",
    promo_bar_action_value: "",
    promo_bar_is_marquee: false,
    show_dizi_branding: false,
    onboarding_completed: true,
    libro_reclamaciones_activo: false,
    bio_links_enabled: true,
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "General", icon: "tag", sort_order: 0 }],
    products: [],
    ...opts.storeOverrides,
  };

  await page.addInitScript(
    ({ sess, host, storeId, todayKey }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_semilla_notice_dismissed_v1", "1");
      localStorage.setItem(`dizi_bono_navideno_seen_${storeId}`, todayKey);
    },
    { sess: session, host: SUPA_HOST, storeId: STORE_ID, todayKey: today },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes("/auth/v1/user")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
    }
    if (url.includes("/auth/v1/token")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
    }
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: false },
          { key: "pausa_desde", value: null },
          { key: "semilla_fin", value: "2026-12-25T23:59:59-05:00" },
        ]),
      });
    }
    if (url.includes("/rest/v1/stores") && method === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([storeData]) });
    }
    if (url.includes("/rest/v1/store_metrics_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(opts.dailyRows) });
    }
    if (url.includes("/rest/v1/store_product_metrics_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(opts.productRows) });
    }
    if (url.includes("/rest/v1/store_source_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(opts.sourceRows) });
    }
    if (url.includes("/rest/v1/store_search_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(opts.searchRows) });
    }

    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  await page.route("**/api/time", async (route) => {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: new Date().toISOString() }),
    });
  });
}

function buildKevinDailyRows(today: string) {
  const [y, m] = today.split("-").map(Number);
  const prevDt = new Date(Date.UTC(y, m - 2, 1));
  const prevY = prevDt.getUTCFullYear();
  const prevM = prevDt.getUTCMonth() + 1;
  const prevPrefix = `${prevY}-${String(prevM).padStart(2, "0")}`;
  const currPrefix = `${y}-${String(m).padStart(2, "0")}`;

  // Previous month: days 1..5 have moderate traffic (200 visits total), days 15..25 have heavy traffic (700 visits)
  // Current month: days 1..today have 377 visits (so vs same days 1..D of prev month it is +88%, whereas vs FULL prev month it would be -58%!)
  return [
    {
      metric_date: `${prevPrefix}-02`,
      store_views: 110,
      bio_views: 25,
      product_views: 70,
      add_to_cart: 18,
      whatsapp_clicks: 15,
      orders_sent: 7,
      orders_items: 12,
      orders_value: 920.0,
    },
    {
      metric_date: `${prevPrefix}-04`,
      store_views: 90,
      bio_views: 20,
      product_views: 55,
      add_to_cart: 14,
      whatsapp_clicks: 12,
      orders_sent: 5,
      orders_items: 8,
      orders_value: 740.0,
    },
    {
      metric_date: `${prevPrefix}-20`,
      store_views: 400,
      bio_views: 80,
      product_views: 260,
      add_to_cart: 70,
      whatsapp_clicks: 50,
      orders_sent: 24,
      orders_items: 40,
      orders_value: 3100.0,
    },
    {
      metric_date: `${prevPrefix}-25`,
      store_views: 300,
      bio_views: 60,
      product_views: 190,
      add_to_cart: 52,
      whatsapp_clicks: 38,
      orders_sent: 18,
      orders_items: 30,
      orders_value: 2400.0,
    },
    // Previous 7d window (within current month or crossing)
    {
      metric_date: shiftDateKey(today, -9),
      store_views: 292,
      bio_views: 64,
      product_views: 185,
      add_to_cart: 44,
      whatsapp_clicks: 42,
      orders_sent: 20,
      orders_items: 32,
      orders_value: 2810.0,
    },
    // Current 7d window: 377 visits, 54 WA, 26 orders, S/ 3,523.00
    {
      metric_date: shiftDateKey(today, -4),
      store_views: 112,
      bio_views: 28,
      product_views: 84,
      add_to_cart: 21,
      whatsapp_clicks: 16,
      orders_sent: 8,
      orders_items: 14,
      orders_value: 1123.0,
    },
    {
      metric_date: shiftDateKey(today, -2),
      store_views: 145,
      bio_views: 36,
      product_views: 110,
      add_to_cart: 29,
      whatsapp_clicks: 22,
      orders_sent: 11,
      orders_items: 18,
      orders_value: 1480.0,
    },
    {
      metric_date: today,
      store_views: 120,
      bio_views: 30,
      product_views: 92,
      add_to_cart: 24,
      whatsapp_clicks: 16,
      orders_sent: 7,
      orders_items: 11,
      orders_value: 920.0,
    },
  ].filter((row, idx, arr) => arr.findIndex((r) => r.metric_date === row.metric_date) === idx && row.metric_date <= `${currPrefix}-31`);
}

test.use({ viewport: { width: 390, height: 844 } });

test.describe("F66 PR 2b · Capturas y verificación UX 390x844", () => {
  test("Perfil A: Rosa (Emprendedor)", async ({ page }) => {
    const today = getLimaTodayKey();
    await setupProfileMocks(page, {
      storeOverrides: {
        name: "Moda Rosa",
        slug: "zz-audit-rosa",
        plan: "emprendedor",
        subscription_status: "active",
        views: 1248,
        whatsapp_clicks: 186,
      },
      dailyRows: [
        { metric_date: shiftDateKey(today, -10), store_views: 121, whatsapp_clicks: 17 },
        { metric_date: shiftDateKey(today, -3), store_views: 68, whatsapp_clicks: 10 },
        { metric_date: today, store_views: 70, whatsapp_clicks: 10 },
      ],
      productRows: [],
      sourceRows: [],
      searchRows: [],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views")).toContainText("138");
    await expect(page.getByTestId("kpi-store-views")).toContainText(
      "+17 más que la semana pasada (+14%)",
    );
    await expect(page.getByTestId("metrics-emprendedor-upsell")).toContainText("S/ 39.90/mes");
    await expect(page.getByTestId("metrics-emprendedor-upsell")).toContainText(
      "recorrido de tus clientes",
    );
    await expect(page.getByTestId("metrics-emprendedor-upsell")).not.toContainText("embudo");
    await expect(page.getByTestId("metrics-simple-share-block")).toContainText(
      "Copiar enlace de mi tienda",
    );
    await expect(page.getByTestId("metrics-simple-share-block")).toContainText(
      "En Plan Pro verás de qué red llega cada cliente",
    );
    await expect(page.getByTestId("metrics-utm-share-block")).toHaveCount(0);
    await expect(page.getByTestId("metrics-historical-bar")).toContainText("1,248 visitas");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    const shot = savePath("rosa-emprendedor-390x844.png");
    if (shot) await page.screenshot({ path: shot, fullPage: true });
  });

  test("Perfil B: Kevin (Pro — 7 días y Por mes)", async ({ page }) => {
    const today = getLimaTodayKey();
    await setupProfileMocks(page, {
      storeOverrides: {
        name: "Kevin Celulares",
        slug: "zz-audit-kevin",
        plan: "pro",
        subscription_status: "active",
        views: 4320,
        whatsapp_clicks: 512,
        products: [
          { id: "k-1", store_id: STORE_ID, category_id: "cat-1", name: "iPhone 15 128GB", price: 3299, image: "/images/sin-foto.svg", images: ["/images/sin-foto.svg"], available: true, visible: true },
          { id: "k-2", store_id: STORE_ID, category_id: "cat-1", name: "Samsung A55", price: 1499, image: "/images/sin-foto.svg", images: ["/images/sin-foto.svg"], available: true, visible: true },
          { id: "k-3", store_id: STORE_ID, category_id: "cat-1", name: "Funda MagSafe", price: 49, image: "/images/sin-foto.svg", images: ["/images/sin-foto.svg"], available: true, visible: true },
          { id: "k-4", store_id: STORE_ID, category_id: "cat-1", name: "Cable USB-C 2m", price: 29, image: "/images/sin-foto.svg", images: ["/images/sin-foto.svg"], available: true, visible: true },
          { id: "k-5", store_id: STORE_ID, category_id: "cat-1", name: "Vidrio Templado 9H", price: 19, image: "/images/sin-foto.svg", images: ["/images/sin-foto.svg"], available: true, visible: true },
          { id: "k-hidden", store_id: STORE_ID, category_id: "cat-1", name: "Producto Oculto", price: 10, image: "/images/sin-foto.svg", images: ["/images/sin-foto.svg"], available: true, visible: false },
        ],
      },
      dailyRows: buildKevinDailyRows(today),
      productRows: [
        { product_id: "k-1", product_views: 148, add_to_cart: 32, whatsapp_clicks: 18 },
        { product_id: "k-2", product_views: 86, add_to_cart: 19, whatsapp_clicks: 11 },
        { product_id: "k-3", product_views: 34, add_to_cart: 12, whatsapp_clicks: 4 },
        { product_id: "k-4", product_views: 18, add_to_cart: 5, whatsapp_clicks: 2 },
      ],
      sourceRows: [
        { metric_date: today, source: "directo", device: "celular", entry: "catalogo", visits: 170, bio_views: 0, whatsapp_clicks: 22 },
        { metric_date: today, source: "instagram", device: "celular", entry: "bio", visits: 105, bio_views: 52, whatsapp_clicks: 16 },
        { metric_date: today, source: "tiktok", device: "celular", entry: "catalogo", visits: 64, bio_views: 0, whatsapp_clicks: 10 },
        { metric_date: today, source: "facebook", device: "pc", entry: "catalogo", visits: 38, bio_views: 0, whatsapp_clicks: 6 },
      ],
      searchRows: [
        { metric_date: today, term: "xiaomi redmi 14", searches: 11, zero_results: 11 },
        { metric_date: today, term: "airpods pro", searches: 8, zero_results: 8 },
        { metric_date: today, term: "cargador tipo c", searches: 4, zero_results: 4 },
      ],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views")).toContainText("377");
    await expect(page.getByTestId("kpi-orders-value-value")).toContainText("S/ 3,523.00");

    // Verificar que "S/ 3,523.00" queda en UNA sola línea en 390px
    const moneyRects = await page.getByTestId("kpi-orders-value-value").evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length;
    });
    expect(moneyRects).toBe(1);

    // Bloque "Qué te conviene hacer hoy" (ambas reglas)
    await expect(page.getByTestId("metrics-today-actions")).toBeVisible();
    await expect(page.getByTestId("recommendation-zero_searches")).toContainText(
      "11 personas buscaron «xiaomi redmi 14» y no lo encontraron",
    );
    await expect(page.getByTestId("recommendation-upload-product")).toHaveAttribute(
      "href",
      "/admin/productos",
    );
    await expect(page.getByTestId("recommendation-high_direct")).toContainText(
      "Ver mis enlaces",
    );

    // Productos que casi nadie mira (incluye 0 vistas, excluye oculto y NO repite los del top)
    await expect(page.getByTestId("metrics-least-viewed-card")).toContainText("Vidrio Templado 9H");
    await expect(page.getByTestId("metrics-least-viewed-card")).toContainText("0 vistas");
    await expect(page.getByTestId("metrics-least-viewed-card")).not.toContainText("Producto Oculto");
    await expect(page.getByTestId("metrics-least-viewed-card")).not.toContainText("iPhone 15 128GB");
    await expect(page.getByTestId("metrics-least-viewed-card")).not.toContainText("Samsung A55");
    await expect(page.getByTestId("metrics-least-viewed-card")).not.toContainText("Funda MagSafe");
    await expect(page.getByTestId("metrics-least-viewed-card")).not.toContainText("Cable USB-C 2m");

    // Explicación bajo "De dónde vienen" + bloque opcional de enlaces por red
    await expect(page.getByTestId("metrics-sources-card")).toContainText(
      "Directo = abrieron tu enlace normal",
    );
    await expect(page.getByTestId("sources-go-to-links")).toBeVisible();
    await page.getByTestId("metrics-utm-links-toggle").click();
    await expect(page.getByTestId("metrics-utm-share-block")).toContainText("Para WhatsApp");
    await expect(page.getByTestId("metrics-utm-share-block")).toContainText("Para Instagram");
    await expect(page.getByTestId("metrics-utm-share-block")).toContainText("Para TikTok");
    await expect(page.getByTestId("metrics-utm-share-block")).toContainText("Para Facebook");
    await expect(page.getByTestId("metrics-utm-share-block")).not.toContainText("?utm_source=");

    // Sin desborde horizontal en 390px
    const overflow7d = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow7d).toBe(false);

    const shot7d = savePath("kevin-pro-7d-390x844.png");
    if (shot7d) await page.screenshot({ path: shot7d, fullPage: true });

    // Cambiar a "Por mes" -> mes en curso compara 1..D vs 1..D ("vs mismos días del mes anterior")
    await page.getByTestId("period-tab-month").click();
    await expect(page.getByTestId("metrics-monthly-chart")).toBeVisible();
    await expect(page.getByTestId("kpi-store-views")).toContainText(
      "vs mismos días del mes anterior",
    );
    const shotMonth = savePath("kevin-pro-mes-390x844.png");
    if (shotMonth) await page.screenshot({ path: shotMonth, fullPage: true });
  });

  test("Perfil C1: Marta (Prueba Pro — vacío)", async ({ page }) => {
    const futureExpiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    await setupProfileMocks(page, {
      storeOverrides: {
        name: "Detalles Marta",
        slug: "zz-audit-marta",
        plan: "pro",
        subscription_status: "trial",
        plan_expires_at: futureExpiry,
        views: 0,
        whatsapp_clicks: 0,
      },
      dailyRows: [],
      productRows: [],
      sourceRows: [],
      searchRows: [],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("period-tab-7d")).toBeVisible();
    await expect(page.getByTestId("metrics-empty-state")).toBeVisible();
    await expect(page.getByTestId("empty-copy-store-link")).toContainText(
      "Copiar enlace de mi tienda",
    );
    await page.getByTestId("metrics-utm-links-toggle").click();
    await expect(page.getByTestId("metrics-utm-share-block")).toContainText("Para Instagram");
    await expect(page.getByTestId("metrics-utm-share-block")).not.toContainText("?utm_source=");
    // Tarjetas, gráficos y bloques en 0 ocultos
    await expect(page.getByTestId("kpi-store-views")).toHaveCount(0);
    await expect(page.getByTestId("metrics-daily-chart")).toHaveCount(0);
    await expect(page.getByTestId("metrics-funnel-card")).toHaveCount(0);
    await expect(page.getByTestId("metrics-today-actions")).toHaveCount(0);

    const shot = savePath("marta-vacio-390x844.png");
    if (shot) await page.screenshot({ path: shot, fullPage: true });
  });

  test("Perfil C2: Marta (Prueba Pro — primeros datos)", async ({ page }) => {
    const today = getLimaTodayKey();
    const futureExpiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    await setupProfileMocks(page, {
      storeOverrides: {
        name: "Detalles Marta",
        slug: "zz-audit-marta",
        plan: "pro",
        subscription_status: "trial",
        plan_expires_at: futureExpiry,
        views: 18,
        whatsapp_clicks: 3,
        products: [
          { id: "m-1", store_id: STORE_ID, category_id: "cat-1", name: "Taza Personalizada", price: 35, image: "/images/sin-foto.svg", images: ["/images/sin-foto.svg"], available: true, visible: true },
          { id: "m-2", store_id: STORE_ID, category_id: "cat-1", name: "Caja Sorpresa", price: 65, image: "/images/sin-foto.svg", images: ["/images/sin-foto.svg"], available: true, visible: true },
        ],
      },
      dailyRows: [
        { metric_date: shiftDateKey(today, -1), store_views: 10, product_views: 8, add_to_cart: 2, whatsapp_clicks: 2, orders_sent: 1, orders_items: 1, orders_value: 35.0 },
        { metric_date: today, store_views: 8, product_views: 5, add_to_cart: 1, whatsapp_clicks: 1, orders_sent: 0, orders_items: 0, orders_value: 0 },
      ],
      productRows: [
        { product_id: "m-1", product_views: 13, add_to_cart: 3, whatsapp_clicks: 3 },
      ],
      sourceRows: [
        { metric_date: today, source: "directo", device: "celular", entry: "catalogo", visits: 18, bio_views: 0, whatsapp_clicks: 3 },
      ],
      searchRows: [],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views")).toContainText("18");
    // Una sola nota arriba y NO repetida en cada tarjeta
    await expect(page.getByTestId("metrics-no-prev-note")).toBeVisible();
    await expect(page.getByTestId("kpi-store-views")).not.toContainText("Sin datos");
    await expect(page.getByTestId("kpi-whatsapp-clicks")).not.toContainText("Sin datos");
    // Tienda con < 20 visitas y 0 búsquedas sin resultados -> muestra tarjeta "Comparte tu catálogo"
    await expect(page.getByTestId("metrics-today-actions")).toBeVisible();
    await expect(page.getByTestId("recommendation-share_catalog")).toContainText(
      "Comparte tu catálogo",
    );
    // Caja Sorpresa (0 vistas) aparece en "Productos que casi nadie mira" sin repetir Taza Personalizada
    await expect(page.getByTestId("metrics-least-viewed-card")).toContainText("Caja Sorpresa");
    await expect(page.getByTestId("metrics-least-viewed-card")).toContainText("0 vistas");
    await expect(page.getByTestId("metrics-least-viewed-card")).not.toContainText("Taza Personalizada");

    const shot = savePath("marta-datos-390x844.png");
    if (shot) await page.screenshot({ path: shot, fullPage: true });
  });
});
