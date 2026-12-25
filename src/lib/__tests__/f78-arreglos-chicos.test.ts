import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resolveFeaturedGridProducts } from "../catalog-layout-helpers";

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
});
