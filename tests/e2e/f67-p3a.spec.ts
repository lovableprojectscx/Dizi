import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f67a";
const STORE_ID = "00000000-0000-4000-8000-00000000f67b";

function savePath(fileName: string): string | null {
  const dir = process.env.F67_P3A_CAPTURE_DIR;
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, fileName);
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f67p3a@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Tienda Prueba F67-P3A" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67p3a",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67p3a@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Tienda Prueba F67-P3A" },
      created_at: "2026-10-01T00:00:00.000Z",
    },
  };
}

function makeProducts(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `${STORE_ID}-prod-${idx + 1}`,
    store_id: STORE_ID,
    name: `Producto Prueba ${idx + 1}`,
    price: 49 + idx,
    category_id: `${STORE_ID}-cat-1`,
    image: "/images/demos/celulares-demo/prod_01_smartphone_pro.webp",
    visible: true,
    is_sample: false,
    sort_order: idx,
    tags: [],
    variations: [],
    wholesale_tiers: [],
    created_at: "2026-11-25T15:00:00Z",
    updated_at: "2026-12-10T15:00:00Z",
  }));
}

function makeStore(productCount: number, overrides: Record<string, unknown> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67p3a",
    name: "Tienda Prueba F67-P3A",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
    subscription_status: "trial",
    es_interna: false,
    model: "grid",
    niche: "ropa",
    brand_color: "#312E81",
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
    created_at: "2026-11-25T15:00:00.000Z",
    updated_at: "2026-12-10T00:00:00.000Z",
    whatsapp_clicks: 12,
    views: 88,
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
    categories: [{ id: `${STORE_ID}-cat-1`, store_id: STORE_ID, name: "General", sort_order: 0 }],
    products: makeProducts(productCount),
    ...overrides,
  };
}

async function setupAdminMocks(
  page: Page,
  productCount: number,
  opts: {
    storeOverrides?: Record<string, unknown>;
    markBonoSeen?: boolean;
    fixedNowIso?: string;
  } = {},
) {
  const session = makeAuthSession();
  const storeObj = makeStore(productCount, opts.storeOverrides);
  const fixedNowIso = opts.fixedNowIso ?? "2026-12-13T20:00:00.000Z";

  if (opts.fixedNowIso) {
    await page.clock.install({ time: new Date(fixedNowIso) });
  }

  await page.addInitScript(
    ({ sess, host, id, markBono }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_metrics_how_it_works_seen_v1", "1");
      if (markBono) {
        const limaToday = new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Lima",
        }).format(new Date());
        localStorage.setItem(`dizi_bono_navideno_seen_${id}`, limaToday);
      }
      // Interceptar portapapeles para validar copiado en headless
      const writes: string[] = [];
      localStorage.setItem("dizi_clipboard_writes", JSON.stringify(writes));
      if (navigator.clipboard) {
        navigator.clipboard.writeText = async (txt: string) => {
          writes.push(txt);
          localStorage.setItem("dizi_clipboard_writes", JSON.stringify(writes));
        };
      }
    },
    { sess: session, host: SUPA_HOST, id: STORE_ID, markBono: opts.markBonoSeen ?? true },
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
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: false },
          { key: "pausa_desde", value: null },
          { key: "semilla_fin", value: "2026-12-25" },
        ]),
      });
    }
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeObj]),
      });
    }
    if (url.includes("/rest/v1/rpc/claim_trial_rewards")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    if (url.includes("/rest/v1/survey_responses")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

async function mountRegisterProductionProxy(page: Page) {
  await page.route("https://dizi.idenza.site/**", async (route) => {
    const reqUrl = new URL(route.request().url());
    const localUrl = `http://localhost:5173${reqUrl.pathname}${reqUrl.search}`;
    const res = await page.request.fetch(localUrl, {
      method: route.request().method(),
      headers: route.request().headers(),
    });
    const body = await res.body();
    await route.fulfill({
      status: res.status(),
      headers: res.headers(),
      body,
    });
  });
}

test.describe("F67 Parte 3A · Primer ingreso, Inicio y Menú Más", () => {
  test("E1: Registro completo hasta el panel sin doble modal ni bono día 0 (390x844)", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 390, height: 844 });
    await mountRegisterProductionProxy(page);

    const session = makeAuthSession();
    const todayIso = new Date().toISOString();
    let createdStore: any = null;

    await page.route(`https://${SUPA_HOST}/**`, async (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/auth/v1/signup")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(session),
        });
      }
      if (url.includes("/auth/v1/user")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(session.user),
        });
      }
      if (url.includes("/rest/v1/rpc/check_slug_available")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: "true" });
      }
      if (url.includes("/rest/v1/rpc/initialize_store")) {
        const body = route.request().postDataJSON() || {};
        createdStore = makeStore(0, {
          id: body.p_id || STORE_ID,
          slug: body.p_slug || "modas-rosa",
          name: body.p_name || "Modas Rosa",
          phone: body.p_phone || "51987111222",
          created_at: todayIso,
          plan: "pro",
          subscription_status: "trial",
          plan_expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
          bio_links_enabled: false,
        });
        return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      }
      if (url.includes("/rest/v1/stores") && method === "PATCH") {
        const patch = route.request().postDataJSON() || {};
        if (createdStore) Object.assign(createdStore, patch);
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(createdStore ? [createdStore] : []),
        });
      }
      if (url.includes("/rest/v1/stores")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(createdStore ? [createdStore] : []),
        });
      }
      if (url.includes("/rest/v1/app_config")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            { key: "pausa_activa", value: false },
            { key: "semilla_fin", value: "2026-12-25" },
          ]),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    // Paso 1
    await page.locator("#register-store-name").fill("Modas Rosa");
    await page.getByRole("button", { name: "Continuar" }).click();

    // Paso 2: Continuar deshabilitado hasta elegir rubro
    const step2Continuar = page.getByRole("button", { name: "Continuar" });
    await expect(step2Continuar).toBeDisabled();
    await page.locator('button[data-niche="ropa"]').click();

    // Paso 3
    await page.locator('input[type="tel"]').waitFor({ timeout: 5000 });
    await page.locator('input[type="tel"]').fill("987111222");
    await page.getByRole("button", { name: "Continuar" }).click();

    // Paso 4
    await page.getByTestId("step4-skip-btn").click();

    // Paso 5
    await page.locator("#register-email").fill("zz-audit-rosa@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();

    // Paso 6: Celebración muestra "Ir al panel de inicio" sin ?plan= y dominio real
    await expect(page.getByTestId("register-celebration-slide")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("celebration-store-link")).toContainText("dizi.idenza.site/t/modas-rosa");
    await expect(page.getByTestId("celebration-go-admin-btn")).toBeVisible();
    await expect(page.getByTestId("celebration-go-admin-btn")).toHaveText("Administrar mi tienda");

    // Al ir a "Subir mis productos" (/admin/productos?bienvenida=1&modo=fotos): SIN BonoNavidenoDialog
    await expect(page.getByRole("button", { name: /Subir mis productos/i })).toBeVisible();
    await page.getByRole("button", { name: /Subir mis productos/i }).click();
    await page.waitForURL(/\/admin\/productos\?bienvenida=1/, { timeout: 10000 });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("bono-navideno-dialog")).toHaveCount(0);

    const shotModal = savePath("despues-registro-1modal-390.png");
    if (shotModal) await page.screenshot({ path: shotModal });

    // Cerrar bienvenida y entrar a Inicio: día 0 sin productos tampoco abre bono
    await page.getByRole("button", { name: "Cerrar" }).click();
    await page.locator('nav a[href="/admin/dashboard"]').click();
    await page.waitForURL(/\/admin\/dashboard/, { timeout: 10000 });
    await expect(page.getByTestId("share-store-card")).toBeVisible();
    await expect(page.getByTestId("bono-navideno-dialog")).toHaveCount(0);
  });

  test("E2: Inicio con 0 productos — PDF desactivado, aviso, hover contraste y CompletaTuTienda recalcula (390x844)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdminMocks(page, 0, {
      storeOverrides: { created_at: "2026-11-25T15:00:00.000Z" },
    });

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("share-store-card")).toBeVisible();

    // PDF desactivado + aviso visible
    const pdfBtn = page.getByTestId("btn-pdf");
    await expect(pdfBtn).toBeDisabled();
    await expect(page.getByTestId("pdf-zero-products-notice")).toHaveText(
      "Agrega al menos 1 producto para crear tu PDF",
    );

    // Botones secundarios claros y >= 44 px
    for (const id of ["btn-copy-link", "btn-qr", "btn-pdf", "btn-bio-link"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByTestId("btn-copy-link")).toContainText("Copiar enlace");
    await expect(page.getByTestId("btn-qr")).toContainText("Código QR");
    await expect(page.getByTestId("btn-pdf")).toContainText("Catálogo PDF");
    await expect(page.getByTestId("btn-bio-link")).toContainText("Link en Bio");

    // Hover sobre "Compartir" en 0 productos NO vuelve el texto blanco
    const mainShare = page.getByTestId("main-share-button");
    await mainShare.hover();
    const shareColors = await mainShare.evaluate((el) => {
      const s = window.getComputedStyle(el);
      return { color: s.color, bg: s.backgroundColor };
    });
    expect(shareColors.color).not.toBe("rgb(255, 255, 255)");

    const shotEmpty = savePath("despues-inicio-0prods-390.png");
    if (shotEmpty) await page.screenshot({ path: shotEmpty });

    // Descartar CompletaTuTienda en tienda elegible con productos: recalcula siguiente paso al instante
    await setupAdminMocks(page, 3, {
      storeOverrides: { created_at: "2026-11-25T15:00:00.000Z", logo: null, bio_links_enabled: false },
    });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("completa-tu-tienda-card")).toBeVisible();
    await page.getByRole("button", { name: "Cerrar tarjeta Completa tu tienda" }).click();
    await expect(page.getByTestId("completa-tu-tienda-card")).toHaveCount(0);
    await expect(page.getByTestId("next-step-section")).toHaveAttribute(
      "data-next-step-id",
      "promote",
    );
  });

  test("E3: Inicio con 15 productos — contraste coral, QR Dialog accesible y modal PDF fijo abajo (390x844)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdminMocks(page, 15);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });

    const mainShare = page.getByTestId("main-share-button");
    await expect(mainShare).toBeVisible();
    const shareColor = await mainShare.evaluate((el) => window.getComputedStyle(el).color);
    expect(shareColor).toBe("rgb(30, 27, 75)"); // text-dizi-ink (#1E1B4B)

    await page.getByTestId("share-store-card").scrollIntoViewIfNeeded();
    const shot15 = savePath("despues-inicio-15prods-390.png");
    if (shot15) await page.screenshot({ path: shot15 });

    // QR Dialog estándar: Escape cierra y devuelve foco
    const qrTrigger = page.getByTestId("btn-qr");
    await qrTrigger.click();
    const qrDialog = page.getByTestId("qr-dialog");
    await expect(qrDialog).toBeVisible();
    await expect(page.getByTestId("qr-dialog-image")).toBeVisible();
    const dlQrColor = await page
      .getByTestId("btn-download-qr")
      .evaluate((el) => window.getComputedStyle(el).color);
    expect(dlQrColor).toBe("rgb(30, 27, 75)");
    await page.waitForTimeout(300);
    const shotQr = savePath("despues-qr-390.png");
    if (shotQr) await page.screenshot({ path: shotQr });
    await page.keyboard.press("Escape");
    await expect(qrDialog).toBeHidden();

    // PDF modal: singular "1 categoría" y botón de descarga visible fijo abajo sin scroll
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-modal-counts")).toHaveText("15 productos · 1 categoría");
    await page.waitForTimeout(350);
    const pdfBtnBox = await page.getByTestId("pdf-generate-btn").boundingBox();
    expect(pdfBtnBox).not.toBeNull();
    expect(pdfBtnBox!.y + pdfBtnBox!.height).toBeLessThanOrEqual(844);
    const shotPdf = savePath("despues-pdf-modal-390.png");
    if (shotPdf) await page.screenshot({ path: shotPdf });
  });

  test("E4: Menú Más — X 44 px sin solape, cabecera fija, ítems >= 52 px, anti-animación y cierre al tocar fuera (390x844)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdminMocks(page, 15);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });

    await page.getByRole("button", { name: /Más/i }).click();
    const sheet = page.getByTestId("more-menu-sheet");
    await expect(sheet).toBeVisible();

    // Esperar a que termine la animación de apertura
    await expect(page.getByTestId("more-menu-items")).toHaveAttribute("data-interactive", "true", {
      timeout: 2000,
    });

    // Verificar X >= 44x44 y que NO se solapa con el nombre de la tienda
    const closeBox = await page.getByTestId("more-menu-close").boundingBox();
    const badgeBox = await page.getByTestId("more-menu-store-badge").boundingBox();
    expect(closeBox).not.toBeNull();
    expect(badgeBox).not.toBeNull();
    expect(closeBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeBox!.height).toBeGreaterThanOrEqual(44);
    const overlaps =
      closeBox!.x < badgeBox!.x + badgeBox!.width &&
      closeBox!.x + closeBox!.width > badgeBox!.x &&
      closeBox!.y < badgeBox!.y + badgeBox!.height &&
      closeBox!.y + closeBox!.height > badgeBox!.y;
    expect(overlaps).toBe(false);

    // Todos los ítems >= 52 px y texto "Ver mi Link en Bio"
    await expect(sheet).toContainText("Ver mi Link en Bio");
    await expect(sheet).not.toContainText("Ver mi Bio-Link Público");
    const itemBoxes = await page
      .locator('[data-testid="more-menu-items"] > a, [data-testid="more-menu-items"] > button')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    for (const h of itemBoxes) {
      expect(h).toBeGreaterThanOrEqual(52);
    }

    const shotMas = savePath("despues-menu-mas-390.png");
    if (shotMas) await page.screenshot({ path: shotMas });

    // Scroll al final y verificar que la X sigue visible arriba (sticky)
    await page.getByRole("button", { name: /Cerrar Sesión/i }).scrollIntoViewIfNeeded();
    const closeBoxAfterScroll = await page.getByTestId("more-menu-close").boundingBox();
    expect(closeBoxAfterScroll).not.toBeNull();
    expect(closeBoxAfterScroll!.y).toBeGreaterThanOrEqual(0);
    expect(closeBoxAfterScroll!.y).toBeLessThan(200);

    // Tocar fuera en el área oscura superior (y=40, x=195) cierra siempre el menú
    await page.mouse.click(195, 40);
    await expect(sheet).toBeHidden({ timeout: 3000 });
  });

  test("E5: Toaster arriba en celular (< 768 px) no tapa la barra inferior (390x844)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdminMocks(page, 15);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });

    await page.getByTestId("btn-copy-link").click();
    const toastEl = page.locator("[data-sonner-toast]").first();
    await expect(toastEl).toBeVisible();
    await page.waitForTimeout(300);

    const toastBox = await toastEl.boundingBox();
    const navBox = await page.locator("nav").last().boundingBox();
    expect(toastBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    expect(toastBox!.y + toastBox!.height).toBeLessThanOrEqual(navBox!.y);

    const shotToast = savePath("despues-toast-arriba-390.png");
    if (shotToast) await page.screenshot({ path: shotToast });
  });

  test("E6: Barra lateral a 800 px usa barra inferior (lg) y colapsada a 1280 px no deja letras sueltas", async ({
    page,
  }) => {
    // 800x900: barra inferior visible y sin barra lateral fija apretando el panel
    await page.setViewportSize({ width: 800, height: 900 });
    await setupAdminMocks(page, 15);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("panel-hero")).toBeVisible();
    await expect(page.locator("nav").last()).toBeVisible();
    await expect(page.locator('[data-sidebar="sidebar"]')).toHaveCount(0);

    const shot800 = savePath("despues-tablet-800.png");
    if (shot800) await page.screenshot({ path: shot800 });

    // 1280x800: barra lateral colapsada sin letras sueltas visibles
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('button[data-sidebar="trigger"]').click();
    await page.waitForTimeout(300);
    const hiddenLabelsCount = await page
      .locator('[data-sidebar="menu-button"] span')
      .evaluateAll((spans) =>
        spans.filter((s) => window.getComputedStyle(s).display !== "none").length,
      );
    expect(hiddenLabelsCount).toBe(0);

    const shot1280 = savePath("despues-sidebar-colapsada-1280.png");
    if (shot1280) await page.screenshot({ path: shot1280 });
  });

  test("E7: En catálogo público (/t/*) el Toaster sigue abajo como en master y en /admin/* sale arriba (390x844)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    // 1. Catálogo público (/t/zz-audit-f67p3a): aviso debe quedar abajo (data-y-position="bottom")
    const publicStorePayload = {
      id: STORE_ID,
      slug: "zz-audit-f67p3a",
      name: "Tienda Prueba F67-P3A",
      phone: "51999888777",
      country_code: "51",
      country_iso: "PE",
      plan: "pro",
      active: true,
      is_published: true,
      paused: false,
      model: "grid",
      niche: "moda",
      estilo_anterior: false,
      show_dizi_branding: true,
      categories: [{ id: "cat-pub-1", name: "Destacados" }],
      products: [
        {
          id: "prod-pub-1",
          name: "Producto Estrella Público",
          price: 89,
          description: "Producto de prueba catálogo público",
          category_id: "cat-pub-1",
          visible: true,
          is_sample: false,
          image: "/images/demos/celulares-demo/prod_01_smartphone_pro.webp",
          variations: [],
        },
      ],
      total_products_count: 1,
    };

    await page.addInitScript(() => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText = async () => {};
      }
      if ("share" in navigator) {
        Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      }
    });

    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(publicStorePayload),
      });
    });
    await page.route("**/rest/v1/rpc/record_store_event*", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
    });

    await page.goto("/t/zz-audit-f67p3a", { waitUntil: "networkidle" });
    await expect(page.getByText("Producto Estrella Público").first()).toBeVisible({ timeout: 15000 });
    await page.getByText("Producto Estrella Público").first().click();

    const shareProdBtn = page.locator('button[title="Compartir enlace de este producto"]');
    await expect(shareProdBtn).toBeVisible({ timeout: 8000 });
    await shareProdBtn.click();

    const publicToast = page.locator("[data-sonner-toast]").first();
    await expect(publicToast).toBeVisible();
    await page.waitForTimeout(250);
    await expect(page.locator("[data-sonner-toaster]").first()).toHaveAttribute(
      "data-y-position",
      "bottom",
    );
    const publicToastBox = await publicToast.boundingBox();
    expect(publicToastBox).not.toBeNull();
    expect(publicToastBox!.y).toBeGreaterThan(422);

    // 2. Panel /admin/dashboard: aviso sale arriba (data-y-position="top")
    await setupAdminMocks(page, 15);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId("btn-copy-link").click();

    const adminToast = page.locator("[data-sonner-toast]").first();
    await expect(adminToast).toBeVisible();
    await page.waitForTimeout(250);
    await expect(page.locator("[data-sonner-toaster]").first()).toHaveAttribute(
      "data-y-position",
      "top",
    );
    const adminToastBox = await adminToast.boundingBox();
    expect(adminToastBox).not.toBeNull();
    expect(adminToastBox!.y).toBeLessThan(200);
  });
});
