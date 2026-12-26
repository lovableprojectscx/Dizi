import { test, expect, type Page } from "@playwright/test";
import path from "node:path";

const SHOTS_DIR =
  process.env.F64_SHOTS_DIR ||
  "C:/Users/jacks/.gemini/antigravity/brain/eaf60308-b113-4dc0-9808-7e8929d9159d/scratch";

const TINY_PNG_BUF = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC",
  "base64",
);

const FAKE_USER = {
  id: "00000000-0000-0000-0000-000000000f64",
  aud: "authenticated",
  role: "authenticated",
  email: "zz-audit-f64@testdizi.com",
  app_metadata: { provider: "email", role: "store_owner" },
  user_metadata: {},
};

const BASE_STORE = {
  id: "s_zz_audit_f64",
  owner_id: FAKE_USER.id,
  slug: "zz-audit-f64",
  name: "Tienda Audit F64",
  phone: "51999888777",
  country_code: "51",
  country_iso: "PE",
  model: "grid",
  plan: "pro",
  subscription_status: "trial",
  plan_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  active: true,
  is_published: true,
  show_dizi_branding: true,
  onboarding_completed: true,
  created_at: "2026-11-18T00:00:00Z",
  categories: [
    { id: "cat_1", store_id: "s_zz_audit_f64", name: "Polos", sort_order: 0 },
    { id: "cat_2", store_id: "s_zz_audit_f64", name: "Gorras", sort_order: 1 },
  ],
  products: [],
};

async function seedSession(page: Page, expiresAtSec: number) {
  const sessionObj = {
    access_token: "dummy-access-token-for-playwright-f64",
    refresh_token: "dummy-refresh-token",
    expires_in: 3600,
    expires_at: expiresAtSec,
    token_type: "bearer",
    user: FAKE_USER,
  };
  await page.addInitScript((s) => {
    localStorage.setItem(
      "sb-zkqzdwxjthjdjchimmds-auth-token",
      JSON.stringify({ ...s, currentSession: s }),
    );
  }, sessionObj);
}

test.describe("F64 · Sesión, hora del dispositivo y subida de fotos", () => {
  test("E1 reloj 16 días atrasado muestra aviso fijo de hora al abrir el panel", async ({ page }) => {
    const clientNow = new Date("2026-11-20T05:10:00Z");
    const serverNow = new Date("2026-12-06T05:10:00Z").getTime();
    await page.clock.install({ time: clientNow });
    await seedSession(page, Math.floor(new Date("2026-11-21T05:10:00Z").getTime() / 1000));

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: serverNow }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      if (url.includes("/rest/v1/stores")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/configuracion");
    const banner = page.getByTestId("banner-clock-skew");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(
      "La fecha u hora de tu celular o computadora está mal. Activa la hora automática y vuelve a entrar.",
    );
    await expect(banner.getByRole("button", { name: "Ya la corregí" })).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "f64-aviso-hora-375.png") });
  });

  test("E2 sesión vencida que no se puede renovar muestra Tu sesión venció y no guarda a medias", async ({
    page,
  }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);
    let patchCalls = 0;

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/auth/v1/token")) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ error: "invalid_grant", error_description: "Invalid Refresh Token" }),
        });
      }
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/storage/v1/object/images/")) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            statusCode: "400",
            error: "InvalidJWT",
            message: "exp claim timestamp check failed",
          }),
        });
      }
      if (url.includes("/rest/v1/stores") && method === "PATCH") {
        patchCalls++;
        return route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/configuracion");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await page.getByRole("button", { name: /Guardar/i }).first().click();

    await expect(page.getByTestId("banner-session-expired")).toBeVisible();
    await expect(page.getByText("Tu sesión venció. Vuelve a entrar.").first()).toBeVisible();
    expect(patchCalls).toBe(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, "f64-aviso-sesion-375.png") });
  });

  test("E3 sesión vencida que sí se renueva guarda sin que la persona note nada", async ({ page }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);
    let storePatchCount = 0;

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/auth/v1/token")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            access_token: "new-valid-jwt",
            refresh_token: "new-refresh",
            expires_in: 3600,
            token_type: "bearer",
            user: FAKE_USER,
          }),
        });
      }
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/rest/v1/stores") && method === "PATCH") {
        storePatchCount++;
        if (storePatchCount === 1) {
          return route.fulfill({
            status: 401,
            contentType: "application/json",
            body: JSON.stringify({ message: "JWT expired", code: "PGRST301" }),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/configuracion");
    await page.getByRole("button", { name: /Guardar/i }).first().click();

    await expect(page.getByText("Configuración guardada correctamente")).toBeVisible();
    expect(storePatchCount).toBe(2);
    await expect(page.getByTestId("banner-session-expired")).toHaveCount(0);
  });

  test("E4 Storage 400 con sesión válida al guardar logo NO guarda base64 y conserva el logo", async ({
    page,
  }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);
    let storageCalls = 0;
    let patchCalls = 0;

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/storage/v1/object/images/")) {
        storageCalls++;
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ statusCode: "400", error: "BadRequest", message: "Invalid format" }),
        });
      }
      if (url.includes("/rest/v1/stores") && method === "PATCH") {
        patchCalls++;
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/configuracion");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await expect(page.getByText("Logo listo. Pulsa Guardar cambios para aplicarlo.")).toBeVisible();
    await page.getByRole("button", { name: /Guardar/i }).first().click();

    await expect(
      page.getByText("No se pudo subir la imagen. Intenta de nuevo o prueba con otra foto."),
    ).toBeVisible();
    expect(storageCalls).toBe(1); // No reintenta 4xx
    expect(patchCalls).toBe(0); // No guarda base64 en BD
    await page.screenshot({ path: path.join(SHOTS_DIR, "f64-error-logo-375.png") });
  });

  test("E5 Storage 400 en banner (Diseño) y bioLogo (Link en Bio) NO guarda base64", async ({
    page,
  }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);
    let patchCalls = 0;

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/storage/v1/object/images/")) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ statusCode: "400", message: "Upload rejected" }),
        });
      }
      if (url.includes("/rest/v1/stores") && method === "PATCH") {
        patchCalls++;
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    // Banner en /admin/diseno
    await page.goto("/admin/diseno");
    await page.getByRole("button", { name: /Módulos/i }).click();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "banner.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await page.getByRole("button", { name: /Guardar/i }).first().click();
    await expect(
      page.getByText("No se pudo subir la imagen. Intenta de nuevo o prueba con otra foto."),
    ).toBeVisible();
    expect(patchCalls).toBe(0);

    // bioLogo en /admin/link-bio
    await page.goto("/admin/link-bio");
    await page.getByRole("switch").first().click();
    await page.getByRole("tab", { name: /Apariencia/i }).click();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "biologo.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await page.getByRole("button", { name: /Guardar/i }).first().click();
    await expect(
      page.getByText("No se pudo subir la imagen. Intenta de nuevo o prueba con otra foto.").first(),
    ).toBeVisible();
    expect(patchCalls).toBe(0);
  });

  test("E6 foto de producto que falla al subir muestra mensaje claro y no guarda en BD", async ({
    page,
  }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);
    let productPostCalls = 0;

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/storage/v1/object/images/")) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ statusCode: "400", message: "Upload rejected" }),
        });
      }
      if (url.includes("/rest/v1/products") && method === "POST") {
        productPostCalls++;
        return route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/productos");
    await page.getByRole("button", { name: /Nuevo producto|Agregar producto/i }).first().click();
    await page.locator('[role="dialog"] input[type="file"]').first().setInputFiles({
      name: "producto.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await page.locator('[role="dialog"] input:not([type="file"])').first().fill("Polo F64");
    await page.locator('[role="dialog"] input:not([type="file"])').nth(1).fill("35");
    await page.locator('[role="dialog"] [role="combobox"]').first().click();
    await page.getByRole("option").first().click();
    await page.locator('[role="dialog"]').getByRole("button", { name: /Guardar producto/i }).click();

    await expect(
      page.getByText("No se pudo subir la imagen. Intenta de nuevo o prueba con otra foto."),
    ).toBeVisible();
    expect(productPostCalls).toBe(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, "f64-error-producto-375.png") });
  });

  test("E7 regresión flujo normal con hora y sesión correctas guarda logo, banner y producto", async ({
    page,
  }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/storage/v1/object/images/")) {
        const objectPath = url.split("/storage/v1/object/images/")[1] || "ok.webp";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ Key: `images/${objectPath}`, path: objectPath }),
        });
      }
      if (url.includes("/rest/v1/products") && method === "POST") {
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ version: 1, updated_at: new Date().toISOString() }),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/configuracion");
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await page.getByRole("button", { name: /Guardar/i }).first().click();
    await expect(page.getByText("Configuración guardada correctamente")).toBeVisible();

    await page.goto("/admin/diseno");
    await page.getByRole("button", { name: /Módulos/i }).click();
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "banner.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await page.getByRole("button", { name: /Guardar/i }).first().click();
    await expect(page.getByText(/Diseño guardado con éxito/i)).toBeVisible();

    await page.goto("/admin/productos");
    await page.getByRole("button", { name: /Nuevo producto|Agregar producto/i }).first().click();
    await page.locator('[role="dialog"] input[type="file"]').first().setInputFiles({
      name: "producto.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await page.locator('[role="dialog"] input:not([type="file"])').first().fill("Polo OK F64");
    await page.locator('[role="dialog"] input:not([type="file"])').nth(1).fill("40");
    await page.locator('[role="dialog"] [role="combobox"]').first().click();
    await page.getByRole("option").first().click();
    await page.locator('[role="dialog"]').getByRole("button", { name: /Guardar producto/i }).click();
    await expect(page.getByText(/Producto agregado|Producto guardado/i)).toBeVisible();
  });

  test("E8 sin conexión muestra Sin conexión y no sesión", async ({ page }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/rest/v1/stores") && method === "PATCH") {
        return route.abort("internetdisconnected");
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/configuracion");
    await page.getByRole("button", { name: /Guardar/i }).first().click();
    await expect(page.getByText("Sin conexión. Revisa tu internet e intenta de nuevo.")).toBeVisible();
    await expect(page.getByText(/sesión venció/i)).toHaveCount(0);
  });

  test("E9 catálogo PC sin categoría vacía (0 productos visibles)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const publicPayload = {
      id: "s_zz_audit_pc",
      slug: "zz-audit-pc",
      name: "Tienda PC F64",
      phone: "51999888777",
      country_code: "51",
      country_iso: "PE",
      model: "grid",
      plan: "pro",
      subscription_status: "active",
      active: true,
      is_published: true,
      categories: [
        { id: "c1", name: "Polos", sort_order: 0, product_count: 2 },
        { id: "c2", name: "Gorras", sort_order: 1, product_count: 1 },
        { id: "c3", name: "PAÑUELOS", sort_order: 2, product_count: 0 },
      ],
      products: [
        {
          id: "p1",
          store_id: "s_zz_audit_pc",
          category_id: "c1",
          name: "Polo Azul",
          price: 45,
          image: "/images/sin-foto.svg",
          visible: true,
          is_sample: false,
        },
        {
          id: "p2",
          store_id: "s_zz_audit_pc",
          category_id: "c1",
          name: "Polo Blanco",
          price: 40,
          image: "/images/sin-foto.svg",
          visible: true,
          is_sample: false,
        },
        {
          id: "p3",
          store_id: "s_zz_audit_pc",
          category_id: "c2",
          name: "Gorra Negra",
          price: 30,
          image: "/images/sin-foto.svg",
          visible: true,
          is_sample: false,
        },
      ],
    };

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      if (url.includes("/rest/v1/rpc/get_public_store")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(publicPayload),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/t/zz-audit-pc");
    const sidebar = page.locator("aside").first();
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText("Polos")).toBeVisible();
    await expect(sidebar.getByText("Gorras")).toBeVisible();
    await expect(sidebar.getByText("PAÑUELOS")).toHaveCount(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, "f64-catalogo-pc-sin-vacia-1280.png") });
  });

  test("E10 carga inicial de stores responde 401 muestra aviso de sesión en el panel", async ({
    page,
  }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);
    // Simular datos viejos cacheados en localStorage (como el caso SOMILE)
    await page.addInitScript((store) => {
      localStorage.setItem(
        "dizi-catalogos-v2",
        JSON.stringify({
          state: {
            stores: [{ ...store, countryIso: "PE", countryCode: "51" }],
            currentStoreId: store.id,
            lastFetched: 0,
          },
          version: 0,
        }),
      );
    }, BASE_STORE);

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      if (url.includes("/auth/v1/token")) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ error: "invalid_grant" }),
        });
      }
      if (url.includes("/rest/v1/stores")) {
        return route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ message: "JWT expired", code: "PGRST301" }),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/configuracion");
    const banner = page.getByTestId("banner-session-expired");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Tu sesión venció. Vuelve a entrar.");
    await expect(banner.getByRole("button", { name: "Entrar de nuevo" })).toBeVisible();
  });

  test("E11 error P0001 'columna protegida' no dice límite de plan", async ({ page }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/rest/v1/products") && method === "POST") {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ code: "P0001", message: "columna protegida: plan" }),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/productos");
    await page.getByRole("button", { name: /Nuevo producto|Agregar producto/i }).first().click();
    await page.locator('[role="dialog"] input:not([type="file"])').first().fill("Polo P0001");
    await page.locator('[role="dialog"] input:not([type="file"])').nth(1).fill("35");
    await page.locator('[role="dialog"] [role="combobox"]').first().click();
    await page.getByRole("option").first().click();
    await page.locator('[role="dialog"]').getByRole("button", { name: /Guardar producto/i }).click();

    await expect(page.getByText("No se pudo guardar. Intenta de nuevo.")).toBeVisible();
    await expect(page.getByText(/límite de tu plan/i)).toHaveCount(0);
  });

  test("E12 'Ya la corregí' quita el aviso sin cerrar sesión cuando la hora vuelve a estar bien", async ({
    page,
  }) => {
    const clientNow = new Date("2026-11-20T05:10:00Z");
    await page.clock.install({ time: clientNow });
    await seedSession(page, Math.floor(new Date("2026-11-21T05:10:00Z").getTime() / 1000));

    let serverNow = new Date("2026-12-06T05:10:00Z").getTime(); // 16 días de diferencia
    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: serverNow }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      if (url.includes("/rest/v1/stores")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/configuracion");
    const banner = page.getByTestId("banner-clock-skew");
    await expect(banner).toBeVisible();

    // Caso 1: pulsa "Ya la corregí" pero sigue habiendo desfase → toast.error y aviso sigue visible
    await banner.getByRole("button", { name: "Ya la corregí" }).click();
    await expect(
      page.getByText(
        "La hora todavía no coincide. Revisa que 'hora automática' esté activada y vuelve a intentar.",
      ),
    ).toBeVisible();
    await expect(banner).toBeVisible();

    // Caso 2: la usuaria corrige la hora (ahora coincide con el servidor) → toast.success y aviso desaparece
    serverNow = clientNow.getTime();
    await banner.getByRole("button", { name: "Ya la corregí" }).click();

    await expect(page.getByText("¡Listo! Ya puedes guardar.")).toBeVisible();
    await expect(banner).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/configuracion/);
  });

  test("E13 carga masiva con 401 muestra mensaje en español (nunca inglés)", async ({ page }) => {
    await seedSession(page, Math.floor(Date.now() / 1000) + 3600);

    await page.route("**/api/time", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ now: Date.now() }),
      }),
    );

    await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", (route) => {
      const url = route.request().url();
      const method = route.request().method();
      if (url.includes("/auth/v1/token")) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ error: "invalid_grant" }),
        });
      }
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([BASE_STORE]),
        });
      }
      if (url.includes("/storage/v1/object/images/")) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            statusCode: "400",
            error: "InvalidJWT",
            message: "exp claim timestamp check failed",
          }),
        });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    await page.goto("/admin/productos");
    await page.locator('input[type="file"][multiple]').first().setInputFiles({
      name: "bulk-f64.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await page
      .locator('[role="dialog"]')
      .getByRole("button", { name: /Confirmar Importación/i })
      .click();
    await page
      .locator('[role="dialog"]')
      .getByRole("button", { name: /Guardar igual/i })
      .click();

    await expect(page.getByText("Tu sesión venció. Vuelve a entrar.").first()).toBeVisible();
    await expect(page.getByText(/exp claim timestamp check failed/i)).toHaveCount(0);
  });
});
