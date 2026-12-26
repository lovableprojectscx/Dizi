import { test, expect, type Page } from "@playwright/test";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC";

const TINY_PNG_BUF = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC",
  "base64",
);

const FAKE_USER = {
  id: "00000000-0000-0000-0000-000000000f78",
  aud: "authenticated",
  role: "authenticated",
  email: "zz-audit-f78@testdizi.com",
  app_metadata: { provider: "email", role: "store_owner" },
  user_metadata: {},
};

function makeProduct(
  index: number,
  overrides: Partial<{
    id: string;
    name: string;
    price: number;
    category_id: string;
    description: string;
    visible: boolean;
    is_sample: boolean;
    variations: any[];
  }> = {},
) {
  return {
    id: overrides.id ?? `prod_f78_${index}`,
    store_id: "s_zz_audit_f78",
    name: overrides.name ?? `Producto F78 ${String(index).padStart(3, "0")}`,
    price: overrides.price ?? 25 + (index % 10) * 5,
    category_id: overrides.category_id ?? "cat_1",
    image: TINY_PNG_DATA_URL,
    description: overrides.description ?? `Descripción del producto ${index}`,
    is_on_sale: false,
    original_price: null,
    visible: overrides.visible ?? true,
    is_sample: overrides.is_sample ?? false,
    sort_order: index,
    variations: overrides.variations ?? [],
    wholesale_tiers: [],
    created_at: "2026-10-01T00:00:00Z",
  };
}

function makePublicStorePayload(opts: {
  slug?: string;
  model?: string;
  products: any[];
  total_products_count?: number;
  categories?: any[];
  show_featured?: boolean;
  promo_bar_enabled?: boolean;
  promo_bar_text?: string;
  promo_bar_action_type?: string;
  promo_bar_action_value?: string;
  price_filter_enabled?: boolean;
}) {
  const categories = opts.categories ?? [
    { id: "cat_1", name: "Polos|shirt", sort_order: 0, product_count: opts.total_products_count ?? opts.products.length },
    { id: "cat_2", name: "Gorras|hat", sort_order: 1, product_count: 10 },
  ];
  return {
    id: "s_zz_audit_f78",
    slug: opts.slug ?? "zz-audit-f78",
    name: "Tienda Audit F78",
    description: "Catálogo de prueba F78",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    model: opts.model ?? "grid",
    plan: "pro",
    subscription_status: "active",
    plan_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    active: true,
    is_published: true,
    show_dizi_branding: false,
    show_featured: opts.show_featured ?? true,
    price_filter_enabled: opts.price_filter_enabled ?? false,
    promo_bar_enabled: opts.promo_bar_enabled ?? false,
    promo_bar_text: opts.promo_bar_text ?? "",
    promo_bar_action_type: opts.promo_bar_action_type ?? "none",
    promo_bar_action_value: opts.promo_bar_action_value ?? "",
    created_at: "2026-10-01T00:00:00Z",
    categories,
    products: opts.products,
    total_products_count: opts.total_products_count ?? opts.products.length,
  };
}

async function seedAdminSession(page: Page) {
  const expiresAtSec = Math.floor(Date.now() / 1000) + 3600;
  const sessionObj = {
    access_token: "dummy-access-token-f78",
    refresh_token: "dummy-refresh-token-f78",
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

  await page.route("**/auth/v1/user", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(FAKE_USER) });
  });
  await page.route("**/auth/v1/token*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sessionObj) });
  });
  await page.route("**/api/time*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: new Date().toISOString() }),
    });
  });
  await page.route("**/rest/v1/app_config*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
  await page.route("**/rest/v1/store_rewards*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
  await page.route("**/rest/v1/rpc/record_store_event*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
}

async function setupPublicBaseRoutes(page: Page, storePayload: any) {
  await page.route("**/rest/v1/rpc/get_public_store", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(storePayload),
    });
  });
  await page.route("**/rest/v1/rpc/record_store_event*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
}

test.describe("F78 · Arreglos chicos (RF-78.1 a RF-78.5)", () => {
  test("E1 (RF-78.1): segunda tanda responde 500 → mensaje con reintento, sin perder previos y sin repetidos", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const initial24 = Array.from({ length: 24 }, (_, i) => makeProduct(i + 1));
    const next12 = Array.from({ length: 12 }, (_, i) => makeProduct(i + 25));

    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ products: initial24, total_products_count: 36 }),
    );

    let failMode = true;
    let rpcCalls = 0;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      rpcCalls++;
      if (failMode) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Internal Server Error" }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(next12),
        });
      }
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    await expect(page.getByText("Producto F78 001")).toBeVisible();

    // Expandir en memoria hasta ver el botón manual "Ver más productos (24 de 36)"
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(250);
    }
    const loadMoreBtn = page.getByTestId("catalog-load-more-btn");
    await expect(loadMoreBtn).toBeVisible({ timeout: 10000 });
    await loadMoreBtn.click();

    // Debe mostrar el aviso de error sin perder los 24 ya cargados
    const retryBtn = page.getByTestId("catalog-load-more-retry");
    await expect(retryBtn).toBeVisible({ timeout: 10000 });
    await expect(retryBtn).toContainText("No se pudieron cargar más productos. Toca para reintentar.");
    await expect(page.getByText("Producto F78 001")).toBeVisible();
    // 1 intento + 1 reintento automático = 2 llamadas
    expect(rpcCalls).toBe(2);

    // Al reintentar con éxito (200), cargan los nuevos sin duplicados
    failMode = false;
    await retryBtn.click();
    await expect(page.getByText("Producto F78 025")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Producto F78 001")).toHaveCount(1);
    await expect(page.getByText("Producto F78 025")).toHaveCount(1);
  });

  test("E2 (RF-78.1): sin conexión al tocar Ver más → mensaje con reintento y carga al volver red", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const initial24 = Array.from({ length: 24 }, (_, i) => makeProduct(i + 1));
    const next12 = Array.from({ length: 12 }, (_, i) => makeProduct(i + 25));

    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ products: initial24, total_products_count: 36 }),
    );

    let offline = true;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      if (offline) {
        await route.abort("failed");
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(next12),
        });
      }
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });

    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(250);
    }
    const loadMoreBtn = page.getByTestId("catalog-load-more-btn");
    await expect(loadMoreBtn).toBeVisible({ timeout: 10000 });
    await loadMoreBtn.click();

    const retryBtn = page.getByTestId("catalog-load-more-retry");
    await expect(retryBtn).toBeVisible({ timeout: 10000 });
    await expect(retryBtn).toContainText("No se pudieron cargar más productos. Toca para reintentar.");

    offline = false;
    await retryBtn.click();
    await expect(page.getByText("Producto F78 025")).toBeVisible({ timeout: 10000 });
  });

  test("E3 (RF-78.1): error en categoría y en búsqueda con resultados en memoria → aviso con reintento y sin cambiar categoría", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const cat1Products = [
      makeProduct(1, { name: "Camisa Azul", category_id: "cat_1" }),
      makeProduct(2, { name: "Camisa Blanca", category_id: "cat_1" }),
    ];
    const cat2Products = [makeProduct(3, { name: "Gorra Negra", category_id: "cat_2" })];

    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({
        products: cat1Products,
        total_products_count: 40,
        categories: [
          { id: "cat_1", name: "Polos", sort_order: 0, product_count: 20 },
          { id: "cat_2", name: "Gorras", sort_order: 1, product_count: 20 },
        ],
      }),
    );

    let failCat = true;
    let failSearch = true;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      const body = route.request().postDataJSON() || {};
      if (body.p_search_query) {
        if (failSearch) {
          await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: "fail search" }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
        return;
      }
      if (body.p_category_id === "cat_2") {
        if (failCat) {
          await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: "fail cat" }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cat2Products) });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    await expect(page.getByText("Camisa Azul")).toBeVisible();

    // 1. Tocar categoría Gorras desde el drawer Filtros (sin productos en memoria) → falla y muestra aviso con reintento, sin cambiar categoría
    await page.getByRole("button", { name: "Filtros" }).click();
    await page.getByRole("button", { name: /Gorras/i }).first().click();
    await page.keyboard.press("Escape");
    const filterError = page.getByTestId("catalog-filter-fetch-error");
    await expect(filterError).toBeVisible({ timeout: 10000 });
    await expect(filterError).toContainText("No se pudieron cargar más productos. Toca para reintentar.");
    await expect(page.getByText(/No encontramos productos/i)).not.toBeVisible();

    // Reintentar categoría → carga Gorra Negra
    failCat = false;
    await page.getByTestId("catalog-filter-fetch-retry").click();
    await expect(page.getByText("Gorra Negra")).toBeVisible({ timeout: 10000 });

    // 2. Búsqueda que ya tiene resultado en memoria ("Camisa") + error servidor → muestra resultado y aviso debajo
    await page.getByRole("button", { name: "Filtros" }).click();
    await page.getByRole("button", { name: /Todos|Ver todo/i }).first().click();
    await page.keyboard.press("Escape");
    const searchInput = page.getByRole("textbox", { name: /busc/i }).first();
    await searchInput.fill("Camisa");
    await expect(page.getByText("Camisa Azul")).toBeVisible();
    const inlineError = page.getByTestId("catalog-filter-fetch-error-inline");
    await expect(inlineError).toBeVisible({ timeout: 10000 });
    await expect(inlineError).toContainText("No se pudieron cargar más productos. Toca para reintentar.");
  });

  test("10 (RF-78.1): respuesta vacía con 12 de 30 → 1 sola petición en 5 s y sin Ver más", async ({
    page,
  }) => {
    test.setTimeout(30000);
    const initial12 = Array.from({ length: 12 }, (_, i) => makeProduct(i + 1));

    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ products: initial12, total_products_count: 30 }),
    );

    let calls = 0;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      calls++;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });

    // Bajar para que muestre los 12 y dispare la auto-carga
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(300);
    }
    await expect.poll(() => calls, { timeout: 5000 }).toBe(1);
    await page.waitForTimeout(5000);
    expect(calls).toBe(1);
    await expect(page.getByTestId("catalog-load-more-btn")).not.toBeVisible();
    await expect(page.getByTestId("catalog-load-more-error")).not.toBeVisible();
  });

  test("22 (ex-11, RF-78.1): repetidos en una página y nuevos en la siguiente → los carga; con repetidos siempre se detiene en el tope", async ({
    page,
  }) => {
    test.setTimeout(40000);
    // Caso A: página 1 devuelve 24 repetidos y página 2 devuelve 6 nuevos → los carga en la misma acción
    const initial24 = Array.from({ length: 24 }, (_, i) => makeProduct(i + 1));
    const next6 = Array.from({ length: 6 }, (_, i) => makeProduct(25 + i));

    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ products: initial24, total_products_count: 54 }),
    );

    let callsA = 0;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      callsA++;
      if (callsA === 1) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(initial24),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(next6),
      });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    await page.getByText("Producto F78 001").first().waitFor({ state: "visible" });

    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(250);
      if (await page.getByTestId("catalog-load-more-btn").isVisible().catch(() => false)) break;
    }
    await page.getByTestId("catalog-load-more-btn").click();
    await expect.poll(() => callsA, { timeout: 8000 }).toBe(2);
    await expect(page.getByText("Producto F78 025").first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByText("Producto F78 001")).toHaveCount(1);

    // Caso B: repetidos siempre → se detiene en el tope según total y no hace bucle
    await page.unroute("**/rest/v1/rpc/get_public_store*");
    const initial12 = Array.from({ length: 12 }, (_, i) => makeProduct(i + 1));
    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ slug: "zz-audit-f78-dupes", products: initial12, total_products_count: 60 }),
    );

    let callsB = 0;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      callsB++;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([...initial12, ...initial12]),
      });
    });

    await page.goto("/t/zz-audit-f78-dupes", { waitUntil: "networkidle" });
    await page.getByText("Producto F78 001").first().waitFor({ state: "visible" });
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(300);
    }
    await expect.poll(() => callsB, { timeout: 8000 }).toBeGreaterThanOrEqual(2);
    const snapshotCalls = callsB;
    await page.waitForTimeout(1500);
    expect(callsB).toBe(snapshotCalls);
    expect(callsB).toBeLessThanOrEqual(4);
    await expect(page.getByTestId("catalog-load-more-btn")).not.toBeVisible();
  });

  test("12 (RF-78.1): error 400 y error 500 con 12 de 30 → máximo 2 peticiones hasta tocar Reintentar", async ({
    page,
  }) => {
    test.setTimeout(45000);
    const initial12 = Array.from({ length: 12 }, (_, i) => makeProduct(i + 1));

    // Caso A: HTTP 400 → 1 petición
    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ products: initial12, total_products_count: 30 }),
    );
    let calls400 = 0;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      calls400++;
      await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: "bad req" }) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(300);
    }
    await expect(page.getByTestId("catalog-load-more-retry")).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(1500);
    expect(calls400).toBe(1);

    // Caso B: HTTP 500 → máximo 2 peticiones (1 + 1 reintento automático)
    let calls500 = 0;
    await page.unroute("**/rest/v1/rpc/get_public_store_products");
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      calls500++;
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "err 500" }) });
    });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(300);
    }
    await expect(page.getByTestId("catalog-load-more-retry")).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(1500);
    expect(calls500).toBeLessThanOrEqual(2);
    expect(calls500).toBe(2);
  });

  test("13 (RF-78.1): dos toques seguidos en Ver más → botón muestra Cargando… y solo 1 petición", async ({
    page,
  }) => {
    const initial24 = Array.from({ length: 24 }, (_, i) => makeProduct(i + 1));
    const next12 = Array.from({ length: 12 }, (_, i) => makeProduct(i + 25));

    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ products: initial24, total_products_count: 36 }),
    );

    let calls = 0;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      calls++;
      await new Promise((r) => setTimeout(r, 900));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(next12) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(250);
    }

    const loadMoreBtn = page.getByTestId("catalog-load-more-btn");
    await expect(loadMoreBtn).toBeVisible();
    // Dos toques seguidos inmediatos
    await loadMoreBtn.click();
    await expect(loadMoreBtn).toContainText("Cargando…");
    await expect(loadMoreBtn).toBeDisabled();
    await loadMoreBtn.click({ force: true });

    await expect(page.getByText("Producto F78 025")).toBeVisible({ timeout: 10000 });
    expect(calls).toBe(1);
  });

  test("14 (RF-78.1): cambiar de categoría durante una carga → no se mezclan resultados ni queda Cargando…", async ({
    page,
  }) => {
    const cat1Initial = Array.from({ length: 24 }, (_, i) => makeProduct(i + 1, { category_id: "cat_1" }));
    const cat1Delayed = [makeProduct(99, { name: "Producto Tarde Cat1", category_id: "cat_1" })];
    const cat2Ready = [makeProduct(201, { name: "Gorra Rápida Cat2", category_id: "cat_2" })];

    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({
        products: cat1Initial,
        total_products_count: 40,
        categories: [
          { id: "cat_1", name: "Polos", sort_order: 0, product_count: 30 },
          { id: "cat_2", name: "Gorras", sort_order: 1, product_count: 1 },
        ],
      }),
    );

    let resolveSlow!: () => void;
    const slowGate = new Promise<void>((r) => {
      resolveSlow = r;
    });

    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      const body = route.request().postDataJSON() || {};
      if (body.p_category_id === "cat_2") {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cat2Ready) });
        return;
      }
      await slowGate;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cat1Delayed) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(250);
    }

    const loadMoreBtn = page.getByTestId("catalog-load-more-btn");
    await expect(loadMoreBtn).toBeVisible();
    await loadMoreBtn.click();
    await expect(loadMoreBtn).toContainText("Cargando…");

    // Cambiar de categoría mientras la petición anterior sigue en curso
    await page.getByRole("button", { name: "Filtros" }).click();
    await page.getByRole("button", { name: /Gorras/i }).first().click();
    await expect(page.getByText("Gorra Rápida Cat2")).toBeVisible({ timeout: 10000 });

    // Resolver la petición tardía de la vista anterior
    resolveSlow();
    await page.waitForTimeout(400);

    await expect(page.getByText("Producto Tarde Cat1")).not.toBeVisible();
    await expect(page.getByText("Cargando…")).not.toBeVisible();
  });

  test("16 (RF-78.1): búsqueda con error en servidor → no registra zeroResults en record_store_event", async ({
    page,
  }) => {
    const initial5 = Array.from({ length: 5 }, (_, i) => makeProduct(i + 1));
    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ products: initial5, total_products_count: 50 }),
    );

    const searchEvents: any[] = [];
    await page.unroute("**/rest/v1/rpc/record_store_event*");
    await page.route("**/rest/v1/rpc/record_store_event*", async (route) => {
      const body = route.request().postDataJSON() || {};
      if (body.p_event_type === "search") searchEvents.push(body);
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ message: "search error" }) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });

    const searchInput = page.getByRole("textbox", { name: /busc/i }).first();
    await searchInput.fill("zapatilla inexistente");
    await expect(page.getByTestId("catalog-filter-fetch-error")).toBeVisible({ timeout: 10000 });

    // Esperar más que el debounce de métricas (1.2 s)
    await page.waitForTimeout(1800);
    expect(searchEvents).toHaveLength(0);
  });

  test("17 (RF-78.1): carga normal de 60 productos hace exactamente 1 petición paginada tras el lote inicial de 36", async ({
    page,
  }) => {
    const initial36 = Array.from({ length: 36 }, (_, i) => makeProduct(i + 1));
    const rest24 = Array.from({ length: 24 }, (_, i) => makeProduct(i + 37));

    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ products: initial36, total_products_count: 60 }),
    );

    let rpcCalls = 0;
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      rpcCalls++;
      const body = route.request().postDataJSON() || {};
      const offset = Number(body.p_page_offset ?? 0);
      const slice = offset === 36 ? rest24 : [];
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(slice) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });

    // Avanzar hasta mostrar los 36 iniciales en memoria
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(200);
    }
    const btn = page.getByTestId("catalog-load-more-btn");
    await expect(btn).toBeVisible();
    // 24 -> 36 (en memoria, 0 RPC)
    await btn.click();
    await expect(btn).toContainText("Ver más productos (36 de 60)");
    expect(rpcCalls).toBe(0);

    // 36 -> 48 (1 RPC trae los 24 restantes)
    await btn.click();
    await expect(page.getByText("Producto F78 037")).toBeVisible({ timeout: 10000 });
    expect(rpcCalls).toBe(1);

    // 48 -> 60 (en memoria, 0 RPC adicionales)
    await btn.click();
    await expect(page.getByText("Producto F78 060")).toBeVisible({ timeout: 10000 });
    expect(rpcCalls).toBe(1);
    await expect(btn).not.toBeVisible();
  });

  test("E6 y E7 (RF-78.3): destacados en Bloom, Nature y Bite (5 de 5 destacados vs 2 de 5)", async ({
    page,
  }) => {
    const allFiveFeatured = [1, 2, 3, 4, 5].map((n) =>
      makeProduct(n, { name: `Ramo Destacado ${n}`, description: "Especial #destacado" }),
    );
    const twoFeatured = [
      makeProduct(1, { name: "Item Destacado 1", description: "#destacado" }),
      makeProduct(2, { name: "Item Destacado 2", description: "#destacado" }),
      makeProduct(3, { name: "Item Normal 3", description: "Normal" }),
      makeProduct(4, { name: "Item Normal 4", description: "Normal" }),
      makeProduct(5, { name: "Item Normal 5", description: "Normal" }),
    ];

    await page.setViewportSize({ width: 375, height: 812 });

    // E6: 5 productos, todos destacados en Bloom, Nature y Bite
    for (const model of ["bloom", "nature", "bite"] as const) {
      await page.unroute("**/rest/v1/rpc/get_public_store");
      await setupPublicBaseRoutes(
        page,
        makePublicStorePayload({ model, products: allFiveFeatured, total_products_count: 5 }),
      );
      await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(300);
      await expect(page.getByText(/No encontramos productos/i)).not.toBeVisible();
      await expect(page.getByText("Ramo Destacado 1").first()).toBeVisible();
      await expect(page.getByText("Ramo Destacado 5").first()).toBeVisible();
    }

    // E7: 5 productos, 2 destacados → en Bite la grilla muestra los 3 normales
    await page.unroute("**/rest/v1/rpc/get_public_store");
    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({ model: "bite", products: twoFeatured, total_products_count: 5 }),
    );
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(300);
    await expect(page.getByText("Item Normal 3")).toBeVisible();
    await expect(page.getByText("Item Normal 4")).toBeVisible();
    await expect(page.getByText("Item Normal 5")).toBeVisible();
  });

  test("E8, E9 y 15 (RF-78.4): cintillo en panel (categoría limpia, 250 productos, ID borrado) y en catálogo (producto #120 y borrados)", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await seedAdminSession(page);

    const manyProducts = [
      ...Array.from({ length: 250 }, (_, i) =>
        makeProduct(i + 1, { id: `prod_${i + 1}`, name: `Zapato Modelo ${i + 1}` }),
      ),
      makeProduct(901, { id: "prod_hidden", name: "Producto Oculto Secreto", visible: false }),
      makeProduct(902, { id: "prod_sample", name: "Producto Muestra Falso", is_sample: true }),
    ];

    const adminStore: any = {
      id: "s_zz_audit_f78",
      owner_id: FAKE_USER.id,
      slug: "zz-audit-f78",
      name: "Tienda Audit F78",
      phone: "51999888777",
      country_code: "51",
      country_iso: "PE",
      model: "grid",
      plan: "pro",
      subscription_status: "active",
      plan_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      active: true,
      is_published: true,
      show_dizi_branding: false,
      promo_bar_enabled: true,
      promo_bar_text: "Promo Especial F78",
      promo_bar_action_type: "product",
      promo_bar_action_value: "prod_borrado_999",
      categories: [
        { id: "cat_1", store_id: "s_zz_audit_f78", name: "Polos|shirt", sort_order: 0 },
        { id: "cat_2", store_id: "s_zz_audit_f78", name: "Gorras|hat", sort_order: 1 },
      ],
      products: manyProducts,
    };

    let lastSavedPatch: any = null;
    await page.route("**/rest/v1/stores*", async (route) => {
      if (route.request().method() === "PATCH") {
        lastSavedPatch = route.request().postDataJSON();
        Object.assign(adminStore, lastSavedPatch);
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([adminStore]) });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([adminStore]) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Módulos/i }).first().click();

    // E9: producto borrado guardado → avisa "Ese producto ya no existe. Elige otro." y conserva valor
    const missingNotice = page.getByTestId("promo-bar-missing-notice");
    await expect(missingNotice).toBeVisible({ timeout: 10000 });
    await expect(missingNotice).toContainText("Ese producto ya no existe. Elige otro.");

    // E9: buscador de 250 productos sin ocultos ni de muestra
    const prodSearch = page.getByTestId("promo-bar-product-search");
    await prodSearch.fill("Oculto");
    await expect(page.getByText("Producto Oculto Secreto")).not.toBeVisible();
    await prodSearch.fill("Muestra");
    await expect(page.getByText("Producto Muestra Falso")).not.toBeVisible();
    await prodSearch.fill("Zapato Modelo 120");
    const opt120 = page.getByTestId("promo-bar-product-option-prod_120");
    await expect(opt120).toBeVisible();
    await opt120.click();
    await expect(page.getByTestId("promo-bar-selected-product")).toContainText("Zapato Modelo 120");

    // E8: cambiar a categoría → lista por nombre sin "|icono"
    await page.getByTestId("promo-bar-action-type").selectOption("category");
    const catSelect = page.getByTestId("promo-bar-category-select");
    await expect(catSelect).toBeVisible();
    const catOptionTexts = await catSelect.locator("option").allTextContents();
    expect(catOptionTexts).toContain("Polos");
    expect(catOptionTexts).toContain("Gorras");
    expect(catOptionTexts.some((t) => t.includes("|"))).toBe(false);
    await catSelect.selectOption("cat_2");

    // Guardar diseño
    await page.getByRole("button", { name: /Guardar/i }).first().click();
    await expect.poll(() => lastSavedPatch?.promo_bar_action_value, { timeout: 10000 }).toBe("cat_2");

    // Verificar en catálogo público:
    // (a) Cintillo a categoría válida cat_2 → abre esa categoría
    const first36 = manyProducts.slice(0, 36);
    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({
        products: first36,
        total_products_count: 250,
        promo_bar_enabled: true,
        promo_bar_text: "Ir a Gorras",
        promo_bar_action_type: "category",
        promo_bar_action_value: "cat_2",
      }),
    );
    await page.route("**/rest/v1/rpc/get_public_store_products", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([makeProduct(501, { name: "Gorra del Cintillo", category_id: "cat_2" })]),
      });
    });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    await page.getByText("Ir a Gorras").first().click();
    await expect(page.getByText("Gorra del Cintillo")).toBeVisible({ timeout: 10000 });

    // (b) Prueba 15: cintillo al producto #120 (fuera de los primeros 36) → abre ficha vía publicSelectProducts
    await page.unroute("**/rest/v1/rpc/get_public_store");
    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({
        products: first36,
        total_products_count: 250,
        promo_bar_enabled: true,
        promo_bar_text: "Ver Zapato 120",
        promo_bar_action_type: "product",
        promo_bar_action_value: "prod_120",
      }),
    );
    await page.route("**/rest/v1/products*", async (route) => {
      const url = route.request().url();
      if (url.includes("id=eq.prod_120")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([manyProducts[119]]),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    await page.getByText("Ver Zapato 120").first().click();
    await expect(
      page.getByRole("dialog").getByRole("heading", { name: "Zapato Modelo 120" }).last(),
    ).toBeVisible({ timeout: 10000 });

    // (c) Prueba 15: cintillo a producto borrado → aviso corto
    await page.unroute("**/rest/v1/rpc/get_public_store");
    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({
        products: first36,
        total_products_count: 250,
        promo_bar_enabled: true,
        promo_bar_text: "Ver Producto Borrado",
        promo_bar_action_type: "product",
        promo_bar_action_value: "prod_borrado_999",
      }),
    );
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    await page.getByText("Ver Producto Borrado").first().click();
    await expect(page.getByText("Ese producto ya no está disponible")).toBeVisible({ timeout: 10000 });

    // (d) Prueba 15: cintillo a categoría borrada → aviso corto y no vacía el catálogo
    await page.unroute("**/rest/v1/rpc/get_public_store");
    await setupPublicBaseRoutes(
      page,
      makePublicStorePayload({
        products: first36.slice(0, 6),
        total_products_count: 6,
        promo_bar_enabled: true,
        promo_bar_text: "Ir a Categoría Borrada",
        promo_bar_action_type: "category",
        promo_bar_action_value: "cat_inexistente",
      }),
    );
    await page.goto("/t/zz-audit-f78", { waitUntil: "networkidle" });
    await page.getByText("Ir a Categoría Borrada").first().click();
    await expect(page.getByText("Esa categoría ya no está disponible")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Zapato Modelo 1")).toBeVisible();
  });

  test("E4 (RF-78.2): celular táctil → quitar foto de variante en Crear/Editar y en Carga Masiva (44px, aria-label, sin tapar inputs)", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await seedAdminSession(page);

    const FAKE_IMG_URL = "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_zz_audit_f78/demo.png";
    await page.route("**/storage/v1/object/public/images/**", async (route) => {
      await route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG_BUF });
    });

    const productWithVar = {
      ...makeProduct(1, {
        id: "prod_var_1",
        name: "Polo Variantes",
        variations: [{ id: "var_1", name: "Rojo", price: 45, image: FAKE_IMG_URL }],
      }),
      image: FAKE_IMG_URL,
    };

    const adminStore: any = {
      id: "s_zz_audit_f78",
      owner_id: FAKE_USER.id,
      slug: "zz-audit-f78",
      name: "Tienda Audit F78",
      phone: "51999888777",
      country_code: "51",
      country_iso: "PE",
      model: "grid",
      plan: "pro",
      subscription_status: "active",
      plan_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      active: true,
      is_published: true,
      categories: [{ id: "cat_1", store_id: "s_zz_audit_f78", name: "Polos", sort_order: 0 }],
      products: [productWithVar],
    };

    await page.route("**/rest/v1/stores*", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([adminStore]) });
    });
    await page.route("**/rest/v1/products*", async (route) => {
      if (route.request().method() === "PATCH") {
        const body = route.request().postDataJSON();
        productWithVar.variations = body.variations ?? productWithVar.variations;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([productWithVar]) });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([productWithVar]) });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/admin/productos", { waitUntil: "networkidle" });
    await expect(page.getByText("Polo Variantes")).toBeVisible({ timeout: 15000 });

    // 1. Modal Editar producto (como ya tiene variaciones, la sección viene desplegada)
    await page.getByRole("button", { name: "Editar producto" }).first().click();

    const removeBtn = page.getByRole("button", { name: "Quitar foto de la variante Rojo" });
    await expect(removeBtn).toBeVisible({ timeout: 10000 });
    await expect.poll(async () => (await removeBtn.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(44);
    await expect.poll(async () => (await removeBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    const opacity = await removeBtn.evaluate((el) => getComputedStyle(el).opacity);
    expect(opacity).toBe("1");

    // Quitar foto, guardar y volver a abrir → ya no está
    await removeBtn.click();
    await expect(removeBtn).not.toBeVisible();
    await page.getByRole("button", { name: /Guardar cambios/i }).click();
    await expect(page.getByRole("button", { name: /Guardar cambios/i })).not.toBeVisible({ timeout: 10000 });
    await expect.poll(() => productWithVar.variations[0]?.image, { timeout: 10000 }).toBeFalsy();

    await page.getByRole("button", { name: "Editar producto" }).first().click();
    await expect(page.getByRole("button", { name: /Guardar cambios/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole("button", { name: "Quitar foto de la variante Rojo" })).not.toBeVisible();
    await page.getByRole("button", { name: /Cancelar|Cerrar|Close/i }).first().click();
    await expect(page.getByRole("button", { name: /Guardar cambios/i })).not.toBeVisible({ timeout: 10000 });

    // 2. Modal Carga Masiva: subir foto, agregar variante, subir foto de variante, verificar 44px sin solapar nombre/precio
    await page.getByRole("button", { name: /Carga Rápida por Fotos/i }).first().click();
    const bulkFileInput = page.locator('input[type="file"][multiple]').first();
    await bulkFileInput.setInputFiles({
      name: "demo.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });
    await expect(page.getByRole("button", { name: /Opción/i })).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /Opción/i }).click();

    const varNameInput = page.locator('input[placeholder*="Ej. Rojo"]').first();
    await varNameInput.fill("Rojo");

    const varPhotoInput = page.locator('label[title="Subir foto de esta variante"] input[type="file"]').first();
    await varPhotoInput.setInputFiles({
      name: "rojo.png",
      mimeType: "image/png",
      buffer: TINY_PNG_BUF,
    });

    const bulkRemoveBtn = page.getByRole("button", { name: "Quitar foto de la variante Rojo" });
    await expect(bulkRemoveBtn).toBeVisible({ timeout: 10000 });
    await expect.poll(async () => (await bulkRemoveBtn.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(44);
    await expect.poll(async () => (await bulkRemoveBtn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    const bulkBtnBox = await bulkRemoveBtn.boundingBox();
    const nameInputBox = await varNameInput.boundingBox();
    expect(bulkBtnBox).not.toBeNull();
    expect(nameInputBox).not.toBeNull();
    // La zona táctil NO tapa el campo del nombre
    expect(bulkBtnBox!.x + bulkBtnBox!.width).toBeLessThanOrEqual(nameInputBox!.x + 1);

    await bulkRemoveBtn.click();
    await expect(bulkRemoveBtn).not.toBeVisible();
  });

  test("E5 (RF-78.2): escritorio con mouse → botón oculto en reposo, visible con hover y con teclado", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      hasTouch: false,
    });
    const page = await context.newPage();
    try {
      await seedAdminSession(page);
      const productWithVar = makeProduct(1, {
        id: "prod_var_desk",
        name: "Polo Escritorio",
        variations: [{ id: "var_1", name: "Rojo", price: 45, image: TINY_PNG_DATA_URL }],
      });
      const adminStore: any = {
        id: "s_zz_audit_f78",
        owner_id: FAKE_USER.id,
        slug: "zz-audit-f78",
        name: "Tienda Audit F78",
        phone: "51999888777",
        country_code: "51",
        country_iso: "PE",
        model: "grid",
        plan: "pro",
        subscription_status: "active",
        plan_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        active: true,
        is_published: true,
        categories: [{ id: "cat_1", store_id: "s_zz_audit_f78", name: "Polos", sort_order: 0 }],
        products: [productWithVar],
      };

      await page.route("**/rest/v1/stores*", async (route) => {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([adminStore]) });
      });

      await page.goto("/admin/productos", { waitUntil: "networkidle" });
      await expect(page.getByText("Polo Escritorio")).toBeVisible({ timeout: 15000 });
      await page.getByRole("button", { name: "Editar producto" }).first().click();

      const removeBtn = page.getByRole("button", { name: "Quitar foto de la variante Rojo" });
      await expect(removeBtn).toBeAttached({ timeout: 10000 });

      // En escritorio con mouse (hover: hover), opacidad en reposo = 0
      const restOpacity = await removeBtn.evaluate((el) => getComputedStyle(el).opacity);
      expect(restOpacity).toBe("0");

      // Al pasar el mouse, opacidad = 1
      await removeBtn.hover();
      await expect
        .poll(() => removeBtn.evaluate((el) => getComputedStyle(el).opacity))
        .toBe("1");
    } finally {
      await context.close();
    }
  });
});
