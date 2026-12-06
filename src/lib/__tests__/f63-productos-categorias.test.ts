import { describe, it, expect } from "vitest";
import {
  getCategoriesWithVisibleProducts,
  shouldShowCategoryBar,
} from "../category-utils";
import {
  RECENT_UPLOAD_WINDOW_MS,
  getBulkFileSignature,
  pruneRecentUploads,
  findRecentDuplicateFiles,
} from "../bulk-upload-utils";
import { getProductStoragePathsToDelete } from "../store";
import type { Category, Product } from "../types";

describe("F63 — Categorías, carga masiva y borrado de archivos", () => {
  describe("RF-63.1: Barra de categorías según categorías con productos visibles", () => {
    it("E1 oculta barra cuando solo existe General con productos", () => {
      const categories: Category[] = [{ id: "c1", name: "General" }];
      const products: Product[] = [
        { id: "p1", name: "Polo", price: 50, categoryId: "c1", visible: true, image: "" },
        { id: "p2", name: "Short", price: 40, categoryId: "c1", visible: true, image: "" },
      ];
      expect(getCategoriesWithVisibleProducts(categories, products)).toHaveLength(1);
      expect(shouldShowCategoryBar(categories, products)).toBe(false);
    });

    it("E1 cuenta solo categorías con productos visibles (ignora ocultos y samples)", () => {
      const categories: Category[] = [
        { id: "c1", name: "General" },
        { id: "c2", name: "Oculta" },
        { id: "c3", name: "SoloSample" },
      ];
      const products: Product[] = [
        { id: "p1", name: "Polo", price: 50, categoryId: "c1", visible: true, image: "" },
        { id: "p2", name: "Draft", price: 40, categoryId: "c2", visible: false, image: "" },
        { id: "p3", name: "Sample", price: 30, categoryId: "c3", visible: true, isSample: true, image: "" },
      ];
      const visibleCats = getCategoriesWithVisibleProducts(categories, products);
      expect(visibleCats.map((c) => c.id)).toEqual(["c1"]);
      expect(shouldShowCategoryBar(categories, products)).toBe(false);
    });

    it("E2 muestra barra cuando hay 2 o más categorías con productos visibles", () => {
      const categories: Category[] = [
        { id: "c1", name: "Polos" },
        { id: "c2", name: "Pantalones" },
      ];
      const products: Product[] = [
        { id: "p1", name: "Polo", price: 50, categoryId: "c1", visible: true, image: "" },
        { id: "p2", name: "Jean", price: 120, categoryId: "c2", visible: true, image: "" },
      ];
      expect(shouldShowCategoryBar(categories, products)).toBe(true);
    });

    it("usa productCount del servidor cuando está presente", () => {
      const categories: Category[] = [
        { id: "c1", name: "General", productCount: 5 },
        { id: "c2", name: "Vacía", productCount: 0 },
      ];
      expect(shouldShowCategoryBar(categories, [])).toBe(false);

      const twoActive: Category[] = [
        { id: "c1", name: "Polos", productCount: 3 },
        { id: "c2", name: "Gorras", productCount: 2 },
      ];
      expect(shouldShowCategoryBar(twoActive, [])).toBe(true);
    });
  });

  describe("RF-63.5: Detección de duplicados en carga masiva (ventana 10 min)", () => {
    it("E7 detecta el mismo archivo subido dentro de los últimos 10 minutos", () => {
      const now = 1_700_000_000_000;
      const file = { name: "vestido.png", size: 123456, lastModified: 1_699_000_000_000 };
      const entries = [
        {
          key: getBulkFileSignature(file),
          fileName: file.name,
          uploadedAt: now - 5 * 60 * 1000,
        },
      ];
      const dups = findRecentDuplicateFiles([file], entries, now);
      expect(dups).toHaveLength(1);
      expect(dups[0].name).toBe("vestido.png");
    });

    it("no marca duplicado si pasaron más de 10 minutos o si es otro archivo", () => {
      const now = 1_700_000_000_000;
      const file = { name: "vestido.png", size: 123456, lastModified: 1_699_000_000_000 };
      const expired = [
        {
          key: getBulkFileSignature(file),
          fileName: file.name,
          uploadedAt: now - (RECENT_UPLOAD_WINDOW_MS + 1000),
        },
      ];
      expect(pruneRecentUploads(expired, now)).toEqual([]);
      expect(findRecentDuplicateFiles([file], expired, now)).toEqual([]);
    });
  });

  describe("RF-63.6: Rutas de Storage al borrar producto (3 archivos)", () => {
    it("E8 incluye original, _thumb.webp y _c900.webp", () => {
      const url =
        "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/store-1/products/prod-1_1700000.webp?t=123";
      const paths = getProductStoragePathsToDelete(url, "webp");
      expect(paths).toEqual([
        "store-1/products/prod-1_1700000.webp",
        "store-1/products/prod-1_1700000_thumb.webp",
        "store-1/products/prod-1_1700000_c900.webp",
      ]);
    });

    it("devuelve [] para URLs externas que no son de Storage", () => {
      expect(getProductStoragePathsToDelete("https://example.com/foto.jpg")).toEqual([]);
    });
  });
});
