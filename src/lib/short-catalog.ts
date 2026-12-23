/**
 * @file short-catalog.ts
 * @description F73-B — Funciones puras para el catálogo corto (1–5 productos) y legibilidad
 * de precio/textos según contraste WCAG 2.1 contra el fondo compuesto real.
 *
 * Única fuente de verdad para:
 *  - Puerta de activación (fecha de corte + lista de slugs aprobados por Jack, vacía al inicio).
 *  - Conteo de productos (respeta `totalProductsCount` público; en panel excluye ocultos y muestra).
 *  - Composición por cantidad (RF-73.10, analisis-parte-B.md §4 y §5).
 *  - Contraste legible de precio, nombre, texto secundario y contorno WA de marca (RF-73.8).
 */

import { getContrastRatio, hexToRgb } from "./brand-cover";
import type { Product, Store } from "./types";

/**
 * Medianoche de Lima (UTC-5) del 26 dic 2026.
 * Se confirma el día real del merge.
 */
export const SHORT_CATALOG_CUTOFF_ISO = "2026-12-26T05:00:00.000Z";

/**
 * Lista corta de tiendas existentes aprobadas explícitamente por Jack.
 * Vacía al inicio: ninguna tienda existente cambia sin su OK.
 */
export const APPROVED_SHORT_CATALOG_SLUGS: ReadonlySet<string> = new Set([]);

export interface ShortCatalogStoreSource {
  slug?: string | null;
  createdAt?: string | null;
  created_at?: string | null;
  totalProductsCount?: number | null;
  products?: Array<Partial<Product> & { isSample?: boolean; is_sample?: boolean }> | null;
}

/**
 * Puerta única de F73-B.
 * - Sin fecha de creación (o fecha inválida): se trata como tienda existente (false).
 * - Slug en APPROVED_SHORT_CATALOG_SLUGS: true.
 * - createdAt >= SHORT_CATALOG_CUTOFF_ISO: true.
 */
export function isShortCatalogEnabled(
  store: ShortCatalogStoreSource | null | undefined,
): boolean {
  if (!store) return false;
  const slug = (store.slug || "").trim().toLowerCase();
  if (slug && APPROVED_SHORT_CATALOG_SLUGS.has(slug)) {
    return true;
  }
  const rawCreated = store.createdAt ?? store.created_at ?? null;
  if (!rawCreated || typeof rawCreated !== "string") return false;
  const createdMs = Date.parse(rawCreated);
  const cutoffMs = Date.parse(SHORT_CATALOG_CUTOFF_ISO);
  if (!Number.isFinite(createdMs) || !Number.isFinite(cutoffMs)) return false;
  return createdMs >= cutoffMs;
}

/**
 * C1: Conteo de productos para composición de catálogo corto.
 * - No reemplaza `totalProductsCount` usado por la paginación (`PublicCatalog.tsx:1482`).
 * - Si `store.totalProductsCount` es un número finito (rutas públicas / vista previa del registro), lo usa.
 * - Si llega vacío (panel / "Mira cómo va quedando"), cuenta únicamente productos visibles y sin muestra.
 */
export function getShortCatalogProductCount(
  store: ShortCatalogStoreSource | null | undefined,
): number {
  if (!store) return 0;
  if (typeof store.totalProductsCount === "number" && Number.isFinite(store.totalProductsCount)) {
    return Math.max(0, Math.floor(store.totalProductsCount));
  }
  const list = store.products || [];
  return list.filter((p) => {
    if (!p) return false;
    if (p.visible === false) return false;
    if (p.isSample === true || p.is_sample === true) return false;
    return true;
  }).length;
}

export type ShortCatalogMode =
  | "default"
  | "single-full"
  | "single-horizontal"
  | "last-full"
  | "last-centered"
  | "last-horizontal";

export interface ShortCatalogLayoutParams {
  enabled: boolean;
  designId: string;
  totalProductsCount: number;
  visibleCount?: number;
  isNarrowing: boolean;
  hasGridAd: boolean;
  hasFirstImage: boolean;
  hasBanner: boolean;
  aspectRatio?: string | null;
}

export interface ShortCatalogLayoutDecision {
  isShortActive: boolean;
  mode: ShortCatalogMode;
  hideSearch: boolean;
  hideCarouselAll: boolean;
  hideCarouselFallback: boolean;
  useLargeBrandCover: boolean;
}

/**
 * Calcula únicamente el modo de composición de una grilla según la cantidad
 * de tarjetas que ESA grilla realmente va a pintar (`gridCount`).
 */
export function resolveShortGridMode(params: {
  isShortActive: boolean;
  designId: string;
  gridCount: number;
  isNarrowing: boolean;
  hasGridAd: boolean;
  hasFirstImage: boolean;
}): ShortCatalogMode {
  const { isShortActive, designId, gridCount, isNarrowing, hasGridAd, hasFirstImage } = params;
  if (!isShortActive || isNarrowing || designId === "diagonal" || gridCount <= 0 || gridCount >= 6) {
    return "default";
  }
  if (gridCount === 1) {
    return hasFirstImage ? "single-full" : "single-horizontal";
  }
  if (gridCount === 3 || gridCount === 5) {
    if (hasGridAd) return "default";
    if (designId === "overlay") return "last-full";
    if (designId === "arch") return "last-centered";
    return "last-horizontal";
  }
  return "default";
}

/**
 * Decide la composición y visibilidad de elementos para tiendas nuevas/aprobadas con 1–5 productos.
 */
export function getShortCatalogLayout(
  params: ShortCatalogLayoutParams,
): ShortCatalogLayoutDecision {
  const {
    enabled,
    designId,
    totalProductsCount,
    visibleCount,
    isNarrowing,
    hasGridAd,
    hasFirstImage,
    hasBanner,
    aspectRatio,
  } = params;

  const isShortActive = enabled && totalProductsCount >= 1 && totalProductsCount <= 5;
  if (!isShortActive) {
    return {
      isShortActive: false,
      mode: "default",
      hideSearch: false,
      hideCarouselAll: false,
      hideCarouselFallback: false,
      useLargeBrandCover: false,
    };
  }

  // C12: con 1 producto y formato vertical (3/4), mantener portada de 96px para que el precio quede <= 700px.
  const isPortraitSingle =
    totalProductsCount === 1 && (aspectRatio === "3/4" || aspectRatio === "3 / 4");
  const useLargeBrandCover =
    designId !== "perfil" && !hasBanner && !isPortraitSingle;

  const mode = resolveShortGridMode({
    isShortActive: true,
    designId,
    gridCount: visibleCount ?? totalProductsCount,
    isNarrowing,
    hasGridAd,
    hasFirstImage,
  });

  return {
    isShortActive: true,
    mode,
    hideSearch: true,
    hideCarouselAll: totalProductsCount === 1,
    hideCarouselFallback: true,
    useLargeBrandCover,
  };
}

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

/**
 * Parsea `#rgb`, `#rrggbb`, `rgb(...)` o `rgba(...)` a RGBA.
 */
export function parseCssColor(input: string | null | undefined): RgbaColor | null {
  if (!input || typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("#")) {
    const rgb = hexToRgb(trimmed);
    return rgb ? { ...rgb, a: 1 } : null;
  }
  const m = trimmed.match(
    /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i,
  );
  if (!m) return null;
  let a = 1;
  if (m[4] !== undefined) {
    a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  }
  return {
    r: Math.max(0, Math.min(255, Number(m[1]))),
    g: Math.max(0, Math.min(255, Number(m[2]))),
    b: Math.max(0, Math.min(255, Number(m[3]))),
    a: Math.max(0, Math.min(1, Number.isFinite(a) ? a : 1)),
  };
}

/**
 * Compone un color frontal con alfa sobre un color de fondo opaco.
 */
export function compositeRgba(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const a = fg.a + bg.a * (1 - fg.a);
  if (a <= 0) return { r: 255, g: 255, b: 255, a: 1 };
  return {
    r: Math.round((fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a),
    g: Math.round((fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a),
    b: Math.round((fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a),
    a: 1,
  };
}

export function rgbaToHex(c: RgbaColor): string {
  const h = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

/**
 * Resuelve el fondo real compuesto (p. ej. tarjeta semi-transparente en Nature/Bloom sobre bg personalizado).
 */
export function resolveEffectiveSurfaceHex(
  cardBg: string | null | undefined,
  pageBg: string | null | undefined,
  cardAlpha = 1,
): string {
  const bg = parseCssColor(pageBg) || { r: 255, g: 255, b: 255, a: 1 };
  const fgRaw = parseCssColor(cardBg);
  if (!fgRaw) return rgbaToHex(bg);
  const fg: RgbaColor = { ...fgRaw, a: fgRaw.a * Math.max(0, Math.min(1, cardAlpha)) };
  return rgbaToHex(compositeRgba(fg, bg));
}

/**
 * RF-73.8 / C9: Devuelve un color legible (>= minRatio) contra el fondo compuesto real.
 * Si `preferred` cumple `>= minRatio`, se conserva; si no, usa el primer respaldo que cumpla
 * o el de mayor contraste entre todos los candidatos.
 */
export function resolveReadableColor(
  preferred: string | null | undefined,
  surfaceBg: string | null | undefined,
  fallbacks: string[],
  minRatio = 4.5,
): string {
  const bg = parseCssColor(surfaceBg) || { r: 255, g: 255, b: 255, a: 1 };
  const prefRgb = parseCssColor(preferred);
  if (prefRgb && getContrastRatio(prefRgb, bg) >= minRatio) {
    return preferred as string;
  }

  let bestColor = fallbacks[0] || "#0f172a";
  let bestRatio = -1;

  for (const candidate of fallbacks) {
    const rgb = parseCssColor(candidate);
    if (!rgb) continue;
    const ratio = getContrastRatio(rgb, bg);
    if (ratio >= minRatio) return candidate;
    if (ratio > bestRatio) {
      bestRatio = ratio;
      bestColor = candidate;
    }
  }

  if (prefRgb) {
    const prefRatio = getContrastRatio(prefRgb, bg);
    if (prefRatio > bestRatio) return preferred as string;
  }

  return bestColor;
}

/**
 * Calcula los colores legibles de precio, texto principal, texto secundario y contorno WA de marca
 * para una tienda dada (se aplica únicamente cuando `isShortCatalogEnabled(store)` es true).
 */
export function getShortCatalogReadablePalette(params: {
  brandColor?: string | null;
  pageBg?: string | null;
  cardBg?: string | null;
  textColor?: string | null;
  mutedColor?: string | null;
  isDark?: boolean;
  cardAlpha?: number;
}) {
  const surfaceHex = resolveEffectiveSurfaceHex(
    params.cardBg,
    params.pageBg,
    params.cardAlpha ?? 1,
  );
  const darkInk = "#0f172a";
  const lightInk = "#f8fafc";
  const textFallbacks = params.isDark
    ? [lightInk, "#ffffff", darkInk, "#000000"]
    : [darkInk, "#000000", lightInk, "#ffffff"];
  const mutedFallbacks = params.isDark
    ? ["#cbd5e1", lightInk, "#ffffff", "#334155", darkInk, "#000000"]
    : ["#475569", "#334155", darkInk, "#000000", "#e2e8f0", lightInk, "#ffffff"];

  const readableText = resolveReadableColor(params.textColor, surfaceHex, textFallbacks, 4.5);
  const readableMuted = resolveReadableColor(params.mutedColor, surfaceHex, mutedFallbacks, 4.5);
  const readablePrice = resolveReadableColor(
    params.brandColor,
    surfaceHex,
    [readableText, ...textFallbacks],
    4.5,
  );
  // C8: solo se aplica donde el botón WA usa color de marca (Bloom, Nature, Diagonal).
  const readableBrandOutline = resolveReadableColor(
    params.brandColor,
    surfaceHex,
    [readableText, ...textFallbacks],
    3.0,
  );

  return {
    surfaceHex,
    readableText,
    readableMuted,
    readablePrice,
    readableBrandOutline,
  };
}

/**
 * Determina si un producto tiene una foto real cargada (evita agrandar "Sin foto" en 1 producto).
 */
export function productHasRealImage(product: Partial<Product> | null | undefined): boolean {
  if (!product) return false;
  const img = (product.image || "").trim();
  if (!img) return false;
  if (img.includes("sin-foto")) return false;
  return true;
}

/**
 * Auxiliar para detectar si un store tiene banner propio activo.
 */
export function storeHasOwnBanner(store: Partial<Store> | null | undefined): boolean {
  if (!store) return false;
  const raw = (store.bannerImage || "").trim();
  const list = Array.isArray(store.banners) ? store.banners.filter(Boolean) : [];
  if (list.length > 0) return true;
  return raw.length > 0;
}
