import { describe, expect, it, vi } from "vitest";
import {
  clearFirstSessionProgressActive,
  findLastCreatedProduct,
  getPublishedCardPreviewUrl,
  isFirstSessionProgressActive,
  markFirstSessionProgressActive,
  preloadPublishedImage,
  resolveFirstSessionPreviewStore,
  scheduleSafeRevoke,
  shouldLogSaltoProducto,
  shouldReopenFirstSessionProgress,
  shouldUseLocalPreview,
  type LocalPreviewEntry,
  type StorageLike,
} from "../first-session-preview";
import type { Product, Store } from "../types";

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "prod-1",
    name: "Polera",
    price: 79.9,
    categoryId: "cat-1",
    image:
      "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_test/products/prod-1_123.webp",
    cardImageExt: "webp",
    visible: true,
    isSample: false,
    isOnSale: false,
    sortOrder: 1,
    createdAt: "2026-12-22T12:00:00.000Z",
    ...overrides,
  };
}

function makeStore(products: Product[]): Store {
  return {
    id: "s_test",
    slug: "zz-audit-foto",
    name: "Tienda Prueba",
    phone: "51999888777",
    countryCode: "51",
    countryIso: "PE",
    plan: "pro",
    active: true,
    isPublished: true,
    createdAt: "2026-12-27T12:00:00.000Z",
    whatsappClicks: 0,
    model: "vitrina",
    categories: [{ id: "cat-1", name: "General" }],
    products,
  } as Store;
}

describe("F73 · Foto al instante (lógica pura A1–A5)", () => {
  it("A1/A2: usa la copia local mientras remoteReady=false y pasa a la publicada cuando remoteReady=true", () => {
    const prod = makeProduct();
    const store = makeStore([prod]);
    const entry: LocalPreviewEntry = {
      localUrl: "blob:https://dizi.idenza.site/local-1",
      publishedUrl: prod.image,
      localReadable: true,
      remoteReady: false,
    };

    const withLocal = resolveFirstSessionPreviewStore(store, { [prod.id]: entry });
    expect(withLocal.products[0].image).toBe(entry.localUrl);
    expect(withLocal.products[0].cardImageExt).toBeNull();

    const withRemote = resolveFirstSessionPreviewStore(store, {
      [prod.id]: { ...entry, remoteReady: true },
    });
    expect(withRemote).toBe(store);
    expect(withRemote.products[0].image).toBe(prod.image);
    expect(withRemote.products[0].cardImageExt).toBe("webp");
  });

  it("A3: si 'Corregir' cambió la foto (p.image !== publishedUrl), nunca muestra la copia local vieja", () => {
    const oldUrl =
      "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_test/products/prod-1_old.webp";
    const newUrl =
      "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_test/products/prod-1_new.webp";
    const prod = makeProduct({ image: newUrl });
    const entry: LocalPreviewEntry = {
      localUrl: "blob:https://dizi.idenza.site/old-local",
      publishedUrl: oldUrl,
      localReadable: true,
      remoteReady: false,
    };

    expect(shouldUseLocalPreview(prod, entry)).toBe(false);
    const resolved = resolveFirstSessionPreviewStore(makeStore([prod]), { [prod.id]: entry });
    expect(resolved.products[0].image).toBe(newUrl);
  });

  it("A4: si la copia local es ilegible (localReadable=false), usa la publicada desde el inicio", () => {
    const prod = makeProduct();
    const entry: LocalPreviewEntry = {
      localUrl: "blob:https://dizi.idenza.site/heic-bad",
      publishedUrl: prod.image,
      localReadable: false,
      remoteReady: false,
    };

    expect(shouldUseLocalPreview(prod, entry)).toBe(false);
    const resolved = resolveFirstSessionPreviewStore(makeStore([prod]), { [prod.id]: entry });
    expect(resolved.products[0].image).toBe(prod.image);
  });

  it("A1: getPublishedCardPreviewUrl apunta a _c900.webp cuando cardImageExt='webp'", () => {
    const prod = makeProduct({ cardImageExt: "webp" });
    expect(getPublishedCardPreviewUrl(prod)).toContain("_c900.webp");
  });

  it("A1/A5: preloadPublishedImage decodifica antes de llamar onLoaded y respeta cancelación", async () => {
    const origImage = globalThis.Image;
    const instances: Array<{
      src: string;
      naturalWidth: number;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      decode: ReturnType<typeof vi.fn>;
    }> = [];

    class MockImage {
      src = "";
      decoding = "";
      naturalWidth = 900;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      decode = vi.fn().mockResolvedValue(undefined);
      constructor() {
        instances.push(this);
      }
    }

    globalThis.Image = MockImage as unknown as typeof Image;
    try {
      const onLoaded = vi.fn();
      const onError = vi.fn();
      const cancel = preloadPublishedImage("https://cdn.example/img_c900.webp", onLoaded, onError);

      const first = instances[0];
      expect(first?.src).toBe("https://cdn.example/img_c900.webp");
      first?.onload?.();
      await Promise.resolve();
      expect(first?.decode).toHaveBeenCalledTimes(1);
      expect(onLoaded).toHaveBeenCalledTimes(1);
      expect(onError).not.toHaveBeenCalled();

      // Cancelación evita callback tardío
      const onLoaded2 = vi.fn();
      const cancel2 = preloadPublishedImage("https://cdn.example/img2.webp", onLoaded2);
      const second = instances[1];
      cancel2();
      second?.onload?.();
      await Promise.resolve();
      expect(onLoaded2).not.toHaveBeenCalled();
      cancel();
    } finally {
      globalThis.Image = origImage;
    }
  });

  it("A5: scheduleSafeRevoke revoca la URL de forma diferida", async () => {
    const revoke = vi.fn();
    scheduleSafeRevoke("blob:https://dizi.idenza.site/test-revoke", revoke);
    await new Promise((r) => setTimeout(r, 50));
    expect(revoke).toHaveBeenCalledWith("blob:https://dizi.idenza.site/test-revoke");
  });
});

describe("F73 · Recarga sin perder la guía (lógica pura B1–B6)", () => {
  function makeMemoryStorage(): StorageLike {
    const map = new Map<string, string>();
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
      removeItem: (k) => {
        map.delete(k);
      },
    };
  }

  it("B1/B2/B6: reabre solo con marca activa y 1–4 productos; con 0, 5+ o sin marca abre panel normal", () => {
    const storage = makeMemoryStorage();
    expect(isFirstSessionProgressActive("s_1", storage)).toBe(false);
    expect(shouldReopenFirstSessionProgress({ progressActive: false, publishedCount: 2 })).toBe(false);

    markFirstSessionProgressActive("s_1", storage);
    expect(isFirstSessionProgressActive("s_1", storage)).toBe(true);
    expect(shouldReopenFirstSessionProgress({ progressActive: true, publishedCount: 0 })).toBe(false);
    expect(shouldReopenFirstSessionProgress({ progressActive: true, publishedCount: 1 })).toBe(true);
    expect(shouldReopenFirstSessionProgress({ progressActive: true, publishedCount: 4 })).toBe(true);
    expect(shouldReopenFirstSessionProgress({ progressActive: true, publishedCount: 5 })).toBe(false);

    clearFirstSessionProgressActive("s_1", storage);
    expect(isFirstSessionProgressActive("s_1", storage)).toBe(false);
  });

  it("B3: shouldLogSaltoProducto devuelve false tras recargar si ya hay productos publicados", () => {
    expect(shouldLogSaltoProducto({ savedCountInSession: 0, publishedCount: 0 })).toBe(true);
    expect(shouldLogSaltoProducto({ savedCountInSession: 0, publishedCount: 2 })).toBe(false);
    expect(shouldLogSaltoProducto({ savedCountInSession: 1, publishedCount: 1 })).toBe(false);
  });

  it("B4: findLastCreatedProduct devuelve el último producto real creado por createdAt", () => {
    const p1 = makeProduct({ id: "p1", name: "Primero", createdAt: "2026-12-22T12:00:00.000Z", sortOrder: 1 });
    const p2 = makeProduct({ id: "p2", name: "Último", createdAt: "2026-12-22T12:05:00.000Z", sortOrder: 2 });
    const sample = makeProduct({ id: "p3", name: "Muestra", isSample: true, createdAt: "2026-12-22T12:10:00.000Z" });
    const hidden = makeProduct({ id: "p4", name: "Oculto", visible: false, createdAt: "2026-12-22T12:11:00.000Z" });

    expect(findLastCreatedProduct([p2, p1, sample, hidden])?.id).toBe("p2");
  });

  it("B5: si sessionStorage lanza error o no existe, no falla y devuelve false", () => {
    const brokenStorage: StorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(() => markFirstSessionProgressActive("s_1", brokenStorage)).not.toThrow();
    expect(() => clearFirstSessionProgressActive("s_1", brokenStorage)).not.toThrow();
    expect(isFirstSessionProgressActive("s_1", brokenStorage)).toBe(false);
    expect(isFirstSessionProgressActive("s_1", null)).toBe(false);
  });
});
