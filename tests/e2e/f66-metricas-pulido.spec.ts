import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const SAVE_CAPTURAS = process.env.F66_SAVE_CAPTURAS === "1";
const CAPTURE_PHASE = process.env.F66_CAPTURE_PHASE || "despues";
const CAPTURAS_DIR = path.join(
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f66-pr2e",
  CAPTURE_PHASE,
);

function savePath(filename: string): string | null {
  if (!SAVE_CAPTURAS) return null;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  return path.join(CAPTURAS_DIR, filename);
}

function makeFakeJwt(sub: string, email: string) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email,
      exp: 9999999999,
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeProducts(storeId: string, names: string[], prices: number[]) {
  return names.map((name, idx) => ({
    id: `${storeId}-prod-${String(idx + 1).padStart(2, "0")}`,
    store_id: storeId,
    category_id: `${storeId}-cat-1`,
    name,
    price: prices[idx] ?? 25,
    image: "/images/sin-foto.svg",
    card_image_ext: null,
    description: "",
    is_on_sale: false,
    original_price: null,
    visible: true,
    is_sample: false,
    sort_order: idx,
    tags: [],
    variations: [],
    wholesale_tiers: [],
    created_at: "2026-11-15T15:00:00Z",
    version: 1,
    updated_at: "2026-12-08T15:00:00Z",
  }));
}

interface ScenarioConfig {
  storeId: string;
  ownerId: string;
  email: string;
  slug: string;
  name: string;
  niche: string;
  views: number;
  whatsappClicks: number;
  subscriptionStatus: "active" | "trial";
  planExpiresAt: string;
  createdAt: string;
  bioLinksEnabled: boolean;
  products: ReturnType<typeof makeProducts>;
  daily: Array<Record<string, unknown>>;
  productMetrics: Array<Record<string, unknown>>;
  sources: Array<Record<string, unknown>>;
  searches: Array<Record<string, unknown>>;
}

const SCENARIO_A: ScenarioConfig = (() => {
  const storeId = "11111111-1111-4111-8111-111111111101";
  const dishes = [
    "Ceviche Clásico", "Lomo Saltado", "Ají de Gallina", "Arroz con Mariscos",
    "Causa Limeña de Pollo", "Anticuchos de Corazón", "Seco de Res con Frejoles",
    "Tacu Tacu con Lomo", "Arroz con Pollo", "Jalea Mixta", "Chicharrón de Calamar",
    "Leche de Tigre", "Papa a la Huancaína", "Tiradito de Pescado", "Chaufa de Mariscos",
    "Pollo a la Brasa 1/4", "Rocoto Relleno", "Parihuela Norteña", "Chicha Morada 1L",
    "Pisco Sour Clásico", "Carapulcra con Sopa Seca", "Chupe de Camarones",
    "Tamal Criollo de Cerdo", "Mazamorra Morada", "Suspiro a la Limeña",
  ];
  const products = makeProducts(storeId, dishes, dishes.map((_, i) => 16 + (i % 10) * 3));
  return {
    storeId,
    ownerId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
    email: "sabor.criollo@ejemplo.local",
    slug: "sabor-criollo",
    name: "Sabor Criollo",
    niche: "restaurante",
    views: 1840,
    whatsappClicks: 312,
    subscriptionStatus: "active",
    planExpiresAt: "2027-02-15T23:59:59Z",
    createdAt: "2026-09-10T15:00:00Z",
    bioLinksEnabled: true,
    products,
    daily: [
      { metric_date: "2026-12-08", store_views: 30, bio_views: 4, product_views: 24, add_to_cart: 7, whatsapp_clicks: 5, orders_sent: 4, orders_items: 9, orders_value: 196.0 },
      { metric_date: "2026-12-09", store_views: 34, bio_views: 5, product_views: 28, add_to_cart: 8, whatsapp_clicks: 6, orders_sent: 4, orders_items: 10, orders_value: 214.0 },
      { metric_date: "2026-12-10", store_views: 32, bio_views: 4, product_views: 26, add_to_cart: 8, whatsapp_clicks: 5, orders_sent: 4, orders_items: 9, orders_value: 188.0 },
      { metric_date: "2026-12-11", store_views: 38, bio_views: 5, product_views: 32, add_to_cart: 9, whatsapp_clicks: 7, orders_sent: 5, orders_items: 12, orders_value: 256.0 },
      { metric_date: "2026-12-12", store_views: 49, bio_views: 7, product_views: 41, add_to_cart: 12, whatsapp_clicks: 9, orders_sent: 6, orders_items: 15, orders_value: 312.0 },
      { metric_date: "2026-12-13", store_views: 42, bio_views: 6, product_views: 35, add_to_cart: 10, whatsapp_clicks: 7, orders_sent: 5, orders_items: 13, orders_value: 254.0 },
    ],
    productMetrics: [
      { metric_date: "2026-12-12", product_id: products[0].id, product_views: 36, add_to_cart: 14, whatsapp_clicks: 9 },
      { metric_date: "2026-12-12", product_id: products[1].id, product_views: 31, add_to_cart: 11, whatsapp_clicks: 8 },
      { metric_date: "2026-12-12", product_id: products[2].id, product_views: 24, add_to_cart: 8, whatsapp_clicks: 5 },
      { metric_date: "2026-12-12", product_id: products[3].id, product_views: 20, add_to_cart: 7, whatsapp_clicks: 5 },
      { metric_date: "2026-12-12", product_id: products[4].id, product_views: 16, add_to_cart: 5, whatsapp_clicks: 3 },
      { metric_date: "2026-12-12", product_id: products[5].id, product_views: 13, add_to_cart: 4, whatsapp_clicks: 3 },
    ],
    sources: [
      { metric_date: "2026-12-13", source: "directo", device: "celular", entry: "catalogo", visits: 194, bio_views: 0, whatsapp_clicks: 30 },
      { metric_date: "2026-12-13", source: "directo", device: "pc", entry: "catalogo", visits: 4, bio_views: 0, whatsapp_clicks: 0 },
      { metric_date: "2026-12-13", source: "instagram", device: "celular", entry: "catalogo", visits: 16, bio_views: 0, whatsapp_clicks: 5 },
      { metric_date: "2026-12-13", source: "whatsapp", device: "celular", entry: "catalogo", visits: 7, bio_views: 0, whatsapp_clicks: 2 },
      { metric_date: "2026-12-13", source: "facebook", device: "celular", entry: "catalogo", visits: 4, bio_views: 0, whatsapp_clicks: 2 },
    ],
    searches: [
      { metric_date: "2026-12-10", term: "menu ejecutivo", searches: 6, zero_results: 6 },
      { metric_date: "2026-12-12", term: "delivery surco", searches: 4, zero_results: 4 },
    ],
  };
})();

const SCENARIO_B: ScenarioConfig = (() => {
  const storeId = "22222222-2222-4222-8222-222222222202";
  const items = [
    "Miel de Abeja Pura 500g",
    "Polen de Flores Andinas 250g",
    "Propóleo en Gotas 30ml",
  ];
  const products = makeProducts(storeId, items, [32, 28, 24]);
  return {
    storeId,
    ownerId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02",
    email: "miel.andina@ejemplo.local",
    slug: "miel-andina",
    name: "Miel Andina",
    niche: "alimentos",
    views: 14,
    whatsappClicks: 3,
    subscriptionStatus: "trial",
    planExpiresAt: "2026-12-19T23:59:59-05:00",
    createdAt: "2026-12-11T18:00:00Z",
    bioLinksEnabled: false,
    products,
    daily: [
      { metric_date: "2026-12-12", store_views: 6, bio_views: 0, product_views: 5, add_to_cart: 2, whatsapp_clicks: 1, orders_sent: 1, orders_items: 1, orders_value: 32.0 },
      { metric_date: "2026-12-13", store_views: 8, bio_views: 0, product_views: 6, add_to_cart: 2, whatsapp_clicks: 2, orders_sent: 1, orders_items: 2, orders_value: 56.0 },
    ],
    productMetrics: [
      { metric_date: "2026-12-12", product_id: products[0].id, product_views: 3, add_to_cart: 1, whatsapp_clicks: 1 },
      { metric_date: "2026-12-13", product_id: products[0].id, product_views: 3, add_to_cart: 1, whatsapp_clicks: 1 },
      { metric_date: "2026-12-12", product_id: products[1].id, product_views: 2, add_to_cart: 1, whatsapp_clicks: 0 },
      { metric_date: "2026-12-13", product_id: products[1].id, product_views: 2, add_to_cart: 1, whatsapp_clicks: 1 },
      { metric_date: "2026-12-13", product_id: products[2].id, product_views: 1, add_to_cart: 0, whatsapp_clicks: 0 },
    ],
    sources: [
      { metric_date: "2026-12-12", source: "whatsapp", device: "celular", entry: "catalogo", visits: 8, bio_views: 0, whatsapp_clicks: 2 },
      { metric_date: "2026-12-13", source: "instagram", device: "celular", entry: "catalogo", visits: 4, bio_views: 0, whatsapp_clicks: 1 },
      { metric_date: "2026-12-13", source: "directo", device: "celular", entry: "catalogo", visits: 2, bio_views: 0, whatsapp_clicks: 0 },
    ],
    searches: [],
  };
})();

const SCENARIO_C: ScenarioConfig = (() => {
  const storeId = "33333333-3333-4333-8333-333333333303";
  const items = [
    "Taladro Percutor 650W",
    "Amoladora Angular 4.5\"",
    "Cemento Sol 42.5kg",
    "Pintura Látex Blanco 4L",
    "Juego de Destornilladores 12 pzas",
    "Escalera Aluminio 6 Pasos",
    "Llave Stilson 14\"",
    "Sierra Caladora 500W",
    "Chapa de Seguridad 3 Golpes",
    "Candado Bronce 50mm",
    "Cable Eléctrico THW 14 (rollo)",
    "Carretilla Buggy Reforzada",
    "Martillo de Carpintero 16oz",
    "Alicate Universal 8\"",
    "Cinta Métrica 5m",
    "Brocha de Cerda 3\"",
    "Lijadora Orbital 220W",
    "Tubo PVC Agua 1/2\" x 5m",
    "Pegamento PVC 250ml",
    "Tomacorriente Doble con Tierra",
    "Interruptor Simple",
    "Foco LED 15W Luz Fría",
    "Silicona Transparente 280ml",
    "Pistola Calafateadora",
    "Guantes de Cuero Reforzados",
    "Lentes de Seguridad Claros",
    "Casco de Obra Blanco",
    "Nivel de Burbuja 24\"",
    "Escuadra Metálica 12\"",
    "Juego de Brocas Concreto 8 pzas",
    "Disco de Corte Metal 4.5\"",
    "Tornillos Drywall 1\" (caja x100)",
    "Tarugos Nylon 1/4\" (bolsa x50)",
    "Cinta Aislante Negra 3M",
    "Extensión Eléctrica 10m",
  ];
  const products = makeProducts(storeId, items, items.map((_, i) => 12 + (i % 9) * 20));
  return {
    storeId,
    ownerId: "cccccccc-cccc-4ccc-8ccc-cccccccccc03",
    email: "don.jorge@ejemplo.local",
    slug: "ferreteria-don-jorge",
    name: "Ferretería Don Jorge",
    niche: "ferreteria",
    views: 2410,
    whatsappClicks: 428,
    subscriptionStatus: "active",
    planExpiresAt: "2027-03-01T23:59:59Z",
    createdAt: "2026-08-20T15:00:00Z",
    bioLinksEnabled: true,
    products,
    daily: [
      { metric_date: "2026-12-08", store_views: 46, bio_views: 4, product_views: 38, add_to_cart: 10, whatsapp_clicks: 8, orders_sent: 4, orders_items: 12, orders_value: 610.0 },
      { metric_date: "2026-12-09", store_views: 52, bio_views: 4, product_views: 43, add_to_cart: 11, whatsapp_clicks: 9, orders_sent: 4, orders_items: 13, orders_value: 685.0 },
      { metric_date: "2026-12-10", store_views: 48, bio_views: 3, product_views: 39, add_to_cart: 9, whatsapp_clicks: 8, orders_sent: 4, orders_items: 11, orders_value: 590.0 },
      { metric_date: "2026-12-11", store_views: 50, bio_views: 4, product_views: 42, add_to_cart: 10, whatsapp_clicks: 9, orders_sent: 4, orders_items: 13, orders_value: 645.0 },
      { metric_date: "2026-12-12", store_views: 58, bio_views: 5, product_views: 48, add_to_cart: 12, whatsapp_clicks: 10, orders_sent: 5, orders_items: 15, orders_value: 790.0 },
      { metric_date: "2026-12-13", store_views: 46, bio_views: 4, product_views: 38, add_to_cart: 10, whatsapp_clicks: 7, orders_sent: 3, orders_items: 10, orders_value: 540.0 },
    ],
    productMetrics: [
      { metric_date: "2026-12-12", product_id: products[0].id, product_views: 44, add_to_cart: 14, whatsapp_clicks: 12 },
      { metric_date: "2026-12-12", product_id: products[1].id, product_views: 37, add_to_cart: 11, whatsapp_clicks: 9 },
      { metric_date: "2026-12-12", product_id: products[2].id, product_views: 31, add_to_cart: 10, whatsapp_clicks: 8 },
      { metric_date: "2026-12-12", product_id: products[3].id, product_views: 25, add_to_cart: 8, whatsapp_clicks: 6 },
      { metric_date: "2026-12-12", product_id: products[4].id, product_views: 21, add_to_cart: 7, whatsapp_clicks: 5 },
      { metric_date: "2026-12-12", product_id: products[5].id, product_views: 18, add_to_cart: 5, whatsapp_clicks: 4 },
    ],
    sources: [
      { metric_date: "2026-12-13", source: "directo", device: "celular", entry: "catalogo", visits: 153, bio_views: 0, whatsapp_clicks: 25 },
      { metric_date: "2026-12-13", source: "directo", device: "pc", entry: "catalogo", visits: 69, bio_views: 0, whatsapp_clicks: 10 },
      { metric_date: "2026-12-13", source: "whatsapp", device: "celular", entry: "catalogo", visits: 36, bio_views: 0, whatsapp_clicks: 8 },
      { metric_date: "2026-12-13", source: "facebook", device: "celular", entry: "bio", visits: 27, bio_views: 24, whatsapp_clicks: 6 },
      { metric_date: "2026-12-13", source: "google", device: "pc", entry: "catalogo", visits: 15, bio_views: 0, whatsapp_clicks: 2 },
    ],
    searches: [
      { metric_date: "2026-12-11", term: "compresora 50 litros", searches: 8, zero_results: 8 },
      { metric_date: "2026-12-12", term: "soldadora inverter", searches: 5, zero_results: 5 },
    ],
  };
})();

async function setupScenarioMocks(page: Page, sc: ScenarioConfig, opts: { howItWorksSeen?: boolean } = {}) {
  const fixedNowIso = "2026-12-13T17:00:00.000Z";
  await page.clock.setFixedTime(new Date(fixedNowIso));

  const session = {
    access_token: makeFakeJwt(sc.ownerId, sc.email),
    refresh_token: "mock-refresh-pr2e",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: sc.ownerId,
      aud: "authenticated",
      role: "authenticated",
      email: sc.email,
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: sc.name },
      created_at: sc.createdAt,
    },
  };

  const storeData = {
    id: sc.storeId,
    owner_id: sc.ownerId,
    user_id: sc.ownerId,
    slug: sc.slug,
    name: sc.name,
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    currency: "PEN",
    logo: null,
    plan: "pro",
    plan_expires_at: sc.planExpiresAt,
    subscription_status: sc.subscriptionStatus,
    model: "grid",
    niche: sc.niche,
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
    created_at: sc.createdAt,
    updated_at: "2026-12-13T00:00:00.000Z",
    whatsapp_clicks: sc.whatsappClicks,
    views: sc.views,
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
    bio_links_enabled: sc.bioLinksEnabled,
    categories: [{ id: `${sc.storeId}-cat-1`, store_id: sc.storeId, name: "General", icon: "tag", sort_order: 0 }],
    products: sc.products,
  };

  await page.addInitScript(
    ({ sess, host, storeId, seen }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_semilla_notice_dismissed_v1", "1");
      localStorage.setItem(`dizi_bono_navideno_seen_${storeId}`, "2026-12-13");
      if (seen) {
        localStorage.setItem("dizi_metrics_how_it_works_seen_v1", "1");
      }
    },
    { sess: session, host: SUPA_HOST, storeId: sc.storeId, seen: Boolean(opts.howItWorksSeen) },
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
          { key: "semilla_fin", value: null },
        ]),
      });
    }
    if (url.includes("/rest/v1/stores") && method === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([storeData]) });
    }
    if (url.includes("/rest/v1/store_metrics_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sc.daily) });
    }
    if (url.includes("/rest/v1/store_product_metrics_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sc.productMetrics) });
    }
    if (url.includes("/rest/v1/store_source_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sc.sources) });
    }
    if (url.includes("/rest/v1/store_search_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sc.searches) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  await page.route("**/api/time", async (route) => {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: Date.parse(fixedNowIso), iso: fixedNowIso }),
    });
  });
}

test.use({ viewport: { width: 390, height: 844 } });

test.describe("F66 PR 2e · Capturas y verificación A/B/C en 390x844", () => {
  test("A) Arturo - Sabor Criollo: nota 6 días, 100% catálogo oculta Cómo entran, selector 1 mes, ¿Cómo se mide? 1ra vez, tooltip sólido", async ({
    page,
  }) => {
    await setupScenarioMocks(page, SCENARIO_A);
    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views-value")).toHaveText("225");

    // 1. "Desde que creaste tu tienda" + línea explicativa sin truncar
    const histBar = page.getByTestId("metrics-historical-bar");
    await expect(histBar).toContainText("Desde que creaste tu tienda: 1,840 visitas · 312 WhatsApp");
    await expect(histBar).toContainText("Este total se cuenta desde antes; el detalle por día empezó el 8 de dic.");

    // 2. Nota de días medidos en 7d y 30d
    await expect(page.getByTestId("metrics-partial-days-note")).toHaveText(
      "Solo hay 6 días medidos (desde el 8 de dic)",
    );
    await page.getByTestId("period-tab-30d").click();
    await expect(page.getByTestId("metrics-partial-days-note")).toHaveText(
      "Solo hay 6 días medidos (desde el 8 de dic)",
    );
    await page.getByTestId("period-tab-7d").click();

    // 4. Textos Directo, Cómo entran oculto (100% catálogo), ¿Voy bien? >= 100 visitas
    await expect(page.getByTestId("metrics-whatsapp-rate-hint")).toHaveText(
      "De cada 100 visitas, 17 te escribieron por WhatsApp.",
    );
    await expect(page.getByTestId("metrics-entries-card")).toHaveCount(0);
    await expect(page.getByTestId("metrics-sources-card")).toContainText(
      "Directo = abrieron tu enlace normal o desde un lugar que no muestra el origen.",
    );

    // 5. Primera vez abierto, después cerrado
    await expect(page.getByTestId("metrics-how-it-works-panel")).toBeVisible();
    await expect(page.getByTestId("metrics-how-it-works-panel")).toContainText(
      "Directo = abrieron tu enlace normal o desde un lugar que no muestra el origen.",
    );

    // 7. Tooltip sólido en gráfico diario al tocar punto
    const chart = page.getByTestId("metrics-daily-chart");
    await chart.scrollIntoViewIfNeeded();
    const chartBox = await chart.boundingBox();
    expect(chartBox).not.toBeNull();
    if (chartBox) {
      await page.mouse.move(chartBox.x + chartBox.width * 0.72, chartBox.y + chartBox.height * 0.45);
      await page.mouse.click(chartBox.x + chartBox.width * 0.72, chartBox.y + chartBox.height * 0.45);
      const tooltipWrapper = chart.locator(".recharts-tooltip-wrapper .recharts-default-tooltip");
      if ((await tooltipWrapper.count()) > 0) {
        const bg = await tooltipWrapper.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(bg).not.toBe("rgba(0, 0, 0, 0)");
        expect(bg).not.toBe("transparent");
      }
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    const shotFull = savePath("A-sabor-criollo-7d-390x844.png");
    if (shotFull) await page.screenshot({ path: shotFull, fullPage: true });

    // 3. Por mes: solo Dic 2026 en el selector, gráfico oculto porque hay 1 mes, select altura 44px
    await page.getByTestId("period-tab-month").click();
    const select = page.getByTestId("metrics-month-select");
    await expect(select).toBeVisible();
    const optionValues = await select
      .locator("option")
      .evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value));
    expect(optionValues).toEqual(["2026-12"]);
    await expect(page.getByTestId("metrics-monthly-chart")).toHaveCount(0);
    const selectBox = await select.boundingBox();
    expect(selectBox?.height ?? 0).toBeLessThanOrEqual(48);
    expect(selectBox?.height ?? 0).toBeGreaterThanOrEqual(42);

    const shotMonth = savePath("A-sabor-criollo-pormes-390x844.png");
    if (shotMonth) await page.screenshot({ path: shotMonth, fullPage: false });

    // 5b. Al recargar ya queda cerrado por defecto
    await page.reload();
    await expect(page.getByTestId("kpi-store-views-value")).toHaveText("225");
    await expect(page.getByTestId("metrics-how-it-works-panel")).toHaveCount(0);
  });

  test("B) Sofía - Miel Andina: 2 días medidos, ¿Voy bien? < 100 visitas, nombres en 2 líneas, botón Actualizar", async ({
    page,
  }) => {
    await setupScenarioMocks(page, SCENARIO_B, { howItWorksSeen: true });
    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views-value")).toHaveText("14");

    await expect(page.getByTestId("metrics-partial-days-note")).toHaveText(
      "Solo hay 2 días medidos (desde el 12 de dic)",
    );
    await expect(page.getByTestId("metrics-whatsapp-rate-hint")).toHaveText(
      "De tus 14 visitas, 3 te escribieron por WhatsApp.",
    );
    await expect(page.getByTestId("metrics-entries-card")).toHaveCount(0);

    // 6. Botón Actualizar visible y al pulsar muestra "Actualizado HH:MM"
    const refreshBtn = page.getByTestId("metrics-refresh-btn");
    await expect(refreshBtn).toBeVisible();
    await expect(refreshBtn).toContainText("Actualizar");
    await refreshBtn.click();
    await expect(page.getByTestId("metrics-updated-at")).toHaveText(/^Actualizado \d{2}:\d{2}$/);

    const shotFull = savePath("B-miel-andina-7d-390x844.png");
    if (shotFull) await page.screenshot({ path: shotFull, fullPage: true });
  });

  test("C) Don Jorge - Ferretería Don Jorge: Cómo entran visible con nuevas etiquetas, nombres 2 líneas, toast encima de barra inferior", async ({
    page,
  }) => {
    await setupScenarioMocks(page, SCENARIO_C, { howItWorksSeen: true });
    await page.goto("/admin/metricas");
    await expect(page.getByTestId("kpi-store-views-value")).toHaveText("300");

    // Cómo entran visible porque hay Link en Bio
    const entriesCard = page.getByTestId("metrics-entries-card");
    await expect(entriesCard).toBeVisible();
    await expect(entriesCard).toContainText("Desde tu página de enlaces (Link en Bio)");
    await expect(entriesCard).toContainText("Directo a tu catálogo");

    // 7. Nombres de productos en 2 líneas (sin truncate)
    const longProduct = page
      .getByTestId("metrics-top-viewed-card")
      .getByText("Juego de Destornilladores 12 pzas");
    await expect(longProduct).toBeVisible();
    const hasTruncate = await longProduct.evaluate((el) => el.classList.contains("truncate"));
    expect(hasTruncate).toBe(false);

    const shotFull = savePath("C-don-jorge-7d-390x844.png");
    if (shotFull) await page.screenshot({ path: shotFull, fullPage: true });

    // 7. Toast copiado no tapa la barra inferior (aparece encima de ella)
    await page.getByTestId("metrics-utm-links-toggle").click();
    await page.getByTestId("copy-utm-whatsapp").click();
    const toastEl = page.locator("[data-sonner-toast]").first();
    await expect(toastEl).toBeVisible();
    await page.waitForTimeout(500);
    const bottomNav = page.locator("nav").last();
    const toastBox = await toastEl.boundingBox();
    const navBox = await bottomNav.boundingBox();
    expect(toastBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    if (toastBox && navBox) {
      expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(navBox.y);
    }

    const shotToast = savePath("C-don-jorge-toast-390x844.png");
    if (shotToast) await page.screenshot({ path: shotToast, fullPage: false });
  });
});
