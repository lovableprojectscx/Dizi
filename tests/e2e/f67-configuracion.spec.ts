import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f670";
const STORE_ID = "00000000-0000-4000-8000-00000000f671";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f67-config";

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f67@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeBaseStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67",
    name: "Tienda Demo F67",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "semilla",
    plan_expires_at: null,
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
    show_dizi_branding: true,
    onboarding_completed: true,
    libro_reclamaciones_activo: false,
    empresa_ruc: null,
    empresa_razon_social: null,
    empresa_direccion: null,
    main_seller_name: "Ana Principal",
    main_seller_active: true,
    sellers: [],
    bio_links_enabled: true,
    categories: [
      { id: "cat-1", store_id: STORE_ID, name: "Vestidos", icon: "shirt", sort_order: 0 },
    ],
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
    ],
    ...overrides,
  };
}

interface MockOpts {
  storeOverrides?: Record<string, any>;
  slugCheckMode?: "available" | "taken" | "error";
  onStorePatch?: (body: any) => void;
}

async function setupAdminMocks(page: Page, opts: MockOpts = {}) {
  const session = makeAuthSession();
  const storeData = makeBaseStore(opts.storeOverrides);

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
          { key: "pausa_activa", value: false },
          { key: "pausa_desde", value: null },
          { key: "semilla_fin", value: "2026-12-25T23:59:59-05:00" },
        ]),
      });
    }
    if (
      url.includes("/rest/v1/rpc/check_slug_available") ||
      url.includes("/rest/v1/rpc/check_store_slug_available")
    ) {
      if (opts.slugCheckMode === "error") {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Database temporarily unavailable" }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(opts.slugCheckMode !== "taken"),
      });
    }
    if (url.includes("/rest/v1/stores") && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeData]),
      });
    }
    if (url.includes("/rest/v1/stores") && (method === "PATCH" || method === "PUT")) {
      const body = route.request().postDataJSON();
      opts.onStorePatch?.(body);
      Object.assign(storeData, body);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeData]),
      });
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

test.describe("F67 Parte 1 · Piezas comunes + Configuración", () => {
  test("F67-1: Configuración guarda con isDirty, dominio real, logo visible, 44px y candados a Mi Plan", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";
    let lastPatch: any = null;

    await setupAdminMocks(page, {
      onStorePatch: (body) => {
        lastPatch = body;
      },
    });

    await page.goto("/admin/configuracion");
    await expect(page.getByRole("heading", { name: "Configuración" })).toBeVisible();

    // Captura después (375 o 1280)
    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "configuracion-despues-375.png" : "configuracion-despues-1280.png",
      ),
      fullPage: !isMobile,
    });

    // Prefijo dinámico (no hardcodeado a dizi.idenza.site cuando corre en localhost)
    const prefix = page.getByTestId("config-slug-prefix");
    await expect(prefix).toContainText("/t/");
    await expect(prefix).not.toHaveText("dizi.idenza.site/t/");

    // Sin jerga técnica "Slug" ni "compresión automática"
    await expect(page.getByText(/Slug/i)).toHaveCount(0);
    await expect(page.getByText(/compresión automática/i)).toHaveCount(0);

    // Botón de subir logo visible siempre y botones copiar >= 44px con aria-label
    const logoBtn = page.getByTestId("config-logo-upload-btn");
    await expect(logoBtn).toBeVisible();
    const copyBtn = page.getByRole("button", { name: "Copiar enlace del catálogo" });
    const copyBox = await copyBtn.boundingBox();
    expect(copyBox).not.toBeNull();
    expect(copyBox!.width).toBeGreaterThanOrEqual(44);
    expect(copyBox!.height).toBeGreaterThanOrEqual(44);

    // Los 3 candados (Firma Dizi, Link de pedido, Vendedores) enlazan a /admin/plan
    await expect(page.getByTestId("upgrade-link-branding")).toHaveAttribute("href", "/admin/plan");
    await expect(page.getByTestId("upgrade-link-order-link")).toHaveAttribute("href", "/admin/plan");
    await expect(page.getByTestId("upgrade-link-sellers")).toHaveAttribute("href", "/admin/plan");

    // Editar nombre -> aparece indicador de cambios sin guardar -> guardar -> limpia indicador
    const nameInput = page.locator("#config-name-input");
    await nameInput.fill("Tienda Demo Actualizada");

    const unsavedIndicator = isMobile
      ? page.getByTestId("mobile-unsaved-indicator")
      : page.getByTestId("desktop-unsaved-indicator");
    await expect(unsavedIndicator).toHaveText("Cambios sin guardar");

    const saveBtn = isMobile
      ? page.getByTestId("mobile-save-config-btn")
      : page.getByTestId("desktop-save-config-btn");
    await saveBtn.click();

    await expect(page.getByText("Configuración guardada correctamente")).toBeVisible();
    await expect(unsavedIndicator).toHaveCount(0);
    expect(lastPatch).not.toBeNull();
    expect(lastPatch.name).toBe("Tienda Demo Actualizada");
  });

  test("F67-2: Configuración avisa al intentar salir con cambios sin guardar", async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";
    await setupAdminMocks(page);

    await page.goto("/admin/configuracion");
    await expect(page.getByRole("heading", { name: "Configuración" })).toBeVisible();

    await page.locator("#config-name-input").fill("Nombre Sin Guardar");

    // Intentar navegar a Inicio
    const inicioLink = page.getByRole("link", { name: "Inicio" }).first();
    await inicioLink.click();

    const dialog = page.getByTestId("unsaved-changes-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Tienes cambios sin guardar. ¿Salir sin guardar?");

    // Cancelar -> se queda en Configuración conservando el cambio
    await page.getByTestId("unsaved-stay-btn").click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/configuracion/);
    await expect(page.locator("#config-name-input")).toHaveValue("Nombre Sin Guardar");

    // Reintentar salir y confirmar -> navega a Inicio
    await inicioLink.click();
    await expect(dialog).toBeVisible();
    await page.getByTestId("unsaved-leave-btn").click();
    await expect(page).toHaveURL(/\/admin\/dashboard/);
  });

  test("F67-3: Errores de teléfono, enlace (incluido fallo de comprobación) y RUC explican por qué no deja guardar", async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";
    let patchCount = 0;

    await setupAdminMocks(page, {
      slugCheckMode: "error",
      onStorePatch: () => {
        patchCount += 1;
      },
    });

    await page.goto("/admin/configuracion");
    await expect(page.getByRole("heading", { name: "Configuración" })).toBeVisible();

    const blockingBanner = isMobile
      ? page.getByTestId("mobile-save-blocking-reason")
      : page.getByTestId("desktop-save-blocking-reason");

    // 1. Fallo de check_slug_available muestra error claro en vez de silencio
    const slugInput = page.locator("#config-slug-input");
    await slugInput.fill("nuevo-enlace-test");
    await expect(
      page.getByText("No pudimos comprobar si este enlace está disponible."),
    ).toBeVisible();
    await expect(blockingBanner).toContainText("No pudimos comprobar el enlace");

    // Restaurar enlace original para probar teléfono inválido
    await slugInput.fill("zz-audit-f67");

    // 2. Teléfono inválido -> barra explica y al tocarla enfoca el campo de WhatsApp
    const phoneInput = page.locator("#config-phone-field input").first();
    await phoneInput.fill("123");
    await expect(blockingBanner).toContainText("Corrige el número de WhatsApp para guardar");
    await blockingBanner.click();
    await expect(phoneInput).toBeFocused();

    // Restaurar teléfono válido para probar Libro de Reclamaciones sin RUC
    await phoneInput.fill("999888777");
    await expect(blockingBanner).toHaveCount(0);

    // 3. Activar Libro de Reclamaciones vacío -> barra explica y Guardar muestra errores inline sin PATCH
    const libroSwitch = page.getByRole("switch", { name: "Libro de Reclamaciones Virtual" });
    await libroSwitch.scrollIntoViewIfNeeded();
    await libroSwitch.click();
    await expect(blockingBanner).toContainText("Completa el RUC (11 dígitos)");

    const saveBtn = isMobile
      ? page.getByTestId("mobile-save-config-btn")
      : page.getByTestId("desktop-save-config-btn");
    await saveBtn.click();

    await expect(page.getByText("Ingresa el RUC de tu empresa (11 dígitos).")).toBeVisible();
    expect(patchCount).toBe(0);
  });

  test("F67-4: Diseño mantiene barra común MobileSaveBar intacta y avisa al salir sin guardar", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";
    await setupAdminMocks(page);

    await page.goto("/admin/diseno");
    await expect(page.getByText("Diseño").first()).toBeVisible();

    if (isMobile) {
      await expect(page.getByTestId("mobile-design-action-bar")).toBeVisible();
      await expect(page.getByTestId("mobile-save-design-btn")).toBeVisible();
    }

    // Captura después de Diseño (regresión visual)
    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "diseno-despues-375.png" : "diseno-despues-1280.png",
      ),
      fullPage: !isMobile,
    });

    // Hacer un cambio en Diseño (cambiar estructura) para activar isDirty
    const nextDesignCard = page.locator("h4", { hasText: "Bloom Estándar Premium" }).first();
    await nextDesignCard.scrollIntoViewIfNeeded();
    await nextDesignCard.click();

    if (isMobile) {
      await expect(page.getByTestId("mobile-unsaved-indicator")).toHaveText(
        "Tienes cambios sin guardar",
      );
    }

    // Intentar salir hacia Inicio -> aparece diálogo de aviso
    const inicioLink = page.getByRole("link", { name: "Inicio" }).first();
    await inicioLink.click();

    const dialog = page.getByTestId("unsaved-changes-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Tienes cambios sin guardar. ¿Salir sin guardar?");

    await page.getByTestId("unsaved-stay-btn").click();
    await expect(page).toHaveURL(/\/admin\/diseno/);
  });
});
