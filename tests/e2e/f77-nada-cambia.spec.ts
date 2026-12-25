/**
 * F77 Parte 1 — Prueba permanente de "nada cambia" (auto_contrast: false).
 * Verifica los 17 diseños en Claro y Oscuro + ficha del producto y carrito abiertos:
 * 1. Sin variables F77 (--primary-ink, --f77-on-primary, --price-color, --wa-outline-color)
 * 2. Sin clase .f77-auto-contrast
 * 3. card_bg NO se aplica al catálogo público cuando auto_contrast es false
 * 4. Si se configura F77_NADA_CAMBIA_DIR + F77_NADA_CAMBIA_MODE=write|compare,
 *    compara píxel a píxel contra master (38 vistas: 17x2 + ficha claro/oscuro + carrito claro/oscuro).
 */
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

test.use({ serviceWorkers: "block" });

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";

const DESIGNS = [
  "grid",
  "hero",
  "spotlight",
  "editorial",
  "tiles",
  "magazine",
  "diagonal",
  "banner_grid",
  "bloom_floral",
  "lookbook",
  "bloom_general",
  "bite",
  "nature",
  "arch",
  "overlay",
  "vitrina",
  "perfil",
] as const;

const MODES = [
  {
    id: "claro" as const,
    bg_color: "#ffffff",
    card_bg: "#123456", // valor centinela: NO debe aplicarse con auto_contrast: false
    text_color: "#18181b",
    accent_color: "#e2e8f0",
    is_dark: false,
  },
  {
    id: "oscuro" as const,
    bg_color: "#0b0b0e",
    card_bg: "#123456", // valor centinela: NO debe aplicarse con auto_contrast: false
    text_color: "#f4f4f5",
    accent_color: "#27272a",
    is_dark: true,
  },
];

const DEMO_IMAGES = [
  "/images/demos/boutique-demo/prod_01_polera_crop_jogger_amarillo.webp",
  "/images/demos/boutique-demo/prod_02_abrigo_celeste_largo.webp",
  "/images/demos/boutique-demo/prod_03_vestido_envolvente_floral.webp",
  "/images/demos/boutique-demo/prod_04_vestido_midi_rojo_floral.webp",
];

function makeProducts(storeId: string) {
  return [
    {
      id: "00000000-0000-4000-8000-000000000001",
      store_id: storeId,
      category_id: "cat-1",
      name: "Retro 1 Jordan plomo rojo",
      description: "Edición exclusiva #destacado",
      price: 80,
      original_price: 99,
      is_on_sale: true,
      image: DEMO_IMAGES[0],
      images: [DEMO_IMAGES[0]],
      card_image_ext: null,
      variations: [],
      visible: true,
      is_sample: false,
      sort_order: 1,
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      store_id: storeId,
      category_id: "cat-1",
      name: "Retro 1 Jordan plomo negro",
      description: "Acabado premium para uso diario.",
      price: 80,
      original_price: 99,
      is_on_sale: true,
      image: DEMO_IMAGES[1],
      images: [DEMO_IMAGES[1]],
      card_image_ext: null,
      variations: [],
      visible: true,
      is_sample: false,
      sort_order: 2,
    },
    {
      id: "00000000-0000-4000-8000-000000000003",
      store_id: storeId,
      category_id: "cat-2",
      name: "Retro 1 Jordan charol",
      description: "Brillo sutil y horma cómoda.",
      price: 80,
      original_price: null,
      is_on_sale: false,
      image: DEMO_IMAGES[2],
      images: [DEMO_IMAGES[2]],
      card_image_ext: null,
      variations: [],
      visible: true,
      is_sample: false,
      sort_order: 3,
    },
    {
      id: "00000000-0000-4000-8000-000000000004",
      store_id: storeId,
      category_id: "cat-2",
      name: "Retro 1 Jordan arena",
      description: "Diseño versátil de temporada.",
      price: 85,
      original_price: null,
      is_on_sale: false,
      image: DEMO_IMAGES[3],
      images: [DEMO_IMAGES[3]],
      card_image_ext: null,
      variations: [],
      visible: true,
      is_sample: false,
      sort_order: 4,
    },
  ];
}

async function mockLegacyStore(
  page: Page,
  design: string,
  mode: (typeof MODES)[number]
) {
  const slug = `zz-audit-nc-${design}-${mode.id}`;
  const storeId = `mock-${slug}`;
  const products = makeProducts(storeId);

  const payload = {
    id: storeId,
    slug,
    name: "GIOSATHI EXCLUSIVIDAD",
    phone: "51999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2027-01-15T00:00:00.000Z",
    subscription_status: "active",
    active: true,
    is_published: true,
    paused: false,
    estilo_anterior: false,
    auto_contrast: false,
    model: design,
    niche: "calzado",
    brand_color: "#d9a817",
    bg_color: mode.bg_color,
    card_bg: mode.card_bg,
    text_color: mode.text_color,
    accent_color: mode.accent_color,
    is_dark: mode.is_dark,
    photo_format: "square",
    show_featured: true,
    show_discount_pct: false,
    wholesale_enabled: false,
    price_filter_enabled: false,
    price_bounds: null,
    libro_reclamaciones_activo: false,
    show_dizi_branding: false,
    banner_title: "Colección Exclusiva",
    banner_tagline: "Mira nuestro catálogo y pide por WhatsApp",
    created_at: "2026-10-01T12:00:00.000Z",
    categories: [
      { id: "cat-1", name: "Zapatillas", sort_order: 1, product_count: 2 },
      { id: "cat-2", name: "Clásicos", sort_order: 2, product_count: 2 },
    ],
    products,
    total_products_count: products.length,
    catalog_total_count: products.length,
  };

  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const url = route.request().url();
    if (url.includes("/rpc/get_public_store_products")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload.products),
      });
    }
    if (url.includes("/rpc/get_public_store")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  return slug;
}

async function assertNoF77Artifacts(page: Page, label: string) {
  const check = await page.evaluate(() => {
    const autoContrastEls = document.querySelectorAll(".f77-auto-contrast").length;
    const styledEls = Array.from(document.querySelectorAll<HTMLElement>("[style]"));
    const forbiddenVars: string[] = [];
    let cardBgSentinelFound = false;

    for (const el of styledEls) {
      for (const v of ["--primary-ink", "--f77-on-primary", "--price-color", "--wa-outline-color"]) {
        if (el.style.getPropertyValue(v).trim() !== "") {
          forbiddenVars.push(v);
        }
      }
      const styleText = el.getAttribute("style") || "";
      if (styleText.toLowerCase().includes("#123456") || styleText.includes("18, 52, 86")) {
        cardBgSentinelFound = true;
      }
    }

    return { autoContrastEls, forbiddenVars, cardBgSentinelFound };
  });

  expect(check.autoContrastEls, `${label}: no debe existir .f77-auto-contrast`).toBe(0);
  expect(check.forbiddenVars, `${label}: no debe inyectar variables F77`).toEqual([]);
  expect(check.cardBgSentinelFound, `${label}: card_bg no debe aplicarse con auto_contrast: false`).toBe(
    false
  );
}

async function waitForStableRender(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = Array.from(document.querySelectorAll("img"));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve(), { once: true });
          img.addEventListener("error", () => resolve(), { once: true });
          setTimeout(resolve, 3000);
        });
      })
    );
  });
  await page.waitForTimeout(500);
}

async function handleBaselineScreenshot(page: Page, name: string) {
  const dir = process.env.F77_NADA_CAMBIA_DIR;
  const mode = process.env.F77_NADA_CAMBIA_MODE;
  if (!dir || !mode) return;

  fs.mkdirSync(dir, { recursive: true });
  const pngPath = path.join(dir, `${name}.png`);
  const stylesPath = path.join(dir, `${name}.styles.json`);

  const computedStyles = await page.evaluate(() => {
    const out: Array<{ tag: string; text: string; color: string; bg: string; border: string }> = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.opacity === "0") continue;
      const text = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3)
        .map((n) => (n.textContent || "").trim())
        .join(" ")
        .trim();
      if (!text && el.tagName !== "BUTTON" && el.tagName !== "A") continue;
      out.push({
        tag: el.tagName,
        text: text.slice(0, 40),
        color: cs.color,
        bg: cs.backgroundColor,
        border: cs.borderColor,
      });
    }
    return out;
  });

  const actual = await page.screenshot({ fullPage: false, animations: "disabled" });

  if (mode === "write") {
    fs.writeFileSync(pngPath, actual);
    fs.writeFileSync(stylesPath, JSON.stringify(computedStyles));
    return;
  }
  if (mode === "compare") {
    expect(fs.existsSync(stylesPath), `Falta baseline de estilos de master: ${stylesPath}`).toBe(
      true
    );
    const expectedStyles = JSON.parse(fs.readFileSync(stylesPath, "utf8"));
    expect(computedStyles, `Diferencia de estilos computados contra master en ${name}`).toEqual(
      expectedStyles
    );

    expect(fs.existsSync(pngPath), `Falta baseline PNG de master: ${pngPath}`).toBe(true);
    const expected = fs.readFileSync(pngPath);
    if (!actual.equals(expected)) {
      const [p1, p2] = await Promise.all([
        sharp(expected).raw().toBuffer({ resolveWithObject: true }),
        sharp(actual).raw().toBuffer({ resolveWithObject: true }),
      ]);
      expect(p2.info.width).toBe(p1.info.width);
      expect(p2.info.height).toBe(p1.info.height);
      const totalPx = p1.info.width * p1.info.height;
      const ch = p1.info.channels;
      let diffPx = 0;
      for (let i = 0; i < p1.data.length; i += ch) {
        for (let c = 0; c < ch; c++) {
          if (Math.abs(p1.data[i + c] - p2.data[i + c]) > 0) {
            diffPx++;
            break;
          }
        }
      }
      const ratio = diffPx / totalPx;
      if (ratio > 0.0001) {
        const diffPath = path.join(dir, `${name}.actual.png`);
        fs.writeFileSync(diffPath, actual);
      }
      expect(
        ratio,
        `Diferencia visual contra master en ${name}.png: ${diffPx}/${totalPx} px (${(ratio * 100).toFixed(5)}%)`
      ).toBeLessThanOrEqual(0.0001);
    }
  }
}

test.describe.configure({ mode: "parallel" });

test.describe("F77 Parte 1 — Nada cambia con auto_contrast: false (17 diseños x claro/oscuro + ficha y carrito)", () => {
  for (const design of DESIGNS) {
    for (const mode of MODES) {
      test(`${design} ${mode.id}: sin variables F77 y sin cambios visuales`, async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 812 });
        const slug = await mockLegacyStore(page, design, mode);

        await page.goto(`/t/${slug}`, { waitUntil: "domcontentloaded" });
        await expect(page.getByText("Retro 1 Jordan plomo rojo").first()).toBeVisible({
          timeout: 20000,
        });
        await waitForStableRender(page);

        await assertNoF77Artifacts(page, `${design} ${mode.id}`);
        await handleBaselineScreenshot(page, `design-${design}-${mode.id}`);
      });
    }
  }

  for (const mode of MODES) {
    test(`VENTANAS grid ${mode.id}: ficha del producto y carrito abiertos sin cambios`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      const slug = await mockLegacyStore(page, "grid", mode);

      await page.goto(`/t/${slug}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByText("Retro 1 Jordan plomo rojo").first()).toBeVisible({
        timeout: 20000,
      });
      await waitForStableRender(page);

      // 1. Ficha del producto abierta
      await page.locator("article").first().click();
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 8000 });
      await expect(page.getByText("Descripción").first()).toBeVisible({ timeout: 8000 });
      await waitForStableRender(page);

      await assertNoF77Artifacts(page, `ficha ${mode.id}`);
      await handleBaselineScreenshot(page, `ficha-${mode.id}`);

      // 2. Añadir al carrito y abrir carrito
      await page.getByRole("button", { name: /a[ñn]adir|agregar/i }).last().click({ force: true });
      await page.waitForTimeout(400);
      const cartBtn = page.getByLabel("Ver carrito").first();
      if (!(await page.getByText("Tu pedido").first().isVisible())) {
        await cartBtn.click({ force: true });
      }
      await expect(page.getByText("Tu pedido").first()).toBeVisible({ timeout: 8000 });
      await waitForStableRender(page);

      await assertNoF77Artifacts(page, `carrito ${mode.id}`);
      await handleBaselineScreenshot(page, `carrito-${mode.id}`);
    });
  }
});
