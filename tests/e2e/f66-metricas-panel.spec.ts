import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f662";
const STORE_ID = "00000000-0000-4000-8000-00000000f663";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f66-pr2";

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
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
  const d = parts.find((p) => p.type === "day")?.value || "11";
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
      email: "zz-audit-f66pr2@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F66 Metricas" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f66pr2",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f66pr2@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F66 Metricas" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeBaseStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f66pr2",
    name: "Tienda Demo Métricas",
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
    whatsapp_clicks: 124,
    views: 842,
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
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "Ropa", icon: "tag", sort_order: 0 }],
    products: [
      {
        id: "prod-1",
        store_id: STORE_ID,
        category_id: "cat-1",
        name: "Vestido Lino Verano",
        price: 89.9,
        image: "/images/sin-foto.svg",
        images: ["/images/sin-foto.svg"],
        available: true,
        visible: true,
      },
      {
        id: "prod-2",
        store_id: STORE_ID,
        category_id: "cat-1",
        name: "Blusa Seda Perla",
        price: 65.0,
        image: "/images/sin-foto.svg",
        images: ["/images/sin-foto.svg"],
        available: true,
        visible: true,
      },
    ],
    ...overrides,
  };
}

interface MockOpts {
  storeOverrides?: Record<string, any>;
  emptyMetrics?: boolean;
  onMetricsTableHit?: (table: string) => void;
}

async function setupMetricsMocks(page: Page, opts: MockOpts = {}) {
  const session = makeAuthSession();
  const storeData = makeBaseStore(opts.storeOverrides);
  const today = getLimaTodayKey();

  const dailyRows = opts.emptyMetrics
    ? []
    : [
        {
          metric_date: shiftDateKey(today, -35),
          store_views: 55,
          bio_views: 15,
          product_views: 40,
          add_to_cart: 10,
          whatsapp_clicks: 6,
          orders_sent: 2,
          orders_items: 4,
          orders_value: 180.0,
        },
        {
          metric_date: shiftDateKey(today, -10),
          store_views: 80,
          bio_views: 20,
          product_views: 55,
          add_to_cart: 14,
          whatsapp_clicks: 8,
          orders_sent: 3,
          orders_items: 5,
          orders_value: 240.0,
        },
        {
          metric_date: shiftDateKey(today, -3),
          store_views: 64,
          bio_views: 18,
          product_views: 48,
          add_to_cart: 15,
          whatsapp_clicks: 9,
          orders_sent: 3,
          orders_items: 6,
          orders_value: 279.8,
        },
        {
          metric_date: shiftDateKey(today, -1),
          store_views: 92,
          bio_views: 26,
          product_views: 74,
          add_to_cart: 22,
          whatsapp_clicks: 14,
          orders_sent: 5,
          orders_items: 9,
          orders_value: 445.5,
        },
        {
          metric_date: today,
          store_views: 44,
          bio_views: 12,
          product_views: 31,
          add_to_cart: 9,
          whatsapp_clicks: 6,
          orders_sent: 2,
          orders_items: 3,
          orders_value: 179.8,
        },
      ];

  const productRows = opts.emptyMetrics
    ? []
    : [
        { product_id: "prod-1", product_views: 98, add_to_cart: 24, whatsapp_clicks: 12 },
        { product_id: "prod-2", product_views: 55, add_to_cart: 22, whatsapp_clicks: 8 },
        { product_id: "prod-borrado", product_views: 300, add_to_cart: 99, whatsapp_clicks: 30 },
      ];

  const sourceRows = opts.emptyMetrics
    ? []
    : [
        { metric_date: today, source: "instagram", device: "celular", entry: "bio", visits: 110, bio_views: 56, whatsapp_clicks: 17 },
        { metric_date: today, source: "tiktok", device: "celular", entry: "catalogo", visits: 60, bio_views: 0, whatsapp_clicks: 8 },
        { metric_date: today, source: "directo", device: "pc", entry: "catalogo", visits: 30, bio_views: 0, whatsapp_clicks: 4 },
      ];

  const searchRows = opts.emptyMetrics
    ? []
    : [
        { metric_date: today, term: "sandalias doradas", searches: 7, zero_results: 7 },
        { metric_date: today, term: "vestido talla xl", searches: 4, zero_results: 3 },
      ];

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
      opts.onMetricsTableHit?.("store_metrics_daily");
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dailyRows) });
    }
    if (url.includes("/rest/v1/store_product_metrics_daily")) {
      opts.onMetricsTableHit?.("store_product_metrics_daily");
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(productRows) });
    }
    if (url.includes("/rest/v1/store_source_daily")) {
      opts.onMetricsTableHit?.("store_source_daily");
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sourceRows) });
    }
    if (url.includes("/rest/v1/store_search_daily")) {
      opts.onMetricsTableHit?.("store_search_daily");
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(searchRows) });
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

test.describe("F66 PR 2 · Página Métricas en el panel", () => {
  test("Plan Semilla: muestra candado, 0 llamadas a tablas de métricas y botón a /admin/plan", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const hits: string[] = [];
    const suffix = testInfo.project.name === "movil-android" ? "375px" : "1280px";

    await setupMetricsMocks(page, {
      storeOverrides: { plan: "semilla", plan_expires_at: null },
      onMetricsTableHit: (t) => hits.push(t),
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("metrics-locked-card")).toBeVisible();
    await expect(page.getByTestId("metrics-historical-bar")).toContainText("842 visitas");
    expect(hits).toEqual([]);

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, `semilla-${suffix}.png`),
      fullPage: true,
    });

    await page.getByTestId("metrics-locked-cta").click();
    await expect(page).toHaveURL(/\/admin\/plan/);
  });

  test("Plan Emprendedor: visitas y WhatsApp últimos 7 días + upsell Pro", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const hits: string[] = [];
    const suffix = testInfo.project.name === "movil-android" ? "375px" : "1280px";

    await setupMetricsMocks(page, {
      storeOverrides: { plan: "emprendedor", subscription_status: "active" },
      onMetricsTableHit: (t) => hits.push(t),
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views")).toContainText("200");
    await expect(page.getByTestId("kpi-whatsapp-clicks")).toContainText("29");
    await expect(page.getByTestId("metrics-emprendedor-upsell")).toBeVisible();
    await expect(page.getByTestId("period-tab-30d")).toHaveCount(0);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(Array.from(new Set(hits))).toEqual(["store_metrics_daily"]);

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, `emprendedor-${suffix}.png`),
      fullPage: true,
    });
  });

  test("Plan Pro: dashboard completo, cambio 7d/30d/Por mes, sin productos borrados y UTM", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";
    const suffix = isMobile ? "375px" : "1280px";

    await setupMetricsMocks(page, {
      storeOverrides: { plan: "pro", subscription_status: "active" },
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views")).toContainText("200");
    await expect(page.getByTestId("kpi-orders-value")).toContainText(
      "Carritos enviados (no confirma pago)",
    );
    await expect(page.getByTestId("metrics-funnel-card")).toBeVisible();
    await expect(page.getByTestId("metrics-sources-card")).toContainText("Instagram");
    await expect(page.getByTestId("metrics-devices-card")).toContainText("Celular");
    await expect(page.getByTestId("metrics-entries-card")).toContainText("Link en Bio");
    await expect(page.getByTestId("metrics-top-viewed-card")).toContainText("Vestido Lino Verano");
    await expect(page.getByTestId("metrics-top-viewed-card")).not.toContainText("prod-borrado");
    await expect(page.getByTestId("metrics-zero-searches-card")).toContainText("sandalias doradas");

    // Verificar sin desborde horizontal en móvil
    if (isMobile) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, `pro-${suffix}.png`),
      fullPage: true,
    });

    // Cambiar a "Por mes" y verificar selector de mes + gráfico mensual
    await page.getByTestId("period-tab-month").click();
    await expect(page.getByTestId("metrics-month-select")).toBeVisible();
    await expect(page.getByTestId("metrics-monthly-chart")).toBeVisible();

    // Abrir bloque opcional de enlaces por red y copiar enlace UTM Instagram
    await page.getByTestId("metrics-utm-links-toggle").click();
    await page.getByTestId("copy-utm-instagram").click();
    await expect(page.getByTestId("copy-utm-instagram")).toContainText("Copiado");
  });

  test("Prueba (trial) Pro vigente: ve dashboard completo + estado vacío claro si no hay datos", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const suffix = testInfo.project.name === "movil-android" ? "375px" : "1280px";
    const futureExpiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

    await setupMetricsMocks(page, {
      storeOverrides: {
        plan: "pro",
        subscription_status: "trial",
        plan_expires_at: futureExpiry,
      },
      emptyMetrics: true,
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("panel-hero-badge")).toContainText("Prueba Pro");
    await expect(page.getByTestId("metrics-empty-state")).toContainText(
      "Aún no hay datos: comparte tu enlace",
    );
    await expect(page.getByTestId("metrics-utm-share-block")).toBeVisible();

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, `trial-vacio-${suffix}.png`),
      fullPage: true,
    });
  });

  test("Navegación al menú Métricas desde lateral PC o sheet Más en celular", async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";
    await setupMetricsMocks(page, {
      storeOverrides: { plan: "pro", subscription_status: "active" },
    });

    await page.goto("/admin/dashboard");
    if (isMobile) {
      await page.getByRole("button", { name: "Más" }).click();
      await page.getByRole("link", { name: /Métricas/i }).click();
    } else {
      await page.getByRole("link", { name: "Métricas" }).click();
    }
    await expect(page).toHaveURL(/\/admin\/metricas/);
    await expect(page.getByTestId("panel-hero")).toContainText("Métricas de tu tienda");
  });
});
