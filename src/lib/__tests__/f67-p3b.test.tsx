import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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
  wrapText,
  drawShareImage,
} from "@/lib/share-image/styles";
import { prepareShareImageData } from "@/lib/share-image/data";
import {
  generateCaption,
  PRODUCT_EMOJI_LIST,
} from "@/lib/share-image/caption";
import {
  resolveShareAssetsWithCache,
  loadCatalogImageAssets,
  type ShareAssetsCacheEntry,
} from "@/lib/share-image/assets";
import {
  getPeruPromoDatesForYear,
  getUpcomingIdeas,
  formatIdeaCaptionHeader,
} from "@/lib/promo-ideas";
import { CatalogImageCard } from "@/components/admin/CatalogImageCard";
import type { ShareImageFormat, ShareImageStyle } from "@/lib/share-image/types";
import type { Product, Store } from "@/lib/types";

function createMockCtx(charWidthFactor = 0.56) {
  const textCalls: Array<{ text: string; x: number; y: number; font: string }> = [];
  const ctx = {
    canvas: { width: 1080, height: 1920 },
    font: "700 56px 'Plus Jakarta Sans'",
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "top",
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clip: () => {},
    drawImage: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillText: (text: string, x: number, y: number) => {
      textCalls.push({ text, x, y, font: ctx.font });
    },
    measureText: (text: string) => {
      const m = (ctx.font || "").match(/(\d+)px/);
      const px = m ? parseInt(m[1], 10) : 32;
      return { width: Math.round(text.length * px * charWidthFactor) };
    },
    __textCalls: textCalls,
  } as unknown as CanvasRenderingContext2D & { __textCalls: typeof textCalls };
  return ctx;
}

const mockStore: Store = {
  id: "s_f67_p3b",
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

describe("F67-P3B · Pruebas unitarias de wrapText, Navidad, caché y Promociona", () => {
  describe("Problema 6 · wrapText de 2 líneas y estilo Etiqueta", () => {
    it("título corto cabe en 1 línea sin puntos suspensivos", () => {
      const ctx = createMockCtx();
      ctx.font = "700 56px 'Plus Jakarta Sans'";
      const lines = wrapText(ctx, "iPhone 15 Pro", 776, 2);
      expect(lines).toEqual(["iPhone 15 Pro"]);
      expect(lines[0]).not.toContain("…");
    });

    it("título de 2 líneas ('Combo Regalo Audífonos + Cargador') llena 2 líneas completas sin truncar", () => {
      const ctx = createMockCtx();
      ctx.font = "700 56px 'Plus Jakarta Sans'";
      // 'Combo Regalo Audífonos + Cargador' = 33 chars * 56 * 0.56 = 1035px > 776px
      // Cabe en 2 líneas de 776px cada una (~24 chars por línea)
      const lines = wrapText(ctx, "Combo Regalo Audífonos + Cargador", 776, 2);
      expect(lines).toHaveLength(2);
      expect(lines.join(" ")).toBe("Combo Regalo Audífonos + Cargador");
      expect(lines[1]).toContain("Cargador");
      expect(lines[1]).not.toContain("…");
    });

    it("título muy largo que no entra en 2 líneas corta la segunda línea con '…' dentro de maxWidth", () => {
      const ctx = createMockCtx();
      ctx.font = "700 56px 'Plus Jakarta Sans'";
      const longTitle =
        "Combo Regalo Audífonos Inalámbricos Bluetooth + Cargador Rápido USB-C 35W Edición Limitada";
      const lines = wrapText(ctx, longTitle, 776, 2);
      expect(lines).toHaveLength(2);
      expect(lines[1].endsWith("…")).toBe(true);
      expect(ctx.measureText(lines[0]).width).toBeLessThanOrEqual(776);
      expect(ctx.measureText(lines[1]).width).toBeLessThanOrEqual(776);
    });

    it("drawStyleEtiqueta dibuja ambas líneas del título y acomoda 'Antes S/ ...' debajo sin colisiones", () => {
      const formats: ShareImageFormat[] = ["historia", "post-ig", "cuadrada"];
      for (const fmt of formats) {
        const ctx = createMockCtx();
        const data = prepareShareImageData({
          product: mockStore.products[0],
          store: mockStore,
        });
        const { boxes, validation } = drawShareImage(ctx, data, "etiqueta", fmt);

        expect(validation.ok, `Validación falló en etiqueta/${fmt}`).toBe(true);
        const titleBox = boxes.find((b) => b.id === "title");
        const origBox = boxes.find((b) => b.id === "origPrice");
        expect(titleBox).toBeDefined();
        expect(origBox).toBeDefined();
        // La segunda línea debe haberse dibujado y el precio anterior queda por debajo de ambas líneas
        expect(origBox!.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height);
        expect(ctx.__textCalls.some((c) => c.text.includes("Cargador"))).toBe(true);
      }
    });
  });

  describe("Problema 4 · Texto navideño, emojis y todas las ideas de fecha", () => {
    it("Navidad genera '🎄 Especial de Navidad en {tienda}', emoji 🎄 en la lista y etiqueta 'PROMO NAVIDAD'", () => {
      const dec13 = new Date("2026-12-13T12:00:00-05:00");
      const ideas = getUpcomingIdeas(dec13, 45, 2);
      const navidad = ideas.find((i) => i.title === "Navidad");
      expect(navidad).toBeDefined();
      expect(navidad!.imageBadgeText).toBe("PROMO NAVIDAD");
      expect(navidad!.suggestedEmoji).toBe("🎄");
      expect(navidad!.themeColor).toBeTruthy();

      const header = formatIdeaCaptionHeader(navidad, "Kevin Cell");
      expect(header).toBe("🎄 Especial de Navidad en Kevin Cell");

      expect(PRODUCT_EMOJI_LIST.some((e) => e.emoji === "🎄")).toBe(true);

      const caption = generateCaption({
        storeName: "Kevin Cell",
        productName: "iPhone 15 Pro",
        price: 4299,
        productUrl: "https://dizi.idenza.site/t/kevin-cell?p=p1",
        template: navidad!.captionTemplate,
        productEmoji: navidad!.suggestedEmoji,
        customHeader: header,
      });

      expect(caption).toContain("🎄 Especial de Navidad en Kevin Cell");
      expect(caption).toContain("🎄 iPhone 15 Pro");
    });

    it("todas las ideas de fecha de promo-ideas.ts tienen encabezado, etiqueta corta, emoji y color temático válidos", () => {
      const dates = getPeruPromoDatesForYear(2026);
      expect(dates.length).toBe(8);

      for (const d of dates) {
        const header = formatIdeaCaptionHeader(d, "Kevin Cell");
        expect(header, `Falta encabezado en ${d.title}`).toBeTruthy();
        expect(header).toContain("Kevin Cell");
        expect(header).not.toContain("{tienda}");
        expect(d.imageBadgeText.length).toBeGreaterThan(0);
        expect(d.imageBadgeText.length).toBeLessThanOrEqual(24);
        expect(d.suggestedEmoji.length).toBeGreaterThan(0);
        expect(d.themeColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    });

    it("drawShareImage con etiqueta corta 'PROMO NAVIDAD' y diseño navideño no genera colisiones en ningún estilo ni formato", () => {
      const styles: ShareImageStyle[] = ["etiqueta", "editorial", "marco-color", "oferta"];
      const formats: ShareImageFormat[] = ["historia", "post-ig", "cuadrada"];

      for (const style of styles) {
        for (const format of formats) {
          const ctx = createMockCtx();
          const data = {
            ...prepareShareImageData({
              product: mockStore.products[0],
              store: mockStore,
            }),
            primaryColor: "#B91C1C",
            promoBadgeText: "PROMO NAVIDAD",
            seasonId: "navidad",
          };
          const { boxes, validation } = drawShareImage(ctx, data, style, format);
          expect(validation.ok, `Colisión/zona segura en ${style}/${format}`).toBe(true);
          expect(boxes.some((b) => b.id === "promoBadge")).toBe(true);
          expect(ctx.__textCalls.some((c) => c.text === "PROMO NAVIDAD")).toBe(true);
        }
      }
    });
  });

  describe("Problema 5 · Caché de imágenes al cambiar estilo o tamaño (conteo de llamadas)", () => {
    it("no vuelve a llamar al cargador al cambiar estilo, formato o etiqueta; solo recarga al cambiar producto o forzar", async () => {
      const cacheRef: { current: ShareAssetsCacheEntry | null } = { current: null };
      const mockAssets = {
        productImage: { width: 800, height: 800 } as unknown as HTMLImageElement,
        storeLogoImage: null,
        qrImage: null,
        imageError: null,
      };
      const loaderSpy = vi.fn(async () => mockAssets);

      const base = prepareShareImageData({
        product: mockStore.products[0],
        store: mockStore,
      });

      // 1. Apertura inicial (estilo Etiqueta, Historia)
      const r1 = await resolveShareAssetsWithCache(base, cacheRef, { qrSize: 300 }, loaderSpy);
      expect(r1.reloaded).toBe(true);
      expect(loaderSpy).toHaveBeenCalledTimes(1);

      // 2. Cambio a Editorial / Marco de color / Oferta / Publicación / Cuadrada / PROMO NAVIDAD (misma clave de recursos)
      const r2 = await resolveShareAssetsWithCache(
        { ...base, primaryColor: "#B91C1C", promoBadgeText: "PROMO NAVIDAD" } as any,
        cacheRef,
        { qrSize: 300 },
        loaderSpy,
      );
      const r3 = await resolveShareAssetsWithCache(base, cacheRef, { qrSize: 300 }, loaderSpy);
      const r4 = await resolveShareAssetsWithCache(base, cacheRef, { qrSize: 300 }, loaderSpy);

      expect(r2.reloaded).toBe(false);
      expect(r3.reloaded).toBe(false);
      expect(r4.reloaded).toBe(false);
      expect(loaderSpy).toHaveBeenCalledTimes(1);

      // 3. Cambio de producto sí recarga una sola vez más
      const otherProduct: Product = {
        ...mockStore.products[0],
        id: "p2",
        image: "/images/demos/celulares-demo/prod_01_smartphone_pro.webp",
      };
      const otherData = prepareShareImageData({ product: otherProduct, store: mockStore });
      const r5 = await resolveShareAssetsWithCache(otherData, cacheRef, { qrSize: 300 }, loaderSpy);
      expect(r5.reloaded).toBe(true);
      expect(loaderSpy).toHaveBeenCalledTimes(2);

      // 4. Reintento forzado sí vuelve a llamar
      const r6 = await resolveShareAssetsWithCache(
        otherData,
        cacheRef,
        { qrSize: 300, forceReload: true },
        loaderSpy,
      );
      expect(r6.reloaded).toBe(true);
      expect(loaderSpy).toHaveBeenCalledTimes(3);
    });
  });

  describe("Problema 4 y 11 · CatalogImageCard compacta y error visible en fallo de collage", () => {
    it("CatalogImageCard en modo compacto muestra miniatura, 'Compartir catálogo', 'Editar', text-dizi-ink y sin font-mono", () => {
      const html = renderToStaticMarkup(
        <CatalogImageCard
          store={mockStore}
          compact
          title="Comparte tu catálogo"
          subtitle="Imagen lista con tus productos y QR"
        />,
      );

      expect(html).toContain('data-compact="true"');
      expect(html).toContain("Compartir catálogo");
      expect(html).toContain("Editar");
      expect(html).toContain("text-dizi-ink");
      expect(html).not.toContain("font-mono");
      expect(html).not.toContain("(9:16)");
      expect(html).not.toContain("(1:1)");
    });

    describe("loadCatalogImageAssets reporta imageError si fallan las fotos del collage", () => {
      beforeEach(() => {
        vi.stubGlobal("Image", class FailingImage {
          crossOrigin = "";
          onerror: (() => void) | null = null;
          onload: (() => void) | null = null;
          set src(_val: string) {
            queueMicrotask(() => this.onerror?.());
          }
        });
      });

      afterEach(() => {
        vi.unstubAllGlobals();
      });

      it("devuelve imageError no nulo cuando las fotos del collage no cargan", async () => {
        const res = await loadCatalogImageAssets(mockStore, "https://dizi.idenza.site");
        expect(res.productImages).toHaveLength(0);
        expect(res.imageError).toBeTruthy();
      });
    });
  });
});
