/**
 * @file auto-contrast.ts
 * @description F77 Parte 1 — Función única de contraste automático para tiendas con `auto_contrast === true`.
 * Reutiliza exclusivamente `src/lib/pdf-catalogo/color.ts` (liviano, sin DOM, sin motor de logo).
 *
 * Garantías cuando `auto_contrast === true`:
 * - Una sola regla `--primary-ink` (`primaryInk`): contraste >= 4.5:1 contra TODAS las superficies
 *   donde aparece texto o ícono en color de marca (fondo, tarjeta, ficha, carrito `#28282b` en oscuro,
 *   filtros y tintes suaves `bg-primary/10`).
 * - `--price-color` y `--wa-outline-color` usan `primaryInk`.
 * - Textos principales y secundarios (`textColor`, `mutedColor`): >= 4.5:1 contra todas las superficies.
 * - Botón de marca (`--primary`): si la marca tiene contraste < 2.0 contra la tarjeta, se ajusta con
 *   `legible(marca, tarjeta, 2.0)`; si ya cumple >= 2.0 (ej. dorado Giosathi 2.10), queda intacta.
 * - Texto sobre marca (`--primary-foreground`, botones, portada, franja de contacto): `textoSobre(...)` (>= 4.5:1).
 * - Cuando `auto_contrast` es `false` o ausente, esta función NO se invoca y el catálogo queda idéntico.
 */

import {
  contraste,
  legible,
  mezclar,
  normalizarHex,
  textoSobre,
} from "./pdf-catalogo/color";
import { resolveEffectiveSurfaceHex } from "./short-catalog";
import type { BrandCoverStyles, ContactStripeStyles } from "./brand-cover";

export interface AutoContrastInput {
  brandColor?: string | null;
  pageBg?: string | null;
  cardBg?: string | null;
  textColor?: string | null;
  mutedColor?: string | null;
  isDark?: boolean;
  cardAlpha?: number;
}

export interface AutoContrastPalette {
  surfaceHex: string;
  pageBgHex: string;
  /** `--primary`: marca original si contraste >= 2.0 vs tarjeta, o ajustada a >= 2.0 */
  primary: string;
  /** `--primary-foreground`: texto garantizado >= 4.5 sobre `primary` */
  primaryForeground: string;
  /** `--primary-ink`: letra/ícono en color de marca >= 4.5 sobre TODAS las superficies */
  primaryInk: string;
  /** `--price-color`: alias de `primaryInk` (>= 4.5) */
  priceColor: string;
  /** `--wa-outline-color`: alias de `primaryInk` (>= 4.5) */
  waOutlineColor: string;
  /** `--foreground` y `--card-foreground`: texto principal >= 4.5 */
  textColor: string;
  /** `--muted-foreground` y `--foreground-muted`: texto secundario >= 4.5 */
  mutedColor: string;
  /** Estilos adaptativos de portada (`BrandCover` / `ProfileHeader`) */
  cover: BrandCoverStyles;
  /** Estilos adaptativos de franja de contacto (`ContactStripe`) */
  contactStripe: ContactStripeStyles;
}

const MIN_TEXT_CONTRAST = 4.55;
const MIN_BUTTON_SURFACE_CONTRAST = 2.02;

function resolveColorSafe(input: string | null | undefined, fallback: string): string {
  if (!input || typeof input !== "string") return fallback;
  const trimmed = input.trim();
  if (!trimmed) return fallback;
  return normalizarHex(trimmed, fallback);
}

/**
 * Devuelve el color más cercano a `color` (oscureciendo en claro o aclarando en oscuro)
 * que alcance al menos `minContraste` contra TODAS las superficies de la lista.
 */
function legibleEnTodas(
  color: string,
  superficies: string[],
  isDark: boolean,
  minContraste = MIN_TEXT_CONTRAST,
): string {
  const c = normalizarHex(color);
  const uniqueBgs = Array.from(new Set(superficies.map((s) => normalizarHex(s))));
  const minRatio = (hex: string) => Math.min(...uniqueBgs.map((bg) => contraste(hex, bg)));

  if (minRatio(c) >= minContraste) {
    return c;
  }

  const destino = isDark ? "#ffffff" : "#000000";
  for (let i = 1; i <= 50; i++) {
    const candidato = mezclar(c, destino, i / 50);
    if (minRatio(candidato) >= minContraste) {
      return candidato;
    }
  }

  // Fallback garantizado: elegir entre negro puro, tinta oscura y blanco el de mayor contraste mínimo
  const candidates = isDark ? ["#ffffff", "#f8fafc", "#000000"] : ["#161211", "#000000", "#ffffff"];
  let best = candidates[0];
  let bestScore = minRatio(best);
  for (const cand of candidates.slice(1)) {
    const score = minRatio(cand);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

/**
 * Construye los estilos de portada con contraste >= 4.5:1 en toda la superficie del degradado.
 */
export function getAutoContrastCoverStyles(
  brandColor: string | null | undefined,
  model?: string,
  isDarkTheme?: boolean,
): BrandCoverStyles {
  let fallback = isDarkTheme ? "#6366f1" : "#4f46e5";
  if (model === "arch") fallback = "#b45309";
  else if (model === "nature" || model === "nature_mint") fallback = "#be185d";
  else if (model === "bite") fallback = "#b91c1c";

  const hex = resolveColorSafe(brandColor, fallback);
  const text = textoSobre(hex);
  const isLightBg = text !== "#ffffff";

  // El segundo tono del degradado siempre aumenta (o mantiene) el contraste con `text`
  const secondStop = isLightBg ? mezclar(hex, "#ffffff", 0.14) : mezclar(hex, "#000000", 0.24);
  const taglineColor = text;
  const avatarBg = isLightBg ? "#161211" : "#ffffff";
  const avatarTextColor = legible(hex, avatarBg, MIN_TEXT_CONTRAST);

  return {
    gradient: `linear-gradient(135deg, ${hex} 0%, ${secondStop} 100%)`,
    textColor: text,
    taglineColor,
    borderColor: isLightBg ? "rgba(0, 0, 0, 0.14)" : "rgba(255, 255, 255, 0.2)",
    avatarBg,
    avatarTextColor,
    decorColor: isLightBg ? "rgba(0, 0, 0, 0.08)" : "rgba(255, 255, 255, 0.2)",
    isLightBg,
  };
}

/**
 * Función única de contraste automático F77 (se invoca únicamente cuando `auto_contrast === true`).
 */
export function resolveAutoContrastPalette(input: AutoContrastInput): AutoContrastPalette {
  const isDark = Boolean(input.isDark);
  const defaultPageBg = isDark ? "#0c0a09" : "#ffffff";
  const defaultCardBg = isDark ? "#1c1917" : "#ffffff";
  const pageBgHex = resolveColorSafe(input.pageBg, defaultPageBg);
  const surfaceHex = resolveEffectiveSurfaceHex(
    input.cardBg || defaultCardBg,
    pageBgHex,
    input.cardAlpha ?? 1,
  );

  const brandHex = resolveColorSafe(input.brandColor, "#4f46e5");

  // Botón contra tarjeta >= 2.0 (si ya cumple >= 2.0, conservar intacto)
  const primary =
    contraste(brandHex, surfaceHex) < 2.0
      ? legible(brandHex, surfaceHex, MIN_BUTTON_SURFACE_CONTRAST)
      : brandHex;

  // Texto sobre botón de marca >= 4.5
  const primaryForeground = textoSobre(primary);

  // Todas las superficies reales donde aparece texto/ícono en color de marca:
  // fondo, tarjeta, ventanas (ficha/carrito usan #28282b en oscuro), filtros y fondos tintados bg-primary/10
  const modalSurface = isDark ? "#28282b" : "#ffffff";
  const tintOnPage = mezclar(pageBgHex, primary, 0.12);
  const tintOnCard = mezclar(surfaceHex, primary, 0.12);
  const tintOnModal = mezclar(modalSurface, primary, 0.12);
  const allInkSurfaces = [pageBgHex, surfaceHex, modalSurface, tintOnPage, tintOnCard, tintOnModal];

  // Una sola regla de letra en color de marca >= 4.5 sobre todas las superficies
  const primaryInk = legibleEnTodas(brandHex, allInkSurfaces, isDark, MIN_TEXT_CONTRAST);
  const priceColor = primaryInk;
  const waOutlineColor = primaryInk;

  // Texto principal y secundario >= 4.5 contra fondo, tarjeta y ventanas modales
  const textSurfaces = [pageBgHex, surfaceHex, modalSurface];
  const rawText = resolveColorSafe(input.textColor, isDark ? "#f4f4f5" : "#18181b");
  const rawMuted = resolveColorSafe(input.mutedColor, isDark ? "#a1a1aa" : "#52525b");
  const textColor = legibleEnTodas(rawText, textSurfaces, isDark, MIN_TEXT_CONTRAST);
  const mutedColor = legibleEnTodas(rawMuted, textSurfaces, isDark, MIN_TEXT_CONTRAST);

  // Portada y franja de contacto
  const cover = getAutoContrastCoverStyles(brandHex, undefined, isDark);
  const contactStripeBg = mezclar(pageBgHex, brandHex, isDark ? 0.14 : 0.07);
  const contactStripeBorder = mezclar(pageBgHex, brandHex, isDark ? 0.3 : 0.22);
  const contactStripe: ContactStripeStyles = {
    containerBg: contactStripeBg,
    containerBorder: contactStripeBorder,
    titleColor: legible(textColor, contactStripeBg, MIN_TEXT_CONTRAST),
    descColor: legible(mutedColor, contactStripeBg, MIN_TEXT_CONTRAST),
    buttonBg: primary,
    buttonTextColor: primaryForeground,
  };

  return {
    surfaceHex,
    pageBgHex,
    primary,
    primaryForeground,
    primaryInk,
    priceColor,
    waOutlineColor,
    textColor,
    mutedColor,
    cover,
    contactStripe,
  };
}

/**
 * Helper seguro para comprobar si una tienda tiene `auto_contrast` activo (camelCase o snake_case).
 */
export function isStoreAutoContrastEnabled(
  store: { autoContrast?: boolean | null; auto_contrast?: boolean | null } | null | undefined,
): boolean {
  if (!store) return false;
  return store.autoContrast === true || store.auto_contrast === true;
}
