import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f672";
const STORE_ID = "00000000-0000-4000-8000-00000000f673";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f67-vendedores";

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f67v@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67 Vendedores" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67v",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67v@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67 Vendedores" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeBaseStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67v",
    name: "Tienda Demo Vendedores",
    phone: "51999888777",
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
    libro_reclamaciones_activo: false,
    empresa_ruc: null,
    empresa_razon_social: null,
    empresa_direccion: null,
    main_seller_name: "Ana Principal",
    main_seller_active: true,
    sellers: [],
    bio_links_enabled: true,
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "General", icon: "tag", sort_order: 0 }],
    products: [],
    ...overrides,
  };
}

interface MockOpts {
  storeOverrides?: Record<string, any>;
  patchDelayMs?: number;
  patchFailStatus?: number;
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
    if (url.includes("/rest/v1/stores") && (method === "PATCH" || method === "PUT")) {
      const body = route.request().postDataJSON();
      opts.onStorePatch?.(body);
      if (opts.patchDelayMs) {
        await new Promise((r) => setTimeout(r, opts.patchDelayMs));
      }
      if (opts.patchFailStatus) {
        return route.fulfill({
          status: opts.patchFailStatus,
          contentType: "application/json",
          body: JSON.stringify({ message: "Simulated server error" }),
        });
      }
      Object.assign(storeData, body);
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

test.describe("F67 Parte 2 · PR 1: Vendedores + 2 detalles pendientes", () => {
  test("RF-67-V1: PanelHero, textos limpios sin SEO/Colaborador, enlace a Configuración y botones >= 44px", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";

    await setupAdminMocks(page, {
      storeOverrides: {
        plan: "pro",
        sellers: [
          { id: "sel-1", name: "Lucía Turno Mañana", phone: "51988777666", country_iso: "PE", active: true },
          { id: "sel-2", name: "Camila Turno Tarde", phone: "51977666555", country_iso: "PE", active: false },
        ],
      },
    });

    await page.goto("/admin/vendedores");
    await expect(page.getByTestId("panel-hero")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Vendedores", exact: true })).toBeVisible();

    // Sin jerga "SEO" ni mezcla "Colaborador" / "Equipo de Ventas Secundario"
    await expect(page.locator("body")).not.toContainText("SEO");
    await expect(page.locator("body")).not.toContainText("Colaborador");
    await expect(page.locator("body")).not.toContainText("Equipo de Ventas Secundario");

    // Enlace "Cambiar en Configuración"
    const cfgLink = page.getByTestId("change-main-phone-link");
    await expect(cfgLink).toBeVisible();
    await expect(cfgLink).toHaveAttribute("href", "/admin/configuracion");

    // Botones editar/eliminar >= 44px con aria-label
    const editBtn = page.getByRole("button", { name: "Editar vendedor Lucía Turno Mañana" });
    const delBtn = page.getByRole("button", { name: "Eliminar vendedor Lucía Turno Mañana" });
    await expect(editBtn).toBeVisible();
    await expect(delBtn).toBeVisible();

    const editBox = await editBtn.boundingBox();
    const delBox = await delBtn.boundingBox();
    expect(editBox!.width).toBeGreaterThanOrEqual(44);
    expect(editBox!.height).toBeGreaterThanOrEqual(44);
    expect(delBox!.width).toBeGreaterThanOrEqual(44);
    expect(delBox!.height).toBeGreaterThanOrEqual(44);

    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "vendedores-normal-despues-375.png" : "vendedores-normal-despues-1280.png",
      ),
      fullPage: true,
    });
  });

  test("RF-67-V2: Anti doble toque en Atiende hoy y Eliminar + reversión con error classifySaveError", async ({
    page,
  }) => {
    let patchCalls = 0;
    let shouldFail = false;

    await setupAdminMocks(page, {
      patchDelayMs: 450,
      storeOverrides: {
        plan: "pro",
        sellers: [
          { id: "sel-1", name: "Lucía", phone: "51988777666", country_iso: "PE", active: true },
        ],
      },
      onStorePatch: () => {
        patchCalls += 1;
      },
    });

    // Reemplazamos handler de PATCH para poder alternar éxito/fallo en el mismo test
    await page.route(`https://${SUPA_HOST}/rest/v1/stores**`, async (route) => {
      if (route.request().method() === "PATCH") {
        patchCalls += 1;
        await new Promise((r) => setTimeout(r, 400));
        if (shouldFail) {
          return route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ message: "Simulated 500" }),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
      }
      return route.fallback();
    });

    await page.goto("/admin/vendedores");
    const extraCard = page.getByTestId("admin-seller-card-sel-1");
    const extraSwitch = extraCard.locator('button[role="switch"]');
    await expect(extraSwitch).toHaveAttribute("aria-checked", "true");

    // 1) Doble toque rápido en el switch: se deshabilita y solo dispara 1 PATCH
    patchCalls = 0;
    await extraSwitch.click();
    await expect(extraSwitch).toBeDisabled();
    await expect(extraCard).toContainText("Guardando...");
    // Intento de segundo toque forzado mientras está deshabilitado no debe disparar otro PATCH
    await extraSwitch.click({ force: true });
    await expect(extraSwitch).toBeEnabled({ timeout: 5_000 });
    await expect(extraSwitch).toHaveAttribute("aria-checked", "false");
    expect(patchCalls).toBe(1);

    // 2) Fallo de servidor al volver a encender -> vuelve a estado anterior (false) con mensaje classifySaveError
    shouldFail = true;
    patchCalls = 0;
    await extraSwitch.click();
    await expect(extraSwitch).toBeEnabled({ timeout: 5_000 });
    await expect(extraSwitch).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText("No se pudo guardar. Intenta de nuevo.")).toBeVisible();
    expect(patchCalls).toBe(1);

    // 3) Doble toque en Eliminar -> se deshabilita con "Eliminando..." y solo dispara 1 PATCH
    shouldFail = false;
    patchCalls = 0;
    // Esperar que desaparezca el toast superpuesto o hacer scroll al inicio para despejar el botón
    const delSellerBtn = page.getByRole("button", { name: "Eliminar vendedor Lucía" });
    await page.evaluate(() => window.scrollTo(0, 0));
    await delSellerBtn.click({ force: true });
    const confirmBtn = page.getByTestId("confirm-delete-seller-btn");
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.click();
    await expect(confirmBtn).toBeDisabled();
    await expect(confirmBtn).toContainText("Eliminando...");
    await confirmBtn.click({ force: true });
    await expect(extraCard).toHaveCount(0, { timeout: 5_000 });
    expect(patchCalls).toBe(1);
  });

  test("RF-67-V3: Modal valida teléfono con validatePhone inline y guarda en formato exacto de stores.sellers", async ({
    page,
  }) => {
    const patches: any[] = [];

    await setupAdminMocks(page, {
      storeOverrides: {
        plan: "pro",
        sellers: [],
      },
      onStorePatch: (body) => patches.push(body),
    });

    await page.goto("/admin/vendedores");
    await page.locator('[data-testid="add-seller-btn"]:visible').click();

    await page.locator("#seller-name-input").fill("Dianis Ventas");
    // Teléfono inválido de 6 dígitos (antes pasaba el check 6..15)
    await page.locator("#seller-phone-input").fill("987654");
    await page.getByTestId("seller-modal-submit-btn").click();

    // Error inline visible dentro del modal y 0 PATCH
    const phoneErr = page.getByTestId("seller-phone-error");
    await expect(phoneErr).toBeVisible();
    await expect(phoneErr).toContainText(/celular válido/i);
    expect(patches.length).toBe(0);

    // Ahora ingresamos un celular peruano válido
    await page.locator("#seller-phone-input").fill("987654321");
    await expect(phoneErr).toHaveCount(0);
    await page.getByTestId("seller-modal-submit-btn").click();

    await expect(page.getByText("Dianis Ventas")).toBeVisible();
    expect(patches.length).toBe(1);

    // Verificar que el formato guardado en stores.sellers es idéntico al de producción
    const savedSellers = patches[0].sellers;
    expect(Array.isArray(savedSellers)).toBe(true);
    expect(savedSellers).toHaveLength(1);
    const saved = savedSellers[0];
    expect(Object.keys(saved).sort()).toEqual(["active", "country_iso", "id", "name", "phone"]);
    expect(saved.name).toBe("Dianis Ventas");
    expect(saved.phone).toBe("51987654321");
    expect(saved.country_iso).toBe("PE");
    expect(saved.active).toBe(true);
  });

  test("RF-67-V4: Switch del principal deshabilitado cuando es el único vendedor activo con nota corta", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";

    await setupAdminMocks(page, {
      storeOverrides: {
        plan: "emprendedor",
        sellers: [],
      },
    });

    await page.goto("/admin/vendedores");
    const mainSwitch = page.locator("#toggle-main-seller");
    await expect(mainSwitch).toBeVisible();
    await expect(mainSwitch).toBeDisabled();
    await expect(mainSwitch).toHaveAttribute("aria-checked", "true");

    const note = page.getByTestId("main-seller-only-active-note");
    await expect(note).toBeVisible();
    await expect(note).toHaveText("Debe quedar al menos un vendedor atendiendo");

    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "vendedores-1-solo-despues-375.png" : "vendedores-1-solo-despues-1280.png",
      ),
      fullPage: true,
    });
  });

  test("RF-67-V5: Detalle 1 (barra móvil 'Link en Bio' cabe en 375px) y Detalle 2 (Configuración sin 'Enlace de tu tienda' duplicado)", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";

    await setupAdminMocks(page);
    await page.goto("/admin/configuracion");
    await expect(page.getByRole("heading", { name: "Configuración" })).toBeVisible();

    // Detalle 2: título de tarjeta "Tu enlace" + label único "Enlace de tu tienda"
    await expect(page.getByRole("heading", { name: "Tu enlace" })).toBeVisible();
    await expect(page.getByText("Enlace de tu tienda", { exact: true })).toHaveCount(1);

    // Detalle 1 (solo en móvil 375 px): barra inferior dice "Link en Bio" y no "Bio-Link"
    if (isMobile) {
      const bottomNav = page.locator("nav.fixed.bottom-0");
      await expect(bottomNav).toBeVisible();
      await expect(bottomNav).toContainText("Link en Bio");
      await expect(bottomNav).not.toContainText("Bio-Link");

      // Verificar que cabe dentro del viewport 375px sin desborde horizontal
      const linkItem = bottomNav.getByRole("link", { name: "Link en Bio" });
      const box = await linkItem.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x + box!.width).toBeLessThanOrEqual(375);
    }

    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "config-enlace-y-nav-despues-375.png" : "config-enlace-despues-1280.png",
      ),
      fullPage: false,
    });
  });
});
