import { test, expect, type Page } from "@playwright/test";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f620";
const STORE_CLIENT_ID = "00000000-0000-4000-8000-00000000f621";
const STORE_INTERNA_ID = "00000000-0000-4000-8000-00000000f622";

function makeDbStore(overrides: Record<string, any> = {}) {
  return {
    id: STORE_CLIENT_ID,
    slug: "tienda-clienta-f62",
    name: "Tienda Clienta F62",
    phone: "999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "semilla",
    plan_expires_at: null,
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
    active: true,
    is_published: true,
    owner_id: USER_ID,
    created_at: "2026-10-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    whatsapp_clicks: 15,
    views: 50,
    es_interna: false,
    estilo_anterior: false,
    onboarding_completed: true,
    categories: [{ id: "cat-1", store_id: STORE_CLIENT_ID, name: "General" }],
    products: [
      {
        id: "prod-1",
        store_id: STORE_CLIENT_ID,
        name: "Producto F62",
        price: 50,
        category_id: "cat-1",
        image: "https://placehold.co/600x600/e0e7ff/4f46e5.png?text=F62",
        visible: true,
        sort_order: 1,
        created_at: "2026-11-01T00:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

function makeAuthSession(role: "store_owner" | "super_admin") {
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: USER_ID,
    aud: "authenticated",
    role: "authenticated",
    email: role === "super_admin" ? "zz-audit-super-f62@testdizi.com" : "zz-audit-owner-f62@testdizi.com",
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
    stores: Array<Record<string, any>>;
    role: "store_owner" | "super_admin";
  },
) {
  let currentStores = structuredClone(options.stores);
  const patchLog: Array<{ id?: string; body: Record<string, any> }> = [];
  await page.clock.install({ time: new Date("2026-12-10T15:00:00.000Z") });
  const session = makeAuthSession(options.role);

  await page.addInitScript(
    ({ session }) => {
      localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(session));
      localStorage.removeItem("dizi-catalogos-v2");
      localStorage.removeItem("dizi_store_cache_zz-audit-f62-interna");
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
          { key: "pausa_activa", value: "true" },
          { key: "semilla_fin", value: "2026-12-25" },
        ]),
      });
    }
    if (url.includes("/rest/v1/rpc/get_public_store")) {
      const target = currentStores[0];
      const publicPayload = { ...target };
      delete publicPayload.es_interna;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ...publicPayload,
          total_products_count: (target.products || []).length,
        }),
      });
    }
    if (url.includes("/rest/v1/stores") && method === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(currentStores) });
    }
    if (url.includes("/rest/v1/stores") && method === "PATCH") {
      const body = req.postDataJSON() as Record<string, any>;
      const idMatch = url.match(/id=eq\.([^&]+)/);
      const targetId = idMatch?.[1] || currentStores[0]?.id;
      patchLog.push({ id: targetId, body });
      currentStores = currentStores.map((st) => (st.id === targetId ? { ...st, ...body } : st));
      const updated = currentStores.filter((st) => st.id === targetId);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(updated) });
    }
    if (url.includes("/rest/v1/products") && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(currentStores.flatMap((s) => s.products || [])),
      });
    }
    if (url.includes("/rest/v1/categories") && method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(currentStores.flatMap((s) => s.categories || [])),
      });
    }
    if (url.includes("/rest/v1/rpc/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(null) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });

  return { patchLog };
}

test.describe("F62 — Tiendas internas (Playwright movil-android)", () => {
  test("E5 Super marca tienda como interna → aparece etiqueta Interna, sale de las cifras y filtro funciona", async ({ page }) => {
    const clientA = makeDbStore({
      id: STORE_CLIENT_ID,
      slug: "tienda-clienta-a",
      name: "Clienta Alfa",
      es_interna: false,
    });
    const clientB = makeDbStore({
      id: STORE_INTERNA_ID,
      slug: "tienda-prueba-beta",
      name: "Prueba Beta",
      es_interna: false,
      categories: [],
      products: [],
    });

    const { patchLog } = await setupMockBackend(page, {
      role: "super_admin",
      stores: [clientA, clientB],
    });

    await page.goto("/super/tiendas");
    await expect(page.getByTestId("super-total-tiendas")).toHaveText("2");

    // Marcar "Prueba Beta" (segunda tarjeta móvil) como interna
    await page.getByRole("button", { name: /Gestionar Tienda/i }).nth(1).click();
    const toggle = page.getByTestId("toggle-es-interna");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();

    await expect.poll(() => patchLog.length).toBe(1);
    expect(patchLog[0].body).toEqual({ es_interna: true });

    // Cerrar Sheet y verificar cifra en 1 + badge "Interna" visible
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("super-total-tiendas")).toHaveText("1");
    await expect(page.getByTestId("interna-badge-mobile")).toHaveCount(1);

    // En /super/dashboard también debe contar solo 1 tienda activa (excluye internas)
    await page.goto("/super/dashboard");
    await expect(page.getByText("De un total de 1 registradas")).toBeVisible();
  });

  test("E7 Aviso F57.1: tienda Semilla normal lo ve, tienda Semilla interna (es_interna=true) NO lo ve", async ({ page }) => {
    // 1. Tienda normal Semilla → ve aviso F57.1
    await setupMockBackend(page, {
      role: "store_owner",
      stores: [
        makeDbStore({
          slug: "tienda-normal-f62",
          name: "Tienda Normal",
          plan: "semilla",
          es_interna: false,
        }),
      ],
    });
    await page.goto("/admin/dashboard");
    await expect(page.getByText(/plan gratis|25 de diciembre|prueba Pro/i).first()).toBeVisible();

    // 2. Tienda interna Semilla (es_interna=true, ej. ahorro) → NO ve aviso F57.1
    await setupMockBackend(page, {
      role: "store_owner",
      stores: [
        makeDbStore({
          slug: "ahorro",
          name: "Ahorro Interna",
          plan: "semilla",
          es_interna: true,
        }),
      ],
    });
    await page.goto("/admin/dashboard");
    await expect(page.getByText("Ahorro Interna").first()).toBeVisible();
    await expect(page.getByText(/El plan gratis termina|tu plan gratis termina/i)).toHaveCount(0);
  });
});
