import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { auditarPdf, compararImagenesPng, renderizarPdfConPdfium } from "./helpers/pdf-audit";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f75c";
const STORE_ID = "00000000-0000-4000-8000-00000000f75d";

test.use({ serviceWorkers: "block" });

function captureDir(): string | null {
  const dir = process.env.F75_P3_V2_CAPTURE_DIR;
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
      email: "zz-audit-f75v2@testdizi.com",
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
    refresh_token: "mock-refresh-f75v2",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f75v2@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Luna Boutique" },
      created_at: "2026-10-01T00:00:00.000Z",
    },
  };
}

// Paleta de 15 fotos distintas generadas en memoria (colores/patrones distintos por producto)
const DISTINCT_PALETTE: Array<[number, number, number]> = [
  [180, 45, 55],
  [35, 110, 175],
  [45, 140, 85],
  [195, 120, 35],
  [125, 65, 165],
  [30, 145, 155],
  [190, 65, 125],
  [90, 125, 45],
  [155, 85, 55],
  [55, 75, 155],
  [175, 145, 40],
  [85, 55, 125],
  [40, 120, 110],
  [165, 55, 85],
  [70, 95, 115],
];

const photoBufCache = new Map<number, Buffer>();
async function getDistinctPhotoBuf(idx: number): Promise<Buffer> {
  const key = idx % DISTINCT_PALETTE.length;
  const cached = photoBufCache.get(key);
  if (cached) return cached;
  const [r, g, b] = DISTINCT_PALETTE[key];
  const r2 = Math.min(255, r + 55);
  const g2 = Math.min(255, g + 55);
  const b2 = Math.min(255, b + 55);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="480">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="rgb(${r2},${g2},${b2})"/>
      <stop offset="100%" stop-color="rgb(${r},${g},${b})"/>
    </linearGradient></defs>
    <rect width="360" height="480" fill="url(#g)"/>
    <circle cx="180" cy="190" r="95" fill="rgba(255,255,255,0.22)"/>
    <rect x="70" y="320" width="220" height="80" rx="18" fill="rgba(255,255,255,0.18)"/>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
  photoBufCache.set(key, buf);
  return buf;
}

function makeProducts(count: number, opts: { isSample?: boolean } = {}) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `${STORE_ID}-prod-${idx + 1}`,
    store_id: STORE_ID,
    name: `Prenda Exclusiva ${idx + 1}`,
    description: `Diseño de temporada ${idx + 1}`,
    price: 89 + idx * 10,
    category_id: `${STORE_ID}-cat-1`,
    image: `http://localhost:5173/__f75_v2_photo__/p-${idx + 1}.jpg`,
    visible: true,
    is_sample: opts.isSample ?? false,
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
  productOpts: { isSample?: boolean } = {},
) {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f75v2",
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

async function setupAdmin(
  page: Page,
  productCount: number,
  opts: {
    storeOverrides?: Record<string, unknown>;
    productOpts?: { isSample?: boolean };
  } = {},
) {
  const session = makeAuthSession();
  const storeObj = makeStore(productCount, opts.storeOverrides, opts.productOpts);

  await page.route(/__f75_v2_photo__\//, async (route) => {
    const match = route.request().url().match(/p-(\d+)\.jpg/);
    const idx = match ? Math.max(0, Number(match[1]) - 1) : 0;
    const buf = await getDistinctPhotoBuf(idx);
    return route.fulfill({ status: 200, contentType: "image/jpeg", body: buf });
  });

  await page.addInitScript(
    ({ sess, host, id }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      localStorage.setItem("dizi_metrics_how_it_works_seen_v1", "1");
      const limaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(
        new Date(),
      );
      localStorage.setItem(`dizi_bono_navideno_seen_${id}`, limaToday);
    },
    { sess: session, host: SUPA_HOST, id: STORE_ID },
  );

  let storesFetchCount = 0;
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
      storesFetchCount++;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeObj]),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  return { getStoresFetchCount: () => storesFetchCount };
}

test.describe("F75 Parte 3 · Correcciones V1 a V6", () => {
  test("V1: Botón Atrás en cada estado, 3 PDF seguidos + X → 1 Atrás sale de Inicio, 5 abrir/cerrar y en Diseño", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 390, height: 844 });
    const { getStoresFetchCount } = await setupAdmin(page, 3);

    // Entrar primero a Productos y luego navegar a Inicio para tener historial previo real
    await page.goto("/admin/productos", { waitUntil: "networkidle" });
    await page.locator('nav a[href="/admin/dashboard"]').click();
    await page.waitForURL(/\/admin\/dashboard/);
    await expect(page.getByTestId("btn-pdf")).toBeVisible();
    const fetchesBefore = getStoresFetchCount();

    // 1. Abrir en Elegir → Atrás cierra la ventana y se queda en Inicio
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-export-modal")).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId("pdf-export-modal")).toHaveCount(0);
    expect(page.url()).toContain("/admin/dashboard");

    // 2. Abrir y cerrar 5 veces con X → no acumula entradas ni vuelve a pedir datos
    for (let i = 0; i < 5; i++) {
      await page.getByTestId("btn-pdf").click();
      await expect(page.getByTestId("pdf-export-modal")).toBeVisible();
      await page.getByTestId("pdf-export-modal").getByRole("button", { name: "Cerrar" }).click();
      await expect(page.getByTestId("pdf-export-modal")).toHaveCount(0);
    }
    expect(getStoresFetchCount()).toBe(fetchesBefore);

    // 3. Crear 3 PDFs seguidos y cerrar con X → un solo Atrás sale de Inicio a Productos
    await page.getByTestId("btn-pdf").click();
    for (let i = 0; i < 3; i++) {
      await page.getByTestId("pdf-generate-btn").click();
      await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });
      if (i < 2) {
        await page.getByTestId("pdf-change-style-btn").click();
        await expect(page.getByTestId("pdf-generate-btn")).toBeVisible();
      }
    }
    // Atrás en Listo cierra la ventana y se queda en Inicio
    await page.goBack();
    await expect(page.getByTestId("pdf-export-modal")).toHaveCount(0);
    expect(page.url()).toContain("/admin/dashboard");

    // Ahora un SOLO Atrás sale de Inicio hacia Productos
    await page.goBack();
    await page.waitForURL(/\/admin\/productos/, { timeout: 5000 });

    // 4. Probar también desde Diseño
    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Módulos & Funciones/i }).click();
    const btnDiseno = page.getByTestId("btn-pdf-admin");
    await btnDiseno.scrollIntoViewIfNeeded();
    await btnDiseno.click();
    await expect(page.getByTestId("pdf-export-modal")).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId("pdf-export-modal")).toHaveCount(0);
    expect(page.url()).toContain("/admin/diseno");
  });

  test("V4: Inputs de frase y texto de arriba miden >= 16 px en celular (evita zoom iPhone)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdmin(page, 4);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId("btn-pdf").click();
    await page.getByTestId("pdf-personalizar-toggle").click();

    const fraseSize = await page
      .getByTestId("pdf-frase-input")
      .evaluate((el) => parseFloat(window.getComputedStyle(el).fontSize));
    const campanaSize = await page
      .getByTestId("pdf-campana-input")
      .evaluate((el) => parseFloat(window.getComputedStyle(el).fontSize));

    expect(fraseSize).toBeGreaterThanOrEqual(16);
    expect(campanaSize).toBeGreaterThanOrEqual(16);
  });

  test("V5: Tienda con solo productos de ejemplo desactiva PDF y muestra aviso en Inicio y Diseño", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdmin(page, 4, { productOpts: { isSample: true } });

    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByTestId("btn-pdf")).toBeDisabled();
    await expect(page.getByTestId("pdf-zero-products-notice")).toHaveText(
      "Agrega al menos 1 producto para crear tu PDF",
    );

    await page.goto("/admin/diseno", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Módulos & Funciones/i }).click();
    const btnDiseno = page.getByTestId("btn-pdf-admin");
    await btnDiseno.scrollIntoViewIfNeeded();
    await expect(btnDiseno).toBeDisabled();
    await expect(page.getByTestId("pdf-zero-products-notice")).toHaveText(
      "Agrega al menos 1 producto para crear tu PDF",
    );
  });

  test("V6: Postal 'S/ 14,500' y 'S/ 1,250.50' en tarjeta y página grande tienen todo texto >= 10.5 pt", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.goto("/ayuda", { waitUntil: "domcontentloaded" });

    const pdfBytesArr = await page.evaluate(async () => {
      const mod = await import("/src/lib/pdf-catalogo/index.ts");
      const store = {
        id: "st-v6",
        slug: "zz-audit-v6",
        name: "Joyería Imperial",
        phone: "51999888777",
        countryIso: "PE",
        brandColor: "#8b1d3d",
        plan: "pro",
        planExpiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
        active: true,
        createdAt: "2026-11-01T00:00:00Z",
        whatsappClicks: 0,
        niche: "joyas",
        categories: [{ id: "c1", name: "Anillos", storeId: "st-v6" }],
        products: [
          {
            id: "p-hero-1",
            name: "Anillo Diamante Imperial",
            price: 11900,
            isOnSale: true,
            originalPrice: 14500,
            visible: true,
            categoryId: "c1",
            image: null,
          },
          {
            id: "p-card-2",
            name: "Collar Oro 18K",
            price: 1099.5,
            isOnSale: true,
            originalPrice: 1250.5,
            visible: true,
            categoryId: "c1",
            image: null,
          },
          {
            id: "p-card-3",
            name: "Pulsera Zafiro Real",
            price: 11900,
            isOnSale: true,
            originalPrice: 14500,
            visible: true,
            categoryId: "c1",
            image: null,
          },
          {
            id: "p-card-4",
            name: "Aretes Perla Fina",
            price: 980,
            isOnSale: true,
            originalPrice: 1250.5,
            visible: true,
            categoryId: "c1",
            image: null,
          },
          {
            id: "p-card-5",
            name: "Cadena Plata",
            price: 890,
            isOnSale: true,
            originalPrice: 1150,
            visible: true,
            categoryId: "c1",
            image: null,
          },
        ],
      };
      const res = await mod.crearCatalogoPdf(
        store as unknown as Parameters<typeof mod.crearCatalogoPdf>[0],
        { estilo: "postal" },
      );
      const buf = new Uint8Array(await res.blob.arrayBuffer());
      return Array.from(buf);
    });

    const pdfBytes = new Uint8Array(pdfBytesArr);
    const reporte = await auditarPdf(pdfBytes, { verificarQr: false });

    const dir = captureDir();
    if (dir) {
      const tag = process.env.F75_V6_TAG || "despues";
      const pngs = await renderizarPdfConPdfium(pdfBytes, 2);
      if (pngs[1]) fs.writeFileSync(path.join(dir, `V6-postal-hero-${tag}.png`), pngs[1]);
      if (pngs[2]) fs.writeFileSync(path.join(dir, `V6-postal-tarjeta-${tag}.png`), pngs[2]);
    }

    console.log(
      "[V6] textosMuyChicos =",
      reporte.textosMuyChicos.length,
      reporte.textosMuyChicos.map((t) => `${t.texto}@${t.tamanoPt}pt(p${t.pagina})`),
    );
    expect(reporte.textosMuyChicos).toHaveLength(0);
    expect(reporte.solapesTexto).toHaveLength(0);
    expect(reporte.textosFueraDePagina).toHaveLength(0);
  });

  test("V2 + V3 + V1 (Creando/Faltan) + Capturas p3-v2 con fotos distintas en 360x640, 390x844, 1280x800 y modo oscuro", async ({
    page,
  }) => {
    test.setTimeout(90000);
    let holdPhotos = false;
    let releaseHold: (() => void) | null = null;
    let failSecond = false;

    await setupAdmin(page, 6);
    // Sobrescribir ruta de fotos para poder pausar/fallar en Creando y Faltan
    await page.route(/__f75_v2_photo__\//, async (route) => {
      if (holdPhotos) {
        await new Promise<void>((resolve) => {
          const prev = releaseHold;
          releaseHold = () => {
            prev?.();
            resolve();
          };
        });
      }
      if (failSecond && route.request().url().includes("p-5.jpg")) {
        return route.abort("failed");
      }
      const match = route.request().url().match(/p-(\d+)\.jpg/);
      const idx = match ? Math.max(0, Number(match[1]) - 1) : 0;
      const buf = await getDistinctPhotoBuf(idx);
      return route.fulfill({ status: 200, contentType: "image/jpeg", body: buf });
    });

    for (const vp of [
      { width: 390, height: 844, tag: "390x844" },
      { width: 360, height: 640, tag: "360x640" },
      { width: 1280, height: 800, tag: "1280x800" },
    ]) {
      holdPhotos = false;
      failSecond = false;
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
      await page.evaluate(() => document.documentElement.classList.remove("dark"));

      // 1. Elegir
      await page.getByTestId("btn-pdf").click();
      await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
      await page.waitForTimeout(350);

      // Verificar V2 ancho de portada en 390x844 (~192px)
      if (vp.tag === "390x844") {
        const boxCollapsed = await page.getByTestId("pdf-preview-container").boundingBox();
        expect(boxCollapsed).not.toBeNull();
        expect(boxCollapsed!.width).toBeGreaterThanOrEqual(180);
      }
      await saveShot(page, `estado1-elegir-${vp.tag}.png`);

      // 2. Personalizar abierto con color cambiado → portada sigue fija y visible arriba
      await page.getByTestId("pdf-personalizar-toggle").click();
      await page.getByTestId("pdf-color-b91c1c").click();
      await page.waitForTimeout(400);
      await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
      const boxOpen = await page.getByTestId("pdf-preview-container").boundingBox();
      expect(boxOpen).not.toBeNull();
      expect(boxOpen!.y).toBeGreaterThanOrEqual(0);
      expect(boxOpen!.width).toBeLessThanOrEqual(110);
      await saveShot(page, `estado2-personalizar-color-${vp.tag}.png`);

      // 3. Creando (V3: muestra la portada ya dibujada)
      holdPhotos = true;
      failSecond = true;
      await page.getByTestId("pdf-generate-btn").click();
      await expect(page.getByTestId("pdf-state-creando")).toBeVisible();
      await expect(page.getByTestId("pdf-creating-cover")).toBeVisible();
      await saveShot(page, `estado3-creando-${vp.tag}.png`);

      // En 390x844 probar V1: Atrás en Creando cancela y vuelve a Elegir
      if (vp.tag === "390x844") {
        await page.goBack();
        await expect(page.getByTestId("pdf-generate-btn")).toBeVisible();
        // Relanzar para capturar Faltan y Listo
        await page.getByTestId("pdf-generate-btn").click();
        await expect(page.getByTestId("pdf-state-creando")).toBeVisible();
      }

      // 4. Faltan fotos
      holdPhotos = false;
      releaseHold?.();
      releaseHold = null;
      await expect(page.getByTestId("pdf-state-faltan")).toBeVisible({ timeout: 25000 });
      await saveShot(page, `estado4-faltan-${vp.tag}.png`);

      // 5. Listo (V3: muestra la portada ~198px en 390x844 y botón Descargar visible en 360x640)
      await page.getByTestId("pdf-create-anyway-btn").click();
      await expect(page.getByTestId("pdf-state-listo")).toBeVisible();
      await expect(page.getByTestId("pdf-ready-cover")).toBeVisible();
      if (vp.tag === "390x844") {
        const readyBox = await page.getByTestId("pdf-ready-cover").boundingBox();
        expect(readyBox!.width).toBeGreaterThanOrEqual(185);
      }
      if (vp.tag === "360x640") {
        const dlBox = await page.getByTestId("pdf-download-btn").boundingBox();
        expect(dlBox!.y + dlBox!.height).toBeLessThanOrEqual(640);
      }
      await saveShot(page, `estado5-listo-${vp.tag}.png`);

      // Cerrar con Atrás (V1)
      await page.goBack();
      await expect(page.getByTestId("pdf-export-modal")).toHaveCount(0);
    }

    // Modo oscuro en 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    await page.waitForTimeout(350);
    await saveShot(page, "oscuro-elegir-390.png");
    await page.getByTestId("pdf-personalizar-toggle").click();
    await page.waitForTimeout(250);
    await saveShot(page, "oscuro-personalizar-390.png");
    failSecond = false;
    await page.getByTestId("pdf-generate-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });
    await saveShot(page, "oscuro-listo-390.png");
  });

  test("R1: Tocar Postal y crear a los 0, 100 y 300 ms → Listo muestra la portada de Postal (no Revista)", async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdmin(page, 4);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });

    // Obtener portada de referencia de Postal esperando a que termine su vista previa normal
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    await page.getByTestId("pdf-style-postal").click();
    await page.waitForTimeout(450);
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    const refPostalDataUrl = await page
      .getByTestId("pdf-preview-canvas")
      .evaluate((c) => (c as HTMLCanvasElement).toDataURL("image/png"));
    const refPostalPng = Buffer.from(refPostalDataUrl.split(",")[1], "base64");

    // Volver a Revista para empezar desde Revista en cada intento
    await page.getByTestId("pdf-style-revista").click();
    await page.waitForTimeout(450);
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    await page.getByTestId("pdf-export-modal").getByRole("button", { name: "Cerrar" }).click();

    for (const delayMs of [0, 100, 300]) {
      await page.getByTestId("btn-pdf").click();
      await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
      await expect(page.getByTestId("pdf-style-revista")).toHaveAttribute("aria-checked", "true");

      await page.getByTestId("pdf-style-postal").click();
      if (delayMs > 0) {
        await page.waitForTimeout(delayMs);
      }
      await page.getByTestId("pdf-generate-btn").click();
      await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });
      await expect(page.getByTestId("pdf-ready-cover")).toBeVisible({ timeout: 10000 });

      const readySrc = await page.getByTestId("pdf-ready-cover").getAttribute("src");
      expect(readySrc).toBeTruthy();
      const readyPng = await sharp(Buffer.from(readySrc!.split(",")[1], "base64")).png().toBuffer();
      const cmp = await compararImagenesPng(refPostalPng, readyPng);
      console.log(`[R1 Postal delay=${delayMs}ms] maePct=${cmp.maePct.toFixed(2)}%`);
      expect(cmp.maePct, `Postal delay=${delayMs}ms debe coincidir con referencia Postal`).toBeLessThan(3);

      // Restablecer a Revista antes del siguiente delay
      await page.getByTestId("pdf-change-style-btn").click();
      await page.getByTestId("pdf-style-revista").click();
      await page.waitForTimeout(450);
      await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
      await page.getByTestId("pdf-export-modal").getByRole("button", { name: "Cerrar" }).click();
    }
  });

  test("R1b: Cambiar solo el color en Bloques y crear de inmediato → Listo muestra Bloques con el color nuevo", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdmin(page, 4);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });

    // Referencia de Bloques con color rojo (#b91c1c)
    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    await page.getByTestId("pdf-style-bloques").click();
    await page.waitForTimeout(450);
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    await page.getByTestId("pdf-personalizar-toggle").click();
    await page.getByTestId("pdf-color-b91c1c").click();
    await page.waitForTimeout(450);
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });
    const refBloquesRojoUrl = await page
      .getByTestId("pdf-preview-canvas")
      .evaluate((c) => (c as HTMLCanvasElement).toDataURL("image/png"));
    const refBloquesRojoPng = Buffer.from(refBloquesRojoUrl.split(",")[1], "base64");

    // Volver al color de la tienda y esperar a que termine la vista previa
    await page.getByTestId("pdf-color-store").click();
    await page.waitForTimeout(450);
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });

    // Ahora cambiar a rojo (#b91c1c) y tocar Crear PDF inmediatamente (0 ms)
    await page.getByTestId("pdf-color-b91c1c").click();
    await page.getByTestId("pdf-generate-btn").click();
    await expect(page.getByTestId("pdf-state-listo")).toBeVisible({ timeout: 25000 });
    await expect(page.getByTestId("pdf-ready-cover")).toBeVisible({ timeout: 10000 });

    const readySrc = await page.getByTestId("pdf-ready-cover").getAttribute("src");
    expect(readySrc).toBeTruthy();
    const readyPng = await sharp(Buffer.from(readySrc!.split(",")[1], "base64")).png().toBuffer();
    const cmp = await compararImagenesPng(refBloquesRojoPng, readyPng);
    console.log(`[R1b Bloques color=#b91c1c] maePct=${cmp.maePct.toFixed(2)}%`);
    expect(cmp.maePct, "Bloques con color nuevo debe coincidir con referencia").toBeLessThan(3);
  });

  test("R2: Aviso de color aparece en Revista con foto y NO en los otros 4 estilos", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdmin(page, 4);
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });

    await page.getByTestId("btn-pdf").click();
    await expect(page.getByTestId("pdf-preview-skeleton")).toHaveCount(0, { timeout: 10000 });

    // Revista (con foto) → aviso visible
    await page.getByTestId("pdf-personalizar-toggle").click();
    await expect(page.getByTestId("pdf-color-hint")).toHaveText(
      "En Revista, el color se ve en las páginas de adentro",
    );

    // En los otros 4 estilos → aviso NO aparece
    for (const estilo of ["arco", "bloques", "postal", "vitrina"] as const) {
      await page.getByTestId("pdf-personalizar-toggle").click();
      await page.getByTestId(`pdf-style-${estilo}`).click();
      await page.getByTestId("pdf-personalizar-toggle").click();
      await expect(page.getByTestId("pdf-color-hint")).toHaveCount(0);
    }
  });
});
