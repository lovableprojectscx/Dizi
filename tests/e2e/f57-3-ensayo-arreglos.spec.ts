import { test, expect, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f57-3";

function ensureCapturasDir() {
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
}

function makeFakeJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: "00000000-0000-0000-0000-000000000573",
      email: "zz-audit-f573@testdizi.com",
      exp: 9999999999,
      app_metadata: { role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F57.3" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeMockSession() {
  return {
    access_token: makeFakeJwt(),
    token_type: "bearer",
    expires_in: 3600000,
    expires_at: 9999999999,
    refresh_token: "pw-mock-refresh-f573",
    user: {
      id: "00000000-0000-0000-0000-000000000573",
      email: "zz-audit-f573@testdizi.com",
      aud: "authenticated",
      role: "authenticated",
      app_metadata: { role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Audit F57.3" },
    },
  };
}

function makeAdminStore(overrides: Record<string, any> = {}) {
  return {
    id: "s_zz_audit_f573",
    user_id: "00000000-0000-0000-0000-000000000573",
    name: "Moda Ensayo F57",
    slug: "tienda-ensayo-f573",
    phone: "51987654321",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    brand_color: "#4338CA",
    bg_color: "#FFFFFF",
    text_color: "#0F172A",
    active: true,
    is_published: true,
    plan: "pro",
    subscription_status: "trial",
    plan_expires_at: "2027-01-01T11:00:00.000Z", // 1 ene 2027 06:00 Lima
    created_at: "2026-09-15T15:00:00.000Z", // Semilla antigua (< 20 nov 2026)
    views: 42,
    whatsapp_clicks: 5,
    model: "minimalista",
    products: [
      {
        id: "p_f573_1",
        store_id: "s_zz_audit_f573",
        name: "Polera Oversize",
        price: 79.9,
        visible: true,
        is_sample: false,
        image: "/images/sin-foto.svg",
        sort_order: 1,
      },
    ],
    categories: [],
    ...overrides,
  };
}

function makeZustandStore(dbStore: Record<string, any>) {
  return {
    id: dbStore.id,
    userId: dbStore.user_id,
    name: dbStore.name,
    slug: dbStore.slug,
    phone: dbStore.phone,
    countryCode: dbStore.country_code,
    countryIso: dbStore.country_iso,
    logo: dbStore.logo,
    brandColor: dbStore.brand_color,
    bgColor: dbStore.bg_color,
    textColor: dbStore.text_color,
    active: dbStore.active,
    isPublished: dbStore.is_published,
    plan: dbStore.plan,
    subscriptionStatus: dbStore.subscription_status,
    planExpiresAt: dbStore.plan_expires_at,
    createdAt: dbStore.created_at,
    views: dbStore.views,
    whatsappClicks: dbStore.whatsapp_clicks,
    model: dbStore.model,
    products: (dbStore.products || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      visible: p.visible,
      isSample: p.is_sample,
      image: p.image,
      sortOrder: p.sort_order,
    })),
    categories: [],
  };
}

async function setupAdminMocks(page: Page, fixedIso: string, dbStore: Record<string, any>) {
  await page.clock.install({ time: new Date(fixedIso) });
  const session = makeMockSession();
  const zStore = makeZustandStore(dbStore);

  await page.addInitScript(
    ({ authSession, mockStores, activeStoreId }) => {
      const payload = JSON.stringify({ ...authSession, currentSession: authSession });
      window.localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", payload);
      window.localStorage.setItem("sb-dummy-auth-token", payload);
      window.localStorage.setItem("dizi_auth_session", JSON.stringify(authSession));
      window.localStorage.setItem("dizi_onboarding_dismissed", "true");
      window.localStorage.setItem("dizi-onboarding-completed", "true");
      window.localStorage.setItem(
        "dizi-catalogos-v2",
        JSON.stringify({
          state: {
            stores: mockStores,
            currentStoreId: activeStoreId,
            fetchError: null,
            lastFetched: Date.now(),
          },
          version: 1,
        }),
      );
    },
    { authSession: session, mockStores: [zStore], activeStoreId: zStore.id },
  );

  await page.route("**/auth/v1/**", async (route: Route) => {
    const url = route.request().url();
    if (url.includes("/user")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session.user),
      });
    }
    if (url.includes("/token")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.route("**/rest/v1/**", async (route: Route) => {
    const url = route.request().url();
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: true },
          { key: "pausa_desde", value: "2026-12-25T03:00:00.000Z" },
          { key: "semilla_fin", value: "2026-12-25" },
        ]),
      });
    }
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([dbStore]),
      });
    }
    if (url.includes("/rest/v1/products")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(dbStore.products || []),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

test.describe("F57.3 · Arreglos del ensayo del 25 dic (E1–E8)", () => {
  test.beforeAll(() => {
    ensureCapturasDir();
  });

  test("E1 página en pausa: teléfono con 51 y sin 51 abren wa.me/51987654321", async ({ page }) => {
    const payload = {
      id: "s_zz_audit_f573",
      name: "Moda Ensayo F57",
      slug: "zz-audit-f573-pausa",
      phone: "51987654321",
      country_code: "51",
      country_iso: "PE",
      logo: null,
      brand_color: "#4338CA",
      bg_color: "#FFFFFF",
      text_color: "#0F172A",
      active: true,
      is_published: true,
      plan: "pro",
      paused: true,
      products: [],
      categories: [],
      total_products_count: 0,
    };

    await page.route("**/rest/v1/rpc/get_public_store**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await page.goto("/t/zz-audit-f573-pausa", { waitUntil: "networkidle" });
    const btn = page.getByTestId("paused-whatsapp-btn");
    await expect(btn).toBeVisible();
    const hrefWith51 = await btn.getAttribute("href");
    expect(hrefWith51).toMatch(/^https:\/\/wa\.me\/51987654321\?text=/);
    expect(hrefWith51).not.toContain("5151");
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "01-catalogo-en-pausa-fixed.png"),
      fullPage: true,
    });

    // Ahora con teléfono sin prefijo 51 y country_code 51
    payload.phone = "987654321";
    await page.goto("/bio/zz-audit-f573-pausa", { waitUntil: "networkidle" });
    await expect(btn).toBeVisible();
    const hrefWithout51 = await btn.getAttribute("href");
    expect(hrefWithout51).toMatch(/^https:\/\/wa\.me\/51987654321\?text=/);
    expect(hrefWithout51).not.toContain("5151");
  });

  test("E2 Mi Plan en gracia muestra 'S/ 19.90' (nunca '$') y E7 Inicio en gracia sin 'quedan 0 días'", async ({
    page,
  }) => {
    await setupAdminMocks(page, "2027-01-02T15:00:00.000Z", makeAdminStore());

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("admin-grace-banner")).toBeVisible();
    const dashBody = await page.locator("body").innerText();
    expect(dashBody).not.toContain("quedan 0 días");
    expect(dashBody).toContain("Tu plan venció");
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "08-aviso-gracia-2ene.png"),
      fullPage: true,
    });

    await page.goto("/admin/plan", { waitUntil: "networkidle" });
    const graceBanner = page.getByTestId("plan-grace-banner");
    await expect(graceBanner).toBeVisible();
    const bannerText = await graceBanner.innerText();
    expect(bannerText).toContain("S/ 19.90");
    expect(bannerText).not.toContain("$");
    await expect(page.getByTestId("plan-cta-pro")).toBeVisible();
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "09-aviso-mi-plan-gracia-2ene.png"),
      fullPage: true,
    });
  });

  test("E3 último día de prueba muestra 'Tu suscripción vence hoy'", async ({ page }) => {
    await setupAdminMocks(page, "2027-01-01T08:00:00.000Z", makeAdminStore());
    await page.goto("/admin/plan", { waitUntil: "networkidle" });
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).toContain("Tu suscripción vence hoy");
    expect(bodyText).not.toContain("vence en hoy");
  });

  test("E4 tienda en prueba Pro: tarjeta Pro tiene botón para elegirla y textos con fecha", async ({
    page,
  }) => {
    await setupAdminMocks(page, "2026-12-29T15:00:00.000Z", makeAdminStore());

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    const nextStep = page.getByTestId("next-step-section");
    await expect(nextStep).toBeVisible();
    const stepText = await nextStep.innerText();
    expect(stepText).toContain("para que tu catálogo siga visible");
    expect(stepText).not.toContain("no perder funciones");
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "06-aviso-trial-dia5-29dic.png"),
      fullPage: true,
    });

    await page.goto("/admin/plan", { waitUntil: "networkidle" });
    await expect(page.getByTestId("plan-cta-emprendedor")).toBeVisible();
    await expect(page.getByTestId("plan-cta-pro")).toBeVisible();
    await expect(page.getByTestId("plan-cta-ilimitado")).toBeVisible();
    const planText = await page.locator("body").innerText();
    expect(planText).not.toContain("Plan Activo");
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "07-aviso-mi-plan-trial-29dic.png"),
      fullPage: true,
    });
  });

  test("E5 y E7 tienda en pausa: ninguna tarjeta dice 'Plan actual' y aviso dice 'Tu catálogo está en pausa'", async ({
    page,
  }) => {
    await setupAdminMocks(page, "2027-01-05T15:00:00.000Z", makeAdminStore());

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("admin-paused-banner")).toBeVisible();
    const dashText = await page.locator("body").innerText();
    expect(dashText).toContain("Tu catálogo está en pausa");
    expect(dashText).not.toContain("quedan 0 días");
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "03-panel-en-pausa.png"),
      fullPage: true,
    });

    await page.goto("/admin/plan", { waitUntil: "networkidle" });
    await expect(page.getByTestId("plan-paused-banner")).toBeVisible();
    await expect(page.getByTestId("plan-cta-pro")).toBeVisible();
    const planText = await page.locator("body").innerText();
    expect(planText).not.toContain("Plan Activo");
    expect(planText).not.toContain("PLAN ACTUAL");
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "04-mi-plan-en-pausa.png"),
      fullPage: true,
    });
  });

  test("E6 Semilla antigua convertida NO ve 'Premio: +N días'; tienda nueva F55 SÍ lo ve", async ({
    page,
  }) => {
    // 1) Semilla antigua (created_at < 20 nov 2026) el 25 dic
    await setupAdminMocks(
      page,
      "2026-12-25T15:00:00.000Z",
      makeAdminStore({ created_at: "2026-09-15T15:00:00.000Z" }),
    );
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("next-step-section")).toBeVisible();
    await expect(page.getByTestId("next-step-reward-badge")).toHaveCount(0);
    await page.screenshot({
      path: path.join(CAPTURAS_DIR, "05-aviso-trial-dia1-25dic.png"),
      fullPage: true,
    });
  });

  test("E6b tienda nueva F55 (creada >= 20 nov 2026) SÍ ve 'Premio: +2 días de Pro'", async ({
    page,
  }) => {
    await setupAdminMocks(
      page,
      "2026-12-25T15:00:00.000Z",
      makeAdminStore({ created_at: "2026-11-25T15:00:00.000Z" }),
    );
    // Descartar CompletaTuTienda para ver NextStepCard con el paso Promociona
    await page.addInitScript(() => {
      window.localStorage.setItem("dizi_completa_tu_tienda_dismissed_s_zz_audit_f573", "1");
    });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("next-step-reward-badge")).toBeVisible();
    await expect(page.getByTestId("next-step-reward-badge")).toContainText("Premio: +2 días de Pro");
  });

  test("E8 Productos con plan vencido NO dice '(plan semilla)'", async ({ page }) => {
    await setupAdminMocks(page, "2027-01-05T15:00:00.000Z", makeAdminStore());
    await page.goto("/admin/productos", { waitUntil: "networkidle" });
    const summary = page.getByTestId("products-plan-summary");
    await expect(summary).toBeVisible();
    const summaryText = await summary.innerText();
    expect(summaryText.toLowerCase()).not.toContain("semilla");
    expect(summaryText).toContain("catálogo en pausa");
  });
});
