import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f760";
const STORE_ID = "00000000-0000-4000-8000-00000000f761";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f76";

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f76@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F76" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f76",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f76@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F76" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeBaseStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f76-viejo",
    name: "Tienda Demo F76",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-06-01T00:00:00.000Z",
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
    banner_title: "Colección F76",
    banner_tagline: "Moda para ti",
    banner_bottom_tag: "Envíos a todo el Perú",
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
    categories: [
      { id: "cat-1", store_id: STORE_ID, name: "Vestidos", icon: "shirt", sort_order: 0 },
    ],
    products: [],
    ...overrides,
  };
}

interface MockOpts {
  storeOverrides?: Record<string, any>;
  slugAvailable?: boolean;
  patchError?: { status: number; code: string; message: string };
  onStorePatch?: (body: any) => void;
  onSlugCheckCall?: (body: any) => void;
}

async function setupConfigMocks(page: Page, opts: MockOpts = {}) {
  const session = makeAuthSession();
  const storeData = makeBaseStore(opts.storeOverrides);

  await page.addInitScript(
    ({ sess, host, oldSlug }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_semilla_notice_dismissed_v1", "1");
      // Sembrar copia local del enlace anterior para verificar su borrado al cambiar
      localStorage.setItem(`dizi_store_cache_${oldSlug}`, JSON.stringify({ store: { slug: oldSlug } }));
      localStorage.setItem(`dizi_bio_cache_${oldSlug}`, JSON.stringify({ store: { slug: oldSlug } }));
    },
    { sess: session, host: SUPA_HOST, oldSlug: storeData.slug },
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
    if (url.includes("/rest/v1/rpc/check_store_slug_available")) {
      opts.onSlugCheckCall?.(route.request().postDataJSON());
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(opts.slugAvailable !== false),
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
      if (opts.patchError) {
        return route.fulfill({
          status: opts.patchError.status,
          contentType: "application/json",
          body: JSON.stringify({
            code: opts.patchError.code,
            message: opts.patchError.message,
          }),
        });
      }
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
      body: JSON.stringify({ now: Date.now() }),
    });
  });
}

test.describe("F76 · Cambiar el link de la tienda en Configuración", () => {
  test("E1: Cambiar solo el nombre de la tienda guarda directo sin preguntar", async ({ page }) => {
    let patchCount = 0;
    let lastPatch: any = null;

    await setupConfigMocks(page, {
      onStorePatch: (body) => {
        patchCount++;
        lastPatch = body;
      },
    });

    await page.goto("/admin/configuracion");
    await expect(page.getByRole("heading", { name: "Configuración" })).toBeVisible();

    const nameInput = page.locator("#config-name-field input");
    await nameInput.fill("Tienda Renombrada F76");

    await page.getByTestId("mobile-save-config-btn").click();

    await expect(page.getByTestId("confirm-slug-change-dialog")).toHaveCount(0);
    await expect(page.getByText("Configuración guardada correctamente")).toBeVisible();
    expect(patchCount).toBe(1);
    expect(lastPatch?.name).toBe("Tienda Renombrada F76");
  });

  test("E2: Cambiar el enlace pregunta, Cancelar conserva lo escrito y Cambiar enlace guarda y limpia caché", async ({
    page,
  }) => {
    ensureCapturasDir();
    let patchCount = 0;
    let lastPatch: any = null;
    let lastSlugCheck: any = null;

    await setupConfigMocks(page, {
      onStorePatch: (body) => {
        patchCount++;
        lastPatch = body;
      },
      onSlugCheckCall: (body) => {
        lastSlugCheck = body;
      },
    });

    await page.goto("/admin/configuracion");
    await expect(page.getByRole("heading", { name: "Configuración" })).toBeVisible();

    // Escribir con tildes para verificar sanitizeSlugInput
    const slugInput = page.locator("#config-slug-input");
    await slugInput.fill("zz-café-f76-nuevo");
    await expect(slugInput).toHaveValue("zz-cafe-f76-nuevo");

    // Esperar a que termine check_store_slug_available
    await expect(page.getByText("¡Enlace disponible!")).toBeVisible();
    expect(lastSlugCheck).toEqual({
      p_store_id: STORE_ID,
      p_slug: "zz-cafe-f76-nuevo",
    });

    // Pulsar Guardar -> debe abrir diálogo de confirmación sin guardar todavía
    await page.getByTestId("mobile-save-config-btn").click();
    const dialog = page.getByTestId("confirm-slug-change-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("¿Cambiar el enlace de tu tienda?");
    await expect(page.getByTestId("confirm-slug-old")).toContainText("zz-audit-f76-viejo");
    await expect(page.getByTestId("confirm-slug-new")).toContainText("zz-cafe-f76-nuevo");
    await expect(dialog).not.toContainText(/slug/i);
    expect(patchCount).toBe(0);

    // Captura 1: confirmación en celular
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "01-confirmacion-cambio-enlace.png"),
    });

    // Pulsar Cancelar -> no guarda nada y conserva lo escrito
    await page.getByTestId("confirm-slug-cancel-btn").click();
    await expect(dialog).toHaveCount(0);
    await expect(slugInput).toHaveValue("zz-cafe-f76-nuevo");
    expect(patchCount).toBe(0);

    // Volver a pulsar Guardar y confirmar "Cambiar enlace"
    await page.getByTestId("mobile-save-config-btn").click();
    await expect(dialog).toBeVisible();
    await page.getByTestId("confirm-slug-accept-btn").click();

    await expect(page.getByText("Configuración guardada correctamente")).toBeVisible();
    expect(patchCount).toBe(1);
    expect(lastPatch?.slug).toBe("zz-cafe-f76-nuevo");

    // Verificar borrado de la copia local del enlace anterior
    const oldCaches = await page.evaluate(() => ({
      store: localStorage.getItem("dizi_store_cache_zz-audit-f76-viejo"),
      bio: localStorage.getItem("dizi_bio_cache_zz-audit-f76-viejo"),
    }));
    expect(oldCaches.store).toBeNull();
    expect(oldCaches.bio).toBeNull();
  });

  test("Mensajes claros en celular para slug_reservado y slug_demasiados_cambios (con capturas)", async ({
    page,
  }) => {
    ensureCapturasDir();

    // 1. Error slug_reservado
    await setupConfigMocks(page, {
      patchError: {
        status: 409,
        code: "23505",
        message: "slug_reservado",
      },
    });

    await page.goto("/admin/configuracion");
    await expect(page.getByRole("heading", { name: "Configuración" })).toBeVisible();

    await page.locator("#config-slug-input").fill("zz-otro-reservado");
    await expect(page.getByText("¡Enlace disponible!")).toBeVisible();
    await page.getByTestId("mobile-save-config-btn").click();
    await page.getByTestId("confirm-slug-accept-btn").click();

    await expect(page.getByTestId("confirm-slug-change-dialog")).toHaveCount(0);
    await expect(
      page.getByText("Ese enlace ya no está disponible. Prueba con otro."),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "02-error-slug-reservado.png"),
    });

    // 2. Error slug_demasiados_cambios
    await page.unrouteAll();
    await setupConfigMocks(page, {
      patchError: {
        status: 400,
        code: "P0001",
        message: "slug_demasiados_cambios",
      },
    });

    await page.goto("/admin/configuracion");
    await expect(page.getByRole("heading", { name: "Configuración" })).toBeVisible();

    await page.locator("#config-slug-input").fill("zz-cuarto-cambio");
    await expect(page.getByText("¡Enlace disponible!")).toBeVisible();
    await page.getByTestId("mobile-save-config-btn").click();
    await page.getByTestId("confirm-slug-accept-btn").click();

    await expect(page.getByTestId("confirm-slug-change-dialog")).toHaveCount(0);
    await expect(
      page.getByText("Ya cambiaste tu enlace 3 veces hoy. Intenta mañana."),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "03-error-demasiados-cambios.png"),
    });
  });
});
