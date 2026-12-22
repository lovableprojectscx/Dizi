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

function makeStore(options?: {
  plan?: string;
  existingCount?: number;
  withRealPhotos?: boolean;
}) {
  const plan = options?.plan ?? "pro";
  const existingCount = options?.existingCount ?? 0;
  const products = Array.from({ length: existingCount }, (_, idx) => {
    const fileName = DEMO_PHOTOS[idx % DEMO_PHOTOS.length];
    return {
      id: `prod-existing-${idx + 1}`,
      store_id: STORE_ID,
      category_id: "cat-1",
      name: `Prenda Boutique ${idx + 1}`,
      price: 79 + idx * 10,
      original_price: null,
      is_on_sale: false,
      image: options?.withRealPhotos ? demoPhotoDataUrl(fileName) : "",
      thumbnail: options?.withRealPhotos ? demoPhotoDataUrl(fileName) : "",
      description: "",
      visible: true,
      is_sample: false,
      sort_order: idx,
      variations: [],
      wholesale_tiers: [],
      version: 1,
    };
  });

  return {
    id: STORE_ID,
    slug: "zz-audit-f73a",
    name: "Luna Boutique",
    phone: "999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan,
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
}

async function mountMocks(
  page: Page,
  options?: {
    plan?: string;
    existingCount?: number;
    withRealPhotos?: boolean;
    failNextSaveCount?: number;
    failStatus?: number;
    delaySaveMs?: number;
    clearStorage?: boolean;
  },
) {
  const dbStore = makeStore(options);
  const session = makeSession();
  let productWriteCalls = 0;
  let remainingFailures = options?.failNextSaveCount ?? 0;
  let creoProductoLogs = 0;
  let saltoProductoLogs = 0;
  let shareEventCalls = 0;
  let claimRewardCalls = 0;
  const savedPrices: Array<number | null> = [];

  await page.addInitScript(
    ({ s, clear }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(s));
      localStorage.removeItem("dizi-catalogos-v2");
      if (clear !== false) {
        sessionStorage.clear();
      }
    },
    { s: session, clear: options?.clearStorage ?? true },
  );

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
          { key: "pausa_activa", value: "false" },
          { key: "semilla_fin", value: "2026-12-25" },
        ]),
      });
    }
    if (url.includes("/storage/v1/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ Key: "mock/image.webp" }),
      });
    }
    if (url.includes("/rest/v1/signup_funnel_events")) {
      const body = req.postData() || "";
      if (body.includes("creo_producto")) creoProductoLogs += 1;
      if (body.includes("salto_producto")) saltoProductoLogs += 1;
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }
    if (url.includes("/rest/v1/share_events")) {
      shareEventCalls += 1;
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }
    if (url.includes("/rest/v1/rpc/claim_trial_rewards")) {
      claimRewardCalls += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ total_days_added: 0, rewards: [] }),
      });
    }
    if (url.includes("/rest/v1/rpc/log_share_event")) {
      shareEventCalls += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    }
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([dbStore]),
      });
    }
    if (url.includes("/rest/v1/products")) {
      if (method === "POST" || method === "PATCH") {
        productWriteCalls += 1;
        if (options?.delaySaveMs) {
          await new Promise((r) => setTimeout(r, options.delaySaveMs));
        }
        if (remainingFailures > 0) {
          remainingFailures -= 1;
          return route.fulfill({
            status: options?.failStatus ?? 500,
            contentType: "application/json",
            body: JSON.stringify({ message: "Simulated technical stacktrace 500 internal error" }),
          });
        }
        const rawBody = req.postDataJSON();
        const saved = Array.isArray(rawBody) ? rawBody[0] : rawBody;
        savedPrices.push(saved?.price ?? null);
        const normalized = {
          ...saved,
          id: saved?.id || `prod-saved-${dbStore.products.length + 1}`,
          store_id: STORE_ID,
          image: saved?.image || demoPhotoDataUrl(DEMO_PHOTOS[dbStore.products.length % DEMO_PHOTOS.length]),
          thumbnail: saved?.thumbnail || demoPhotoDataUrl(DEMO_PHOTOS[dbStore.products.length % DEMO_PHOTOS.length]),
          version: 1,
        };
        dbStore.products.push(normalized);
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify([normalized]),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(dbStore.products),
      });
    }
    if (url.includes("/rest/v1/rpc/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({}),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });

  return {
    getProductWriteCalls: () => productWriteCalls,
    getCreoProductoLogs: () => creoProductoLogs,
    getSaltoProductoLogs: () => saltoProductoLogs,
    getShareEventCalls: () => shareEventCalls,
    getClaimRewardCalls: () => claimRewardCalls,
    getSavedProducts: () => dbStore.products,
    getSavedPrices: () => savedPrices,
  };
}

test.describe("F73-A Correcciones · Puntos 1 a 14", () => {
  test("Punto 1 y 14: Portal en document.body cubre el menú inferior, bloquea scroll y no deja espacio muerto (360px)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    const flow = page.getByTestId("first-session-photo-flow");
    await expect(flow).toBeVisible({ timeout: 20000 });

    // Verificar que está montado en document.body y body tiene overflow hidden
    const isDirectChildOfBody = await flow.evaluate((el) => el.parentElement === document.body);
    expect(isDirectChildOfBody).toBe(true);
    const bodyOverflow = await page.evaluate(() => document.body.style.overflow);
    expect(bodyOverflow).toBe("hidden");

    // Verificar que el menú inferior NO es el elemento superior en el punto inferior de la pantalla
    const topElAtBottom = await page.evaluate(() => {
      const el = document.elementFromPoint(180, 780);
      return el?.closest("nav") ? "nav" : "overlay";
    });
    expect(topElAtBottom).toBe("overlay");
    await saveShot(page, "corr_01_selector_fotos_360.png");

    // Cargar foto real de boutique-demo
    await page.getByTestId("first-session-file-input").setInputFiles([
      demoPhotoFile(DEMO_PHOTOS[0]),
      demoPhotoFile(DEMO_PHOTOS[1]),
      demoPhotoFile(DEMO_PHOTOS[2]),
    ]);
    await expect(page.getByTestId("first-session-name-input")).toBeVisible();
    await expect(page.getByTestId("first-session-name-input")).toHaveValue("");
    await saveShot(page, "corr_02_editor_foto_real_360.png");
  });

  test("Punto 2: Botón Atrás con fotos pendientes muestra confirmación de salida", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });

    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(DEMO_PHOTOS[0])]);
    await expect(page.getByTestId("first-session-name-input")).toBeVisible();

    // Disparar Atrás del navegador/celular
    await page.goBack();
    await expect(page.getByTestId("first-session-exit-dialog")).toBeVisible({ timeout: 5000 });
    await page.getByTestId("first-session-exit-stay").click();
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();
    expect(mock.getProductWriteCalls()).toBe(0);
  });

  test("Punto 3: Precio vacío pide confirmación y valida 12abc / 1,200 / 1200,50", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([
      demoPhotoFile(DEMO_PHOTOS[0]),
      demoPhotoFile(DEMO_PHOTOS[1]),
      demoPhotoFile(DEMO_PHOTOS[2]),
    ]);

    const nameInput = page.getByTestId("first-session-name-input");
    const priceInput = page.getByTestId("first-session-price-input");
    const saveBtn = page.getByTestId("first-session-save-next");

    // 1. Precio "12abc" rechazado
    await nameInput.fill("Polera Amarilla");
    await priceInput.fill("12abc");
    await saveBtn.click();
    await expect(page.getByTestId("first-session-error")).toBeVisible();
    expect(mock.getProductWriteCalls()).toBe(0);

    // 2. Precio vacío pide confirmación "A consultar"
    await priceInput.fill("");
    await saveBtn.click();
    await expect(page.getByTestId("first-session-consult-confirm")).toBeVisible();
    await saveShot(page, "corr_03_confirm_a_consultar_360.png");
    await page.getByTestId("first-session-consult-confirm-save").click();
    await expect.poll(() => mock.getSavedPrices().length).toBe(1);
    expect(mock.getSavedPrices()[0]).toBeNull();

    // 3. "1,200" -> 1200
    await nameInput.fill("Abrigo Celeste");
    await priceInput.fill("1,200");
    await saveBtn.click();
    await expect.poll(() => mock.getSavedPrices().length).toBe(2);
    expect(mock.getSavedPrices()[1]).toBe(1200);

    // 4. "1200,50" -> 1200.5
    await nameInput.fill("Vestido Floral");
    await priceInput.fill("1200,50");
    await saveBtn.click();
    await expect.poll(() => mock.getSavedPrices().length).toBe(3);
    expect(mock.getSavedPrices()[2]).toBe(1200.5);
  });

  test("Punto 4: Recargar la página no repite la bienvenida y creo_producto se registra EXACTAMENTE 1 vez", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page, { clearStorage: false });

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(DEMO_PHOTOS[0])]);
    await page.getByTestId("first-session-name-input").fill("Polera Amarilla");
    await page.getByTestId("first-session-price-input").fill("69");
    await page.getByTestId("first-session-save-next").click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect.poll(() => mock.getCreoProductoLogs()).toBe(1);

    // Ir al panel quita ?bienvenida=1&modo=fotos; recargar NO reabre el flujo
    await page.getByTestId("first-session-go-dashboard").click();
    await page.waitForURL(/\/admin\/dashboard/, { timeout: 10000 });
    await page.goto("/admin/productos", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    await expect(page.getByTestId("first-session-photo-flow")).toBeHidden();
    expect(mock.getCreoProductoLogs()).toBe(1);
  });

  test("Punto 5, 6 y 7: Sin guardar vuelve al selector, oculta 'Saltar' con 1 foto y contador dice 'Foto 2 de 3'", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });

    // 1 foto -> NO debe existir "Saltar", solo "Quitar"
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(DEMO_PHOTOS[0])]);
    await expect(page.getByTestId("first-session-skip")).toBeHidden();
    await expect(page.getByTestId("first-session-remove")).toBeVisible();

    // Quitar única foto sin haber guardado nada -> vuelve a elegir fotos (NO "Mira cómo va quedando")
    await page.getByTestId("first-session-remove").click();
    await expect(page.getByTestId("first-session-progress")).toBeHidden();
    await expect(page.getByTestId("first-session-pick-photos-btn")).toBeVisible();

    // Ahora cargar 3 fotos, verificar "Foto 1 de 3", guardar 1ra -> debe decir "Foto 2 de 3"
    await page.getByTestId("first-session-file-input").setInputFiles([
      demoPhotoFile(DEMO_PHOTOS[0]),
      demoPhotoFile(DEMO_PHOTOS[1]),
      demoPhotoFile(DEMO_PHOTOS[2]),
    ]);
    await expect(page.getByTestId("first-session-counter")).toHaveText("Foto 1 de 3");
    await page.getByTestId("first-session-name-input").fill("Polera Amarilla");
    await page.getByTestId("first-session-price-input").fill("59");
    await page.getByTestId("first-session-save-next").click();

    await expect(page.getByTestId("first-session-counter")).toHaveText("Foto 2 de 3");
    await expect.poll(() => mock.getCreoProductoLogs()).toBe(1);
  });

  test("Punto 8, 9 y 13: '7 productos' sin 'de 5', compartir registra sin AbortError y vista previa muestra producto deslizable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page, { existingCount: 6, withRealPhotos: true });

    // Simular navigator.share cancelado (AbortError) -> NO debe registrar ni copiar
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async () => {
          const err = new Error("User cancelled");
          err.name = "AbortError";
          throw err;
        },
      });
    });

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(DEMO_PHOTOS[4])]);
    await page.getByTestId("first-session-name-input").fill("Conjunto Lentejuelas");
    await page.getByTestId("first-session-price-input").fill("149");
    await page.getByTestId("first-session-save-next").click();

    // Esperar a que cargue la vista previa real del catálogo
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress-badge")).toHaveText("7 productos");

    // Esperar a que el catálogo termine de renderizar (data-preview-ready="true")
    const scrollBox = page.getByTestId("first-session-preview-scroll");
    await expect(scrollBox).toHaveAttribute("data-preview-ready", "true", { timeout: 15000 });
    await page.waitForTimeout(400);
    await saveShot(page, "corr_05_mira_como_va_quedando_cargado_360.png");

    // Verificar que el contenedor es deslizable (no bloqueado por pointer-events-none)
    const pointerEvents = await scrollBox.evaluate((el) => getComputedStyle(el).pointerEvents);
    expect(pointerEvents).toBe("auto");

    // Compartir cancelado (AbortError) -> 0 llamadas nuevas a share_events / claim_trial_rewards
    const claimsBeforeCancel = mock.getClaimRewardCalls();
    await page.getByTestId("first-session-share").click();
    await page.waitForTimeout(300);
    expect(mock.getShareEventCalls()).toBe(0);
    expect(mock.getClaimRewardCalls()).toBe(claimsBeforeCancel);

    // Ahora simular share exitoso -> debe registrar evento y reclamar recompensa
    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async () => undefined,
      });
    });
    await page.getByTestId("first-session-share").click();
    await expect.poll(() => mock.getShareEventCalls()).toBe(1);
    await expect.poll(() => mock.getClaimRewardCalls()).toBe(claimsBeforeCancel + 1);
  });

  test("Punto 10 y doble toque real: usa classifySaveError (sin texto técnico inglés) y bloquea doble clic", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    const mock = await mountMocks(page, { failNextSaveCount: 5, delaySaveMs: 250 });

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(DEMO_PHOTOS[1])]);
    await page.getByTestId("first-session-name-input").fill("Abrigo Celeste");
    await page.getByTestId("first-session-price-input").fill("189");

    const saveBtn = page.getByTestId("first-session-save-next");
    // Doble toque real consecutivo -> savingRef bloquea 2da ejecución concurrente
    await Promise.all([saveBtn.click(), saveBtn.click({ force: true })]);
    await expect(page.getByTestId("first-session-error")).toBeVisible({ timeout: 15000 });

    const errorText = (await page.getByTestId("first-session-error").textContent()) || "";
    expect(errorText.toLowerCase()).not.toContain("stacktrace");
    expect(errorText.toLowerCase()).not.toContain("simulated");
    // Solo debe haberse disparado 1 intento de guardado desde el flujo (store.ts puede reintentar 1 vez)
    expect(mock.getProductWriteCalls()).toBeLessThanOrEqual(2);
    await saveShot(page, "corr_04_error_clasificado_pixel7.png");
  });

  test("Punto 11: cerrar sin subir nada registra salto_producto", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });

    await page.getByRole("button", { name: "Cerrar" }).click();
    await expect.poll(() => mock.getSaltoProductoLogs()).toBe(1);
  });

  test("Punto 12 + vista previa escritorio: Celebración usa BrandCover sin '0 productos todavía'", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountMocks(page);

    await page.goto("/register", { waitUntil: "domcontentloaded" });
    await page.getByLabel(/nombre de tu negocio/i).fill("Luna Boutique");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("radio", { name: /ropa/i }).click();
    await page.locator('input[type="tel"]').fill("987654321");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByTestId("step4-skip-btn").click();
    await page.locator("#register-email").fill("luna-f73@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();

    await expect(page.getByTestId("register-celebration-slide")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("brand-cover")).toBeVisible();
    await expect(page.getByText(/0 productos todavía/i)).toBeHidden();
    await saveShot(page, "corr_00_celebracion_brandcover_360.png");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(300);
    await saveShot(page, "corr_00_celebracion_brandcover_desktop.png");
  });
});
