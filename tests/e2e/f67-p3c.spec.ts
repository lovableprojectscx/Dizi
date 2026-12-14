import { test, expect, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f67c";
const STORE_ID = "00000000-0000-4000-8000-00000000f67d";

function savePath(fileName: string): string | null {
  const dir = process.env.F67_P3C_CAPTURE_DIR;
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, fileName);
}

function makeFakeJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: USER_ID,
      email: "zz-audit-f67p3c@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Kevin Cell" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67p3c",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67p3c@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Kevin Cell" },
      created_at: "2026-10-01T00:00:00.000Z",
    },
  };
}

function makeStore(storeOverrides: Record<string, unknown> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67p3c",
    name: "Kevin Cell",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: "/images/demos/celulares-demo/logo.webp",
    plan: "pro",
    plan_expires_at: "2026-12-20T15:00:00.000Z",
    subscription_status: "trial",
    es_interna: false,
    model: "grid",
    niche: "tecnologia",
    brand_color: "#1D4ED8",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#dbeafe",
    border_radius: "12px",
    img_shape: "rounded",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: null,
    banners: [],
    active: true,
    is_published: true,
    created_at: "2026-11-25T15:00:00.000Z",
    updated_at: "2026-12-10T00:00:00.000Z",
    whatsapp_clicks: 12,
    views: 88,
    show_featured: true,
    onboarding_completed: true,
    bio_links_enabled: true,
    categories: [{ id: `${STORE_ID}-cat-1`, store_id: STORE_ID, name: "Celulares", sort_order: 0 }],
    products: [
      {
        id: `${STORE_ID}-prod-corto`,
        store_id: STORE_ID,
        name: "Cargador USB-C",
        price: 79,
        original_price: null,
        is_on_sale: false,
        category_id: `${STORE_ID}-cat-1`,
        image: "/images/demos/celulares-demo/prod_06_cargador_gan.webp",
        visible: true,
        is_sample: false,
        sort_order: 1,
        tags: [],
        variations: [],
        wholesale_tiers: [],
      },
      {
        id: `${STORE_ID}-prod-cuadrada`,
        store_id: STORE_ID,
        name: "Combo Regalo Audífonos Inalámbricos + Cargador Rápido 35W",
        price: 189,
        original_price: null,
        is_on_sale: false,
        category_id: `${STORE_ID}-cat-1`,
        image: "/images/demos/celulares-demo/prod_03_auriculares_pro.webp",
        visible: true,
        is_sample: false,
        sort_order: 2,
        tags: [],
        variations: [],
        wholesale_tiers: [],
      },
      {
        id: `${STORE_ID}-prod-vertical`,
        store_id: STORE_ID,
        name: "Abrigo Celeste Largo Colección Invierno",
        price: 4299,
        original_price: 4699,
        is_on_sale: true,
        category_id: `${STORE_ID}-cat-1`,
        image: "/images/demos/boutique-demo/prod_02_abrigo_celeste_largo.webp",
        visible: true,
        is_sample: false,
        sort_order: 3,
        tags: [],
        variations: [],
        wholesale_tiers: [],
      },
      {
        id: `${STORE_ID}-prod-horizontal`,
        store_id: STORE_ID,
        name: "Kit Setup Home Office Completo",
        price: 2599,
        original_price: 2999,
        is_on_sale: true,
        category_id: `${STORE_ID}-cat-1`,
        image: "/images/demos/celulares-demo/banner_main.webp",
        visible: true,
        is_sample: false,
        sort_order: 4,
        tags: [],
        variations: [],
        wholesale_tiers: [],
      },
      {
        id: `${STORE_ID}-prod-sin-foto`,
        store_id: STORE_ID,
        name: "Caja Sorpresa Navideña",
        price: 129,
        original_price: null,
        is_on_sale: false,
        category_id: `${STORE_ID}-cat-1`,
        image: "",
        visible: true,
        is_sample: false,
        sort_order: 5,
        tags: [],
        variations: [],
        wholesale_tiers: [],
      },
    ],
    ...storeOverrides,
  };
}

async function setupMarketingMocks(
  page: Page,
  opts: { nowIso?: string; storeOverrides?: Record<string, unknown> } = {},
) {
  const session = makeAuthSession();
  const storeObj = makeStore(opts.storeOverrides);
  const nowIso = opts.nowIso ?? "2026-12-14T15:00:00.000Z";

  await page.clock.install({ time: new Date(nowIso) });

  await page.route("**/api/time*", async (route: Route) => {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: new Date(nowIso).getTime() }),
    });
  });

  await page.addInitScript(
    ({ sess, host, id }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      const limaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(
        new Date(),
      );
      localStorage.setItem(`dizi_bono_navideno_seen_${id}`, limaToday);
    },
    { sess: session, host: SUPA_HOST, id: STORE_ID },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route: Route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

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
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeObj]),
      });
    }
    if (url.includes("/rest/v1/share_events") && method === "POST") {
      return route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

async function saveCanvasPng(page: Page, fileName: string) {
  const out = savePath(fileName);
  if (!out) return;
  const dataUrl = await page.getByTestId("share-image-canvas").evaluate((c) => {
    return (c as HTMLCanvasElement).toDataURL("image/png");
  });
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  fs.writeFileSync(out, Buffer.from(base64, "base64"));
}

test.describe("F67-P3C · Estilo Navidad en Promociona (movil-android 390×844)", () => {
  test("1. Vigencia 1–25 dic vs 26 dic, 'Crear para Navidad' elige estilo 'navidad' con etiqueta vacía y contraste text-dizi-ink", async ({
    page,
  }) => {
    // A) 14 dic Lima -> aparece estilo Navidad
    await setupMarketingMocks(page, { nowIso: "2026-12-14T15:00:00.000Z" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/marketing", { waitUntil: "networkidle" });

    // StylePreviewStrip incluye tarjeta Navidad
    const stripNavidad = page.getByTestId("style-preview-card-navidad");
    await stripNavidad.scrollIntoViewIfNeeded();
    await expect(stripNavidad).toBeVisible();

    // "Crear para Navidad" -> elegir producto -> abre con estilo "navidad" y etiqueta vacía
    const navIdeaBtn = page.getByRole("button", { name: /crear para navidad/i });
    await navIdeaBtn.scrollIntoViewIfNeeded();
    await navIdeaBtn.click();

    const picker = page.getByTestId("idea-product-picker-dialog");
    await expect(picker).toBeVisible();
    await picker.getByTestId("idea-picker-product-option").filter({ hasText: "Cargador USB-C" }).click();

    const dialog = page.getByTestId("share-image-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^Navidad/i })).toHaveClass(/border-primary/);
    await expect(dialog.getByTestId("share-promo-badge-input")).toHaveValue("");

    const footerBtn = dialog.getByTestId("share-dialog-footer").getByRole("button").first();
    await expect(footerBtn).toBeEnabled({ timeout: 15000 });
    const footerBox = await footerBtn.boundingBox();
    expect(footerBox).not.toBeNull();
    expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(844);

    const btnColor = await footerBtn.evaluate((el) => window.getComputedStyle(el).color);
    expect(btnColor).not.toBe("rgb(255, 255, 255)");

    // B) 26 dic Lima -> estilo Navidad NO aparece ni en miniaturas ni en el diálogo
    await setupMarketingMocks(page, { nowIso: "2026-12-26T15:00:00.000Z" });
    await page.goto("/admin/marketing", { waitUntil: "networkidle" });

    await expect(page.getByTestId("style-preview-card-navidad")).toHaveCount(0);
    await page
      .getByTestId("marketing-product-card")
      .filter({ hasText: "Cargador USB-C" })
      .click();

    const dialogAfter = page.getByTestId("share-image-dialog");
    await expect(dialogAfter).toBeVisible();
    await expect(dialogAfter.getByRole("button", { name: /^Navidad/i })).toHaveCount(0);
  });

  test("2. Capturas en 3 tamaños con foto CUADRADA (audífonos), VERTICAL (2:3), HORIZONTAL ancha (2:1 / 16:9) + descarga PNG válida", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await setupMarketingMocks(page, {
      nowIso: "2026-12-14T15:00:00.000Z",
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/marketing", { waitUntil: "networkidle" });

    const dialog = page.getByTestId("share-image-dialog");

    // 1) Foto CUADRADA (audífonos 1:1) en los 3 tamaños (Historia, Publicación, Cuadrada)
    await page
      .getByTestId("marketing-product-card")
      .filter({ hasText: "Combo Regalo Audífonos" })
      .click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /^Navidad/i }).click();
    await expect(dialog.getByRole("button", { name: /descargar imagen/i })).toBeEnabled({
      timeout: 15000,
    });
    await page.waitForTimeout(300);

    // Captura del modal móvil y canvas Historia
    const pModal = savePath("navidad-modal-390.png");
    if (pModal) await page.screenshot({ path: pModal, fullPage: false });
    await saveCanvasPng(page, "navidad-cuadrada-historia.png");

    await dialog.getByRole("button", { name: "Publicación", exact: true }).click();
    await page.waitForTimeout(200);
    await saveCanvasPng(page, "navidad-cuadrada-publicacion.png");

    await dialog.getByRole("button", { name: "Cuadrada", exact: true }).click();
    await page.waitForTimeout(200);
    await saveCanvasPng(page, "navidad-cuadrada-cuadrada.png");

    // Descarga real PNG (> 0 bytes)
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: /descargar imagen/i }).click(),
    ]);
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    const fileBuf = fs.readFileSync(downloadedPath!);
    expect(fileBuf.length).toBeGreaterThan(1000);
    expect(fileBuf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // 2) Foto VERTICAL (711x1067 con oferta) en los 3 tamaños
    await page
      .getByTestId("marketing-product-card")
      .filter({ hasText: "Abrigo Celeste Largo" })
      .click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /^Navidad/i }).click();
    await expect(dialog.getByRole("button", { name: /descargar imagen/i })).toBeEnabled({
      timeout: 15000,
    });
    await page.waitForTimeout(300);
    await saveCanvasPng(page, "navidad-vertical-historia.png");
    await dialog.getByRole("button", { name: "Publicación", exact: true }).click();
    await page.waitForTimeout(200);
    await saveCanvasPng(page, "navidad-vertical-publicacion.png");
    await dialog.getByRole("button", { name: "Cuadrada", exact: true }).click();
    await page.waitForTimeout(200);
    await saveCanvasPng(page, "navidad-vertical-cuadrada.png");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // 3) Foto HORIZONTAL ancha (1200x600 -> clamped 4:3 + blur) en los 3 tamaños
    await page.getByTestId("marketing-product-card").filter({ hasText: "Kit Setup Home Office" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /^Navidad/i }).click();
    await expect(dialog.getByRole("button", { name: /descargar imagen/i })).toBeEnabled({
      timeout: 15000,
    });
    await page.waitForTimeout(300);
    await saveCanvasPng(page, "navidad-horizontal-historia.png");
    await dialog.getByRole("button", { name: "Publicación", exact: true }).click();
    await page.waitForTimeout(200);
    await saveCanvasPng(page, "navidad-horizontal-publicacion.png");
    await dialog.getByRole("button", { name: "Cuadrada", exact: true }).click();
    await page.waitForTimeout(200);
    await saveCanvasPng(page, "navidad-horizontal-cuadrada.png");
  });

  test("3. Sin foto ni logo dibuja ícono de regalo y solo el nombre de la tienda en los 3 tamaños, permitiendo descargar PNG", async ({
    page,
  }) => {
    await setupMarketingMocks(page, {
      nowIso: "2026-12-14T15:00:00.000Z",
      storeOverrides: { logo: null },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/marketing", { waitUntil: "networkidle" });

    await page
      .getByTestId("marketing-product-card")
      .filter({ hasText: "Caja Sorpresa Navideña" })
      .click();

    const dialog = page.getByTestId("share-image-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /^Navidad/i }).click();
    await expect(dialog.getByRole("button", { name: /descargar imagen/i })).toBeEnabled({
      timeout: 15000,
    });
    await page.waitForTimeout(300);

    await saveCanvasPng(page, "navidad-sin-foto-historia.png");
    await dialog.getByRole("button", { name: "Publicación", exact: true }).click();
    await page.waitForTimeout(200);
    await saveCanvasPng(page, "navidad-sin-foto-publicacion.png");
    await dialog.getByRole("button", { name: "Cuadrada", exact: true }).click();
    await page.waitForTimeout(200);
    await saveCanvasPng(page, "navidad-sin-foto-cuadrada.png");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: /descargar imagen/i }).click(),
    ]);
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    expect(fs.statSync(downloadedPath!).size).toBeGreaterThan(1000);
  });
});
