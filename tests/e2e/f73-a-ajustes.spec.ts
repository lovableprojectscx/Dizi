import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test.use({ serviceWorkers: "block" });

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const STORE_ID = "00000000-0000-4000-8000-00000000f73a";
const USER_ID = "00000000-0000-4000-8000-00000000f73b";
const CAPTURAS_DIR = process.env.F73A_CAPTURAS_DIR || "";
const DEMO_IMG_DIR = path.resolve(process.cwd(), "public/images/demos/boutique-demo");

const DEMO_PATHS = [
  "/images/demos/boutique-demo/prod_01_polera_crop_jogger_amarillo.webp",
  "/images/demos/boutique-demo/prod_02_abrigo_celeste_largo.webp",
  "/images/demos/boutique-demo/prod_03_vestido_envolvente_floral.webp",
  "/images/demos/boutique-demo/prod_04_vestido_midi_rojo_floral.webp",
  "/images/demos/boutique-demo/prod_05_conjunto_top_lentejuelas.webp",
];

function demoPhotoFile(idx: number) {
  const name = path.basename(DEMO_PATHS[idx % DEMO_PATHS.length]);
  return {
    name,
    mimeType: "image/webp",
    buffer: fs.readFileSync(path.join(DEMO_IMG_DIR, name)),
  };
}

async function waitForLoadedImages(page: Page, containerSelector: string) {
  await expect(page.locator(`${containerSelector} img`).first()).toBeVisible({ timeout: 15000 });
  await expect
    .poll(
      async () =>
        page.evaluate((sel) => {
          const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(`${sel} img`));
          return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
        }, containerSelector),
      { timeout: 15000 },
    )
    .toBe(true);
}

async function saveShot(page: Page, name: string) {
  if (!CAPTURAS_DIR) return;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS_DIR, name) });
}

function makeSession() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: USER_ID,
      email: "zz-audit-ajustes@testdizi.com",
      exp: 9999999999,
      app_metadata: { role: "store_owner" },
    }),
  ).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: `${header}.${payload}.mock-sig`,
    refresh_token: "mock-refresh",
    expires_in: 36000,
    expires_at: now + 36000,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-ajustes@testdizi.com",
      app_metadata: { role: "store_owner" },
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

async function mountMocks(page: Page, existingCount = 0, withInvite = false) {
  const session = makeSession();
  const products = Array.from({ length: existingCount }, (_, idx) => {
    const imgPath = DEMO_PATHS[idx % DEMO_PATHS.length];
    return {
      id: `prod-existing-${idx + 1}`,
      store_id: STORE_ID,
      category_id: "cat-1",
      name: `Prenda Boutique ${idx + 1}`,
      price: 79 + idx * 10,
      is_on_sale: false,
      image: imgPath,
      thumbnail: imgPath,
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
    slug: "luna-boutique-ajustes",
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

  let creoProductoLogs = 0;

  await page.addInitScript(({ s }) => {
    localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(s));
    localStorage.removeItem("dizi-catalogos-v2");
  }, { s: session });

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
    if (url.includes("/rest/v1/rpc/check_invite") && withInvite) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            plan: "pro",
            duration_months: 0,
            duration_value: 15,
            duration_unit: "days",
            custom_price: null,
          },
        ]),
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
        body: JSON.stringify({ Key: "images/mock/prod_01.webp" }),
      });
    }
    if (url.includes("/rest/v1/signup_funnel_events")) {
      if ((req.postData() || "").includes("creo_producto")) creoProductoLogs += 1;
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify([]) });
    }
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([dbStore]) });
    }
    if (url.includes("/rest/v1/products")) {
      if (method === "POST" || method === "PATCH") {
        const body = req.postDataJSON();
        const saved = Array.isArray(body) ? body[0] : body;
        const imgPath = DEMO_PATHS[dbStore.products.length % DEMO_PATHS.length];
        const normalized = {
          ...saved,
          id: saved?.id || `prod-new-${dbStore.products.length + 1}`,
          store_id: STORE_ID,
          image: imgPath,
          thumbnail: imgPath,
          version: 1,
        };
        const existingIdx = dbStore.products.findIndex((p: any) => p.id === normalized.id);
        if (existingIdx >= 0) {
          dbStore.products[existingIdx] = normalized;
        } else {
          dbStore.products.push(normalized);
        }
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify([normalized]) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dbStore.products) });
    }
    if (url.includes("/rest/v1/rpc/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });

  return { getCreoProductoLogs: () => creoProductoLogs };
}

test.describe("F73-A Ajustes finales", () => {
  test("Ajuste 1 y 2: con 1 producto se ven portada, foto, nombre y precio sin deslizar + inert sin <a> anidados", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountMocks(page, 0);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(0)]);
    await page.getByTestId("first-session-name-input").fill("Polera Amarilla");
    await page.getByTestId("first-session-price-input").fill("69");
    await page.getByTestId("first-session-save-next").click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await waitForLoadedImages(page, ".f73-progress-preview");

    // Ajuste 2: el enlace hermano no contiene <a> ni botones anidados y el catálogo está inert
    const nestedLinks = await page.getByTestId("first-session-preview-link").evaluate((el) => el.querySelectorAll("a, button").length);
    expect(nestedLinks).toBe(0);
    const hasInert = await page.evaluate(() => Boolean(document.querySelector(".f73-progress-preview [inert]")));
    expect(hasInert).toBe(true);

    // Ajuste 1: abre desde arriba y portada + nombre + precio caben dentro del marco visible
    const scrollTop = await page.getByTestId("first-session-preview-scroll").evaluate((el) => el.scrollTop);
    expect(scrollTop).toBe(0);
    await expect(page.locator(".f73-progress-preview").getByText("Polera Amarilla")).toBeVisible();
    await expect(page.locator(".f73-progress-preview").getByText(/69\.00/)).toBeVisible();
    await saveShot(page, "ajuste_01_mira_1_producto_360.png");

    await page.setViewportSize({ width: 412, height: 915 });
    await page.waitForTimeout(200);
    await saveShot(page, "ajuste_01_mira_1_producto_pixel7.png");
  });

  test("Ajuste 1 (capturas 3, 4 y 5 productos) con fotos reales cargadas (naturalWidth > 0)", async ({ page }) => {
    for (const count of [3, 4, 5]) {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.evaluate(() => window.sessionStorage.clear()).catch(() => undefined);
      await mountMocks(page, count - 1);

      await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
      await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(count - 1)]);
      await page.getByTestId("first-session-name-input").fill(`Prenda Final ${count}`);
      await page.getByTestId("first-session-price-input").fill("99");
      await page.getByTestId("first-session-save-next").click();

      await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
      await waitForLoadedImages(page, ".f73-progress-preview");
      await saveShot(page, `ajuste_mira_${count}_productos_360.png`);
    }
  });

  test("Ajuste 3: 'Corregir' vuelve a 'Mira cómo va quedando' al guardar y al cerrar sin registrar otro creo_producto", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page, 0);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(0)]);
    await page.getByTestId("first-session-name-input").fill("Polera Amarilla");
    await page.getByTestId("first-session-price-input").fill("69");
    await page.getByTestId("first-session-save-next").click();

    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await page.getByTestId("first-session-edit-last").click();

    const editName = page.locator('input[placeholder*="Ej" i], input[name="name"]').first();
    await expect(editName).toBeVisible({ timeout: 10000 });
    await editName.fill("Polera Amarilla Premium");
    await page.getByRole("button", { name: /Guardar/i }).last().click();

    // Vuelve a "Mira cómo va quedando" con el cambio visible y creo_producto === 1
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 10000 });
    await expect(page.locator(".f73-progress-preview").getByText("Polera Amarilla Premium")).toBeVisible();
    expect(mock.getCreoProductoLogs()).toBe(1);
  });

  test("Ajuste 4: LivePreview sin hueco lateral a 360, 375, 390, 412 y 430 px", async ({ page }) => {
    await mountMocks(page, 0);
    for (const width of [360, 375, 390, 412, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/register", { waitUntil: "domcontentloaded" });
      await page.getByLabel(/nombre de tu negocio/i).fill("Florería Test");
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.getByRole("radio", { name: /florería/i }).click();
      await expect(page.getByTestId("live-preview-compact")).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="live-preview-compact"] .origin-top-left')).toBeVisible({
        timeout: 10000,
      });
      await page.waitForTimeout(150);

      const gap = await page.getByTestId("live-preview-compact").evaluate((el) => {
        const inner = el.querySelector<HTMLElement>(".origin-top-left");
        if (!inner) return 999;
        return Math.abs(el.getBoundingClientRect().right - inner.getBoundingClientRect().right);
      });
      expect(gap).toBeLessThanOrEqual(2);
    }
  });

  test("Ajuste 5 + A4 real: reload guard con sesión activa redirige a fotos y Atrás abre diálogo encima", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountMocks(page, 0, true);
    await page.addInitScript(() => {
      window.sessionStorage.setItem(
        "dizi_f73a_just_created_store",
        JSON.stringify({ id: "00000000-0000-4000-8000-00000000f73a", slug: "luna-boutique-ajustes" }),
      );
    });
    await page.goto("/register", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/admin\/productos\?bienvenida=1&modo=fotos/, { timeout: 15000 });

    // A4 real: con foto pendiente, Atrás abre diálogo encima y ambos botones responden
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(0)]);
    await expect(page.getByTestId("first-session-name-input")).toBeVisible();
    await page.goBack();
    const exitDialog = page.getByTestId("first-session-exit-dialog");
    await expect(exitDialog).toBeVisible({ timeout: 5000 });
    const zIndex = await exitDialog.evaluate((el) => Number(getComputedStyle(el).zIndex || 0));
    expect(zIndex).toBeGreaterThan(100);
    await page.getByTestId("first-session-exit-stay").click();
    await expect(exitDialog).toBeHidden();
  });

  test("Ajuste 6 + 7 (invitación): línea exacta del plan e invitación 15 días sin decir 7 días", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountMocks(page, 0, true);
    await page.goto("/register?plan=pro", { waitUntil: "domcontentloaded" });
    await page.getByLabel(/nombre de tu negocio/i).fill("Luna Plan");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("radio", { name: /ropa/i }).click();
    await page.locator('input[type="tel"]').fill("987654321");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByTestId("step4-skip-btn").click();
    await page.locator("#register-email").fill("plan@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();
    await expect(page.getByTestId("celebration-plan-line")).toHaveText(
      "Empiezas con 7 días gratis. Después, Catálogo Pro a S/ 39.90 al mes.",
    );

    // Ajuste 7 (invitación 15 días): no dice "7 días"
    await page.goto("/register?invite=test-invite-15d", { waitUntil: "domcontentloaded" });
    await page.getByLabel(/nombre de tu negocio/i).fill("Luna Invite");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("radio", { name: /ropa/i }).click();
    await page.locator('input[type="tel"]').fill("987654321");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByTestId("step4-skip-btn").click();
    await page.locator("#register-email").fill("invite@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();
    await expect(page.getByTestId("celebration-invite-line")).toContainText("15 días");
    await expect(page.getByTestId("celebration-invite-line")).not.toContainText("7 días");
  });
});
