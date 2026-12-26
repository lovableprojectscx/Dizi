/**
 * Helpers puros de layout del catálogo público (F72 Parte A).
 * Mantienen en un solo lugar las reglas compartidas y permiten probarlas en Vitest.
 */

export type EffectiveBannerStyle = "direct" | "framed" | "curved";

export function resolveEffectiveBloomBannerStyle(params: {
  niche?: string | null;
  bannerStyle?: string | null;
  isTiendaEstiloAnterior: boolean;
  fixedCorteBanner?: EffectiveBannerStyle;
}): EffectiveBannerStyle {
  const defaultBannerStyle: EffectiveBannerStyle =
    params.niche === "floreria" ? "curved" : "framed";

  const raw = params.isTiendaEstiloAnterior
    ? params.bannerStyle || defaultBannerStyle
    : params.fixedCorteBanner || params.bannerStyle || defaultBannerStyle;

  if (raw === "direct" || raw === "curved" || raw === "framed") {
    return raw;
  }
  return defaultBannerStyle;
}

/**
 * F72-A5 (D1): Quita el `pt-6` de `<main>` SOLO en diseño Bloom (`bloom_general` / `bloom_floral`)
 * cuando el primer bloque visible es un banner full-bleed (`direct` con `-mx-4`), sin BrandCover y sin filtros activos.
 * En `curved`, `framed`, `nature`, `bite`, `lookbook` y demás diseños mantiene `pt-6`.
 */
export function shouldRemoveMainTopPadding(params: {
  layout: string;
  mode: "catalog" | "bio";
  isNarrowing: boolean;
  showsBrandCover: boolean;
  activeBannersCount: number;
  effectiveBannerStyle: EffectiveBannerStyle;
}): boolean {
  if (params.layout !== "bloom") return false;
  if (params.mode !== "catalog") return false;
  if (params.isNarrowing) return false;
  if (params.showsBrandCover) return false;
  if (params.activeBannersCount <= 0) return false;
  return params.effectiveBannerStyle === "direct";
}

/**
 * F78 (RF-78.3): Resuelve qué productos van en la grilla principal en Bloom, Nature y Bite.
 * - Si hay categoría/filtro activo, si el carrusel está oculto por catálogo corto (`hideCarouselAll`)
 *   o si la dueña apagó los destacados (`showCarousel === false`), la grilla muestra todos.
 * - Si el carrusel está visible y al excluir los `#destacado` todavía quedan productos,
 *   la grilla muestra solo los no destacados (evitando repetir los del carrusel).
 * - Si TODOS los productos son `#destacado`, la grilla los muestra todos en vez de quedar vacía.
 */
export function resolveFeaturedGridProducts<
  T extends { name?: string; description?: string },
>(
  filtered: T[],
  opts: {
    activeCat: string;
    isNarrowing: boolean;
    hideCarouselAll: boolean;
    showCarousel?: boolean;
  },
): T[] {
  if (
    opts.activeCat !== "all" ||
    opts.isNarrowing ||
    opts.hideCarouselAll ||
    opts.showCarousel === false
  ) {
    return filtered;
  }
  const nonFeatured = filtered.filter(
    (p) => !(p.description?.includes("#destacado") || p.name?.includes("#destacado")),
  );
  return nonFeatured.length > 0 ? nonFeatured : filtered;
}
