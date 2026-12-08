import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f676";
const STORE_ID = "00000000-0000-4000-8000-00000000f677";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f67-ayuda";

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f67a@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67 Ayuda" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67a",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67a@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67 Ayuda" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeBaseStore() {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67a",
    name: "Tienda Demo Ayuda",
    phone: "51900000088",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "active",
    model: "grid",
    niche: "moda",
    brand_color: "#4f46e5",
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
    whatsapp_clicks: 5,
    views: 20,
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
    main_seller_name: "Ana Demo",
    main_seller_active: true,
    sellers: [],
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "General", icon: "tag", sort_order: 0 }],
    products: [],
  };
}

async function setupAdminMocks(page: Page) {
  const session = makeAuthSession();
  const storeData = makeBaseStore();

  await page.addInitScript(
    ({ sess, host }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_semilla_notice_dismissed_v1", "1");
    },
    { sess: session, host: SUPA_HOST },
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

test.describe("F67 Parte 2 · PR 3: Centro de Ayuda (/admin/ayuda y /ayuda)", () => {
  test("RF-67-A1: Panel /admin/ayuda usa PanelHero, conserva Volver al panel, muestra 5 dudas frecuentes y capítulos independientes", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";

    await setupAdminMocks(page);
    await page.goto("/admin/ayuda");

    await expect(page.getByTestId("panel-hero")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Centro de Ayuda" })).toBeVisible();
    await expect(page.locator('[href="/admin/dashboard"]:visible').first()).toBeVisible();

    // 5 dudas frecuentes visibles y >= 44px
    const quickFaqs = page.getByTestId("ayuda-quick-faqs").locator("button");
    await expect(quickFaqs).toHaveCount(5);
    const firstFaqBox = await quickFaqs.first().boundingBox();
    expect(firstFaqBox!.height).toBeGreaterThanOrEqual(44);

    // Input buscador >= 44px
    const searchInput = page.getByTestId("ayuda-search-input");
    const searchBox = await searchInput.boundingBox();
    expect(searchBox!.height).toBeGreaterThanOrEqual(44);

    // Captura arriba (PanelHero + buscador + 5 dudas frecuentes)
    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "ayuda-panel-despues-375.png" : "ayuda-panel-despues-1280.png",
      ),
      fullPage: false,
    });

    // Cap. 1 abierto con contenido actualizado (nace limpio, no ejemplos)
    const ch1 = page.getByTestId("ayuda-chapter-empezar");
    await expect(ch1).toContainText("nace limpio");
    await expect(ch1).not.toContainText("productos de ejemplo");

    // Abrir Cap. 2 NO cierra Cap. 1 (capítulos independientes Set<string>)
    const ch2Btn = page.getByTestId("ayuda-chapter-productos").locator("button").first();
    await ch2Btn.click();
    await expect(ch1.locator("button").first()).toHaveAttribute("aria-expanded", "true");
    await expect(ch2Btn).toHaveAttribute("aria-expanded", "true");
  });

  test("RF-67-A2: Buscador encuentra 'yape', 'diseño', 'vendedor' y muestra estado vacío con Limpiar y WhatsApp", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";

    await setupAdminMocks(page);
    await page.goto("/admin/ayuda");

    const searchInput = page.getByTestId("ayuda-search-input");

    // 1) Buscar "yape" -> abre capítulo de plan y muestra pago por Yape o transferencia
    await searchInput.fill("yape");
    await expect(page.getByTestId("ayuda-search-count")).toContainText(/resultado/);
    await expect(page.getByTestId("ayuda-chapter-plan")).toBeVisible();
    await expect(page.getByTestId("ayuda-chapter-plan")).toContainText("Yape o transferencia");

    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "ayuda-panel-busqueda-375.png" : "ayuda-panel-busqueda-1280.png",
      ),
      fullPage: false,
    });

    // 2) Buscar "diseño" -> abre capítulo de diseño con los diseños reales
    await searchInput.fill("diseño");
    await expect(page.getByTestId("ayuda-chapter-diseno")).toBeVisible();
    await expect(page.getByTestId("ayuda-chapter-diseno")).toContainText("Grilla Simétrica");
    await expect(page.getByTestId("ayuda-chapter-diseno")).toContainText("Perfil");

    // 3) Buscar "vendedor" -> abre capítulo de Vendedores
    await searchInput.fill("vendedor");
    await expect(page.getByTestId("ayuda-chapter-vendedores")).toBeVisible();
    await expect(page.getByTestId("ayuda-chapter-vendedores")).toContainText("Atiende hoy");

    // 4) Sin resultados -> estado vacío con "Limpiar búsqueda" y "Preguntar por WhatsApp"
    await searchInput.fill("xyzsinresultados999");
    const empty = page.getByTestId("ayuda-search-empty");
    await expect(empty).toBeVisible();
    await expect(empty.getByRole("button", { name: "Limpiar búsqueda" })).toBeVisible();
    await expect(empty.getByRole("link", { name: /Preguntar por WhatsApp/i })).toBeVisible();

    // Limpiar búsqueda restaura las 5 dudas frecuentes
    await empty.getByRole("button", { name: "Limpiar búsqueda" }).click();
    await expect(page.getByTestId("ayuda-quick-faqs")).toBeVisible();
  });

  test("RF-67-A3: /ayuda pública carga con el mismo buscador y contenido actualizado", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";

    await page.goto("/ayuda");
    await expect(page.getByRole("heading", { name: "Centro de Ayuda" })).toBeVisible();
    await expect(page.getByTestId("ayuda-quick-faqs")).toBeVisible();
    await expect(page.getByTestId("ayuda-chapter-empezar")).toContainText("nace limpio");

    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "ayuda-publica-despues-375.png" : "ayuda-publica-despues-1280.png",
      ),
      fullPage: false,
    });

    // Buscar "yape" también en pública
    await page.getByTestId("ayuda-search-input").fill("yape");
    await expect(page.getByTestId("ayuda-chapter-plan")).toContainText("Yape o transferencia");

    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "ayuda-publica-busqueda-375.png" : "ayuda-publica-busqueda-1280.png",
      ),
      fullPage: false,
    });
  });
});
