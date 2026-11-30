import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  getCardImageUrl,
  getCardImageFallbackCandidates,
  getOriginalImageUrl,
  NO_IMAGE_PLACEHOLDER,
} from "@/lib/image-utils";

const PUBLIC_CATALOG_PATH = path.resolve(
  __dirname,
  "../components/public/PublicCatalog.tsx"
);
const source = fs.readFileSync(PUBLIC_CATALOG_PATH, "utf8");
const lines = source.split(/\r?\n/);

function getSnippetAround(needle: string, windowLines = 45): string {
  const idx = lines.findIndex((l) => l.includes(needle));
  expect(idx).toBeGreaterThan(-1);
  return lines.slice(Math.max(0, idx - 5), idx + windowLines).join("\n");
}

describe("F59c — Corrección post-merge: Destacados/carruseles <=300px usan _c900 y 1-col/wide usan original", () => {
  const SUP_ORIG =
    "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_yx0c0wm/products/t11bzym9_1791580236868.jpg";

  it("Caso 1 (L4529 · lookbook 1 columna): mantiene getOriginalImageUrl(p.image)", () => {
    const snippet = getSnippetAround("/* 1. Large Fashion Aspect Ratio Image */", 20);
    expect(snippet).toContain("getOriginalImageUrl(p.image)");
    expect(snippet).toContain("getCardImageFallbackCandidates(p.image)");
    expect(getOriginalImageUrl(SUP_ORIG)).not.toContain("_c900");
  });

  it("Caso 2 (L5187 · tiles isWide): mantiene getOriginalImageUrl para isWide y getCardImageUrl para !isWide", () => {
    const snippet = getSnippetAround('cfg.layout === "tiles"', 35);
    expect(snippet).toContain("isWide ? getOriginalImageUrl(p.image) : getCardImageUrl(p.image, p.cardImageExt)");
    expect(snippet).toContain("getCardImageFallbackCandidates(p.image)");
  });

  it("Caso 3 (L5495 · diagonal 1 columna en móvil): mantiene getOriginalImageUrl(p.image)", () => {
    const snippet = getSnippetAround('cfg.layout === "diagonal"', 45);
    expect(snippet).toContain("getOriginalImageUrl(p.image)");
    expect(snippet).toContain("getCardImageFallbackCandidates(p.image)");
  });

  it("Caso 4 (L5957 · bite carrusel Destacados <=300px): usa getCardImageUrl(p.image, p.cardImageExt) con fallback", () => {
    const idx = lines.findIndex((l) => l.includes("w-[220px] sm:w-[280px] lg:w-[300px] shrink-0 snap-start rounded-3xl"));
    expect(idx).toBeGreaterThan(-1);
    const snippet = lines.slice(idx, idx + 35).join("\n");
    expect(snippet).toContain("getCardImageUrl(p.image, p.cardImageExt)");
    expect(snippet).not.toContain("getOriginalImageUrl(p.image)");
    expect(snippet).toContain("getCardImageFallbackCandidates(p.image)");
    expect(getCardImageUrl(SUP_ORIG, "webp")).toContain("t11bzym9_1791580236868_c900.webp");
  });

  it("Caso 5 (L6782 · nature carrusel Destacados <=290px): usa getCardImageUrl(p.image, p.cardImageExt) con fallback", () => {
    const idx = lines.findIndex((l) => l.includes("w-[210px] sm:w-[260px] lg:w-[290px] shrink-0 snap-start p-3"));
    expect(idx).toBeGreaterThan(-1);
    const snippet = lines.slice(idx, idx + 35).join("\n");
    expect(snippet).toContain("getCardImageUrl(p.image, p.cardImageExt)");
    expect(snippet).not.toContain("getOriginalImageUrl(p.image)");
    expect(snippet).toContain("getCardImageFallbackCandidates(p.image)");
  });

  it("Caso 6 (L7555 · bloom carrusel Destacados <=300px, usado por onfeet): usa getCardImageUrl(p.image, p.cardImageExt) con fallback", () => {
    const idx = lines.findIndex((l) => l.includes("className={cn(featuredCardClass)}"));
    expect(idx).toBeGreaterThan(-1);
    const snippet = lines.slice(idx, idx + 30).join("\n");
    expect(snippet).toContain("getCardImageUrl(p.image, p.cardImageExt)");
    expect(snippet).not.toContain("getOriginalImageUrl(p.image)");
    expect(snippet).toContain("getCardImageFallbackCandidates(p.image)");

    const fallback = getCardImageFallbackCandidates(SUP_ORIG);
    expect(fallback[0]).toContain("t11bzym9_1791580236868.jpg");
    expect(fallback[fallback.length - 1]).toBe(NO_IMAGE_PLACEHOLDER);
  });

  it("Solo quedan exactamente 3 usos de getOriginalImageUrl(p.image) en PublicCatalog.tsx (lookbook, tiles isWide, diagonal)", () => {
    const count = lines.filter((l) => l.includes("getOriginalImageUrl(p.image)")).length;
    expect(count).toBe(3);
  });
});
