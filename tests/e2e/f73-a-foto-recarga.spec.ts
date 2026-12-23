import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test.use({ serviceWorkers: "block" });

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const STORE_ID = "00000000-0000-4000-8000-00000000f73f";
const USER_ID = "00000000-0000-4000-8000-00000000f73e";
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

function makeFakeJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: USER_ID,
      email: "zz-audit-f73foto@testdizi.com",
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
      email: "zz-audit-f73foto@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Luna Boutique" },
      created_at: new Date().toISOString(),
    },
  };
}

function makeStore(existingCount = 0) {
  const products = Array.from({ length: existingCount }, (_, idx) => ({
    id: `prod-existing-${idx + 1}`,
    store_id: STORE_ID,
    category_id: "cat-1",
    name: `Prenda Existente ${idx + 1}`,
    price: 59 + idx * 10,
    original_price: null,
    is_on_sale: false,
    image: `https://${SUPA_HOST}/storage/v1/object/public/images/${STORE_ID}/products/existing_${idx + 1}.webp`,
    card_image_ext: "webp",
    description: "",
    visible: true,
    is_sample: false,
    sort_order: idx + 1,
    variations: [],
    wholesale_tiers: [],
    version: 1,
    created_at: new Date(Date.now() - (existingCount - idx) * 60_000).toISOString(),
    updated_at: new Date().toISOString(),
  }));

  return {
    id: STORE_ID,
    slug: "zz-audit-f73foto",
    name: "Luna Boutique",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2026-12-29T00:00:00.000Z",
    subscription_status: "trial",
    model: "vitrina",
    niche: "ropa",
    photo_format: "portrait",
    brand_color: "#312E81",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#FF5C39",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    active: true,
    is_published: true,
    owner_id: USER_ID,
    created_at: "2026-12-27T12:00:00.000Z",
    updated_at: "2026-12-27T12:00:00.000Z",
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "General", sort_order: 0 }],
    products,
  };
}

interface MockOptions {
  existingCount?: number;
  imageDelayMs?: number;
  imageStatus?: number;
  breakSessionStorage?: boolean;
}

async function mountMocks(page: Page, options: MockOptions = {}) {
  const dbStore = makeStore(options.existingCount ?? 0);
  const session = makeSession();
  const imageDelayMs = options.imageDelayMs ?? 5000;
  const imageStatus = options.imageStatus ?? 200;
  let creoProductoLogs = 0;
  let saltoProductoLogs = 0;
  let shareEventCalls = 0;
  let uploadIndex = 0;
  const cachedImageUrls = new Set<string>();

  await page.addInitScript(
    ({ s, breakSS }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(s));
      localStorage.removeItem("dizi-catalogos-v2");

      if (!window.name.includes("__f73foto_init")) {
        try {
          sessionStorage.clear();
        } catch {}
        window.name = "__f73foto_init";
      }

      // Track blob createObjectURL / revokeObjectURL for A5 memory verification
      const created: string[] = [];
      const revoked: string[] = [];
      const origCreate = URL.createObjectURL.bind(URL);
      const origRevoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (obj: Blob | MediaSource) => {
        const u = origCreate(obj);
        created.push(u);
        return u;
      };
      URL.revokeObjectURL = (u: string) => {
        revoked.push(u);
        return origRevoke(u);
      };
      (window as any).__blobTracker = { created, revoked };

      if (breakSS) {
        const throwErr = () => {
          throw new DOMException("Blocked", "SecurityError");
        };
        Object.defineProperty(window, "sessionStorage", {
          configurable: true,
          get: throwErr,
        });
      }
    },
    { s: session, breakSS: Boolean(options.breakSessionStorage) },
  );

  await page.route("**/api/time", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ now: Date.now() }) }),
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
    if (url.includes("/rest/v1/signup_funnel_events")) {
      const body = req.postData() || "";
      if (body.includes("creo_producto")) creoProductoLogs += 1;
      if (body.includes("salto_producto")) saltoProductoLogs += 1;
      return route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
    }
    if (url.includes("/rest/v1/share_events")) {
      shareEventCalls += 1;
      return route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
    }
    if (url.includes("/rest/v1/rpc/claim_trial_rewards")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ total_days_added: 0, rewards: [] }),
      });
    }
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([dbStore]) });
    }
    if (url.includes("/rest/v1/products")) {
      if (method === "GET") {
        // Single product fresh fetch (Corregir)
        const idMatch = url.match(/id=eq\.([^&]+)/);
        if (idMatch) {
          const found = dbStore.products.find((p) => p.id === decodeURIComponent(idMatch[1]));
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(found ? [found] : []),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dbStore.products) });
      }
      if (method === "POST") {
        const body = req.postDataJSON();
        const row = Array.isArray(body) ? body[0] : body;
        const createdAt = new Date(Date.now() + dbStore.products.length * 1000).toISOString();
        dbStore.products.push({
          ...row,
          created_at: createdAt,
          updated_at: createdAt,
          version: 1,
        });
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ version: 1, updated_at: createdAt }),
        });
      }
      if (method === "PATCH") {
        const body = req.postDataJSON();
        const idMatch = url.match(/id=eq\.([^&]+)/);
        const prodId = idMatch ? decodeURIComponent(idMatch[1]) : "";
        const target = dbStore.products.find((p) => p.id === prodId);
        if (target) {
          Object.assign(target, body, { version: (target.version ?? 1) + 1, updated_at: new Date().toISOString() });
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([{ version: target.version, updated_at: target.updated_at }]),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      }
    }
    if (url.includes("/storage/v1/object/images/") && (method === "POST" || method === "PUT")) {
      uploadIndex += 1;
      const sp = url.split("/storage/v1/object/images/")[1].split("?")[0];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: `images/${sp}` }) });
    }
    if (url.includes("/storage/v1/object/public/images/") && method === "GET") {
      // Playwright page.route desactiva la caché HTTP del navegador; simulamos hit de caché
      // en peticiones repetidas de la misma URL ya descargada (igual que Cache-Control: 1 año en prod).
      if (imageDelayMs > 0 && !cachedImageUrls.has(url)) {
        await new Promise((r) => setTimeout(r, imageDelayMs));
      }
      if (imageStatus !== 200) {
        return route.fulfill({ status: imageStatus, body: "Not found" });
      }
      cachedImageUrls.add(url);
      const fileName = DEMO_PHOTOS[Math.max(0, uploadIndex - 1) % DEMO_PHOTOS.length];
      return route.fulfill({
        status: 200,
        contentType: "image/webp",
        headers: { "cache-control": "public, max-age=31536000, immutable" },
        body: fs.readFileSync(path.join(DEMO_IMG_DIR, fileName)),
      });
    }

    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  return {
    dbStore,
    getCreoProductoLogs: () => creoProductoLogs,
    getSaltoProductoLogs: () => saltoProductoLogs,
    getShareEventCalls: () => shareEventCalls,
  };
}

async function uploadOnePhoto(page: Page, photoIndex: number, name: string, price: string) {
  await page.locator('[data-testid="first-session-file-input"]').setInputFiles(demoPhotoFile(DEMO_PHOTOS[photoIndex]));
  await page.locator('[data-testid="first-session-name-input"]').waitFor({ state: "visible", timeout: 10000 });
  await page.locator('[data-testid="first-session-name-input"]').fill(name);
  await page.locator('[data-testid="first-session-price-input"]').fill(price);
  await page.locator('[data-testid="first-session-save-next"]').click();
}

test.describe("F73 · Parte A: Foto al instante en Mira cómo va quedando", () => {
  test("A1/A2 foto se ve en <500ms, pasa a publicada sin cambiar de tamaño (±1 px) y estado vive en padre", async ({
    page,
  }) => {
    await mountMocks(page, { imageDelayMs: 5000 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();

    await uploadOnePhoto(page, 0, "Polera Amarilla", "79.90");
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    const img = page.locator('[data-testid="first-session-preview-scroll"] article img').first();
    await img.waitFor({ state: "attached", timeout: 10000 });
    const tCard = Date.now();

    await page.waitForFunction(() => {
      const el = document.querySelector<HTMLImageElement>('[data-testid="first-session-preview-scroll"] article img');
      return Boolean(el && el.complete && el.naturalWidth > 0);
    }, { timeout: 3000 });
    const elapsedMs = Date.now() - tCard;

    expect(elapsedMs).toBeLessThan(500);
    const initialSrc = await img.getAttribute("src");
    expect(initialSrc?.startsWith("blob:")).toBe(true);
    const boxBefore = await img.boundingBox();
    expect(boxBefore).not.toBeNull();

    // Esperar a que termine la descarga remota retrasada 5 s y se reemplace por la publicada
    await expect
      .poll(async () => await img.getAttribute("src"), { timeout: 10000 })
      .toContain(`https://${SUPA_HOST}/storage/v1/object/public/images/`);

    // Debe pintar desde caché del navegador en <1s (sin esperar otra descarga de 5s)
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), { timeout: 1000 })
      .toBeGreaterThan(0);

    const boxAfter = await img.boundingBox();
    expect(boxAfter).not.toBeNull();
    expect(Math.abs((boxAfter!.width ?? 0) - (boxBefore!.width ?? 0))).toBeLessThanOrEqual(1);
    expect(Math.abs((boxAfter!.height ?? 0) - (boxBefore!.height ?? 0))).toBeLessThanOrEqual(1);

    // A2: abrir "Agregar más productos" (desmonta FirstSessionProgress) y volver -> producto 1 sigue con URL publicada
    await page.getByTestId("first-session-add-more").click();
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();
    await uploadOnePhoto(page, 1, "Abrigo Celeste", "149.00");
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    const firstImgSrcAfterReturn = await page
      .locator('[data-testid="first-session-preview-scroll"] article img')
      .first()
      .getAttribute("src");
    expect(firstImgSrcAfterReturn).toContain(`https://${SUPA_HOST}/storage/v1/object/public/images/`);
  });

  test("A1/A5 si la publicada da 404 se queda la copia local y al salir no quedan copias sin revocar", async ({
    page,
  }) => {
    await mountMocks(page, { imageDelayMs: 500, imageStatus: 404 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();

    await uploadOnePhoto(page, 0, "Polera 404", "65.00");
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    // Esperar a que el preload reciba el 404
    await page.waitForTimeout(1000);
    const img = page.locator('[data-testid="first-session-preview-scroll"] article img').first();
    const src = await img.getAttribute("src");
    const naturalWidth = await img.evaluate((el: HTMLImageElement) => el.naturalWidth);

    expect(src?.startsWith("blob:")).toBe(true);
    expect(naturalWidth).toBeGreaterThan(0);

    // Al salir con "Administrar mi tienda", todas las copias locales se revocan
    await page.getByTestId("first-session-go-dashboard").click();
    await page.waitForURL(/\/admin\/dashboard/, { timeout: 10000 });

    const unrevoked = await page.evaluate(() => {
      const t = (window as any).__blobTracker as { created: string[]; revoked: string[] };
      const revokedSet = new Set(t.revoked);
      return t.created.filter((u) => !revokedSet.has(u));
    });
    expect(unrevoked).toHaveLength(0);
  });

  test("A3 Corregir con otra foto reemplaza la imagen y nunca muestra la copia local vieja", async ({ page }) => {
    await mountMocks(page, { imageDelayMs: 5000 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();

    await uploadOnePhoto(page, 0, "Prenda Inicial", "90.00");
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    const img = page.locator('[data-testid="first-session-preview-scroll"] article img').first();
    await img.waitFor({ state: "attached" });
    const oldBlobUrl = await img.getAttribute("src");
    expect(oldBlobUrl?.startsWith("blob:")).toBe(true);

    // Abrir "Corregir" y cambiar la foto del producto
    await page.getByTestId("first-session-edit-last").click();
    const fileInputEdit = page.locator('input[type="file"][accept*="image"]').last();
    await fileInputEdit.setInputFiles(demoPhotoFile(DEMO_PHOTOS[2]));
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: /Guardar cambios/i }).click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    const newSrc = await page
      .locator('[data-testid="first-session-preview-scroll"] article img')
      .first()
      .getAttribute("src");
    expect(newSrc).not.toBe(oldBlobUrl);
    expect(newSrc).toContain(`https://${SUPA_HOST}/storage/v1/object/public/images/`);
  });

  test("A4 copia local ilegible usa la publicada desde el inicio, nunca Sin foto", async ({ page }) => {
    await mountMocks(page, { imageDelayMs: 200 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();

    await page.locator('[data-testid="first-session-file-input"]').setInputFiles(demoPhotoFile(DEMO_PHOTOS[0]));
    await page.locator('[data-testid="first-session-name-input"]').waitFor({ state: "visible" });

    // Simular copia local ilegible (ej. HEIC en Android disparando error en la vista previa del flujo)
    await page.locator('[data-testid="first-session-photo-flow"] img').dispatchEvent("error");
    await page.locator('[data-testid="first-session-name-input"]').fill("Prenda HEIC");
    await page.locator('[data-testid="first-session-price-input"]').fill("55.00");
    await page.locator('[data-testid="first-session-save-next"]').click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    const img = page.locator('[data-testid="first-session-preview-scroll"] article img').first();
    await img.waitFor({ state: "attached" });

    const src = await img.getAttribute("src");
    expect(src?.startsWith("blob:")).toBe(false);
    expect(src).not.toContain("sin-foto.svg");
    expect(src).toContain(`https://${SUPA_HOST}/storage/v1/object/public/images/`);
  });

  test("A1/A5 5 fotos seguidas y al terminar no quedan copias locales sin revocar", async ({ page }) => {
    await mountMocks(page, { imageDelayMs: 150 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();

    await page.locator('[data-testid="first-session-file-input"]').setInputFiles(
      DEMO_PHOTOS.map((f) => demoPhotoFile(f)),
    );

    for (let i = 0; i < 5; i++) {
      await page.locator('[data-testid="first-session-name-input"]').waitFor({ state: "visible", timeout: 10000 });
      await page.locator('[data-testid="first-session-name-input"]').fill(`Prenda ${i + 1}`);
      await page.locator('[data-testid="first-session-price-input"]').fill(`${50 + i * 10}`);
      await page.locator('[data-testid="first-session-save-next"]').click();
      await page.waitForTimeout(250);
    }

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress-badge")).toContainText("5 productos");

    // Esperar a que terminen las precargas y revocaciones en rAF
    await page.waitForTimeout(600);
    await page.getByTestId("first-session-go-dashboard").click();
    await page.waitForURL(/\/admin\/dashboard/, { timeout: 10000 });

    const unrevoked = await page.evaluate(() => {
      const t = (window as any).__blobTracker as { created: string[]; revoked: string[] };
      const revokedSet = new Set(t.revoked);
      return t.created.filter((u) => !revokedSet.has(u));
    });
    expect(unrevoked).toHaveLength(0);
  });
});

test.describe("F73 · Parte B: Recarga sin perder la guía (B1–B6)", () => {
  test("B1 con marca de sesión activa y 1 a 4 productos, al recargar reabre Mira cómo va quedando", async ({
    page,
  }) => {
    await mountMocks(page, { imageDelayMs: 100 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();

    await uploadOnePhoto(page, 0, "Prenda Uno", "49.90");
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    await page.reload();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress-badge")).toContainText("1 de 5 productos");
  });

  test("B2 marca se borra al tocar Administrar mi tienda, al cerrar con X y al llegar a 5 productos", async ({
    page,
  }) => {
    await mountMocks(page, { imageDelayMs: 50 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await uploadOnePhoto(page, 0, "Prenda Uno", "49.90");
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    // 1) Administrar mi tienda borra la marca
    await page.getByTestId("first-session-go-dashboard").click();
    await page.waitForURL(/\/admin\/dashboard/, { timeout: 10000 });
    await page.goto("/admin/productos");
    await expect(page.getByText("Mis Productos")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("first-session-progress")).toHaveCount(0);

    // 2) Simular marca activa -> "Agregar más productos" -> cerrar con X borra la marca
    await page.evaluate((id) => sessionStorage.setItem(`dizi_f73a_progress_active_${id}`, "1"), STORE_ID);
    await page.reload();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await page.getByTestId("first-session-add-more").click();
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();
    await page.locator('[data-testid="first-session-photo-flow"] button[aria-label="Cerrar"]').click();
    await expect(page.getByTestId("first-session-photo-flow")).toHaveCount(0);

    await page.reload();
    await expect(page.getByText("Mis Productos")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("first-session-progress")).toHaveCount(0);

    // 3) Con 5 productos, la marca se borra y al recargar abre el panel normal
    await page.evaluate((id) => sessionStorage.setItem(`dizi_f73a_progress_active_${id}`, "1"), STORE_ID);
    // Agregar 4 más para llegar a 5
    await page.reload();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await page.getByTestId("first-session-add-more").click();
    await page.locator('[data-testid="first-session-file-input"]').setInputFiles(
      DEMO_PHOTOS.slice(1, 5).map((f) => demoPhotoFile(f)),
    );
    for (let i = 0; i < 4; i++) {
      await page.locator('[data-testid="first-session-name-input"]').waitFor({ state: "visible", timeout: 10000 });
      await page.locator('[data-testid="first-session-name-input"]').fill(`Prenda ${i + 2}`);
      await page.locator('[data-testid="first-session-price-input"]').fill("60");
      await page.locator('[data-testid="first-session-save-next"]').click();
      await page.waitForTimeout(200);
    }
    await expect(page.getByTestId("first-session-progress-badge")).toContainText("5 productos");
    await page.reload();
    await expect(page.getByText("Mis Productos")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("first-session-progress")).toHaveCount(0);
  });

  test("B3 tras recargar cerrar con X no envía salto_producto y creo_producto sale una sola vez", async ({
    page,
  }) => {
    const mocks = await mountMocks(page, { imageDelayMs: 50 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await uploadOnePhoto(page, 0, "Prenda Embudo", "59.00");
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect.poll(() => mocks.getCreoProductoLogs(), { timeout: 5000 }).toBe(1);

    await page.reload();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    await page.getByTestId("first-session-add-more").click();
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();
    await page.locator('[data-testid="first-session-photo-flow"] button[aria-label="Cerrar"]').click();

    await page.waitForTimeout(300);
    expect(mocks.getSaltoProductoLogs()).toBe(0);
    expect(mocks.getCreoProductoLogs()).toBe(1);
  });

  test("B4 después de recargar funcionan Agregar más productos, Corregir (último creado) y Compartir mi tienda", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const mocks = await mountMocks(page, { imageDelayMs: 50 });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");

    await page.locator('[data-testid="first-session-file-input"]').setInputFiles([
      demoPhotoFile(DEMO_PHOTOS[0]),
      demoPhotoFile(DEMO_PHOTOS[1]),
    ]);
    await page.locator('[data-testid="first-session-name-input"]').fill("Primera Prenda");
    await page.locator('[data-testid="first-session-price-input"]').fill("40");
    await page.locator('[data-testid="first-session-save-next"]').click();
    await page.waitForTimeout(250);
    await page.locator('[data-testid="first-session-name-input"]').fill("Ultima Prenda Creada");
    await page.locator('[data-testid="first-session-price-input"]').fill("85");
    await page.locator('[data-testid="first-session-save-next"]').click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    // Recargar y probar los 3 botones
    await page.reload();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    // 1) Corregir abre el último producto creado ("Ultima Prenda Creada")
    await page.getByTestId("first-session-edit-last").click();
    const editNameInput = page.locator('input[value="Ultima Prenda Creada"]');
    await expect(editNameInput).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /Guardar cambios/i }).click();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 10000 });

    // 2) Compartir mi tienda
    await page.getByTestId("first-session-share").click();
    await expect.poll(() => mocks.getShareEventCalls(), { timeout: 5000 }).toBeGreaterThanOrEqual(1);

    // 3) Agregar más productos
    await page.getByTestId("first-session-add-more").click();
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 10000 });
  });

  test("B5 si sessionStorage no está disponible todo se comporta como hoy", async ({ page }) => {
    await mountMocks(page, { imageDelayMs: 50, breakSessionStorage: true });
    await page.goto("/admin/productos?bienvenida=1&modo=fotos");
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 15000 });

    await uploadOnePhoto(page, 0, "Prenda Sin Storage", "45.00");
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });

    await page.reload();
    await expect(page.getByText("Mis Productos")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress")).toHaveCount(0);
  });

  test("B6 una tienda existente que entra a /admin/productos nunca ve Mira cómo va quedando", async ({ page }) => {
    await mountMocks(page, { existingCount: 3, imageDelayMs: 50 });
    await page.goto("/admin/productos");
    await expect(page.getByText("Mis Productos")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress")).toHaveCount(0);
    await expect(page.getByTestId("first-session-photo-flow")).toHaveCount(0);
  });
});
