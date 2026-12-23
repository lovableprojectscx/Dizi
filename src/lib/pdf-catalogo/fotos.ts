/**
 * @file fotos.ts
 * @description Descarga concurrente (cola de 4), respaldo CDN → Supabase, cancelación,
 * recorte en canvas respetando `photoFormat` y liberación inmediata de memoria (diseno.md §5 y §10).
 */

import {
  cleanImageCandidates,
  getCardImageFallbackCandidates,
  getCardImageUrl,
  getOriginalImageUrl,
  NO_IMAGE_PLACEHOLDER,
} from "@/lib/image-utils";
import type { FormatoFotoPdf, FotoProcesada } from "./tipos";

const TIMEOUT_MS = 15_000;
const REINTENTOS_POR_URL = 1;
const CONCURRENCIA = 4;
const TOPE_PX = 1000;

/**
 * Construye la lista ordenada y deduplicada de URLs candidatas para una foto (diseno.md §5 y §10).
 * Pasa por `cleanImageCandidates` (que agrega fallback `toSupabaseUrl`) y quita `NO_IMAGE_PLACEHOLDER`.
 */
export function construirCandidatosFoto(
  url: string | null | undefined,
  cardImageExt?: "webp" | "jpg" | null,
  preferirOriginal = false,
): string[] {
  if (!url || !url.trim()) return [];
  const raw = url.trim();
  const base = preferirOriginal
    ? [getOriginalImageUrl(raw), getCardImageUrl(raw, cardImageExt), raw]
    : [getCardImageUrl(raw, cardImageExt), ...getCardImageFallbackCandidates(raw)];

  return cleanImageCandidates(base).filter(
    (u) => u && u !== NO_IMAGE_PLACEHOLDER && !u.endsWith("sin-foto.svg"),
  );
}

async function descargarBlobConTimeout(
  url: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ blob: Blob | null; status: number }> {
  const controller = new AbortController();
  let timedOut = false;

  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      throw new DOMException("Cancelado", "AbortError");
    }
    signal.addEventListener("abort", onAbort, { once: true });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new DOMException("Tiempo de espera agotado", "TimeoutError"));
    }, timeoutMs);
  });

  const abortPromise = new Promise<never>((_resolve, reject) => {
    if (!signal) return;
    signal.addEventListener(
      "abort",
      () => reject(new DOMException("Cancelado", "AbortError")),
      { once: true },
    );
  });

  try {
    const trabajo = (async () => {
      const res = await fetch(url, { mode: "cors", signal: controller.signal });
      if (!res.ok) {
        return { blob: null, status: res.status };
      }
      const contentType = res.headers.get("content-type") || "";
      if (contentType && !contentType.startsWith("image/") && !contentType.includes("octet-stream")) {
        return { blob: null, status: res.status };
      }
      const blob = await res.blob();
      return { blob: blob.size > 0 ? blob : null, status: res.status };
    })();

    const competidores: Promise<{ blob: Blob | null; status: number }>[] = [trabajo, timeoutPromise];
    if (signal) competidores.push(abortPromise);
    return await Promise.race(competidores);
  } catch (err) {
    if (signal?.aborted) {
      throw new DOMException("Cancelado", "AbortError");
    }
    if (timedOut) {
      return { blob: null, status: 0 };
    }
    return { blob: null, status: 0 };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (signal) {
      signal.removeEventListener("abort", onAbort);
    }
  }
}

const descargasEnCursoPorCache = new WeakMap<Map<string, Blob>, Map<string, Promise<Blob | null>>>();
const descargasEnCursoGlobal = new Map<string, Promise<Blob | null>>();

function obtenerMapaEnCurso(cache?: Map<string, Blob>): Map<string, Promise<Blob | null>> {
  if (!cache) return descargasEnCursoGlobal;
  let mapa = descargasEnCursoPorCache.get(cache);
  if (!mapa) {
    mapa = new Map<string, Promise<Blob | null>>();
    descargasEnCursoPorCache.set(cache, mapa);
  }
  return mapa;
}

/**
 * Descarga un Blob de imagen intentando cada candidato con 1 reintento por dirección (salvo 4xx).
 * Comparte la promesa en curso para la misma URL (C3) y mantiene timeout/cancelación durante res.blob() (C2).
 */
export async function descargarFotoBlob(
  urlOriginal: string,
  cardImageExt: "webp" | "jpg" | null,
  options: {
    preferirOriginal?: boolean;
    signal?: AbortSignal;
    cache?: Map<string, Blob>;
    timeoutMs?: number;
  } = {},
): Promise<Blob | null> {
  if (options.signal?.aborted) {
    throw new DOMException("Cancelado", "AbortError");
  }

  const clave = `${urlOriginal}::${options.preferirOriginal ? "orig" : "card"}`;
  if (options.cache?.has(clave)) {
    return options.cache.get(clave)!;
  }
  const claveOrig = `${urlOriginal}::orig`;
  if (options.cache?.has(claveOrig)) {
    return options.cache.get(claveOrig)!;
  }

  const mapaEnCurso = obtenerMapaEnCurso(options.cache);
  const existente = mapaEnCurso.get(clave) ?? mapaEnCurso.get(claveOrig);

  const esperarConCancelacion = async (promesa: Promise<Blob | null>): Promise<Blob | null> => {
    if (!options.signal) return promesa;
    if (options.signal.aborted) {
      throw new DOMException("Cancelado", "AbortError");
    }
    return Promise.race([
      promesa,
      new Promise<never>((_resolve, reject) => {
        options.signal!.addEventListener(
          "abort",
          () => reject(new DOMException("Cancelado", "AbortError")),
          { once: true },
        );
      }),
    ]);
  };

  if (existente) {
    return esperarConCancelacion(existente);
  }

  const candidatos = construirCandidatosFoto(urlOriginal, cardImageExt, options.preferirOriginal);
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;

  const promesaDescarga = (async (): Promise<Blob | null> => {
    for (const candidato of candidatos) {
      for (let intento = 0; intento <= REINTENTOS_POR_URL; intento++) {
        if (options.signal?.aborted) {
          throw new DOMException("Cancelado", "AbortError");
        }
        const { blob, status } = await descargarBlobConTimeout(candidato, timeoutMs, options.signal);
        if (blob) {
          options.cache?.set(clave, blob);
          return blob;
        }
        // C2: no reintentar la misma dirección si respondió 4xx
        if (status >= 400 && status < 500) {
          break;
        }
      }
    }
    return null;
  })();

  mapaEnCurso.set(clave, promesaDescarga);
  promesaDescarga
    .finally(() => {
      if (mapaEnCurso.get(clave) === promesaDescarga) {
        mapaEnCurso.delete(clave);
      }
    })
    .catch(() => {
      // El rechazo ya se entrega al llamador a través de esperarConCancelacion
    });

  return esperarConCancelacion(promesaDescarga);
}

/**
 * Ejecuta una cola con concurrencia limitada (4 por defecto) respetando `AbortSignal`.
 */
export async function ejecutarCola<T, R>(
  items: T[],
  fn: (item: T, index: number) => Promise<R>,
  options: { concurrencia?: number; signal?: AbortSignal } = {},
): Promise<R[]> {
  const concurrencia = Math.max(1, options.concurrencia ?? CONCURRENCIA);
  const resultados = new Array<R>(items.length);
  let siguiente = 0;

  async function worker() {
    while (siguiente < items.length) {
      if (options.signal?.aborted) {
        throw new DOMException("Cancelado", "AbortError");
      }
      const idx = siguiente++;
      resultados[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrencia, items.length) }, () => worker());
  await Promise.all(workers);
  return resultados;
}

export interface OpcionesRecorteFoto {
  anchoPt: number;
  altoPt: number;
  formatoFoto: FormatoFotoPdf;
  /** Factor de resolución sobre puntos (2.5 por defecto, tope 1000 px) */
  escala?: number;
  /** Tope máximo en px del lado mayor (400 para cuadrícula, 1000 para portada/grande) */
  maxPx?: number;
  calidad?: number;
  fondoSuave?: string;
  /** Degradado vertical oscuro opcional para tarjetas de índice con texto blanco */
  gradienteOscuro?: boolean;
  alias?: string;
}

/**
 * Recorta/ajusta un `Blob` en `<canvas>` sin estirar nunca la imagen (RF-75.12),
 * cierra `ImageBitmap` y vacía el canvas al terminar (RNF-75.4).
 */
export async function procesarFotoBlob(
  blob: Blob,
  opciones: OpcionesRecorteFoto,
): Promise<FotoProcesada | null> {
  const escala = opciones.escala ?? 2.5;
  const maxPx = Math.min(TOPE_PX, opciones.maxPx ?? TOPE_PX);
  const calidad = opciones.calidad ?? 0.78;

  let targetW = Math.max(16, Math.round(opciones.anchoPt * escala));
  let targetH = Math.max(16, Math.round(opciones.altoPt * escala));
  if (Math.max(targetW, targetH) > maxPx) {
    const ratio = maxPx / Math.max(targetW, targetH);
    targetW = Math.max(16, Math.round(targetW * ratio));
    targetH = Math.max(16, Math.round(targetH * ratio));
  }

  let bmp: ImageBitmap | null = null;
  let imgFallback: HTMLImageElement | null = null;
  let blobUrl: string | null = null;

  try {
    let srcW = 0;
    let srcH = 0;
    let drawable: CanvasImageSource;

    if (typeof createImageBitmap === "function") {
      bmp = await createImageBitmap(blob);
      srcW = bmp.width;
      srcH = bmp.height;
      drawable = bmp;
    } else {
      blobUrl = URL.createObjectURL(blob);
      imgFallback = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = blobUrl!;
      });
      srcW = imgFallback.naturalWidth || imgFallback.width;
      srcH = imgFallback.naturalHeight || imgFallback.height;
      drawable = imgFallback;
    }

    if (srcW <= 0 || srcH <= 0) return null;

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = opciones.fondoSuave || "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const srcRatio = srcW / srcH;
    const dstRatio = targetW / targetH;

    if (opciones.formatoFoto === "contain") {
      // Completa sin recorte sobre fondo suave (RF-75.12)
      let drawW = targetW;
      let drawH = targetH;
      if (srcRatio > dstRatio) {
        drawW = targetW;
        drawH = targetW / srcRatio;
      } else {
        drawH = targetH;
        drawW = targetH * srcRatio;
      }
      const dx = (targetW - drawW) / 2;
      const dy = (targetH - drawH) / 2;
      ctx.drawImage(drawable, 0, 0, srcW, srcH, dx, dy, drawW, drawH);
    } else {
      // Cover sin estirar: vertical recorta desde arriba (north), cuadrada al centro
      let sx = 0;
      let sy = 0;
      let sw = srcW;
      let sh = srcH;
      if (srcRatio > dstRatio) {
        sw = srcH * dstRatio;
        sx = (srcW - sw) / 2;
      } else {
        sh = srcW / dstRatio;
        sy = opciones.formatoFoto === "portrait" ? 0 : (srcH - sh) / 2;
      }
      ctx.drawImage(drawable, sx, sy, sw, sh, 0, 0, targetW, targetH);
    }

    if (opciones.gradienteOscuro) {
      const grad = ctx.createLinearGradient(0, 0, 0, targetH);
      grad.addColorStop(0.1, "rgba(0, 0, 0, 0.14)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0.82)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, targetW, targetH);
    }

    const dataUrl = canvas.toDataURL("image/jpeg", calidad);
    canvas.width = 0;
    canvas.height = 0;

    return {
      dataUrl,
      width: targetW,
      height: targetH,
      format: "JPEG",
      alias: opciones.alias,
    };
  } catch {
    return null;
  } finally {
    if (bmp) {
      try {
        bmp.close();
      } catch {
        // ignore
      }
    }
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
    }
  }
}
