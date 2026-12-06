import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f631";
const STORE_ID = "00000000-0000-4000-8000-00000000f630";

function loadMockPhotoBytes(idx: number): Buffer {
  const files = [
    "public/images/mockups/boutique.png",
    "public/images/mockups/eco.png",
    "public/images/mockups/luxury.png",
  ];
  const filePath = path.resolve(files[idx % files.length]);
  return fs.readFileSync(filePath);
}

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

function makeProductsWithPhotos(
  catIds: string[],
  opts: { isOnSale?: boolean; sharedImage?: boolean } = {},
) {
  return catIds.map((catId, i) => {
    const fileIdx = opts.sharedImage ? 1 : i + 1;
    return {
      id: `prod-${i + 1}`,
      store_id: STORE_ID,
      name: `Producto ${i + 1}`,
      price: 59 + i * 10,
      original_price: opts.isOnSale ? 99 + i * 10 : null,
      is_on_sale: Boolean(opts.isOnSale),
      category_id: catId,
      image: `https://${SUPA_HOST}/storage/v1/object/public/images/${STORE_ID}/products/prod-${fileIdx}_1700000000000.webp`,
      card_image_ext: "webp",
      description: "",
      visible: true,
      is_sample: false,
      sort_order: i + 1,
      variations: [],
      wholesale_tiers: [],
      created_at: "2026-11-20T00:00:00Z",
    };
  });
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
      const match = url.match(/prod-(\d+)/);
      const idx = match ? parseInt(match[1], 10) : 0;
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        body: loadMockPhotoBytes(idx),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
}

test.describe("F63 Correcciones · Puntos 1–9 (movil-android, 375px)", () => {
  test.use({ serviceWorkers: "block" });
  test.setTimeout(90_000);

  test("1. Bite y Nature: con 1 categoría y ofertas mantienen Ver Todo + Ofertas/Eco-Ofertas; sin ofertas ocultan toda la barra", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });

    // Bite con 1 categoría + ofertas -> muestra Ver Todo y Ofertas, oculta pestaña General
    const biteConOfertas = makePublicStore({
      slug: "zz-audit-f63-p1-bite-sale",
      model: "bite",
      categories: [{ id: "cat-gen", name: "General", product_count: 2 }],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"], { isOnSale: true }),
    });
    await setupPublicStoreMock(page, biteConOfertas);
    await page.goto(`/t/${biteConOfertas.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator('button:has-text("Ver Todo")')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('button:has-text("Ofertas")')).toBeVisible();
    await expect(page.locator("h3", { hasText: /^Categorías$/i })).not.toBeVisible();
    await expect(page.getByRole("button", { name: "General", exact: true })).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/p1-bite-ofertas-1cat.png" });

    // Nature con 1 categoría + ofertas -> muestra Ver Todo y Eco-Ofertas, oculta pestaña General
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const natureConOfertas = makePublicStore({
      slug: "zz-audit-f63-p1-nature-sale",
      model: "nature",
      categories: [{ id: "cat-gen", name: "General", product_count: 2 }],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"], { isOnSale: true }),
    });
    await setupPublicStoreMock(page, natureConOfertas);
    await page.goto(`/t/${natureConOfertas.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator('button:has-text("Ver Todo")')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('button:has-text("Eco-Ofertas")')).toBeVisible();
    await expect(page.getByRole("button", { name: "General", exact: true })).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/p1-nature-ofertas-1cat.png" });

    // Bite con 1 categoría y SIN ofertas -> oculta toda la barra
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const biteSinOfertas = makePublicStore({
      slug: "zz-audit-f63-p1-bite-nosale",
      model: "bite",
      categories: [{ id: "cat-gen", name: "General", product_count: 2 }],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"], { isOnSale: false }),
    });
    await setupPublicStoreMock(page, biteSinOfertas);
    await page.goto(`/t/${biteSinOfertas.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("text=Producto 1")).toBeVisible({ timeout: 20000 });
    await expect(page.locator('button:has-text("Ver Todo")')).not.toBeVisible();
  });

  test("2. deleteProduct: borra primero la fila; si falla BD no borra archivos; si otro producto comparte foto no la borra", async ({
    page,
  }) => {
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-p2",
      model: "bloom_general",
      categories: [{ id: "cat-gen", name: "General" }],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"], { sharedImage: true }),
    });

    const callOrder: string[] = [];
    let failDbDeleteOnce = true;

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
      if (url.includes("/storage/v1/object/public/images/")) {
        return route.fulfill({ status: 200, contentType: "image/png", body: loadMockPhotoBytes(0) });
      }
      if (url.includes("/storage/v1/object/images") && method === "DELETE") {
        const body = req.postDataJSON() as any;
        callOrder.push(`storage:${(body?.prefixes || []).join(",")}`);
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
      }
      if (url.includes("/rest/v1/products") && method === "DELETE") {
        if (failDbDeleteOnce) {
          failDbDeleteOnce = false;
          callOrder.push("db:fail");
          return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "DB delete failed" }) });
        }
        callOrder.push("db:ok");
        dbStore.products.shift();
        return route.fulfill({ status: 204, body: "" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos", { waitUntil: "domcontentloaded" });
    const prod1 = page.locator("p", { hasText: "Producto 1" }).first();
    await expect(prod1).toBeVisible({ timeout: 20000 });

    // Intento 1: falla DB delete -> NO debe llamar a Storage
    await page.locator('button:has(svg.lucide-trash-2):visible').first().click();
    await page.locator('[role="alertdialog"] button:has-text("Eliminar")').click();
    await expect(page.locator("text=Error al eliminar producto")).toBeVisible({ timeout: 10000 });
    expect(callOrder).toEqual(["db:fail"]);

    // Intento 2: borra Producto 1 (que comparte foto con Producto 2) -> db:ok y NO borra la foto compartida
    await page.locator('button:has(svg.lucide-trash-2):visible').first().click();
    await page.locator('[role="alertdialog"] button:has-text("Eliminar")').click();
    await expect(prod1).not.toBeVisible({ timeout: 10000 });
    expect(callOrder).toEqual(["db:fail", "db:ok"]);

    // Intento 3: borra Producto 2 (último dueño de la foto) -> db:ok y luego storage con los 3 archivos
    await page.locator('button:has(svg.lucide-trash-2):visible').first().click();
    await page.locator('[role="alertdialog"] button:has-text("Eliminar")').click();
    await expect(page.locator("p", { hasText: "Producto 2" })).not.toBeVisible({ timeout: 10000 });
    expect(callOrder[2]).toBe("db:ok");
    expect(callOrder[3]).toContain("_thumb.webp");
    expect(callOrder[3]).toContain("_c900.webp");
  });

  test("3 y 7. Duplicados: subir 5, borrar 2, volver a subir las 5 → aviso solo para 3 y miniatura marcada 'Ya subida'", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-p37",
      model: "bloom_general",
      categories: [{ id: "cat-gen", name: "General" }],
      products: [],
    });

    const fiveFiles = [
      "public/images/mockups/boutique.png",
      "public/images/mockups/eco.png",
      "public/images/mockups/luxury.png",
      "public/images/mockups/pastel.png",
      "public/images/mockups/restaurant.png",
    ];

    let nextId = 1;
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
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "images/mock.webp" }) });
      }
      if (url.includes("/storage/v1/object/public/images/")) {
        return route.fulfill({ status: 200, contentType: "image/png", body: loadMockPhotoBytes(0) });
      }
      if (url.includes("/rest/v1/products") && method === "POST") {
        const body = req.postDataJSON() as any;
        const row = Array.isArray(body) ? body[0] : body;
        const saved = { ...row, id: row.id || `prod-${nextId++}`, created_at: new Date().toISOString() };
        dbStore.products.push(saved);
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(saved) });
      }
      if (url.includes("/rest/v1/products") && method === "DELETE") {
        return route.fulfill({ status: 204, body: "" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos", { waitUntil: "domcontentloaded" });
    const multipleFileInput = page.locator('input[type="file"][multiple]');
    await expect(multipleFileInput).toBeAttached({ timeout: 20000 });

    // Subir 5 fotos
    await multipleFileInput.setInputFiles(fiveFiles);
    await expect(page.locator("text=Carga Masiva por Fotos")).toBeVisible({ timeout: 10000 });
    await page.locator('button:has-text("Confirmar Importación")').click();
    await page.locator('button:has-text("Guardar igual")').click();
    await expect(page.locator("text=5 de 5 fotos subidas").first()).toBeVisible({ timeout: 20000 });
    await page.locator('button:has-text("Ver lista de productos")').click();

    // Borrar 2 productos
    for (let k = 0; k < 2; k++) {
      await page.locator('button:has(svg.lucide-trash-2):visible').first().click();
      await page.locator('[role="alertdialog"] button:has-text("Eliminar")').click();
      await page.waitForTimeout(250);
    }

    // Volver a subir las mismas 5 -> aviso solo para 3 y badge "Ya subida" en 3 miniaturas
    await multipleFileInput.setInputFiles(fiveFiles);
    await expect(page.locator("text=/3 fotos ya se subieron/i")).toBeVisible({
      timeout: 10000,
    });
    const badges = page.locator("span:visible", { hasText: "Ya subida" });
    await expect(badges).toHaveCount(3);
    const fontSizePx = await badges.first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontSizePx).toBeGreaterThanOrEqual(10);
    await page.screenshot({ path: "test-results/f63-capturas/p7-aviso-duplicado-etiquetas.png" });
  });

  test("4. Cancelar a la mitad: fallidas y pendientes quedan como borrador con banner de recuperación 'Continuar'", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-p4",
      model: "bloom_general",
      categories: [{ id: "cat-gen", name: "General" }],
      products: [],
    });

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
        await new Promise((r) => setTimeout(r, 600));
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: "images/mock.webp" }) });
      }
      if (url.includes("/rest/v1/products") && method === "POST") {
        const body = req.postDataJSON() as any;
        const row = Array.isArray(body) ? body[0] : body;
        const saved = { ...row, id: row.id || `prod-${Date.now()}`, created_at: new Date().toISOString() };
        dbStore.products.push(saved);
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(saved) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos", { waitUntil: "domcontentloaded" });
    const multipleFileInput = page.locator('input[type="file"][multiple]');
    await expect(multipleFileInput).toBeAttached({ timeout: 20000 });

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
    await page.locator('button:has-text("Cancelar")').first().click();

    await expect(page.locator("text=/Carga cancelada\\./i")).toBeVisible({ timeout: 20000 });
    const resumeBtn = page.locator('button:has-text("Subir las")');
    await expect(resumeBtn).toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/p4-resumen-cancelar.png" });

    // Clic en "Subir las N que faltan" vuelve a abrir la carga masiva con esos borradores
    await resumeBtn.click();
    await expect(page.locator('button:has-text("Confirmar Importación")')).toBeVisible({ timeout: 5000 });
    await page.locator('[role="dialog"] > button:has(svg.lucide-x)').first().click();
    await expect(page.locator("text=Carga masiva en progreso")).toBeVisible({ timeout: 10000 });
    await expect(page.locator('button:has-text("Continuar editando")')).toBeVisible();
  });

  test("5. moveProductsAndDeleteCategory: si falla el DELETE de categoría, invalida caché pública igualmente", async ({
    page,
  }) => {
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-p5",
      model: "bloom_general",
      categories: [
        { id: "cat-gen", name: "General" },
        { id: "cat-polos", name: "Polos" },
      ],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"]),
    });

    await page.addInitScript(({ session, slug }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      localStorage.removeItem("dizi-catalogos-v2");
      localStorage.setItem(`dizi_store_cache_${slug}`, JSON.stringify({ stale: true }));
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
      if (url.includes("/rest/v1/products") && method === "PATCH") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
      }
      if (url.includes("/rest/v1/categories") && method === "DELETE") {
        return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Delete cat failed" }) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos?tab=categorias", { waitUntil: "domcontentloaded" });
    await page.locator('button[aria-label="Eliminar General"]').click();
    await page.locator('[role="combobox"]').click();
    await page.getByRole("option", { name: "Polos" }).click();
    await page.locator('button:has-text("Mover y eliminar")').click();

    await expect(
      page.locator("text=Los productos se movieron, pero no se pudo eliminar la categoría"),
    ).toBeVisible({ timeout: 10000 });
    const cacheAfter = await page.evaluate((slug) => localStorage.getItem(`dizi_store_cache_${slug}`), dbStore.slug);
    expect(cacheAfter).toBeNull();
  });

  test("6. Tarjetas de producto sin 'GENERAL' cuando hay ≤1 categoría con productos (Nature y Lookbook)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });

    // Nature
    const natureStore = makePublicStore({
      slug: "zz-audit-f63-p6-nature",
      model: "nature",
      categories: [{ id: "cat-gen", name: "General", product_count: 2 }],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"]),
    });
    await setupPublicStoreMock(page, natureStore);
    await page.goto(`/t/${natureStore.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("text=Producto 1")).toBeVisible({ timeout: 20000 });
    await expect(page.locator("text=/^General$/i")).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/p6-tarjetas-sin-general-nature.png" });

    // Lookbook
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const lookbookStore = makePublicStore({
      slug: "zz-audit-f63-p6-lookbook",
      model: "lookbook",
      categories: [{ id: "cat-gen", name: "General", product_count: 2 }],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"]),
    });
    await setupPublicStoreMock(page, lookbookStore);
    await page.goto(`/t/${lookbookStore.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("text=Producto 1")).toBeVisible({ timeout: 20000 });
    await expect(page.locator("text=/^General$/i")).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/p6-tarjetas-sin-general-lookbook.png" });

    // Diagonal + Ficha (modal) del producto
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const diagonalStore = makePublicStore({
      slug: "zz-audit-f63-p6-diagonal",
      model: "diagonal",
      categories: [{ id: "cat-gen", name: "General", product_count: 2 }],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"]),
    });
    await setupPublicStoreMock(page, diagonalStore);
    await page.goto(`/t/${diagonalStore.slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("text=Producto 1")).toBeVisible({ timeout: 20000 });
    await expect(page.locator("text=/^General$/i")).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/p6-tarjetas-sin-general-diagonal.png" });

    // Abrir ficha (modal) del producto
    await page.locator("text=Producto 1").first().click();
    await expect(page.locator('[role="dialog"]')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[role="dialog"] >> text=/^General$/i')).not.toBeVisible();
    await expect(page.locator('[role="dialog"] >> text=/^Categoría$/i')).not.toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/p6-ficha-sin-general.png" });
  });

  test("8. Crear primera categoría propia cuando solo existe General con productos: ofrece mover y borrar; 'No, gracias' deja todo igual", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-p8",
      model: "bloom_general",
      categories: [{ id: "cat-gen", name: "General" }],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen"]),
    });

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
      if (url.includes("/rest/v1/categories") && method === "POST") {
        if ((page as any).__failCatCreateOnce) {
          (page as any).__failCatCreateOnce = false;
          return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Create cat error" }) });
        }
        const body = req.postDataJSON() as any;
        const row = Array.isArray(body) ? body[0] : body;
        const created = { id: "cat-polos", name: row.name, store_id: STORE_ID };
        dbStore.categories.push(created);
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(created) });
      }
      if (url.includes("/rest/v1/products") && method === "PATCH") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
      }
      if (url.includes("/rest/v1/categories") && method === "DELETE") {
        return route.fulfill({ status: 204, body: "" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos?tab=categorias", { waitUntil: "domcontentloaded" });
    await expect(page.locator('button:has-text("Cambiar nombre")').first()).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: "test-results/f63-capturas/p8-lista-categorias-cambiar-nombre.png" });

    // Caso fallo en upsertCategory: solo muestra error, sin éxito ni diálogo de mover General
    (page as any).__failCatCreateOnce = true;
    await page.locator('button:has-text("Nueva Categoría")').click();
    await page.locator("#cat-name").fill("Polos");
    await page.locator('button:has-text("Crear Categoría")').click();
    await expect(page.locator("text=No se pudo crear la categoría")).toBeVisible({ timeout: 10000 });
    await expect(page.locator("text=Categoría creada con éxito")).not.toBeVisible();
    await expect(page.locator("text=¿Mover tus 2 productos")).not.toBeVisible();

    // Crear categoría "Polos" con éxito
    await page.locator('button:has-text("Crear Categoría")').click();

    await expect(page.locator("text=¿Mover tus 2 productos de General a Polos?")).toBeVisible({
      timeout: 10000,
    });
    // Probar "No, gracias" deja General y sus 2 productos intactos
    await page.locator('button:has-text("No, gracias")').click();
    await expect(page.locator('button[aria-label="Eliminar General"]')).toBeVisible();
    await expect(page.locator("text=2 productos")).toBeVisible();
  });

  test("9. Diálogo 'Mover y eliminar': sin categoría preseleccionada y botón deshabilitado hasta elegir", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const session = makeAuthSession();
    const dbStore = makePublicStore({
      slug: "zz-audit-f63-p9",
      model: "bloom_general",
      categories: [
        { id: "cat-gen", name: "General" },
        { id: "cat-polos", name: "Polos" },
      ],
      products: makeProductsWithPhotos(["cat-gen", "cat-gen", "cat-gen"]),
    });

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
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
      }
      if (url.includes("/rest/v1/categories") && method === "DELETE") {
        return route.fulfill({ status: 204, body: "" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
    });

    await page.goto("/admin/productos?tab=categorias", { waitUntil: "domcontentloaded" });
    await page.locator('button[aria-label="Eliminar General"]').click();

    await expect(page.locator("text=¿A qué categoría muevo sus 3 productos?")).toBeVisible({ timeout: 10000 });
    const moveBtn = page.locator('button:has-text("Mover y eliminar")');
    await expect(moveBtn).toBeDisabled();
    await expect(page.locator("text=Selecciona categoría destino")).toBeVisible();
    await page.screenshot({ path: "test-results/f63-capturas/p9-dialogo-mover-eliminar.png" });

    // Elegir Polos -> habilita botón y ejecuta movimiento + borrado
    await page.locator('[role="combobox"]').click();
    await page.getByRole("option", { name: "Polos" }).click();
    await expect(moveBtn).toBeEnabled();
    await moveBtn.click();
    await expect(page.locator("text=Productos movidos y categoría eliminada")).toBeVisible({ timeout: 10000 });
  });
});
