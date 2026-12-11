import { test, expect } from "@playwright/test";

interface RecordedPr1bEvent {
  p_store_id?: string;
  p_event_type?: string;
  p_session_hash?: string;
  p_product_id?: string | null;
  p_source?: string | null;
  p_device?: string | null;
  p_entry?: string | null;
  p_term?: string | null;
  p_zero_results?: boolean | null;
  p_items?: number | null;
  p_value?: number | null;
}

function buildMockStore(model: string, slug: string) {
  return {
    id: `store-audit-f66-pr1b-${model}`,
    slug,
    name: `Tienda Audit PR1b ${model}`,
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    plan: "pro",
    active: true,
    is_published: true,
    paused: false,
    model,
    niche: model === "bite" ? "restaurante" : "moda",
    estilo_anterior: false,
    show_dizi_branding: true,
    bio_links_enabled: true,
    bio_show_catalog_button: true,
    categories: [{ id: "cat-1", name: "Destacados" }],
    products: [
      {
        id: "prod-pr1b-1",
        name: "Polera Urbana PR1b",
        price: 75,
        description: "Producto de prueba F66 PR 1b",
        category_id: "cat-1",
        visible: true,
        is_sample: false,
        image: "",
        variations: [],
      },
      {
        id: "prod-pr1b-2",
        name: "Gorra Clásica PR1b",
        price: 40,
        description: "Segundo producto de prueba F66 PR 1b",
        category_id: "cat-1",
        visible: true,
        is_sample: false,
        image: "",
        variations: [],
      },
    ],
    total_products_count: 2,
  };
}

for (const design of [
  { model: "grid", slug: "zz-audit-f66-pr1b-grid" },
  { model: "bite", slug: "zz-audit-f66-pr1b-bite" },
]) {
  test.describe(`F66 PR 1b · Fuente, búsqueda sin resultados y order_sent (${design.model})`, () => {
    test(`utm_source=instagram, search zero_results y order_sent con total (${design.model})`, async ({
      page,
    }, testInfo) => {
      const storePayload = buildMockStore(design.model, design.slug);
      const events: RecordedPr1bEvent[] = [];
      const expectedDevice = testInfo.project.name === "movil-android" ? "celular" : "pc";

      await page.addInitScript(() => {
        window.open = () => null;
      });

      await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(storePayload),
        });
      });

      await page.route("**/rest/v1/rpc/record_store_event*", async (route) => {
        events.push(route.request().postDataJSON() as RecordedPr1bEvent);
        await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      });

      // 1. Entrar con ?utm_source=instagram -> store_view con source='instagram' y entry='catalogo'
      await page.goto(`/t/${design.slug}?utm_source=instagram`);
      await expect(page.getByText("Polera Urbana PR1b").first()).toBeVisible({ timeout: 15000 });

      await expect
        .poll(() => events.filter((e) => e.p_event_type === "store_view").length, { timeout: 5000 })
        .toBe(1);

      const storeView = events.find((e) => e.p_event_type === "store_view");
      expect(storeView?.p_source).toBe("instagram");
      expect(storeView?.p_device).toBe(expectedDevice);
      expect(storeView?.p_entry).toBe("catalogo");

      // 2. Buscar algo sin resultados -> tras debounce (~1,2 s) dispara search con zero_results=true
      const searchInput = page.locator("input[placeholder*='buscando'], input[placeholder*='Buscas'], input[placeholder*='buscas']").first();
      await expect(searchInput).toBeVisible({ timeout: 8000 });
      await searchInput.fill("Zapatilla Inexistente!!");

      await expect
        .poll(() => events.filter((e) => e.p_event_type === "search").length, { timeout: 6000 })
        .toBe(1);

      const searchEvent = events.find((e) => e.p_event_type === "search");
      expect(searchEvent?.p_term).toBe("zapatilla inexistente");
      expect(searchEvent?.p_zero_results).toBe(true);
      expect(searchEvent?.p_source).toBe("instagram");
      expect(searchEvent?.p_entry).toBe("catalogo");

      // Limpiar búsqueda para añadir producto al carrito
      await searchInput.fill("");
      await expect(page.getByText("Polera Urbana PR1b").first()).toBeVisible({ timeout: 8000 });

      // 3. Abrir ficha, añadir al carrito y enviar pedido -> order_sent con items=1 y value=75
      await page.getByText("Polera Urbana PR1b").first().click();
      const addBtn = page.getByRole("button", { name: /Añadir/i }).first();
      await expect(addBtn).toBeVisible({ timeout: 8000 });
      await addBtn.click();

      const sendBtn = page.getByRole("button", { name: /Enviar pedido por WhatsApp/i }).first();
      await expect(sendBtn).toBeVisible({ timeout: 8000 });
      await sendBtn.click();

      await expect
        .poll(() => events.filter((e) => e.p_event_type === "order_sent").length, { timeout: 5000 })
        .toBe(1);

      const orderSent = events.find((e) => e.p_event_type === "order_sent");
      expect(orderSent?.p_items).toBe(1);
      expect(orderSent?.p_value).toBe(75);
      expect(orderSent?.p_source).toBe("instagram");
      expect(orderSent?.p_entry).toBe("catalogo");

      const waClick = events.find((e) => e.p_event_type === "whatsapp_click");
      expect(waClick?.p_source).toBe("instagram");
      expect(waClick?.p_device).toBe(expectedDevice);
      expect(waClick?.p_entry).toBe("catalogo");
    });
  });
}

test.describe("F66 PR 1b · Entrada por /bio/<slug> (bio_view + entry='bio')", () => {
  test("registra bio_view en /bio y conserva source y entry='bio' al pasar a /t", async ({ page }) => {
    const storePayload = buildMockStore("grid", "zz-audit-f66-pr1b-bio");
    const events: RecordedPr1bEvent[] = [];

    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(storePayload),
      });
    });

    await page.route("**/rest/v1/rpc/record_store_event*", async (route) => {
      events.push(route.request().postDataJSON() as RecordedPr1bEvent);
      await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
    });

    await page.goto("/bio/zz-audit-f66-pr1b-bio?utm_source=tiktok");
    await expect(page.getByText("Tienda Audit PR1b grid").first()).toBeVisible({ timeout: 15000 });

    await expect
      .poll(() => events.filter((e) => e.p_event_type === "bio_view").length, { timeout: 5000 })
      .toBe(1);

    // En /bio NO se registra store_view
    expect(events.filter((e) => e.p_event_type === "store_view").length).toBe(0);

    const bioView = events.find((e) => e.p_event_type === "bio_view");
    expect(bioView?.p_source).toBe("tiktok");
    expect(bioView?.p_entry).toBe("bio");

    // Navegar al catálogo completo desde el Link de Bio
    const catalogLink = page.locator("a[href*='/t/zz-audit-f66-pr1b-bio']").first();
    await expect(catalogLink).toBeVisible({ timeout: 8000 });
    await catalogLink.click();

    await expect
      .poll(() => events.filter((e) => e.p_event_type === "store_view").length, { timeout: 8000 })
      .toBe(1);

    const storeView = events.find((e) => e.p_event_type === "store_view");
    expect(storeView?.p_source).toBe("tiktok");
    expect(storeView?.p_entry).toBe("bio");
    expect(storeView?.p_session_hash).toBe(bioView?.p_session_hash);
  });
});

test.describe("F66 PR 1b · Resiliencia si record_store_event responde 500", () => {
  test("catálogo, búsqueda y envío de carrito funcionan igual sin errores visibles con RPC 500", async ({
    page,
  }) => {
    const storePayload = buildMockStore("grid", "zz-audit-f66-pr1b-500");
    const pageErrors: string[] = [];
    let rpcAttempts = 0;

    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.addInitScript(() => {
      window.open = () => null;
    });

    await page.route("**/rest/v1/rpc/get_public_store*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(storePayload),
      });
    });

    await page.route("**/rest/v1/rpc/record_store_event*", async (route) => {
      rpcAttempts += 1;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "Internal Server Error" }),
      });
    });

    await page.goto("/t/zz-audit-f66-pr1b-500?utm_source=facebook");
    await expect(page.getByText("Polera Urbana PR1b").first()).toBeVisible({ timeout: 15000 });

    const searchInput = page.locator("input[placeholder*='buscando']").first();
    await searchInput.fill("nada que ver");
    await expect(page.getByText(/No encontramos/i).first()).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(1400);

    await searchInput.fill("");
    await page.getByText("Polera Urbana PR1b").first().click();
    await page.getByRole("button", { name: /Añadir/i }).first().click();
    await page.getByRole("button", { name: /Enviar pedido por WhatsApp/i }).first().click();

    expect(rpcAttempts).toBeGreaterThanOrEqual(4);
    expect(pageErrors).toEqual([]);
    await expect(page.getByText(/internal server error|error de conexión/i)).toHaveCount(0);
  });
});
