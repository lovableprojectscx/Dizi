/**
 * @file design-panel-state.ts
 * @description Helpers puros para el estado del panel `/admin/diseno` (F60 Paso 1 y F61):
 * - Extracción de snapshot canónico de los campos editables de diseño desde `Store`.
 * - Detección determinista de cambios sin guardar (`isDesignStateDirty`).
 * - Aplicación de presets respetando `estiloFijo` y `temaEditable` (RF-61.1).
 * - Resolución de paleta oscura de fábrica para diseños `oscuroDeFabrica` sin fondo propio (RF-61.2).
 * - Normalización de `photoFormat` al guardar según los formatos admitidos por el diseño (RF-61.3).
 * - Visibilidad del aviso de destacados sin productos en oferta (RF-61.4).
 */

import {
  DESIGN_STRUCTURES,
  getDesignSpec,
  resolveStructureId,
  type DesignSpec,
  type PhotoFormat,
} from "./design-catalog";
import { getContrastRatio, hexToRgb } from "./brand-cover";
import { resolveProfileTags, type ProfileTagItem } from "./profile-tags";
import type { Store } from "./types";

export interface DesignFormSnapshot {
  selectedStructure: string;
  brandColor: string;
  bgColor: string;
  textColor: string;
  cardBg: string;
  accentColor: string;
  borderRadius: string;
  imgShape: "square" | "rounded" | "circle";
  isDark: boolean;
  typography: "sans" | "serif" | "rounded" | "modern";
  cardStyle: "standard" | "flat" | "shadow" | "curved";
  bannerImage: string;
  bannerTitle: string;
  bannerTagline: string;
  bannerBottomTag: string;
  bannerStyle: "direct" | "framed" | "curved";
  promoBarEnabled: boolean;
  promoBarText: string;
  promoBarActionType: "none" | "product" | "category" | "url" | "coupon" | "cart";
  promoBarActionValue: string;
  promoBarBgColor: string;
  promoBarTextColor: string;
  promoBarIsMarquee: boolean;
  showFeatured: boolean;
  showDiscountPct: boolean;
  wholesaleEnabled: boolean;
  photoFormat: "square" | "portrait" | "contain" | null;
  profileTags: ProfileTagItem[];
}

/**
 * F61: Resuelve los colores iniciales del panel para una tienda.
 * Si un color está vacío (`null`/`undefined`/`""`) en la base de datos y el diseño guardado
 * es oscuro de fábrica (`oscuroDeFabrica: true`), usa los mismos fallbacks oscuros que muestra
 * `PublicCatalog` / `defaultTheme` del diseño (p. ej. `#0d1117` en Diagonal) para que cualquier
 * edición parcial (como cambiar solo el acento) parta de lo que la dueña ve en vivo.
 */
export function getInitialThemeColorsForStore(
  store: Partial<Store> | null | undefined,
  structureId: string,
): PanelThemeColors {
  const s = store as any;
  const struct = DESIGN_STRUCTURES.find((d) => d.id === structureId);
  const useDarkFallback = Boolean(struct?.spec.oscuroDeFabrica && struct.defaultTheme);

  const fallbackBg = useDarkFallback ? (struct!.defaultTheme.bgColor ?? "#0d1117") : "#ffffff";
  const fallbackText = useDarkFallback ? (struct!.defaultTheme.textColor ?? "#f4f4f5") : "#1e293b";
  const fallbackCardBg = useDarkFallback ? (struct!.defaultTheme.cardBg ?? "#1c2128") : "#f8fafc";
  const fallbackAccent = useDarkFallback ? (struct!.defaultTheme.accentColor ?? "#21262d") : "#e0e7ff";
  const fallbackIsDark = useDarkFallback ? (struct!.defaultTheme.isDark ?? true) : false;

  const hasStr = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
  const hasBg = hasStr(s?.bgColor);

  return {
    bgColor: hasBg ? s.bgColor : fallbackBg,
    textColor: hasStr(store?.textColor) ? store!.textColor! : fallbackText,
    cardBg: hasStr(s?.cardBg) ? s.cardBg : fallbackCardBg,
    accentColor: hasStr(s?.accentColor) ? s.accentColor : fallbackAccent,
    // Si no hay bgColor guardado en BD y el diseño es oscuro de fábrica, el catálogo real
    // se renderiza en modo oscuro (aunque mapStoreFromDb normalice is_dark null a false).
    isDark:
      !hasBg && useDarkFallback
        ? fallbackIsDark
        : s?.isDark !== undefined && s?.isDark !== null
          ? Boolean(s.isDark)
          : fallbackIsDark,
  };
}

export function extractDesignFormSnapshot(store: Store): DesignFormSnapshot {
  const s = store as any;
  const selectedStructure = resolveStructureId(store.model, store.niche);
  const initialTheme = getInitialThemeColorsForStore(store, selectedStructure);
  return {
    selectedStructure,
    brandColor: store.brandColor || "#4f46e5",
    bgColor: initialTheme.bgColor,
    textColor: initialTheme.textColor,
    cardBg: initialTheme.cardBg,
    accentColor: initialTheme.accentColor,
    borderRadius: s.borderRadius || "12px",
    imgShape: s.imgShape || "rounded",
    isDark: initialTheme.isDark,
    typography: store.catalogTypography || "sans",
    cardStyle: store.cardStyle || "standard",
    bannerImage: s.bannerImage || "",
    bannerTitle: s.bannerTitle || "",
    bannerTagline: store.bannerTagline || "",
    bannerBottomTag: store.bannerBottomTag || "",
    bannerStyle: s.bannerStyle || "framed",
    promoBarEnabled: Boolean(store.promoBarEnabled),
    promoBarText: store.promoBarText || "",
    promoBarActionType: store.promoBarActionType || "none",
    promoBarActionValue: store.promoBarActionValue || "",
    promoBarBgColor: store.promoBarBgColor || "",
    promoBarTextColor: store.promoBarTextColor || "",
    promoBarIsMarquee: Boolean(store.promoBarIsMarquee),
    showFeatured: store.showFeatured !== false,
    showDiscountPct: store.showDiscountPct ?? false,
    wholesaleEnabled: store.wholesaleEnabled ?? false,
    photoFormat: store.photoFormat ?? s.photo_format ?? null,
    profileTags: resolveProfileTags(store.profileTags ?? store.profile_tags),
  };
}

export function serializeDesignSnapshot(snapshot: DesignFormSnapshot): string {
  return JSON.stringify({
    ...snapshot,
    profileTags: resolveProfileTags(snapshot.profileTags),
  });
}

export function isDesignStateDirty(
  current: DesignFormSnapshot,
  baseline: DesignFormSnapshot | null,
): boolean {
  if (!baseline) return false;
  return serializeDesignSnapshot(current) !== serializeDesignSnapshot(baseline);
}

/**
 * RF-61.2: Determina si una tienda ya tiene un color de fondo elegido explícitamente en BD.
 */
export function hasStoreCustomBgColor(store: Partial<Store> | null | undefined): boolean {
  if (!store) return false;
  const raw = (store as any).bgColor ?? (store as any).bg_color;
  return typeof raw === "string" && raw.trim().length > 0;
}

export interface PanelThemeColors {
  bgColor: string;
  textColor: string;
  cardBg: string;
  accentColor: string;
  isDark: boolean;
}

/**
 * RF-61.2: Al elegir un diseño oscuro de fábrica (`bite`, `diagonal`) en el panel
 * (cambiando de diseño en esta sesión, nunca sobre el diseño ya guardado),
 * si la tienda no tiene un color de fondo propio elegido por ella, usa los colores oscuros del diseño.
 * Si ya eligió un fondo propio (en BD o durante esta sesión) o sigue en su diseño guardado, respeta sus colores.
 */
export function resolveEffectivePanelTheme(
  current: PanelThemeColors,
  structureId: string,
  hasCustomBgColor: boolean,
  savedStructureId?: string | null,
): PanelThemeColors {
  if (hasCustomBgColor) {
    return current;
  }
  if (savedStructureId && structureId === savedStructureId) {
    return current;
  }
  const struct = DESIGN_STRUCTURES.find((s) => s.id === structureId);
  if (!struct || !struct.spec.oscuroDeFabrica || !struct.defaultTheme) {
    return current;
  }
  return {
    bgColor: struct.defaultTheme.bgColor ?? current.bgColor,
    textColor: struct.defaultTheme.textColor ?? current.textColor,
    cardBg: struct.defaultTheme.cardBg ?? current.cardBg,
    accentColor: struct.defaultTheme.accentColor ?? current.accentColor,
    isDark: struct.defaultTheme.isDark ?? true,
  };
}

export interface PresetTargetState {
  brandColor: string;
  bgColor: string;
  textColor: string;
  cardBg: string;
  accentColor: string;
  borderRadius: string;
  imgShape: "square" | "rounded" | "circle";
  isDark: boolean;
  typography: "sans" | "serif" | "rounded" | "modern";
  cardStyle: "standard" | "flat" | "shadow" | "curved";
}

/**
 * RF-61.1: Aplica un preset de tema modificando únicamente los campos que el diseño actual
 * permite editar (`spec.temaEditable`) y sin sobrescribir `typography` ni `cardStyle`
 * en diseños con `spec.estiloFijo`.
 */
export function applyThemePresetToDesignState(
  current: PresetTargetState,
  presetValues: PresetTargetState,
  spec: Pick<DesignSpec, "estiloFijo" | "temaEditable">,
): PresetTargetState {
  const editable = spec.temaEditable ?? [];
  const allowColors = editable.includes("colores");
  const allowDark = editable.includes("oscuro");
  const allowRadius = editable.includes("radio");
  const allowImgShape = editable.includes("formaFoto");
  const allowTypography = !spec.estiloFijo && editable.includes("tipografia");
  const allowCardStyle = !spec.estiloFijo && editable.includes("tarjeta");

  return {
    brandColor: allowColors ? presetValues.brandColor : current.brandColor,
    bgColor: allowColors ? presetValues.bgColor : current.bgColor,
    textColor: allowColors ? presetValues.textColor : current.textColor,
    cardBg: allowColors ? presetValues.cardBg : current.cardBg,
    accentColor: allowColors ? presetValues.accentColor : current.accentColor,
    borderRadius: allowRadius ? presetValues.borderRadius : current.borderRadius,
    imgShape: allowImgShape ? presetValues.imgShape : current.imgShape,
    isDark: allowDark || allowColors ? presetValues.isDark : current.isDark,
    typography: allowTypography ? presetValues.typography : current.typography,
    cardStyle: allowCardStyle ? presetValues.cardStyle : current.cardStyle,
  };
}

const LIGHT_TEXT_RGB = { r: 244, g: 244, b: 245 }; // #f4f4f5
const DARK_TEXT_RGB = { r: 24, g: 24, b: 27 }; // #18181b

/**
 * F78 (Agregado 25 dic): Decide si un fondo elegido manualmente debe ir en modo oscuro
 * comparando el contraste WCAG contra letra clara (#f4f4f5) vs letra oscura (#18181b).
 */
export function isDarkBackgroundByContrast(bgHex: string): boolean {
  const rgb = hexToRgb(bgHex);
  if (!rgb) return false;
  const contrastWithLight = getContrastRatio(rgb, LIGHT_TEXT_RGB);
  const contrastWithDark = getContrastRatio(rgb, DARK_TEXT_RGB);
  return contrastWithLight > contrastWithDark;
}

/**
 * RF-61.3: Al guardar, si el formato de foto seleccionado no lo admite el diseño elegido,
 * se normaliza a `null` ("como siempre" / vacío).
 */
export function normalizePhotoFormatForDesign(
  photoFormat: PhotoFormat | null | undefined,
  structureId: string,
  niche?: string | null,
): PhotoFormat | null {
  if (!photoFormat) return null;
  const spec = getDesignSpec(structureId, niche);
  const allowed = spec.formatosFoto ?? [];
  return allowed.includes(photoFormat) ? photoFormat : null;
}

/**
 * RF-61.4: Determina si debe mostrarse el aviso de destacados sin productos en oferta en Módulos.
 */
export function shouldShowFeaturedNoOffersNotice(
  specDestacados: boolean,
  showFeatured: boolean,
  onSaleCount: number,
): boolean {
  return Boolean(specDestacados && showFeatured && onSaleCount === 0);
}
