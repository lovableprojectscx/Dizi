/**
 * @file logo-colors.ts
 * @description Motor puro (sin DOM) de extracción de colores desde píxeles de un logo,
 * generación de paletas Claro / Suave / Oscuro y función única de 7 campos (F77 Parte 1 · Remate 2).
 *
 * Reglas (validadas sobre 67 logos reales):
 * - Imagen procesada a 128 px como máximo (submuestreo determinista si llega más grande).
 * - Ignorar alfa < 128.
 * - Doble compuerta cromática (M = max(r, g, b), m = min(r, g, b), d = M - m, sat = d / M):
 *   a) Vivos y tonos oscuros profundos: M >= 50 && d >= 28 && sat >= 0.25.
 *   b) Pasteles: M >= 180 && d >= 24 && sat >= 0.11.
 * - Cubos de 32 niveles por canal. Color del cubo = promedio dentro del cubo.
 *   - Para elegir el tono representante DENTRO de cada familia: count * (d / 255)^2.
 *   - Para ordenar familias ENTRE sí (el color principal gana al adorno):
 *     lineal en área × peso HSV acotado (0.25 + 0.75 * sat^1.3), atenuando tintes pálidos (×0.35).
 * - Familias: juntar cubos a menos de 28° de tono; suman puntaje, cantidad y píxeles de borde.
 * - Un fondo pálido (crema/beige/papel con M >= 180 y sat < 0.35 que toca >= 20% del borde)
 *   se descarta cuando existe al menos otro color cromático de marca; si todo el logo es ese
 *   pastel con letras neutras (como milance), el pastel se conserva.
 * - Descartar familias con < 0.6% de los píxeles opacos.
 *   Si el total de píxeles de color es < 0.8%, el logo no tiene color (isMonochrome = true).
 * - Ordenar por puntaje descendente, hasta 3 colores.
 */

import { esHex6, mezclar, normalizarHex, rgbAHex } from "./pdf-catalogo/color";
import { getSuggestedPresetsForNiche, type ThemePreset } from "./theme-presets";

export type LogoThemeMode = "claro" | "suave" | "oscuro";

export interface ExtractedLogoColor {
  /** Color hexadecimal #rrggbb del cubo ganador de la familia */
  hex: string;
  /** Proporción de píxeles opacos pertenecientes a esta familia (0..1) */
  share: number;
  /** Puntaje acumulado de la familia */
  score: number;
  /** Cantidad de píxeles acumulados */
  count: number;
}

export interface LogoColorAnalysis {
  /** Hasta 3 colores ordenados por puntaje descendente */
  colors: ExtractedLogoColor[];
  /** true cuando el logo es blanco/negro/gris o tiene menos de 0.8% de color */
  isMonochrome: boolean;
}

export interface LogoPaletteOption {
  id: LogoThemeMode;
  label: "Claro" | "Suave" | "Oscuro";
  brandColor: string;
  bgColor: string;
  cardBg: string;
  textColor: string;
  accentColor: string;
  isDark: boolean;
}

export interface LogoPaletteResult {
  /** Las 3 opciones principales (Claro, Suave, Oscuro) */
  options: LogoPaletteOption[];
  /** Paletas sugeridas del rubro cuando el logo no tiene color */
  nichePalettes: ThemePreset[];
  /** true si se generaron opciones monocromáticas porque no hubo color */
  isMonochrome: boolean;
}

/**
 * Los 7 campos completos que aplica F77 al guardar colores desde el logo
 * (Configuración y Diseño usan exactamente esta estructura).
 */
export interface LogoThemeFields {
  brandColor: string;
  bgColor: string;
  cardBg: string;
  textColor: string;
  accentColor: string;
  isDark: boolean;
  autoContrast: boolean;
}

interface CubeAccumulator {
  count: number;
  borderCount: number;
  sumR: number;
  sumG: number;
  sumB: number;
  sumChromaWeight: number;
  sumFamilyWeight: number;
}

interface ScoredCube {
  hex: string;
  r: number;
  g: number;
  b: number;
  hue: number;
  count: number;
  borderCount: number;
  leaderScore: number;
  familyScore: number;
}

interface HueFamily {
  leaderHex: string;
  leaderR: number;
  leaderG: number;
  leaderB: number;
  leaderHue: number;
  leaderScore: number;
  count: number;
  borderCount: number;
  score: number;
}

const MAX_SIDE = 128;
const MIN_ALPHA = 128;
// Doble compuerta cromática
const VIVID_MIN_MAX_CHANNEL = 50;
const VIVID_MIN_CHROMA = 28;
const VIVID_MIN_SAT = 0.25;
const PASTEL_MIN_MAX_CHANNEL = 180;
const PASTEL_MIN_CHROMA = 24;
const PASTEL_MIN_SAT = 0.11;
// Detección de fondo pálido en bordes (crema/beige/papel)
const BORDER_BAND_PX = 2;
const PALE_BG_MIN_BORDER_SHARE = 0.2;
const PALE_BG_MIN_MAX_CHANNEL = 180;
const PALE_BG_MAX_SAT = 0.35;

const FAMILY_HUE_THRESHOLD_DEG = 28;
const MIN_FAMILY_SHARE = 0.006; // 0.6%
const MIN_TOTAL_COLOR_SHARE = 0.008; // 0.8%
const MAX_COLORS = 3;

function rgbToHue(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h = 0;
  if (max === r) {
    h = ((g - b) / d) % 6;
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  const deg = h * 60;
  return deg < 0 ? deg + 360 : deg;
}

function hueDiff(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function isPaleBorderBackground(family: HueFamily, totalOpaqueBorder: number): boolean {
  if (totalOpaqueBorder <= 0) return false;
  const borderShare = family.borderCount / totalOpaqueBorder;
  if (borderShare < PALE_BG_MIN_BORDER_SHARE) return false;
  const maxCh = Math.max(family.leaderR, family.leaderG, family.leaderB);
  const minCh = Math.min(family.leaderR, family.leaderG, family.leaderB);
  const sat = maxCh > 0 ? (maxCh - minCh) / maxCh : 0;
  return maxCh >= PALE_BG_MIN_MAX_CHANNEL && sat < PALE_BG_MAX_SAT;
}

/**
 * Extrae hasta 3 colores reales dominantes desde un buffer RGBA.
 * Función 100% pura y sin dependencias del DOM.
 */
export function extractLogoColorsFromPixels(
  data: Uint8ClampedArray | ArrayLike<number>,
  width: number,
  height: number,
): LogoColorAnalysis {
  if (!data || width <= 0 || height <= 0 || data.length < width * height * 4) {
    return { colors: [], isMonochrome: true };
  }

  // Reescalado determinista por vecino más cercano si algún lado supera 128 px
  const scale = Math.max(width, height) > MAX_SIDE ? MAX_SIDE / Math.max(width, height) : 1;
  const sampleW = Math.max(1, Math.round(width * scale));
  const sampleH = Math.max(1, Math.round(height * scale));
  const checkBorder = sampleW >= 8 && sampleH >= 8;

  const chromaticCubes = new Map<number, CubeAccumulator>();

  let opaqueCount = 0;
  let opaqueBorderCount = 0;
  let chromaticCount = 0;

  for (let sy = 0; sy < sampleH; sy++) {
    const srcY = Math.min(height - 1, Math.floor((sy + 0.5) / scale));
    const isBorderY =
      checkBorder && (sy < BORDER_BAND_PX || sy >= sampleH - BORDER_BAND_PX);
    for (let sx = 0; sx < sampleW; sx++) {
      const srcX = Math.min(width - 1, Math.floor((sx + 0.5) / scale));
      const idx = (srcY * width + srcX) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      if (a < MIN_ALPHA) continue;
      opaqueCount += 1;

      const isBorder =
        isBorderY ||
        (checkBorder && (sx < BORDER_BAND_PX || sx >= sampleW - BORDER_BAND_PX));
      if (isBorder) {
        opaqueBorderCount += 1;
      }

      const maxCh = Math.max(r, g, b);
      const minCh = Math.min(r, g, b);
      const chroma = maxCh - minCh;
      if (maxCh === 0) continue;
      const sat = chroma / maxCh;

      const passesVividOrDark =
        maxCh >= VIVID_MIN_MAX_CHANNEL &&
        chroma >= VIVID_MIN_CHROMA &&
        sat >= VIVID_MIN_SAT;
      const passesPastel =
        maxCh >= PASTEL_MIN_MAX_CHANNEL &&
        chroma >= PASTEL_MIN_CHROMA &&
        sat >= PASTEL_MIN_SAT;

      if (!passesVividOrDark && !passesPastel) continue;

      chromaticCount += 1;
      const cubeKey = ((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5);
      const chromaWeight = chroma / 255;
      const isPaleTint = maxCh >= PASTEL_MIN_MAX_CHANNEL && sat < VIVID_MIN_SAT;
      const familyWeight =
        (0.25 + 0.75 * Math.pow(sat, 1.3)) * (isPaleTint ? 0.35 : 1.0);

      const acc = chromaticCubes.get(cubeKey);
      if (acc) {
        acc.count += 1;
        if (isBorder) acc.borderCount += 1;
        acc.sumR += r;
        acc.sumG += g;
        acc.sumB += b;
        acc.sumChromaWeight += chromaWeight;
        acc.sumFamilyWeight += familyWeight;
      } else {
        chromaticCubes.set(cubeKey, {
          count: 1,
          borderCount: isBorder ? 1 : 0,
          sumR: r,
          sumG: g,
          sumB: b,
          sumChromaWeight: chromaWeight,
          sumFamilyWeight: familyWeight,
        });
      }
    }
  }

  if (opaqueCount === 0) {
    return { colors: [], isMonochrome: true };
  }

  // Si el total de píxeles con color es menor a 0.8%, es un logo sin color
  if (chromaticCount / opaqueCount < MIN_TOTAL_COLOR_SHARE) {
    return { colors: [], isMonochrome: true };
  }

  // Construir cubos puntuados:
  // - leaderScore = count * pesoCromaMedio^2 (elige el tono real vivo dentro de cada familia)
  // - familyScore = sumFamilyWeight (lineal en área × peso HSV acotado para ordenar familias)
  const scoredCubes: ScoredCube[] = [];
  for (const acc of chromaticCubes.values()) {
    const r = Math.round(acc.sumR / acc.count);
    const g = Math.round(acc.sumG / acc.count);
    const b = Math.round(acc.sumB / acc.count);
    const avgChromaWeight = acc.sumChromaWeight / acc.count;
    const leaderScore = acc.count * avgChromaWeight * avgChromaWeight;
    scoredCubes.push({
      hex: rgbAHex(r, g, b),
      r,
      g,
      b,
      hue: rgbToHue(r, g, b),
      count: acc.count,
      borderCount: acc.borderCount,
      leaderScore,
      familyScore: acc.sumFamilyWeight,
    });
  }

  // Ordenar por leaderScore descendente para que el primer cubo de cada familia sea su representante vivo
  scoredCubes.sort((a, b) => b.leaderScore - a.leaderScore);

  const families: HueFamily[] = [];
  for (const cube of scoredCubes) {
    const match = families.find((f) => hueDiff(cube.hue, f.leaderHue) < FAMILY_HUE_THRESHOLD_DEG);
    if (match) {
      match.count += cube.count;
      match.borderCount += cube.borderCount;
      match.score += cube.familyScore;
      // El color de la familia es el de su cubo con más leaderScore (ya está en leaderHex)
    } else {
      families.push({
        leaderHex: cube.hex,
        leaderR: cube.r,
        leaderG: cube.g,
        leaderB: cube.b,
        leaderHue: cube.hue,
        leaderScore: cube.leaderScore,
        count: cube.count,
        borderCount: cube.borderCount,
        score: cube.familyScore,
      });
    }
  }

  const candidateFamilies = families.filter((f) => f.count / opaqueCount >= MIN_FAMILY_SHARE);
  if (candidateFamilies.length === 0) {
    return { colors: [], isMonochrome: true };
  }

  // Si existen familias que NO son un fondo pálido tocando los bordes, descartar los fondos pálidos
  const nonBgFamilies = candidateFamilies.filter(
    (f) => !isPaleBorderBackground(f, opaqueBorderCount),
  );
  const rankedSource = nonBgFamilies.length > 0 ? nonBgFamilies : candidateFamilies;

  const validFamilies = rankedSource
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_COLORS);

  return {
    colors: validFamilies.map((f) => ({
      hex: f.leaderHex,
      share: f.count / opaqueCount,
      score: f.score,
      count: f.count,
    })),
    isMonochrome: false,
  };
}

/**
 * Genera las 3 opciones (Claro, Suave, Oscuro) a partir del color del logo.
 * Si no hay color válido, devuelve 3 opciones en blanco y negro más las 3 paletas del rubro.
 */
export function buildLogoPalettes(
  brandHex: string | null | undefined,
  options?: { niche?: string | null },
): LogoPaletteResult {
  const trimmed = typeof brandHex === "string" ? brandHex.trim() : "";
  const hasValidColor = esHex6(trimmed) || /^#[0-9a-f]{3}$/i.test(trimmed);

  if (!hasValidColor) {
    const monoOptions: LogoPaletteOption[] = [
      {
        id: "claro",
        label: "Claro",
        brandColor: "#18181b",
        bgColor: "#ffffff",
        cardBg: "#f8fafc",
        textColor: "#18181b",
        accentColor: "#e2e8f0",
        isDark: false,
      },
      {
        id: "suave",
        label: "Suave",
        brandColor: "#3f3f46",
        bgColor: "#f4f4f5",
        cardBg: "#ffffff",
        textColor: "#18181b",
        accentColor: "#e4e4e7",
        isDark: false,
      },
      {
        id: "oscuro",
        label: "Oscuro",
        brandColor: "#f4f4f5",
        bgColor: "#0b0b0e",
        cardBg: "#17171c",
        textColor: "#f4f4f5",
        accentColor: "#27272a",
        isDark: true,
      },
    ];

    return {
      options: monoOptions,
      nichePalettes: getSuggestedPresetsForNiche(options?.niche),
      isMonochrome: true,
    };
  }

  const hex = normalizarHex(trimmed);
  const colorOptions: LogoPaletteOption[] = [
    {
      id: "claro",
      label: "Claro",
      brandColor: hex,
      bgColor: "#ffffff",
      cardBg: "#f8fafc",
      textColor: "#18181b",
      accentColor: "#e2e8f0",
      isDark: false,
    },
    {
      id: "suave",
      label: "Suave",
      brandColor: hex,
      bgColor: mezclar("#ffffff", hex, 0.05),
      cardBg: "#ffffff",
      textColor: "#18181b",
      accentColor: mezclar("#e2e8f0", hex, 0.14),
      isDark: false,
    },
    {
      id: "oscuro",
      label: "Oscuro",
      brandColor: hex,
      bgColor: "#0b0b0e",
      cardBg: "#17171c",
      textColor: "#f4f4f5",
      accentColor: "#27272a",
      isDark: true,
    },
  ];

  return {
    options: colorOptions,
    nichePalettes: [],
    isMonochrome: false,
  };
}

/**
 * Función única que construye los 7 campos completos de tema para guardar desde
 * Configuración o Diseño, evitando cualquier desfase entre bgColor, cardBg, isDark y autoContrast.
 */
export function buildLogoThemePatch(
  brandHex: string | null | undefined,
  mode: LogoThemeMode,
): LogoThemeFields {
  const { options } = buildLogoPalettes(brandHex);
  const chosen = options.find((opt) => opt.id === mode) ?? options[0];

  return {
    brandColor: chosen.brandColor,
    bgColor: chosen.bgColor,
    cardBg: chosen.cardBg,
    textColor: chosen.textColor,
    accentColor: chosen.accentColor,
    isDark: chosen.isDark,
    autoContrast: true,
  };
}
