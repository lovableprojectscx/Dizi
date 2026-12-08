import { test, expect, type Page } from "@playwright/test";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f679";
const STORE_ID = "00000000-0000-4000-8000-00000000f67a";

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f67-miplan@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67 Mi Plan" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67-miplan",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67-miplan@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67 Mi Plan" },
      created_at: "2026-09-01T00:00:00.000Z",
    },
  };
}

function makeStore(overrides: Record<string, unknown> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67-miplan",
    name: "Tienda Demo Mi Plan",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2026-12-22T15:00:00.000Z",
    subscription_status: "active",
    model: "grid",
    niche: "moda",
    brand_color: "#be185d",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#fce7f3",
    border_radius: "12px",
    img_shape: "rounded",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: null,
    banners: [],
    banner_title: "Colección F67",
    banner_tagline: "Moda para ti",
    banner_bottom_tag: "Envíos a todo el Perú",
    banner_style: "framed",
    active: true,
    is_published: true,
    created_at: "2026-09-15T15:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    whatsapp_clicks: 18,
    views: 64,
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
    main_seller_name: "Ana Principal",
    main_seller_active: true,
    sellers: [],
    bio_links_enabled: true,
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "Vestidos", icon: "shirt", sort_order: 0 }],
    products: [
      {
        id: "prod-1",
        store_id: STORE_ID,
        name: "Vestido Floral",
        price: 110,
        original_price: null,
        is_on_sale: false,
        category_id: "cat-1",
        image: "/images/mockups/boutique.png",
        card_image_ext: "png",
        visible: true,
        is_sample: false,
        sort_order: 0,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-11-01T00:00:00.000Z",
        version: 1,
      },
      {
        id: "prod-2",
        store_id: STORE_ID,
        name: "Blusa Verano",
        price: 75,
        original_price: null,
        is_on_sale: false,
        category_id: "cat-1",
        image: "/images/mockups/boutique.png",
        card_image_ext: "png",
        visible: true,
        is_sample: false,
        sort_order: 1,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-11-02T00:00:00.000Z",
        version: 1,
      },
      {
        id: "prod-3-hidden",
        store_id: STORE_ID,
        name: "Producto Oculto",
        price: 90,
        original_price: null,
        is_on_sale: false,
        category_id: "cat-1",
        image: "/images/mockups/boutique.png",
        card_image_ext: "png",
        visible: false,
        is_sample: false,
        sort_order: 2,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-11-03T00:00:00.000Z",
        version: 1,
      },
    ],
    ...overrides,
  };
}

async function setupMiPlanMocks(
  page: Page,
  opts: {
    storeOverrides?: Record<string, unknown>;
    pausaActiva?: boolean;
    pausaDesde?: string | null;
    delayStoresMs?: number;
    fixedNowIso?: string;
  } = {},
) {
  const session = makeAuthSession();
  const storeData = makeStore(opts.storeOverrides);

  if (opts.fixedNowIso) {
    await page.clock.install({ time: new Date(opts.fixedNowIso) });
  }

  await page.addInitScript(
    ({ sess, host }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_tour_done", "1");
      localStorage.setItem("dizi_semilla_notice_dismissed_v1", "1");
    },
    { sess: session, host: SUPA_HOST },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();

    if (url.includes("/auth/v1/user")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session.user),
      });
    }
    if (url.includes("/auth/v1/token")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session),
      });
    }
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: opts.pausaActiva ?? false },
          { key: "pausa_desde", value: opts.pausaDesde ?? null },
          { key: "semilla_fin", value: "2026-12-25T23:59:59-05:00" },
        ]),
      });
    }
    if (url.includes("/rest/v1/stores")) {
      if (opts.delayStoresMs) {
        await new Promise((r) => setTimeout(r, opts.delayStoresMs));
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeData]),
      });
    }
    if (url.includes("/rest/v1/products")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(storeData.products),
      });
    }
    if (url.includes("/rest/v1/categories")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(storeData.categories),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  await page.route("**/api/time", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: opts.fixedNowIso || new Date().toISOString() }),
    }),
  );
}

test.describe("F67 Parte 1 · PR 3: Mi Plan (RF-67.5)", () => {
  test("RF-67.5-1: carga sin pantalla en blanco, PanelHero, conteo visible igual a Inicio y sin Llave en Mano", async ({
    page,
  }) => {
    await setupMiPlanMocks(page, {
      fixedNowIso: "2026-12-10T15:00:00.000Z",
      storeOverrides: {
        plan: "pro",
        plan_expires_at: "2026-12-22T15:00:00.000Z",
        subscription_status: "active",
      },
      delayStoresMs: 350,
    });

    await page.goto("/admin/plan", { waitUntil: "domcontentloaded" });

    // Verifica que aparece PanelHero y Uso de productos = 2 / 300 (ignora el producto oculto)
    await expect(page.getByTestId("panel-hero")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mi Plan" })).toBeVisible();
    await expect(page.getByTestId("plan-product-usage")).toHaveText("2 / 300");

    // Sin bloque "Servicio Opcional Llave en Mano" / S/ 79
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("Llave en Mano");
    expect(bodyText).not.toContain("S/ 79");
    expect(bodyText).not.toContain("Hasta 1000 productos");

    // Cada plan de pago incluye la línea de ayuda para configurar la tienda
    for (const planId of ["emprendedor", "pro", "ilimitado"]) {
      const card = page.getByTestId(`plan-card-${planId}`);
      await expect(card).toContainText("Te ayudamos a configurar tu tienda");
    }

    // Sin duplicación de "Hasta 100 productos" / "Hasta 300 productos" / "Hasta 1,000 productos"
    const ilimitadoText = await page.getByTestId("plan-card-ilimitado").innerText();
    expect((ilimitadoText.match(/Hasta 1,000 productos/g) || []).length).toBe(1);

    // Inicio muestra exactamente el mismo conteo y límite: 2/300
    await page.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("dashboard-metrics")).toBeVisible();
    await expect(page.getByTestId("dashboard-metrics")).toContainText("2/300");
  });

  test("RF-67.5-2: plan vencido sin pausa coincide en límite efectivo 20 entre Mi Plan e Inicio", async ({
    page,
  }) => {
    await setupMiPlanMocks(page, {
      fixedNowIso: "2026-12-10T15:00:00.000Z",
      pausaActiva: false,
      storeOverrides: {
        plan: "pro",
        plan_expires_at: "2026-12-01T15:00:00.000Z",
        subscription_status: "active",
      },
    });

    await page.goto("/admin/plan", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("plan-expired-limited-banner")).toBeVisible();
    await expect(page.getByTestId("plan-product-usage")).toHaveText("2 / 20");

    await page.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("dashboard-metrics")).toContainText("2/20");
  });

  test("RF-67.5-3: textos singulares ('1 día') y sin 'venció el .' cuando falta fecha", async ({
    page,
  }) => {
    // 1) Vence en 1 día (mañana en Lima)
    await setupMiPlanMocks(page, {
      fixedNowIso: "2026-12-10T15:00:00.000Z",
      storeOverrides: {
        plan: "pro",
        plan_expires_at: "2026-12-11T15:00:00.000Z",
        subscription_status: "active",
      },
    });
    await page.goto("/admin/plan", { waitUntil: "domcontentloaded" });
    const expiringBanner = page.getByTestId("plan-expiring-soon-banner");
    await expect(expiringBanner).toBeVisible();
    await expect(expiringBanner).toContainText("Tu suscripción vence en 1 día");
    await expect(expiringBanner).not.toContainText("1 días");

    // 2) Tienda pausada sin fecha (active: false, plan_expires_at: null) nunca dice "venció el ."
    await setupMiPlanMocks(page, {
      fixedNowIso: "2026-12-10T15:00:00.000Z",
      storeOverrides: {
        plan: "pro",
        active: false,
        plan_expires_at: null,
        subscription_status: "active",
      },
    });
    await page.goto("/admin/plan", { waitUntil: "domcontentloaded" });
    const pausedBanner = page.getByTestId("plan-paused-banner");
    await expect(pausedBanner).toBeVisible();
    await expect(pausedBanner).toContainText("Tu plan venció.");
    await expect(pausedBanner).not.toContainText("venció el .");
  });

  test("RF-67.5-4: botón Activar por WhatsApp explica pago antes de abrir WhatsApp, 44px y mensaje con plan/periodo/link", async ({
    page,
  }) => {
    await setupMiPlanMocks(page, {
      fixedNowIso: "2026-12-10T15:00:00.000Z",
      storeOverrides: {
        plan: "semilla",
        plan_expires_at: null,
        subscription_status: "active",
      },
    });

    await page.goto("/admin/plan", { waitUntil: "domcontentloaded" });

    // Texto visible de pago antes de abrir WhatsApp
    const paymentInfo = page.getByTestId("plan-payment-info");
    await expect(paymentInfo).toBeVisible();
    await expect(paymentInfo).toContainText(
      "Pagas por Yape o transferencia. Te escribimos por WhatsApp con los datos y activamos tu plan al confirmar el pago. Te ayudamos a configurar tu tienda.",
    );

    // Cambiar a Anual y verificar botón 44 px con aria-label
    const annualBtn = page.getByRole("button", { name: /precios anuales/i });
    const annualBox = await annualBtn.boundingBox();
    expect(annualBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await annualBtn.click();

    const ctaPro = page.getByTestId("plan-cta-pro");
    await expect(ctaPro).toHaveText(/Activar por WhatsApp/);
    const ctaBox = await ctaPro.boundingBox();
    expect(ctaBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    // Al hacer clic abre el diálogo de confirmación dentro de la página (no abre WhatsApp de golpe)
    await ctaPro.click();
    const dialog = page.getByTestId("plan-payment-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Pagas por Yape o transferencia.");
    await expect(dialog).toContainText("Anual");

    const confirmWa = page.getByTestId("plan-payment-confirm-wa");
    await expect
      .poll(async () => (await confirmWa.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(44);

    const href = (await confirmWa.getAttribute("href")) || "";
    const decoded = decodeURIComponent(href);
    expect(decoded).toContain("Catálogo Pro");
    expect(decoded).toContain("Anual");
    expect(decoded).toContain("/t/zz-audit-f67-miplan");
    expect(decoded).not.toContain("51999888777");
    expect(decoded).not.toContain("testdizi.com");
  });

  test("RF-67.5-5: referidos no dice 'Regístrate gratis' y botones miden >= 44 px", async ({
    page,
  }) => {
    await setupMiPlanMocks(page, {
      fixedNowIso: "2026-12-10T15:00:00.000Z",
    });

    await page.addInitScript(() => {
      (window as unknown as { __openedUrls?: string[] }).__openedUrls = [];
      window.open = ((url?: string | URL) => {
        (window as unknown as { __openedUrls: string[] }).__openedUrls.push(String(url || ""));
        return null;
      }) as typeof window.open;
    });

    await page.goto("/admin/plan", { waitUntil: "domcontentloaded" });

    const copyBtn = page.getByRole("button", { name: "Copiar enlace de referidos" });
    const shareBtn = page.getByRole("button", { name: "Compartir enlace de referidos por WhatsApp" });
    expect((await copyBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((await shareBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

    await shareBtn.click();
    const openedUrls = await page.evaluate(
      () => (window as unknown as { __openedUrls?: string[] }).__openedUrls || [],
    );
    expect(openedUrls.length).toBe(1);
    const decoded = decodeURIComponent(openedUrls[0]);
    expect(decoded).not.toMatch(/regístrate gratis/i);
    expect(decoded).toContain("Prueba 7 días gratis del plan Pro");
    expect(decoded).toContain("/register?ref=zz-audit-f67-miplan");
  });
});
