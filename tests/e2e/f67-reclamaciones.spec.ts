import { test, expect, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f674";
const STORE_ID = "00000000-0000-4000-8000-00000000f675";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f67-reclamaciones";

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f67r@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67 Reclamaciones" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67r",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67r@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F67 Reclamaciones" },
      created_at: "2026-06-01T00:00:00.000Z",
    },
  };
}

function makeBaseStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67r",
    name: "Tienda Demo Reclamaciones",
    phone: "51900000099",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "active",
    model: "grid",
    niche: "moda",
    brand_color: "#4f46e5",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#e0e7ff",
    border_radius: "12px",
    img_shape: "rounded",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: null,
    banners: [],
    banner_title: "",
    banner_tagline: "",
    banner_bottom_tag: "",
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
    libro_reclamaciones_activo: true,
    empresa_ruc: "20600000001",
    empresa_razon_social: "TIENDA DEMO RECLAMACIONES S.A.C.",
    empresa_direccion: "Av. Ejemplo 100, Lima",
    main_seller_name: "Ana Demo",
    main_seller_active: true,
    sellers: [],
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "General", icon: "tag", sort_order: 0 }],
    products: [],
    ...overrides,
  };
}

// Solo datos falsos (0 datos reales)
const MOCK_RECLAMACIONES = [
  {
    id: "rec-demo-1",
    tenant_id: STORE_ID,
    numero_correlativo: 14,
    // 31 dic 2025 23:30 Lima (= 1 ene 2026 04:30 UTC) -> debe mostrar N° 0014-2025
    fecha: "2026-01-01T04:30:00.000Z",
    consumidor_nombre: "Usuario Demo Uno",
    consumidor_tipo_doc: "DNI",
    consumidor_num_doc: "00000001",
    consumidor_domicilio: "Calle Demo 100, Lima",
    consumidor_telefono: "900000001",
    consumidor_email: "demo1@testdizi.com",
    es_menor_edad: false,
    tutor_nombre: null,
    tutor_num_doc: null,
    tipo: "reclamo",
    bien_descripcion: "Prenda demo talla M",
    bien_monto: 129.9,
    descripcion: "El pedido llegó con un día de retraso respecto a lo coordinado.",
    pedido_consumidor: "Confirmación de cambio o nota de crédito.",
    estado: "pendiente",
    respuesta_proveedor: null,
    fecha_respuesta: null,
  },
  {
    id: "rec-demo-2",
    tenant_id: STORE_ID,
    numero_correlativo: 15,
    fecha: new Date(Date.now() - 3 * 86400000).toISOString(),
    consumidor_nombre: "Usuario Demo Dos",
    consumidor_tipo_doc: "DNI",
    consumidor_num_doc: "00000002",
    consumidor_domicilio: "Av. Prueba 200, Lima",
    consumidor_telefono: "900000002",
    consumidor_email: "demo2@testdizi.com",
    es_menor_edad: false,
    tutor_nombre: null,
    tutor_num_doc: null,
    tipo: "queja",
    bien_descripcion: "Atención en consulta",
    bien_monto: null,
    descripcion: "Demora en la respuesta por WhatsApp.",
    pedido_consumidor: "Mejorar tiempos de respuesta.",
    estado: "resuelto",
    respuesta_proveedor: "Se coordinó solución con el cliente y se confirmó conformidad.",
    fecha_respuesta: new Date(Date.now() - 1 * 86400000).toISOString(),
  },
];

interface MockOpts {
  storeOverrides?: Record<string, any>;
  reclamacionesHandler?: (route: Route, method: string) => Promise<void>;
}

async function setupAdminMocks(page: Page, opts: MockOpts = {}) {
  const session = makeAuthSession();
  const storeData = makeBaseStore(opts.storeOverrides);

  await page.addInitScript(
    ({ sess, host }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_semilla_notice_dismissed_v1", "1");
    },
    { sess: session, host: SUPA_HOST },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();
    const method = route.request().method();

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
          { key: "pausa_activa", value: false },
          { key: "pausa_desde", value: null },
          { key: "semilla_fin", value: "2026-12-25T23:59:59-05:00" },
        ]),
      });
    }
    if (url.includes("/rest/v1/reclamaciones")) {
      if (opts.reclamacionesHandler) {
        return opts.reclamacionesHandler(route, method);
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }
    if (url.includes("/rest/v1/stores") && method === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([storeData]) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  await page.route("**/api/time", async (route) => {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: new Date().toISOString() }),
    });
  });
}

test.describe("F67 Parte 2 · PR 2: Libro de Reclamaciones", () => {
  test("RF-67-R1: Año Lima (31 dic 23:30 -> 2025), fecha visible en móvil, muro legal plegado, sin 'dh', contacto tocable y fecha_respuesta", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";

    await setupAdminMocks(page, {
      reclamacionesHandler: async (route, method) => {
        if (method === "GET") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(MOCK_RECLAMACIONES),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      },
    });

    await page.goto("/admin/reclamaciones");
    await expect(page.getByTestId("panel-hero")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Libro de Reclamaciones" })).toBeVisible();

    // Año de Lima: 31 dic 2025 23:30 Lima -> N° 0014-2025 (no 2026)
    await expect(page.getByTestId("reclamacion-num-rec-demo-1")).toHaveText("N° 0014-2025");

    // Fecha visible también en celular (375 px)
    await expect(page.getByTestId("reclamacion-fecha-rec-demo-1")).toBeVisible();
    await expect(page.getByTestId("reclamacion-fecha-rec-demo-1")).toContainText("2025");

    // Sin jerga "dh", con "días hábiles"
    await expect(page.getByTestId("reclamacion-plazo-rec-demo-1")).toContainText("días hábiles");
    await expect(page.locator("body")).not.toContainText(/\bdh\b/i);

    // Muro legal cerrado por defecto
    const legalToggle = page.getByTestId("toggle-legal-obligations");
    await expect(legalToggle).toBeVisible();
    await expect(legalToggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("legal-obligations-content")).toHaveCount(0);

    // Captura normal después (muro plegado, fecha visible, año 2025)
    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "reclamaciones-normal-despues-375.png" : "reclamaciones-normal-despues-1280.png",
      ),
      fullPage: true,
    });

    // Abrir muro legal -> texto legal intacto
    await legalToggle.click();
    await expect(legalToggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("legal-obligations-content")).toContainText("450 UIT");
    await expect(page.getByTestId("legal-obligations-content")).toContainText("15 días hábiles improrrogables");

    // Abrir detalle del reclamo 1 -> fecha, tel:, mailto: y aviso manual
    await page.getByText("Usuario Demo Uno").click();
    await expect(page.getByTestId("reclamacion-detail-fecha-rec-demo-1")).toBeVisible();
    await expect(page.getByTestId("reclamacion-tel-link-rec-demo-1")).toHaveAttribute(
      "href",
      "tel:900000001",
    );
    await expect(page.getByTestId("reclamacion-email-link-rec-demo-1")).toHaveAttribute(
      "href",
      /^mailto:demo1@testdizi\.com\?subject=/,
    );
    await expect(page.getByTestId("reclamacion-manual-notice-rec-demo-1")).toContainText(
      "Guardar no envía tu respuesta al cliente; respóndele por WhatsApp o correo.",
    );

    // Abrir detalle del reclamo 2 (resuelto) -> muestra fecha_respuesta
    await page.getByText("Usuario Demo Dos").click();
    await expect(page.getByTestId("reclamacion-fecha-respuesta-rec-demo-2")).toBeVisible();
  });

  test("RF-67-R2: Badge mantiene estado guardado, aparece 'Sin guardar' y useUnsavedChangesGuard avisa al salir", async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "movil-android";

    await setupAdminMocks(page, {
      reclamacionesHandler: async (route, method) => {
        if (method === "GET") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([MOCK_RECLAMACIONES[0]]),
          });
        }
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      },
    });

    await page.goto("/admin/reclamaciones");
    const statusBadge = page.getByTestId("reclamacion-status-badge-rec-demo-1");
    await expect(statusBadge).toHaveText("Pendiente");
    await expect(page.getByTestId("reclamacion-unsaved-badge-rec-demo-1")).toHaveCount(0);

    // Expandir y cambiar estado local a "En revisión" sin guardar
    await page.getByText("Usuario Demo Uno").click();
    await page.getByRole("button", { name: "En revisión", exact: true }).click();

    // Badge superior NO cambia antes de guardar; aparece indicador "Sin guardar"
    await expect(statusBadge).toHaveText("Pendiente");
    await expect(page.getByTestId("reclamacion-unsaved-badge-rec-demo-1")).toHaveText("Sin guardar");

    // Intentar salir a otra ruta del panel -> bloquea y muestra diálogo de confirmación
    if (isMobile) {
      await page.locator("nav.fixed.bottom-0").getByRole("link", { name: "Inicio" }).click();
    } else {
      await page.getByRole("link", { name: "Inicio" }).first().click();
    }

    const dialog = page.getByTestId("unsaved-changes-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Tienes cambios sin guardar");

    // Quedarse -> permanece en /admin/reclamaciones
    await page.getByTestId("unsaved-stay-btn").click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/reclamaciones/);

    // Volver a intentar y salir sin guardar
    if (isMobile) {
      await page.locator("nav.fixed.bottom-0").getByRole("link", { name: "Inicio" }).click();
    } else {
      await page.getByRole("link", { name: "Inicio" }).first().click();
    }
    await expect(dialog).toBeVisible();
    await page.getByTestId("unsaved-leave-btn").click();
    await expect(page).toHaveURL(/\/admin\/dashboard/);
  });

  test("RF-67-R3: Error de red con Reintentar (F68) y bloqueo de Resuelto sin respuesta (F68) siguen intactos", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";
    let failLoad = true;
    let updateCalls = 0;

    await setupAdminMocks(page, {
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
            body: JSON.stringify([MOCK_RECLAMACIONES[0]]),
          });
        }
        updateCalls += 1;
        return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      },
    });

    await page.goto("/admin/reclamaciones");
    await expect(page.getByTestId("reclamaciones-load-error")).toBeVisible();
    await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(page.getByText(/No hay reclamaciones/i)).toHaveCount(0);

    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "reclamaciones-error-despues-375.png" : "reclamaciones-error-despues-1280.png",
      ),
      fullPage: true,
    });

    // Reintentar -> carga la reclamación y bloquea Resuelto sin respuesta
    failLoad = false;
    await page.getByRole("button", { name: "Reintentar" }).click();
    await expect(page.getByText("Usuario Demo Uno")).toBeVisible();

    await page.getByText("Usuario Demo Uno").click();
    await page.getByRole("button", { name: "Resuelto", exact: true }).click();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: /Escribe una respuesta al consumidor/i }),
    ).toBeVisible();
    expect(updateCalls).toBe(0);
  });

  test("RF-67-R4: Estado vacío limpio + enlace a Configuración con Router Link cuando libro está desactivado", async ({
    page,
  }, testInfo) => {
    ensureCapturasDir();
    const isMobile = testInfo.project.name === "movil-android";

    // 1) Vacío (libro activo, 0 reclamos)
    await setupAdminMocks(page, {
      storeOverrides: { libro_reclamaciones_activo: true },
    });

    await page.goto("/admin/reclamaciones");
    await expect(page.getByText("No hay reclamaciones registradas.")).toBeVisible();
    await expect(page.getByTestId("toggle-legal-obligations")).toHaveAttribute("aria-expanded", "false");

    await page.screenshot({
      path: path.join(
        CAPTURAS_DIR,
        isMobile ? "reclamaciones-vacio-despues-375.png" : "reclamaciones-vacio-despues-1280.png",
      ),
      fullPage: true,
    });

    // 2) Libro desactivado -> Link SPA a /admin/configuracion
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await setupAdminMocks(page, {
      storeOverrides: { libro_reclamaciones_activo: false },
    });

    await page.goto("/admin/reclamaciones");
    const cfgLink = page.getByTestId("reclamaciones-go-config-link");
    await expect(cfgLink).toBeVisible();
    await expect(cfgLink).toHaveAttribute("href", "/admin/configuracion");
    await cfgLink.click();
    await expect(page).toHaveURL(/\/admin\/configuracion/);
  });
});
