import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import QRCode from "qrcode";
import {
  PRODUCTS_PAGE_SIZE,
  getNextVisibleCount,
  sliceVisibleProducts,
} from "@/lib/product-list-window";
import { resolveFilteredSwapIndices } from "@/lib/product-order";
import {
  fetchAppConfig,
  resetAppConfigCacheForTest,
} from "@/lib/access-state";
import {
  getThumbnailUrl,
  getOriginalImageUrl,
  handleImageError,
  NO_IMAGE_PLACEHOLDER,
} from "@/lib/image-utils";
import { supabase } from "@/lib/supabase";

describe("F70 Parte A — Pruebas unitarias por escenario", () => {
  beforeEach(() => {
    resetAppConfigCacheForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Escenario 1: product-list-window corta en tandas de 30 y avanza sin exceder el total (275 productos)", () => {
    const items = Array.from({ length: 275 }, (_, i) => ({ id: `p-${i + 1}` }));
    expect(PRODUCTS_PAGE_SIZE).toBe(30);

    const first = sliceVisibleProducts(items, PRODUCTS_PAGE_SIZE);
    expect(first).toHaveLength(30);
    expect(first[0].id).toBe("p-1");
    expect(first[29].id).toBe("p-30");

    const next = getNextVisibleCount(30, items.length);
    expect(next).toBe(60);
    expect(getNextVisibleCount(270, items.length)).toBe(275);
    expect(getNextVisibleCount(275, items.length)).toBe(275);
  });

  it("Escenario 4 (extra): reordenar el último producto dibujado (idx 29) con ↓ hacia idx 30 resuelve los índices reales exactos", () => {
    const allProducts = Array.from({ length: 275 }, (_, i) => ({
      id: `p-${i + 1}`,
      categoryId: i % 2 === 0 ? "c1" : "c2",
    }));
    const filtered = allProducts.filter((p) => p.categoryId === "c1");
    const visible = sliceVisibleProducts(filtered, PRODUCTS_PAGE_SIZE);

    expect(visible).toHaveLength(30);
    const lastDrawnIdx = visible.length - 1; // 29
    const resolved = resolveFilteredSwapIndices(allProducts, filtered, lastDrawnIdx, lastDrawnIdx + 1);
    expect(resolved).toEqual([58, 60]);
    expect(allProducts[resolved![0]].id).toBe(filtered[29].id);
    expect(allProducts[resolved![1]].id).toBe(filtered[30].id);
  });

  it("Escenario 10: fetchAppConfig deduplica llamadas concurrentes y respeta TTL (1 sola consulta)", async () => {
    const selectMock = vi.fn().mockResolvedValue({
      data: [
        { key: "pausa_activa", value: false },
        { key: "pausa_desde", value: null },
        { key: "semilla_fin", value: "2026-12-25" },
      ],
      error: null,
    });
    const fromSpy = vi.spyOn(supabase, "from").mockReturnValue({
      select: selectMock,
    } as any);

    const [c1, c2, c3] = await Promise.all([
      fetchAppConfig(),
      fetchAppConfig(),
      fetchAppConfig(),
    ]);

    expect(fromSpy).toHaveBeenCalledTimes(1);
    expect(selectMock).toHaveBeenCalledTimes(1);
    expect(c1).toEqual({ pausaActiva: false, pausaDesde: null, semillaFin: "2026-12-25" });
    expect(c2).toEqual(c1);
    expect(c3).toEqual(c1);

    // Una cuarta llamada dentro del TTL no debe disparar otra consulta
    const c4 = await fetchAppConfig();
    expect(selectMock).toHaveBeenCalledTimes(1);
    expect(c4).toEqual(c1);
  });

  it("Escenario 12: ProductMosaic usa getThumbnailUrl y ante error (sin _thumb) cae a la foto original", () => {
    const original =
      "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_demo/products/foto1.webp";
    const thumb = getThumbnailUrl(original);
    expect(thumb).toBe(
      "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_demo/products/foto1_thumb.webp",
    );
    expect(getOriginalImageUrl(thumb)).toBe(original);

    const fakeImg: any = {
      src: thumb,
      onerror: () => {},
      attrs: {} as Record<string, string>,
      setAttribute(k: string, v: string) {
        this.attrs[k] = v;
      },
    };
    handleImageError({ currentTarget: fakeImg }, [thumb, original]);
    expect(fakeImg.src).toBe(original);

    // Si también falla la original, cae al placeholder neutro
    handleImageError({ currentTarget: fakeImg }, [thumb, original]);
    expect(fakeImg.src).toBe(NO_IMAGE_PLACEHOLDER);
  });

  it("Escenario 8 (QR): import dinámico de qrcode produce un DataURL idéntico byte a byte al estático", async () => {
    const url = "https://dizi.idenza.site/t/mi-tienda?utm_source=qr";
    const opts = { width: 400, margin: 1, color: { dark: "#0f172a", light: "#ffffff" } };
    const staticQr = await QRCode.toDataURL(url, opts);
    const { default: DynamicQRCode } = await import("qrcode");
    const dynamicQr = await DynamicQRCode.toDataURL(url, opts);
    expect(dynamicQr).toBe(staticQr);
    expect(dynamicQr.startsWith("data:image/png;base64,")).toBe(true);
  });
});
