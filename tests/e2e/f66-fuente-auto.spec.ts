import { test, expect, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import jsQR from "jsqr";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const SAVE_CAPTURAS = process.env.F66_SAVE_CAPTURAS === "1";
const CAPTURAS_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f66-pr3";

function savePath(filename: string): string | null {
  if (!SAVE_CAPTURAS) return null;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  return path.join(CAPTURAS_DIR, filename);
}

function makeFakeJwt(sub: string, email: string) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email,
      exp: 9999999999,
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

async function decodeQrDataUrl(dataUrl: string): Promise<string | null> {
  const base64 = dataUrl.split(",")[1];
  if (!base64) return null;
  const pngBuffer = Buffer.from(base64, "base64");
  const { data, info } = await sharp(pngBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const result = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  return result?.data ?? null;
}

async function setupAdminMocks(page: Page) {
  const fixedNowIso = "2026-12-13T17:00:00.000Z";
  await page.clock.setFixedTime(new Date(fixedNowIso));
  await page.route("**/api/time", async (route) => {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: Date.parse(fixedNowIso), iso: fixedNowIso }),
    });
  });

  const storeId = "33333333-3333-4333-8333-333333333301";
  const ownerId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const email = "pr3.audit@ejemplo.local";
  const jwt = makeFakeJwt(ownerId, email);

  const session = {
    access_token: jwt,
    token_type: "bearer",
    expires_in: 3600000,
    expires_at: 9999999999,
    refresh_token: "pw-mock-refresh-pr3",
    user: {
      id: ownerId,
      email,
      aud: "authenticated",
      role: "authenticated",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner" },
    },
  };

  const products = [1, 2, 3].map((i) => ({
    id: `${storeId}-prod-${i}`,
    store_id: storeId,
    category_id: `${storeId}-cat-1`,
    name: `Plato criollo ${i}`,
    price: 25 + i * 5,
    image: "/images/sin-foto.svg",
    card_image_ext: null,
    description: "",
    is_on_sale: false,
    original_price: null,
    visible: true,
    is_sample: false,
    sort_order: i,
    tags: [],
    variations: [],
    wholesale_tiers: [],
    created_at: "2026-11-15T15:00:00Z",
    version: 1,
    updated_at: "2026-12-10T15:00:00Z",
  }));

  const storeRow = {
    id: storeId,
    owner_id: ownerId,
    slug: "sabor-criollo",
    name: "Sabor Criollo",
    phone: "51999111222",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    subscription_status: "active",
    plan_expires_at: "2027-02-15T23:59:59Z",
    model: "bite",
    niche: "restaurante",
    active: true,
    is_published: true,
    onboarding_completed: true,
    created_at: "2026-09-10T15:00:00Z",
    views: 420,
    whatsapp_clicks: 64,
    bio_links_enabled: true,
    categories: [{ id: `${storeId}-cat-1`, store_id: storeId, name: "Platos", sort_order: 0 }],
    products,
  };

  await page.addInitScript(
    ({ s, seenKey }) => {
      try {
        window.localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(s));
        window.localStorage.setItem(seenKey, "1");
        window.localStorage.setItem(
          "dizi_clipboard_writes",
          JSON.stringify([]),
        );
        const origClipboard = navigator.clipboard?.writeText?.bind(navigator.clipboard);
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (text: string) => {
              const prev = JSON.parse(window.localStorage.getItem("dizi_clipboard_writes") || "[]");
              prev.push(text);
              window.localStorage.setItem("dizi_clipboard_writes", JSON.stringify(prev));
              if (origClipboard) {
                try {
                  await origClipboard(text);
                } catch {}
              }
            },
          },
        });
      } catch {}
    },
    { s: session, seenKey: "dizi_metrics_how_it_works_seen_v1" },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;

    if (pathname.startsWith("/auth/v1/")) {
      if (pathname.endsWith("/user")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
    }

    if (pathname.endsWith("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ key: "global_config", value: { free_mode: false } }]),
      });
    }

    if (pathname.endsWith("/rest/v1/stores")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([storeRow]) });
    }

    if (pathname.endsWith("/rest/v1/store_metrics_daily")) {
      const limitParam = url.searchParams.get("limit");
      if (limitParam === "1") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ metric_date: "2026-12-08" }]),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            metric_date: "2026-12-12",
            store_views: 55,
            bio_views: 0,
            product_views: 30,
            add_to_cart: 10,
            whatsapp_clicks: 11,
            orders_sent: 4,
            orders_items: 8,
            orders_value: 210,
          },
          {
            metric_date: "2026-12-13",
            store_views: 45,
            bio_views: 0,
            product_views: 25,
            add_to_cart: 9,
            whatsapp_clicks: 8,
            orders_sent: 3,
            orders_items: 6,
            orders_value: 165,
          },
        ]),
      });
    }

    if (pathname.endsWith("/rest/v1/store_product_metrics_daily")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { product_id: products[0].id, product_views: 30, add_to_cart: 9, whatsapp_clicks: 6 },
        ]),
      });
    }

    if (pathname.endsWith("/rest/v1/store_source_daily")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { metric_date: "2026-12-13", source: "directo", device: "celular", entry: "catalogo", visits: 55, bio_views: 0, whatsapp_clicks: 7 },
          { metric_date: "2026-12-13", source: "qr", device: "celular", entry: "catalogo", visits: 25, bio_views: 0, whatsapp_clicks: 6 },
          { metric_date: "2026-12-13", source: "whatsapp", device: "celular", entry: "catalogo", visits: 20, bio_views: 0, whatsapp_clicks: 6 },
        ]),
      });
    }

    if (pathname.endsWith("/rest/v1/store_search_daily")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    }

    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

test.describe("F66 PR 3 — WhatsApp automático, QR decodificado y bloque Opcional (390x844)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test("1. Registro (CelebrationSlide): 'Enviar por WhatsApp' genera utm_source=whatsapp sin alterar link copiado", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const ownerId = "00000000-0000-0000-0000-000000000099";
    const session = {
      access_token: makeFakeJwt(ownerId, "registro-pr3@testdizi.com"),
      token_type: "bearer",
      expires_in: 3600000,
      expires_at: 9999999999,
      refresh_token: "pw-mock-refresh",
      user: {
        id: ownerId,
        email: "registro-pr3@testdizi.com",
        aud: "authenticated",
        role: "authenticated",
        app_metadata: { role: "store_owner" },
        user_metadata: { role: "store_owner" },
      },
    };
    const storesStore: any[] = [];

    await page.addInitScript(() => {
      window.localStorage.setItem("dizi_clipboard_writes", JSON.stringify([]));
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            const prev = JSON.parse(window.localStorage.getItem("dizi_clipboard_writes") || "[]");
            prev.push(text);
            window.localStorage.setItem("dizi_clipboard_writes", JSON.stringify(prev));
          },
        },
      });
    });

    await page.route(`https://${SUPA_HOST}/**`, async (route: Route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();
      if (url.includes("/auth/v1/signup") || url.includes("/auth/v1/token")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
      }
      if (url.includes("/auth/v1/user")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
      }
      if (url.includes("/rest/v1/rpc/check_slug_available")) {
        return route.fulfill({ status: 200, contentType: "application/json", body: "true" });
      }
      if (url.includes("/rest/v1/rpc/initialize_store")) {
        const body = req.postDataJSON() || {};
        storesStore.push({
          id: body.p_id,
          slug: body.p_slug,
          name: body.p_name,
          phone: body.p_phone,
          country_code: body.p_country_code,
          country_iso: body.p_country_iso || "PE",
          plan: "pro",
          model: body.p_model,
          niche: body.p_niche,
          owner_id: body.p_owner_id,
          active: true,
          is_published: true,
          onboarding_completed: true,
          created_at: new Date().toISOString(),
          whatsapp_clicks: 0,
          views: 0,
          categories: [],
          products: [],
        });
        return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      }
      if (url.includes("/rest/v1/stores") && method === "GET") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(storesStore) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });

    // Interceptar cualquier intento de abrir wa.me
    let interceptedWaUrl: string | null = null;
    await page.route("https://wa.me/**", async (route) => {
      interceptedWaUrl = route.request().url();
      await route.abort();
    });

    await page.goto("/register", { waitUntil: "networkidle" });
    await page.locator("#register-store-name").fill("Miel Andina");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.locator('button[data-niche="general"]').click();
    await page.locator('input[type="tel"]').fill("987654321");
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.locator('button[data-signup-city="lima"]').click();
    await page.locator('button[data-signup-source="tiktok"]').click();
    await page.locator("#register-email").fill("miel@testdizi.com");
    await page.locator("#register-password").fill("clave123");
    await page.locator("#acceptTerms").check();
    await page.getByRole("button", { name: /crear mi catálogo/i }).click();

    await expect(page.getByTestId("register-celebration-slide")).toBeVisible({ timeout: 10000 });

    const waBtn = page.getByRole("link", { name: "Enviar por WhatsApp" });
    await expect(waBtn).toBeVisible();
    const href = await waBtn.getAttribute("href");
    expect(href).toBeTruthy();
    const waUrl = new URL(href!);
    expect(waUrl.hostname).toBe("wa.me");
    const waText = waUrl.searchParams.get("text") || "";
    expect(waText).toContain("/t/miel-andina?utm_source=whatsapp");

    // Interceptar clic sin abrir WhatsApp real (popup abortado)
    const [popup] = await Promise.all([
      page.waitForEvent("popup").catch(() => null),
      waBtn.click(),
    ]);
    if (popup) await popup.close();
    expect(interceptedWaUrl || href).toContain("wa.me");

    // Botón genérico "Compartir mi link" NO lleva utm_source
    await page.getByRole("button", { name: "Compartir mi link" }).click();
    const writes: string[] = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("dizi_clipboard_writes") || "[]"),
    );
    expect(writes.at(-1)).toMatch(/\/t\/miel-andina$/);
    expect(writes.at(-1)).not.toContain("utm_source");
  });

  test("2. Inicio (ShareStoreCard): 'Enviar por WhatsApp' con utm_source=whatsapp, Link limpio y QR decodificado con utm_source=qr", async ({
    page,
  }) => {
    await setupAdminMocks(page);

    let interceptedWaUrl: string | null = null;
    await page.route("https://wa.me/**", async (route) => {
      interceptedWaUrl = route.request().url();
      await route.abort();
    });

    await page.goto("/admin/dashboard");
    await expect(page.getByTestId("share-store-card")).toBeVisible();
    await expect(page.getByTestId("main-share-button")).toBeVisible();

    const waBtn = page.getByTestId("share-store-whatsapp-button");
    await expect(waBtn).toBeVisible();
    await expect(waBtn).toContainText("Enviar por WhatsApp");

    const href = await waBtn.getAttribute("href");
    expect(href).toBeTruthy();
    const waParsed = new URL(href!);
    expect(waParsed.hostname).toBe("wa.me");
    expect(waParsed.searchParams.get("text")).toContain("/t/sabor-criollo?utm_source=whatsapp");

    const [popup] = await Promise.all([
      page.waitForEvent("popup").catch(() => null),
      waBtn.click(),
    ]);
    if (popup) await popup.close();
    expect(interceptedWaUrl || href).toContain("wa.me");

    // Link genérico sigue sin utm_source
    await page.getByTestId("btn-copy-link").click();
    const writes: string[] = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("dizi_clipboard_writes") || "[]"),
    );
    expect(writes.at(-1)).toMatch(/\/t\/sabor-criollo$/);
    expect(writes.at(-1)).not.toContain("utm_source");

    const shotInicio = savePath("inicio-whatsapp-390x844.png");
    if (shotInicio) await page.screenshot({ path: shotInicio, fullPage: false });

    // QR decodificado contiene ?utm_source=qr
    await page.getByTestId("btn-qr").click();
    await expect(page.getByTestId("qr-dialog")).toBeVisible();
    const qrImg = page.getByTestId("qr-dialog-image");
    await expect(qrImg).toBeVisible();

    const dataUrl = await qrImg.getAttribute("src");
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);
    const decoded = await decodeQrDataUrl(dataUrl!);
    expect(decoded).toContain("/t/sabor-criollo?utm_source=qr");

    const shotQr = savePath("inicio-qr-390x844.png");
    if (shotQr) await page.screenshot({ path: shotQr, fullPage: false });
  });

  test("3. Métricas: 'Código QR', bloque 'Opcional' cerrado que se abre, textos cortos de Directo y 'Copiado' legible", async ({
    page,
  }) => {
    await setupAdminMocks(page);
    await page.goto("/admin/metricas");

    await expect(page.getByTestId("kpi-store-views-value")).toHaveText("100");
    await expect(page.getByTestId("metrics-sources-card")).toContainText("Código QR");

    // Bloque "Opcional: enlaces para cada red" cerrado por defecto
    const utmCard = page.getByTestId("metrics-utm-share-block");
    await expect(utmCard).toContainText("Opcional: enlaces para cada red");
    await expect(utmCard).toContainText(
      "Instagram, Facebook, TikTok, tus QR de DIZI y los botones de WhatsApp de DIZI se detectan solos.",
    );
    const utmToggle = page.getByTestId("metrics-utm-links-toggle");
    await expect(utmToggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("metrics-utm-links-panel")).toHaveCount(0);

    // Textos de Directo cortos y sin "etiqueta"
    const sourcesNoteText = await page.getByTestId("metrics-sources-card").innerText();
    expect(sourcesNoteText.toLowerCase()).not.toContain("etiqueta");
    expect(sourcesNoteText).toContain("Directo =");

    const recText = await page.getByTestId("recommendation-high_direct").innerText();
    expect(recText.toLowerCase()).not.toContain("etiqueta");
    expect(recText).toContain("se detectan solos");

    await page.getByTestId("metrics-how-it-works-toggle").click();
    const howItWorksText = await page.getByTestId("metrics-how-it-works-panel").innerText();
    expect(howItWorksText.toLowerCase()).not.toContain("etiqueta");
    expect(howItWorksText).toContain("Directo =");
    await page.getByTestId("metrics-how-it-works-toggle").click();

    const shotCerrado = savePath("metricas-opcional-cerrado-390x844.png");
    if (shotCerrado) await page.screenshot({ path: shotCerrado, fullPage: true });

    // "Ir a tus enlaces" lo abre y baja
    const goToLinks = page.getByTestId("sources-go-to-links");
    await expect(goToLinks).toContainText("Ir a tus enlaces");
    await goToLinks.click();

    await expect(utmToggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("metrics-utm-links-panel")).toBeVisible();

    // Tocar "Para WhatsApp": copia ?utm_source=whatsapp y botón "Copiado" legible (sin naranja #ff5c39)
    const copyWaBtn = page.getByTestId("copy-utm-whatsapp");
    await copyWaBtn.click();
    await expect(copyWaBtn).toContainText("Copiado");

    const writes: string[] = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("dizi_clipboard_writes") || "[]"),
    );
    expect(writes.at(-1)).toMatch(/\/t\/sabor-criollo\?utm_source=whatsapp$/);

    const btnColors = await copyWaBtn.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, color: s.color };
    });
    expect(btnColors.bg).not.toBe("rgb(255, 92, 57)");

    const shotCopiado = savePath("metricas-opcional-copiado-390x844.png");
    if (shotCopiado) await page.screenshot({ path: shotCopiado, fullPage: false });
  });
});
