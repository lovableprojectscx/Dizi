import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import sharp from "sharp";
import {
  IMAGE_PRESETS,
  NO_IMAGE_PLACEHOLDER,
  _setWebpSupportForTest,
  cleanImageCandidates,
  createCard900FromBase64,
  createCard900FromFile,
  getCardImageFallbackCandidates,
  getCardImageUrl,
  getOriginalImageUrl,
  handleImageError,
} from "@/lib/image-utils";
import { diffProduct, toDbPatch } from "@/lib/product-sync";
import type { Product } from "@/lib/types";
// @ts-expect-error ESM script sin archivo .d.ts
import { processBackfillProduct } from "../../scripts/backfill-c900.mjs";
// @ts-expect-error ESM script sin archivo .d.ts
import { rollbackStoreProducts } from "../../scripts/rollback-c900.mjs";

const SUP_BASE = "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images";

/** Helper: mock HTMLImageElement + Canvas for deterministic dimension/format tests */
function mockBrowserImageAndCanvas(natWidth: number, natHeight: number) {
  const createdCanvases: Array<{ width: number; height: number; calls: Array<{ format: string; quality: number }> }> = [];

  const origDocument = (globalThis as any).document;
  (globalThis as any).document = {
    createElement: (tagName: string) => {
      if (tagName.toLowerCase() === "canvas") {
        const rec = { width: 0, height: 0, calls: [] as Array<{ format: string; quality: number }> };
        createdCanvases.push(rec);
        const mockCanvas: any = {
          get width() { return rec.width; },
          set width(v: number) { rec.width = v; },
          get height() { return rec.height; },
          set height(v: number) { rec.height = v; },
          getContext: () => ({
            imageSmoothingEnabled: true,
            imageSmoothingQuality: "high",
            drawImage: vi.fn(),
          }),
          toDataURL: (format: string, quality: number) => {
            rec.calls.push({ format, quality });
            return `data:${format};base64,AAAA`;
          },
        };
        return mockCanvas;
      }
      return {};
    },
  };

  const origImage = globalThis.Image;
  class MockImage {
    width = natWidth;
    height = natHeight;
    naturalWidth = natWidth;
    naturalHeight = natHeight;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_v: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  (globalThis as any).Image = MockImage;

  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => "blob:mock");
  URL.revokeObjectURL = vi.fn();

  return {
    createdCanvases,
    restore: () => {
      (globalThis as any).document = origDocument;
      (globalThis as any).Image = origImage;
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    },
  };
}

describe("F59c — Miniaturas de tarjeta _c900 (Escenarios 1–6)", () => {
  beforeEach(() => {
    _setWebpSupportForTest(null);
  });

  afterEach(() => {
    _setWebpSupportForTest(null);
    vi.restoreAllMocks();
  });

  it("Escenario 1: subir foto >900px en Chrome genera _c900.webp (lado largo 900, q85) y marca card_image_ext='webp' en BD", async () => {
    _setWebpSupportForTest(true);
    const mock = mockBrowserImageAndCanvas(1600, 1200);
    try {
      const fakeFile = new File([new Uint8Array([1, 2, 3])], "foto.jpg", { type: "image/jpeg" });
      const res = await createCard900FromFile(fakeFile);

      expect(res).not.toBeNull();
      expect(res!.ext).toBe("webp");
      expect(res!.dataUrl).toMatch(/^data:image\/webp;base64,/);
      expect(mock.createdCanvases).toHaveLength(1);
      expect(mock.createdCanvases[0].width).toBe(900);
      expect(mock.createdCanvases[0].height).toBe(675);
      expect(mock.createdCanvases[0].calls[0]).toEqual({
        format: "image/webp",
        quality: IMAGE_PRESETS.card900.quality, // 0.85
      });

      // Verifica que el diff / patch de BD persista card_image_ext='webp'
      const orig: Product = {
        id: "p1",
        name: "Cartera",
        categoryId: "c1",
        image: `${SUP_BASE}/s1/products/old.webp`,
        cardImageExt: null,
        visible: true,
      };
      const edited: Product = {
        ...orig,
        image: `${SUP_BASE}/s1/products/new.webp`,
        cardImageExt: "webp",
      };
      const patch = toDbPatch(diffProduct(orig, edited));
      expect(patch.card_image_ext).toBe("webp");
    } finally {
      mock.restore();
    }
  });

  it("Escenario 2: subir foto >900px desde Safari/iPhone (sin WebP) genera _c900.jpg con q85 y marca card_image_ext='jpg'", async () => {
    _setWebpSupportForTest(false);
    const mock = mockBrowserImageAndCanvas(1345, 1600);
    try {
      const fakeFile = new File([new Uint8Array([1, 2, 3])], "iphone.jpg", { type: "image/jpeg" });
      const res = await createCard900FromFile(fakeFile);

      expect(res).not.toBeNull();
      expect(res!.ext).toBe("jpg");
      expect(res!.dataUrl).toMatch(/^data:image\/jpeg;base64,/);
      expect(mock.createdCanvases[0].height).toBe(900);
      expect(mock.createdCanvases[0].width).toBe(Math.round((1345 * 900) / 1600));
      expect(mock.createdCanvases[0].calls[0]).toEqual({
        format: "image/jpeg",
        quality: 0.85,
      });

      // También via base64 (camino "pegar enlace")
      const fromB64 = await createCard900FromBase64("data:image/jpeg;base64,BBBB");
      expect(fromB64).not.toBeNull();
      expect(fromB64!.ext).toBe("jpg");
    } finally {
      mock.restore();
    }
  });

  it("Escenario 3: foto original <=900px (ej. 600x800 onfeet) NO crea _c900 agrandada y tarjeta usa la original", async () => {
    _setWebpSupportForTest(true);
    const mock = mockBrowserImageAndCanvas(600, 800);
    try {
      const fakeFile = new File([new Uint8Array([1, 2, 3])], "chica.webp", { type: "image/webp" });
      const resFile = await createCard900FromFile(fakeFile);
      const resB64 = await createCard900FromBase64("data:image/webp;base64,CCCC");

      expect(resFile).toBeNull();
      expect(resB64).toBeNull();
      expect(mock.createdCanvases).toHaveLength(0);

      // Si es .webp sin _c900 (cardImageExt = null), la tarjeta usa la ORIGINAL (no _thumb.webp de 400px)
      const webpUrl = `${SUP_BASE}/s_z92gsug/products/u0z7vyfu.webp`;
      expect(getCardImageUrl(webpUrl, null)).toContain("u0z7vyfu.webp");
      expect(getCardImageUrl(webpUrl, null)).not.toContain("_thumb");
      expect(getCardImageUrl(webpUrl, null)).not.toContain("_c900");
    } finally {
      mock.restore();
    }
  });

  it("Escenario 4: tarjeta 2 columnas usa _c900.<ext> si tiene marca; sin marca usa original (.webp) o como hoy (.jpg); fallback orden original -> Supabase -> placeholder", () => {
    const jpgOrig = `${SUP_BASE}/s_0mcp4rs/products/hsqi4hxr.jpg`;
    const webpOrig = `${SUP_BASE}/s_z92gsug/products/u0z7vyfu.webp`;

    // Con marca 'webp' en original .jpg -> _c900.webp
    expect(getCardImageUrl(jpgOrig, "webp")).toContain("hsqi4hxr_c900.webp");
    // Con marca 'jpg' (iPhone) -> _c900.jpg
    expect(getCardImageUrl(jpgOrig, "jpg")).toContain("hsqi4hxr_c900.jpg");
    // Sin marca en .webp -> original .webp (no _thumb)
    expect(getCardImageUrl(webpOrig, null)).toContain("u0z7vyfu.webp");
    expect(getCardImageUrl(webpOrig, null)).not.toContain("_thumb");
    // Sin marca en .jpg -> original .jpg (como hoy)
    expect(getCardImageUrl(jpgOrig, null)).toContain("hsqi4hxr.jpg");
    expect(getCardImageUrl(jpgOrig, null)).not.toContain("_c900");

    // Fallback si falla _c900: original -> Supabase -> placeholder (sin pedir _c900 a Supabase)
    const candidates = cleanImageCandidates(getCardImageFallbackCandidates(jpgOrig));
    expect(candidates.some((u) => u.includes("_c900"))).toBe(false);
    expect(candidates[0]).toContain("hsqi4hxr.jpg");
    expect(candidates[candidates.length - 1]).toBe(NO_IMAGE_PLACEHOLDER);

    // Simular fallo en <img> con _c900 -> avanza a original -> placeholder
    const imgEl = {
      src: `${SUP_BASE}/s_0mcp4rs/products/hsqi4hxr_c900.webp`,
      onerror: vi.fn(),
      setAttribute: vi.fn(),
    } as any;
    handleImageError({ currentTarget: imgEl }, getCardImageFallbackCandidates(jpgOrig));
    expect(imgEl.src).toContain("hsqi4hxr.jpg");
    expect(imgEl.src).not.toContain("_c900");

    handleImageError({ currentTarget: imgEl }, getCardImageFallbackCandidates(jpgOrig));
    expect(imgEl.src).toBe(NO_IMAGE_PLACEHOLDER);
  });

  it("Escenario 5: getOriginalImageUrl entrega siempre la original (para 1 columna, carruseles grandes y detalle)", () => {
    const jpgOrig = `${SUP_BASE}/s_0mcp4rs/products/hsqi4hxr.jpg`;
    const webpOrig = `${SUP_BASE}/s_z92gsug/products/u0z7vyfu.webp`;

    expect(getOriginalImageUrl(jpgOrig)).toContain("hsqi4hxr.jpg");
    expect(getOriginalImageUrl(jpgOrig)).not.toContain("_c900");
    expect(getOriginalImageUrl(webpOrig)).toContain("u0z7vyfu.webp");
    expect(getOriginalImageUrl(webpOrig)).not.toContain("_thumb");
  });

  it("Escenario 6: backfill-c900.mjs en tienda demo es idempotente (2da corrida crea 0), respeta .webp<=900 y .jpg<=900 sin agrandar, y rollback-c900.mjs borra solo *_c900.*", async () => {
    // Crear 3 buffers reales con sharp:
    // 1) .jpg grande 1200x1600 -> debe redimensionar a 675x900 _c900.webp
    // 2) .jpg chico 600x800 (caso onfeet) -> debe convertir a 600x800 _c900.webp SIN agrandar
    // 3) .webp chico 796x768 (caso jhoselyn) -> NO debe crear _c900 (card_image_ext queda null)
    const bigJpg = await sharp({ create: { width: 1200, height: 1600, channels: 3, background: { r: 20, g: 40, b: 80 } } }).jpeg({ quality: 90 }).toBuffer();
    const smallJpg = await sharp({ create: { width: 600, height: 800, channels: 3, background: { r: 80, g: 20, b: 40 } } }).jpeg({ quality: 90 }).toBuffer();
    const smallWebp = await sharp({ create: { width: 796, height: 768, channels: 3, background: { r: 40, g: 80, b: 20 } } }).webp({ quality: 80 }).toBuffer();

    const dbProducts: Array<{ id: string; image: string; card_image_ext: string | null }> = [
      { id: "p_big", image: `${SUP_BASE}/s_demo/products/p_big.jpg`, card_image_ext: null },
      { id: "p_small_jpg", image: `${SUP_BASE}/s_demo/products/p_small_jpg.jpg`, card_image_ext: null },
      { id: "p_small_webp", image: `${SUP_BASE}/s_demo/products/p_small_webp.webp`, card_image_ext: null },
    ];

    const origBuffers: Record<string, Buffer> = {
      "s_demo/products/p_big.jpg": bigJpg,
      "s_demo/products/p_small_jpg.jpg": smallJpg,
      "s_demo/products/p_small_webp.webp": smallWebp,
    };

    const storageObjects = new Map<string, Buffer>(Object.entries(origBuffers));
    let uploadCalls = 0;

    const runPass = async () => {
      const results = [];
      for (const prod of dbProducts) {
        const res = await processBackfillProduct({
          product: prod,
          storeSlug: "zapatillas-demo",
          dryRun: false,
          fetchImage: async (p: string) => origBuffers[p],
          uploadObject: async (p: string, buf: Buffer) => {
            uploadCalls++;
            if (storageObjects.has(p)) {
              return { error: { message: "The resource already exists" } };
            }
            storageObjects.set(p, buf);
            return { error: null };
          },
          markProductExt: async (id: string, ext: string) => {
            const target = dbProducts.find((x) => x.id === id);
            if (target) target.card_image_ext = ext;
          },
        });
        results.push(res);
      }
      return results;
    };

    // Primera corrida: crea 2 archivos (_c900.webp), salta .webp <= 900
    const pass1 = await runPass();
    expect(pass1.map((r) => r.status)).toEqual(["created", "created", "skipped_webp_lt900"]);
    expect(pass1[0].c900_dim).toBe("675x900");
    expect(pass1[1].c900_dim).toBe("600x800"); // SIN agrandar
    expect(uploadCalls).toBe(2);
    expect(dbProducts.map((p) => p.card_image_ext)).toEqual(["webp", "webp", null]);
    // Originales intactas
    expect(storageObjects.get("s_demo/products/p_big.jpg")).toBe(bigJpg);
    expect(storageObjects.get("s_demo/products/p_small_jpg.jpg")).toBe(smallJpg);
    expect(storageObjects.get("s_demo/products/p_small_webp.webp")).toBe(smallWebp);

    // Segunda corrida: idempotente -> crea 0 archivos
    const pass2 = await runPass();
    expect(pass2.map((r) => r.status)).toEqual([
      "skipped_already_marked",
      "skipped_already_marked",
      "skipped_webp_lt900",
    ]);
    expect(uploadCalls).toBe(2);

    // Rollback: borra SOLO *_c900.* y limpia card_image_ext = NULL
    const deleted: string[] = [];
    const rb = await rollbackStoreProducts({
      products: dbProducts,
      dryRun: false,
      removeObjects: async (batch: string[]) => {
        for (const key of batch) {
          deleted.push(key);
          storageObjects.delete(key);
        }
      },
      clearCardImageExt: async (ids: string[]) => {
        for (const id of ids) {
          const target = dbProducts.find((x) => x.id === id);
          if (target) target.card_image_ext = null;
        }
      },
    });
    expect(rb.deletedCount).toBe(2);
    expect(rb.clearedDbCount).toBe(2);
    expect(deleted.every((k) => /_c900\.webp$/.test(k))).toBe(true);
    expect(dbProducts.every((p) => p.card_image_ext === null)).toBe(true);
    // Originales siguen 100% intactas tras el rollback
    expect(storageObjects.has("s_demo/products/p_big.jpg")).toBe(true);
    expect(storageObjects.has("s_demo/products/p_small_jpg.jpg")).toBe(true);
    expect(storageObjects.has("s_demo/products/p_small_webp.webp")).toBe(true);
  });
});
