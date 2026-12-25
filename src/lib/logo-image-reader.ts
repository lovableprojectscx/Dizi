/**
 * @file logo-image-reader.ts
 * @description Lector de píxeles de logo en el navegador, separado del motor puro y diseñado
 * para importarse de forma diferida (`import("@/lib/logo-image-reader")`) desde el panel admin.
 * Nunca se importa en el catálogo público.
 *
 * - Acepta únicamente `data:image/...`, URLs de Supabase Storage y URLs de Bunny CDN.
 * - Timeout de 5 segundos por defecto.
 * - Cualquier error (red, CORS, timeout, imagen corrupta, sin canvas) devuelve `null`, nunca lanza.
 */

import type { LogoColorAnalysis } from "./logo-colors";

const MAX_READ_DIMENSION = 128;
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * Valida que el origen de la imagen sea local (`data:image/...`), Supabase Storage o Bunny CDN.
 */
export function isAllowedLogoSource(src: string | null | undefined): boolean {
  if (!src || typeof src !== "string") return false;
  const trimmed = src.trim();
  if (!trimmed) return false;

  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (host.endsWith(".b-cdn.net")) {
      return true;
    }
    if (host.endsWith(".supabase.co") && parsed.pathname.includes("/storage/v1/object/public/")) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Carga una imagen de logo permitida, extrae sus píxeles a máximo 128×128 px
 * y ejecuta `extractLogoColorsFromPixels` de forma diferida.
 * Ante cualquier fallo devuelve `null` ("sin resultado"), sin lanzar excepciones.
 */
export async function readLogoImageColors(
  src: string | null | undefined,
  options?: { timeoutMs?: number },
): Promise<LogoColorAnalysis | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }
  if (!isAllowedLogoSource(src)) {
    return null;
  }

  const trimmed = src!.trim();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const isDataUrl = trimmed.startsWith("data:");

  try {
    const img = await loadImageWithTimeout(trimmed, isDataUrl, timeoutMs);
    if (!img) return null;

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) return null;

    const scale =
      Math.max(naturalW, naturalH) > MAX_READ_DIMENSION
        ? MAX_READ_DIMENSION / Math.max(naturalW, naturalH)
        : 1;
    const w = Math.max(1, Math.round(naturalW * scale));
    const h = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);

    // Liberar memoria del canvas cuanto antes
    canvas.width = 0;
    canvas.height = 0;

    const { extractLogoColorsFromPixels } = await import("./logo-colors");
    return extractLogoColorsFromPixels(imageData.data, w, h);
  } catch {
    return null;
  }
}

function loadImageWithTimeout(
  src: string,
  isDataUrl: boolean,
  timeoutMs: number,
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      try {
        img.src = "";
      } catch {
        // Ignorar
      }
      finish(null);
    }, timeoutMs);

    if (!isDataUrl) {
      img.crossOrigin = "anonymous";
    }
    img.decoding = "async";
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}
