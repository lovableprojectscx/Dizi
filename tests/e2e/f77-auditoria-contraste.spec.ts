/**
 * F77 Parte 1 — Auditoría permanente de contraste real (4.5 texto / 3.0 íconos de botón).
 * Basada en la auditoría de Claude (24 dic 2026) y ampliada con:
 * - Modos Claro, Suave y Oscuro
 * - Marcas #d9a817, #740f1c, #faf8bb y #0771f3
 * - Catálogo, ficha del producto, carrito, filtros abiertos, categoría activa y Libro de Reclamaciones
 * - Capturas a 375 px de ficha y carrito (Claro y Oscuro) en capturas-f77/
 *
 * Únicas excepciones permitidas (no dependen del color de marca):
 * 1. Etiqueta roja "Oferta" / "SALE" / "ECO-OFERTA" (rojo fijo del sistema, 3.81).
 * 2. Número/badge del carrito si es rojo fijo o contador flotante del sistema (no depende de marca).
 * 3. Precio tachado (`line-through`).
 * 4. Texto/íconos pintados sobre fotografías o gradientes de foto.
 */
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test.use({ serviceWorkers: "block" });

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const CAPTURES_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f77";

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

type ModeId = "claro" | "suave" | "oscuro";

interface ModeConfig {
  id: ModeId;
  bg_color: string;
  card_bg: string;
  text_color: string;
  accent_color: string;
  is_dark: boolean;
}

function getModeConfig(modeId: ModeId, brandHex: string): ModeConfig {
  if (modeId === "oscuro") {
    return {
      id: "oscuro",
      bg_color: "#0b0b0e",
      card_bg: "#17171c",
      text_color: "#f4f4f5",
      accent_color: "#27272a",
      is_dark: true,
    };
  }
  if (modeId === "suave") {
    // Mezcla 5% del color de marca sobre blanco (igual que buildLogoPalettes)
    const r = parseInt(brandHex.slice(1, 3), 16);
    const g = parseInt(brandHex.slice(3, 5), 16);
    const b = parseInt(brandHex.slice(5, 7), 16);
    const mix = (c: number) =>
      Math.round(255 * 0.95 + c * 0.05)
        .toString(16)
        .padStart(2, "0");
    return {
      id: "suave",
      bg_color: `#${mix(r)}${mix(g)}${mix(b)}`,
      card_bg: "#ffffff",
      text_color: "#18181b",
      accent_color: "#e2e8f0",
      is_dark: false,
    };
  }
  return {
    id: "claro",
    bg_color: "#ffffff",
    card_bg: "#f8fafc",
    text_color: "#18181b",
    accent_color: "#e2e8f0",
    is_dark: false,
  };
}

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
      name: "Retro 1 Jordan plomo blanco",
      description: "Clásico combinable.",
      price: 80,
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

async function mockAuditStore(
  page: Page,
  model: (typeof DESIGNS)[number],
  mode: ModeConfig,
  brand: string,
  autoContrast = true,
  opts: { withFilters?: boolean; withLibro?: boolean } = {},
) {
  const slug = `zz-audit-f77-aud-${model}-${mode.id}`;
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
    auto_contrast: autoContrast,
    model,
    niche: "calzado",
    brand_color: brand,
    bg_color: mode.bg_color,
    card_bg: mode.card_bg,
    text_color: mode.text_color,
    accent_color: mode.accent_color,
    is_dark: mode.is_dark,
    photo_format: "square",
    show_featured: true,
    show_discount_pct: false,
    wholesale_enabled: false,
    price_filter_enabled: Boolean(opts.withFilters),
    price_bounds: opts.withFilters ? { min: 50, max: 150 } : null,
    libro_reclamaciones_activo: Boolean(opts.withLibro),
    empresa_ruc: opts.withLibro ? "20123456789" : null,
    empresa_razon_social: opts.withLibro ? "Giosathi SAC" : null,
    empresa_direccion: opts.withLibro ? "Av. Prueba 123, Lima" : null,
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

/**
 * Auditoría DOM estricta: exige >= 4.5 en texto y >= 3.0 en íconos de botón.
 * Excepciones documentadas (no dependen del color de marca):
 * - Etiqueta roja "Oferta" / "SALE" (bg-red-500, contraste 3.81 fijo del sistema)
 * - Precio tachado (`line-through`)
 * - Badge numérico rojo del carrito (bg-red-500)
 * - Texto o íconos sobre fotografías / gradientes de imagen
 */
const AUDIT_DOM = () => {
  const parseCss = (c: string) => {
    const cv =
      (window as any).__cv ||
      ((window as any).__cv = document
        .createElement("canvas")
        .getContext("2d", { willReadFrequently: true }));
    cv.canvas.width = 1;
    cv.canvas.height = 1;
    cv.clearRect(0, 0, 1, 1);
    cv.fillStyle = "#000";
    cv.fillStyle = c;
    cv.fillRect(0, 0, 1, 1);
    const d = cv.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const lum = (c: number[]) => {
    const f = (v: number) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const over = (a: number[], b: number[]) =>
    [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);

  const violations: string[] = [];
  for (const el of Array.from(document.querySelectorAll("body *")) as HTMLElement[]) {
    const ownText = Array.from(el.childNodes).some(
      (n) => n.nodeType === 3 && n.textContent!.trim(),
    );
    const isBtnSvg = el.tagName === "svg" && Boolean(el.closest("button"));
    if (!ownText && !isBtnSvg) continue;

    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;

    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity < 0.2) continue;

    // Excepción 1: precio tachado (line-through)
    if (cs.textDecorationLine.includes("line-through")) continue;

    const cls = String((el.closest("button") || el).getAttribute("class") || "");
    const elCls = String(el.getAttribute("class") || "");
    const textSample = (
      el.textContent ||
      el.closest("button")?.getAttribute("aria-label") ||
      ""
    )
      .trim()
      .slice(0, 26);

    // Excepción 2: etiqueta roja "Oferta" / "SALE" y badge rojo del carrito (no dependen de la marca)
    if (
      (elCls.includes("bg-red-500") || el.closest(".bg-red-500")) &&
      (/^(oferta|sale|\d+)$/i.test(textSample) || isBtnSvg)
    ) {
      continue;
    }

    // Excepción 3: elementos sobre fotografías o gradientes de imagen
    let cur: HTMLElement | null = el;
    const stack: number[][] = [];
    let overImage = false;
    while (cur) {
      const c = getComputedStyle(cur);
      if (c.backgroundImage !== "none" && cur !== el) {
        overImage = true;
        break;
      }
      const b = parseCss(c.backgroundColor);
      if (b[3] > 0) {
        stack.push(b);
        if (b[3] >= 0.999) break;
      }
      if (
        c.position === "absolute" &&
        cur.parentElement?.querySelector(":scope > img, :scope > div > img")
      ) {
        overImage = stack.length === 0 || stack[stack.length - 1][3] < 0.6;
        if (overImage) break;
      }
      cur = cur.parentElement;
    }
    if (overImage) continue;

    let bg = [255, 255, 255, 1];
    for (const b of stack.reverse()) bg = over(b, bg);
    const fg = over(parseCss(cs.color), bg);
    const l1 = lum(fg);
    const l2 = lum(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const minRequired = isBtnSvg ? 3.0 : 4.5;

    if (ratio < minRequired) {
      violations.push(
        `${ratio.toFixed(2)} ${el.tagName} "${textSample}" ${cs.color}/${bg
          .slice(0, 3)
          .map(Math.round)} .${cls.slice(0, 60)}`,
      );
    }
  }
  return Array.from(new Set(violations));
};

test.describe("F77 Remate — Auditoría estricta de contraste (lista vacía obligatoria)", () => {
  test.beforeAll(() => {
    fs.mkdirSync(CAPTURES_DIR, { recursive: true });
  });

  // 1. Los 17 diseños en Claro y Oscuro con #d9a817 y #740f1c (catálogo + ficha)
  for (const model of DESIGNS) {
    for (const modeId of ["claro", "oscuro"] as const) {
      for (const brand of ["#d9a817", "#740f1c"]) {
        test(`AUD ${model} ${modeId} ${brand}: catálogo y ficha sin fallos de contraste`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: 375, height: 812 });
          const mode = getModeConfig(modeId, brand);
          const slug = await mockAuditStore(page, model, mode, brand, true);
          await page.goto(`/t/${slug}`, { waitUntil: "domcontentloaded" });
          await expect(page.getByText("Retro 1 Jordan plomo rojo").first()).toBeVisible({
            timeout: 20000,
          });
          await page.waitForTimeout(300);

          const catalogViolations = await page.evaluate(AUDIT_DOM);
          expect(
            catalogViolations,
            `Catálogo ${model} ${modeId} ${brand}`,
          ).toEqual([]);

          // Abrir ficha del producto
          await page.getByText("Retro 1 Jordan charol").first().click({ force: true });
          await expect(page.getByText("Brillo sutil y horma cómoda.").first()).toBeVisible({
            timeout: 8000,
          });
          await page.waitForTimeout(300);

          const modalViolations = await page.evaluate(AUDIT_DOM);
          expect(
            modalViolations,
            `Ficha ${model} ${modeId} ${brand}`,
          ).toEqual([]);
        });
      }
    }
  }

  // 2. Suave + marcas #faf8bb y #0771f3 + categoría activa + filtros + carrito + Libro de Reclamaciones
  for (const [modeId, brand] of [
    ["claro", "#d9a817"],
    ["suave", "#faf8bb"],
    ["oscuro", "#740f1c"],
    ["suave", "#0771f3"],
    ["oscuro", "#d9a817"],
  ] as Array<[ModeId, string]>) {
    test(`VENTANAS grid ${modeId} ${brand}: categoría activa, filtros, ficha, carrito y Libro de Reclamaciones`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      const mode = getModeConfig(modeId, brand);
      const slug = await mockAuditStore(page, "grid", mode, brand, true, {
        withFilters: true,
        withLibro: true,
      });

      await page.goto(`/t/${slug}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByText("Retro 1 Jordan plomo rojo").first()).toBeVisible({
        timeout: 20000,
      });
      await page.waitForTimeout(300);
      expect(await page.evaluate(AUDIT_DOM), `Base ${modeId} ${brand}`).toEqual([]);

      // 1. Filtros abiertos + seleccionar categoría activa "Zapatillas"
      const filterBtn = page.locator("button:visible", { hasText: /filtr/i }).first();
      await expect(filterBtn).toBeVisible({ timeout: 8000 });
      await filterBtn.click({ force: true });
      await page.waitForTimeout(400);
      expect(await page.evaluate(AUDIT_DOM), `Filtros ${modeId} ${brand}`).toEqual([]);

      const catBtn = page.locator("button:visible", { hasText: /Zapatillas/i }).first();
      await expect(catBtn).toBeVisible({ timeout: 8000 });
      await catBtn.click({ force: true });
      await page.waitForTimeout(250);
      expect(await page.evaluate(AUDIT_DOM), `Filtros cat activa ${modeId} ${brand}`).toEqual([]);

      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 5000 });
      await page.waitForTimeout(250);
      expect(await page.evaluate(AUDIT_DOM), `Cat activa ${modeId} ${brand}`).toEqual([]);

      // 2. Abrir ficha del producto visible ("Retro 1 Jordan plomo rojo" está en Zapatillas)
      await page.locator("article").first().click();
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 8000 });
      await expect(page.getByText("Descripción").first()).toBeVisible({
        timeout: 8000,
      });
      await page.waitForTimeout(300);
      expect(await page.evaluate(AUDIT_DOM), `Ficha ${modeId} ${brand}`).toEqual([]);

      // Captura de ficha para Giosathi Claro y Oscuro
      if (
        brand === "#d9a817" &&
        (modeId === "claro" || modeId === "oscuro") &&
        fs.existsSync(CAPTURES_DIR)
      ) {
        await page.screenshot({
          path: path.join(CAPTURES_DIR, `ficha-${modeId}.png`),
          fullPage: false,
        });
      }

      // 3. Añadir al carrito y abrir carrito
      await page.getByRole("button", { name: /a[ñn]adir|agregar/i }).last().click({ force: true });
      await page.waitForTimeout(400);
      const cartBtn = page.getByLabel("Ver carrito").first();
      if (!(await page.getByText("Tu pedido").first().isVisible())) {
        await cartBtn.click({ force: true });
      }
      await expect(page.getByText("Tu pedido").first()).toBeVisible({ timeout: 8000 });
      await page.waitForTimeout(300);
      expect(await page.evaluate(AUDIT_DOM), `Carrito ${modeId} ${brand}`).toEqual([]);

      if (
        brand === "#d9a817" &&
        (modeId === "claro" || modeId === "oscuro") &&
        fs.existsSync(CAPTURES_DIR)
      ) {
        await page.screenshot({
          path: path.join(CAPTURES_DIR, `carrito-${modeId}.png`),
          fullPage: false,
        });
      }

      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);

      // 4. Abrir Libro de Reclamaciones
      const lrBtn = page.locator("button:visible", { hasText: /libro de reclamaciones/i }).first();
      await expect(lrBtn).toBeVisible({ timeout: 8000 });
      await lrBtn.click({ force: true });
      await expect(page.getByText("Ley N° 29571").first()).toBeVisible({ timeout: 8000 });
      await page.waitForTimeout(300);
      expect(await page.evaluate(AUDIT_DOM), `Libro Reclamaciones ${modeId} ${brand}`).toEqual([]);
    });
  }
});
