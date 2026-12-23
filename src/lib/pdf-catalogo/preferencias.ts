/**
 * @file preferencias.ts
 * @description Lectura y escritura segura de preferencias del Catálogo en PDF por tienda
 * en `localStorage` (`dizi_pdf_<storeId>`), con validación de estilo, color y foto de portada.
 */

import { esHex6 } from "./color";
import type { EstiloPdf } from "./tipos";

export const ESTILOS_PDF_VALIDOS: readonly EstiloPdf[] = [
  "revista",
  "arco",
  "bloques",
  "postal",
  "vitrina",
] as const;

export const MAX_FRASE_PDF = 60;
export const MAX_CAMPANA_PDF = 24;

export interface PreferenciasPdf {
  estilo?: EstiloPdf;
  color?: string;
  fotoPortada?: string;
  frase?: string;
  campana?: string;
}

export function clavePreferenciasPdf(storeId: string): string {
  return `dizi_pdf_${storeId}`;
}

function esEstiloValido(valor: unknown): valor is EstiloPdf {
  return typeof valor === "string" && (ESTILOS_PDF_VALIDOS as readonly string[]).includes(valor);
}

function obtenerStorage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Lee y valida las preferencias guardadas para una tienda.
 * - Ignora estilos desconocidos o colores que no sean hex de 6 cifras (`#rrggbb`).
 * - Si se pasa `fotosValidas`, ignora `fotoPortada` si la foto ya no pertenece a un producto visible.
 * - Si `localStorage` está bloqueado o el JSON está corrupto, devuelve `{}` sin lanzar error.
 */
export function leerPreferenciasPdf(
  storeId: string,
  fotosValidas?: ReadonlySet<string> | readonly string[],
): PreferenciasPdf {
  if (!storeId) return {};
  const storage = obtenerStorage();
  if (!storage) return {};

  let rawText: string | null = null;
  try {
    rawText = storage.getItem(clavePreferenciasPdf(storeId));
  } catch {
    return {};
  }
  if (!rawText) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }

  const obj = parsed as Record<string, unknown>;
  const validasSet =
    fotosValidas instanceof Set
      ? fotosValidas
      : Array.isArray(fotosValidas)
        ? new Set(fotosValidas)
        : null;

  const resultado: PreferenciasPdf = {};

  if (esEstiloValido(obj.estilo)) {
    resultado.estilo = obj.estilo;
  }

  if (typeof obj.color === "string") {
    const limpio = obj.color.trim().toLowerCase();
    if (esHex6(limpio)) {
      resultado.color = limpio;
    }
  }

  if (typeof obj.fotoPortada === "string" && obj.fotoPortada.trim().length > 0) {
    const foto = obj.fotoPortada.trim();
    if (!validasSet || validasSet.has(foto)) {
      resultado.fotoPortada = foto;
    }
  }

  if (typeof obj.frase === "string") {
    resultado.frase = obj.frase.slice(0, MAX_FRASE_PDF);
  }

  if (typeof obj.campana === "string") {
    resultado.campana = obj.campana.slice(0, MAX_CAMPANA_PDF);
  }

  return resultado;
}

/**
 * Guarda preferencias válidas para la tienda en `localStorage`.
 * Si `localStorage` está bloqueado o lleno, falla en silencio sin interrumpir la ventana.
 */
export function guardarPreferenciasPdf(storeId: string, prefs: PreferenciasPdf): void {
  if (!storeId) return;
  const storage = obtenerStorage();
  if (!storage) return;

  const limpio: PreferenciasPdf = {};
  if (esEstiloValido(prefs.estilo)) {
    limpio.estilo = prefs.estilo;
  }
  if (typeof prefs.color === "string" && esHex6(prefs.color.trim())) {
    limpio.color = prefs.color.trim().toLowerCase();
  }
  if (typeof prefs.fotoPortada === "string" && prefs.fotoPortada.trim().length > 0) {
    limpio.fotoPortada = prefs.fotoPortada.trim();
  }
  if (typeof prefs.frase === "string") {
    limpio.frase = prefs.frase.slice(0, MAX_FRASE_PDF);
  }
  if (typeof prefs.campana === "string") {
    limpio.campana = prefs.campana.slice(0, MAX_CAMPANA_PDF);
  }

  try {
    storage.setItem(clavePreferenciasPdf(storeId), JSON.stringify(limpio));
  } catch {
    // localStorage bloqueado o sin cuota: no interrumpir
  }
}

/**
 * Elimina las preferencias guardadas de la tienda ("Volver a lo de mi tienda").
 */
export function limpiarPreferenciasPdf(storeId: string): void {
  if (!storeId) return;
  const storage = obtenerStorage();
  if (!storage) return;
  try {
    storage.removeItem(clavePreferenciasPdf(storeId));
  } catch {
    // localStorage bloqueado: no interrumpir
  }
}
