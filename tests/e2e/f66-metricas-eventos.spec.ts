import { test, expect } from "@playwright/test";

interface RecordedEvent {
  p_store_id?: string;
  p_event_type?: string;
  p_session_hash?: string;
  p_product_id?: string | null;
}

function buildMockStore(model: string, slug: string) {
  return {
    id: `store-audit-f66-${model}`,
    slug,
    name: `Tienda Audit F66 ${model}`,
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
    categories: [{ id: "cat-1", name: "Destacados" }],
    products: [
      {
        id: "prod-f66-1",
        name: "Producto Estrella F66",
        price: 75,
        description: "Producto de prueba para eventos F66",
        category_id: "cat-1",
        visible: true,
        is_sample: false,
        image: "",
        variations: [],
      },
      {
        id: "prod-f66-2",
        name: "Segundo Producto F66",
        price: 40,
        description: "Segundo producto de prueba",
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
  { model: "grid", slug: "zz-audit-f66-grid" },
  { model: "bite", slug: "zz-audit-f66-bite" },
]) {
  test.describe(`F66 PR 1 · Eventos en diseño ${design.model}`, () => {
    test(`registra store_view, product_view, add_to_cart y whatsapp_click sin llamar RPCs viejas (${design.model})`, async ({
      page,
    }) => {
      const storePayload = buildMockStore(design.model, design.slug);
      const events: RecordedEvent[] = [];
      let legacyRpcCalls = 0;

      // Bloquear window.open para no abrir pestaña externa de WhatsApp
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
        const postData = route.request().postDataJSON() as RecordedEvent;
        events.push(postData);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "null",
        });
      });

      await page.route("**/rest/v1/rpc/increment_views*", async (route) => {
        legacyRpcCalls += 1;
        await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      });

      await page.route("**/rest/v1/rpc/increment_whatsapp_clicks*", async (route) => {
        legacyRpcCalls += 1;
        await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      });

      // 1. Abrir catálogo → debe emitir store_view
      await page.goto(`/t/${design.slug}`);
      await expect(page.getByText("Producto Estrella F66").first()).toBeVisible({ timeout: 15000 });

      await expect
        .poll(() => events.filter((e) => e.p_event_type === "store_view").length, { timeout: 5000 })
        .toBe(1);

      const storeView = events.find((e) => e.p_event_type === "store_view");
      expect(storeView?.p_store_id).toBe(storePayload.id);
      expect(storeView?.p_product_id).toBeNull();
      expect(storeView?.p_session_hash).toMatch(/^[A-Za-z0-9_-]{16,64}$/);

      // 2. Abrir detalle de producto → debe emitir product_view con p_product_id
      await page.getByText("Producto Estrella F66").first().click();
      await expect(page.getByRole("button", { name: /Añadir/i }).first()).toBeVisible({
        timeout: 8000,
      });

      await expect
        .poll(() => events.filter((e) => e.p_event_type === "product_view").length, { timeout: 5000 })
        .toBe(1);

      const productView = events.find((e) => e.p_event_type === "product_view");
      expect(productView?.p_store_id).toBe(storePayload.id);
      expect(productView?.p_product_id).toBe("prod-f66-1");
      expect(productView?.p_session_hash).toBe(storeView?.p_session_hash);

      // 3. Añadir al carrito desde el modal → debe emitir add_to_cart con p_product_id
      await page.getByRole("button", { name: /Añadir/i }).first().click();

      await expect
        .poll(() => events.filter((e) => e.p_event_type === "add_to_cart").length, { timeout: 5000 })
        .toBe(1);

      const addToCart = events.find((e) => e.p_event_type === "add_to_cart");
      expect(addToCart?.p_store_id).toBe(storePayload.id);
      expect(addToCart?.p_product_id).toBe("prod-f66-1");

      // 4. Enviar pedido por WhatsApp → debe emitir whatsapp_click
      const whatsappBtn = page
        .getByRole("button", { name: /Enviar pedido|Pedir por WhatsApp|WhatsApp/i })
        .first();
      await expect(whatsappBtn).toBeVisible({ timeout: 8000 });
      await whatsappBtn.click();

      await expect
        .poll(() => events.filter((e) => e.p_event_type === "whatsapp_click").length, {
          timeout: 5000,
        })
        .toBe(1);

      const whatsappClick = events.find((e) => e.p_event_type === "whatsapp_click");
      expect(whatsappClick?.p_store_id).toBe(storePayload.id);

      // 5. Recargar página (misma sesión) → no debe duplicar store_view
      await page.reload();
      await expect(page.getByText("Producto Estrella F66").first()).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(500);
      expect(events.filter((e) => e.p_event_type === "store_view").length).toBe(1);

      // 6. Cero llamadas a las RPCs viejas (sin doble conteo)
      expect(legacyRpcCalls).toBe(0);
    });
  });
}

test.describe("F66 PR 1 · Resiliencia si record_store_event falla (404 / 500)", () => {
  test("el catálogo y el carrito siguen funcionando sin errores visibles si la RPC responde 404", async ({
    page,
  }) => {
    const storePayload = buildMockStore("grid", "zz-audit-f66-404");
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
        status: rpcAttempts === 1 ? 404 : 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "Function not found" }),
      });
    });

    await page.goto("/t/zz-audit-f66-404");
    await expect(page.getByText("Producto Estrella F66").first()).toBeVisible({ timeout: 15000 });

    // Abrir producto y añadir al carrito sin ningún fallo
    await page.getByText("Producto Estrella F66").first().click();
    const addBtn = page.getByRole("button", { name: /Añadir/i }).first();
    await expect(addBtn).toBeVisible({ timeout: 8000 });
    await addBtn.click();

    const whatsappBtn = page
      .getByRole("button", { name: /Enviar pedido|Pedir por WhatsApp|WhatsApp/i })
      .first();
    await expect(whatsappBtn).toBeVisible({ timeout: 8000 });
    await whatsappBtn.click();

    expect(rpcAttempts).toBeGreaterThanOrEqual(3);
    expect(pageErrors).toEqual([]);
    // Ningún toast de error visible
    await expect(page.getByText(/error|falló|not found/i)).toHaveCount(0);
  });
});
