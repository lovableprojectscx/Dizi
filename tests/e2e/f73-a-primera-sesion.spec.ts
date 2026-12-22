import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const STORE_ID = "00000000-0000-4000-8000-00000000f73a";
const USER_ID = "00000000-0000-4000-8000-00000000f73b";
const CAPTURAS_DIR = process.env.F73A_CAPTURAS_DIR || "";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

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

function makeStore(options?: { plan?: string; existingCount?: number }) {
  const plan = options?.plan ?? "pro";
  const existingCount = options?.existingCount ?? 0;
  const products = Array.from({ length: existingCount }, (_, idx) => ({
    id: `prod-existing-${idx + 1}`,
    store_id: STORE_ID,
    category_id: "cat-1",
    name: `Producto Existente ${idx + 1}`,
    price: 50,
    original_price: null,
    is_on_sale: false,
    image: "",
    description: "",
    visible: true,
    is_sample: false,
    sort_order: idx,
    variations: [],
    wholesale_tiers: [],
    version: 1,
  }));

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
    model: "grid",
    niche: "ropa",
    brand_color: "#312E81",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#e0e7ff",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    active: true,
    is_published: true,
    owner_id: USER_ID,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "General", sort_order: 0 }],
    products,
  };
}

async function mountMocks(
  page: Page,
  options?: {
    plan?: string;
    existingCount?: number;
    failNextSaveCount?: number;
  },
) {
  const dbStore = makeStore(options);
  const session = makeSession();
  let productWriteCalls = 0;
  let remainingFailures = options?.failNextSaveCount ?? 0;
  let creoProductoLogs = 0;

  await page.addInitScript(
    ({ s }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(s));
      localStorage.removeItem("dizi-catalogos-v2");
    },
    { s: session },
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
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify([]),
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
        if (remainingFailures > 0) {
          remainingFailures -= 1;
          return route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ message: "Simulated save failure" }),
          });
        }
        const rawBody = req.postDataJSON();
        const saved = Array.isArray(rawBody) ? rawBody[0] : rawBody;
        const normalized = {
          ...saved,
          id: saved?.id || `prod-saved-${dbStore.products.length + 1}`,
          store_id: STORE_ID,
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
    getSavedProducts: () => dbStore.products,
  };
}

test.describe("F73-A · Primera sesión de tienda nueva", () => {
  test("Escenario 1 y 2: selector múltiple, nombre VACÍO (no file.name), A consultar sin marcar", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await saveShot(page, "despues_01_selector_fotos_360.png");

    // Cargar 3 fotos con nombres tipo IMG_2026
    const fileInput = page.getByTestId("first-session-file-input");
    await fileInput.setInputFiles([
      { name: "IMG_20261222_001.png", mimeType: "image/png", buffer: TINY_PNG },
      { name: "IMG_20261222_002.png", mimeType: "image/png", buffer: TINY_PNG },
      { name: "IMG_20261222_003.png", mimeType: "image/png", buffer: TINY_PNG },
    ]);

    const nameInput = page.getByTestId("first-session-name-input");
    await expect(nameInput).toBeVisible();
    // RF-73.4: nombre empieza VACÍO, nunca con file.name
    await expect(nameInput).toHaveValue("");

    const consultCheckbox = page.getByTestId("first-session-consult-checkbox");
    await expect(consultCheckbox).toHaveAttribute("aria-checked", "false");

    const saveBtn = page.getByTestId("first-session-save-next");
    await expect(saveBtn).toBeDisabled();

    // Ningún borrador escrito en la base antes de guardar
    expect(mock.getProductWriteCalls()).toBe(0);
    await saveShot(page, "despues_02_editor_una_foto_360.png");

    // Llenar nombre y precio -> botón se habilita y publica
    await nameInput.fill("Vestido Lino");
    await page.getByTestId("first-session-price-input").fill("89");
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();

    // Avanza a la foto 2 con nombre nuevamente vacío
    await expect(page.getByTestId("first-session-progress-badge")).toBeHidden();
    await expect(nameInput).toHaveValue("");
    expect(mock.getProductWriteCalls()).toBe(1);
    expect(mock.getCreoProductoLogs()).toBeLessThanOrEqual(1);
  });

  test("Escenario 3: saltar, quitar y confirmación de salida con fotos pendientes sin escribir borradores", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([
      { name: "foto_a.png", mimeType: "image/png", buffer: TINY_PNG },
      { name: "foto_b.png", mimeType: "image/png", buffer: TINY_PNG },
    ]);

    // Saltar foto 1 -> sigue sin escribir nada
    await page.getByTestId("first-session-skip").click();
    expect(mock.getProductWriteCalls()).toBe(0);

    // Quitar foto 2 -> cola queda con 1 pendiente
    await page.getByTestId("first-session-remove").click();
    expect(mock.getProductWriteCalls()).toBe(0);

    // Intentar cerrar con foto pendiente -> aparece confirmación AlertDialog
    await page.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.getByText("¿Salir sin terminar?")).toBeVisible();
    await saveShot(page, "despues_03_confirmar_salida_360.png");

    await page.getByRole("button", { name: "Salir igual" }).click();
    await expect(page.getByTestId("first-session-photo-flow")).toBeHidden();
    expect(mock.getProductWriteCalls()).toBe(0);
  });

  test("Escenario 4: error al guardar muestra aviso inline + Reintentar y bloquea doble toque", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const mock = await mountMocks(page, { failNextSaveCount: 1 });

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([
      { name: "reintento.png", mimeType: "image/png", buffer: TINY_PNG },
    ]);

    const nameInput = page.getByTestId("first-session-name-input");
    await nameInput.fill("Blusa Seda");
    await page.getByTestId("first-session-price-input").fill("65");

    // 1er intento falla -> muestra error inline y conserva nombre
    await page.getByTestId("first-session-save-next").click();
    await expect(page.getByTestId("first-session-error")).toBeVisible();
    await expect(nameInput).toHaveValue("Blusa Seda");
    await saveShot(page, "despues_04_error_reintentar_360.png");

    // Reintentar -> publica y abre pantalla "Mira cómo va quedando"
    await page.getByTestId("first-session-save-next").click();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("first-session-progress-badge")).toContainText("1 de 5 productos");
    await saveShot(page, "despues_05_mira_como_va_quedando_360.png");

    expect(mock.getProductWriteCalls()).toBe(2);
    expect(mock.getSavedProducts().length).toBe(1);
  });

  test("Escenario 5 (fix C3): formulario simple (?bienvenida=1) NO salta al dashboard y 'Agregar otro' abre el modal", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountMocks(page);

    await page.goto("/admin/productos?bienvenida=1", {
      waitUntil: "domcontentloaded",
    });

    const nameInput = page.locator('input[placeholder*="Ej" i], input[name="name"]').first();
    await expect(nameInput).toBeVisible({ timeout: 20000 });
    await nameInput.fill("Polera Negra");

    const priceInput = page.locator('input[inputmode="decimal"], input[placeholder*="0.00" i]').first();
    await priceInput.fill("59");

    const saveBtn = page.getByRole("button", { name: /Guardar|Publicar|Agregar producto/i }).last();
    await saveBtn.click();

    // Sigue en /admin/productos y muestra pantalla de progreso (NO navega a /admin/dashboard)
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    expect(page.url()).toContain("/admin/productos");

    // El botón "Agregar otro" del toast ahora sí abre el modal de producto
    const addAnotherBtn = page.getByRole("button", { name: "Agregar otro" });
    await expect(addAnotherBtn).toBeVisible({ timeout: 8000 });
    await addAnotherBtn.click();

    const reopenedName = page.locator('input[placeholder*="Ej" i], input[name="name"]').first();
    await expect(reopenedName).toBeVisible({ timeout: 8000 });
    await saveShot(page, "despues_06_c3_agregar_otro_abierto_360.png");
  });

  test("Escenario 6: respeta límite del plan (slots restantes)", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    // Plan emprendedor tiene límite 100; ponemos 99 existentes -> 1 slot disponible
    await mountMocks(page, { plan: "emprendedor", existingCount: 99 });

    await page.goto("/admin/productos?bienvenida=1&modo=fotos", {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([
      { name: "uno.png", mimeType: "image/png", buffer: TINY_PNG },
      { name: "dos.png", mimeType: "image/png", buffer: TINY_PNG },
      { name: "tres.png", mimeType: "image/png", buffer: TINY_PNG },
    ]);

    // Solo debe aceptar 1 foto (slot restante) y mostrar el aviso/toast
    await expect(page.getByText(/Tu plan permite 1 producto más/i).first()).toBeVisible({
      timeout: 5000,
    });
    await expect(page.getByText("Foto 1 de 1")).toBeVisible();
  });
});
