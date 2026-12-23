/**
 * @file texto.ts
 * @description Funciones puras de limpieza de emojis/símbolos, partición de líneas y ajuste de tamaño
 * para el motor de Catálogo en PDF (RF-75.1, RF-75.18, E12–E15).
 */

import type { EscalaMayorPdf } from "./tipos";

export type MedidorTexto = (texto: string, tamanoPt: number) => number;

/**
 * Caracteres admitidos por las 11 fuentes TTF latinas de DIZI (verificados en tabla cmap)
 * y por WinAnsi (Helvetica fallback).
 */
const ALLOWED_CHAR_RE =
  /[A-Za-z0-9\s!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~áéíóúÁÉÍÓÚàèìòùÀÈÌÒÙâêîôûÂÊÎÔÛäëïöüÄËÏÖÜãõÃÕñÑçÇÿŸŒæÆß½¼¾¡¿–—‘’“”…·°ºª²³×÷±§©®™£¥]/;

/**
 * Limpia el tag interno `#destacado`, normaliza a NFC (iPhone/Mac NFD), conserva todas las letras
 * latinas soportadas por las fuentes, convierte letras decorativas vía NFKC (ej. `𝓑𝓮𝓵𝓵𝓪` → `Bella`),
 * mapea `´` → `'` y `•` → `·`, elimina emojis y colapsa espacios dobles (RF-75.5, RF-75.18, C1).
 */
export function limpiarTexto(input?: string | null): string {
  if (!input) return "";
  const normalizado = String(input)
    .normalize("NFC")
    .replace(/#destacado/gi, " ")
    .replace(/´/g, "'")
    .replace(/•/g, "·");

  let resultado = "";
  for (const ch of Array.from(normalizado)) {
    if (ch === "\n" || ch === "\r" || ch === "\t") {
      resultado += " ";
    } else if (ALLOWED_CHAR_RE.test(ch)) {
      resultado += ch;
    } else {
      // Probar forma NFKC carácter por carácter (ej. letras matemáticas/decorativas de Instagram)
      const nfkc = ch.normalize("NFKC");
      let rescatado = "";
      if (nfkc !== ch) {
        for (const sub of Array.from(nfkc)) {
          if (ALLOWED_CHAR_RE.test(sub)) {
            rescatado += sub;
          }
        }
      }
      resultado += rescatado || " ";
    }
  }
  return resultado.replace(/\s+/g, " ").trim();
}

/**
 * Recorta un texto a un máximo de caracteres sin dejar espacios colgantes.
 */
export function recortarCaracteres(texto: string, maxCaracteres: number): string {
  const limpio = limpiarTexto(texto);
  if (limpio.length <= maxCaracteres) return limpio;
  return limpio.slice(0, maxCaracteres).trimEnd();
}

/**
 * Baja el tamaño de fuente de a 0.5 pt hasta que `texto` quepa en `maxAncho`,
 * sin bajar de `minPt`.
 */
export function ajustarTamanoUnaLinea(
  texto: string,
  maxAncho: number,
  maxPt: number,
  minPt: number,
  medir: MedidorTexto,
): number {
  let s = maxPt;
  while (s > minPt && medir(texto, s) > maxAncho) {
    s = Math.max(minPt, +(s - 0.5).toFixed(2));
  }
  return s;
}

/**
 * Trunca una sola línea añadiendo "…" si excede `maxAncho`.
 */
export function truncarLinea(
  texto: string,
  maxAncho: number,
  tamano: number,
  medir: MedidorTexto,
): string {
  const limpio = limpiarTexto(texto);
  if (!limpio) return "";
  if (medir(limpio, tamano) <= maxAncho) return limpio;
  let actual = limpio;
  while (actual.length > 0 && medir(`${actual}…`, tamano) > maxAncho) {
    actual = actual.slice(0, -1);
  }
  return `${actual.trimEnd()}…`;
}

export interface ResultadoLineas {
  lineas: string[];
  tamano: number;
}

/**
 * Parte un texto en hasta `maxLineas` sin superar `maxAncho`.
 * - Si una palabra individual es más ancha que `maxAncho`, reduce el tamaño hasta `minPt`
 *   para no cortarla a la mitad (E15).
 * - Si el texto supera `maxLineas`, trunca la última línea con "…".
 */
export function partirLineas(
  texto: string,
  maxAncho: number,
  maxLineas: number,
  tamanoInicial: number,
  medir: MedidorTexto,
  minPt = 10.5,
): ResultadoLineas {
  const limpio = limpiarTexto(texto);
  if (!limpio) return { lineas: [], tamano: tamanoInicial };

  const palabras = limpio.split(" ");

  // 1. Verificar si alguna palabra individual no cabe en maxAncho: bajar tamaño antes de partir (E15)
  let tamano = tamanoInicial;
  for (const palabra of palabras) {
    if (medir(palabra, tamano) > maxAncho) {
      tamano = Math.min(tamano, ajustarTamanoUnaLinea(palabra, maxAncho, tamano, minPt, medir));
    }
  }

  // 2. Armar líneas respetando límites de palabra
  const lineas: string[] = [];
  let actual = "";

  for (const palabra of palabras) {
    const candidato = actual ? `${actual} ${palabra}` : palabra;
    if (medir(candidato, tamano) <= maxAncho) {
      actual = candidato;
    } else if (!actual) {
      // Incluso en minPt la palabra única excede maxAncho: truncar sin desbordar
      lineas.push(truncarLinea(palabra, maxAncho, tamano, medir));
    } else {
      lineas.push(actual);
      actual = palabra;
    }
  }
  if (actual) {
    lineas.push(actual);
  }

  // 3. Limitar a maxLineas con elipsis en la última
  if (lineas.length > maxLineas) {
    const recortadas = lineas.slice(0, maxLineas);
    let ultima = recortadas[maxLineas - 1];
    while (ultima.length > 0 && medir(`${ultima}…`, tamano) > maxAncho) {
      ultima = ultima.slice(0, -1);
    }
    recortadas[maxLineas - 1] = `${ultima.trimEnd()}…`;
    return { lineas: recortadas, tamano };
  }

  return { lineas, tamano };
}

/**
 * Formatea la línea de precios por mayor respetando el ancho disponible (RF-75.14):
 * - Si caben todos los niveles: `<prefijo>3+ S/ 82 · 12+ S/ 75`
 * - Si no caben: `Mayor desde S/ 75` (fallback compacto)
 */
export function formatearLineaMayor(
  escalas: EscalaMayorPdf[],
  mayorDesdeTexto: string | null,
  maxAncho: number,
  tamano: number,
  medir: MedidorTexto,
  prefijo = "",
): string | null {
  if (!escalas || escalas.length === 0) return null;
  const completo = `${prefijo}${escalas.map((e) => e.texto).join(" · ")}`;
  if (medir(completo, tamano) <= maxAncho) {
    return completo;
  }
  const fallback = mayorDesdeTexto || `Mayor desde ${escalas[escalas.length - 1].texto.split(" ").slice(1).join(" ")}`;
  if (medir(fallback, tamano) <= maxAncho) {
    return fallback;
  }
  return truncarLinea(fallback, maxAncho, tamano, medir);
}
