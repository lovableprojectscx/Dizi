/**
 * @file logo-colors.ts
 * @description Motor puro (sin DOM) de extracción de colores desde píxeles de un logo
 * y generación de paletas Claro / Suave / Oscuro (F77 Parte 1).
 *
 * Reglas probadas sobre 48 logos reales (corrección de Claude, 24 dic 2026):
 * - Imagen procesada a 128 px como máximo (submuestreo determinista si llega más grande).
 * - Ignorar alfa < 128.
 * - M = max(r, g, b), m = min(r, g, b). Ignorar si M < 60, M - m < 45 o (M - m) / M < 0.25.
 * - Peso de cada píxel: (M - m) / 255 (sin saturación HSL).
 * - Cubos de 32 niveles por canal. Color del cubo = promedio dentro del cubo.
 *   Puntaje del cubo = count * pesoMedio^2.
 * - Familias: juntar cubos a menos de 28° de tono; suman puntaje y cantidad.
 *   El color de la familia es el de su cubo con más puntaje (nunca el promedio de la familia).
 * - Descartar familias con < 0.6% de los píxeles opacos.
 *   Si el total de píxeles de color es < 0.8%, el logo no tiene color (isMonochrome = true).
 * - Ordenar por puntaje descendente, hasta 3 colores.
 */

import { contraste, esHex6, mezclar, normalizarHex, rgbAHex } from "./pdf-catalogo/color";
import { getSuggestedPresetsForNiche, type ThemePreset } from "./theme-presets";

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

export type LogoWarningKind = "none" | "photo_or_busy" | "qr_like";

export interface LogoColorAnalysis {
  /** Hasta 3 colores ordenados por puntaje descendente */
  colors: ExtractedLogoColor[];
  /** true cuando el logo es blanco/negro/gris o tiene menos de 0.8% de color */
  isMonochrome: boolean;
  /** Aviso informativo (nunca bloquea la elección) */
  warningKind: LogoWarningKind;
}

export interface LogoPaletteOption {
  id: "claro" | "suave" | "oscuro";
  label: "Claro" | "Suave" | "Oscuro";
  brandColor: string;
  bgColor: string;
  cardBg: string;
  textColor: string;
  accentColor: string;
  isDark: boolean;
  recommended: boolean;
}

export interface LogoPaletteResult {
  /** Las 3 opciones principales (Claro, Suave, Oscuro) */
  options: LogoPaletteOption[];
  /** Paletas sugeridas del rubro cuando el logo no tiene color */
  nichePalettes: ThemePreset[];
  /** true si se generaron opciones monocromáticas porque no hubo color */
  isMonochrome: boolean;
}

interface CubeAccumulator {
  count: number;
  sumR: number;
  sumG: number;
  sumB: number;
  sumWeight: number;
}

interface ScoredCube {
  hex: string;
  r: number;
  g: number;
  b: number;
  hue: number;
  count: number;
  score: number;
}

interface HueFamily {
  leaderHex: string;
  leaderHue: number;
  leaderScore: number;
  count: number;
  score: number;
}

const MAX_SIDE = 128;
const MIN_ALPHA = 128;
const MIN_MAX_CHANNEL = 60;
const MIN_CHROMA = 45;
const MIN_CHROMA_RATIO = 0.25;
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
    return { colors: [], isMonochrome: true, warningKind: "none" };
  }

  // Reescalado determinista por vecino más cercano si algún lado supera 128 px
  const scale = Math.max(width, height) > MAX_SIDE ? MAX_SIDE / Math.max(width, height) : 1;
  const sampleW = Math.max(1, Math.round(width * scale));
  const sampleH = Math.max(1, Math.round(height * scale));

  const chromaticCubes = new Map<number, CubeAccumulator>();
  const allCubesCount = new Map<number, number>();

  let opaqueCount = 0;
  let chromaticCount = 0;

  // Para heurística QR: guardar cubo cuantizado de cada píxel muestreado
  const sampledCubeGrid = new Int32Array(sampleW * sampleH);
  sampledCubeGrid.fill(-1);

  for (let sy = 0; sy < sampleH; sy++) {
    const srcY = Math.min(height - 1, Math.floor((sy + 0.5) / scale));
    for (let sx = 0; sx < sampleW; sx++) {
      const srcX = Math.min(width - 1, Math.floor((sx + 0.5) / scale));
      const idx = (srcY * width + srcX) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      if (a < MIN_ALPHA) continue;
      opaqueCount += 1;

      const cubeKey = ((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5);
      sampledCubeGrid[sy * sampleW + sx] = cubeKey;
      allCubesCount.set(cubeKey, (allCubesCount.get(cubeKey) ?? 0) + 1);

      const maxCh = Math.max(r, g, b);
      const minCh = Math.min(r, g, b);
      const chroma = maxCh - minCh;

      if (maxCh < MIN_MAX_CHANNEL) continue;
      if (chroma < MIN_CHROMA) continue;
      if (chroma / maxCh < MIN_CHROMA_RATIO) continue;

      chromaticCount += 1;
      const weight = chroma / 255;

      const acc = chromaticCubes.get(cubeKey);
      if (acc) {
        acc.count += 1;
        acc.sumR += r;
        acc.sumG += g;
        acc.sumB += b;
        acc.sumWeight += weight;
      } else {
        chromaticCubes.set(cubeKey, {
          count: 1,
          sumR: r,
          sumG: g,
          sumB: b,
          sumWeight: weight,
        });
      }
    }
  }

  if (opaqueCount === 0) {
    return { colors: [], isMonochrome: true, warningKind: "none" };
  }

  // Heurísticas informativas de QR y foto/cargada (nunca bloquean)
  const warningKind = detectLogoWarning(
    sampleW,
    sampleH,
    opaqueCount,
    chromaticCount,
    sampledCubeGrid,
    allCubesCount,
    chromaticCubes,
  );

  // Si el total de píxeles con color es menor a 0.8%, es un logo sin color
  if (chromaticCount / opaqueCount < MIN_TOTAL_COLOR_SHARE) {
    return { colors: [], isMonochrome: true, warningKind };
  }

  // Construir cubos puntuados: color = promedio dentro del cubo; puntaje = count * pesoMedio^2
  const scoredCubes: ScoredCube[] = [];
  for (const acc of chromaticCubes.values()) {
    const r = Math.round(acc.sumR / acc.count);
    const g = Math.round(acc.sumG / acc.count);
    const b = Math.round(acc.sumB / acc.count);
    const avgWeight = acc.sumWeight / acc.count;
    const score = acc.count * avgWeight * avgWeight;
    scoredCubes.push({
      hex: rgbAHex(r, g, b),
      r,
      g,
      b,
      hue: rgbToHue(r, g, b),
      count: acc.count,
      score,
    });
  }

  // Ordenar por puntaje descendente para que el primer cubo de cada familia sea el de mayor puntaje
  scoredCubes.sort((a, b) => b.score - a.score);

  const families: HueFamily[] = [];
  for (const cube of scoredCubes) {
    const match = families.find((f) => hueDiff(cube.hue, f.leaderHue) < FAMILY_HUE_THRESHOLD_DEG);
    if (match) {
      match.count += cube.count;
      match.score += cube.score;
      // El color de la familia es el de su cubo con más puntaje (ya está en leaderHex)
    } else {
      families.push({
        leaderHex: cube.hex,
        leaderHue: cube.hue,
        leaderScore: cube.score,
        count: cube.count,
        score: cube.score,
      });
    }
  }

  const validFamilies = families
    .filter((f) => f.count / opaqueCount >= MIN_FAMILY_SHARE)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_COLORS);

  if (validFamilies.length === 0) {
    return { colors: [], isMonochrome: true, warningKind };
  }

  return {
    colors: validFamilies.map((f) => ({
      hex: f.leaderHex,
      share: f.count / opaqueCount,
      score: f.score,
      count: f.count,
    })),
    isMonochrome: false,
    warningKind,
  };
}

function detectLogoWarning(
  sampleW: number,
  sampleH: number,
  opaqueCount: number,
  chromaticCount: number,
  grid: Int32Array,
  allCubesCount: Map<number, number>,
  chromaticCubes: Map<number, CubeAccumulator>,
): LogoWarningKind {
  // 1. Heurística QR: casi cuadrado, >= 16x16, 2 tonos dominan > 88% y alta densidad de transiciones
  const aspect = sampleW / sampleH;
  if (sampleW >= 16 && sampleH >= 16 && aspect >= 0.85 && aspect <= 1.15) {
    const countsDesc = Array.from(allCubesCount.values()).sort((a, b) => b - a);
    const top2Share = ((countsDesc[0] ?? 0) + (countsDesc[1] ?? 0)) / opaqueCount;
    if (top2Share > 0.88 && countsDesc.length >= 2) {
      let transitions = 0;
      let pairs = 0;
      for (let y = 0; y < sampleH; y++) {
        const rowOffset = y * sampleW;
        for (let x = 0; x < sampleW; x++) {
          const cur = grid[rowOffset + x];
          if (cur === -1) continue;
          if (x + 1 < sampleW) {
            const right = grid[rowOffset + x + 1];
            if (right !== -1) {
              pairs += 1;
              if (right !== cur) transitions += 1;
            }
          }
          if (y + 1 < sampleH) {
            const down = grid[rowOffset + sampleW + x];
            if (down !== -1) {
              pairs += 1;
              if (down !== cur) transitions += 1;
            }
          }
        }
      }
      if (pairs > 0 && transitions / pairs > 0.12) {
        return "qr_like";
      }
    }
  }

  // 2. Heurística foto / imagen muy cargada: >= 18 cubos cromáticos significativos y sin líder dominante
  if (chromaticCount > 0) {
    let significantCubes = 0;
    let maxCubeCount = 0;
    for (const acc of chromaticCubes.values()) {
      if (acc.count / opaqueCount >= 0.005) {
        significantCubes += 1;
      }
      if (acc.count > maxCubeCount) {
        maxCubeCount = acc.count;
      }
    }
    if (significantCubes >= 18 && maxCubeCount / chromaticCount < 0.18) {
      return "photo_or_busy";
    }
  }

  return "none";
}

/**
 * Genera las 3 opciones (Claro, Suave, Oscuro) a partir del color del logo.
 * Si no hay color válido, devuelve 3 opciones en blanco y negro más las 3 paletas del rubro.
 * Marca como recomendada la opción con mayor contraste entre marca y tarjeta
 * (en empate cercano < 1.0 punto respecto a Claro, prefiere Claro).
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
        recommended: true,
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
        recommended: false,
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
        recommended: false,
      },
    ];

    return {
      options: monoOptions,
      nichePalettes: getSuggestedPresetsForNiche(options?.niche),
      isMonochrome: true,
    };
  }

  const hex = normalizarHex(trimmed);
  const baseOptions: Omit<LogoPaletteOption, "recommended">[] = [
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

  // Elegir recomendada: mayor contraste entre marca y tarjeta; empate cercano (< 1 punto) → Claro
  const ratios = baseOptions.map((opt) => ({
    id: opt.id,
    ratio: contraste(opt.brandColor, opt.cardBg),
  }));
  const claroRatio = ratios[0].ratio;
  let best = ratios[0];
  for (const item of ratios) {
    if (item.ratio > best.ratio) {
      best = item;
    }
  }
  const recommendedId = best.ratio - claroRatio < 1.0 ? "claro" : best.id;

  return {
    options: baseOptions.map((opt) => ({
      ...opt,
      recommended: opt.id === recommendedId,
    })),
    nichePalettes: [],
    isMonochrome: false,
  };
}
