import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    from: vi.fn(() => ({
      insert: vi.fn().mockResolvedValue({ error: null }),
      select: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) })),
    })),
  },
}));

import {
  isChristmasStyleActive,
  getUpcomingIdeas,
  resolveIdeaStyle,
} from "@/lib/promo-ideas";
import { prepareShareImageData } from "@/lib/share-image/data";
import {
  drawShareImage,
  computeNavidadCardSize,
  NAVIDAD_MIN_RATIO,
  NAVIDAD_MAX_RATIO,
} from "@/lib/share-image/styles";
import { StylePreviewStrip } from "@/components/admin/StylePreviewStrip";
import type { ShareImageFormat } from "@/lib/share-image/types";
import type { Product, Store } from "@/lib/types";

function createMockCtx() {
  const textCalls: Array<{ text: string; x: number; y: number; fillStyle: any; font: string }> = [];
  const gradientStops: Array<{ offset: number; color: string }> = [];
  const fillColors: string[] = [];
  const filtersUsed: string[] = [];
  let filterVal = "none";
  let drawImageCalls = 0;
  let ellipseCalls = 0;
  let arcCalls = 0;

  const ctx = {
    canvas: { width: 1080, height: 1920 },
    font: "700 48px 'Plus Jakarta Sans'",
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "top",
    get filter() {
      return filterVal;
    },
    set filter(val: string) {
      filterVal = val;
      if (val && val !== "none") filtersUsed.push(val);
    },
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {
      arcCalls += 1;
    },
    ellipse: () => {
      ellipseCalls += 1;
    },
    fill: () => {
      if (typeof ctx.fillStyle === "string") fillColors.push(ctx.fillStyle);
    },
    stroke: () => {},
    fillRect: () => {
      if (typeof ctx.fillStyle === "string") fillColors.push(ctx.fillStyle);
    },
    strokeRect: () => {},
    clip: () => {},
    drawImage: () => {
      drawImageCalls += 1;
    },
    createLinearGradient: () => ({
      addColorStop: (offset: number, color: string) => {
        gradientStops.push({ offset, color });
      },
    }),
    createRadialGradient: () => ({
      addColorStop: () => {},
    }),
    fillText: (text: string, x: number, y: number) => {
      textCalls.push({ text, x, y, fillStyle: ctx.fillStyle, font: ctx.font });
    },
    measureText: (text: string) => {
      const m = (ctx.font || "").match(/(\d+)px/);
      const px = m ? parseInt(m[1], 10) : 32;
      return { width: Math.round(text.length * px * 0.56) };
    },
    __textCalls: textCalls,
    __gradientStops: gradientStops,
    __fillColors: fillColors,
    __filtersUsed: filtersUsed,
    __getDrawImageCalls: () => drawImageCalls,
    __getEllipseCalls: () => ellipseCalls,
    __getArcCalls: () => arcCalls,
  } as unknown as CanvasRenderingContext2D & {
    __textCalls: typeof textCalls;
    __gradientStops: typeof gradientStops;
    __fillColors: typeof fillColors;
    __filtersUsed: typeof filtersUsed;
    __getDrawImageCalls: () => number;
    __getEllipseCalls: () => number;
    __getArcCalls: () => number;
  };
  return ctx;
}

const mockStoreSemilla: Store = {
  id: "s_f67_p3c",
  slug: "kevin-cell",
  name: "Kevin Cell",
  phone: "51999888777",
  countryCode: "51",
  countryIso: "PE",
  plan: "semilla",
  active: true,
  isPublished: true,
  createdAt: "2026-12-01T00:00:00Z",
  whatsappClicks: 0,
  model: "grid",
  brandColor: "#1D4ED8",
  logo: null,
  categories: [{ id: "c1", name: "Celulares" }],
  products: [
    {
      id: "p1",
      name: "Combo Regalo Audífonos + Cargador",
      price: 189,
      originalPrice: 239,
      isOnSale: true,
      categoryId: "c1",
      image: "/images/demos/celulares-demo/prod_03_auriculares_pro.webp",
      visible: true,
      isSample: false,
    },
  ],
};

describe("F67-P3C · Estilo Navidad en canvas, vigencia 1–25 dic y fallbacks sin foto/logo", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("isChristmasStyleActive está activo del 1 al 25 de diciembre (hora Lima) y apagado fuera de ese rango", () => {
    // 30 nov 23:59 Lima = 1 dic 04:59 UTC -> fuera
    expect(isChristmasStyleActive(new Date("2026-12-01T04:59:00Z"))).toBe(false);
    // 1 dic 00:00 Lima = 1 dic 05:00 UTC -> activo
    expect(isChristmasStyleActive(new Date("2026-12-01T05:00:00Z"))).toBe(true);
    // 14 dic mediodía Lima -> activo
    expect(isChristmasStyleActive(new Date("2026-12-14T17:00:00Z"))).toBe(true);
    // 25 dic 23:59 Lima = 26 dic 04:59 UTC -> activo
    expect(isChristmasStyleActive(new Date("2026-12-26T04:59:00Z"))).toBe(true);
    // 26 dic 00:00 Lima = 26 dic 05:00 UTC -> apagado
    expect(isChristmasStyleActive(new Date("2026-12-26T05:00:00Z"))).toBe(false);
    // Otro mes -> apagado
    expect(isChristmasStyleActive(new Date("2026-06-15T17:00:00Z"))).toBe(false);
  });

  it("la idea 'Navidad' sugiere el estilo 'navidad' con o sin oferta; otras fechas mantienen su estilo original", () => {
    const ideas = getUpcomingIdeas(new Date("2026-12-14T17:00:00Z"), 45, 2);
    const navidad = ideas.find((i) => i.title === "Navidad");
    expect(navidad).toBeDefined();
    expect(navidad!.suggestedStyle).toBe("navidad");
    expect(resolveIdeaStyle(navidad!, false)).toBe("navidad");
    expect(resolveIdeaStyle(navidad!, true)).toBe("navidad");

    const sanValentin = getUpcomingIdeas(new Date("2026-02-01T17:00:00Z"), 45, 2).find(
      (i) => i.title === "San Valentín",
    );
    expect(sanValentin?.suggestedStyle).toBe("marco-color");

    const fiestas = getUpcomingIdeas(new Date("2026-07-10T17:00:00Z"), 45, 2).find(
      (i) => i.title === "Fiestas Patrias",
    );
    expect(fiestas?.suggestedStyle).toBe("marco-color");
  });

  it("StylePreviewStrip incluye 'Navidad' entre 1–25 dic y lo oculta el 26 dic", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T17:00:00Z"));
    const htmlActive = renderToStaticMarkup(
      <StylePreviewStrip
        product={mockStoreSemilla.products[0]}
        store={mockStoreSemilla}
        onSelectStyle={() => {}}
        onPickOtherProduct={() => {}}
      />,
    );
    expect(htmlActive).toContain('data-testid="style-preview-card-navidad"');

    vi.setSystemTime(new Date("2026-12-26T17:00:00Z"));
    const htmlAfter = renderToStaticMarkup(
      <StylePreviewStrip
        product={mockStoreSemilla.products[0]}
        store={mockStoreSemilla}
        onSelectStyle={() => {}}
        onPickOtherProduct={() => {}}
      />,
    );
    expect(htmlAfter).not.toContain('data-testid="style-preview-card-navidad"');
  });

  it("drawStyleNavidad dibuja sin fallar cuando no hay foto ni logo (regalo + solo nombre) y pasa validación en los 3 tamaños", () => {
    const formats: ShareImageFormat[] = ["historia", "post-ig", "cuadrada"];
    const productSinFoto: Product = {
      id: "p_no_img",
      name: "Set Navideño Gourmet Edición Especial",
      price: 95,
      originalPrice: 120,
      isOnSale: true,
      categoryId: "c1",
      image: "",
      visible: true,
      isSample: false,
    };

    for (const fmt of formats) {
      const ctx = createMockCtx();
      const data = prepareShareImageData({
        product: productSinFoto,
        store: mockStoreSemilla,
      });

      const { boxes, validation } = drawShareImage(ctx, data, "navidad", fmt, {
        productImage: null,
        storeLogoImage: null,
        qrImage: null,
      });

      expect(validation.ok, `Validación falló en navidad/${fmt}`).toBe(true);
      expect(validation.collisions).toEqual([]);
      expect(validation.safeZoneViolations).toEqual([]);
      expect(validation.tagViolations).toEqual([]);

      // Cinta dorada y nombre de tienda sin logo
      expect(ctx.__textCalls.some((c) => c.text.includes("Especial de Navidad"))).toBe(true);
      expect(ctx.__textCalls.some((c) => c.text === "Kevin Cell")).toBe(true);
      // Fondo rojo profundo + cinta dorada
      expect(ctx.__gradientStops.some((g) => g.color === "#9B111E")).toBe(true);
      expect(ctx.__gradientStops.some((g) => g.color === "#6E0B14")).toBe(true);
      expect(ctx.__gradientStops.some((g) => g.color === "#D4AF37")).toBe(true);
      expect(ctx.__gradientStops.some((g) => g.color === "#F5D77A")).toBe(true);
      // Sin foto usa tarjeta crema #FFF8E7 + ícono de regalo (usa ellipse para el lazo) y esferas/nieve (arc)
      expect(ctx.__fillColors).toContain("#FFF8E7");
      expect(ctx.__getEllipseCalls()).toBe(2);
      expect(ctx.__getArcCalls()).toBeGreaterThan(20);
      // Etiqueta dorada #F5D77A con precio #6E0B14 y sello Semilla respetando aire
      expect(ctx.__fillColors).toContain("#F5D77A");
      expect(ctx.__textCalls.some((c) => c.text === "S/ 95.00" && c.fillStyle === "#6E0B14")).toBe(true);
      expect(ctx.__textCalls.some((c) => c.text === "Antes S/ 120.00")).toBe(true);
      const badge = boxes.find((b) => b.id === "semillaBadge");
      expect(badge).toBeDefined();
    }
  });

  it("drawStyleNavidad soporta título corto, largo (1 línea con … en Cuadrada), miles en oferta (S/ 4,299.00), pie a 56 px y consulta sin colisiones", () => {
    const formats: ShareImageFormat[] = ["historia", "post-ig", "cuadrada"];
    const cases: Product[] = [
      { ...mockStoreSemilla.products[0], name: "Taza", isOnSale: false, originalPrice: null },
      {
        ...mockStoreSemilla.products[0],
        name: "Combo Regalo Audífonos Inalámbricos + Cargador Rápido USB-C 35W Edición Limitada",
        price: 4299,
        originalPrice: 4699,
        isOnSale: true,
      },
      { ...mockStoreSemilla.products[0], name: "Canasta Corporativa", price: 0, isOnSale: false },
    ];

    for (const prod of cases) {
      for (const fmt of formats) {
        const ctx = createMockCtx();
        const data = prepareShareImageData({
          product: prod,
          store: { ...mockStoreSemilla, plan: "pro", showDiziBranding: false },
        });
        const { boxes, validation } = drawShareImage(ctx, data, "navidad", fmt, {
          productImage: { width: 800, height: 800 },
          storeLogoImage: { width: 200, height: 200 },
        });
        expect(validation.ok, `Error en ${prod.name}/${fmt}`).toBe(true);

        // Con foto rellena blanco detrás (por si la foto PNG trae transparencia)
        expect(ctx.__fillColors).toContain("#FFFFFF");

        // Pie pegado a 56 px del borde inferior cuando no hay branding Semilla
        const footerBox = boxes.find((b) => b.id === "header")!;
        const canvasH = fmt === "historia" ? 1920 : fmt === "post-ig" ? 1350 : 1080;
        expect(footerBox.y + footerBox.height).toBe(canvasH - 56);

        // La cinta se monta sobre el borde superior de la tarjeta
        const photoBox = boxes.find((b) => b.id === "photo")!;
        const ribbonBox = boxes.find((b) => b.id === "ribbon")!;
        expect(ribbonBox.y).toBeLessThan(photoBox.y);
        expect(ribbonBox.y + ribbonBox.height).toBeGreaterThan(photoBox.y);

        // Precio con separador de miles en la etiqueta #F5D77A
        if (prod.price === 4299) {
          expect(ctx.__textCalls.some((c) => c.text === "S/ 4,299.00" && c.fillStyle === "#6E0B14")).toBe(true);
          expect(ctx.__textCalls.some((c) => c.text === "Antes S/ 4,699.00")).toBe(true);
        }

        // En Cuadrada con foto 1:1 el título largo se recorta a 1 línea con '…'
        if (fmt === "cuadrada" && prod.name.length > 50) {
          const titleLines = ctx.__textCalls.filter((c) => c.text.startsWith("Combo Regalo"));
          expect(titleLines.length).toBe(1);
          expect(titleLines[0].text.endsWith("…")).toBe(true);
        }
      }
    }
  });

  it("computeNavidadCardSize adapta la tarjeta según proporción (cuadrada, vertical, 16:9 y 1:3 extrema) sin recortar", () => {
    // 1. Cuadrada (1:1) en Historia y en Cuadrada
    const sqStory = computeNavidadCardSize(1000, 1000, 960, 1180);
    expect(sqStory.clamped).toBe(false);
    expect(sqStory.width).toBe(960);
    expect(sqStory.height).toBe(960);

    const sqCompact = computeNavidadCardSize(1000, 1000, 960, 672);
    expect(sqCompact.clamped).toBe(false);
    expect(sqCompact.width).toBe(672);
    expect(sqCompact.height).toBe(672);

    // 2. Vertical dentro de límites (2:3)
    const vert = computeNavidadCardSize(711, 1067, 960, 1180);
    expect(vert.clamped).toBe(false);
    expect(vert.height).toBe(1180);
    expect(Math.abs(vert.width / vert.height - 711 / 1067)).toBeLessThan(0.01);

    // 3. Horizontal ancha 16:9 -> clamped a 4:3
    const wide = computeNavidadCardSize(1280, 720, 960, 1180);
    expect(wide.clamped).toBe(true);
    expect(wide.targetRatio).toBeCloseTo(NAVIDAD_MAX_RATIO, 5);
    expect(wide.width).toBe(960);
    expect(wide.height).toBe(720);

    // 4. Vertical extrema 1:3 -> clamped a 9:16
    const tall = computeNavidadCardSize(400, 1200, 960, 1180);
    expect(tall.clamped).toBe(true);
    expect(tall.targetRatio).toBeCloseTo(NAVIDAD_MIN_RATIO, 5);
    expect(tall.height).toBe(1180);
    expect(tall.width).toBe(Math.round(1180 * NAVIDAD_MIN_RATIO));
  });

  it("drawStyleNavidad con foto 16:9 o 1:3 extrema usa fondo difuminado + oscuro (nunca blanco vacío) y contain completo", () => {
    const extremes = [
      { width: 1280, height: 720 },
      { width: 400, height: 1200 },
    ];
    for (const img of extremes) {
      for (const fmt of ["historia", "post-ig", "cuadrada"] as ShareImageFormat[]) {
        const ctx = createMockCtx();
        const data = prepareShareImageData({
          product: { ...mockStoreSemilla.products[0], price: 4299, originalPrice: 4699, isOnSale: true },
          store: { ...mockStoreSemilla, plan: "pro", showDiziBranding: false },
        });
        const { validation } = drawShareImage(ctx, data, "navidad", fmt, {
          productImage: img,
          storeLogoImage: { width: 200, height: 200 },
        });
        expect(validation.ok).toBe(true);
        expect(ctx.__filtersUsed.some((f) => f.includes("blur("))).toBe(true);
        expect(ctx.__fillColors).toContain("rgba(18, 4, 8, 0.24)");
        expect(ctx.__getDrawImageCalls()).toBeGreaterThanOrEqual(3); // fondo blur + producto contain + logo
      }
    }
  });
});
