import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resolveFeaturedGridProducts } from "../catalog-layout-helpers";
import {
  compareProductsDbOrder,
  computeInitialViewCursor,
  computeMaxPagesForView,
  mergeProductsInDbOrder,
} from "../catalog-pagination";
import { DESIGN_STRUCTURES } from "../design-catalog";
import { THEME_PRESETS } from "../theme-presets";
import {
  applyThemePresetToDesignState,
  isDarkBackgroundByContrast,
} from "../design-panel-state";
import type { Product } from "../types";

function walkSrcFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      walkSrcFiles(full, acc);
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

describe("F78 · Arreglos chicos (lógica pura y reglas estáticas)", () => {
  const mkProd = (id: string, featured: boolean) => ({
    id,
    name: `Producto ${id}`,
    description: featured ? "Hermoso #destacado" : "Normal",
  });

  it("E6 (RF-78.3): 5 productos, todos destacados → la grilla muestra los 5", () => {
    const allFive = [1, 2, 3, 4, 5].map((n) => mkProd(String(n), true));
    const res = resolveFeaturedGridProducts(allFive, {
      activeCat: "all",
      isNarrowing: false,
      hideCarouselAll: false,
      showCarousel: true,
    });
    expect(res).toHaveLength(5);
    expect(res.map((p) => p.id)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("E7 (RF-78.3): 5 productos, 2 destacados → la grilla muestra los 3 no destacados", () => {
    const mixed = [
      mkProd("1", true),
      mkProd("2", true),
      mkProd("3", false),
      mkProd("4", false),
      mkProd("5", false),
    ];
    const res = resolveFeaturedGridProducts(mixed, {
      activeCat: "all",
      isNarrowing: false,
      hideCarouselAll: false,
      showCarousel: true,
    });
    expect(res).toHaveLength(3);
    expect(res.map((p) => p.id)).toEqual(["3", "4", "5"]);
  });

  it("RF-78.3: si la dueña apagó los destacados (showCarousel: false), la grilla muestra todos", () => {
    const mixed = [
      mkProd("1", true),
      mkProd("2", true),
      mkProd("3", false),
      mkProd("4", false),
      mkProd("5", false),
    ];
    const res = resolveFeaturedGridProducts(mixed, {
      activeCat: "all",
      isNarrowing: false,
      hideCarouselAll: false,
      showCarousel: false,
    });
    expect(res).toHaveLength(5);
  });

  it("RF-78.3: con catálogo corto hideCarouselAll=true o categoría seleccionada, muestra todos", () => {
    const mixed = [mkProd("1", true), mkProd("2", false)];
    expect(
      resolveFeaturedGridProducts(mixed, {
        activeCat: "all",
        isNarrowing: false,
        hideCarouselAll: true,
        showCarousel: true,
      }),
    ).toHaveLength(2);
    expect(
      resolveFeaturedGridProducts(mixed, {
        activeCat: "cat_1",
        isNarrowing: true,
        hideCarouselAll: false,
        showCarousel: true,
      }),
    ).toHaveLength(2);
  });

  it("RF-78.5: 0 ocurrencias de zinc-550 en src/", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const files = walkSrcFiles(srcDir);
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (content.includes("zinc-550")) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("RF-78.7: 0 referencias a incViews o incWhatsappClicks en src/", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const files = walkSrcFiles(srcDir);
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (/\b(incViews|incWhatsappClicks)\b/.test(content)) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("Remate #1: catalog-pagination mantiene cursor por vista y orden sort_order ASC, created_at DESC", () => {
    const makeP = (id: string, sortOrder: number, categoryId = "cA", createdAt = "2026-10-01T00:00:00Z"): Product => ({
      id,
      name: `Prod ${id}`,
      price: 10,
      categoryId,
      image: "",
      visible: true,
      isSample: false,
      sortOrder,
      createdAt,
    });

    const initial36 = Array.from({ length: 36 }, (_, i) => makeP(`p${i + 1}`, i + 1, "cA"));
    const catDos = Array.from({ length: 18 }, (_, i) => makeP(`p${79 + i}`, 79 + i, "cB"));
    const midBatch = Array.from({ length: 24 }, (_, i) => makeP(`p${37 + i}`, 37 + i, "cA"));

    expect(
      computeInitialViewCursor({
        initialStoreProducts: initial36,
        activeCat: "all",
        query: "",
        hasPriceFilter: false,
      }),
    ).toBe(36);
    expect(
      computeInitialViewCursor({
        initialStoreProducts: initial36,
        activeCat: "cB",
        query: "",
        hasPriceFilter: false,
      }),
    ).toBe(0);
    expect(
      computeInitialViewCursor({
        initialStoreProducts: initial36,
        activeCat: "cA",
        query: "",
        hasPriceFilter: false,
      }),
    ).toBe(36);

    const afterCatDos = mergeProductsInDbOrder(initial36, catDos);
    const afterMid = mergeProductsInDbOrder(afterCatDos, midBatch);
    expect(afterMid.map((p) => p.sortOrder)).toEqual([
      ...Array.from({ length: 60 }, (_, i) => i + 1),
      ...Array.from({ length: 18 }, (_, i) => 79 + i),
    ]);

    // Empate en sortOrder desempata por created_at DESC
    const older = makeP("a", 0, "cA", "2026-10-01T00:00:00Z");
    const newer = makeP("b", 0, "cA", "2026-10-05T00:00:00Z");
    expect(compareProductsDbOrder(newer, older)).toBeLessThan(0);

    expect(computeMaxPagesForView(96, 24)).toBe(5);
    expect(computeMaxPagesForView(251, 24)).toBe(12);
  });

  it("Agregado 25 dic #1: applyThemePresetToDesignState aplica isDark con colores en 7 presets × 17 diseños sin agregar oscuro a temaEditable", () => {
    for (const id of ["nature", "bite", "lookbook", "bloom_floral"] as const) {
      const struct = DESIGN_STRUCTURES.find((s) => s.id === id);
      expect(struct).toBeDefined();
      expect(struct!.spec.temaEditable).not.toContain("oscuro");
    }

    expect(THEME_PRESETS).toHaveLength(7);
    expect(DESIGN_STRUCTURES).toHaveLength(17);

    const baseCurrent = {
      brandColor: "#4f46e5",
      bgColor: "#ffffff",
      textColor: "#18181b",
      cardBg: "#ffffff",
      accentColor: "#e2e8f0",
      borderRadius: "12px",
      imgShape: "rounded" as const,
      isDark: false,
      typography: "sans" as const,
      cardStyle: "standard" as const,
    };

    for (const struct of DESIGN_STRUCTURES) {
      for (const preset of THEME_PRESETS) {
        const res = applyThemePresetToDesignState(baseCurrent, preset.values, struct.spec);
        if (struct.spec.temaEditable.includes("colores")) {
          expect(res.isDark).toBe(preset.values.isDark);
          expect(res.bgColor).toBe(preset.values.bgColor);
          expect(res.textColor).toBe(preset.values.textColor);
          expect(res.cardBg).toBe(preset.values.cardBg);
        }
      }
    }
  });

  it("Agregado 25 dic #2: #526f69 pasa a oscuro y los 11 fondos de BG_COLORS conservan su resultado", () => {
    expect(isDarkBackgroundByContrast("#526f69")).toBe(true);

    const expected11: Array<[string, boolean]> = [
      ["#ffffff", false],
      ["#fdfaf5", false],
      ["#fff5f7", false],
      ["#f0fefb", false],
      ["#eff6ff", false],
      ["#faf5eb", false],
      ["#f8fafc", false],
      ["#0d1f0f", true],
      ["#1e293b", true],
      ["#0f172a", true],
      ["#09090b", true],
    ];
    for (const [hex, expectedDark] of expected11) {
      expect(isDarkBackgroundByContrast(hex), `Fondo ${hex}`).toBe(expectedDark);
    }
  });
});
