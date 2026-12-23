import { describe, expect, it, vi } from "vitest";
import {
  getPublishedCardPreviewUrl,
  preloadPublishedImage,
  resolveFirstSessionPreviewStore,
  scheduleSafeRevoke,
  shouldUseLocalPreview,
  type LocalPreviewEntry,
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
    let instance: {
      src: string;
      naturalWidth: number;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      decode: () => Promise<void>;
    } | null = null;

    class MockImage {
      src = "";
      decoding = "";
      naturalWidth = 900;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      decode = vi.fn().mockResolvedValue(undefined);
      constructor() {
        instance = this;
      }
    }

    globalThis.Image = MockImage as unknown as typeof Image;
    try {
      const onLoaded = vi.fn();
      const onError = vi.fn();
      const cancel = preloadPublishedImage("https://cdn.example/img_c900.webp", onLoaded, onError);

      expect(instance?.src).toBe("https://cdn.example/img_c900.webp");
      instance?.onload?.();
      await Promise.resolve();
      expect(instance?.decode).toHaveBeenCalledTimes(1);
      expect(onLoaded).toHaveBeenCalledTimes(1);
      expect(onError).not.toHaveBeenCalled();

      // Cancelación evita callback tardío
      const onLoaded2 = vi.fn();
      const cancel2 = preloadPublishedImage("https://cdn.example/img2.webp", onLoaded2);
      cancel2();
      instance?.onload?.();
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
