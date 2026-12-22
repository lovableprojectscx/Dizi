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
