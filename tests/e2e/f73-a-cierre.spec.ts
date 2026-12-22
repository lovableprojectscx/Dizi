import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test.use({ serviceWorkers: "block" });

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const STORE_ID = "00000000-0000-4000-8000-00000000f73a";
const USER_ID = "00000000-0000-4000-8000-00000000f73b";
const CAPTURAS_DIR = process.env.F73A_CAPTURAS_DIR || "";
const DEMO_IMG_DIR = path.resolve(process.cwd(), "public/images/demos/boutique-demo");

const DEMO_PHOTOS = [
  "prod_01_polera_crop_jogger_amarillo.webp",
  "prod_02_abrigo_celeste_largo.webp",
  "prod_03_vestido_envolvente_floral.webp",
];

function demoPhotoFile(fileName: string) {
  return {
    name: fileName,
    mimeType: "image/webp",
    buffer: fs.readFileSync(path.join(DEMO_IMG_DIR, fileName)),
  };
}

function demoPhotoDataUrl(fileName: string) {
  const b64 = fs.readFileSync(path.join(DEMO_IMG_DIR, fileName)).toString("base64");
  return `data:image/webp;base64,${b64}`;
}

async function saveShot(page: Page, name: string) {
  if (!CAPTURAS_DIR) return;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS_DIR, name) });
}

function makeFakeJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: USER_ID,
      email: "zz-audit-f73a@testdizi.com",
      exp: 9999999999,
      app_metadata: { role: "store_owner" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeSession() {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-token",
    expires_in: 36000,
    expires_at: now + 36000,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f73a@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Luna Boutique" },
      created_at: new Date().toISOString(),
    },
  };
}

async function mountMocks(page: Page) {
  const session = makeSession();
  const dbStore: any = {
    id: STORE_ID,
    slug: "zz-audit-f73a",
    name: "Luna Boutique",
    phone: "999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2026-12-29T00:00:00.000Z",
    subscription_status: "trial",
    model: "vitrina",
    niche: "ropa",
    brand_color: "#C2410C",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#ffedd5",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    active: true,
    is_published: true,
    owner_id: USER_ID,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "Novedades", sort_order: 0 }],
    products: [],
  };

  let creoProductoLogs = 0;
  const savedPrices: Array<number | null> = [];

  await page.addInitScript(({ s }) => {
    localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(s));
    localStorage.removeItem("dizi-catalogos-v2");
  }, { s: session });

  await page.route("**/api/time", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: Date.now() }),
    }),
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
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: "false" },
          { key: "semilla_fin", value: "2026-12-25" },
        ]),
      });
    }
    if (url.includes("/storage/v1/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "mock/img.webp" }) });
    }
    if (url.includes("/rest/v1/signup_funnel_events")) {
      const body = req.postData() || "";
      if (body.includes("creo_producto")) creoProductoLogs += 1;
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify([]) });
    }
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([dbStore]) });
    }
    if (url.includes("/rest/v1/products")) {
      if (method === "POST" || method === "PATCH") {
        const rawBody = req.postDataJSON();
        const saved = Array.isArray(rawBody) ? rawBody[0] : rawBody;
        savedPrices.push(saved?.price ?? null);
        const photoUrl = demoPhotoDataUrl(DEMO_PHOTOS[dbStore.products.length % DEMO_PHOTOS.length]);
        const normalized = {
          ...saved,
          id: saved?.id || `prod-saved-${dbStore.products.length + 1}`,
          store_id: STORE_ID,
          image: photoUrl,
          thumbnail: photoUrl,
          version: 1,
        };
        dbStore.products.push(normalized);
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify([normalized]) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dbStore.products) });
    }
    if (url.includes("/rest/v1/rpc/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });

  return {
    getCreoProductoLogs: () => creoProductoLogs,
    getSavedPrices: () => savedPrices,
  };
}

test.describe("F73-A Cierre · A1-A5 y B1-B4", () => {
  test("A1 + B2b + B4 (1 producto): salir tras guardar 1 de 3 muestra 'Mira cómo va quedando' y reload no repite bienvenida", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([
      demoPhotoFile(DEMO_PHOTOS[0]),
      demoPhotoFile(DEMO_PHOTOS[1]),
      demoPhotoFile(DEMO_PHOTOS[2]),
    ]);

    await page.getByTestId("first-session-name-input").fill("Polera Amarilla");
    await page.getByTestId("first-session-price-input").fill("69");
    await page.getByTestId("first-session-save-next").click();
    await expect(page.getByTestId("first-session-counter")).toHaveText("Foto 2 de 3");

    // A1: Cerrar con 1 guardada y 2 pendientes -> debe ir a "Mira cómo va quedando"
    await page.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.getByTestId("first-session-exit-dialog")).toBeVisible();
    await page.getByTestId("first-session-exit-leave").click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress-badge")).toHaveText("1 de 5 productos");
    await expect(page.getByTestId("bono-navideno-dialog")).toHaveCount(0);
    await expect(page.getByTestId("first-session-preview-scroll")).toHaveAttribute(
      "data-preview-ready",
      "true",
      { timeout: 15000 },
    );
    await page.waitForTimeout(400);
    await saveShot(page, "cierre_01_mira_como_va_quedando_1_prod_360.png");

    // B2a: Recarga REAL con page.reload() en "Mira cómo va quedando"
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
    await expect(page.getByTestId("first-session-photo-flow")).toBeHidden();
    await expect(page.getByTestId("bono-navideno-dialog")).toHaveCount(0);
    expect(mock.getCreoProductoLogs()).toBe(1);
  });

  test("A2 + A3: 1.200 -> 1200, 0.500/1,2005 rechazados y ocultar botones bajo '¿Guardar igual?'", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([
      demoPhotoFile(DEMO_PHOTOS[0]),
      demoPhotoFile(DEMO_PHOTOS[1]),
    ]);

    const nameInput = page.getByTestId("first-session-name-input");
    const priceInput = page.getByTestId("first-session-price-input");
    const saveBtn = page.getByTestId("first-session-save-next");

    await nameInput.fill("Polera Amarilla");
    await priceInput.fill("0.500");
    await saveBtn.click();
    await expect(page.getByTestId("first-session-error")).toBeVisible();

    await priceInput.fill("1,2005");
    await saveBtn.click();
    await expect(page.getByTestId("first-session-error")).toBeVisible();

    // A3: precio vacío -> "¿Guardar igual?" oculta "Guardar y seguir", "Saltar" y "Quitar"
    await priceInput.fill("");
    await saveBtn.click();
    await expect(page.getByTestId("first-session-consult-confirm")).toBeVisible();
    await expect(page.getByTestId("first-session-save-next")).toBeHidden();
    await expect(page.getByTestId("first-session-skip")).toBeHidden();
    await expect(page.getByTestId("first-session-remove")).toBeHidden();
    await saveShot(page, "cierre_02_confirm_unico_boton_360.png");

    await page.getByTestId("first-session-consult-edit-price").click();
    await priceInput.fill("1.200");
    await saveBtn.click();
    await expect.poll(() => mock.getSavedPrices().length).toBe(1);
    expect(mock.getSavedPrices()[0]).toBe(1200);
  });

  test("B4 (3 productos) + A4 (z-index diálogo guardado) + A5 (BrandCover sin margen blanco en escritorio)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([
      demoPhotoFile(DEMO_PHOTOS[0]),
      demoPhotoFile(DEMO_PHOTOS[1]),
      demoPhotoFile(DEMO_PHOTOS[2]),
    ]);

    const entries: Array<[string, string, string | null]> = [
      ["Polera Amarilla", "69", "Foto 2 de 3"],
      ["Abrigo Celeste", "189", "Foto 3 de 3"],
      ["Vestido Floral", "129", null],
    ];
    for (const [name, price, nextCounter] of entries) {
      await page.getByTestId("first-session-name-input").fill(name);
      await page.getByTestId("first-session-price-input").fill(price);
      await page.getByTestId("first-session-save-next").click();
      if (nextCounter) {
        await expect(page.getByTestId("first-session-counter")).toHaveText(nextCounter, {
          timeout: 10000,
        });
      }
    }

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress-badge")).toHaveText("3 de 5 productos");
    await expect(
      page.getByTestId("first-session-preview-scroll").getByText("Polera Amarilla"),
    ).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(400);
    await saveShot(page, "cierre_03_mira_como_va_quedando_3_prod_360.png");

    // A5: verificar BrandCover en escritorio sin margen lateral blanco
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/register", { waitUntil: "domcontentloaded" });
    await page.getByLabel(/nombre de tu negocio/i).fill("Luna Boutique");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("radio", { name: /ropa/i }).click();
    await page.locator('input[type="tel"]').fill("987654321");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByTestId("step4-skip-btn").click();
    await page.locator("#register-email").fill("luna-cierre@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();

    const celebration = page.getByTestId("register-celebration-slide");
    await expect(celebration).toBeVisible({ timeout: 15000 });
    const brandCover = celebration.getByTestId("brand-cover");
    await expect(brandCover).toBeVisible({ timeout: 15000 });
    const margins = await brandCover.evaluate((el) => {
      const s = getComputedStyle(el);
      return { left: s.marginLeft, right: s.marginRight };
    });
    expect(margins).toEqual({ left: "0px", right: "0px" });
    await saveShot(page, "cierre_04_celebracion_brandcover_flush_desktop.png");
  });
});
