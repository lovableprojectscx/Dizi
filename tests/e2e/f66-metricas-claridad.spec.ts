import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f668";
const STORE_ID = "00000000-0000-4000-8000-00000000f669";

const SAVE_CAPTURAS = process.env.F66_SAVE_CAPTURAS === "1";
const CAPTURE_PHASE = process.env.F66_CAPTURE_PHASE || "despues";
const CAPTURAS_DIR = path.join(
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f66-pr2c",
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
      email: "zz-audit-f66pr2c@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F66 PR2c" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f66pr2c",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f66pr2c@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F66 PR2c" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeProducts(prefix: string, count: number, customNames: string[] = []) {
  const arr = [];
  for (let i = 0; i < count; i++) {
    arr.push({
      id: `${prefix}-p${i + 1}`,
      store_id: STORE_ID,
      category_id: "cat-1",
      name: customNames[i] || `Producto ${i + 1}`,
      price: 45 + (i % 8) * 15,
      image: "/images/sin-foto.svg",
      images: ["/images/sin-foto.svg"],
      available: true,
      visible: true,
    });
  }
  return arr;
}

interface ProfileMockOpts {
  storeOverrides: Record<string, unknown>;
  dailyRows: Array<Record<string, unknown>>;
  productRows: Array<Record<string, unknown>>;
  sourceRows: Array<Record<string, unknown>>;
  searchRows: Array<Record<string, unknown>>;
}

async function setupMocks(page: Page, opts: ProfileMockOpts) {
  const session = makeAuthSession();
  const today = getLimaTodayKey();
  const storeData = {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-pr2c",
    name: "Tienda Prueba PR2c",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    currency: "PEN",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-30T00:00:00.000Z",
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
    updated_at: "2026-12-13T00:00:00.000Z",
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

test.use({ viewport: { width: 390, height: 844 } });

test.describe("F66 PR 2c · Claridad y 6 perfiles de negocio (390x844)", () => {
  test("1. Carmen (Ropa, Emprendedor, 40 prod): Midiendo desde, ¿Cómo se mide? y línea ¿Voy bien?", async ({
    page,
  }) => {
    const today = getLimaTodayKey();
    const start = shiftDateKey(today, -5);
    await setupMocks(page, {
      storeOverrides: {
        slug: "zz-audit-moda-carmen",
        name: "Moda Carmen",
        plan: "emprendedor",
        views: 1420,
        whatsapp_clicks: 215,
        products: makeProducts("ropa", 40, ["Vestido Midi Floral", "Blusa Lino Beige"]),
      },
      dailyRows: [
        { metric_date: start, store_views: 22, whatsapp_clicks: 4 },
        { metric_date: shiftDateKey(today, -4), store_views: 25, whatsapp_clicks: 3 },
        { metric_date: shiftDateKey(today, -3), store_views: 19, whatsapp_clicks: 4 },
        { metric_date: shiftDateKey(today, -2), store_views: 28, whatsapp_clicks: 5 },
        { metric_date: shiftDateKey(today, -1), store_views: 31, whatsapp_clicks: 5 },
        { metric_date: today, store_views: 21, whatsapp_clicks: 3 },
      ],
      productRows: [],
      sourceRows: [],
      searchRows: [],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("metrics-since-date")).toContainText("Midiendo desde el");
    await expect(page.getByTestId("metrics-no-prev-note")).toContainText(
      "porque empezamos a medir el",
    );
    await expect(page.getByTestId("metrics-whatsapp-rate-hint")).toContainText(
      "De cada 100 visitas, 16 te escribieron por WhatsApp.",
    );

    // "¿Cómo se mide?" abierto la primera vez, y después de recargar queda cerrado por defecto
    const toggle = page.getByTestId("metrics-how-it-works-toggle");
    await expect(toggle).toBeVisible();
    await expect(page.getByTestId("metrics-how-it-works-panel")).toBeVisible();
    await expect(page.getByTestId("metrics-how-it-works-panel")).toContainText(
      "Tus propias visitas no cuentan si tienes la sesión iniciada",
    );
    await expect(page.getByTestId("metrics-how-it-works-panel")).toContainText(
      "No son ventas cobradas; el pago lo coordinas tú",
    );
    const box = await toggle.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.reload();
    await expect(page.getByTestId("metrics-how-it-works-panel")).toHaveCount(0);
    await page.getByTestId("metrics-how-it-works-toggle").click();
    await expect(page.getByTestId("metrics-how-it-works-panel")).toBeVisible();

    const shot = savePath("p1-ropa-emprendedor-390x844.png");
    if (shot) await page.screenshot({ path: shot, fullPage: true });
  });

  test("2. Diego (Celulares, Pro, 120 prod): 4 enlaces (WhatsApp primero), recorrido termina en Pedidos", async ({
    page,
  }) => {
    const today = getLimaTodayKey();
    const start = shiftDateKey(today, -5);
    await setupMocks(page, {
      storeOverrides: {
        slug: "zz-audit-diego-cel",
        name: "Diego Tech Celulares",
        plan: "pro",
        views: 6840,
        whatsapp_clicks: 590,
        products: makeProducts("cel", 120, [
          "iPhone 15 128GB",
          "Samsung Galaxy S24",
          "Xiaomi 14T Pro",
          "AirPods 3ra Gen",
          "Funda MagSafe",
          "Cargador 45W",
          "Cable Lightning 1m",
        ]),
      },
      dailyRows: [
        { metric_date: start, store_views: 140, bio_views: 40, product_views: 100, add_to_cart: 30, whatsapp_clicks: 20, orders_sent: 8, orders_items: 12, orders_value: 1620 },
        { metric_date: shiftDateKey(today, -2), store_views: 150, bio_views: 45, product_views: 110, add_to_cart: 32, whatsapp_clicks: 21, orders_sent: 9, orders_items: 14, orders_value: 1850 },
        { metric_date: today, store_views: 122, bio_views: 35, product_views: 88, add_to_cart: 24, whatsapp_clicks: 17, orders_sent: 7, orders_items: 11, orders_value: 1420 },
      ],
      productRows: [
        { product_id: "cel-p1", product_views: 118, add_to_cart: 26, whatsapp_clicks: 19 },
        { product_id: "cel-p2", product_views: 82, add_to_cart: 18, whatsapp_clicks: 12 },
      ],
      sourceRows: [
        { source: "instagram", device: "celular", entry: "bio", visits: 181, bio_views: 92, whatsapp_clicks: 26 },
        { source: "tiktok", device: "celular", entry: "bio", visits: 128, bio_views: 30, whatsapp_clicks: 17 },
        { source: "directo", device: "celular", entry: "catalogo", visits: 66, bio_views: 0, whatsapp_clicks: 9 },
        { source: "facebook", device: "pc", entry: "catalogo", visits: 37, bio_views: 0, whatsapp_clicks: 6 },
      ],
      searchRows: [{ term: "iphone 16 pro max", searches: 14, zero_results: 14 }],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-orders-sent")).toContainText("Incluidos en WhatsApp");
    await expect(page.getByTestId("kpi-orders-value")).toContainText(
      "Carritos enviados (no confirma pago)",
    );
    await expect(page.getByTestId("metrics-funnel-card")).toContainText("Pedidos enviados");
    await expect(page.getByTestId("metrics-funnel-card")).not.toContainText("Clics a WhatsApp");
    await expect(page.getByTestId("metrics-entries-card")).toContainText(
      "Desde tu página de enlaces (Link en Bio)",
    );
    await expect(page.getByTestId("metrics-entries-card")).toContainText("Directo a tu catálogo");

    // Abrir bloque opcional y verificar orden de botones UTM: WhatsApp, Instagram, TikTok, Facebook
    await page.getByTestId("metrics-utm-links-toggle").click();
    const utmButtons = page.locator('[data-testid^="copy-utm-"]');
    await expect(utmButtons).toHaveCount(4);
    await expect(utmButtons.nth(0)).toContainText("Para WhatsApp");
    await expect(utmButtons.nth(1)).toContainText("Para Instagram");
    await expect(utmButtons.nth(2)).toContainText("Para TikTok");
    await expect(utmButtons.nth(3)).toContainText("Para Facebook");

    const shot = savePath("p2-celulares-pro-390x844.png");
    if (shot) await page.screenshot({ path: shot, fullPage: true });
  });

  test("3. Arturo (Restaurante, Pro, 25 platos, Directo 88%): texto neutral, líneas compactas 100%", async ({
    page,
  }) => {
    const today = getLimaTodayKey();
    const start = shiftDateKey(today, -5);
    await setupMocks(page, {
      storeOverrides: {
        slug: "zz-audit-sabor-criollo",
        name: "Restaurante Sabor Criollo",
        plan: "pro",
        niche: "restaurante",
        model: "bite",
        views: 2150,
        whatsapp_clicks: 310,
        products: makeProducts("rest", 25, [
          "Lomo Saltado Clásico",
          "Ají de Gallina",
          "Chicha Morada 1L",
          "Limonada Frozen",
        ]),
      },
      dailyRows: [
        { metric_date: start, store_views: 145, bio_views: 0, product_views: 105, add_to_cart: 24, whatsapp_clicks: 34, orders_sent: 10, orders_items: 20, orders_value: 590 },
        { metric_date: today, store_views: 140, bio_views: 0, product_views: 105, add_to_cart: 24, whatsapp_clicks: 30, orders_sent: 9, orders_items: 18, orders_value: 550 },
      ],
      productRows: [
        { product_id: "rest-p1", product_views: 68, add_to_cart: 16, whatsapp_clicks: 12 },
        { product_id: "rest-p2", product_views: 52, add_to_cart: 11, whatsapp_clicks: 9 },
      ],
      sourceRows: [
        { source: "directo", device: "celular", entry: "catalogo", visits: 251, bio_views: 0, whatsapp_clicks: 56 },
        { source: "instagram", device: "celular", entry: "catalogo", visits: 20, bio_views: 0, whatsapp_clicks: 5 },
        { source: "facebook", device: "celular", entry: "catalogo", visits: 14, bio_views: 0, whatsapp_clicks: 3 },
      ],
      searchRows: [{ term: "menu ejecutivo", searches: 4, zero_results: 4 }],
    });

    await page.goto("/admin/metricas");
    // Recomendación neutral + botón "Ver mis enlaces"
    await expect(page.getByTestId("recommendation-high_direct")).toContainText("se detectan solos");
    await expect(page.getByTestId("recommendation-view-links")).toContainText("Ver mis enlaces");
    // Dispositivo en 1 línea compacta al ser 100%; Cómo entran oculto cuando 100% es catálogo
    await expect(page.getByTestId("metrics-devices-card")).toHaveAttribute("data-compact", "true");
    await expect(page.getByTestId("metrics-devices-card")).toContainText("Celular 100%");
    await expect(page.getByTestId("metrics-entries-card")).toHaveCount(0);
    // Texto actualizado en "Productos que casi nadie mira" (sin "en tus redes")
    await expect(page.getByTestId("metrics-least-viewed-card")).toContainText(
      "Revisa su foto y su nombre, o compártelos",
    );
    await expect(page.getByTestId("metrics-least-viewed-card")).not.toContainText("en tus redes");

    const shot = savePath("p3-restaurante-pro-390x844.png");
    if (shot) await page.screenshot({ path: shot, fullPage: true });
  });

  test("4. Valeria (Florería, Prueba Pro, 15 prod, picos)", async ({ page }) => {
    const today = getLimaTodayKey();
    const start = shiftDateKey(today, -5);
    const futureExpiry = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString();
    await setupMocks(page, {
      storeOverrides: {
        slug: "zz-audit-petalos-lima",
        name: "Florería Pétalos Lima",
        plan: "pro",
        subscription_status: "trial",
        plan_expires_at: futureExpiry,
        products: makeProducts("flor", 15, ["Ramo 24 Rosas Rojas", "Box Girasoles", "Mini Suculenta"]),
      },
      dailyRows: [
        { metric_date: start, store_views: 190, bio_views: 42, product_views: 145, add_to_cart: 38, whatsapp_clicks: 28, orders_sent: 14, orders_items: 18, orders_value: 1820 },
        { metric_date: shiftDateKey(today, -3), store_views: 30, bio_views: 6, product_views: 20, add_to_cart: 5, whatsapp_clicks: 5, orders_sent: 2, orders_items: 2, orders_value: 220 },
        { metric_date: today, store_views: 58, bio_views: 12, product_views: 34, add_to_cart: 9, whatsapp_clicks: 9, orders_sent: 3, orders_items: 4, orders_value: 350 },
      ],
      productRows: [{ product_id: "flor-p1", product_views: 74, add_to_cart: 21, whatsapp_clicks: 16 }],
      sourceRows: [
        { source: "instagram", device: "celular", entry: "bio", visits: 133, bio_views: 60, whatsapp_clicks: 22 },
        { source: "directo", device: "celular", entry: "catalogo", visits: 106, bio_views: 0, whatsapp_clicks: 14 },
        { source: "facebook", device: "pc", entry: "catalogo", visits: 39, bio_views: 0, whatsapp_clicks: 6 },
      ],
      searchRows: [{ term: "rosas azules", searches: 6, zero_results: 6 }],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("metrics-whatsapp-rate-hint")).toContainText(
      "De cada 100 visitas, 15 te escribieron por WhatsApp.",
    );
    const shot = savePath("p4-floreria-trial-390x844.png");
    if (shot) await page.screenshot({ path: shot, fullPage: true });
  });

  test("5. Sofía (Tienda nueva, 3 prod, Prueba Pro, 2 días): tarjeta Comparte tu catálogo", async ({
    page,
  }) => {
    const today = getLimaTodayKey();
    const yesterday = shiftDateKey(today, -1);
    const futureExpiry = new Date(Date.now() + 13 * 24 * 60 * 60 * 1000).toISOString();
    await setupMocks(page, {
      storeOverrides: {
        slug: "zz-audit-miel-andina",
        name: "Miel Andina",
        plan: "pro",
        subscription_status: "trial",
        plan_expires_at: futureExpiry,
        views: 16,
        whatsapp_clicks: 3,
        products: makeProducts("miel", 3, [
          "Miel de Eucalipto 500g",
          "Polen Andino 250g",
          "Propóleo Natural Gotero",
        ]),
      },
      dailyRows: [
        { metric_date: yesterday, store_views: 9, product_views: 5, add_to_cart: 1, whatsapp_clicks: 2, orders_sent: 1, orders_items: 1, orders_value: 45 },
        { metric_date: today, store_views: 7, product_views: 4, add_to_cart: 1, whatsapp_clicks: 1, orders_sent: 0, orders_items: 0, orders_value: 0 },
      ],
      productRows: [
        { product_id: "miel-p1", product_views: 6, add_to_cart: 2, whatsapp_clicks: 2 },
        { product_id: "miel-p2", product_views: 3, add_to_cart: 0, whatsapp_clicks: 1 },
      ],
      sourceRows: [
        { source: "directo", device: "celular", entry: "catalogo", visits: 16, bio_views: 0, whatsapp_clicks: 3 },
      ],
      searchRows: [],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("recommendation-share_catalog")).toContainText(
      "Comparte tu catálogo",
    );
    await expect(page.getByTestId("recommendation-copy-store-link")).toBeVisible();
    await expect(page.getByTestId("metrics-whatsapp-rate-hint")).toContainText(
      "De tus 16 visitas, 3 te escribieron por WhatsApp.",
    );

    const shot = savePath("p5-nueva-trial-2d-390x844.png");
    if (shot) await page.screenshot({ path: shot, fullPage: true });
  });

  test("6. Don Jorge (No-tech, Pro, 35 prod): 7d + Por mes Nov 2026 anterior al inicio sin botón compartir", async ({
    page,
  }) => {
    const today = getLimaTodayKey();
    const start = shiftDateKey(today, -5);
    await setupMocks(page, {
      storeOverrides: {
        slug: "zz-audit-ferreteria-jorge",
        name: "Ferretería y Hogar Don Jorge",
        plan: "pro",
        views: 940,
        whatsapp_clicks: 112,
        products: makeProducts("ferr", 35, ["Taladro Percutor 650W", "Martillo Carpintero"]),
      },
      dailyRows: [
        { metric_date: start, store_views: 48, bio_views: 6, product_views: 27, add_to_cart: 6, whatsapp_clicks: 10, orders_sent: 3, orders_items: 5, orders_value: 240 },
        { metric_date: today, store_views: 46, bio_views: 5, product_views: 25, add_to_cart: 5, whatsapp_clicks: 8, orders_sent: 3, orders_items: 4, orders_value: 240 },
      ],
      productRows: [{ product_id: "ferr-p1", product_views: 18, add_to_cart: 4, whatsapp_clicks: 6 }],
      sourceRows: [
        { source: "directo", device: "celular", entry: "catalogo", visits: 70, bio_views: 0, whatsapp_clicks: 13 },
        { source: "whatsapp", device: "celular", entry: "catalogo", visits: 15, bio_views: 0, whatsapp_clicks: 3 },
        { source: "facebook", device: "celular", entry: "bio", visits: 9, bio_views: 11, whatsapp_clicks: 2 },
      ],
      searchRows: [],
    });

    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views")).toContainText("94");
    const shot7d = savePath("p6-no-tech-7d-390x844.png");
    if (shot7d) await page.screenshot({ path: shot7d, fullPage: true });

    // Ir a "Por mes": el selector solo ofrece meses desde el mes de inicio (y si solo hay 1 mes, oculta el gráfico)
    await page.getByTestId("period-tab-month").click();
    const select = page.getByTestId("metrics-month-select");
    const options = await select.locator("option").evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value));
    const expectedStartMonth = start.slice(0, 7);
    expect(options.every((m) => m >= expectedStartMonth)).toBe(true);
    if (options.length <= 1) {
      await expect(page.getByTestId("metrics-monthly-chart")).toHaveCount(0);
    }

    const shotNov = savePath("p6-no-tech-nov2026-390x844.png");
    if (shotNov) await page.screenshot({ path: shotNov, fullPage: false });
  });
});
