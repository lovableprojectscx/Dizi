import { test, expect, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f680";
const STORE_ID = "00000000-0000-4000-8000-00000000f681";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f68";

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f68@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F68" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f68",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f68@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F68" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeBaseAdminStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f68",
    name: "Tienda Audit F68",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "active",
    model: "grid",
    niche: "moda",
    brand_color: "#be185d",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#fce7f3",
    border_radius: "12px",
    img_shape: "rounded",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: null,
    banners: [],
    banner_title: "Colección F68",
    banner_tagline: "Moda para ti",
    banner_bottom_tag: "Envíos a todo el Perú",
    banner_style: "framed",
    active: true,
    is_published: true,
    created_at: "2026-09-15T15:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    whatsapp_clicks: 12,
    views: 45,
    show_featured: true,
    show_discount_pct: false,
    wholesale_enabled: false,
    promo_bar_enabled: false,
    promo_bar_text: "",
    promo_bar_action_type: "none",
    promo_bar_action_value: "",
    promo_bar_is_marquee: false,
    show_dizi_branding: false,
    onboarding_completed: true,
    libro_reclamaciones_activo: false,
    empresa_ruc: null,
    empresa_razon_social: null,
    empresa_direccion: null,
    main_seller_name: "Ana Principal",
    main_seller_active: true,
    sellers: [],
    categories: [
      { id: "cat-v", store_id: STORE_ID, name: "Vestidos", icon: "shirt", sort_order: 0 },
      { id: "cat-z", store_id: STORE_ID, name: "Zapatos", icon: "footprints", sort_order: 1 },
    ],
    products: [
      {
        id: "prod-v1",
        store_id: STORE_ID,
        name: "Vestido Uno",
        price: 110,
        original_price: null,
        is_on_sale: false,
        category_id: "cat-v",
        image: "/images/mockups/boutique.png",
        card_image_ext: "png",
        visible: true,
        is_sample: false,
        sort_order: 0,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-11-01T00:00:00.000Z",
        version: 1,
      },
      {
        id: "prod-z1",
        store_id: STORE_ID,
        name: "Zapato Uno",
        price: 150,
        original_price: null,
        is_on_sale: false,
        category_id: "cat-z",
        image: "/images/mockups/luxury.png",
        card_image_ext: "png",
        visible: true,
        is_sample: false,
        sort_order: 10,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-11-02T00:00:00.000Z",
        version: 1,
      },
      {
        id: "prod-v2",
        store_id: STORE_ID,
        name: "Vestido Dos",
        price: 130,
        original_price: null,
        is_on_sale: false,
        category_id: "cat-v",
        image: "/images/mockups/eco.png",
        card_image_ext: "png",
        visible: true,
        is_sample: false,
        sort_order: 20,
        variations: [],
        wholesale_tiers: [],
        created_at: "2026-11-03T00:00:00.000Z",
        version: 1,
      },
    ],
    ...overrides,
  };
}

interface MockAdminOptions {
  storeOverrides?: Record<string, any>;
  appConfig?: { pausa_activa: boolean; pausa_desde: string | null; semilla_fin: string | null };
  reclamacionesHandler?: (route: Route, method: string) => Promise<void>;
  onStorePatch?: (body: any) => void;
  onProductSortPatch?: (url: string, body: any) => void;
}

async function setupAdminMocks(page: Page, opts: MockAdminOptions = {}) {
  const session = makeAuthSession();
  const storeData = makeBaseAdminStore(opts.storeOverrides);
  const appConfig = opts.appConfig ?? {
    pausa_activa: false,
    pausa_desde: null,
    semilla_fin: "2026-12-25T23:59:59-05:00",
  };

  await page.addInitScript(
    ({ sess, host, storeId }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_semilla_notice_dismissed_v1", "1");
      const todayLima = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(
        new Date(),
      );
      localStorage.setItem(`dizi_bono_navideno_seen_${storeId}`, todayLima);
    },
    { sess: session, host: SUPA_HOST, storeId: storeData.id },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes("/auth/v1/user")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session.user),
      });
    }
    if (url.includes("/auth/v1/token")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session),
      });
    }
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: appConfig.pausa_activa },
          { key: "pausa_desde", value: appConfig.pausa_desde },
          { key: "semilla_fin", value: appConfig.semilla_fin },
        ]),
      });
    }
    if (url.includes("/rest/v1/rpc/get_server_time")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(new Date().toISOString()),
      });
    }
    if (url.includes("/rest/v1/reclamaciones")) {
      if (opts.reclamacionesHandler) {
        return opts.reclamacionesHandler(route, method);
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    if (url.includes("/rest/v1/stores") && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeData]),
      });
    }
    if (url.includes("/rest/v1/stores") && (method === "PATCH" || method === "PUT")) {
      const body = route.request().postDataJSON();
      opts.onStorePatch?.(body);
      Object.assign(storeData, body);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeData]),
      });
    }
    if (url.includes("/rest/v1/products") && method === "PATCH") {
      const body = route.request().postDataJSON();
      opts.onProductSortPatch?.(url, body);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }
    if (url.includes("/rest/v1/products") && method === "POST") {
      const body = route.request().postDataJSON();
      const created = {
        ...body,
        id: `prod-new-${Date.now()}`,
        created_at: new Date().toISOString(),
        version: 1,
      };
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
    }
    if (url.includes("/storage/v1/object/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ Key: "images/mock/photo.webp" }),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

test.describe("F68 · Arreglos rápidos (movil-android 375 px)", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("F68-1: Subir/Bajar producto con filtro de categoría mueve el producto correcto sin mover otras categorías", async ({
    page,
  }) => {
    await setupAdminMocks(page);
    await page.goto("/admin/productos");

    const mobileList = page.locator("div.md\\:hidden");
    await expect(mobileList.getByText("Vestido Uno")).toBeVisible();
    await expect(mobileList.getByText("Zapato Uno")).toBeVisible();
    await expect(mobileList.getByText("Vestido Dos")).toBeVisible();

    // Filtrar por categoría "Vestidos" (Radix Select)
    const catTrigger = page.getByRole("combobox").first();
    await catTrigger.click();
    await page.getByRole("option", { name: /Vestidos/ }).click();

    // Solo se ven Vestido Uno y Vestido Dos
    await expect(mobileList.getByText("Vestido Uno")).toBeVisible();
    await expect(mobileList.getByText("Vestido Dos")).toBeVisible();
    await expect(mobileList.getByText("Zapato Uno")).toHaveCount(0);

    // Pulsar "Bajar" en la primera tarjeta visible (Vestido Uno)
    const bajarBtns = mobileList.locator('button[title="Bajar"]');
    await expect(bajarBtns).toHaveCount(2);
    // El segundo (último filtrado) debe estar deshabilitado
    await expect(bajarBtns.nth(1)).toBeDisabled();
    await bajarBtns.nth(0).click();

    // Quitar filtro ("Todas las categorías") y comprobar que Vestido Dos ahora está antes que Vestido Uno
    // y Zapato Uno siguió en el medio (índice 1) sin haberse movido
    await catTrigger.click();
    await page.getByRole("option", { name: /Todas las categorías/ }).click();
    await expect(mobileList.getByText("Zapato Uno")).toBeVisible();

    const mobileCardsText = await page.locator("div.md\\:hidden > div").allInnerTexts();
    const order = mobileCardsText
      .map((t) => {
        if (t.includes("Vestido Dos")) return "Vestido Dos";
        if (t.includes("Zapato Uno")) return "Zapato Uno";
        if (t.includes("Vestido Uno")) return "Vestido Uno";
        return null;
      })
      .filter(Boolean);

    expect(order).toEqual(["Vestido Dos", "Zapato Uno", "Vestido Uno"]);
  });

  test("F68-2: Libro de Reclamaciones muestra error con Reintentar y bloquea Resuelto sin respuesta", async ({
    page,
  }) => {
    ensureCapturasDir();
    let failLoad = true;
    let updateCalls = 0;

    const sampleReclamacion = {
      id: "rec-f68-1",
      tenant_id: STORE_ID,
      numero_correlativo: 12,
      fecha: new Date(Date.now() - 2 * 86400000).toISOString(),
      consumidor_nombre: "María Quispe",
      consumidor_tipo_doc: "DNI",
      consumidor_num_doc: "45678912",
      consumidor_domicilio: "Av. Arequipa 450",
      consumidor_telefono: "987654321",
      consumidor_email: "maria@example.com",
      es_menor_edad: false,
      tutor_nombre: null,
      tutor_num_doc: null,
      tipo: "reclamo",
      bien_descripcion: "Vestido talla M",
      bien_monto: 120,
      descripcion: "Llegó con costura suelta.",
      pedido_consumidor: "Cambio por prenda nueva.",
      estado: "pendiente",
      respuesta_proveedor: null,
      fecha_respuesta: null,
    };

    await setupAdminMocks(page, {
      storeOverrides: { libro_reclamaciones_activo: true },
      reclamacionesHandler: async (route, method) => {
        if (method === "GET") {
          if (failLoad) {
            return route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ message: "Internal Server Error" }),
            });
          }
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([sampleReclamacion]),
          });
        }
        updateCalls += 1;
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      },
    });

    await page.goto("/admin/reclamaciones");

    // 1) Error de carga visible con Reintentar y SIN "No hay reclamaciones"
    const errorBox = page.getByTestId("reclamaciones-load-error");
    await expect(errorBox).toBeVisible();
    await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(page.getByText(/No hay reclamaciones/i)).toHaveCount(0);

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "f68-2a-reclamaciones-error-375.png"),
      fullPage: true,
    });

    // 2) Reintentar -> carga la reclamación real
    failLoad = false;
    await page.getByRole("button", { name: "Reintentar" }).click();
    await expect(page.getByText("María Quispe")).toBeVisible();

    // 3) Abrir detalle, elegir "Resuelto" sin respuesta y pulsar "Guardar" -> bloquea
    await page.getByText("María Quispe").click();
    await page.getByRole("button", { name: "Resuelto", exact: true }).click();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: /Escribe una respuesta al consumidor/i }),
    ).toBeVisible();
    expect(updateCalls).toBe(0);

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "f68-2b-reclamaciones-resuelto-sin-respuesta-375.png"),
      fullPage: true,
    });
  });

  test("F68-3: Configuración no permite activar Libro de Reclamaciones con RUC, Razón Social o Dirección vacíos", async ({
    page,
  }) => {
    ensureCapturasDir();
    let patchCalls = 0;

    await setupAdminMocks(page, {
      storeOverrides: {
        libro_reclamaciones_activo: false,
        empresa_ruc: null,
        empresa_razon_social: null,
        empresa_direccion: null,
      },
      onStorePatch: () => {
        patchCalls += 1;
      },
    });

    await page.goto("/admin/configuracion");
    await expect(page.getByText("Libro de Reclamaciones Virtual")).toBeVisible();

    // Activar el switch de Libro de Reclamaciones (el que está junto a "Libro de Reclamaciones Virtual")
    const libroSwitch = page
      .locator("div", { hasText: /Libro de Reclamaciones Virtual/ })
      .locator('button[role="switch"]')
      .last();
    await libroSwitch.scrollIntoViewIfNeeded();
    await libroSwitch.click();

    await expect(page.getByText("Datos Legales de tu Empresa")).toBeVisible();

    // Intentar guardar con los 3 campos vacíos
    const saveBtn = page.getByRole("button", { name: /Guardar Cambios/i });
    await saveBtn.scrollIntoViewIfNeeded();
    await saveBtn.click();

    // Debe mostrar los 3 mensajes de error inline y NO enviar PATCH a Supabase
    await expect(page.getByText("Ingresa el RUC de tu empresa (11 dígitos).")).toBeVisible();
    await expect(page.getByText("Ingresa la Razón Social o nombre legal.")).toBeVisible();
    await expect(page.getByText("Ingresa la Dirección Fiscal o del establecimiento.")).toBeVisible();
    expect(patchCalls).toBe(0);

    await page.getByText("Datos Legales de tu Empresa").scrollIntoViewIfNeeded();
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "f68-3-configuracion-libro-vacio-375.png"),
      fullPage: false,
    });
  });

  test("F68-4: Vendedores formatea teléfonos sin doble +51 (con 51, sin 51 y extranjero)", async ({
    page,
  }) => {
    ensureCapturasDir();
    await setupAdminMocks(page, {
      storeOverrides: {
        phone: "51999888777",
        country_code: "51",
        country_iso: "PE",
        sellers: [
          {
            id: "sel-pe-sin51",
            name: "Lucía Sin Prefijo",
            phone: "988777666",
            countryIso: "PE",
            active: true,
          },
          {
            id: "sel-co",
            name: "Camila Colombia",
            phone: "573012345678",
            countryIso: "CO",
            active: true,
          },
        ],
      },
    });

    await page.goto("/admin/vendedores");

    const mainPhone = page.getByTestId("main-seller-phone");
    await expect(mainPhone).toHaveText("+51 999 888 777");

    const peSin51 = page.getByTestId("seller-phone-sel-pe-sin51");
    await expect(peSin51).toHaveText("+51 988 777 666");

    const coPhone = page.getByTestId("seller-phone-sel-co");
    await expect(coPhone).toHaveText("+57 301 2345678");

    // Nunca debe existir doble prefijo "+51 +51" en toda la página
    await expect(page.locator("body")).not.toContainText("+51 +51");

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "f68-4-vendedores-telefonos-375.png"),
      fullPage: true,
    });
  });

  test("F68-5: Ayuda se abre dentro del panel con barra inferior y botón Volver al panel", async ({
    page,
  }) => {
    ensureCapturasDir();
    await setupAdminMocks(page);

    await page.goto("/admin/dashboard");
    await expect(page.getByRole("button", { name: /Más/i })).toBeVisible();

    // Abrir menú Más y entrar a Centro de Ayuda
    await page.getByRole("button", { name: /Más/i }).click();
    await page.getByRole("link", { name: /Centro de Ayuda/i }).click();

    await expect(page).toHaveURL(/\/admin\/ayuda/);
    await expect(page.getByRole("heading", { name: "Centro de Ayuda" })).toBeVisible();

    // Debe conservar la barra inferior móvil del panel y el botón claro "Volver al panel"
    const volverBtn = page.getByRole("link", { name: /Volver al panel/i });
    await expect(volverBtn).toBeVisible();
    await expect(page.locator("nav").getByRole("link", { name: /Inicio/i })).toBeVisible();

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "f68-5-ayuda-panel-375.png"),
      fullPage: false,
    });

    // Tocar "Volver al panel" regresa a /admin/dashboard
    await volverBtn.click();
    await expect(page).toHaveURL(/\/admin\/dashboard/);
  });

  test("F68-6: invitaya (Magazine) y tienda mock Magazine no cortan el botón + a 375 px", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    ensureCapturasDir();

    // 1) Captura ANTES en producción (solo lectura) y capturar payload real de get_public_store
    let invitayaPayload: any = null;
    const onResponse = async (res: any) => {
      if (res.url().includes("get_public_store") && res.status() === 200) {
        try {
          invitayaPayload = await res.json();
        } catch {
          // ignore
        }
      }
    };
    page.on("response", onResponse);

    await page.goto("https://dizi.idenza.site/t/invitaya", { waitUntil: "networkidle" });
    await expect(page.locator("article").first()).toBeVisible({ timeout: 15_000 });
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "f68-6a-invitaya-antes-375.png"),
      fullPage: false,
    });
    page.off("response", onResponse);

    // 2) Captura DESPUÉS en build local con el payload real de invitaya (solo lectura)
    if (invitayaPayload) {
      await page.route(`https://${SUPA_HOST}/rest/v1/rpc/get_public_store*`, async (route) => {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(invitayaPayload),
        });
      });
      await page.route(`https://${SUPA_HOST}/rest/v1/rpc/increment_store_views*`, async (route) => {
        return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      });

      await page.goto("/t/invitaya", { waitUntil: "networkidle" });
      const firstCard = page.locator("article").first();
      await expect(firstCard).toBeVisible({ timeout: 15_000 });

      const addBtn = firstCard.getByRole("button", { name: "Agregar al carrito" });
      await expect(addBtn).toBeVisible();

      const cardBox = await firstCard.boundingBox();
      const btnBox = await addBtn.boundingBox();
      expect(cardBox).not.toBeNull();
      expect(btnBox).not.toBeNull();
      // El botón "+" debe quedar completamente dentro de la tarjeta y del viewport 375 px
      expect(btnBox!.x + btnBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1);
      expect(btnBox!.x + btnBox!.width).toBeLessThanOrEqual(375);

      await page.screenshot({
        path: path.join(CAPTURAS_DIR, "f68-6b-invitaya-despues-375.png"),
        fullPage: false,
      });
    }

    // 3) Tienda mock Magazine con nombre largo a 375 px
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.route(`https://${SUPA_HOST}/rest/v1/rpc/get_public_store*`, async (route) => {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "00000000-0000-4000-8000-00000000f686",
          slug: "zz-audit-f68-magazine",
          name: "Invita Mock Magazine",
          phone: "51999888777",
          country_code: "51",
          country_iso: "PE",
          plan: "pro",
          model: "magazine",
          niche: "eventos",
          brand_color: "#111827",
          bg_color: "#ffffff",
          text_color: "#111827",
          card_bg: "#f8fafc",
          accent_color: "#e2e8f0",
          active: true,
          is_published: true,
          access_state: "activa",
          categories: [{ id: "c1", name: "Invitaciones", sort_order: 0 }],
          products: [
            {
              id: "pm-1",
              name: "GRADUACIÓN ESPECIAL",
              price: 3,
              category_id: "c1",
              image: "/images/mockups/boutique.png",
              visible: true,
              sort_order: 0,
              variations: [],
            },
            {
              id: "pm-2",
              name: "QUINCEAÑERO DELUXE",
              price: 5,
              category_id: "c1",
              image: "/images/mockups/luxury.png",
              visible: true,
              sort_order: 1,
              variations: [],
            },
            {
              id: "pm-3",
              name: "BAUTIZO CLÁSICO",
              price: 4,
              category_id: "c1",
              image: "/images/mockups/eco.png",
              visible: true,
              sort_order: 2,
              variations: [],
            },
          ],
          total_products: 3,
        }),
      });
    });
    await page.route(`https://${SUPA_HOST}/rest/v1/rpc/increment_store_views*`, async (route) => {
      return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
    });

    await page.goto("/t/zz-audit-f68-magazine", { waitUntil: "networkidle" });
    const mockCard = page.locator("article").first();
    await expect(mockCard).toBeVisible();
    const mockAddBtn = mockCard.getByRole("button", { name: "Agregar al carrito" });
    await expect(mockAddBtn).toBeVisible();

    const mockCardBox = await mockCard.boundingBox();
    const mockBtnBox = await mockAddBtn.boundingBox();
    expect(mockBtnBox!.x + mockBtnBox!.width).toBeLessThanOrEqual(mockCardBox!.x + mockCardBox!.width + 1);
    expect(mockBtnBox!.x + mockBtnBox!.width).toBeLessThanOrEqual(375);

    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "f68-6c-mock-magazine-despues-375.png"),
      fullPage: false,
    });
  });

  test("F68-8: aria-label móvil en productos y límite real en /admin/plan en pausa", async ({
    page,
  }) => {
    await setupAdminMocks(page, {
      storeOverrides: {
        slug: "mock-pausa-f68",
        plan: "pro",
        plan_expires_at: "2026-10-01T00:00:00.000Z",
        subscription_status: "active",
        products: [
          {
            id: "prod-p1",
            store_id: STORE_ID,
            name: "Producto Único",
            price: 50,
            original_price: null,
            is_on_sale: false,
            category_id: "cat-v",
            image: "/images/mockups/boutique.png",
            card_image_ext: "png",
            visible: true,
            is_sample: false,
            sort_order: 0,
            variations: [],
            wholesale_tiers: [],
            created_at: "2026-11-01T00:00:00.000Z",
            version: 1,
          },
        ],
      },
      appConfig: {
        pausa_activa: true,
        pausa_desde: "2026-09-01T00:00:00.000Z",
        semilla_fin: "2026-12-25T23:59:59-05:00",
      },
    });

    // 1) Botones editar y eliminar en móvil tienen aria-label accesible
    await page.goto("/admin/productos");
    const mobileList = page.locator("div.md\\:hidden");
    await expect(mobileList.getByText("Producto Único")).toBeVisible();
    await expect(mobileList.getByRole("button", { name: "Editar producto" })).toBeVisible();
    await expect(mobileList.getByRole("button", { name: "Eliminar producto" })).toBeVisible();

    // 2) En /admin/plan con tienda en pausa, Uso de productos refleja límite real (0 en pausa, no 300)
    await page.goto("/admin/plan");
    const usage = page.getByTestId("plan-product-usage");
    await expect(usage).toBeVisible();
    await expect(usage).toContainText("1 / 0");
    await expect(usage).not.toContainText("300");
  });
});
