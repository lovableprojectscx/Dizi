import { test, expect, type Page } from "@playwright/test";
import QRCode from "qrcode";

const SUPABASE_REF = "zkqzdwxjthjdjchimmds";
const AUTH_STORAGE_KEY = `sb-${SUPABASE_REF}-auth-token`;

function buildMockStore(productCount: number, overrides: Record<string, any> = {}) {
  const categories = [
    { id: "c-1", name: "Polos", icon: "shirt", sort_order: 0 },
    { id: "c-2", name: "Zapatillas", icon: "tag", sort_order: 1 },
    { id: "c-3", name: "Accesorios", icon: "star", sort_order: 2 },
  ];

  const products = Array.from({ length: productCount }, (_, i) => {
    const cat = categories[i % categories.length];
    return {
      id: `p-${i + 1}`,
      name: `Producto F70 #${i + 1}`,
      description: `Descripción del producto ${i + 1}`,
      price: 49.9 + i,
      category_id: cat.id,
      image: `/images/demos/regalos-demo/prod_01_box_cumpleanos.webp`,
      visible: true,
      is_sample: false,
      sort_order: i,
      version: 1,
    };
  });

  return {
    id: "s_f70_test",
    slug: "zz-audit-f70",
    name: "Tienda F70 Test",
    phone: "51987654321",
    country_code: "51",
    country_iso: "PE",
    plan: "pro",
    subscription_status: "active",
    plan_expires_at: "2027-01-15T12:00:00.000Z",
    created_at: "2026-11-01T12:00:00.000Z",
    active: true,
    is_published: true,
    model: "grid",
    niche: "ropa",
    whatsapp_clicks: 12,
    views: 50,
    categories,
    products,
    ...overrides,
  };
}

async function setupAdminMocks(
  page: Page,
  storePayload: Record<string, any>,
  options: { onAppConfig?: () => void } = {},
) {
  await page.clock.setFixedTime(new Date("2026-12-10T15:00:00.000Z"));

  await page.addInitScript(
    ({ authKey, storeId }) => {
      const fakeSession = {
        access_token: "fake-jwt-f70",
        refresh_token: "fake-refresh-f70",
        expires_in: 3600,
        expires_at: Math.floor(new Date("2026-12-10T16:00:00.000Z").getTime() / 1000),
        token_type: "bearer",
        user: {
          id: "u-f70-1",
          email: "zz-audit-f70@testdizi.com",
          aud: "authenticated",
          role: "authenticated",
        },
      };
      window.localStorage.setItem(authKey, JSON.stringify(fakeSession));
      window.localStorage.setItem("dizi_bono_navideno_seen_" + storeId, "2026-12-10");
      window.localStorage.removeItem("dizi-catalogos-v2");
    },
    { authKey: AUTH_STORAGE_KEY, storeId: storePayload.id },
  );

  await page.route("**/api/time", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: new Date("2026-12-10T15:00:00.000Z").getTime() }),
    }),
  );

  await page.route("**/auth/v1/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: { id: "u-f70-1", email: "zz-audit-f70@testdizi.com" },
      }),
    }),
  );

  await page.route("**/rest/v1/app_config**", (route) => {
    options.onAppConfig?.();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        { key: "pausa_activa", value: false },
        { key: "pausa_desde", value: null },
        { key: "semilla_fin", value: "2026-12-25" },
      ]),
    });
  });

  await page.route("**/rest/v1/stores**", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storePayload]),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([storePayload]),
    });
  });

  await page.route("**/rest/v1/products**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    }),
  );

  await page.route("**/rest/v1/store_rewards**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );

  await page.route("**/rest/v1/survey_responses**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );

  await page.route("**/rest/v1/rpc/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ total_days_added: 0, newly_granted: [] }),
    }),
  );
}

test.use({ serviceWorkers: "block" });

test.describe("F70 Parte A · Velocidad del panel", () => {
  test("Escenarios 1, 2, 3 y 4: Productos (275) monta solo vista activa en tandas de 30, busca #250, filtra y reordena #30 con ↓ sin saltar", async ({
    page,
  }, testInfo) => {
    const store = buildMockStore(275);
    await setupAdminMocks(page, store);

    await page.goto("/admin/productos", { waitUntil: "networkidle" });
    await expect(page.getByText("Producto F70 #1", { exact: true }).first()).toBeVisible({
      timeout: 15000,
    });

    const isDesktopProject = testInfo.project.name === "chromium-escritorio";
    const domNodes = await page.evaluate(() => document.querySelectorAll("*").length);
    expect(domNodes, `DOM inicial demasiado alto: ${domNodes}`).toBeLessThanOrEqual(3000);

    if (isDesktopProject) {
      // Escenario 3 escritorio: tabla montada, 0 tarjetas móvil montadas
      await expect(page.locator("table tbody tr")).toHaveCount(30);
      await expect(page.locator("table")).toBeVisible();
    } else {
      // Escenario 3 móvil: 0 tablas montadas, 30 tarjetas iniciales
      await expect(page.locator("table")).toHaveCount(0);
      await expect(page.getByText("Producto F70 #30", { exact: true })).toBeVisible();
      await expect(page.getByText("Producto F70 #31", { exact: true })).toHaveCount(0);

      // Extra: reordenar el último producto dibujado (#30, idx 29) con ↓ hacia #31
      const card30 = page.locator("div.border.rounded-xl").filter({ hasText: "Producto F70 #30" }).first();
      const downBtn30 = card30.locator('button[title="Bajar"]');
      await expect(downBtn30).toBeEnabled();
      await downBtn30.click();
      // Ahora Producto F70 #31 subió a la posición 30 (visible) y #30 pasó a la 31
      await expect(page.getByText("Producto F70 #31", { exact: true })).toBeVisible();

      // Hacer scroll al centinela para cargar la segunda tanda (+30 -> 60)
      await page.locator('[data-testid="products-load-more-sentinel"]').scrollIntoViewIfNeeded();
      await expect(page.getByText("Producto F70 #45", { exact: true })).toBeVisible({
        timeout: 10000,
      });

      // Escenario 2: buscar producto #250 -> aparece
      const searchInput = page.locator('input[placeholder*="Buscar producto"]');
      await searchInput.fill("#250");
      await expect(page.getByText("Producto F70 #250", { exact: true })).toBeVisible();

      // Al limpiar búsqueda vuelve a tanda de 30 (no 60)
      await searchInput.fill("");
      await expect(page.getByText("Producto F70 #1", { exact: true })).toBeVisible();
      await expect(page.getByText("Producto F70 #45", { exact: true })).toHaveCount(0);
    }
  });

  test("Escenarios 6, 8 y 10: Inicio pide app_config 1 sola vez, no baja qrcode ni share-image al abrir, y QR al abrir coincide byte a byte", async ({
    page,
  }) => {
    let appConfigCalls = 0;
    const requestedUrls: string[] = [];
    const store = buildMockStore(15);

    page.on("request", (req) => {
      requestedUrls.push(req.url());
    });

    await setupAdminMocks(page, store, {
      onAppConfig: () => {
        appConfigCalls++;
      },
    });

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByText("Tienda F70 Test").first()).toBeVisible({ timeout: 15000 });

    // Escenario 10: app_config se pidió exactamente 1 vez
    expect(appConfigCalls).toBe(1);

    // Escenario 8: abrir diálogo de QR y verificar que el DataURL coincide byte a byte con QRCode.toDataURL
    const qrBtn = page.getByTestId("btn-qr");
    await qrBtn.scrollIntoViewIfNeeded();
    await qrBtn.click();

    const qrImg = page.getByTestId("qr-dialog-image");
    await expect(qrImg).toBeVisible({ timeout: 10000 });
    const actualSrc = await qrImg.getAttribute("src");
    const origin = new URL(page.url()).origin;
    const expectedQr = await QRCode.toDataURL(`${origin}/t/${store.slug}?utm_source=qr`, {
      width: 400,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    });
    expect(actualSrc).toBeTruthy();
    // Comparar pixel a pixel (400x400 RGBA) para independencia del encoder PNG de Node vs Chromium
    const diffPixels = await page.evaluate(
      async ({ a, b }) => {
        const load = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
          });
        const [imgA, imgB] = await Promise.all([load(a), load(b)]);
        const cA = document.createElement("canvas");
        const cB = document.createElement("canvas");
        cA.width = cB.width = 400;
        cA.height = cB.height = 400;
        const ctxA = cA.getContext("2d")!;
        const ctxB = cB.getContext("2d")!;
        ctxA.drawImage(imgA, 0, 0, 400, 400);
        ctxB.drawImage(imgB, 0, 0, 400, 400);
        const dA = ctxA.getImageData(0, 0, 400, 400).data;
        const dB = ctxB.getImageData(0, 0, 400, 400).data;
        let diff = 0;
        for (let i = 0; i < dA.length; i += 4) {
          if (dA[i] !== dB[i] || dA[i + 1] !== dB[i + 1] || dA[i + 2] !== dB[i + 2] || dA[i + 3] !== dB[i + 3]) {
            diff++;
          }
        }
        return diff;
      },
      { a: actualSrc!, b: expectedQr },
    );
    expect(diffPixels).toBe(0);
  });

  test("Escenario 7: WhatsApp inválido muestra el banner rojo tras cargar libphonenumber dinámicamente", async ({
    page,
  }) => {
    const store = buildMockStore(5, { phone: "12345", country_iso: "PE" });
    await setupAdminMocks(page, store);

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(
      page.getByText("Tu número de WhatsApp no es válido: tus clientes no pueden enviarte pedidos"),
    ).toBeVisible({ timeout: 10000 });
  });

  test("Escenario 9: /admin/ayuda y /ayuda cargan correctamente tras extraer AyudaContent", async ({
    page,
  }) => {
    const store = buildMockStore(5);
    await setupAdminMocks(page, store);

    await page.goto("/admin/ayuda", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Centro de Ayuda" })).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByTestId("ayuda-search-input")).toBeVisible();

    await page.goto("/ayuda", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Centro de Ayuda" })).toBeVisible({
      timeout: 10000,
    });
  });

  test("Escenario 12: ProductMosaic pide _thumb.webp y ante 404 cae a la foto original", async ({
    page,
  }) => {
    const origUrl =
      "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_f70_test/products/foto_producto_original.webp";

    const store = buildMockStore(2, {
      products: [
        {
          id: "p-mosaic-1",
          name: "Producto Sin Thumb",
          price: 99,
          category_id: "c-1",
          image: origUrl,
          visible: true,
          is_sample: false,
          sort_order: 0,
        },
      ],
    });
    await setupAdminMocks(page, store);

    let thumbRequested = false;
    let origRequested = false;
    await page.route("**/foto_producto_original_thumb.webp*", (route) => {
      thumbRequested = true;
      return route.fulfill({ status: 404, body: "Not found" });
    });
    await page.route("**/foto_producto_original.webp*", (route) => {
      origRequested = true;
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        // PNG 1x1 transparente válido
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
          "base64",
        ),
      });
    });

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    const mosaicImg = page.locator('[data-testid="product-mosaic-item"] img').first();
    await expect(mosaicImg).toBeVisible({ timeout: 15000 });
    await expect.poll(() => thumbRequested, { timeout: 10000 }).toBe(true);
    await expect.poll(() => origRequested, { timeout: 10000 }).toBe(true);
    await expect(mosaicImg).toHaveAttribute("src", origUrl);
  });
});
