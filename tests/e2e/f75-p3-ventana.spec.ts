import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f75a";
const STORE_ID = "00000000-0000-4000-8000-00000000f75b";

test.use({ serviceWorkers: "block" });

function captureDir(): string | null {
  const dir = process.env.F75_P3_CAPTURE_DIR;
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function saveShot(page: Page, fileName: string) {
  const dir = captureDir();
  if (!dir) return;
  await page.screenshot({ path: path.join(dir, fileName) });
}

function makeFakeJwt(sub = USER_ID) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      email: "zz-audit-f75p3@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Luna Boutique" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f75",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f75p3@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Luna Boutique" },
      created_at: "2026-10-01T00:00:00.000Z",
    },
  };
}

function makeProducts(count: number, opts: { useMockUrls?: boolean; catIds?: string[] } = {}) {
  const cats = opts.catIds ?? [`${STORE_ID}-cat-1`];
  return Array.from({ length: count }, (_, idx) => ({
    id: `${STORE_ID}-prod-${idx + 1}`,
    store_id: STORE_ID,
    name: `Vestido Ñandú ${idx + 1}`,
    description: `Diseño exclusivo edición ${idx + 1}`,
    price: 89 + idx * 5,
    category_id: cats[idx % cats.length],
    image: opts.useMockUrls
      ? `http://localhost:5173/__f75_photo__/p-${idx + 1}.jpg`
      : "/images/demos/celulares-demo/prod_01_smartphone_pro.webp",
    visible: true,
    is_sample: false,
    sort_order: idx,
    tags: [],
    variations: [],
    wholesale_tiers: [],
    created_at: "2026-11-25T15:00:00Z",
    updated_at: "2026-12-10T15:00:00Z",
  }));
}

function makeStore(
  productCount: number,
  overrides: Record<string, unknown> = {},
  productOpts: { useMockUrls?: boolean; catIds?: string[] } = {},
) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f75p3",
    name: "Luna Boutique",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
    subscription_status: "active",
    es_interna: false,
    model: "grid",
    niche: "ropa",
    brand_color: "#312E81",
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
    created_at: "2026-11-25T15:00:00.000Z",
    updated_at: "2026-12-10T00:00:00.000Z",
    whatsapp_clicks: 12,
    views: 88,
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
    main_seller_name: "Ana Principal",
    main_seller_active: true,
    sellers: [],
    bio_links_enabled: true,
    categories: [{ id: `${STORE_ID}-cat-1`, store_id: STORE_ID, name: "Vestidos", sort_order: 0 }],
    products: makeProducts(productCount, productOpts),
    ...overrides,
  };
}

// Imagen real local para respuestas rápidas y válidas en pruebas controladas
const SAMPLE_PHOTO_BUF = fs.readFileSync(
  path.resolve(process.cwd(), "public/images/demos/celulares-demo/prod_01_smartphone_pro.webp"),
);

async function setupAdmin(
  page: Page,
  productCount: number,
  opts: {
    storeOverrides?: Record<string, unknown>;
    productOpts?: { useMockUrls?: boolean; catIds?: string[] };
    darkMode?: boolean;
  } = {},
) {
  const session = makeAuthSession();
  const storeObj = makeStore(productCount, opts.storeOverrides, opts.productOpts);

  await page.addInitScript(
    ({ sess, host, id, dark }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_metrics_how_it_works_seen_v1", "1");
      const limaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(
        new Date(),
      );
      localStorage.setItem(`dizi_bono_navideno_seen_${id}`, limaToday);
      if (dark) {
        document.documentElement.classList.add("dark");
        localStorage.setItem("dizi_theme", "dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
    },
    { sess: session, host: SUPA_HOST, id: STORE_ID, dark: Boolean(opts.darkMode) },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();
    if (url.includes("/auth/v1/user")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(session.user),
      });
    }
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: false },
          { key: "pausa_desde", value: null },
          { key: "semilla_fin", value: "2026-12-25" },
        ]),
      });
    }
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeObj]),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
}

test.describe("F75 Parte 3 · Ventana de Catálogo PDF, compartir y salida", () => {
  test("E32 + E42 + E39: Carga diferida, conteos reales, vista previa 360x640, teclado y recomendación por rubro", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    const requests: string[] = [];
    page.on("request", (req) => requests.push(req.url()));

    // 3 categorías declaradas pero 1 vacía → construirDatosPdf cuenta 2 categorías, no 3
    const cats = [
      { id: `${STORE_ID}-cat-1`, store_id: STORE_ID, name: "Vestidos", sort_order: 0 },
      { id: `${STORE_ID}-cat-2`, store_id: STORE_ID, name: "Blusas", sort_order: 1 },
      { id: `${STORE_ID}-cat-3`, store_id: STORE_ID, name: "Vacía", sort_order: 2 },
    ];
    await setupAdmin(page, 6, {
      storeOverrides: { categories: cats, niche: "ropa" },
      productOpts: { catIds: [`${STORE_ID}-cat-1`, `${STORE_ID}-cat-2`] },
    });

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("btn-pdf")).toBeVisible();

    // E42: Antes de tocar el botón NO se descargó PdfCatalogoDialog, jsPDF ni fuentes PDF
    expect(requests.some((u) => /PdfCatalogoDialog/i.test(u))).toBe(false);
    expect(requests.some((u) => /jspdf|vendor-pdf/i.test(u))).toBe(false);
    expect(requests.some((u) => /\/fonts\/pdf\//i.test(u))).toBe(false);

    // Tocar el botón abre la ventana nueva
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-export-modal")).toBeVisible();
    await expect(page.getByTestId("pdf-modal-counts")).toHaveText("6 productos · 2 categorías");
    await expect(page.getByTestId("pdf-style-recommendation")).toHaveText("Revista va con tu rubro");
    await expect(page.getByTestId("pdf-style-revista")).toHaveAttribute("aria-checked", "true");

    // Esperar a que termine la vista previa grande (skeleton desaparece)
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });

    // E42: Abrir la ventana aún NO descarga jsPDF
    expect(requests.some((u) => /jspdf|vendor-pdf/i.test(u))).toBe(false);

    // Botón "Crear PDF" visible sin bajar en 360x640 y >= 44px
    const btnBox = await page.getByTestId("pdf-generate-btn").boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox!.height).toBeGreaterThanOrEqual(44);
    expect(btnBox!.y + btnBox!.height).toBeLessThanOrEqual(640);

    // Personalizar está plegado
    await expect(page.getByTestId("pdf-personalizar-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("pdf-personalizar-panel")).toHaveCount(0);

    // Captura Elegir 360x640
    await saveShot(page, "estado1-elegir-360x640.png");

    // E39: Radiogroup con flechas del teclado
    await page.getByTestId("pdf-style-revista").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("pdf-style-arco")).toHaveAttribute("aria-checked", "true");

    // Escape cierra y devuelve foco al botón
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pdf-export-modal")).toHaveCount(0);
    await expect(page.getByTestId("btn-pdf")).toBeFocused();

    // Rubro "general" NO muestra la frase de recomendación
    await setupAdmin(page, 6, { storeOverrides: { niche: "general" } });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-export-modal")).toBeVisible();
    await expect(page.getByTestId("pdf-style-recommendation")).toHaveCount(0);
  });

  test("E33: Personalizar (color, 12 fotos + Ver más, frase/campaña con aviso emojis, persistencia y restablecer)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route(/__f75_photo__\//, (route) =>
      route.fulfill({ status: 200, contentType: "image/webp", body: SAMPLE_PHOTO_BUF }),
    );
    await setupAdmin(page, 15, {
      storeOverrides: { niche: "ropa" },
      productOpts: { useMockUrls: true },
    });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });

    // Captura después Inicio 390x844
    await page.getByTestId("share-store-card").scrollIntoViewIfNeeded();
    await saveShot(page, "despues-inicio-390.png");

    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    await saveShot(page, "estado1-elegir-390x844.png");

    // Abrir Personalizar
    await page.getByTestId("pdf-personalizar-toggle").click();
    await expect(page.getByTestId("pdf-personalizar-panel")).toBeVisible();

    // 12 fotos iniciales + botón "Ver más"
    await expect(page.locator('[data-testid^="pdf-cover-photo-"]')).toHaveCount(12);
    await expect(page.getByTestId("pdf-cover-more-btn")).toBeVisible();
    await page.getByTestId("pdf-cover-more-btn").click();
    await expect(page.locator('[data-testid^="pdf-cover-photo-"]')).toHaveCount(15);

    // Cambiar color, frase con emoji y texto arriba con emoji
    await page.getByTestId("pdf-color-b91c1c").click();
    await page.getByTestId("pdf-frase-input").fill("Moda peruana ✨");
    await expect(page.getByTestId("pdf-emoji-notice-frase")).toHaveText(
      "Los emojis no salen en el PDF",
    );
    await page.getByTestId("pdf-campana-input").fill("VERANO 🔥");
    await expect(page.getByTestId("pdf-emoji-notice-campana")).toHaveText(
      "Los emojis no salen en el PDF",
    );

    await saveShot(page, "estado2-personalizar-390x844.png");

    // Cerrar y reabrir: preferencias guardadas en localStorage
    await page.keyboard.press("Escape");
    await page.getByTestId("btn-pdf").click();
    await page.getByTestId("pdf-personalizar-toggle").click();
    await expect(page.getByTestId("pdf-frase-input")).toHaveValue("Moda peruana ✨");
    await expect(page.getByTestId("pdf-campana-input")).toHaveValue("VERANO 🔥");

    // Volver a lo de mi tienda
    await page.getByTestId("pdf-reset-prefs-btn").click();
    await expect(page.getByTestId("pdf-frase-input")).toHaveValue("");
    await expect(page.getByTestId("pdf-campana-input")).toHaveValue("");
    const stored = await page.evaluate((id) => localStorage.getItem(`dizi_pdf_${id}`), STORE_ID);
    expect(stored).toBeNull();
  });

  test("E34 + E35: Red cortada a la mitad → Creando, Faltan fotos (5 + y N más), Reintentar solo faltantes y Crear igual", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 390, height: 844 });

    const photoRequests: Record<string, number> = {};
    let failMissing = true;
    let holdPhotos = false;
    let releaseHold: (() => void) | null = null;

    await page.route(/__f75_photo__\//, async (route) => {
      const url = route.request().url();
      const match = url.match(/p-(\d+)\.jpg/);
      const num = match ? Number(match[1]) : 1;
      photoRequests[url] = (photoRequests[url] ?? 0) + 1;

      if (holdPhotos) {
        await new Promise<void>((resolve) => {
          const prev = releaseHold;
          releaseHold = () => {
            prev?.();
            resolve();
          };
        });
      }
      // Cortar la red para productos 3..9 (7 fotos fallidas → muestra 5 + "y 2 más")
      if (failMissing && num >= 3 && num <= 9) {
        return route.abort("failed");
      }
      return route.fulfill({ status: 200, contentType: "image/webp", body: SAMPLE_PHOTO_BUF });
    });

    await setupAdmin(page, 10, { productOpts: { useMockUrls: true } });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });

    // Probar estado Creando + bloqueo de clic fuera + doble toque
    holdPhotos = true;
    const genBtn = page.getByTestId("pdf-generate-btn");
    await genBtn.dblclick();
    await expect(page.getByTestId("pdf-state-creando")).toBeVisible();
    await saveShot(page, "estado3-creando-390x844.png");

    // Tocar fuera (arriba en overlay) NO cierra mientras crea
    await page.mouse.click(10, 10);
    await expect(page.getByTestId("pdf-state-creando")).toBeVisible();

    // Soltar fotos para que termine con 7 fallidas → Estado Faltan fotos (NO entrega PDF todavía)
    holdPhotos = false;
    releaseHold?.();
    releaseHold = null;
    await expect(page.getByTestId("pdf-state-faltan")).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId("pdf-state-listo")).toHaveCount(0);
    const missingText = await page.getByTestId("pdf-missing-list").innerText();
    expect(missingText).toContain("y 2 más");
    await saveShot(page, "estado4-faltan-390x844.png");

    // Registrar conteo de requests de p-1 y p-2 (ya exitosas) antes de Reintentar
    const p1BeforeRetry = photoRequests["http://localhost:5173/__f75_photo__/p-1.jpg"] ?? 0;
    const p2BeforeRetry = photoRequests["http://localhost:5173/__f75_photo__/p-2.jpg"] ?? 0;

    // Restaurar red y Reintentar → solo pide las que faltaban (p-1 y p-2 NO se vuelven a pedir)
    failMissing = false;
    await page.getByTestId("pdf-retry-missing-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 30000 });

    expect(photoRequests["http://localhost:5173/__f75_photo__/p-1.jpg"]).toBe(p1BeforeRetry);
    expect(photoRequests["http://localhost:5173/__f75_photo__/p-2.jpg"]).toBe(p2BeforeRetry);
    await saveShot(page, "estado5-listo-390x844.png");

    // Cambiar estilo vuelve sin perder nada
    await page.getByTestId("pdf-change-style-btn").click();
    await expect(page.getByTestId("pdf-generate-btn")).toBeVisible();
  });

  test("E35b: 'Crear igual' entrega el PDF sin volver a descargar ninguna foto", async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 390, height: 844 });
    let totalPhotoHits = 0;

    await page.route(/__f75_photo__\//, async (route) => {
      totalPhotoHits++;
      if (route.request().url().includes("p-2.jpg")) {
        return route.abort("failed");
      }
      return route.fulfill({ status: 200, contentType: "image/webp", body: SAMPLE_PHOTO_BUF });
    });

    await setupAdmin(page, 3, { productOpts: { useMockUrls: true } });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });

    await page.getByTestId("pdf-generate-btn").click();
    await expect(page.getByTestId("pdf-state-faltan")).toBeVisible({ timeout: 25000 });
    const hitsBeforeCreateAnyway = totalPhotoHits;

    await page.getByTestId("pdf-create-anyway-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible();
    expect(totalPhotoHits).toBe(hitsBeforeCreateAnyway);
  });

  test("E36 + E27: Compartir simulado (éxito síncrono sin text, AbortError, error, sin soporte, in-app y Descargar con 60s)", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route(/__f75_photo__\//, (route) =>
      route.fulfill({ status: 200, contentType: "image/webp", body: SAMPLE_PHOTO_BUF }),
    );

    // 1. Con soporte navigator.share: éxito, AbortError y error genérico
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.__shareCalls = [];
      w.__shareMode = "ok";
      w.__revokeDelays = [];
      const origSetTimeout = window.setTimeout.bind(window);
      (window as unknown as { setTimeout: typeof window.setTimeout }).setTimeout = ((
        fn: TimerHandler,
        delay?: number,
        ...args: unknown[]
      ) => {
        if (delay === 60000) {
          (w.__revokeDelays as number[]).push(delay);
        }
        return origSetTimeout(fn, delay, ...args);
      }) as typeof window.setTimeout;

      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: (data: ShareData) => Array.isArray(data?.files) && data.files.length > 0,
      });
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: (data: ShareData) => {
          const f = data.files?.[0];
          (w.__shareCalls as unknown[]).push({
            hasText: "text" in data && data.text !== undefined,
            title: data.title,
            fileName: f?.name,
            fileType: f?.type,
            fileSize: f?.size ?? 0,
          });
          if (w.__shareMode === "abort") {
            return Promise.reject(new DOMException("Cancelado", "AbortError"));
          }
          if (w.__shareMode === "error") {
            return Promise.reject(new Error("Share failed"));
          }
          return Promise.resolve();
        },
      });
    });

    await setupAdmin(page, 2, { productOpts: { useMockUrls: true } });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId("btn-pdf").click();
    await page.getByTestId("pdf-generate-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });

    // Compartir OK
    await page.getByTestId("pdf-share-btn").click();
    const shareCalls = await page.evaluate(
      () => (window as unknown as { __shareCalls: Array<Record<string, unknown>> }).__shareCalls,
    );
    expect(shareCalls).toHaveLength(1);
    expect(shareCalls[0].hasText).toBe(false);
    expect(String(shareCalls[0].fileName)).toMatch(/\.pdf$/i);
    expect(shareCalls[0].fileType).toBe("application/pdf");
    expect(Number(shareCalls[0].fileSize)).toBeGreaterThan(5000);

    // AbortError NO muestra error
    await page.evaluate(() => {
      (window as unknown as { __shareMode: string }).__shareMode = "abort";
    });
    await page.getByTestId("pdf-share-btn").click();
    await expect(page.getByTestId("pdf-share-error-notice")).toHaveCount(0);

    // Error real muestra aviso suave y mantiene Descargar
    await page.evaluate(() => {
      (window as unknown as { __shareMode: string }).__shareMode = "error";
    });
    await page.getByTestId("pdf-share-btn").click();
    await expect(page.getByTestId("pdf-share-error-notice")).toBeVisible();

    // Descargar programa revokeObjectURL a 60_000 ms
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("pdf-download-btn").click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const revokeDelays = await page.evaluate(
      () => (window as unknown as { __revokeDelays: number[] }).__revokeDelays,
    );
    expect(revokeDelays).toContain(60000);

    // 2. Navegador interno Instagram sin soporte share
    const ctxInApp = await page.context().browser()!.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 310.0",
    });
    const inAppPage = await ctxInApp.newPage();
    await inAppPage.route(/__f75_photo__\//, (route) =>
      route.fulfill({ status: 200, contentType: "image/webp", body: SAMPLE_PHOTO_BUF }),
    );
    await inAppPage.addInitScript(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
      Object.defineProperty(navigator, "canShare", { configurable: true, value: undefined });
    });
    await setupAdmin(inAppPage, 2, { productOpts: { useMockUrls: true } });
    await inAppPage.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await inAppPage.getByTestId("btn-pdf").click();
    await inAppPage.getByTestId("pdf-generate-btn").click();
    await expect(inAppPage.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });
    await expect(inAppPage.getByTestId("pdf-share-btn")).toHaveCount(0);
    await expect(inAppPage.getByTestId("pdf-inapp-notice")).toContainText(
      "Para guardar tu PDF, abre DIZI en Chrome o Safari",
    );
    await expect(inAppPage.getByTestId("pdf-copy-panel-link-btn")).toBeVisible();
    await ctxInApp.close();
  });

  test("E40 + E23: 10 cambios rápidos de estilo, Crear PDF durante vista previa y localStorage bloqueado", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route(/__f75_photo__\//, async (route) => {
      await new Promise((r) => setTimeout(r, 80));
      return route.fulfill({ status: 200, contentType: "image/webp", body: SAMPLE_PHOTO_BUF });
    });

    await setupAdmin(page, 3, { productOpts: { useMockUrls: true } });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId("btn-pdf").click();

    // 10 cambios seguidos rápido: debe quedar el último ("postal")
    const secuencia = [
      "arco",
      "bloques",
      "postal",
      "vitrina",
      "revista",
      "arco",
      "bloques",
      "vitrina",
      "revista",
      "postal",
    ];
    for (const id of secuencia) {
      await page.getByTestId(`pdf-style-${id}`).click();
    }
    await expect(page.getByTestId("pdf-style-postal")).toHaveAttribute("aria-checked", "true");

    // Tocar "Crear PDF" inmediatamente mientras carga la vista previa → PDF sale completo
    await page.getByTestId("pdf-generate-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });

    // E23: bloquear escritura en localStorage para preferencias → sigue funcionando sin error
    await page.evaluate(() => {
      const origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k.startsWith("dizi_pdf_")) {
          throw new DOMException("Blocked", "SecurityError");
        }
        return origSet.call(this, k, v);
      };
    });
    await page.getByTestId("pdf-change-style-btn").click();
    await page.getByTestId("pdf-style-vitrina").click();
    await page.getByTestId("pdf-generate-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });
  });

  test("E37 + E38 + Capturas (Semilla, 0 productos en Inicio y Diseño, 1280x800, modo oscuro)", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.route(/__f75_photo__\//, (route) =>
      route.fulfill({ status: 200, contentType: "image/webp", body: SAMPLE_PHOTO_BUF }),
    );

    // 1. Semilla (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdmin(page, 6, {
      storeOverrides: { plan: "semilla", plan_expires_at: null, subscription_status: "free" },
    });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByText("Función Exclusiva para Planes de Paga")).toBeVisible();
    await saveShot(page, "despues-semilla-390.png");

    // 2. 0 productos: Inicio y Diseño (390x844)
    await setupAdmin(page, 0);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("btn-pdf")).toBeDisabled();
    await expect(page.getByTestId("pdf-zero-products-notice")).toHaveText(
      "Agrega al menos 1 producto para crear tu PDF",
    );
    await page.getByTestId("share-store-card").scrollIntoViewIfNeeded();
    await saveShot(page, "despues-inicio-0prods-390.png");

    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Módulos & Funciones/i }).click();
    const btnDiseno0 = page.getByTestId("btn-pdf-admin");
    await btnDiseno0.scrollIntoViewIfNeeded();
    await expect(btnDiseno0).toBeDisabled();
    await expect(page.getByTestId("pdf-zero-products-notice")).toHaveText(
      "Agrega al menos 1 producto para crear tu PDF",
    );
    await saveShot(page, "despues-diseno-0prods-390.png");

    // 3. Diseño con productos (390x844)
    await setupAdmin(page, 6, { productOpts: { useMockUrls: true } });
    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Módulos & Funciones/i }).click();
    const btnDiseno = page.getByTestId("btn-pdf-admin");
    await btnDiseno.scrollIntoViewIfNeeded();
    await expect(btnDiseno).toBeEnabled();
    await saveShot(page, "despues-diseno-390.png");

    // 4. Modo oscuro (390x844): Elegir y Listo
    await setupAdmin(page, 2, { productOpts: { useMockUrls: true }, darkMode: true });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    await page.waitForTimeout(300);
    await saveShot(page, "oscuro-elegir-390.png");
    await page.getByTestId("pdf-generate-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });
    await page.waitForTimeout(250);
    await saveShot(page, "oscuro-listo-390.png");

    // 5. Desktop 1280x800: Elegir, Personalizar, Listo
    await page.setViewportSize({ width: 1280, height: 800 });
    await setupAdmin(page, 2, { productOpts: { useMockUrls: true }, darkMode: false });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    await page.waitForTimeout(300);
    await saveShot(page, "estado1-elegir-1280x800.png");
    await page.getByTestId("pdf-personalizar-toggle").click();
    await page.waitForTimeout(250);
    await saveShot(page, "estado2-personalizar-1280x800.png");
    await page.getByTestId("pdf-generate-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });
    await page.waitForTimeout(250);
    await saveShot(page, "estado5-listo-1280x800.png");
  });

  test("Capturas completas de los 5 estados en 360x640 y 1280x800", async ({ page }) => {
    test.setTimeout(60000);
    let holdPhotos = false;
    let releaseHold: (() => void) | null = null;
    let failSecond = true;

    await page.route(/__f75_photo__\//, async (route) => {
      if (holdPhotos) {
        await new Promise<void>((resolve) => {
          const prev = releaseHold;
          releaseHold = () => {
            prev?.();
            resolve();
          };
        });
      }
      if (failSecond && route.request().url().includes("p-2.jpg")) {
        return route.abort("failed");
      }
      return route.fulfill({ status: 200, contentType: "image/webp", body: SAMPLE_PHOTO_BUF });
    });

    for (const vp of [
      { width: 360, height: 640, tag: "360x640" },
      { width: 1280, height: 800, tag: "1280x800" },
    ]) {
      failSecond = true;
      holdPhotos = false;
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await setupAdmin(page, 3, { productOpts: { useMockUrls: true } });
      await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
      await page.getByTestId("btn-pdf").click();
      await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });

      if (vp.tag === "360x640") {
        await page.getByTestId("pdf-personalizar-toggle").click();
        await page.waitForTimeout(200);
        await saveShot(page, `estado2-personalizar-${vp.tag}.png`);
        await page.getByTestId("pdf-personalizar-toggle").click();
      }

      holdPhotos = true;
      await page.getByTestId("pdf-generate-btn").click();
      await expect(page.getByTestId("pdf-state-creando")).toBeVisible();
      await saveShot(page, `estado3-creando-${vp.tag}.png`);

      holdPhotos = false;
      releaseHold?.();
      releaseHold = null;
      await expect(page.getByTestId("pdf-state-faltan")).toBeVisible({ timeout: 25000 });
      await saveShot(page, `estado4-faltan-${vp.tag}.png`);

      if (vp.tag === "360x640") {
        await page.getByTestId("pdf-create-anyway-btn").click();
        await expect(page.getByTestId("pdf-state-listo")).toBeVisible();
        await saveShot(page, `estado5-listo-${vp.tag}.png`);
      }
    }
  });
});
