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

  let onAbortReject: (() => void) | undefined;
  const abortPromise = new Promise<never>((_resolve, reject) => {
    if (!signal) return;
    onAbortReject = () => reject(new DOMException("Cancelado", "AbortError"));
    signal.addEventListener("abort", onAbortReject, { once: true });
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
  } catch {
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
      if (onAbortReject) {
        signal.removeEventListener("abort", onAbortReject);
      }
    }
  }
}

interface EntradaEnCurso {
  promesa: Promise<{ blob: Blob | null; status: number }>;
  controller: AbortController;
  esperando: number;
  cancelado: boolean;
}

const descargasEnCursoPorCache = new WeakMap<Map<string, Blob>, Map<string, EntradaEnCurso>>();
const descargasEnCursoGlobal = new Map<string, EntradaEnCurso>();

function obtenerMapaEnCurso(cache?: Map<string, Blob>): Map<string, EntradaEnCurso> {
  if (!cache) return descargasEnCursoGlobal;
  let mapa = descargasEnCursoPorCache.get(cache);
  if (!mapa) {
    mapa = new Map<string, EntradaEnCurso>();
    descargasEnCursoPorCache.set(cache, mapa);
  }
  return mapa;
}

async function descargarUrlCompartida(
  candidato: string,
  timeoutMs: number,
  signal?: AbortSignal,
  cache?: Map<string, Blob>,
): Promise<{ blob: Blob | null; status: number }> {
  if (signal?.aborted) {
    throw new DOMException("Cancelado", "AbortError");
  }

  const mapaEnCurso = obtenerMapaEnCurso(cache);
  let entrada = mapaEnCurso.get(candidato);

  if (!entrada || entrada.cancelado) {
    const controller = new AbortController();
    const nuevaEntrada: EntradaEnCurso = {
      promesa: Promise.resolve({ blob: null, status: 0 }),
      controller,
      esperando: 0,
      cancelado: false,
    };

    nuevaEntrada.promesa = (async (): Promise<{ blob: Blob | null; status: number }> => {
      let ultimoStatus = 0;
      for (let intento = 0; intento <= REINTENTOS_POR_URL; intento++) {
        if (controller.signal.aborted) {
          throw new DOMException("Cancelado", "AbortError");
        }
        const res = await descargarBlobConTimeout(candidato, timeoutMs, controller.signal);
        ultimoStatus = res.status;
        if (res.blob) {
          cache?.set(candidato, res.blob);
          return res;
        }
        // C2: no reintentar la misma dirección si respondió 4xx
        if (res.status >= 400 && res.status < 500) {
          break;
        }
      }
      return { blob: null, status: ultimoStatus };
    })();

    mapaEnCurso.set(candidato, nuevaEntrada);
    nuevaEntrada.promesa
      .finally(() => {
        if (mapaEnCurso.get(candidato) === nuevaEntrada) {
          mapaEnCurso.delete(candidato);
        }
      })
      .catch(() => {
        // Evitar unhandled rejection cuando todos los llamadores cancelaron
      });

    entrada = nuevaEntrada;
  }

  entrada.esperando++;

  if (!signal) {
    try {
      return await entrada.promesa;
    } finally {
      entrada.esperando = Math.max(0, entrada.esperando - 1);
    }
  }

  return new Promise<{ blob: Blob | null; status: number }>((resolve, reject) => {
    let terminado = false;
    const entradaActiva = entrada!;

    const onCallerAbort = () => {
      if (terminado) return;
      terminado = true;
      entradaActiva.esperando = Math.max(0, entradaActiva.esperando - 1);
      if (entradaActiva.esperando === 0) {
        entradaActiva.cancelado = true;
        if (mapaEnCurso.get(candidato) === entradaActiva) {
          mapaEnCurso.delete(candidato);
        }
        entradaActiva.controller.abort();
      }
      reject(new DOMException("Cancelado", "AbortError"));
    };

    if (signal.aborted) {
      onCallerAbort();
      return;
    }

    signal.addEventListener("abort", onCallerAbort, { once: true });

    entradaActiva.promesa.then(
      (res) => {
        if (terminado) return;
        terminado = true;
        signal.removeEventListener("abort", onCallerAbort);
        entradaActiva.esperando = Math.max(0, entradaActiva.esperando - 1);
        resolve(res);
      },
      (err) => {
        if (terminado) return;
        terminado = true;
        signal.removeEventListener("abort", onCallerAbort);
        entradaActiva.esperando = Math.max(0, entradaActiva.esperando - 1);
        reject(err);
      },
    );
  });
}

/**
 * Descarga un Blob de imagen intentando cada candidato con 1 reintento por dirección (salvo 4xx).
 * - Comparte descarga y caché por dirección resuelta (no por clave orig/card).
 * - La cancelación de un llamador no cancela la descarga mientras otro siga esperando;
 *   se corta en cuanto ya nadie la espera.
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

  const candidatos = construirCandidatosFoto(urlOriginal, cardImageExt, options.preferirOriginal);
  if (candidatos.length === 0) return null;

  // Buscar primero en caché por dirección resuelta
  if (options.cache) {
    if (options.preferirOriginal) {
      const hit = options.cache.get(candidatos[0]);
      if (hit) return hit;
    } else {
      for (const c of candidatos) {
        const hit = options.cache.get(c);
        if (hit) return hit;
      }
      // Si ya se descargó la original (ej. portada), reutilizarla también para tarjeta
      const origUrl = getOriginalImageUrl(urlOriginal.trim());
      const hitOrig = options.cache.get(origUrl);
      if (hitOrig) return hitOrig;
    }
  }

  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;

  for (const candidato of candidatos) {
    if (options.signal?.aborted) {
      throw new DOMException("Cancelado", "AbortError");
    }
    const cached = options.cache?.get(candidato);
    if (cached) return cached;

    const { blob } = await descargarUrlCompartida(candidato, timeoutMs, options.signal, options.cache);
    if (blob) {
      return blob;
    }
  }

  return null;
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
  /** Degradado superior+inferior para portada a sangre completa (Revista) */
  gradientePortada?: boolean;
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

    if (opciones.gradientePortada) {
      const grad = ctx.createLinearGradient(0, 0, 0, targetH);
      grad.addColorStop(0, "rgba(0, 0, 0, 0.42)");
      grad.addColorStop(0.22, "rgba(0, 0, 0, 0)");
      grad.addColorStop(0.5, "rgba(0, 0, 0, 0)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0.82)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, targetW, targetH);
    } else if (opciones.gradienteOscuro) {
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
