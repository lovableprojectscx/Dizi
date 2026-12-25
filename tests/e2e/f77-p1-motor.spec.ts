import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test.use({ serviceWorkers: "block" });

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const CAPTURES_DIR =
  "D:\\DIZI\\DIZI-20261014T161215Z-1-001\\DIZI\\INFORMACIÓN NECESARIA\\04-TECNICA\\encargos\\capturas-f77";

const GIOSATHI_GOLD = "#d9a817";

const DESIGNS = [
  "grid",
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
    id: "claro",
    bg_color: "#ffffff",
    card_bg: "#f8fafc",
    text_color: "#18181b",
    accent_color: "#e2e8f0",
    is_dark: false,
  },
  {
    id: "oscuro",
    bg_color: "#0b0b0e",
    card_bg: "#17171c",
    text_color: "#f4f4f5",
    accent_color: "#27272a",
    is_dark: true,
  },
] as const;

const DEMO_IMAGES = [
  "/images/demos/boutique-demo/prod_01_polera_crop_jogger_amarillo.webp",
  "/images/demos/boutique-demo/prod_02_abrigo_celeste_largo.webp",
  "/images/demos/boutique-demo/prod_03_vestido_envolvente_floral.webp",
  "/images/demos/boutique-demo/prod_04_vestido_midi_rojo_floral.webp",
];

function makeGiosathiProducts(storeId: string) {
  return [
    {
      id: "00000000-0000-4000-8000-000000000001",
      store_id: storeId,
      category_id: "cat-1",
      name: "Retro 1 Jordan plomo rojo",
      description: "Edición exclusiva con suela antideslizante.",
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
      category_id: "cat-1",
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
      category_id: "cat-1",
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

async function mockGiosathiStore(
  page: Page,
  model: (typeof DESIGNS)[number],
  mode: (typeof MODES)[number],
) {
  const slug = `zz-audit-f77-${model}-${mode.id}`;
  const storeId = `mock-${slug}`;
  const products = makeGiosathiProducts(storeId);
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
    auto_contrast: true,
    model,
    niche: "calzado",
    brand_color: GIOSATHI_GOLD,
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
    show_dizi_branding: false,
    banner_title: "Colección Exclusiva",
    banner_tagline: "Mira nuestro catálogo y pide por WhatsApp",
    created_at: "2026-10-01T12:00:00.000Z",
    categories: [{ id: "cat-1", name: "Zapatillas", sort_order: 1, product_count: products.length }],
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

function parseRgb(color: string): [number, number, number] | null {
  const m = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function contrastRgb(a: [number, number, number], b: [number, number, number]): number {
  const lum = (rgb: [number, number, number]) => {
    const [r, g, bl] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const l1 = lum(a);
  const l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test.describe("F77 Parte 1 — Tienda simulada Giosathi con auto_contrast=true (8 diseños × Claro y Oscuro)", () => {
  test.beforeAll(() => {
    fs.mkdirSync(CAPTURES_DIR, { recursive: true });
  });

  for (const model of DESIGNS) {
    for (const mode of MODES) {
      test(`E1 Giosathi ${model} (${mode.id}): precio y portada legibles a 375px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: 375, height: 812 });
        const slug = await mockGiosathiStore(page, model, mode);

        await page.goto(`/t/${slug}`, { waitUntil: "domcontentloaded" });
        await expect(page.getByText("Retro 1 Jordan plomo rojo").first()).toBeVisible({
          timeout: 15000,
        });

        // Verificar contraste real de precio contra el fondo real pintado en el DOM (excepto overlay sobre foto)
        if (model !== "overlay") {
          const priceEl = page.getByText("S/ 80.00").first();
          await expect(priceEl).toBeVisible();
          const { color: priceRgbStr, bg: realBgStr } = await priceEl.evaluate((el) => {
            const color = getComputedStyle(el).color;
            let cur: HTMLElement | null = el as HTMLElement;
            let bg = "rgb(255, 255, 255)";
            while (cur) {
              const c = getComputedStyle(cur).backgroundColor;
              if (c && c !== "rgba(0, 0, 0, 0)" && c !== "transparent") {
                bg = c;
                break;
              }
              cur = cur.parentElement;
            }
            return { color, bg };
          });
          const priceRgb = parseRgb(priceRgbStr);
          const cardRgb = parseRgb(realBgStr);
          expect(priceRgb).not.toBeNull();
          expect(cardRgb).not.toBeNull();
          expect(
            contrastRgb(priceRgb!, cardRgb!),
            `Contraste de precio en ${model} (${mode.id}): color=${priceRgbStr} sobre bg=${realBgStr}`,
          ).toBeGreaterThanOrEqual(4.5);
        }

        // Verificar portada legible (determinista por diseño, sin ramas condicionales)
        if (model === "perfil") {
          const profileHeader = page.getByTestId("profile-header");
          await expect(profileHeader).toBeVisible();
          const bannerTitle = profileHeader.getByTestId("profile-banner-text").locator("h2").first();
          await expect(bannerTitle).toBeVisible();
          const titleColorStr = await bannerTitle.evaluate((el) => getComputedStyle(el).color);
          const titleRgb = parseRgb(titleColorStr);
          expect(titleRgb).not.toBeNull();
          expect(
            contrastRgb(titleRgb!, [217, 168, 23]),
            `Contraste de portada ProfileHeader en ${model} (${mode.id}): color=${titleColorStr}`,
          ).toBeGreaterThanOrEqual(4.5);
        } else {
          const brandCover = page.getByTestId("brand-cover");
          await expect(brandCover).toBeVisible();
          const titleColorStr = await brandCover
            .locator("h1")
            .first()
            .evaluate((el) => getComputedStyle(el).color);
          const titleRgb = parseRgb(titleColorStr);
          expect(titleRgb).not.toBeNull();
          expect(
            contrastRgb(titleRgb!, [217, 168, 23]),
            `Contraste de portada BrandCover en ${model} (${mode.id}): color=${titleColorStr}`,
          ).toBeGreaterThanOrEqual(4.5);
        }

        // Guardar captura a 375 px
        const outPath = path.join(CAPTURES_DIR, `${model}-${mode.id}.png`);
        await page.screenshot({ path: outPath, fullPage: false });
      });
    }
  }
});
