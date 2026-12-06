import { test, expect, type Page } from "@playwright/test";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f631";
const STORE_ID = "00000000-0000-4000-8000-00000000f630";

function makeAuthSession() {
  return {
    access_token: "audit-token-f63",
    refresh_token: "audit-refresh-f63",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f63@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { role: "store_owner" },
    },
  };
}

function makePublicStore(opts: {
  slug: string;
  model: string;
  categories: Array<{ id: string; name: string; product_count?: number }>;
  products: Array<Record<string, any>>;
}) {
  return {
    id: STORE_ID,
    slug: opts.slug,
    name: `Tienda ${opts.slug}`,
    phone: "999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "active",
    model: opts.model,
    niche: "ropa",
    brand_color: "#be185d",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#fce7f3",
    border_radius: "12px",
    img_shape: "rounded",
    photo_format: null,
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    active: true,
    is_published: true,
    paused: false,
    owner_id: USER_ID,
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    whatsapp_clicks: 0,
    views: 0,
    show_featured: false,
    show_discount_pct: false,
    wholesale_enabled: false,
    promo_bar_enabled: false,
    show_dizi_branding: false,
    onboarding_completed: true,
    total_products_count: opts.products.filter((p) => p.visible && !p.is_sample).length,
    categories: opts.categories,
    products: opts.products,
  };
}

function makeSampleProducts(catIds: string[]) {
  return catIds.map((catId, i) => ({
    id: `prod-${i + 1}`,
    store_id: STORE_ID,
    name: `Producto ${i + 1}`,
    price: 59 + i * 10,
    category_id: catId,
    image: `https://${SUPA_HOST}/storage/v1/object/public/images/${STORE_ID}/products/prod-${i + 1}_1700000000000.webp`,
    card_image_ext: "webp",
    description: "",
    is_on_sale: false,
    visible: true,
    is_sample: false,
    sort_order: i + 1,
    variations: [],
    wholesale_tiers: [],
    created_at: "2026-11-20T00:00:00Z",
  }));
}

async function setupPublicStoreMock(page: Page, dbStore: Record<string, any>) {
  await page.addInitScript((slug) => {
    localStorage.removeItem("dizi-catalogos-v2");
    localStorage.removeItem(`dizi_store_cache_${slug}`);
    sessionStorage.removeItem(`dizi_store_cache_${slug}`);
  }, dbStore.slug);

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ key: "pausa_activa", value: "false" }]),
      });
    }
    if (url.includes("/rest/v1/rpc/get_public_store")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(dbStore),
      });
    }
    if (url.includes("/storage/v1/object/public/images/")) {
      // Transparent 1x1 PNG to avoid slow network requests
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
        "base64",
      );
      return route.fulfill({ status: 200, contentType: "image/png", body: png });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
}

test.describe("F63 · Productos: categorías y carga masiva (Escenarios E1–E8)", () => {
  test.use({ serviceWorkers: "block" });
  test.setTimeout(90_000);

  test("E1 Tienda con solo General (y categoría vacía): sin barra de categorías en 3 diseños (Bloom, Lookbook, Nature)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });

    // 1) Bloom con solo General
    const bloomStore = makePublicStore({
      slug: "zz-audit-f63-e1-bloom",
      model: "bloom_general",
      categories: [
        { id: "cat-gen", name: "General", product_count: 2 },
        { id: "cat-empty", name: "Vacía", product_count: 0 },
      ],
      products: makeSampleProducts(["cat-gen", "cat-gen"]),
    });
    await setupPublicStoreMock(page, bloomStore);
    await page.goto(`/t/${bloomStore.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("text=Producto 1")).toBeVisible({ timeout: 20000 });
    await expect(page.locator('button:has-text("Ver Todo")')).not.toBeVisible();
    await expect(page.locator('button:has-text("General")')).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/e1-general-bloom.png" });

    // 2) Lookbook con solo General (oculta selector desplegable)
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const lookbookStore = makePublicStore({
      slug: "zz-audit-f63-e1-lookbook",
      model: "lookbook",
      categories: [{ id: "cat-gen", name: "General", product_count: 2 }],
      products: makeSampleProducts(["cat-gen", "cat-gen"]),
    });
    await setupPublicStoreMock(page, lookbookStore);
    await page.goto(`/t/${lookbookStore.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("text=Producto 1")).toBeVisible({ timeout: 20000 });
    await expect(page.locator("text=Categoría: Todos")).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/e1-general-lookbook.png" });

    // 3) Nature con solo General
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const natureStore = makePublicStore({
      slug: "zz-audit-f63-e1-nature",
      model: "nature",
      categories: [{ id: "cat-gen", name: "General", product_count: 2 }],
      products: makeSampleProducts(["cat-gen", "cat-gen"]),
    });
    await setupPublicStoreMock(page, natureStore);
    await page.goto(`/t/${natureStore.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("text=Producto 1")).toBeVisible({ timeout: 20000 });
    await expect(page.locator('button:has-text("Ver Todo")')).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/e1-general-nature.png" });
  });

  test("E2 Tienda con 2 categorías: barra/selector igual que hoy en 2 diseños (Bloom y Lookbook)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });

    const bloomMulti = makePublicStore({
      slug: "zz-audit-f63-e2-bloom",
      model: "bloom_general",
      categories: [
        { id: "cat-1", name: "Polos", product_count: 1 },
        { id: "cat-2", name: "Vestidos", product_count: 1 },
      ],
      products: makeSampleProducts(["cat-1", "cat-2"]),
    });
    await setupPublicStoreMock(page, bloomMulti);
    await page.goto(`/t/${bloomMulti.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator('button:has-text("Ver Todo")')).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: "Polos", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Vestidos", exact: true })).toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/e2-multi-bloom.png" });

    await page.unrouteAll({ behavior: "ignoreErrors" });
    const lookbookMulti = makePublicStore({
      slug: "zz-audit-f63-e2-lookbook",
      model: "lookbook",
      categories: [
        { id: "cat-1", name: "Polos", product_count: 1 },
        { id: "cat-2", name: "Vestidos", product_count: 1 },
      ],
      products: makeSampleProducts(["cat-1", "cat-2"]),
    });
    await setupPublicStoreMock(page, lookbookMulti);
    await page.goto(`/t/${lookbookMulti.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("text=Categoría: Todos")).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: "test-results/f63-capturas/e2-multi-lookbook.png" });
  });

  test("E3 Renombrar General a Polos (botón Cambiar nombre visible) y se refleja en catálogo", async ({
    page,
  }) => {
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-e3",
      model: "bloom_general",
      categories: [
        { id: "cat-gen", name: "General", product_count: 1 },
        { id: "cat-2", name: "Accesorios", product_count: 1 },
      ],
      products: makeSampleProducts(["cat-gen", "cat-2"]),
    });

    await page.addInitScript(({ session, slug }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      localStorage.removeItem("dizi-catalogos-v2");
      localStorage.removeItem(`dizi_store_cache_${slug}`);
    }, { session, slug: dbStore.slug });

    await page.route(`https://${SUPA_HOST}/**`, async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();
      if (url.includes("/auth/v1/user")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
      }
      if (url.includes("/rest/v1/app_config")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ key: "pausa_activa", value: "false" }]) });
      }
      if (url.includes("/rest/v1/stores") && method === "GET") {
        const accept = req.headers()["accept"] || "";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(accept.includes("vnd.pgrst.object+json") ? dbStore : [dbStore]),
        });
      }
      if (url.includes("/rest/v1/categories") && method === "POST") {
        const body = req.postDataJSON() as any;
        const row = Array.isArray(body) ? body[0] : body;
        dbStore.categories = dbStore.categories.map((c) => (c.id === row.id ? { ...c, name: row.name } : c));
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: row.id, name: row.name }) });
      }
      if (url.includes("/rest/v1/rpc/get_public_store")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dbStore) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos?tab=categorias", { waitUntil: "domcontentloaded" });
    const renameBtn = page.locator('button:has-text("Cambiar nombre")').first();
    await expect(renameBtn).toBeVisible({ timeout: 20000 });
    await renameBtn.click();

    const editInput = page.locator("#edit-cat-name");
    await expect(editInput).toBeVisible();
    await editInput.fill("Polos");
    await page.locator('button:has-text("Guardar Cambios")').click();
    await expect(page.locator("text=Categoría actualizada con éxito")).toBeVisible({ timeout: 10000 });

    await page.goto(`/t/${dbStore.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "Polos", exact: true })).toBeVisible({ timeout: 20000 });
  });

  test("E4 Borrar categoría con 3 productos: pide destino, mueve y borra; si falla a la mitad, NO borra", async ({
    page,
  }) => {
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-e4",
      model: "bloom_general",
      categories: [
        { id: "cat-gen", name: "General" },
        { id: "cat-polos", name: "Polos" },
      ],
      products: makeSampleProducts(["cat-gen", "cat-gen", "cat-gen"]),
    });

    let failMoveOnce = true;
    let categoryDeleteCalled = false;

    await page.addInitScript(({ session }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      localStorage.removeItem("dizi-catalogos-v2");
    }, { session });

    await page.route(`https://${SUPA_HOST}/**`, async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();
      if (url.includes("/auth/v1/user")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
      }
      if (url.includes("/rest/v1/app_config")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ key: "pausa_activa", value: "false" }]) });
      }
      if (url.includes("/rest/v1/stores") && method === "GET") {
        const accept = req.headers()["accept"] || "";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(accept.includes("vnd.pgrst.object+json") ? dbStore : [dbStore]),
        });
      }
      if (url.includes("/rest/v1/products") && method === "PATCH") {
        if (failMoveOnce) {
          failMoveOnce = false;
          return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Simulated move error" }) });
        }
        const body = req.postDataJSON() as any;
        dbStore.products = dbStore.products.map((p) => ({ ...p, category_id: body.category_id }));
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dbStore.products) });
      }
      if (url.includes("/rest/v1/categories") && method === "DELETE") {
        categoryDeleteCalled = true;
        dbStore.categories = dbStore.categories.filter((c) => c.id !== "cat-gen");
        return route.fulfill({ status: 204, body: "" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos?tab=categorias", { waitUntil: "domcontentloaded" });
    await expect(page.locator('button[aria-label="Eliminar General"]')).toBeVisible({ timeout: 20000 });
    await page.locator('button[aria-label="Eliminar General"]').click();

    await expect(page.locator("text=¿A qué categoría muevo sus 3 productos?")).toBeVisible();

    // Intento 1: falla el PATCH de productos -> NO debe borrar la categoría
    await page.locator('button:has-text("Mover y eliminar")').click();
    await expect(page.locator("text=No se pudieron mover los productos. La categoría no se eliminó.")).toBeVisible({ timeout: 10000 });
    expect(categoryDeleteCalled).toBe(false);

    // Intento 2: éxito -> mueve 3 productos y borra General
    await page.locator('button:has-text("Mover y eliminar")').click();
    await expect(page.locator("text=Productos movidos y categoría eliminada")).toBeVisible({ timeout: 10000 });
    expect(categoryDeleteCalled).toBe(true);
    await expect(page.locator('button[aria-label="Eliminar General"]')).not.toBeVisible();
    await expect(page.locator("text=3 productos")).toBeVisible();
  });

  test("E5, E6 y E7 Carga masiva 5 fotos en 3G: 5 de 5 + Cancelar a la mitad + aviso de duplicado", async ({
    page,
    context,
  }) => {
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-e567",
      model: "bloom_general",
      categories: [{ id: "cat-gen", name: "General" }],
      products: [],
    });
    const createdProducts: any[] = [];
    let storageDelayMs = 450;

    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");

    await page.addInitScript(({ session, storeId }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      localStorage.removeItem("dizi-catalogos-v2");
      localStorage.removeItem(`dizi_bulk_recent_uploads_${storeId}`);
    }, { session, storeId: STORE_ID });

    await page.route(`https://${SUPA_HOST}/**`, async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();
      if (url.includes("/auth/v1/user")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
      }
      if (url.includes("/rest/v1/app_config")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ key: "pausa_activa", value: "false" }]) });
      }
      if (url.includes("/rest/v1/stores") && method === "GET") {
        const accept = req.headers()["accept"] || "";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(accept.includes("vnd.pgrst.object+json") ? dbStore : [dbStore]),
        });
      }
      if (url.includes("/storage/v1/object/images/") && method === "POST") {
        await new Promise((r) => setTimeout(r, storageDelayMs));
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "images/mock.webp" }) });
      }
      if (url.includes("/rest/v1/products") && method === "POST") {
        const body = req.postDataJSON() as any;
        const row = Array.isArray(body) ? body[0] : body;
        const saved = { ...row, id: row.id || `prod-${createdProducts.length + 1}`, created_at: new Date().toISOString() };
        createdProducts.push(saved);
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(saved) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos", { waitUntil: "domcontentloaded" });
    const multipleFileInput = page.locator('input[type="file"][multiple]');
    await expect(multipleFileInput).toBeAttached({ timeout: 20000 });

    // E6: Cancelar a la mitad en 3G
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      downloadThroughput: (400 * 1024) / 8,
      uploadThroughput: (400 * 1024) / 8,
      latency: 400,
    });

    await multipleFileInput.setInputFiles([
      "public/images/mockups/boutique.png",
      "public/images/mockups/eco.png",
      "public/images/mockups/luxury.png",
      "public/images/mockups/boutique.png",
      "public/images/mockups/eco.png",
    ]);
    await expect(page.locator("text=Carga Masiva por Fotos")).toBeVisible({ timeout: 10000 });
    await page.locator('button:has-text("Confirmar Importación")').click();
    await page.locator('button:has-text("Guardar igual")').click();

    await expect(page.locator("text=Importando tu catálogo...")).toBeVisible({ timeout: 10000 });
    const cancelDuringBtn = page.locator('button:has-text("Cancelar")').first();
    await expect(cancelDuringBtn).toBeVisible();
    await cancelDuringBtn.click();

    await expect(page.locator("text=/Carga cancelada\\./i")).toBeVisible({ timeout: 20000 });
    await page.locator('button:has-text("Ver lista de productos")').click();

    // E5: Carga masiva completa de 5 fotos en 3G -> "5 de 5 fotos subidas"
    storageDelayMs = 150;
    const countBeforeE5 = createdProducts.length;
    await multipleFileInput.setInputFiles([
      "public/images/mockups/boutique.png",
      "public/images/mockups/eco.png",
      "public/images/mockups/luxury.png",
      "public/images/mockups/boutique.png",
      "public/images/mockups/eco.png",
    ]);
    await expect(page.locator("text=Carga Masiva por Fotos")).toBeVisible({ timeout: 10000 });
    // Ignorar aviso de duplicados si alguno alcanzó a guardarse en E6
    const subirIgualDup = page.locator('button:has-text("Subir igual")');
    if (await subirIgualDup.count() > 0) {
      await subirIgualDup.first().click();
    }

    await page.locator('button:has-text("Confirmar Importación")').click();
    await page.locator('button:has-text("Guardar igual")').click();

    await expect(page.locator("text=5 de 5 fotos subidas").first()).toBeVisible({ timeout: 30000 });
    expect(createdProducts.length - countBeforeE5).toBe(5);
    await page.locator('button:has-text("Ver lista de productos")').click();

    // E7: Subir otra vez las mismas 5 fotos -> aviso de posible duplicado
    await multipleFileInput.setInputFiles([
      "public/images/mockups/boutique.png",
      "public/images/mockups/eco.png",
      "public/images/mockups/luxury.png",
      "public/images/mockups/boutique.png",
      "public/images/mockups/eco.png",
    ]);
    await expect(page.locator("text=/Posible duplicado:/i")).toBeVisible({ timeout: 10000 });
  });

  test("E8 Borrar un producto envía los 3 archivos (original, _thumb, _c900) a Storage; si falla Storage, igual borra el producto", async ({
    page,
  }) => {
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-e8",
      model: "bloom_general",
      categories: [{ id: "cat-gen", name: "General" }],
      products: makeSampleProducts(["cat-gen"]),
    });

    let deletedStoragePrefixes: string[] = [];
    let productDeletedInDb = false;

    await page.addInitScript(({ session }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      localStorage.removeItem("dizi-catalogos-v2");
    }, { session });

    await page.route(`https://${SUPA_HOST}/**`, async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();
      if (url.includes("/auth/v1/user")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
      }
      if (url.includes("/rest/v1/app_config")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ key: "pausa_activa", value: "false" }]) });
      }
      if (url.includes("/rest/v1/stores") && method === "GET") {
        const accept = req.headers()["accept"] || "";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(accept.includes("vnd.pgrst.object+json") ? dbStore : [dbStore]),
        });
      }
      if (url.includes("/storage/v1/object/images") && method === "DELETE") {
        const body = req.postDataJSON() as any;
        deletedStoragePrefixes = body?.prefixes || [];
        // Simular fallo 500 en Storage para comprobar que NO bloquea el borrado del producto
        return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Storage down" }) });
      }
      if (url.includes("/rest/v1/products") && method === "DELETE") {
        productDeletedInDb = true;
        dbStore.products = [];
        return route.fulfill({ status: 204, body: "" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos", { waitUntil: "domcontentloaded" });
    const prodCardTitle = page.locator("p", { hasText: "Producto 1" }).first();
    await expect(prodCardTitle).toBeVisible({ timeout: 20000 });

    // Abrir menú de acciones o botón eliminar del producto
    const deleteBtn = page.locator('button[aria-label*="Eliminar"], button:has(svg.lucide-trash-2)').last();
    await deleteBtn.click();

    const confirmDeleteBtn = page.locator('[role="alertdialog"] button:has-text("Eliminar")');
    await expect(confirmDeleteBtn).toBeVisible({ timeout: 5000 });
    await confirmDeleteBtn.click();

    await expect(prodCardTitle).not.toBeVisible({ timeout: 10000 });
    expect(productDeletedInDb).toBe(true);
    expect(deletedStoragePrefixes).toEqual([
      `${STORE_ID}/products/prod-1_1700000000000.webp`,
      `${STORE_ID}/products/prod-1_1700000000000_thumb.webp`,
      `${STORE_ID}/products/prod-1_1700000000000_c900.webp`,
    ]);
  });
});
