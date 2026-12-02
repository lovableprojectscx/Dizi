import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const STORE_ID = "00000000-0000-4000-8000-00000000f601";
const USER_ID = "00000000-0000-4000-8000-00000000f600";
const MOCK_BANNER_URL = "https://placehold.co/1200x400/be185d/ffffff.png?text=BANNER+MILANCE";

const CAPTURES_DIR = process.env.F60_CAPTURES_DIR || "";

function saveCapturePath(filename: string): string | null {
  if (!CAPTURES_DIR) return null;
  fs.mkdirSync(CAPTURES_DIR, { recursive: true });
  return path.join(CAPTURES_DIR, filename);
}

function makeDbStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    slug: "zz-audit-f60",
    name: "zz-audit-f60 Boutique",
    phone: "999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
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
    banner_image: MOCK_BANNER_URL,
    banners: [MOCK_BANNER_URL],
    banner_title: "Coleccion Primavera",
    banner_tagline: "Moda exclusiva para ti",
    banner_bottom_tag: "Envios a todo el Peru",
    banner_style: "framed",
    active: true,
    is_published: true,
    owner_id: USER_ID,
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    whatsapp_clicks: 12,
    views: 45,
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
    categories: [
      { id: "cat-1", store_id: STORE_ID, name: "Vestidos", icon: "shirt" },
    ],
    products: [
      {
        id: "prod-1",
        store_id: STORE_ID,
        name: "Vestido Floral Midi",
        price: 129.9,
        original_price: 159.9,
        is_on_sale: true,
        category_id: "cat-1",
        image: "https://placehold.co/600x800/fce7f3/be185d.png?text=Vestido",
        visible: true,
        sort_order: 1,
        created_at: "2026-11-01T00:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

function makeAuthSession() {
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: USER_ID,
    aud: "authenticated",
    role: "authenticated",
    email: "zz-audit-f60@testdizi.com",
    app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
    user_metadata: {},
    created_at: "2026-06-01T00:00:00.000Z",
  };
  return {
    access_token: "mock-access-token",
    refresh_token: "mock-refresh-token",
    expires_in: 36000,
    expires_at: now + 36000,
    token_type: "bearer",
    user,
  };
}

async function setupMockBackend(
  page: Page,
  options: {
    initialDbStore: Record<string, any>;
    cachedZustandStore?: Record<string, any> | null;
    appConfigRows?: Array<{ key: string; value: string }>;
    getDelayMs?: number;
    patchDelayFn?: (idx: number, body: any) => number;
  },
) {
  let currentDbStore = structuredClone(options.initialDbStore);
  const patchLog: Array<{ idx: number; model?: string }> = [];
  const session = makeAuthSession();

  await page.addInitScript(
    ({ session, cachedZustandStore }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      if (cachedZustandStore) {
        localStorage.setItem(
          "dizi-catalogos-v2",
          JSON.stringify({
            state: {
              stores: [cachedZustandStore],
              currentStoreId: cachedZustandStore.id,
              lastFetched: Date.now() - 120_000,
            },
            version: 1,
          }),
        );
      } else {
        localStorage.removeItem("dizi-catalogos-v2");
      }
    },
    { session, cachedZustandStore: options.cachedZustandStore ?? null },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.includes("/auth/v1/user")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
    }
    if (url.includes("/auth/v1/token")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
    }
    if (url.includes("/rest/v1/app_config")) {
      const rows = options.appConfigRows ?? [
        { key: "pausa_activa", value: "false" },
        { key: "semilla_fin", value: "2026-12-25" },
      ];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) });
    }
    if (url.includes("/rest/v1/stores")) {
      if (method === "GET") {
        if (options.getDelayMs) await new Promise((r) => setTimeout(r, options.getDelayMs));
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([currentDbStore]) });
      }
      if (method === "PATCH") {
        const body = req.postDataJSON();
        const idx = patchLog.length;
        patchLog.push({ idx, model: body?.model });
        const delay = options.patchDelayFn ? options.patchDelayFn(idx, body) : 30;
        if (delay > 0) await new Promise((r) => setTimeout(r, delay));
        currentDbStore = { ...currentDbStore, ...body, updated_at: new Date().toISOString() };
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([currentDbStore]) });
      }
    }
    if (url.includes("/rest/v1/rpc/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });

  await page.route("https://placehold.co/**", async (route) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="100%" height="100%" fill="#be185d"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-size="36" font-family="sans-serif">BANNER MILANCE</text></svg>`;
    return route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg });
  });

  return { getDbStore: () => currentDbStore, patchLog };
}

async function getMarkedStructureName(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("div.cursor-pointer"));
    for (const c of cards) {
      if (c.textContent?.includes("SELECCIONADA")) {
        const h4 = c.querySelector("h4");
        if (h4) return h4.textContent?.trim() || null;
      }
    }
    return null;
  });
}

test.describe("F60 Paso 1 — Panel de Diseño", () => {
  test("P1-A: 5 cambios rápidos entre 3 diseños mantienen 100% coincidencia (BD, tarjeta marcada y vista previa)", async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";
    const { getDbStore, patchLog } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({ model: "grid" }),
    });

    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await expect(page.getByText("Catálogo de Estructuras")).toBeVisible();

    const sequence = [
      { name: "Overlay Visual", id: "overlay", expectBanner: false },
      { name: "Bloom Estándar Premium", id: "bloom_general", expectBanner: true },
      { name: "Grilla Simétrica", id: "grid", expectBanner: true },
      { name: "Bloom Estándar Premium", id: "bloom_general", expectBanner: true },
      { name: "Overlay Visual", id: "overlay", expectBanner: false },
    ];

    for (const step of sequence) {
      const cardHeading = page.locator("h4", { hasText: step.name }).first();
      await cardHeading.scrollIntoViewIfNeeded();
      await cardHeading.click();

      const saveBtn = isMobile
        ? page.getByTestId("mobile-save-design-btn")
        : page.getByTestId("save-design-btn");
      await saveBtn.click();
      await expect(saveBtn).toBeEnabled();
      await expect(saveBtn).toContainText("Guardar cambios");

      expect(getDbStore().model).toBe(step.id);
      expect(await getMarkedStructureName(page)).toBe(step.name);

      if (!isMobile) {
        const previewHasBanner = await page.evaluate(() => {
          const root = document.querySelector(".lg\\:col-span-5");
          if (!root) return false;
          return Array.from(root.querySelectorAll("img")).some((img) =>
            (img.src || "").includes("placehold.co/1200x400"),
          );
        });
        expect(previewHasBanner).toBe(step.expectBanner);
      }
    }

    expect(patchLog.length).toBe(5);
  });

  test("P1-B: bloqueo isSaving evita carrera de guardados con latencia asimétrica", async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";
    const { getDbStore } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({ model: "grid" }),
      patchDelayFn: (idx) => (idx === 0 ? 700 : 60),
    });

    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await expect(page.getByText("Catálogo de Estructuras")).toBeVisible();

    const saveBtn = isMobile
      ? page.getByTestId("mobile-save-design-btn")
      : page.getByTestId("save-design-btn");

    // 1. Seleccionar Bloom y disparar guardado lento (700ms)
    await page.locator("h4", { hasText: "Bloom Estándar Premium" }).first().click();
    await saveBtn.click();

    // Durante el guardado el botón debe quedar deshabilitado mostrando "Guardando..."
    await expect(saveBtn).toBeDisabled();
    await expect(saveBtn).toContainText("Guardando...");

    // Mientras guarda, la usuaria cambia a Overlay Visual
    await page.locator("h4", { hasText: "Overlay Visual" }).first().click();

    // Al terminar el primer guardado, el botón vuelve a habilitarse y sigue indicando cambios sin guardar
    await expect(saveBtn).toBeEnabled();
    await expect(
      isMobile ? page.getByTestId("mobile-unsaved-indicator") : page.getByTestId("unsaved-changes-badge"),
    ).toBeVisible();

    // 2. Guardar el segundo cambio (Overlay Visual)
    await saveBtn.click();
    await expect(saveBtn).toBeEnabled();
    await expect(saveBtn).toContainText("Guardar cambios");

    // 100% coincidencia entre BD, Zustand y tarjeta marcada
    expect(getDbStore().model).toBe("overlay");
    expect(await getMarkedStructureName(page)).toBe("Overlay Visual");
    const zustandModel = await page.evaluate(() => {
      const raw = localStorage.getItem("dizi-catalogos-v2");
      return raw ? JSON.parse(raw)?.state?.stores?.[0]?.model : null;
    });
    expect(zustandModel).toBe("overlay");
  });

  test("P1-C: SWR resincroniza el dato fresco del servidor sin salir ni volver a la pantalla", async ({ page }) => {
    const cachedStore = {
      id: STORE_ID,
      slug: "zz-audit-f60",
      name: "zz-audit-f60 Boutique",
      phone: "999888777",
      countryCode: "51",
      countryIso: "PE",
      plan: "pro",
      planExpiresAt: "2027-01-15T00:00:00.000Z",
      subscriptionStatus: "active",
      model: "grid",
      niche: "moda",
      brandColor: "#be185d",
      bgColor: "#ffffff",
      textColor: "#1e293b",
      active: true,
      isPublished: true,
      createdAt: "2026-06-01T00:00:00.000Z",
      whatsappClicks: 12,
      categories: [{ id: "cat-1", name: "Vestidos" }],
      products: [],
    };

    await setupMockBackend(page, {
      initialDbStore: makeDbStore({ model: "bloom_general" }),
      cachedZustandStore: cachedStore,
      getDelayMs: 350,
    });

    await page.goto("/admin/diseno", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Catálogo de Estructuras")).toBeVisible();

    // Sin salir ni recargar, cuando llega GET /stores (bloom_general), la pantalla se resincroniza sola
    await expect.poll(() => getMarkedStructureName(page), { timeout: 5000 }).toBe("Bloom Estándar Premium");
  });

  test("P2 + P4 + P6: caso Milance (pausa_activa=false) muestra avisos exactos, sin '1 de 0' y buscador activo", async ({ page }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";
    const milanceStore = makeDbStore({
      slug: "zz-audit-milance",
      name: "zz-audit-milance",
      plan: "pro",
      plan_expires_at: "2026-11-20T00:00:00.000Z",
      subscription_status: "expired",
      model: "banner_grid",
      banner_image: MOCK_BANNER_URL,
      banners: [MOCK_BANNER_URL],
    });

    await setupMockBackend(page, {
      initialDbStore: milanceStore,
      appConfigRows: [
        { key: "pausa_activa", value: "false" },
        { key: "semilla_fin", value: "2026-12-25" },
      ],
    });

    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await expect(page.getByTestId("design-banner-hidden-notice")).toBeVisible();
    await expect(page.getByTestId("design-banner-hidden-notice")).toContainText(
      "Tu banner está oculto con tu plan actual",
    );
    await expect(page.getByTestId("design-banner-hidden-notice")).toContainText("Renovar plan");

    const cap1 = saveCapturePath(`paso1-milance-estructura-${testInfo.project.name}.png`);
    if (cap1) await page.screenshot({ path: cap1 });

    // Pestaña 2. Tema & Colores: aviso de textos de portada y sin % descuento duplicado
    await page.getByRole("button", { name: /2\. Tema/i }).click();
    await expect(page.getByTestId("design-cover-texts-plan-notice")).toBeVisible();
    await expect(page.getByTestId("design-cover-texts-plan-notice")).toContainText(
      "Con tu plan actual se muestra la portada de marca, que solo usa el Subtítulo / Eslogan.",
    );
    await expect(page.getByText("Mostrar % de descuento en mis ofertas")).toHaveCount(0);

    // Pestaña 3. Módulos: badge, texto neutro, "Banners guardados (1)", Reemplazar deshabilitado, Buscador Activo
    await page.getByRole("button", { name: /3\. Módulos/i }).click();
    await expect(page.getByTestId("banners-hidden-badge")).toHaveText("Oculto con tu plan actual");
    await expect(page.getByText("Tus banners siguen guardados y vuelven a mostrarse cuando renueves.")).toBeVisible();
    await expect(page.getByTestId("banners-list-heading")).toHaveText("Banners guardados (1)");
    await expect(page.getByText("1 de 0")).toHaveCount(0);
    await expect(page.getByTestId("banner-replace-disabled-0")).toBeDisabled();
    await expect(page.getByTestId("search-module-active-badge")).toHaveText("✓ Activo");

    if (!isMobile) {
      await page.getByTestId("banners-list-heading").scrollIntoViewIfNeeded();
      const cap2 = saveCapturePath(`paso1-milance-modulos-${testInfo.project.name}.png`);
      if (cap2) await page.screenshot({ path: cap2 });
    }
  });

  test("P2 + F57: con pausa_activa=true y tienda en pausa, los avisos de banner oculto NO aparecen", async ({ page }, testInfo) => {
    const pausedStore = makeDbStore({
      slug: "milance-sim",
      name: "Milance Pausa Sim",
      plan: "pro",
      plan_expires_at: "2026-11-20T00:00:00.000Z",
      subscription_status: "expired",
      model: "banner_grid",
      banner_image: MOCK_BANNER_URL,
      banners: [MOCK_BANNER_URL],
    });

    await setupMockBackend(page, {
      initialDbStore: pausedStore,
      appConfigRows: [
        { key: "pausa_activa", value: "true" },
        { key: "pausa_desde", value: "2026-11-01T00:00:00.000Z" },
        { key: "semilla_fin", value: "2026-12-25" },
      ],
    });

    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    // Cerrar el modal informativo de F57.1 ("Cambia el plan gratis") que se abre para tiendas no zz-*
    await page.getByRole("button", { name: "Entendido" }).click();
    await expect(page.getByText("Tu catálogo está en pausa")).toBeVisible();
    await expect(page.getByText("Catálogo de Estructuras")).toBeVisible();
    // Con pausa_activa=true y tienda en pausa, el aviso de banner oculto NO aparece
    await expect(page.getByTestId("design-banner-hidden-notice")).toHaveCount(0);

    const capPaused = saveCapturePath(`paso1-pausa-activa-sin-avisos-${testInfo.project.name}.png`);
    if (capPaused) await page.screenshot({ path: capPaused });

    await page.getByRole("button", { name: /2\. Tema/i }).click();
    await expect(page.getByTestId("design-cover-texts-plan-notice")).toHaveCount(0);

    await page.getByRole("button", { name: /3\. Módulos/i }).click();
    await expect(page.getByTestId("banners-hidden-badge")).toHaveCount(0);
  });

  test("P3: movil-android muestra barra fija Guardar cambios con 'Tienes cambios sin guardar'", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "movil-android", "Solo aplica a movil-android");

    await setupMockBackend(page, {
      initialDbStore: makeDbStore({ model: "grid" }),
    });

    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    // En móvil solo debe verse la barra fija inferior (no los botones duplicados del header superior)
    await expect(page.getByTestId("save-design-btn")).not.toBeVisible();
    await expect(page.getByTestId("mobile-design-action-bar")).toBeVisible();
    await expect(page.getByTestId("mobile-unsaved-indicator")).toHaveCount(0);

    // Seleccionar otro diseño y bajar por la página: la barra fija debe seguir visible con el indicador
    await page.locator("h4", { hasText: "Bloom Estándar Premium" }).first().scrollIntoViewIfNeeded();
    await page.locator("h4", { hasText: "Bloom Estándar Premium" }).first().click();

    await expect(page.getByTestId("mobile-design-action-bar")).toBeVisible();
    await expect(page.getByTestId("mobile-unsaved-indicator")).toHaveText("Tienes cambios sin guardar");

    const cap = saveCapturePath("paso1-movil-barra-fija-pendiente.png");
    if (cap) await page.screenshot({ path: cap });

    await page.getByTestId("mobile-save-design-btn").click();
    await expect(page.getByTestId("mobile-unsaved-indicator")).toHaveCount(0);
  });
});
