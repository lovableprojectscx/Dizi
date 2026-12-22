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
  "prod_04_vestido_midi_rojo_floral.webp",
  "prod_05_conjunto_top_lentejuelas.webp",
];

function demoPhotoFile(fileName: string) {
  return {
    name: fileName,
    mimeType: "image/webp",
    buffer: fs.readFileSync(path.join(DEMO_IMG_DIR, fileName)),
  };
}

function demoPhotoDataUrl(fileName: string) {
  return `data:image/webp;base64,${fs.readFileSync(path.join(DEMO_IMG_DIR, fileName)).toString("base64")}`;
}

async function saveShot(page: Page, name: string) {
  if (!CAPTURAS_DIR) return;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS_DIR, name) });
}

function makeSession() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ sub: USER_ID, email: "zz-audit-ultima@testdizi.com", exp: 9999999999, app_metadata: { role: "store_owner" } }),
  ).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: `${header}.${payload}.mock-sig`,
    refresh_token: "mock-refresh",
    expires_in: 36000,
    expires_at: now + 36000,
    token_type: "bearer",
    user: { id: USER_ID, aud: "authenticated", role: "authenticated", email: "zz-audit-ultima@testdizi.com", app_metadata: { role: "store_owner" }, user_metadata: {}, created_at: new Date().toISOString() },
  };
}

async function mountAdminMocks(page: Page, existingCount = 0) {
  const session = makeSession();
  const products = Array.from({ length: existingCount }, (_, idx) => {
    const img = demoPhotoDataUrl(DEMO_PHOTOS[idx % DEMO_PHOTOS.length]);
    return {
      id: `prod-existing-${idx + 1}`,
      store_id: STORE_ID,
      category_id: "cat-1",
      name: `Prenda ${idx + 1}`,
      price: 79 + idx * 10,
      is_on_sale: false,
      image: img,
      thumbnail: img,
      visible: true,
      is_sample: false,
      sort_order: idx,
      variations: [],
      wholesale_tiers: [],
      version: 1,
    };
  });

  const dbStore: any = {
    id: STORE_ID,
    slug: "tienda-ultima-pantalla-f73",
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
    products,
  };

  let shareEvents = 0;

  await page.addInitScript(({ s }) => {
    localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(s));
    localStorage.removeItem("dizi-catalogos-v2");
    sessionStorage.clear();
  }, { s: session });

  await page.route("**/api/time", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ now: Date.now() }) }));
  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    if (url.includes("/auth/v1/user")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
    if (url.includes("/auth/v1/token")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
    if (url.includes("/rest/v1/app_config")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ key: "pausa_activa", value: "false" }, { key: "semilla_fin", value: "2026-12-25" }]) });
    if (url.includes("/storage/v1/")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "mock/img.webp" }) });
    if (url.includes("/rest/v1/share_events") || url.includes("/rest/v1/rpc/log_share_event")) {
      shareEvents += 1;
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify([]) });
    }
    if (url.includes("/rest/v1/stores")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([dbStore]) });
    if (url.includes("/rest/v1/products")) {
      if (method === "POST" || method === "PATCH") {
        const body = req.postDataJSON();
        const saved = Array.isArray(body) ? body[0] : body;
        const img = demoPhotoDataUrl(DEMO_PHOTOS[dbStore.products.length % DEMO_PHOTOS.length]);
        const normalized = { ...saved, id: saved?.id || `prod-new-${dbStore.products.length + 1}`, store_id: STORE_ID, image: img, thumbnail: img, version: 1 };
        dbStore.products.push(normalized);
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify([normalized]) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dbStore.products) });
    }
    if (url.includes("/rest/v1/rpc/")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });

  return { getShareEvents: () => shareEvents };
}

test.describe("F73-A Última Pantalla (RF-73.16 a RF-73.21)", () => {
  test("RF-73.16 y RF-73.17a: ambos botones visibles sin deslizar a 360×800 y Pixel 7, link copia sin abrir ni registrar premio", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const mock = await mountAdminMocks(page);

    await page.goto("/register?plan=pro", { waitUntil: "domcontentloaded" });
    const longName = "Boutique de Moda Femenina y Accesorios Artesanales de Lima";
    await page.getByLabel(/nombre de tu negocio/i).fill(longName);
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("radio", { name: /ropa/i }).click();
    await page.locator('input[type="tel"]').fill("987654321");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByTestId("step4-skip-btn").click();
    await page.locator("#register-email").fill("ultima@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();

    await expect(page.getByTestId("register-celebration-slide")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("celebration-plan-line")).toContainText("Pro");
    await expect(page.getByTestId("celebration-store-link")).toBeVisible();

    // Tocar el link copia y NO abre pestaña nueva ni registra premio
    await page.getByTestId("celebration-store-link").click();
    await expect(page.getByText("Link copiado")).toBeVisible({ timeout: 5000 });
    expect(mock.getShareEvents()).toBe(0);

    // Ambos botones caben en 360×800 sin deslizar
    const uploadBox = await page.getByTestId("celebration-choose-5-photos-btn").boundingBox();
    const adminBox = await page.getByTestId("celebration-go-admin-btn").boundingBox();
    expect(uploadBox).not.toBeNull();
    expect(adminBox).not.toBeNull();
    expect((adminBox?.y ?? 999) + (adminBox?.height ?? 0)).toBeLessThanOrEqual(800);
    await saveShot(page, "ultima_01_celebracion_360_plan_largo.png");

    await page.setViewportSize({ width: 412, height: 915 });
    await page.waitForTimeout(200);
    await saveShot(page, "ultima_02_celebracion_pixel7.png");
  });

  test("RF-73.18 + RF-73.20 (1 producto) + RF-73.21 #6: picker nuevo, botones 1-4 y vista previa abre desde arriba", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountAdminMocks(page, 0);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Elige tus fotos")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Con una basta. Con 5 tu tienda ya se ve completa.")).toBeVisible();

    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(DEMO_PHOTOS[0])]);
    await page.getByTestId("first-session-name-input").fill("Polera Amarilla");
    await page.getByTestId("first-session-price-input").fill("69");
    await page.getByTestId("first-session-save-next").click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-add-more")).toHaveText(/Agregar más productos/);
    await expect(page.getByTestId("first-session-share")).toHaveText(/Compartir mi tienda/);
    await expect(page.getByTestId("first-session-edit-last")).toBeVisible();
    await expect(page.getByTestId("first-session-go-dashboard")).toHaveText(/Administrar mi tienda/);

    // RF-73.21 #6: abre desde arriba (scrollTop === 0) y enlaza a la tienda real en nueva pestaña
    const scrollTop = await page.getByTestId("first-session-preview-scroll").evaluate((el) => el.scrollTop);
    expect(scrollTop).toBe(0);
    await expect(page.getByTestId("first-session-preview-link")).toHaveAttribute("target", "_blank");
    await expect(page.getByTestId("bono-navideno-dialog")).toHaveCount(0);
    await saveShot(page, "ultima_03_mira_1_producto_360.png");
  });

  test("RF-73.20 (5 productos): naranja es 'Compartir mi tienda', 'Copiar link' registra una sola vez", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const mock = await mountAdminMocks(page, 4);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(DEMO_PHOTOS[4])]);
    await page.getByTestId("first-session-name-input").fill("Conjunto Lentejuelas");
    await page.getByTestId("first-session-price-input").fill("149");
    await page.getByTestId("first-session-save-next").click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress-badge")).toHaveText("5 productos");
    await expect(page.getByTestId("first-session-share")).toHaveText(/Compartir mi tienda/);
    await expect(page.getByTestId("first-session-add-more")).toHaveText(/Agregar más productos/);
    await expect(page.getByTestId("first-session-copy-link")).toBeVisible();
    await saveShot(page, "ultima_04_mira_5_productos_360.png");

    // Copiar dos veces -> solo registra 1 evento
    await page.getByTestId("first-session-copy-link").click();
    await page.getByTestId("first-session-copy-link").click();
    await expect.poll(() => mock.getShareEvents()).toBe(1);
  });
});
