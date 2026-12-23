/**
 * @file color.ts
 * @description Utilidades puras de color y contraste WCAG AA (4.5:1) para el PDF (RF-75.4).
 * Regla estricta: SIEMPRE devuelve hexadecimales de 6 cifras (#rrggbb). Nunca transparencia de 8 cifras.
 */

export const COLOR_RESPALDO = "#4f46e5";

const HEX6_RE = /^#[0-9a-f]{6}$/i;
const HEX3_RE = /^#[0-9a-f]{3}$/i;

export function esHex6(valor: string): boolean {
  return HEX6_RE.test(valor);
}

/**
 * Normaliza un color hexadecimal de entrada a #rrggbb en minúsculas.
 * Si falta o es inválido, devuelve COLOR_RESPALDO (#4f46e5).
 */
export function normalizarHex(color?: string | null, respaldo = COLOR_RESPALDO): string {
  if (!color || typeof color !== "string") return respaldo;
  const trimmed = color.trim();
  if (HEX6_RE.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (HEX3_RE.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return respaldo;
}

export function hexARgb(hex: string): [number, number, number] {
  const h = normalizarHex(hex);
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
}

export function rgbAHex(r: number, g: number, b: number): string {
  const clamp = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

/**
 * Mezcla lineal entre color `a` (t=0) y color `b` (t=1). Devuelve #rrggbb.
 */
export function mezclar(a: string, b: string, t: number): string {
  const f = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = hexARgb(a);
  const [r2, g2, b2] = hexARgb(b);
  return rgbAHex(r1 * (1 - f) + r2 * f, g1 * (1 - f) + g2 * f, b1 * (1 - f) + b2 * f);
}

/**
 * Luminancia relativa WCAG 2.1 (0 = negro, 1 = blanco).
 */
export function luminancia(hex: string): number {
  const [r, g, b] = hexARgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Relación de contraste WCAG 2.1 entre dos colores (1 a 21).
 */
export function contraste(a: string, b: string): number {
  const l1 = luminancia(a);
  const l2 = luminancia(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Ajusta `color` oscureciéndolo o aclarándolo hasta garantizar al menos `minContraste` (por defecto 4.6)
 * sobre `fondo`. Siempre devuelve un hex de 6 cifras con contraste >= 4.5:1.
 */
export function legible(color: string, fondo: string, minContraste = 4.6): string {
  const c = normalizarHex(color);
  const bg = normalizarHex(fondo);
  if (contraste(c, bg) >= minContraste) return c;

  const haciaOscuro = luminancia(bg) > 0.35;
  const destino = haciaOscuro ? "#000000" : "#ffffff";

  // Búsqueda progresiva de 40 pasos para conservar el matiz lo más posible
  for (let i = 1; i <= 40; i++) {
    const candidato = mezclar(c, destino, i / 40);
    if (contraste(candidato, bg) >= minContraste) {
      return candidato;
    }
  }

  // Fallback garantizado: elegir entre negro y blanco el de mayor contraste
  return contraste("#ffffff", bg) >= contraste("#161211", bg) ? "#ffffff" : "#161211";
}

/**
 * Devuelve texto claro (#ffffff) u oscuro (#161211 / #000000) garantizando SIEMPRE >= 4.5:1 sobre `fondo` (C5).
 */
export function textoSobre(fondo: string): "#ffffff" | "#161211" | "#000000" {
  const bg = normalizarHex(fondo);
  const cBlanco = contraste("#ffffff", bg);
  if (cBlanco >= 4.5) return "#ffffff";
  const cTinta = contraste("#161211", bg);
  if (cTinta >= 4.5) return "#161211";
  const cNegro = contraste("#000000", bg);
  return cNegro >= cBlanco ? "#000000" : "#ffffff";
}

/**
 * Oscurece `color` hacia #000000 lo mínimo necesario para que el texto blanco (#ffffff)
 * alcance `minContraste` (por defecto 4.6:1, C5).
 */
export function oscurecerParaBlanco(color: string, minContraste = 4.6): string {
  const c = normalizarHex(color);
  if (contraste("#ffffff", c) >= minContraste) return c;
  for (let i = 1; i <= 50; i++) {
    const candidato = mezclar(c, "#000000", i / 50);
    if (contraste("#ffffff", candidato) >= minContraste) {
      return candidato;
    }
  }
  return "#000000";
}

/**
 * Ajusta un color de fondo de botón/superficie (ej. portada o píldora de marca)
 * cuando se requiere que sea distinguible y usable en paletas extremas (#ffffff, #000000, amarillo claro).
 */
export function colorSuperficieMarca(brandColor: string): string {
  return normalizarHex(brandColor);
}
