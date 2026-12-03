import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const STORE_ID = "00000000-0000-4000-8000-00000000f611";
const USER_ID = "00000000-0000-4000-8000-00000000f610";
const MOCK_BANNER_URL = "https://placehold.co/1200x400/be185d/ffffff.png?text=BANNER+F61";
const CAPTURES_DIR = process.env.F61_CAPTURES_DIR || "";

function makeDbStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    slug: "zz-audit-f61",
    name: "zz-audit-f61 Tienda",
    phone: "999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "active",
    model: "bloom_general",
    niche: "moda",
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
    banner_image: MOCK_BANNER_URL,
    banners: [MOCK_BANNER_URL],
    banner_title: "Coleccion F61",
    banner_tagline: "Moda exclusiva",
    banner_bottom_tag: "Envios Peru",
    banner_style: "framed",
    active: true,
    is_published: true,
    owner_id: USER_ID,
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    whatsapp_clicks: 10,
    views: 40,
    show_featured: true,
    show_discount_pct: false,
    wholesale_enabled: false,
    promo_bar_enabled: false,
    promo_bar_text: "",
    promo_bar_action_type: "none",
    promo_bar_action_value: "",
    promo_bar_is_marquee: false,
    show_dizi_branding: false,
    estilo_anterior: false,
    onboarding_completed: true,
    categories: [
      { id: "cat-1", store_id: STORE_ID, name: "Catalogo", icon: "shirt" },
    ],
    products: [
      {
        id: "prod-1",
        store_id: STORE_ID,
        name: "Producto Demo F61",
        price: 120,
        original_price: 150,
        is_on_sale: true,
        category_id: "cat-1",
        image: "https://placehold.co/600x800/fce7f3/be185d.png?text=Prod",
        visible: true,
        sort_order: 1,
        created_at: "2026-11-01T00:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

function makeAuthSession(role: "store_owner" | "super_admin" = "store_owner") {
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: USER_ID,
    aud: "authenticated",
    role: "authenticated",
    email: role === "super_admin" ? "zz-audit-super@testdizi.com" : "zz-audit-f61@testdizi.com",
    app_metadata: { provider: "email", providers: ["email"], role },
    user_metadata: {},
    created_at: "2026-06-01T00:00:00.000Z",
  };
  return {
    access_token: "mock-access-token",
    refresh_token: "mock-refresh-token",
    expires_in: 36000,
    expires_at: now + 36000,
    token_type: "bearer",
    user,
  };
}

async function setupMockBackend(
  page: Page,
  options: {
    initialDbStore: Record<string, any>;
    role?: "store_owner" | "super_admin";
  },
) {
  let currentDbStore = structuredClone(options.initialDbStore);
  const patchLog: Array<Record<string, any>> = [];
  await page.clock.install({ time: new Date("2026-12-10T15:00:00.000Z") });
  const session = makeAuthSession(options.role ?? "store_owner");

  await page.addInitScript(
    ({ session }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      localStorage.removeItem("dizi-catalogos-v2");
      localStorage.removeItem("dizi_store_cache_" + "zz-audit-f61");
      localStorage.removeItem("dizi_store_cache_" + "zz-audit-f61-e9");
    },
    { session },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.includes("/auth/v1/user")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
    }
    if (url.includes("/auth/v1/token")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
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
    if (url.includes("/rest/v1/rpc/get_public_store")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ...currentDbStore,
          total_products_count: (currentDbStore.products || []).length,
        }),
      });
    }
    if (url.includes("/rest/v1/stores") && method === "GET") {
      const accept = req.headers()["accept"] || "";
      if (accept.includes("vnd.pgrst.object+json")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(currentDbStore) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([currentDbStore]) });
    }
    if (url.includes("/rest/v1/stores") && method === "PATCH") {
      const body = req.postDataJSON() as Record<string, any>;
      patchLog.push(body);
      currentDbStore = { ...currentDbStore, ...body, updated_at: new Date().toISOString() };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([currentDbStore]) });
    }
    if (url.includes("/rest/v1/products") && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(currentDbStore.products || []),
      });
    }
    if (url.includes("/rest/v1/categories") && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(currentDbStore.categories || []),
      });
    }
    if (url.includes("/rest/v1/rpc/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(null) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });

  return {
    patchLog,
    getDbStore: () => currentDbStore,
  };
}

test.describe("F61 — Diseño parte 2 (9 escenarios)", () => {
  test("E1 Bloom con letra sans: probar Nature/Bite y volver a Bloom conserva letra sans y tarjeta standard", async ({ page }) => {
    const { patchLog } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        model: "bloom_general",
        catalog_typography: "sans",
        card_style: "standard",
        banner_style: "framed",
      }),
    });

    await page.goto("/admin/diseno");
    await expect(page.getByText("Diseño del Catálogo")).toBeVisible();

    // Probar Nature Orgánico (estiloFijo: serif / curved / curved) y luego Bite Gastronómico
    await page.getByText("Nature Orgánico", { exact: true }).click();
    await page.getByText("Bite Gastronómico", { exact: true }).click();

    // Volver a Bloom Estándar Premium y guardar
    await page.getByText("Bloom Estándar Premium", { exact: true }).click();
    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();

    await expect.poll(() => patchLog.length).toBeGreaterThanOrEqual(1);
    const lastPatch = patchLog[patchLog.length - 1];
    expect(lastPatch.model).toBe("bloom_general");
    expect(lastPatch.catalog_typography).toBe("sans");
    expect(lastPatch.card_style).toBe("standard");
    expect(lastPatch.banner_style).toBe("framed");
  });

  test("E2 Preset aplicado en diseño con estilo fijo no cambia letra ni tarjeta guardadas", async ({ page }) => {
    const { patchLog } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        model: "nature",
        catalog_typography: "sans",
        card_style: "standard",
      }),
    });

    await page.goto("/admin/diseno");
    await expect(page.getByText("Diseño del Catálogo")).toBeVisible();

    // Ir a 2. Tema & Colores y aplicar un preset con serif/shadow/curved (ej. Lujo Clásico o Boutique)
    await page.getByRole("button", { name: /2\. Tema & Colores/i }).click();
    // Tocar el segundo preset disponible
    const presetButtons = page.locator("button").filter({ hasText: /Lujo|Clásico|Botánico|Editorial|Noche|Minimal/i });
    await presetButtons.first().click();

    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();
    await expect.poll(() => patchLog.length).toBeGreaterThanOrEqual(1);
    const lastPatch = patchLog[patchLog.length - 1];
    expect(lastPatch.catalog_typography).toBe("sans");
    expect(lastPatch.card_style).toBe("standard");
  });

  test("E3 Tienda sin fondo propio elige Diagonal → vista previa oscura y guarda oscuro", async ({ page }) => {
    const { patchLog } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        model: "grid",
        bg_color: null,
        is_dark: false,
      }),
    });

    await page.goto("/admin/diseno");
    await expect(page.getByText("Diseño del Catálogo")).toBeVisible();

    await page.getByText("Diagonal Dynamic", { exact: true }).click();

    // Abrir vista previa en móvil y verificar fondo oscuro (#0d1117 -> rgb(13, 17, 23))
    await page.getByRole("button", { name: /Vista previa/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.locator("[style*='rgb(13, 17, 23)'], [style*='#0d1117'], .dark").first()
    ).toBeVisible();
    await page.keyboard.press("Escape");

    // Guardar y comprobar que persiste oscuro
    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();
    await expect.poll(() => patchLog.length).toBeGreaterThanOrEqual(1);
    const lastPatch = patchLog[patchLog.length - 1];
    expect(lastPatch.model).toBe("diagonal");
    expect(lastPatch.bg_color).toBe("#0d1117");
    expect(lastPatch.is_dark).toBe(true);
  });

  test("E4 Tienda con fondo propio elige Diagonal → mantiene su fondo", async ({ page }) => {
    const { patchLog } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        model: "grid",
        bg_color: "#fffbeb",
        is_dark: false,
      }),
    });

    await page.goto("/admin/diseno");
    await expect(page.getByText("Diseño del Catálogo")).toBeVisible();

    await page.getByText("Diagonal Dynamic", { exact: true }).click();
    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();

    await expect.poll(() => patchLog.length).toBeGreaterThanOrEqual(1);
    const lastPatch = patchLog[patchLog.length - 1];
    expect(lastPatch.model).toBe("diagonal");
    expect(lastPatch.bg_color).toBe("#fffbeb");
    expect(lastPatch.is_dark).toBe(false);
  });

  test("E5 Tienda que ya usa Diagonal sin bg_color conserva su render actual en catálogo público", async ({ page }) => {
    await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        slug: "zz-audit-f61",
        model: "diagonal",
        bg_color: null,
        is_dark: null,
      }),
    });

    await page.goto("/t/zz-audit-f61");
    await expect(page.getByText("zz-audit-f61 Tienda").first()).toBeVisible();
    await expect(page.getByText("Producto Demo F61").first()).toBeVisible();
  });

  test("E6 Foto Completa en Grilla, cambia a Overlay y guarda → en BD queda photo_format null", async ({ page }) => {
    const { patchLog } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        model: "grid",
        photo_format: "contain",
      }),
    });

    await page.goto("/admin/diseno");
    await expect(page.getByText("Diseño del Catálogo")).toBeVisible();

    await page.getByText("Overlay Visual", { exact: true }).click();
    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();

    await expect.poll(() => patchLog.length).toBeGreaterThanOrEqual(1);
    const lastPatch = patchLog[patchLog.length - 1];
    expect(lastPatch.model).toBe("overlay");
    expect(lastPatch.photo_format).toBeNull();
  });

  test("E7 Destacados encendido y 0 ofertas → aparece aviso con enlace a Productos; con 1 oferta → no aparece", async ({ page }) => {
    // Parte 1: 0 ofertas
    await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        model: "bloom_general",
        show_featured: true,
        products: [
          {
            id: "prod-no-sale",
            store_id: STORE_ID,
            name: "Producto Sin Oferta",
            price: 80,
            is_on_sale: false,
            category_id: "cat-1",
            image: "https://placehold.co/600x800/fce7f3/be185d.png?text=SinOferta",
            visible: true,
            sort_order: 1,
            created_at: "2026-11-01T00:00:00.000Z",
          },
        ],
      }),
    });

    await page.goto("/admin/diseno");
    await page.getByRole("button", { name: /3\. Módulos/i }).click();
    const notice = page.getByTestId("featured-no-offers-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Marca productos en oferta para que aparezcan aquí.");
    await expect(notice.locator('a[href="/admin/productos"]')).toBeVisible();

    // Parte 2: con 1 oferta → no aparece
    await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        model: "bloom_general",
        show_featured: true,
      }),
    });
    await page.goto("/admin/diseno");
    await page.getByRole("button", { name: /3\. Módulos/i }).click();
    await expect(page.getByText("Mostrar sección de destacados al inicio")).toBeVisible();
    await expect(page.getByTestId("featured-no-offers-notice")).toHaveCount(0);
  });

  test("E8 Columna estilo_anterior: true conserva tipografía guardada; false aplica estiloFijo", async ({ page }) => {
    // Tienda con estilo_anterior: true conserva tipografía 'modern' en Nature
    await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        slug: "zz-audit-f61",
        model: "nature",
        catalog_typography: "modern",
        estilo_anterior: true,
      }),
    });
    await page.goto("/t/zz-audit-f61");
    await expect(page.locator(".typography-modern").first()).toBeVisible();

    // Tienda nueva (estilo_anterior: false) aplica estiloFijo ('serif') de Nature
    await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        slug: "zz-audit-f61",
        model: "nature",
        catalog_typography: "modern",
        estilo_anterior: false,
      }),
    });
    await page.goto("/t/zz-audit-f61");
    await expect(page.locator(".typography-serif").first()).toBeVisible();
  });

  test("E9 Super cambia estilo_anterior de tienda zz- en /super/tiendas → catálogo cambia y al devolver vuelve", async ({ page }) => {
    const { patchLog } = await setupMockBackend(page, {
      role: "super_admin",
      initialDbStore: makeDbStore({
        slug: "zz-audit-f61-e9",
        name: "zz-audit-f61-e9 Store",
        model: "nature",
        catalog_typography: "modern",
        estilo_anterior: false,
      }),
    });

    // 1. Verificar estilo inicial en catálogo (estilo_anterior: false -> typography-serif)
    await page.goto("/t/zz-audit-f61-e9");
    await expect(page.locator(".typography-serif").first()).toBeVisible();

    // 2. Super activa estilo_anterior en /super/tiendas
    await page.goto("/super/tiendas");
    await expect(page.getByText("zz-audit-f61-e9 Store").filter({ visible: true }).first()).toBeVisible();
    await page.getByRole("button", { name: /Gestionar Tienda/i }).first().click();

    const toggle = page.getByTestId("toggle-estilo-anterior");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();

    await expect.poll(() => patchLog.length).toBe(1);
    expect(patchLog[0]).toEqual({ estilo_anterior: true });
    await expect(toggle).toHaveAttribute("aria-checked", "true");

    // 3. Catálogo ahora cambia a estilo anterior (typography-modern)
    await page.goto("/t/zz-audit-f61-e9");
    await expect(page.locator(".typography-modern").first()).toBeVisible();

    // 4. Super lo devuelve a false
    await page.goto("/super/tiendas");
    await page.getByRole("button", { name: /Gestionar Tienda/i }).first().click();
    await expect(page.getByTestId("toggle-estilo-anterior")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("toggle-estilo-anterior").click();

    await expect.poll(() => patchLog.length).toBe(2);
    expect(patchLog[1]).toEqual({ estilo_anterior: false });

    // 5. Catálogo vuelve a typography-serif
    await page.goto("/t/zz-audit-f61-e9");
    await expect(page.locator(".typography-serif").first()).toBeVisible();
  });

  test("E10 Caché vieja sin estiloAnterior en onfeet NO se pinta: primera pintura ya es estilo anterior (captura 100 ms)", async ({ page }) => {
    const oldCachedOnfeet = {
      store: {
        id: STORE_ID,
        slug: "onfeet",
        name: "ONFEET",
        phone: "999888777",
        countryCode: "51",
        countryIso: "PE",
        model: "bloom",
        niche: "moda",
        plan: "pro",
        active: true,
        isPublished: true,
        brandColor: "#047857",
        bgColor: "#ffffff",
        textColor: "#1e293b",
        cardBg: "#ffffff",
        accentColor: "#d1fae5",
        catalogTypography: "sans",
        cardStyle: "standard",
        bannerImage: MOCK_BANNER_URL,
        bannerTitle: "Distribuidores autorizados de Crocs",
        bannerTagline: "CALZADO URBANO Y EXCLUSIVO",
        bannerBottomTag: "ENVÍOS A TODO EL PAÍS",
        categories: [{ id: "cat-1", name: "Calzado", productCount: 1 }],
        products: [
          {
            id: "prod-1",
            name: "Yeezy foam runner onyx",
            price: 99,
            originalPrice: 129,
            isOnSale: true,
            categoryId: "cat-1",
            image: "https://placehold.co/600x600/047857/ffffff.png?text=OnFeet",
            visible: true,
          },
        ],
        // Intencionalmente SIN estiloAnterior (copia vieja antes de F61)
      },
      timestamp: Date.now(),
    };

    const freshDbOnfeet = makeDbStore({
      slug: "onfeet",
      name: "ONFEET",
      model: "bloom",
      niche: "moda",
      brand_color: "#047857",
      banner_title: "Distribuidores autorizados de Crocs",
      banner_tagline: "CALZADO URBANO Y EXCLUSIVO",
      banner_bottom_tag: "ENVÍOS A TODO EL PAÍS",
      estilo_anterior: true,
    });

    await page.addInitScript((cached) => {
      localStorage.setItem("dizi_store_cache_onfeet", JSON.stringify(cached));
      sessionStorage.setItem("dizi_store_cache_onfeet", JSON.stringify(cached));
    }, oldCachedOnfeet);

    let rpcServed = false;
    await page.route(`https://${SUPA_HOST}/**`, async (route) => {
      const url = route.request().url();
      if (url.includes("/rest/v1/rpc/get_public_store")) {
        // Pequeña latencia de red (250 ms) para comprobar que a los 100 ms NO pintó la copia vieja
        await new Promise((r) => setTimeout(r, 250));
        rpcServed = true;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ...freshDbOnfeet,
            total_products_count: 1,
          }),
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
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(null) });
    });

    const navPromise = page.goto("/t/onfeet", { waitUntil: "commit" });
    await navPromise;

    // A los 100 ms (mientras RPC aún está en vuelo): NO debe haber pintado el texto overlay del estilo nuevo
    await page.waitForTimeout(100);
    await expect(page.getByText("CALZADO URBANO Y EXCLUSIVO")).toHaveCount(0);
    if (CAPTURES_DIR) {
      fs.mkdirSync(CAPTURES_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(CAPTURES_DIR, "e10-onfeet-cache-vieja-100ms.png"),
        animations: "disabled",
      });
    }

    // Al llegar el dato fresco, se pinta ONFEET en estilo anterior (sin overlay de texto)
    await expect.poll(() => rpcServed).toBe(true);
    await expect(page.getByText("ONFEET").first()).toBeVisible();
    await expect(page.getByText("CALZADO URBANO Y EXCLUSIVO")).toHaveCount(0);

    // Y la caché ya queda actualizada con estiloAnterior: true
    const updatedCache = await page.evaluate(() => {
      const raw = localStorage.getItem("dizi_store_cache_onfeet");
      return raw ? JSON.parse(raw) : null;
    });
    expect(updatedCache?.store?.estiloAnterior).toBe(true);
  });

  test("E11 Caso diazplayplus (Diagonal con bg_color vacío): cambiar solo otro ajuste y guardar NO modifica bg_color/text_color/card_bg/accent_color/is_dark", async ({ page }) => {
    const { patchLog } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        slug: "zz-audit-f61-diaz",
        name: "zz-audit-f61-diaz",
        model: "diagonal",
        plan: "semilla",
        bg_color: null,
        text_color: null,
        card_bg: null,
        accent_color: null,
        is_dark: null,
        show_discount_pct: false,
      }),
    });

    await page.goto("/admin/diseno");
    await expect(page.getByText("Diseño del Catálogo")).toBeVisible();

    // Ir a 3. Módulos y cambiar solo "Mostrar % de descuento en mis ofertas" (sin tocar diseño ni colores)
    await page.getByRole("button", { name: /3\. Módulos/i }).click();
    const discountRow = page.locator("div").filter({ hasText: "Mostrar % de descuento en mis ofertas" });
    await discountRow.locator('input[type="checkbox"]').first().click({ force: true });

    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();
    await expect.poll(() => patchLog.length).toBeGreaterThanOrEqual(1);

    const lastPatch = patchLog[patchLog.length - 1];
    expect(lastPatch.model).toBe("diagonal");
    expect(lastPatch.show_discount_pct).toBe(true);
    // Ninguna de las 5 columnas de color/oscuro se modificó ni sobrescribió
    expect(lastPatch.bg_color).toBeUndefined();
    expect(lastPatch.text_color).toBeUndefined();
    expect(lastPatch.card_bg).toBeUndefined();
    expect(lastPatch.accent_color).toBeUndefined();
    expect(lastPatch.is_dark).toBeUndefined();
  });

  test("E12 Caso diazplayplus (Diagonal con colores vacíos): selectores inician oscuros; cambiar solo acento y guardar mantiene bg_color/text_color/card_bg oscuros", async ({ page }) => {
    const { patchLog } = await setupMockBackend(page, {
      initialDbStore: makeDbStore({
        slug: "zz-audit-f61-diaz-e12",
        name: "zz-audit-f61-diaz-e12",
        model: "diagonal",
        plan: "semilla",
        bg_color: null,
        text_color: null,
        card_bg: null,
        accent_color: null,
        is_dark: null,
      }),
    });

    await page.goto("/admin/diseno");
    await expect(page.getByText("Diseño del Catálogo")).toBeVisible();

    // Ir a 2. Tema & Colores y verificar que los 4 selectores muestran los colores oscuros reales de Diagonal
    await page.getByRole("button", { name: /2\. Tema & Colores/i }).click();
    await expect(page.getByText("#0d1117", { exact: false }).first()).toBeVisible();

    const cardBgInput = page.locator("div").filter({ hasText: /^Fondo de Tarjeta$/ }).locator('input[type="color"]').first();
    const textColorInput = page.locator("div").filter({ hasText: /^Color de Texto$/ }).locator('input[type="color"]').first();
    const accentColorInput = page.locator("div").filter({ hasText: /^Color de Acento$/ }).locator('input[type="color"]').first();

    await expect(cardBgInput).toHaveValue("#1c2128");
    await expect(textColorInput).toHaveValue("#f4f4f5");
    await expect(accentColorInput).toHaveValue("#21262d");

    // Cambiar SOLO el color de acento y guardar
    await accentColorInput.fill("#3b82f6");
    await page.getByRole("button", { name: /Guardar cambios/i }).first().click();

    await expect.poll(() => patchLog.length).toBeGreaterThanOrEqual(1);
    const lastPatch = patchLog[patchLog.length - 1];
    expect(lastPatch.accent_color).toBe("#3b82f6");
    expect(lastPatch.bg_color).toBe("#0d1117");
    expect(lastPatch.text_color).toBe("#f4f4f5");
    expect(lastPatch.card_bg).toBe("#1c2128");
    expect(lastPatch.is_dark).toBe(true);
  });
});
