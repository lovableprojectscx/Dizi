import { test, expect, type Page, type Route } from "@playwright/test";
import { PLANS } from "../../src/lib/types";

test.use({ serviceWorkers: "block" });

async function mountProductionDomainProxy(page: Page) {
  await page.route("https://dizi.idenza.site/**", async (route: Route) => {
    if (page.isClosed()) return;
    const req = route.request();
    const parsed = new URL(req.url());
    const localOrigin = process.env.PW_BASE_URL || "http://localhost:5173";
    const localUrl = `${localOrigin}${parsed.pathname}${parsed.search}`;
    let res;
    try {
      res = await page.request.fetch(localUrl, { method: req.method() });
    } catch {
      if (page.isClosed()) return;
      try {
        res = await page.request.fetch(localUrl, { method: req.method() });
      } catch {
        return;
      }
    }
    if (page.isClosed()) return;
    const headers = { ...res.headers() };
    delete headers["content-encoding"];
    delete headers["content-length"];
    delete headers["transfer-encoding"];
    const body = await res.body();
    return route.fulfill({ status: res.status(), headers, body }).catch(() => undefined);
  });
}

interface MockOptions {
  inviteResult?: any[];
  inviteDelayMs?: number;
  inviteNetworkError?: boolean;
  inviteActivateFail?: boolean;
  signUpRateLimit?: boolean;
}

function makeFakeSession() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: "00000000-0000-0000-0000-000000000074",
      email: "audit-f74@testdizi.com",
      exp: 9999999999,
      app_metadata: { role: "store_owner" },
    }),
  ).toString("base64url");
  return {
    access_token: `${header}.${payload}.mock-sig`,
    token_type: "bearer",
    expires_in: 3600000,
    expires_at: 9999999999,
    refresh_token: "pw-mock-refresh",
    user: {
      id: "00000000-0000-0000-0000-000000000074",
      email: "audit-f74@testdizi.com",
      aud: "authenticated",
      role: "authenticated",
      app_metadata: { role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Boutique F74" },
    },
  };
}

async function setupMocks(page: Page, options: MockOptions = {}) {
  const funnelSteps: string[] = [];
  let initializeStoreCalls = 0;
  let activateInviteCalls = 0;
  const session = makeFakeSession();
  const storesStore: any[] = [];

  await page.route("https://zkqzdwxjthjdjchimmds.supabase.co/**", async (route: Route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.includes("/storage/v1/object/public/images/")) {
      return route.continue();
    }

    if (url.includes("/rest/v1/rpc/check_invite")) {
      if (options.inviteDelayMs) {
        await new Promise((r) => setTimeout(r, options.inviteDelayMs));
      }
      if (options.inviteNetworkError) {
        return route.abort("failed");
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(options.inviteResult ?? []),
      });
    }

    if (url.includes("/rest/v1/signup_funnel_events") && method === "POST") {
      const body = req.postDataJSON();
      if (body?.step) funnelSteps.push(body.step);
      return route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
    }

    if (url.includes("/rest/v1/rpc/check_slug_available")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "true" });
    }

    if (url.includes("/rest/v1/rpc/initialize_store")) {
      initializeStoreCalls += 1;
      const body = req.postDataJSON() || {};
      storesStore.push({
        id: body.p_id,
        slug: body.p_slug,
        name: body.p_name,
        phone: body.p_phone,
        country_code: body.p_country_code,
        country_iso: body.p_country_iso || "PE",
        plan: "pro",
        subscription_status: "trial",
        model: body.p_model,
        niche: body.p_niche,
        owner_id: body.p_owner_id,
        active: true,
        is_published: true,
        onboarding_completed: true,
        created_at: new Date().toISOString(),
        whatsapp_clicks: 0,
        views: 0,
        categories: [{ id: body.p_category_id, store_id: body.p_id, name: "General" }],
        products: [],
      });
      return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
    }

    if (url.includes("/rest/v1/rpc/activate_subscription_with_invite")) {
      activateInviteCalls += 1;
      if (options.inviteActivateFail) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            code: "P0001",
            message: "El enlace de invitación no es válido o ya fue utilizado.",
          }),
        });
      }
      const inv = options.inviteResult?.[0];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(inv ? [inv] : []),
      });
    }

    if (url.includes("/rest/v1/stores")) {
      if (method === "PATCH") {
        const body = req.postDataJSON() || {};
        if (storesStore.length > 0) {
          Object.assign(storesStore[storesStore.length - 1], body);
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(storesStore),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(storesStore),
      });
    }

    if (url.includes("/auth/v1/signup")) {
      if (options.signUpRateLimit) {
        return route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({
            code: "over_email_send_rate_limit",
            message: "Email rate limit exceeded",
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session),
      });
    }

    if (url.includes("/auth/v1/token")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session),
      });
    }

    if (url.includes("/auth/v1/user")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session.user),
      });
    }

    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  return {
    funnelSteps,
    getInitializeStoreCalls: () => initializeStoreCalls,
    getActivateInviteCalls: () => activateInviteCalls,
  };
}

async function goToStep5(page: Page, name = "Boutique Rosita") {
  await page.locator("#register-store-name").fill(name);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByTestId("register-step-counter")).toHaveText("Paso 2 de 5");
  await page.locator('button[data-niche="ropa"]').click();
  await expect(page.getByTestId("register-step-counter")).toHaveText("Paso 3 de 5", {
    timeout: 5000,
  });
  await page.locator('input[type="tel"]').fill("987654321");
  await expect(page.getByRole("button", { name: "Continuar" })).toBeEnabled({ timeout: 5000 });
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByTestId("register-step-counter")).toHaveText("Paso 4 de 5");
  await page.getByTestId("step4-skip-btn").click();
  await expect(page.getByTestId("register-step-counter")).toHaveText("Paso 5 de 5");
}

test.describe("F74 · Primera pantalla del registro (Escenarios E1 a E15)", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("E1 Escribo 'Florería María' → tarjeta con rótulo, ícono al abrir y luego nombre e inicial 'F'", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    // Vacía: rótulo + ícono de tienda (sin letra "T")
    await expect(page.getByTestId("preview-catalog-label")).toHaveText("Así se verá tu catálogo");
    await expect(page.getByTestId("preview-store-icon")).toBeVisible();
    await expect(page.getByTestId("preview-store-name")).toHaveText("Tu negocio");
    await expect(page.getByTestId("preview-store-initial")).not.toHaveText("T");

    // Al escribir "Florería María": muestra nombre e inicial "F"
    await page.locator("#register-store-name").fill("Florería María");
    await expect(page.getByTestId("preview-store-name")).toHaveText("Florería María");
    await expect(page.getByTestId("preview-store-initial")).toHaveText("F");
    await expect(page.getByTestId("preview-store-icon")).toHaveCount(0);
  });

  test("E2 Entro directo a /register a 360×640 → veo la oferta y el precio sin deslizar y sin autofocus", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    // Sin enfocar el campo automáticamente (el teclado taparía la oferta)
    await expect(page.locator("#register-store-name")).not.toBeFocused();

    const offer = page.getByTestId("step1-offer-block");
    await expect(offer).toBeVisible();
    await expect(offer).toContainText("Prueba 7 días gratis, sin tarjeta");
    await expect(offer).toContainText(
      `No se cobra solo. Después eliges tu plan desde S/ ${PLANS.emprendedor.price.toFixed(2)} al mes.`,
    );

    const box = await offer.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(640);
  });

  test("E3 Precio mostrado en Pantalla 1 y Pantalla 5 sale de PLANS.emprendedor.price", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    const expectedPrice = `S/ ${PLANS.emprendedor.price.toFixed(2)}`;
    await expect(page.getByTestId("step1-offer-block")).toContainText(expectedPrice);
    await goToStep5(page, "Tienda Precio");
    await expect(page.getByTestId("step5-offer-box")).toContainText(expectedPrice);
  });

  test("E4 Entro con invitación válida → solo veo la oferta de la invitación y P5 no dice 7 días", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page, {
      inviteResult: [
        {
          plan: "pro",
          duration_months: 3,
          duration_unit: "months",
          duration_value: 3,
          custom_price: null,
        },
      ],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register?invite=INV-PRO-3M", {
      waitUntil: "networkidle",
    });

    await expect(page.getByTestId("active-invite-banner")).toContainText("Plan PRO por 3 meses");
    await expect(page.getByTestId("step1-offer-block")).toHaveCount(0);

    await goToStep5(page, "Tienda Invitada");
    await expect(page.getByTestId("step5-offer-box")).toContainText("Catálogo Pro");
    await expect(page.getByTestId("step5-offer-box")).toContainText("3 meses");
    await expect(page.getByTestId("step5-offer-box")).not.toContainText("Semilla");
    await expect(page.getByText("Tu catálogo queda listo al instante con el plan de tu invitación.")).toBeVisible();
    await expect(page.getByText(/7 días de prueba gratis/i)).toHaveCount(0);
  });

  test("E5 Entro con ?plan=pro → Pantalla 1 no contradice Pantalla 5", async ({ page }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register?plan=pro", { waitUntil: "networkidle" });

    const expectedPrice = `S/ ${PLANS.pro.price.toFixed(2)}`;
    await expect(page.getByTestId("step1-offer-block")).toContainText("Catálogo Pro");
    await expect(page.getByTestId("step1-offer-block")).toContainText(expectedPrice);

    await goToStep5(page, "Tienda Pro");
    await expect(page.getByTestId("step5-offer-box")).toContainText("Catálogo Pro");
    await expect(page.getByTestId("step5-offer-box")).toContainText(expectedPrice);
  });

  test("E6 Continuar con campo vacío o espacios → aviso, foco, no avanza y no registra completo_nombre", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    const { funnelSteps } = await setupMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    const continuarBtn = page.getByRole("button", { name: "Continuar" });
    await expect(continuarBtn).toBeEnabled();

    // Vacío
    await continuarBtn.click();
    await expect(page.getByTestId("step1-name-error")).toHaveText("Escribe el nombre de tu negocio");
    await expect(page.getByTestId("register-step-counter")).toHaveText("Paso 1 de 5");
    await expect(page.locator("#register-store-name")).toBeFocused();
    expect(funnelSteps).not.toContain("completo_nombre");

    // Solo espacios
    await page.locator("#register-store-name").fill("    ");
    await continuarBtn.click();
    await expect(page.getByTestId("step1-name-error")).toHaveText("Escribe el nombre de tu negocio");
    await expect(page.getByTestId("register-step-counter")).toHaveText("Paso 1 de 5");
    await expect(page.locator("#register-store-name")).toBeFocused();
    expect(funnelSteps).not.toContain("completo_nombre");
  });

  test("E7 Nombre de 60 letras → no se desborda en 360×640", async ({ page }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    const name60 = "Boutique Artesanal de Moda Femenina y Accesorios de Lima Per";
    expect(name60.length).toBe(60);
    await page.locator("#register-store-name").fill(name60);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    await expect(page.getByTestId("preview-store-name")).toHaveText(name60);
  });

  test("E8 Teclado abierto en 360×640 → campo visible, Continuar alcanzable y oferta visible al cerrar", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    // Simular apertura de teclado virtual en Android (viewport útil reducido a 360×360)
    await page.setViewportSize({ width: 360, height: 360 });
    await page.locator("#register-store-name").focus();
    await page.locator("#register-store-name").scrollIntoViewIfNeeded();
    await expect(page.locator("#register-store-name")).toBeVisible();

    const continuar = page.getByRole("button", { name: "Continuar" });
    await continuar.scrollIntoViewIfNeeded();
    await expect(continuar).toBeVisible();

    // Cerrar teclado (volver a 360×640) y verificar oferta legible sin scroll
    await page.setViewportSize({ width: 360, height: 640 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const offerBox = await page.getByTestId("step1-offer-block").boundingBox();
    expect(offerBox).not.toBeNull();
    expect(offerBox!.y + offerBox!.height).toBeLessThanOrEqual(640);
  });

  test("E9 'Inicia sesión' en Pantalla 1 lleva a /login", async ({ page }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    await expect(page.getByTestId("step1-login-link")).toBeVisible();
    await page.getByTestId("step1-login-link").click();
    await page.waitForURL(/\/login/, { timeout: 10000 });
  });

  test("E10 Pantalla 2 sin rubro → encabezado con nombre y dos espacios neutros, sin café ni torta", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    await page.locator("#register-store-name").fill("Boutique Rosita");
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByTestId("register-step-counter")).toHaveText("Paso 2 de 5");

    // Sin rubro elegido: encabezado + 2 espacios neutros, 0 imágenes de café o torta
    await expect(page.getByTestId("preview-store-name")).toHaveText("Boutique Rosita");
    await expect(page.getByTestId("preview-neutral-placeholders")).toBeVisible();
    await expect(page.locator('[data-testid="live-preview-compact"] img')).toHaveCount(0);

    // Al elegir Florería con teclado (sin autoavanzar), aparecen las fotos de flores
    await page.locator('button[data-niche="floreria"]').focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByTestId("live-preview-compact").getByText("50 Rosas").first()).toBeVisible({
      timeout: 5000,
    });
  });

  test("E11 Límite de correos (429) → mensaje claro en español sin nombrar Supabase", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page, { signUpRateLimit: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    await goToStep5(page, "Boutique RateLimit");
    await page.locator("#register-email").fill("ratelimit@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();

    await expect(
      page.getByText("Demasiados intentos en poco tiempo. Espera unos minutos e intenta de nuevo."),
    ).toBeVisible({ timeout: 5000 });
    await expect(page.getByText(/Supabase/i)).toHaveCount(0);
    await expect(page.getByText(/Email rate limit exceeded/i)).toHaveCount(0);
  });

  test("E12 Escritorio 1280×800 → celular simulado funciona en P1, P2 sin rubro (neutro) y al elegir rubro", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("https://dizi.idenza.site/register", { waitUntil: "networkidle" });

    const phone = page.getByTestId("desktop-preview-phone-frame");
    await expect(phone).toBeVisible();
    await expect(phone.getByTestId("preview-store-icon")).toBeVisible();

    await page.locator("#register-store-name").fill("Boutique Rosita");
    await expect(phone.getByTestId("preview-store-name")).toHaveText("Boutique Rosita");
    await expect(phone.getByTestId("preview-store-initial")).toHaveText("B");
    await expect(page.getByTestId("step1-offer-block")).toBeVisible();

    // Pantalla 2 sin rubro en escritorio: espacios neutros y 0 fotos
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByTestId("register-step-counter")).toHaveText("Paso 2 de 5");
    await expect(phone.getByTestId("preview-neutral-placeholders")).toBeVisible();
    await expect(phone.locator("img")).toHaveCount(0);

    // Al elegir Florería, aparecen las fotos en el celular simulado
    await page.locator('button[data-niche="floreria"]').focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await expect(phone.getByText("50 Rosas").first()).toBeVisible({ timeout: 5000 });
  });

  test("E13 Invitación con respuesta lenta (2 s) → en ningún momento se ve la oferta general ni aviso de vencida", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page, {
      inviteDelayMs: 2000,
      inviteResult: [
        {
          plan: "pro",
          duration_months: 3,
          duration_unit: "months",
          duration_value: 3,
          custom_price: null,
        },
      ],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register?invite=INV-SLOW-2S", {
      waitUntil: "domcontentloaded",
    });

    // Verificar durante la carga (muestreo continuo mientras tarda 2 s)
    await expect(page.getByText("Verificando invitación...")).toBeVisible({ timeout: 3000 });
    for (let i = 0; i < 6; i++) {
      await expect(page.getByTestId("step1-offer-block")).toHaveCount(0);
      await expect(page.getByTestId("invalid-invite-banner")).toHaveCount(0);
      await page.waitForTimeout(200);
    }

    // Al resolver, muestra el banner de invitación y sigue sin mostrar oferta general
    await expect(page.getByTestId("active-invite-banner")).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId("step1-offer-block")).toHaveCount(0);
    await expect(page.getByTestId("invalid-invite-banner")).toHaveCount(0);
  });

  test("E14 Invitación con error de red → NO dice que la invitación venció", async ({ page }) => {
    await mountProductionDomainProxy(page);
    await setupMocks(page, { inviteNetworkError: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register?invite=INV-NET-ERR", {
      waitUntil: "networkidle",
    });

    await expect(page.getByTestId("network-error-invite-banner")).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId("invalid-invite-banner")).toHaveCount(0);
    await expect(page.getByText(/ya no es válida/i)).toHaveCount(0);
  });

  test("E15 Las 7 entradas muestran el mismo plan y precio coherente entre Pantalla 1 y Pantalla 5", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const scenarios: Array<{
      query: string;
      inviteResult?: any[];
      expectStep1Offer: boolean;
      expectedTokens: string[];
    }> = [
      {
        query: "",
        expectStep1Offer: true,
        expectedTokens: [`S/ ${PLANS.emprendedor.price.toFixed(2)}`],
      },
      {
        query: "?plan=emprendedor",
        expectStep1Offer: true,
        expectedTokens: [PLANS.emprendedor.name, `S/ ${PLANS.emprendedor.price.toFixed(2)}`],
      },
      {
        query: "?plan=pro",
        expectStep1Offer: true,
        expectedTokens: [PLANS.pro.name, `S/ ${PLANS.pro.price.toFixed(2)}`],
      },
      {
        query: "?plan=ilimitado",
        expectStep1Offer: true,
        expectedTokens: [PLANS.ilimitado.name, `S/ ${PLANS.ilimitado.price.toFixed(2)}`],
      },
      {
        query: "?invite=INV-TRIAL-15D",
        inviteResult: [
          {
            plan: "emprendedor",
            duration_months: 0,
            duration_unit: "days",
            duration_value: 15,
            custom_price: null,
          },
        ],
        expectStep1Offer: false,
        expectedTokens: [PLANS.emprendedor.name, "15 días"],
      },
      {
        query: "?invite=INV-PRO-3M",
        inviteResult: [
          {
            plan: "pro",
            duration_months: 3,
            duration_unit: "months",
            duration_value: 3,
            custom_price: null,
          },
        ],
        expectStep1Offer: false,
        expectedTokens: [PLANS.pro.name, "3 meses"],
      },
      {
        query: "?invite=INV-VENCIDA",
        inviteResult: [],
        expectStep1Offer: true,
        expectedTokens: [`S/ ${PLANS.emprendedor.price.toFixed(2)}`],
      },
    ];

    await page.setViewportSize({ width: 390, height: 844 });

    for (const sc of scenarios) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await mountProductionDomainProxy(page);
      await setupMocks(page, { inviteResult: sc.inviteResult });
      await page.goto(`https://dizi.idenza.site/register${sc.query}`, {
        waitUntil: "networkidle",
      });

      if (sc.expectStep1Offer) {
        await expect(page.getByTestId("step1-offer-block")).toBeVisible();
        for (const token of sc.expectedTokens) {
          await expect(page.getByTestId("step1-offer-block")).toContainText(token);
        }
      } else {
        await expect(page.getByTestId("step1-offer-block")).toHaveCount(0);
      }

      await goToStep5(page, "Boutique Coherencia");
      for (const token of sc.expectedTokens) {
        await expect(page.getByTestId("step5-offer-box")).toContainText(token);
      }
      await expect(page.getByTestId("step5-offer-box")).not.toContainText("Plan Semilla");
    }
  });

  test("E16 Invitación de Semilla → no llama a activate_subscription_with_invite, llega a pantalla 6 y dice 7 días", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    const tracker = await setupMocks(page, {
      inviteResult: [
        {
          plan: "semilla",
          duration_months: 1,
          duration_unit: "months",
          duration_value: 1,
          custom_price: null,
        },
      ],
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register?invite=INV-SEMILLA-OLD", {
      waitUntil: "networkidle",
    });

    // Pantalla 1: oferta estándar de 7 días, sin banner de invitación Semilla
    await expect(page.getByTestId("active-invite-banner")).toHaveCount(0);
    await expect(page.getByTestId("step1-offer-block")).toContainText(
      "Prueba 7 días gratis, sin tarjeta",
    );

    await goToStep5(page, "Boutique Semilla");
    await expect(page.getByTestId("step5-offer-box")).toContainText("7 días de Pro gratis");
    await expect(page.getByTestId("step5-offer-box")).not.toContainText("Semilla");

    await page.locator("#register-email").fill("semilla@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();

    // Pantalla 6 alcanzada sin llamar a activate_subscription_with_invite y sin mostrar invitación Semilla
    await expect(page.getByTestId("register-celebration-slide")).toBeVisible({ timeout: 10000 });
    expect(tracker.getInitializeStoreCalls()).toBe(1);
    expect(tracker.getActivateInviteCalls()).toBe(0);
    await expect(page.getByTestId("celebration-invite-line")).toHaveCount(0);
    await expect(page.getByTestId("active-invite-banner")).toHaveCount(0);
  });

  test("E17 Fallo al activar la invitación → llega a pantalla 6 con aviso correcto, sin 'No pudimos crear tu cuenta' y 1 sola tienda", async ({
    page,
  }) => {
    await mountProductionDomainProxy(page);
    const tracker = await setupMocks(page, {
      inviteResult: [
        {
          plan: "pro",
          duration_months: 3,
          duration_unit: "months",
          duration_value: 3,
          custom_price: null,
        },
      ],
      inviteActivateFail: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("https://dizi.idenza.site/register?invite=INV-PRO-FAIL", {
      waitUntil: "networkidle",
    });

    await expect(page.getByTestId("active-invite-banner")).toContainText("Plan PRO por 3 meses");
    await goToStep5(page, "Boutique Invite Fail");
    await page.locator("#register-email").fill("invitefail@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();

    // Llega a Pantalla 6, avisa correctamente, no dice "No pudimos crear tu cuenta", no muestra invitación activa y crea 1 sola tienda
    await expect(page.getByTestId("register-celebration-slide")).toBeVisible({ timeout: 10000 });
    await expect(
      page.getByText(
        "Tu tienda ya está creada, pero no pudimos aplicar tu invitación. Escríbenos por WhatsApp y lo arreglamos.",
      ),
    ).toBeVisible({ timeout: 5000 });
    await expect(page.getByText(/No pudimos crear tu cuenta/i)).toHaveCount(0);
    await expect(page.getByTestId("celebration-invite-line")).toHaveCount(0);
    await expect(page.getByTestId("active-invite-banner")).toHaveCount(0);
    expect(tracker.getInitializeStoreCalls()).toBe(1);
    expect(tracker.getActivateInviteCalls()).toBe(1);
  });
});
