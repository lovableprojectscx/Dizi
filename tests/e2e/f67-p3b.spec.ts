import { test, expect, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const USER_ID = "00000000-0000-4000-8000-00000000f67b";
const STORE_ID = "00000000-0000-4000-8000-00000000f67c";

function savePath(fileName: string): string | null {
  const dir = process.env.F67_P3B_CAPTURE_DIR;
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, fileName);
}

function makeFakeJwt() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: USER_ID,
      email: "zz-audit-f67p3b@testdizi.com",
      exp: 9999999999,
      app_metadata: { provider: "email", role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Kevin Cell" },
    }),
  ).toString("base64url");
  return `${header}.${payload}.mock-signature`;
}

function makeAuthSession() {
  return {
    access_token: makeFakeJwt(),
    refresh_token: "mock-refresh-f67p3b",
    expires_in: 3600000,
    expires_at: 9999999999,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-f67p3b@testdizi.com",
      app_metadata: { provider: "email", providers: ["email"], role: "store_owner" },
      user_metadata: { role: "store_owner", full_name: "Kevin Cell" },
      created_at: "2026-10-01T00:00:00.000Z",
    },
  };
}

function makeStore() {
  return {
    id: STORE_ID,
    owner_id: USER_ID,
    user_id: USER_ID,
    slug: "zz-audit-f67p3b",
    name: "Kevin Cell",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: "/images/demos/celulares-demo/logo.webp",
    plan: "pro",
    plan_expires_at: "2026-12-20T15:00:00.000Z",
    subscription_status: "trial",
    es_interna: false,
    model: "grid",
    niche: "tecnologia",
    brand_color: "#1D4ED8",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#dbeafe",
    border_radius: "12px",
    img_shape: "rounded",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    banner_image: null,
    banners: [],
    active: true,
    is_published: true,
    created_at: "2026-11-25T15:00:00.000Z",
    updated_at: "2026-12-10T00:00:00.000Z",
    whatsapp_clicks: 12,
    views: 88,
    show_featured: true,
    onboarding_completed: true,
    bio_links_enabled: true,
    categories: [{ id: `${STORE_ID}-cat-1`, store_id: STORE_ID, name: "Celulares", sort_order: 0 }],
    products: [
      {
        id: `${STORE_ID}-prod-1`,
        store_id: STORE_ID,
        name: "iPhone 15 Pro 256GB",
        price: 4299,
        original_price: 4699,
        is_on_sale: true,
        category_id: `${STORE_ID}-cat-1`,
        image: "/images/demos/celulares-demo/prod_01_smartphone_pro.webp",
        visible: true,
        is_sample: false,
        sort_order: 1,
        tags: [],
        variations: [],
        wholesale_tiers: [],
      },
      {
        id: `${STORE_ID}-prod-2`,
        store_id: STORE_ID,
        name: "Combo Regalo Audífonos + Cargador",
        price: 189,
        original_price: null,
        is_on_sale: false,
        category_id: `${STORE_ID}-cat-1`,
        image: "/images/demos/celulares-demo/prod_03_auriculares_pro.webp",
        visible: true,
        is_sample: false,
        sort_order: 2,
        tags: [],
        variations: [],
        wholesale_tiers: [],
      },
      {
        id: `${STORE_ID}-prod-3`,
        store_id: STORE_ID,
        name: "Cargador Rápido USB-C 35W",
        price: 79,
        original_price: null,
        is_on_sale: false,
        category_id: `${STORE_ID}-cat-1`,
        image: "/images/demos/celulares-demo/prod_06_cargador_gan.webp",
        visible: true,
        is_sample: false,
        sort_order: 3,
        tags: [],
        variations: [],
        wholesale_tiers: [],
      },
    ],
  };
}

async function setupMarketingMocks(page: Page) {
  const session = makeAuthSession();
  const storeObj = makeStore();
  const shareEventInserts: any[] = [];

  await page.clock.install({ time: new Date("2026-12-13T17:00:00.000Z") });

  await page.route("**/api/time*", async (route: Route) => {
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ now: new Date("2026-12-13T17:00:00.000Z").getTime() }),
    });
  });

  await page.addInitScript(
    ({ sess, host, id }) => {
      const ref = host.split(".")[0];
      localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(sess));
      const limaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(
        new Date(),
      );
      localStorage.setItem(`dizi_bono_navideno_seen_${id}`, limaToday);
      const writes: string[] = [];
      (window as any).__clipboardWrites = writes;
      if (navigator.clipboard) {
        navigator.clipboard.writeText = async (txt: string) => {
          writes.push(txt);
        };
      }
    },
    { sess: session, host: SUPA_HOST, id: STORE_ID },
  );

  await page.route(`https://${SUPA_HOST}/**`, async (route: Route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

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
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([storeObj]),
      });
    }
    if (url.includes("/rest/v1/share_events") && method === "POST") {
      shareEventInserts.push(req.postDataJSON());
      return route.fulfill({ status: 201, contentType: "application/json", body: "[]" });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  return { shareEventInserts };
}

test.use({ serviceWorkers: "block" });

test.describe("F67-P3B · Promociona, Navidad y ShareImageDialog en móvil (390×844)", () => {
  test("1. Promociona arriba en 390×844: catálogo compacto, 'Ideas para vender' y 'Elige un producto' en la primera pantalla", async ({
    page,
  }) => {
    await setupMarketingMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/marketing", { waitUntil: "networkidle" });

    const catalogCard = page.getByTestId("catalog-image-card");
    await expect(catalogCard).toBeVisible();
    await expect(catalogCard).toHaveAttribute("data-compact", "true");
    await expect(catalogCard.getByRole("button", { name: /compartir catálogo/i })).toBeVisible();

    const ideasSection = page.getByTestId("promo-ideas-section");
    await expect(ideasSection).toBeVisible();

    const productGrid = page.getByTestId("marketing-product-grid");
    await expect(productGrid).toBeVisible();
    await expect(productGrid).toContainText("historia, publicación o cuadrada");

    // Verificar en la primera pantalla (390x844, encima de la barra móvil de 64px => y < 780)
    const ideasBox = await ideasSection.boundingBox();
    const gridHeadingBox = await productGrid.getByRole("heading", { name: "Elige un producto" }).boundingBox();
    const firstCardBox = await productGrid.getByTestId("marketing-product-card").first().boundingBox();

    expect(ideasBox).not.toBeNull();
    expect(gridHeadingBox).not.toBeNull();
    expect(firstCardBox).not.toBeNull();
    expect(ideasBox!.y).toBeLessThan(780);
    expect(gridHeadingBox!.y + gridHeadingBox!.height).toBeLessThan(780);
    expect(firstCardBox!.y).toBeLessThan(780);

    // Sin overflow horizontal
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const p = savePath("despues-promociona-arriba-390.png");
    if (p) await page.screenshot({ path: p, fullPage: false });
  });

  test("2. 'Crear para Navidad' deja elegir producto, abre con texto y diseño navideño y descarga con botones visibles sin scroll", async ({
    page,
  }) => {
    const tracker = await setupMarketingMocks(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/marketing", { waitUntil: "networkidle" });

    // Clic en "Crear para Navidad"
    await page.getByRole("button", { name: /crear para navidad/i }).click();

    // Debe abrir selector de producto
    const picker = page.getByTestId("idea-product-picker-dialog");
    await expect(picker).toBeVisible();
    await expect(picker).toContainText("Elige un producto para Navidad");

    const pPicker = savePath("despues-navidad-elegir-producto-390.png");
    if (pPicker) await page.screenshot({ path: pPicker, fullPage: false });

    // Elegir iPhone 15 Pro 256GB
    await picker.getByTestId("idea-picker-product-option").filter({ hasText: "iPhone 15 Pro 256GB" }).click();

    // Se abre ShareImageDialog con estilo "Navidad" seleccionado y etiqueta opcional vacía (F67-P3C)
    const dialog = page.getByTestId("share-image-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Imagen para Navidad");
    await expect(dialog.getByRole("button", { name: /^Navidad/i })).toHaveClass(/border-primary/);
    await expect(dialog.getByTestId("share-promo-badge-input")).toHaveValue("");

    // Etiquetas de tamaño limpias (sin 9:16, 4:5, 1:1)
    await expect(dialog.getByRole("button", { name: "Historia", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Publicación", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cuadrada", exact: true })).toBeVisible();
    await expect(dialog).not.toContainText("(9:16)");
    await expect(dialog).not.toContainText("(4:5)");
    await expect(dialog).not.toContainText("(1:1)");

    // Botón principal visible en el viewport sin hacer scroll dentro del modal
    const footerBtn = dialog.getByTestId("share-dialog-footer").getByRole("button").first();
    await expect(footerBtn).toBeEnabled({ timeout: 15000 });
    const footerBox = await footerBtn.boundingBox();
    expect(footerBox).not.toBeNull();
    expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(844);

    // Verificar contraste oscuro (text-dizi-ink) sobre coral
    const btnColors = await footerBtn.evaluate((el) => {
      const s = window.getComputedStyle(el);
      return { color: s.color, bg: s.backgroundColor };
    });
    expect(btnColors.color).not.toBe("rgb(255, 255, 255)");

    const pImg = savePath("despues-navidad-modal-imagen-390.png");
    if (pImg) await page.screenshot({ path: pImg, fullPage: false });

    // Paso 2: Texto navideño y emojis sin recorte horizontal
    await dialog.getByTestId("share-step-texto").click();
    const textarea = dialog.getByTestId("share-caption-textarea");
    await expect(textarea).toBeVisible();
    await expect(textarea).toHaveValue(/🎄 Especial de Navidad en Kevin Cell/);
    const taClass = await textarea.getAttribute("class");
    expect(taClass).not.toContain("font-mono");

    const emojiList = dialog.getByTestId("share-emoji-list");
    await expect(emojiList).toContainText("🎄");
    const emojiOverflow = await emojiList.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(emojiOverflow).toBeLessThanOrEqual(1);

    const pTxt = savePath("despues-navidad-modal-texto-390.png");
    if (pTxt) await page.screenshot({ path: pTxt, fullPage: false });

    // Descargar imagen desde el pie fijo
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: /descargar imagen/i }).click(),
    ]);
    expect(download.suggestedFilename()).toContain("zz-audit-f67p3b");
    await expect.poll(() => tracker.shareEventInserts.length).toBeGreaterThanOrEqual(1);
    expect(tracker.shareEventInserts[0]?.source).toBe("marketing");
  });

  test("3. Estilo 'Etiqueta' muestra título largo completo, no recarga foto al cambiar estilo/tamaño y mantiene botones visibles", async ({
    page,
  }) => {
    await setupMarketingMocks(page);

    let auricularesFetches = 0;
    await page.route(/prod_03_auriculares_pro\.webp/, async (route) => {
      auricularesFetches += 1;
      await route.continue();
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/marketing", { waitUntil: "networkidle" });

    // Abrir producto con título de 2 líneas: "Combo Regalo Audífonos + Cargador"
    const comboCard = page
      .getByTestId("marketing-product-card")
      .filter({ hasText: "Combo Regalo Audífonos + Cargador" });
    await comboCard.click();

    const dialog = page.getByTestId("share-image-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: /descargar imagen/i })).toBeEnabled({
      timeout: 15000,
    });
    await page.waitForTimeout(300);

    const pCombo = savePath("despues-modal-combo-etiqueta-390.png");
    if (pCombo) await page.screenshot({ path: pCombo, fullPage: false });

    const fetchesOnOpen = auricularesFetches;
    expect(fetchesOnOpen).toBeGreaterThanOrEqual(1);

    // Cambiar de estilo y tamaño varias veces -> 0 recargas adicionales
    await dialog.getByRole("button", { name: /editorial/i }).click();
    await dialog.getByRole("button", { name: /marco de color/i }).click();
    await dialog.getByRole("button", { name: "Publicación", exact: true }).click();
    await dialog.getByRole("button", { name: "Cuadrada", exact: true }).click();
    await dialog.getByRole("button", { name: /etiqueta/i }).click();
    await dialog.getByRole("button", { name: "Historia", exact: true }).click();
    await page.waitForTimeout(250);

    expect(auricularesFetches).toBe(fetchesOnOpen);
  });

  test("4. Catálogo: texto editable antes de compartir, un solo toast y error visible con Reintentar si fallan fotos", async ({
    page,
  }) => {
    await setupMarketingMocks(page);

    let failCatalogPhotos = true;
    await page.route(/prod_.*\.webp/, async (route) => {
      if (failCatalogPhotos) {
        return route.abort("failed");
      }
      return route.continue();
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/marketing", { waitUntil: "networkidle" });

    // 1. Error visible con botón Reintentar cuando fallan fotos del collage
    const errorBox = page.getByTestId("catalog-image-error");
    await expect(errorBox).toBeVisible({ timeout: 10000 });
    const retryBtn = errorBox.getByRole("button", { name: /reintentar/i });
    await expect(retryBtn).toBeVisible();

    const pErr = savePath("despues-catalogo-error-390.png");
    if (pErr) await page.screenshot({ path: pErr, fullPage: false });

    // Restaurar fotos y reintentar
    failCatalogPhotos = false;
    await retryBtn.click();
    await expect(errorBox).toHaveCount(0, { timeout: 10000 });

    // 2. Abrir modal de edición del catálogo, editar texto y compartir (1 solo toast)
    const catalogCard = page.getByTestId("catalog-image-card");
    await catalogCard.getByRole("button", { name: /editar/i }).click();

    const catDialog = page.getByTestId("catalog-image-dialog");
    await expect(catDialog).toBeVisible();
    const textInput = catDialog.locator("#catalog-share-text-input");
    await textInput.fill("🎄 Catálogo navideño Kevin Cell listo por WhatsApp");

    const pCatDlg = savePath("despues-catalogo-modal-390.png");
    if (pCatDlg) await page.screenshot({ path: pCatDlg, fullPage: false });

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      catDialog.getByRole("button", { name: /compartir catálogo/i }).click(),
    ]);
    expect(download.suggestedFilename()).toContain("catalogo-zz-audit-f67p3b");

    // Esperar el UNICO toast de cierre (se emite después de descargar y copiar) y verificar portapapeles
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(1, { timeout: 10000 });
    const copied = await page.evaluate(() => (window as any).__clipboardWrites);
    expect(copied).toContain("🎄 Catálogo navideño Kevin Cell listo por WhatsApp");
  });
});
