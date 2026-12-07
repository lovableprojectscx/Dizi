import { test, expect } from "@playwright/test";

const SCREENSHOT_DIR =
  "C:/Users/jacks/.gemini/antigravity/brain/62ad0fec-22cd-4aee-b94d-375b4d0ac591/scratch";

function buildMockStorePayload(overrides: Record<string, any> = {}) {
  return {
    id: "store-audit-f65",
    slug: "zz-audit-f65",
    name: "Tienda Audit F65",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    plan: "semilla",
    active: true,
    is_published: true,
    paused: false,
    estilo_anterior: false,
    show_dizi_branding: true,
    categories: [{ id: "cat-polos", name: "Polos" }],
    products: [
      {
        id: "prod-polo",
        name: "Polo X",
        price: 50,
        category_id: "cat-polos",
        visible: true,
        is_sample: false,
        image: "",
        variations: [{ id: "var-azul", name: "Azul", price: 50, image: null }],
      },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `prod-extra-${i + 1}`,
        name: `Polo Extra ${i + 1}`,
        price: 45 + i,
        category_id: "cat-polos",
        visible: true,
        is_sample: false,
        image: "",
        variations: [],
      })),
    ],
    total_products_count: 7,
    ...overrides,
  };
}

function buildCachedStoreObject(overrides: Record<string, any> = {}) {
  return {
    id: "store-audit-f65",
    slug: "zz-audit-f65",
    name: "Tienda Audit F65",
    phone: "51999888777",
    countryCode: "51",
    countryIso: "PE",
    plan: "semilla",
    active: true,
    isPublished: true,
    paused: false,
    estiloAnterior: false,
    showDiziBranding: true,
    createdAt: "2026-12-01T00:00:00Z",
    whatsappClicks: 0,
    categories: [{ id: "cat-polos", name: "Polos" }],
    products: [
      {
        id: "prod-polo",
        name: "Polo X",
        price: 50,
        categoryId: "cat-polos",
        visible: true,
        isSample: false,
        image: "",
        variations: [
          { id: "var-rojo", name: "Rojo", price: 55, image: null },
          { id: "var-azul", name: "Azul", price: 50, image: null },
        ],
      },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `prod-extra-${i + 1}`,
        name: `Polo Extra ${i + 1}`,
        price: 45 + i,
        categoryId: "cat-polos",
        visible: true,
        isSample: false,
        image: "",
        variations: [],
      })),
    ],
    ...overrides,
  };
}

test.describe("F65 · Variantes borradas y barras de categorías", () => {
  test("E1 carrito con variante borrada muestra Ya no disponible, no suma y se excluye del WhatsApp", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload()),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-polo",
                  qty: 2,
                  variationId: "var-rojo",
                  variationName: "Rojo",
                  variationPrice: 55,
                  variationImage: null,
                },
                {
                  productId: "prod-polo",
                  qty: 1,
                  variationId: "var-azul",
                  variationName: "Azul",
                  variationPrice: 50,
                  variationImage: null,
                },
              ],
            },
          },
          version: 0,
        }),
      );
      (window as any).__capturedWaUrls = [];
      window.open = (url?: string | URL) => {
        (window as any).__capturedWaUrls.push(String(url || ""));
        return null;
      };
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });

    const unavailableLine = page.getByTestId("cart-line-unavailable");
    await expect(unavailableLine).toBeVisible();
    await expect(unavailableLine).toContainText("Opción: Rojo");
    await expect(unavailableLine).toContainText("Ya no disponible");
    await expect(unavailableLine.getByRole("button", { name: "Quitar" })).toBeVisible();

    // Total solo suma Azul (S/ 50.00), no Rojo (S/ 110.00)
    await expect(page.getByText("S/ 50.00").last()).toBeVisible();

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/f65-despues-carrito-375.png`,
      fullPage: false,
    });

    await page.getByRole("button", { name: /Enviar pedido por WhatsApp/i }).click();
    const urls: string[] = await page.evaluate(() => (window as any).__capturedWaUrls);
    expect(urls).toHaveLength(1);
    const decoded = new URL(urls[0]).searchParams.get("text") || "";
    expect(decoded).not.toContain("Rojo");
    expect(decoded).toContain("Azul");
    expect(decoded).toContain("Total: S/ 50.00");
  });

  test("E1b si todo el carrito queda no disponible al enviar avisa y no abre WhatsApp", async ({
    page,
  }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload()),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-polo",
                  qty: 2,
                  variationId: "var-rojo",
                  variationName: "Rojo",
                  variationPrice: 55,
                  variationImage: null,
                },
              ],
            },
          },
          version: 0,
        }),
      );
      (window as any).__capturedWaUrls = [];
      window.open = (url?: string | URL) => {
        (window as any).__capturedWaUrls.push(String(url || ""));
        return null;
      };
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });
    await page.getByRole("button", { name: /Enviar pedido por WhatsApp/i }).click();

    await expect(
      page.getByText("Los productos de tu carrito ya no están disponibles"),
    ).toBeVisible();
    const urls: string[] = await page.evaluate(() => (window as any).__capturedWaUrls);
    expect(urls).toHaveLength(0);
  });

  test("E2 variante con precio cambiado muestra y envía el precio nuevo", async ({ page }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          buildMockStorePayload({
            products: [
              {
                id: "prod-polo",
                name: "Polo X",
                price: 50,
                category_id: "cat-polos",
                visible: true,
                is_sample: false,
                image: "",
                variations: [{ id: "var-verde", name: "Verde", price: 65, image: null }],
              },
              ...Array.from({ length: 6 }, (_, i) => ({
                id: `prod-extra-${i + 1}`,
                name: `Polo Extra ${i + 1}`,
                price: 45 + i,
                category_id: "cat-polos",
                visible: true,
                is_sample: false,
                image: "",
                variations: [],
              })),
            ],
          }),
        ),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-polo",
                  qty: 2,
                  variationId: "var-verde",
                  variationName: "Verde",
                  variationPrice: 55,
                  variationImage: null,
                },
              ],
            },
          },
          version: 0,
        }),
      );
      (window as any).__capturedWaUrls = [];
      window.open = (url?: string | URL) => {
        (window as any).__capturedWaUrls.push(String(url || ""));
        return null;
      };
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });

    const line = page.getByTestId("cart-line");
    await expect(line).toContainText("S/ 65.00");
    await page.getByRole("button", { name: /Enviar pedido por WhatsApp/i }).click();

    const urls: string[] = await page.evaluate(() => (window as any).__capturedWaUrls);
    expect(urls).toHaveLength(1);
    const decoded = new URL(urls[0]).searchParams.get("text") || "";
    expect(decoded).toContain("S/ 130.00");
  });

  test("E3 variante existente sin cambios funciona igual", async ({ page }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload()),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-polo",
                  qty: 1,
                  variationId: "var-azul",
                  variationName: "Azul",
                  variationPrice: 50,
                  variationImage: null,
                },
              ],
            },
          },
          version: 0,
        }),
      );
      (window as any).__capturedWaUrls = [];
      window.open = (url?: string | URL) => {
        (window as any).__capturedWaUrls.push(String(url || ""));
        return null;
      };
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });

    await expect(page.getByTestId("cart-line")).toContainText("Opción: Azul");
    await expect(page.getByText("Ya no disponible")).toHaveCount(0);
    await page.getByRole("button", { name: /Enviar pedido por WhatsApp/i }).click();

    const urls: string[] = await page.evaluate(() => (window as any).__capturedWaUrls);
    expect(urls).toHaveLength(1);
    const decoded = new URL(urls[0]).searchParams.get("text") || "";
    expect(decoded).toContain("Polo X (Opción: Azul) x1 — S/ 50.00");
  });

  test("E4 producto borrado se marca Ya no disponible con botón Quitar (nunca desaparece en silencio)", async ({
    page,
  }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload()),
      });
    });

    await page.route("**/rest/v1/products*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-borrado",
                  qty: 1,
                  variationId: "var-x",
                  variationName: "X",
                  variationPrice: 40,
                },
                {
                  productId: "prod-polo",
                  qty: 1,
                  variationId: "var-azul",
                  variationName: "Azul",
                  variationPrice: 50,
                },
              ],
            },
          },
          version: 0,
        }),
      );
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });

    await expect(page.getByTestId("cart-line")).toHaveCount(1);
    await expect(page.getByTestId("cart-line")).toContainText("Polo X");
    await expect(page.getByTestId("cart-line-unavailable")).toHaveCount(1);
    await expect(page.getByTestId("cart-line-unavailable")).toContainText("Ya no disponible");
    await expect(
      page.getByTestId("cart-line-unavailable").getByRole("button", { name: "Quitar" }),
    ).toBeVisible();
  });

  test("E5 y E8 ficha abierta desde copia guardada se actualiza al llegar la versión nueva", async ({
    page,
  }) => {
    let releaseFresh!: () => void;
    const freshGate = new Promise<void>((resolve) => {
      releaseFresh = resolve;
    });

    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await freshGate;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload()),
      });
    });

    const cached = buildCachedStoreObject();
    await page.addInitScript((storeObj) => {
      localStorage.setItem(
        "dizi_store_cache_zz-audit-f65",
        JSON.stringify({ store: storeObj, ts: Date.now(), verifiedAt: Date.now() }),
      );
    }, cached);

    await page.goto("/t/zz-audit-f65");
    // Abrir ficha de Polo X mientras la copia guardada tiene Rojo y Azul
    await page.getByText("Polo X").first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Rojo")).toBeVisible();
    await expect(dialog.getByText("Azul")).toBeVisible();

    // Llega la versión fresca donde Rojo ya fue borrado
    releaseFresh();
    await expect(dialog.getByText("Rojo")).toBeHidden({ timeout: 10000 });
    await expect(dialog.getByText("Azul")).toBeVisible();
  });

  test("E6 Nature y Bite no muestran categorías con 0 productos visibles", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const categories = [
      { id: "cat-polos", name: "Polos" },
      { id: "cat-pantalones", name: "Pantalones" },
      { id: "cat-panuelos", name: "PAÑUELOS" }, // 0 productos
    ];
    const products = [
      {
        id: "prod-1",
        name: "Polo Floral",
        price: 60,
        category_id: "cat-polos",
        visible: true,
        is_sample: false,
        image: "",
        variations: [],
      },
      {
        id: "prod-2",
        name: "Pantalón Lino",
        price: 90,
        category_id: "cat-pantalones",
        visible: true,
        is_sample: false,
        image: "",
        variations: [],
      },
    ];

    // Nature
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          buildMockStorePayload({
            model: "nature",
            categories,
            products,
            total_products_count: 2,
          }),
        ),
      });
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Polos" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pantalones" })).toBeVisible();
    await expect(page.getByText("PAÑUELOS")).toHaveCount(0);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/f65-despues-nature-375.png`,
      fullPage: false,
    });

    // Bite
    await page.unroute("**/rest/v1/rpc/get_public_store*");
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          buildMockStorePayload({
            model: "bite",
            categories,
            products,
            total_products_count: 2,
          }),
        ),
      });
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Polos" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pantalones" })).toBeVisible();
    await expect(page.getByText("PAÑUELOS")).toHaveCount(0);
  });

  test("E7 link de pedido con variante borrada rechazada por servidor muestra mensaje y no abre WhatsApp", async ({
    page,
  }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          buildMockStorePayload({
            plan: "pro",
            order_link_enabled: true,
            products: [
              {
                id: "prod-polo",
                name: "Polo X",
                price: 50,
                category_id: "cat-polos",
                visible: true,
                is_sample: false,
                image: "",
                variations: [{ id: "var-azul", name: "Azul", price: 50, image: null }],
              },
              ...Array.from({ length: 6 }, (_, i) => ({
                id: `prod-extra-${i + 1}`,
                name: `Polo Extra ${i + 1}`,
                price: 45 + i,
                category_id: "cat-polos",
                visible: true,
                is_sample: false,
                image: "",
                variations: [],
              })),
            ],
          }),
        ),
      });
    });

    await page.route("**/rest/v1/rpc/create_public_order*", async (route) => {
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          code: "22023",
          message: "Una opción de tu pedido ya no está disponible.",
        }),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-polo",
                  qty: 1,
                  variationId: "var-azul",
                  variationName: "Azul",
                  variationPrice: 50,
                },
              ],
            },
          },
          version: 0,
        }),
      );
      (window as any).__capturedWaUrls = [];
      window.open = (url?: string | URL) => {
        (window as any).__capturedWaUrls.push(String(url || ""));
        return { closed: false, close() {}, location: { href: "" } } as any;
      };
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });
    await page.getByRole("button", { name: /Enviar pedido por WhatsApp/i }).click();

    await expect(
      page.getByText("Una opción de tu pedido ya no está disponible."),
    ).toBeVisible();

    const urls: string[] = await page.evaluate(() => (window as any).__capturedWaUrls);
    // Solo el window.open("", "_blank") previo, nunca una URL wa.me
    expect(urls.filter((u) => u.includes("wa.me"))).toHaveLength(0);
  });

  test("E9 ficha de un producto fuera de los primeros 36 no se cierra al llegar la versión nueva", async ({
    page,
  }) => {
    let releaseFresh!: () => void;
    const freshGate = new Promise<void>((resolve) => {
      releaseFresh = resolve;
    });

    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await freshGate;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload({ plan: "pro", total_products_count: 60 })),
      });
    });

    await page.route("**/rest/v1/products*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "prod-50",
            name: "Producto 50 Fuera de 36",
            price: 75,
            category_id: "cat-polos",
            image: "",
            card_image_ext: null,
            description: "Cargado bajo demanda",
            is_on_sale: false,
            original_price: null,
            visible: true,
            is_sample: false,
            sort_order: 50,
            variations: [{ id: "var-50-a", name: "Único", price: 75, image: null }],
            wholesale_tiers: [],
            created_at: "2026-12-01T00:00:00Z",
          },
        ]),
      });
    });

    const cached = buildCachedStoreObject({ plan: "pro" });
    await page.addInitScript((storeObj) => {
      localStorage.setItem(
        "dizi_store_cache_zz-audit-f65",
        JSON.stringify({ store: storeObj, ts: Date.now(), verifiedAt: Date.now() }),
      );
    }, cached);

    await page.goto("/t/zz-audit-f65?p=prod-50");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 10000 });
    await expect(dialog).toContainText("Producto 50 Fuera de 36");

    // Llega la versión fresca (solo primeros 36, sin prod-50 en productsWithImages)
    releaseFresh();
    await page.waitForTimeout(500);

    // La ficha debe permanecer abierta tras confirmar con publicSelectProducts que prod-50 sigue visible
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Producto 50 Fuera de 36");
    await expect(page.getByText("Este producto ya no está disponible")).toHaveCount(0);
  });

  test("E10 producto 50 tras recargar aparece en el carrito y en el WhatsApp (sin alterar grilla)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const first36 = Array.from({ length: 36 }, (_, i) => ({
      id: `prod-${i + 1}`,
      name: `Producto ${i + 1}`,
      price: 10 + i,
      category_id: "cat-polos",
      visible: true,
      is_sample: false,
      image: "/images/sin-foto.svg",
      variations: [],
    }));

    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          buildMockStorePayload({
            plan: "pro",
            products: first36,
            total_products_count: 60,
          }),
        ),
      });
    });

    const cartSelectUrls: string[] = [];
    await page.route("**/rest/v1/products*", async (route) => {
      cartSelectUrls.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "prod-50",
            name: "Producto 50",
            price: 59,
            category_id: "cat-polos",
            image: "/images/sin-foto.svg",
            card_image_ext: null,
            description: null,
            is_on_sale: false,
            original_price: null,
            visible: true,
            is_sample: false,
            sort_order: 50,
            variations: [],
            wholesale_tiers: [],
            created_at: "2026-12-01T00:00:00Z",
          },
        ]),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-50",
                  qty: 2,
                  variationId: null,
                  variationName: null,
                  variationPrice: null,
                  variationImage: null,
                },
              ],
            },
          },
          version: 0,
        }),
      );
      (window as any).__capturedWaUrls = [];
      window.open = (url?: string | URL) => {
        (window as any).__capturedWaUrls.push(String(url || ""));
        return null;
      };
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    // Producto 50 NO se mezcla en la grilla inicial
    await expect(page.getByText("Producto 50", { exact: true })).toHaveCount(0);

    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });
    const line = page.getByTestId("cart-line");
    await expect(line).toBeVisible();
    await expect(line).toContainText("Producto 50");
    await expect(line).toContainText("S/ 59.00");
    expect(cartSelectUrls.length).toBeGreaterThanOrEqual(1);
    expect(decodeURIComponent(cartSelectUrls[0])).toContain("id=in.(prod-50)");
    expect(decodeURIComponent(cartSelectUrls[0])).toContain("store_id=eq.store-audit-f65");
    expect(decodeURIComponent(cartSelectUrls[0])).toContain("visible=eq.true");

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/f65-e10-producto50-375.png`,
      fullPage: false,
    });

    await page.getByRole("button", { name: /Enviar pedido por WhatsApp/i }).click();
    const urls: string[] = await page.evaluate(() => (window as any).__capturedWaUrls);
    expect(urls).toHaveLength(1);
    const decoded = new URL(urls[0]).searchParams.get("text") || "";
    expect(decoded).toContain("Producto 50 x2 — S/ 118.00");
    expect(decoded).toContain("Total: S/ 118.00");
  });

  test("E11 producto oculto fuera de los 36 aparece como Ya no disponible con botón Quitar", async ({
    page,
  }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload({ plan: "pro", total_products_count: 60 })),
      });
    });

    await page.route("**/rest/v1/products*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-oculto-50",
                  qty: 1,
                  variationId: null,
                  variationName: null,
                  variationPrice: 80,
                  variationImage: null,
                },
              ],
            },
          },
          version: 0,
        }),
      );
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });

    const unavailable = page.getByTestId("cart-line-unavailable");
    await expect(unavailable).toBeVisible();
    await expect(unavailable).toContainText("Ya no disponible");
    await expect(unavailable.getByRole("button", { name: "Quitar" })).toBeVisible();
  });

  test("E12 ícono del carrito cuenta solo las líneas disponibles", async ({ page }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload()),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-polo",
                  qty: 2,
                  variationId: "var-rojo",
                  variationName: "Rojo",
                  variationPrice: 55,
                  variationImage: null,
                },
                {
                  productId: "prod-polo",
                  qty: 1,
                  variationId: "var-azul",
                  variationName: "Azul",
                  variationPrice: 50,
                  variationImage: null,
                },
              ],
            },
          },
          version: 0,
        }),
      );
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    // 2 unidades no disponibles (Rojo) + 1 disponible (Azul) => badge debe mostrar 1
    await expect(page.getByTestId("cart-badge-count")).toHaveText("1");
  });

  test("E13 línea no disponible muestra el nombre guardado en el carrito", async ({ page }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload({ plan: "pro", total_products_count: 60 })),
      });
    });

    await page.route("**/rest/v1/products*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-oculto-50",
                  qty: 1,
                  variationId: null,
                  variationName: null,
                  variationPrice: 80,
                  variationImage: null,
                  productName: "Casaca Negra",
                  productImage: "/images/sin-foto.svg",
                },
              ],
            },
          },
          version: 0,
        }),
      );
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });

    const unavailable = page.getByTestId("cart-line-unavailable");
    await expect(unavailable).toBeVisible();
    await expect(unavailable).toContainText("Casaca Negra");
    await expect(unavailable).toContainText("Ya no disponible");
  });

  test("E14 carrito viejo sin productName muestra Un producto de tu pedido", async ({ page }) => {
    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockStorePayload({ plan: "pro", total_products_count: 60 })),
      });
    });

    await page.route("**/rest/v1/products*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-viejo-sin-nombre",
                  qty: 1,
                  variationId: null,
                  variationName: null,
                  variationPrice: 60,
                  variationImage: null,
                },
              ],
            },
          },
          version: 0,
        }),
      );
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });

    const unavailable = page.getByTestId("cart-line-unavailable");
    await expect(unavailable).toBeVisible();
    await expect(unavailable).toContainText("Un producto de tu pedido");
    await expect(unavailable).toContainText("Ya no disponible");
  });

  test("E15 falla la red al verificar carrito y al pulsar Reintentar aparece el producto", async ({
    page,
  }) => {
    const first36 = Array.from({ length: 36 }, (_, i) => ({
      id: `prod-${i + 1}`,
      name: `Producto ${i + 1}`,
      price: 10 + i,
      category_id: "cat-polos",
      visible: true,
      is_sample: false,
      image: "/images/sin-foto.svg",
      variations: [],
    }));

    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          buildMockStorePayload({
            plan: "pro",
            products: first36,
            total_products_count: 60,
          }),
        ),
      });
    });

    let shouldFail = true;
    await page.route("**/rest/v1/products*", async (route) => {
      if (shouldFail) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Internal Server Error" }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "prod-50",
            name: "Producto 50 Recuperado",
            price: 59,
            category_id: "cat-polos",
            image: "/images/sin-foto.svg",
            card_image_ext: null,
            description: null,
            is_on_sale: false,
            original_price: null,
            visible: true,
            is_sample: false,
            sort_order: 50,
            variations: [],
            wholesale_tiers: [],
            created_at: "2026-12-01T00:00:00Z",
          },
        ]),
      });
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        "dizi-carts-v1",
        JSON.stringify({
          state: {
            carts: {
              "store-audit-f65": [
                {
                  productId: "prod-50",
                  qty: 1,
                  variationId: null,
                  variationName: null,
                  variationPrice: 59,
                  variationImage: null,
                  productName: "Producto 50 Recuperado",
                },
              ],
            },
          },
          version: 0,
        }),
      );
    });

    await page.goto("/t/zz-audit-f65", { waitUntil: "networkidle" });
    await page.locator('button[aria-label="Ver carrito"]').click({ force: true });

    const errorBanner = page.getByTestId("cart-verify-error");
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText("No pudimos verificar tu pedido. Revisa tu conexión.");
    await expect(page.getByTestId("cart-line")).toContainText("Producto 50 Recuperado");

    // Restablecer red y pulsar Reintentar
    shouldFail = false;
    await errorBanner.getByRole("button", { name: "Reintentar" }).click();

    await expect(errorBanner).toBeHidden({ timeout: 10000 });
    await expect(page.getByTestId("cart-line")).toContainText("Producto 50 Recuperado");
    await expect(page.getByTestId("cart-line")).toContainText("S/ 59.00");
  });
});
