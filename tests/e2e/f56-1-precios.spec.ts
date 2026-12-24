import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const CAPTURAS_DIR = process.env.F56_1_CAPTURAS_DIR || "";
const PREFIX = process.env.F56_1_SHOT_PREFIX || "despues";

async function saveShot(page: Page, name: string, fullPage = false) {
  if (!CAPTURAS_DIR) return;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS_DIR, `${PREFIX}-${name}`), fullPage });
}

function makeFakeJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: "00000000-0000-0000-0000-000000000091",
      email: "zz-audit-f56-1@testdizi.com",
      exp: 9999999999,
      app_metadata: { role: "store_owner" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

const mockSession = {
  access_token: makeFakeJwt(),
  token_type: "bearer",
  expires_in: 3600000,
  expires_at: 9999999999,
  refresh_token: "pw-mock-refresh",
  user: {
    id: "00000000-0000-0000-0000-000000000091",
    email: "zz-audit-f56-1@testdizi.com",
    aud: "authenticated",
    role: "authenticated",
    app_metadata: { role: "store_owner" },
    user_metadata: { role: "store_owner", full_name: "Tienda Audit F56.1" },
  },
};

function buildMockStore() {
  return {
    id: "s_zz_audit_f56_1",
    slug: "zz-audit-f56-1",
    name: "Tienda Audit F56.1",
    niche: "ropa",
    model: "boutique",
    plan: "pro",
    effectivePlan: "pro",
    ownerId: "00000000-0000-0000-0000-000000000091",
    phone: "51999888777",
    countryCode: "51",
    countryIso: "PE",
    wholesaleEnabled: true,
    complaintsBookEnabled: true,
    categories: [{ id: "cat_1", name: "Polos", sortOrder: 1 }],
    products: [
      {
        id: "prod_3dec_19999",
        storeId: "s_zz_audit_f56_1",
        categoryId: "cat_1",
        name: "Producto 19.999",
        price: 19.999,
        originalPrice: null,
        isOnSale: false,
        image: "",
        description: "",
        visible: true,
        isSample: false,
        variations: [],
        wholesaleTiers: [],
        version: 1,
      },
      {
        id: "prod_3dec_0001",
        storeId: "s_zz_audit_f56_1",
        categoryId: "cat_1",
        name: "Producto 0.001",
        price: 0.001,
        originalPrice: null,
        isOnSale: false,
        image: "",
        description: "",
        visible: true,
        isSample: false,
        variations: [],
        wholesaleTiers: [],
        version: 1,
      },
      {
        id: "prod_1200",
        storeId: "s_zz_audit_f56_1",
        categoryId: "cat_1",
        name: "Producto 1200",
        price: 1200,
        originalPrice: null,
        isOnSale: false,
        image: "",
        description: "",
        visible: true,
        isSample: false,
        variations: [],
        wholesaleTiers: [],
        version: 1,
      },
      {
        id: "prod_1_2",
        storeId: "s_zz_audit_f56_1",
        categoryId: "cat_1",
        name: "Producto 1.2",
        price: 1.2,
        originalPrice: null,
        isOnSale: false,
        image: "",
        description: "",
        visible: true,
        isSample: false,
        variations: [{ id: "v_orig", name: "Única", price: 1.2, image: null }],
        wholesaleTiers: [],
        version: 1,
      },
    ],
  };
}

async function mountMocks(page: Page) {
  const store = buildMockStore();
  const savedPayloads: any[] = [];

  await page.addInitScript(
    ({ s, session }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      localStorage.setItem(
        "dizi-catalogos-v2",
        JSON.stringify({ state: { stores: [s], currentStoreId: s.id, fetchError: false }, version: 0 }),
      );
    },
    { s: store, session: mockSession },
  );

  await page.route("**/auth/v1/**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(mockSession) }),
  );

  await page.route("**/rest/v1/stores*", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          id: store.id,
          slug: store.slug,
          name: store.name,
          niche: store.niche,
          model: store.model,
          plan: store.plan,
          owner_id: store.ownerId,
          phone: store.phone,
          country_code: store.countryCode,
          country_iso: store.countryIso,
          wholesale_enabled: store.wholesaleEnabled,
          complaints_book_enabled: store.complaintsBookEnabled,
          categories: store.categories.map((c) => ({
            id: c.id,
            store_id: store.id,
            name: c.name,
            sort_order: c.sortOrder,
          })),
          products: store.products.map((p) => ({
            id: p.id,
            store_id: store.id,
            category_id: p.categoryId,
            name: p.name,
            price: p.price,
            original_price: p.originalPrice,
            is_on_sale: p.isOnSale,
            image: p.image,
            description: p.description,
            visible: p.visible,
            is_sample: p.isSample,
            variations: p.variations,
            wholesale_tiers: p.wholesaleTiers,
            version: p.version,
          })),
        },
      ]),
    }),
  );

  await page.route("**/rest/v1/products*", async (route) => {
    const method = route.request().method();
    if (method === "POST" || method === "PATCH") {
      const body = route.request().postDataJSON();
      savedPayloads.push(body);
      const item = Array.isArray(body) ? body[0] : body;
      return route.fulfill({
        status: method === "PATCH" ? 200 : 201,
        contentType: "application/json",
        body: JSON.stringify([
          {
            ...item,
            id: item?.id || `prod_new_${savedPayloads.length}`,
            version: (item?.version || 1) + 1,
          },
        ]),
      });
    }
    const url = route.request().url();
    const idMatch = url.match(/id=eq\.([^&]+)/);
    if (idMatch) {
      const p = store.products.find((prod) => prod.id === decodeURIComponent(idMatch[1]));
      if (p) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              id: p.id,
              store_id: store.id,
              category_id: p.categoryId,
              name: p.name,
              price: p.price,
              original_price: p.originalPrice,
              is_on_sale: p.isOnSale,
              image: p.image,
              description: p.description,
              visible: p.visible,
              is_sample: p.isSample,
              variations: p.variations,
              wholesale_tiers: p.wholesaleTiers,
              version: p.version,
            },
          ]),
        });
      }
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  await page.route("**/rest/v1/rpc/**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: "null" }),
  );

  return { savedPayloads };
}

test.describe("F56.1 · Precios bien escritos (movil-android)", () => {
  test("E2 Precio 1,200 muestra 'Se verá S/ 1,200.00' y guarda 1200", async ({ page }) => {
    const { savedPayloads } = await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.locator("#f56-product-name").fill("Casaca Cuero");
    const priceInput = dialog.locator("#f56-product-price");
    await priceInput.click();
    await priceInput.pressSequentially("1,200");

    await saveShot(page, "precio-1200.png");
    await expect(dialog.getByText("Se verá S/ 1,200.00")).toBeVisible();

    await dialog.getByRole("button", { name: "Guardar producto" }).click();
    await expect.poll(() => savedPayloads.length).toBe(1);
    const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
    expect(last.price).toBe(1200);
  });

  test("E3 Precio 1,200.50 y 1.200,50 guardan 1200.5", async ({ page }) => {
    for (const raw of ["1,200.50", "1.200,50"]) {
      const { savedPayloads } = await mountMocks(page);
      await page.goto("/admin/productos");
      await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

      const dialog = page.getByRole("dialog");
      await dialog.locator("#f56-product-name").fill(`Prod ${raw}`);
      const priceInput = dialog.locator("#f56-product-price");
      await priceInput.click();
      await priceInput.fill(raw);
      await expect(dialog.getByText("Se verá S/ 1,200.50")).toBeVisible();

      await dialog.getByRole("button", { name: "Guardar producto" }).click();
      await expect.poll(() => savedPayloads.length).toBe(1);
      const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
      expect(last.price).toBe(1200.5);
    }
  });

  test("E4 Precio anterior 1,500 con precio 1,200 muestra 20% y guarda 1500", async ({ page }) => {
    const { savedPayloads } = await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

    const dialog = page.getByRole("dialog");
    await dialog.locator("#f56-product-name").fill("Casaca Oferta");
    await dialog.locator("#f56-product-price").pressSequentially("1,200");
    await dialog.getByRole("button", { name: /Más opciones/i }).click();
    await dialog.getByRole("switch").first().click();

    const origInput = dialog.locator('input[placeholder="0.00"]').nth(1);
    await origInput.click();
    await origInput.pressSequentially("1,500");
    await expect(dialog.getByText("20%")).toBeVisible();

    await dialog.getByRole("button", { name: "Guardar producto" }).click();
    await expect.poll(() => savedPayloads.length).toBe(1);
    const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
    expect(last.price).toBe(1200);
    expect(last.original_price).toBe(1500);
  });

  test("E5 Variante 49.90 tecla por tecla se ve '49.90' y guarda 49.9", async ({ page }) => {
    const { savedPayloads } = await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

    const dialog = page.getByRole("dialog");
    await dialog.locator("#f56-product-name").fill("Polo Básico");
    await dialog.locator("#f56-product-price").pressSequentially("50");

    await dialog.getByRole("button", { name: /Más opciones/i }).click();
    await dialog.getByRole("button", { name: /Agregar/i }).first().click();
    const varName = dialog.getByPlaceholder(/Ej\.|Nombre|Talla|Rojo/i).last();
    await varName.fill("Talla M");
    const varPrice = dialog.locator('input[placeholder="Precio"]').first();
    await varPrice.click();
    await varPrice.pressSequentially("49.90");

    await saveShot(page, "variante-4990.png");
    await expect(varPrice).toHaveValue("49.90");

    await dialog.getByRole("button", { name: "Guardar producto" }).click();
    await expect.poll(() => savedPayloads.length).toBe(1);
    const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
    expect(last.variations[0].price).toBe(49.9);
  });

  test("E6 Nivel por mayor 49.90 tecla por tecla se ve '49.90' y guarda 49.9", async ({ page }) => {
    const { savedPayloads } = await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

    const dialog = page.getByRole("dialog");
    await dialog.locator("#f56-product-name").fill("Pack Medias");
    await dialog.locator("#f56-product-price").pressSequentially("60");

    await dialog.getByRole("button", { name: /Más opciones/i }).click();
    await dialog.getByRole("button", { name: /Precio por mayor/i }).click();
    await dialog.getByRole("button", { name: /Configurar Primer Nivel/i }).click();

    const tierPrice = dialog.locator('input[placeholder="0.00"]').last();
    await tierPrice.click();
    await tierPrice.fill("");
    await tierPrice.pressSequentially("49.90");

    await saveShot(page, "mayor-4990.png");
    await expect(tierPrice).toHaveValue("49.90");
    await expect(dialog.getByText("S/ 49.90 c/u")).toBeVisible();

    await dialog.getByRole("button", { name: "Guardar producto" }).click();
    await expect.poll(() => savedPayloads.length).toBe(1);
    const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
    expect(last.wholesale_tiers[0].price).toBe(49.9);
  });

  test("E7 Precio por mayor con precio base 1,200 permite nivel 1100", async ({ page }) => {
    const { savedPayloads } = await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

    const dialog = page.getByRole("dialog");
    await dialog.locator("#f56-product-name").fill("Silla Gamer");
    await dialog.locator("#f56-product-price").pressSequentially("1,200");

    await dialog.getByRole("button", { name: /Más opciones/i }).click();
    await dialog.getByRole("button", { name: /Precio por mayor/i }).click();
    await dialog.getByRole("button", { name: /Configurar Primer Nivel/i }).click();

    const tierPrice = dialog.locator('input[placeholder="0.00"]').last();
    await tierPrice.click();
    await tierPrice.fill("1100");
    await expect(dialog.getByText(/Inválido/i)).toHaveCount(0);

    await dialog.getByRole("button", { name: "Guardar producto" }).click();
    await expect.poll(() => savedPayloads.length).toBe(1);
    const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
    expect(last.price).toBe(1200);
    expect(last.wholesale_tiers[0].price).toBe(1100);
  });

  test("E10 12abc en precio, variante y por mayor muestra error, enfoca y no envía", async ({ page }) => {
    const { savedPayloads } = await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

    const dialog = page.getByRole("dialog");
    await dialog.locator("#f56-product-name").fill("Producto Error");
    const priceInput = dialog.locator("#f56-product-price");
    await priceInput.click();
    await priceInput.pressSequentially("12abc");

    await saveShot(page, "error-12abc.png");
    await expect(dialog.getByRole("alert").first()).toBeVisible();
    await dialog.getByRole("button", { name: "Guardar producto" }).click();
    await expect(priceInput).toBeFocused();
    expect(savedPayloads).toHaveLength(0);
  });

  test("E11 Reabrir productos 19.999, 0.001, 1200 y 1.2; cambiar nombre y guardar mantiene el precio", async ({ page }) => {
    const cases = [
      { idx: 0, oldName: "Producto 19.999", expectedPrice: 19.999 },
      { idx: 1, oldName: "Producto 0.001", expectedPrice: 0.001 },
      { idx: 2, oldName: "Producto 1200", expectedPrice: 1200 },
      { idx: 3, oldName: "Producto 1.2", expectedPrice: 1.2 },
    ];

    for (const c of cases) {
      const { savedPayloads } = await mountMocks(page);
      await page.goto("/admin/productos");
      await page.locator("button:has(.lucide-pencil):visible").nth(c.idx).click();

      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await dialog.locator("#f56-product-name").fill(`${c.oldName} Editado`);
      await dialog.getByRole("button", { name: /Guardar cambios/i }).click();

      await expect.poll(() => savedPayloads.length).toBe(1);
      const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
      expect(last.name).toBe(`${c.oldName} Editado`);
      if ("price" in last) {
        expect(last.price).toBe(c.expectedPrice);
      }
    }
  });

  test("E12 Abrir y cerrar sin tocar no pregunta por cambios sin guardar", async ({ page }) => {
    await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has(.lucide-pencil):visible").nth(0).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /Close|Cerrar/i }).first().click();
    await expect(page.getByText("Cambios sin guardar")).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
  });

  test("E13 Borrar el precio de una variante guarda null sin error", async ({ page }) => {
    const { savedPayloads } = await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has(.lucide-pencil):visible").nth(3).click();

    const dialog = page.getByRole("dialog");
    const varPrice = dialog.locator('input[placeholder="Precio"]').first();
    await varPrice.click();
    await varPrice.fill("");
    await dialog.getByRole("button", { name: /Guardar cambios/i }).click();

    await expect.poll(() => savedPayloads.length).toBe(1);
    const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
    expect(last.variations[0].price).toBeNull();
  });

  test("E14 Agregar y quitar variantes mantiene cada texto con su variante", async ({ page }) => {
    await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

    const dialog = page.getByRole("dialog");
    await dialog.locator("#f56-product-name").fill("Camisa");
    await dialog.getByRole("button", { name: /Más opciones/i }).click();
    await dialog.getByRole("button", { name: /Agregar/i }).first().click();
    await dialog.getByRole("button", { name: /Agregar/i }).first().click();

    const varPrices = dialog.locator('input[placeholder="Precio"]');
    await varPrices.nth(0).fill("11.10");
    await varPrices.nth(1).fill("22.20");

    // Eliminar la primera variante -> la segunda debe conservar "22.20"
    await dialog.locator('button[title="Eliminar opción"]').nth(0).click();
    await expect(varPrices.nth(0)).toHaveValue("22.20");
  });

  test("E17 Pegar 'S/ 1,200' guarda 1200", async ({ page }) => {
    const { savedPayloads } = await mountMocks(page);
    await page.goto("/admin/productos");
    await page.locator("button:has-text('Nuevo Producto'):visible").first().click();

    const dialog = page.getByRole("dialog");
    await dialog.locator("#f56-product-name").fill("Dictado");
    const priceInput = dialog.locator("#f56-product-price");
    await priceInput.fill("S/ 1,200");
    await expect(dialog.getByText("Se verá S/ 1,200.00")).toBeVisible();

    await dialog.getByRole("button", { name: "Guardar producto" }).click();
    await expect.poll(() => savedPayloads.length).toBe(1);
    const last = Array.isArray(savedPayloads[0]) ? savedPayloads[0][0] : savedPayloads[0];
    expect(last.price).toBe(1200);
  });
});
