import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f690";
const STORE_ID = "00000000-0000-4000-8000-00000000f691";

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f69@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F69 Bono" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f69",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f69@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F69 Bono" },
      created_at: "2026-10-01T00:00:00.000Z",
    },
  };
}

function makeStore(overrides: Record<string, unknown> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "tienda-prueba-f69",
    name: "Tienda Prueba F69",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2026-12-18T15:00:00.000Z",
    subscription_status: "trial",
    es_interna: false,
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
    banner_title: "Colección F69",
    banner_tagline: "Moda para ti",
    banner_bottom_tag: "Envíos a todo el Perú",
    banner_style: "framed",
    active: true,
    is_published: true,
    created_at: "2026-10-15T15:00:00.000Z",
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
    main_seller_name: "Ana Principal",
    main_seller_active: true,
    sellers: [],
    bio_links_enabled: true,
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "General", icon: "tag", sort_order: 0 }],
    products: [],
    ...overrides,
  };
}

async function setupF69Mocks(
  page: Page,
  opts: {
    storeOverrides?: Record<string, unknown>;
    fixedNowIso?: string;
    semillaFin?: string | null;
    markSemillaSeen?: boolean;
  } = {},
) {
  const session = makeAuthSession();
  const storeData = makeStore(opts.storeOverrides);
  const fixedNowIso = opts.fixedNowIso ?? "2026-12-11T20:00:00.000Z"; // 11 dic 2026 15:00 Lima
  const semillaFin = opts.semillaFin === undefined ? "2026-12-25" : opts.semillaFin;

  await page.clock.install({ time: new Date(fixedNowIso) });

  await page.addInitScript(
    ({ sess, host, storeId, sFin, markSeen }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_tour_done", "1");
      if (markSeen && sFin) {
        localStorage.setItem(`dizi_semilla_notice_${storeId}_${sFin}`, "1");
      }
    },
    {
      sess: session,
      host: SUPA_HOST,
      storeId: STORE_ID,
      sFin: semillaFin,
      markSeen: opts.markSemillaSeen ?? true,
    },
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
          { key: "pausa_activa", value: false },
          { key: "pausa_desde", value: null },
          { key: "semilla_fin", value: semillaFin },
        ]),
      });
    }
    if (url.includes("/rest/v1/stores")) {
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
      body: JSON.stringify({ now: fixedNowIso }),
    }),
  );
}

test.describe("F69 · Popup Bono navideño en el panel", () => {
  test("E1: tienda en prueba ve el flyer WebP, botón WhatsApp correcto, se cierra y no reaparece hoy (375 px)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await setupF69Mocks(page, {
      storeOverrides: {
        plan: "pro",
        subscription_status: "trial",
        plan_expires_at: "2026-12-18T15:00:00.000Z",
      },
    });

    await page.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });

    const dialog = page.getByTestId("bono-navideno-dialog");
    await expect(dialog).toBeVisible({ timeout: 10000 });

    const img = page.getByTestId("bono-navideno-image");
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute("src", "/images/promos/bono-navideno-2026.webp");
    await expect(img).toHaveAttribute("alt", /Bono navideño DIZI.*50%/i);
    await expect(img).toHaveAttribute("decoding", "async");
    await expect(img).toHaveAttribute("fetchpriority", "high");

    // Verificar contenedor con aspect-ratio 4/5 reservado y precarga en <head>
    const frame = page.getByTestId("bono-navideno-image-frame");
    await expect(frame).toBeVisible();
    const preloadCount = await page.locator('link[rel="preload"][data-preload="bono-navideno"]').count();
    expect(preloadCount).toBe(1);

    // Verificar que la imagen cargó realmente (naturalWidth > 0)
    await expect
      .poll(async () => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);

    // Verificar botón WhatsApp
    const waLink = page.getByTestId("bono-navideno-whatsapp");
    await expect(waLink).toBeVisible();
    const href = await waLink.getAttribute("href");
    expect(href).toBeTruthy();
    expect(href!).toContain("https://wa.me/51925176472?text=");
    const decoded = decodeURIComponent(href!.split("?text=")[1]);
    expect(decoded).toContain("Tienda Prueba F69");
    expect(decoded).toContain("/t/tienda-prueba-f69");
    expect(decoded.toLowerCase()).toContain("quiero el bono navideño");

    // Verificar que el diálogo entra limpio en 375 px sin desborde horizontal
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(375);

    if (process.env.F69_CAPTURE_DIR) {
      fs.mkdirSync(process.env.F69_CAPTURE_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(process.env.F69_CAPTURE_DIR, "f69-bono-375px.png"),
      });
    }

    // Cerrar con botón X
    await page.getByTestId("bono-navideno-close").click();
    await expect(dialog).toBeHidden();

    // Verificar persistencia en localStorage (fecha Lima 2026-12-11) y que no reaparece al recargar
    const storedDate = await page.evaluate(
      (id) => localStorage.getItem(`dizi_bono_navideno_seen_${id}`),
      STORE_ID,
    );
    expect(storedDate).toBe("2026-12-11");

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Tienda Prueba F69").first()).toBeVisible({ timeout: 10000 });
    await expect(dialog).toHaveCount(0);
  });

  test("E2: vista escritorio 1280 px muestra el flyer completo y botones visibles sin recortes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setupF69Mocks(page, {
      storeOverrides: {
        plan: "semilla",
        subscription_status: "active",
        plan_expires_at: null,
      },
    });

    await page.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });

    const dialog = page.getByTestId("bono-navideno-dialog");
    await expect(dialog).toBeVisible({ timeout: 10000 });

    const img = page.getByTestId("bono-navideno-image");
    await expect
      .poll(async () => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);

    const waBtn = page.getByTestId("bono-navideno-whatsapp");
    const dialogBox = await dialog.boundingBox();
    const waBox = await waBtn.boundingBox();
    expect(dialogBox).not.toBeNull();
    expect(waBox).not.toBeNull();
    expect(dialogBox!.width).toBeLessThanOrEqual(440);
    expect(waBox!.y + waBox!.height).toBeLessThanOrEqual(800);

    if (process.env.F69_CAPTURE_DIR) {
      fs.mkdirSync(process.env.F69_CAPTURE_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(process.env.F69_CAPTURE_DIR, "f69-bono-1280px.png"),
      });
    }
  });

  test("E3: prioridad con SemillaNoticeDialog — nunca 2 modales a la vez", async ({ page }) => {
    await setupF69Mocks(page, {
      storeOverrides: {
        plan: "semilla",
        subscription_status: "active",
        plan_expires_at: null,
      },
      markSemillaSeen: false,
    });

    await page.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });

    const semillaDialog = page.getByTestId("semilla-notice-dialog");
    const bonoDialog = page.getByTestId("bono-navideno-dialog");

    // Primero solo SemillaNoticeDialog; el bono NO está montado todavía
    await expect(semillaDialog).toBeVisible({ timeout: 10000 });
    await expect(bonoDialog).toHaveCount(0);

    // Al cerrar SemillaNoticeDialog, aparece BonoNavidenoDialog ordenadamente
    await page.getByTestId("semilla-notice-entendido").click();
    await expect(semillaDialog).toBeHidden();
    await expect(bonoDialog).toBeVisible({ timeout: 5000 });
  });

  test("E4: tienda pagando al día NO ve el popup", async ({ page }) => {
    // Caso 1: pagando al día
    await setupF69Mocks(page, {
      storeOverrides: {
        plan: "pro",
        subscription_status: "active",
        plan_expires_at: "2026-12-30T15:00:00.000Z",
      },
    });
    await page.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Tienda Prueba F69").first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("bono-navideno-dialog")).toHaveCount(0);
  });

  test("E5: el 24 dic 23:59 Lima se ve y el 25 dic 00:00 Lima deja de salir solo", async ({
    browser,
  }) => {
    const ctxActive = await browser.newContext();
    const pageActive = await ctxActive.newPage();
    await setupF69Mocks(pageActive, {
      fixedNowIso: "2026-12-25T04:59:00.000Z", // 24 dic 23:59:00 Lima
      storeOverrides: {
        plan: "semilla",
        subscription_status: "active",
        plan_expires_at: null,
      },
    });
    await pageActive.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });
    await expect(pageActive.getByTestId("bono-navideno-dialog")).toBeVisible({ timeout: 10000 });
    await ctxActive.close();

    const ctxExpired = await browser.newContext();
    const pageExpired = await ctxExpired.newPage();
    await setupF69Mocks(pageExpired, {
      fixedNowIso: "2026-12-25T05:00:00.000Z", // 25 dic 00:00:00 Lima
      storeOverrides: {
        plan: "semilla",
        subscription_status: "active",
        plan_expires_at: null,
      },
    });
    await pageExpired.goto("/admin/dashboard", { waitUntil: "domcontentloaded" });
    await expect(pageExpired.getByText("Tienda Prueba F69").first()).toBeVisible({ timeout: 10000 });
    await expect(pageExpired.getByTestId("bono-navideno-dialog")).toHaveCount(0);
    await ctxExpired.close();
  });
});
