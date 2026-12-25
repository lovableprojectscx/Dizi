/**
 * @file logo-image-reader.ts
 * @description Lector de píxeles de logo en el navegador, separado del motor puro y diseñado
 * para importarse de forma diferida (`import("@/lib/logo-image-reader")`) desde el panel admin.
 * Nunca se importa en el catálogo público.
 *
 * - Acepta únicamente `data:image/...`, URLs de Supabase Storage y URLs de Bunny CDN.
 * - Para URLs remotas (Bunny CDN / Supabase Storage) usa `fetch(..., { mode: "cors", cache: "no-store" })`
 *   → Blob → Object URL, evitando que una respuesta cacheada previamente sin CORS contamine el canvas
 *   (permitido por la CSP `connect-src` e `img-src blob:` en `public/_headers` y `vercel.json`).
 * - Timeout de 5 segundos por defecto.
 * - Devuelve un resultado discriminado explícito (`status: "ok" | "monochrome" | "error"`),
 *   nunca `null` y nunca lanza excepciones. Así el llamador nunca confunde "no se pudo leer"
 *   con "logo sin color" y nunca pasa vacío a `buildLogoPalettes` por error.
 */

import type { LogoColorAnalysis } from "./logo-colors";

export type LogoImageReadErrorReason =
  | "unsupported_env"
  | "invalid_source"
  | "fetch_failed"
  | "timeout"
  | "decode_failed"
  | "canvas_unavailable";

export type LogoImageReadResult =
  | {
      status: "ok";
      analysis: LogoColorAnalysis;
    }
  | {
      status: "monochrome";
      analysis: LogoColorAnalysis;
    }
  | {
      status: "error";
      reason: LogoImageReadErrorReason;
    };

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
 * Nunca devuelve `null` ni lanza excepciones: siempre distingue `"ok"`, `"monochrome"` y `"error"`.
 */
export async function readLogoImageColors(
  src: string | null | undefined,
  options?: { timeoutMs?: number },
): Promise<LogoImageReadResult> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { status: "error", reason: "unsupported_env" };
  }
  if (!isAllowedLogoSource(src)) {
    return { status: "error", reason: "invalid_source" };
  }

  const trimmed = src!.trim();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const isDataUrl = trimmed.startsWith("data:");

  let objectUrlToRevoke: string | null = null;

  try {
    let imageSrc = trimmed;

    if (!isDataUrl) {
      const fetched = await fetchBlobWithTimeout(trimmed, timeoutMs);
      if (fetched.status === "error") {
        return fetched;
      }
      objectUrlToRevoke = URL.createObjectURL(fetched.blob);
      imageSrc = objectUrlToRevoke;
    }

    const imgResult = await loadImageWithTimeout(imageSrc, timeoutMs);
    if (imgResult.status === "error") {
      return imgResult;
    }

    const img = imgResult.img;
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      return { status: "error", reason: "decode_failed" };
    }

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
    if (!ctx) {
      return { status: "error", reason: "canvas_unavailable" };
    }

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);

    // Liberar memoria del canvas cuanto antes
    canvas.width = 0;
    canvas.height = 0;

    const { extractLogoColorsFromPixels } = await import("./logo-colors");
    const analysis = extractLogoColorsFromPixels(imageData.data, w, h);

    if (analysis.isMonochrome || analysis.colors.length === 0) {
      return { status: "monochrome", analysis };
    }

    return { status: "ok", analysis };
  } catch {
    return { status: "error", reason: "decode_failed" };
  } finally {
    if (objectUrlToRevoke) {
      try {
        URL.revokeObjectURL(objectUrlToRevoke);
      } catch {
        // Ignorar
      }
    }
  }
}

async function fetchBlobWithTimeout(
  url: string,
  timeoutMs: number,
): Promise<{ status: "ok"; blob: Blob } | { status: "error"; reason: "fetch_failed" | "timeout" }> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller?.abort();
  }, timeoutMs);

  try {
    const res = await fetch(url, {
      mode: "cors",
      cache: "no-store",
      credentials: "omit",
      signal: controller?.signal,
    });
    if (!res.ok) {
      return { status: "error", reason: "fetch_failed" };
    }
    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      return { status: "error", reason: "fetch_failed" };
    }
    return { status: "ok", blob };
  } catch {
    return { status: "error", reason: timedOut ? "timeout" : "fetch_failed" };
  } finally {
    window.clearTimeout(timer);
  }
}

function loadImageWithTimeout(
  src: string,
  timeoutMs: number,
): Promise<
  { status: "ok"; img: HTMLImageElement } | { status: "error"; reason: "decode_failed" | "timeout" }
> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;

    const finish = (
      result:
        | { status: "ok"; img: HTMLImageElement }
        | { status: "error"; reason: "decode_failed" | "timeout" },
    ) => {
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
      finish({ status: "error", reason: "timeout" });
    }, timeoutMs);

    img.decoding = "async";
    img.onload = () => finish({ status: "ok", img });
    img.onerror = () => finish({ status: "error", reason: "decode_failed" });
    img.src = src;
  });
}
