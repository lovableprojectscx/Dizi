import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f67b";
const STORE_ID = "00000000-0000-4000-8000-00000000f67c";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f67-linkbio";

const TINY_PNG_BUF = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f67bio@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit Bio" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67bio",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67bio@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit Bio" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeBaseStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67bio",
    name: "Tienda Demo Bio",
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
    banner_title: "Colección Bio",
    banner_tagline: "Moda para ti",
    banner_bottom_tag: "Envíos",
    banner_style: "framed",
    active: true,
    is_published: true,
    created_at: "2026-09-15T15:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    whatsapp_clicks: 10,
    views: 50,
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
    estilo_anterior: false,
    bio_links_enabled: true,
    bio_description: "Moda urbana y envíos a todo el país.",
    bio_theme: "sunset",
    bio_typography: "sans",
    bio_button_style: "pill-solid",
    bio_show_catalog_button: true,
    show_map: false,
    quick_links: [
      { label: "Instagram Oficial", url: "https://instagram.com/tiendademo" },
      { label: "TikTok Oficial", url: "https://tiktok.com/@tiendademo" },
      { label: "Catálogo Ofertas", url: "https://dizi.idenza.site/t/zz-audit-f67bio" },
      { label: "Facebook", url: "https://facebook.com/tiendademo" },
      { label: "YouTube", url: "https://youtube.com/@tiendademo" },
      { label: "Sitio Web", url: "https://ejemplo.com" },
    ],
    categories: [
      { id: "cat-1", store_id: STORE_ID, name: "Vestidos", icon: "shirt", sort_order: 0, product_count: 1 },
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
    total_products_count: 1,
    ...overrides,
  };
}

interface MockOpts {
  storeOverrides?: Record<string, any>;
  failPatch?: boolean;
  onStorePatch?: (body: any) => void;
}

async function setupMocks(page: Page, opts: MockOpts = {}) {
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
    if (url.includes("/rest/v1/rpc/get_public_store")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(storeData),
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
      if (opts.failPatch) {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Simulated server error" }),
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
      body: JSON.stringify({ now: new Date().toISOString() }),
    });
  });
}

test.describe("F67 Parte 1 · PR 2: Link en Bio", () => {
  test("RF-67.1 + RF-67.3: añadir enlace y miniatura no dicen guardado, guardar tras respuesta, controles 44px, textos limpios y /bio público intacto", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";
    let patchCalls = 0;
    let lastPatch: any = null;

    await setupMocks(page, {
      onStorePatch: (body) => {
        patchCalls++;
        lastPatch = body;
      },
    });

    // Captura DESPUÉS de /bio/<slug> público con el mismo estado inicial (debe ser idéntico al ANTES)
    await page.goto("/bio/zz-audit-f67bio");
    await expect(page.getByText("Tienda Demo Bio")).toBeVisible();
    await expect(page.getByText("Instagram Oficial")).toBeVisible();
    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "bio-publico-despues-375.png" : "bio-publico-despues-1280.png",
      ),
      fullPage: true,
    });

    await page.goto("/admin/link-bio");
    await expect(page.getByRole("heading", { name: "Link en Bio" })).toBeVisible();

    // Captura DESPUÉS del panel
    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "linkbio-despues-375.png" : "linkbio-despues-1280.png",
      ),
      fullPage: !isMobile,
    });

    // Verificar textos limpios (RF-67.3)
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("Icono de Lucide");
    expect(bodyText).not.toContain("Uploader");
    expect(bodyText).not.toContain("Sans (Inter)");
    expect(bodyText).not.toContain("Serif (Playfair)");
    expect(bodyText).not.toContain("Reset");
    expect(bodyText).not.toContain("Bocafest");
    expect(await page.locator("#link-bio-description").getAttribute("placeholder")).not.toContain(
      "Bocafest",
    );

    // Verificar botones >= 44px con aria-label
    const copyBox = await page.getByTestId("copy-link-bio-btn").boundingBox();
    expect(copyBox).not.toBeNull();
    expect(copyBox!.width).toBeGreaterThanOrEqual(44);
    expect(copyBox!.height).toBeGreaterThanOrEqual(44);

    // Añadir un enlace y verificar "Cambios sin guardar" SIN toast de guardado y 0 PATCH
    await page.locator("#new-bio-link-label").fill("Pinterest Tienda");
    await page.locator("#new-bio-link-url").fill("pinterest.com/tiendademo");
    await page.getByTestId("add-bio-link-btn").click();

    expect(patchCalls).toBe(0);
    await expect(page.getByTestId("panel-hero-badge")).toHaveText("Cambios sin guardar");
    if (isMobile) {
      await expect(page.getByTestId("mobile-unsaved-indicator")).toHaveText("Cambios sin guardar");
    } else {
      await expect(page.getByTestId("desktop-unsaved-indicator")).toHaveText("Cambios sin guardar");
    }
    await expect(page.getByText(/guardado/i)).toHaveCount(0);
    await expect(page.getByText("Enlace agregado")).toHaveCount(0);

    // Subir miniatura -> dice "Imagen lista. Pulsa Guardar cambios" y NO "guardado"
    await page.locator("#thumb-upload-0").setInputFiles({
      name: "mini.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await expect(page.getByText("Imagen lista. Pulsa Guardar cambios")).toBeVisible();
    await expect(page.getByText(/guardado/i)).toHaveCount(0);
    expect(patchCalls).toBe(0);

    // Guardar -> recién ahí llama PATCH y muestra toast después de la respuesta
    const saveBtn = isMobile
      ? page.getByTestId("mobile-save-link-bio-btn")
      : page.getByTestId("desktop-save-link-bio-btn");
    await saveBtn.click();

    await expect(page.getByText("Link en Bio guardado correctamente")).toBeVisible();
    expect(patchCalls).toBe(1);
    expect(lastPatch.quick_links).toHaveLength(7);
    await expect(page.getByTestId("panel-hero-badge")).toHaveCount(0);
  });

  test("RF-67.1: error de servidor al guardar mantiene cambios en pantalla e isDirty activo", async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";
    let patchCalls = 0;

    await setupMocks(page, {
      failPatch: true,
      onStorePatch: () => {
        patchCalls++;
      },
    });

    await page.goto("/admin/link-bio");
    await expect(page.getByRole("heading", { name: "Link en Bio" })).toBeVisible();

    await page.locator("#link-bio-description").fill("Texto nuevo que no debe perderse");
    await page.locator("#new-bio-link-label").fill("Enlace Nuevo");
    await page.locator("#new-bio-link-url").fill("ejemplo.com/nuevo");
    await page.getByTestId("add-bio-link-btn").click();

    const saveBtn = isMobile
      ? page.getByTestId("mobile-save-link-bio-btn")
      : page.getByTestId("desktop-save-link-bio-btn");
    await saveBtn.click();

    expect(patchCalls).toBe(1);
    await expect(page.getByText("Link en Bio guardado correctamente")).toHaveCount(0);
    // Cambios siguen en pantalla e isDirty sigue activo
    await expect(page.locator("#link-bio-description")).toHaveValue(
      "Texto nuevo que no debe perderse",
    );
    await expect(page.getByTestId("link-bio-card-6")).toBeVisible();
    await expect(page.getByTestId("panel-hero-badge")).toHaveText("Cambios sin guardar");
  });

  test("RF-67.1: salir sin guardar muestra aviso y permite quedarse o salir", async ({ page }) => {
    await setupMocks(page);
    await page.goto("/admin/link-bio");
    await expect(page.getByRole("heading", { name: "Link en Bio" })).toBeVisible();

    await page.locator("#link-bio-description").fill("Cambio sin guardar");
    await expect(page.getByTestId("panel-hero-badge")).toHaveText("Cambios sin guardar");

    // Intentar salir hacia Inicio
    await page.getByRole("link", { name: "Inicio" }).first().click();
    await expect(page.getByTestId("unsaved-changes-dialog")).toBeVisible();
    await expect(
      page.getByText("Tienes cambios sin guardar. ¿Salir sin guardar?"),
    ).toBeVisible();

    // Quedarse conserva los cambios
    await page.getByTestId("unsaved-stay-btn").click();
    await expect(page.getByTestId("unsaved-changes-dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/link-bio/);
    await expect(page.locator("#link-bio-description")).toHaveValue("Cambio sin guardar");

    // Volver a intentar y salir sin guardar
    await page.getByRole("link", { name: "Inicio" }).first().click();
    await expect(page.getByTestId("unsaved-changes-dialog")).toBeVisible();
    await page.getByTestId("unsaved-leave-btn").click();
    await expect(page).toHaveURL(/\/admin\/dashboard/);
  });

  test("RF-67.2: vista previa en barra fija móvil y sin recorte de enlaces (>7 enlaces)", async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";
    await setupMocks(page, {
      storeOverrides: {
        quick_links: [
          { label: "Link 1", url: "https://a.com/1" },
          { label: "Link 2", url: "https://a.com/2" },
          { label: "Link 3", url: "https://a.com/3" },
          { label: "Link 4", url: "https://a.com/4" },
          { label: "Link 5", url: "https://a.com/5" },
          { label: "Link 6", url: "https://a.com/6" },
          { label: "Link 7", url: "https://a.com/7" },
          { label: "Link 8", url: "https://a.com/8" },
        ],
      },
    });

    await page.goto("/admin/link-bio");
    await expect(page.getByRole("heading", { name: "Link en Bio" })).toBeVisible();

    if (isMobile) {
      await expect(page.getByTestId("mobile-link-bio-save-bar")).toBeVisible();
      await page.getByTestId("mobile-preview-link-bio-btn").click();
      const dialog = page.getByTestId("mobile-link-bio-preview-dialog");
      await expect(dialog).toBeVisible();
      // 1 WhatsApp + 8 personalizados = 9 enlaces visibles (antes cortaba en 7)
      await expect(dialog.getByTestId("bio-preview-link")).toHaveCount(9);
      await expect(dialog.getByText("Link 8")).toBeVisible();
    } else {
      const preview = page.getByTestId("bio-phone-preview");
      await expect(preview).toBeVisible();
      await expect(preview.getByTestId("bio-preview-link")).toHaveCount(9);
      await expect(preview.getByText("Link 8")).toBeVisible();
    }
  });

  test("RF-67.3: WhatsApp sin número no dice Activo y enlaza a Configuración", async ({ page }) => {
    await setupMocks(page, {
      storeOverrides: {
        phone: "",
      },
    });

    await page.goto("/admin/link-bio");
    await expect(page.getByRole("heading", { name: "Link en Bio" })).toBeVisible();

    const waStatus = page.getByTestId("link-bio-whatsapp-status");
    await expect(waStatus).toBeVisible();
    await expect(waStatus).toHaveText("Sin número");
    await expect(waStatus).not.toHaveText("Activo");
    await expect(page.getByRole("link", { name: "Configuración" }).last()).toBeVisible();
  });
});
