/**
 * @file image-utils.ts
 * @description Utilidades de procesamiento y compresión de imágenes en el cliente (Browser Canvas).
 * Convierte formatos pesados (JPG, PNG, HEIC) a WebP optimizado (~35 KB) o JPEG como fallback,
 * redimensiona manteniendo nitidez cristalina, genera miniaturas complementarias (_thumb.webp)
 * y construye URLs con transformaciones de tamaño para el CDN de Supabase Storage.
 */

export const IMAGE_PRESETS = {
  product: { maxDimension: 1600, quality: 0.80 },
  card900: { maxDimension: 900, quality: 0.85 },
  thumb: { maxDimension: 600, quality: 0.78 },
  banner: { maxDimension: 1920, quality: 0.80 },
  logo: { maxDimension: 512, quality: 0.90 },
} as const;

export type ImagePresetType = keyof typeof IMAGE_PRESETS;
export type CardImageExt = "webp" | "jpg";

export const MAX_DIMENSION = IMAGE_PRESETS.product.maxDimension;
export const WEBP_QUALITY = IMAGE_PRESETS.product.quality;

let _isWebpSupported: boolean | null = null;

/**
 * Permite fijar o reiniciar la detección de soporte WebP en pruebas unitarias (Chrome vs Safari/iPhone).
 */
export function _setWebpSupportForTest(supported: boolean | null): void {
  _isWebpSupported = supported;
}

/**
 * Detecta si el navegador actual soporta exportación a WebP desde el Canvas.
 * iOS/Safari añadió soporte recién en la versión 17.2.
 */
function isWebpSupported(): boolean {
  if (_isWebpSupported !== null) return _isWebpSupported;
  try {
    const canvas = document.createElement("canvas");
    _isWebpSupported = canvas.toDataURL("image/webp").startsWith("data:image/webp");
  } catch (e) {
    _isWebpSupported = false;
  }
  return _isWebpSupported;
}

/**
 * Convierte un File de imagen a WebP (o JPEG fallback) y lo devuelve como data URL.
 * Redimensiona según el preset indicado manteniendo la proporción y máxima nitidez.
 * Si la foto original es más pequeña que maxDimension, conserva su tamaño original (nunca agranda).
 */
export function convertImageToWebP(
  file: File,
  preset: ImagePresetType | number = "product",
  qualityOverride?: number
): Promise<string> {
  let maxDimension: number;
  let defaultQuality: number;

  if (typeof preset === "string" && preset in IMAGE_PRESETS) {
    const config = IMAGE_PRESETS[preset as ImagePresetType];
    maxDimension = config.maxDimension;
    defaultQuality = config.quality;
  } else if (typeof preset === "number") {
    maxDimension = preset;
    defaultQuality = IMAGE_PRESETS.product.quality;
  } else {
    maxDimension = IMAGE_PRESETS.product.maxDimension;
    defaultQuality = IMAGE_PRESETS.product.quality;
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      let { width, height } = img;

      // Redimensionar solo si algún lado supera maxDimension (nunca agrandar)
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Canvas no disponible"));
        return;
      }

      // Habilitar suavizado de imagen en alta calidad para evitar pérdida de nitidez al redimensionar
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(objectUrl);

      const format = isWebpSupported() ? "image/webp" : "image/jpeg";
      const jpegFallbackQuality = preset === "card900" ? IMAGE_PRESETS.card900.quality : 0.88;
      const quality = qualityOverride ?? (format === "image/webp" ? defaultQuality : jpegFallbackQuality);
      const webpDataUrl = canvas.toDataURL(format, quality);
      resolve(webpDataUrl);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("No se pudo leer la imagen"));
    };

    img.src = objectUrl;
  });
}

/**
 * Genera una miniatura ligera en WebP (preset 'thumb': máx 600px, q0.78) a partir de un archivo File original.
 * Preserva nitidez cristalina en recuadros pequeños de la grilla.
 */
export function createThumbnailWebP(file: File): Promise<string> {
  return convertImageToWebP(file, "thumb");
}

/**
 * Genera la versión de tarjeta _c900 (lado largo máx 900px, WebP q85 o fallback JPEG q85 en Safari/iPhone)
 * a partir de un File original.
 * Regla F59c: nunca agranda. Si ambos lados son <= 900px devuelve null (la tarjeta usará la original).
 */
export function createCard900FromFile(
  file: File
): Promise<{ dataUrl: string; ext: CardImageExt } | null> {
  const maxDimension = IMAGE_PRESETS.card900.maxDimension;
  const quality = IMAGE_PRESETS.card900.quality;

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      let { width, height } = img;

      if (width <= maxDimension && height <= maxDimension) {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
        return;
      }

      if (width > height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Canvas no disponible"));
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(objectUrl);

      const format = isWebpSupported() ? "image/webp" : "image/jpeg";
      const ext: CardImageExt = format === "image/webp" ? "webp" : "jpg";
      const dataUrl = canvas.toDataURL(format, quality);
      resolve({ dataUrl, ext });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("No se pudo leer la imagen"));
    };

    img.src = objectUrl;
  });
}

/**
 * Genera la versión de tarjeta _c900 (lado largo máx 900px, WebP q85 o fallback JPEG q85)
 * a partir de un Data URL base64.
 * Regla F59c: nunca agranda. Si ambos lados son <= 900px devuelve null (la tarjeta usará la original).
 */
export function createCard900FromBase64(
  base64Data: string
): Promise<{ dataUrl: string; ext: CardImageExt } | null> {
  const maxDimension = IMAGE_PRESETS.card900.maxDimension;
  const quality = IMAGE_PRESETS.card900.quality;

  return new Promise((resolve) => {
    if (!base64Data || !base64Data.startsWith("data:")) {
      resolve(null);
      return;
    }

    const img = new Image();
    img.onload = () => {
      let { width, height } = img;

      if (width <= maxDimension && height <= maxDimension) {
        resolve(null);
        return;
      }

      if (width > height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, width, height);

      try {
        const format = isWebpSupported() ? "image/webp" : "image/jpeg";
        const ext: CardImageExt = format === "image/webp" ? "webp" : "jpg";
        const dataUrl = canvas.toDataURL(format, quality);
        resolve({ dataUrl, ext });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      resolve(null);
    };

    img.src = base64Data;
  });
}

/**
 * Genera una miniatura ligera en WebP a partir de un base64 Data URL.
 * Usado como respaldo al guardar productos si no se dispone del File original.
 */
export function createThumbnailFromBase64(
  base64Data: string,
  maxDimension: number = IMAGE_PRESETS.thumb.maxDimension,
  quality: number = IMAGE_PRESETS.thumb.quality
): Promise<string> {
  return new Promise((resolve) => {
    if (!base64Data || !base64Data.startsWith("data:")) {
      resolve(base64Data);
      return;
    }

    const img = new Image();
    img.onload = () => {
      let { width, height } = img;

      // Nunca agrandar
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(base64Data);
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
      ctx.drawImage(img, 0, 0, width, height);

      try {
        const format = isWebpSupported() ? "image/webp" : "image/jpeg";
        const thumbDataUrl = canvas.toDataURL(format, quality);
        resolve(thumbDataUrl);
      } catch (err) {
        resolve(base64Data);
      }
    };

    img.onerror = () => {
      resolve(base64Data);
    };

    img.src = base64Data;
  });
}

/**
 * Intenta cargar una URL de imagen externa, la redimensiona y la convierte a WebP (o JPEG fallback) como base64 Data URL.
 * Usa crossOrigin = "anonymous" para intentar saltar restricciones CORS si el origen lo permite.
 */
export function convertImageUrlToWebP(
  url: string,
  preset: ImagePresetType | number = "product",
  qualityOverride?: number
): Promise<string> {
  let maxDimension: number;
  let defaultQuality: number;

  if (typeof preset === "string" && preset in IMAGE_PRESETS) {
    const config = IMAGE_PRESETS[preset as ImagePresetType];
    maxDimension = config.maxDimension;
    defaultQuality = config.quality;
  } else if (typeof preset === "number") {
    maxDimension = preset;
    defaultQuality = IMAGE_PRESETS.product.quality;
  } else {
    maxDimension = IMAGE_PRESETS.product.maxDimension;
    defaultQuality = IMAGE_PRESETS.product.quality;
  }

  return new Promise((resolve, reject) => {
    // Si ya es un base64 Data URL, resolver inmediatamente
    if (url.startsWith("data:")) {
      resolve(url);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      let { width, height } = img;

      // Redimensionar solo si es mayor (nunca agrandar)
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas no disponible"));
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      ctx.drawImage(img, 0, 0, width, height);

      try {
        const format = isWebpSupported() ? "image/webp" : "image/jpeg";
        const quality = qualityOverride ?? (format === "image/webp" ? defaultQuality : 0.88);
        const webpDataUrl = canvas.toDataURL(format, quality);
        resolve(webpDataUrl);
      } catch (err) {
        reject(new Error("No se pudo convertir a base64 debido a restricciones de CORS"));
      }
    };

    img.onerror = () => {
      reject(new Error("No se pudo cargar la imagen desde la URL"));
    };

    img.src = url;
  });
}

export const SUPABASE_STORAGE_IMAGES_PREFIX =
  "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/";

/**
 * Convierte una URL pública de Supabase Storage a la URL del CDN Bunny (Pull Zone)
 * si la variable VITE_IMAGE_CDN_BASE está configurada en el entorno.
 * Si la variable está vacía o indefinida, devuelve la URL de Supabase intacta (interruptor apagado).
 * Quita query params (?t=...) para garantizar caché unificada en el CDN.
 * Soporta tanto Plan A (https://<cdn>) como Plan B (https://<cdn>/storage/v1/object/public/images).
 */
export function toCdnUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";

  const cdnBase = (import.meta.env.VITE_IMAGE_CDN_BASE || "").trim().replace(/\/+$/, "");
  if (!cdnBase) {
    return trimmed;
  }

  if (trimmed.startsWith(SUPABASE_STORAGE_IMAGES_PREFIX)) {
    // Quitar query params (?t=...) para garantizar caché unificada en el CDN
    const cleanUrl = trimmed.split("?")[0].trim();
    const relativePath = cleanUrl.slice(SUPABASE_STORAGE_IMAGES_PREFIX.length);
    return `${cdnBase}/${relativePath}`;
  }

  return trimmed;
}

/**
 * Convierte una URL servida desde el CDN de vuelta a su URL canónica de origen en Supabase Storage.
 * Usado para fallbacks resilientes y para operaciones que requieren la URL original de Storage.
 */
export function toSupabaseUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";

  const cdnBase = (import.meta.env.VITE_IMAGE_CDN_BASE || "").trim().replace(/\/+$/, "");
  if (cdnBase && trimmed.startsWith(cdnBase + "/")) {
    const relativePath = trimmed.slice((cdnBase + "/").length);
    return `${SUPABASE_STORAGE_IMAGES_PREFIX}${relativePath}`;
  }

  if (trimmed.includes(".b-cdn.net/")) {
    const parts = trimmed.split(".b-cdn.net/");
    if (parts.length > 1) {
      let relativePath = parts[1];
      if (relativePath.startsWith("storage/v1/object/public/images/")) {
        relativePath = relativePath.slice("storage/v1/object/public/images/".length);
      }
      return `${SUPABASE_STORAGE_IMAGES_PREFIX}${relativePath}`;
    }
  }

  return trimmed;
}

/**
 * Optimiza una URL de imagen para el catálogo.
 * Si el CDN está activo mediante VITE_IMAGE_CDN_BASE, devuelve la URL del CDN.
 * De lo contrario, devuelve la URL limpia original para compatibilidad con Supabase Storage.
 */
export function getOptimizedImageUrl(url: string | null | undefined, _width: number = 600): string {
  if (!url) return "";
  const cleanUrl = url.split("?")[0].trim();
  return toCdnUrl(cleanUrl);
}

/**
 * Devuelve la URL de la miniatura optimizada de 400px (_thumb.webp).
 * Si el CDN está activo, la entrega desde el CDN. Si no, desde Supabase Storage.
 */
export function getThumbnailUrl(url: string | null | undefined): string {
  if (!url) return "";
  const cleanUrl = url.split("?")[0].trim();
  let result = cleanUrl;
  if (
    cleanUrl.includes("/storage/v1/object/public/images/") &&
    cleanUrl.endsWith(".webp") &&
    !cleanUrl.endsWith("_thumb.webp") &&
    !cleanUrl.includes("_var_")
  ) {
    result = cleanUrl.replace(/\.webp$/, "_thumb.webp");
  }
  return toCdnUrl(result);
}

/**
 * Devuelve la URL de la imagen para tarjetas de 2 columnas (F59c):
 * - Si cardImageExt ('webp' | 'jpg') está definido y la imagen pertenece a Storage/CDN (y no es variación),
 *   devuelve <base>_c900.<cardImageExt> vía CDN.
 * - Si cardImageExt es null/undefined y la original es .webp, devuelve la original vía CDN
 *   (evita servir _thumb.webp de 400px borroso en pantallas 3x; los .webp < 900px no crean _c900).
 * - En otro caso (ej. .jpg sin _c900 o URL externa), conserva el comportamiento actual.
 */
export function getCardImageUrl(
  url: string | null | undefined,
  cardImageExt?: CardImageExt | string | null
): string {
  if (!url) return "";
  const cleanUrl = url.split("?")[0].trim();
  if (!cleanUrl) return "";

  const ext: CardImageExt | null =
    cardImageExt === "webp" || cardImageExt === "jpg" ? cardImageExt : null;

  const isManagedImage =
    cleanUrl.includes("/storage/v1/object/public/images/") ||
    cleanUrl.includes(".b-cdn.net/");

  if (
    ext &&
    isManagedImage &&
    !cleanUrl.includes("_var_") &&
    !/(_c900|_thumb)\.(webp|jpe?g|png)$/i.test(cleanUrl) &&
    /\.(webp|jpe?g|png)$/i.test(cleanUrl)
  ) {
    const c900Url = cleanUrl.replace(/\.(webp|jpe?g|png)$/i, `_c900.${ext}`);
    return toCdnUrl(c900Url);
  }

  // Si no tiene _c900 y la original es .webp, usar la original (nunca _thumb.webp de 400px en 3x)
  if (!ext && /\.webp$/i.test(cleanUrl)) {
    return toCdnUrl(cleanUrl);
  }

  return getThumbnailUrl(url);
}

/**
 * Candidatos de fallback para tarjetas de 2 columnas cuando falla _c900 (F59c):
 * Orden efectivo tras cleanImageCandidates: original (CDN) -> original (Supabase) -> placeholder.
 */
export function getCardImageFallbackCandidates(
  url: string | null | undefined
): string[] {
  return [getOriginalImageUrl(url), NO_IMAGE_PLACEHOLDER];
}

/**
 * Devuelve la URL de la foto original en alta resolución (1600px).
 * Si recibe una miniatura (_thumb.webp), la despoja para obtener el archivo original.
 * Si el CDN está activo, la entrega desde el CDN con fallback transparente a Supabase.
 */
export function getOriginalImageUrl(url: string | null | undefined): string {
  if (!url) return "";
  const cleanUrl = url.split("?")[0].trim();
  let result = cleanUrl;
  if (cleanUrl.endsWith("_thumb.webp")) {
    result = cleanUrl.replace(/_thumb\.webp$/, ".webp");
  }
  return toCdnUrl(result);
}

/**
 * Ruta del placeholder neutro cuando una imagen no existe o falla su carga.
 */
export const NO_IMAGE_PLACEHOLDER = "/images/sin-foto.svg";

/**
 * Limpia y normaliza la lista de candidatos de imagen para evitar bucles:
 * - Filtra valores nulos, indefinidos y cadenas vacías.
 * - Deduplica preservando el orden original.
 * - Si un candidato apunta al CDN, añade su contraparte directa en Supabase como fallback previo a la original.
 * - Limpia query params de URLs para evitar redundancias.
 * - Preserva Data URLs en base64 y URLs externas.
 * - Garantiza que NO_IMAGE_PLACEHOLDER esté siempre al final de la lista.
 */
export function cleanImageCandidates(candidates: (string | null | undefined)[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const c of candidates) {
    if (!c || typeof c !== "string") continue;
    let trimmed = c.trim();
    if (!trimmed) continue;
    // Si es URL con query params, limpiarla igual que getOptimizedImageUrl
    if (trimmed.includes("?") && (trimmed.includes("/storage/v1/object/public/images/") || trimmed.includes(".b-cdn.net/"))) {
      trimmed = trimmed.split("?")[0].trim();
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }

    // Si el candidato es una URL de CDN, agregar su equivalente directo en Supabase Storage
    const supUrl = toSupabaseUrl(trimmed);
    if (supUrl && supUrl !== trimmed && !seen.has(supUrl)) {
      seen.add(supUrl);
      result.push(supUrl);
    }
  }

  // Asegurar que NO_IMAGE_PLACEHOLDER esté presente exactamente una vez al final
  if (seen.has(NO_IMAGE_PLACEHOLDER)) {
    const withoutPlaceholder = result.filter((url) => url !== NO_IMAGE_PLACEHOLDER);
    withoutPlaceholder.push(NO_IMAGE_PLACEHOLDER);
    return withoutPlaceholder;
  } else {
    result.push(NO_IMAGE_PLACEHOLDER);
    return result;
  }
}

/**
 * Normaliza una URL para comparación exacta en el manejador de errores.
 */
function normalizeUrlForCompare(url: string | null | undefined): string {
  if (!url) return "";
  const clean = url.split("?")[0].trim();
  if (clean.startsWith("data:") || clean.startsWith("blob:")) {
    return clean;
  }
  try {
    const base = typeof window !== "undefined" && window.location?.origin ? window.location.origin : "https://dizi.idenza.site";
    return new URL(clean, base).href;
  } catch {
    return clean;
  }
}

/**
 * Manejador unificado y resiliente de fallos de carga de imágenes (onError).
 * Recibe una lista de candidatos ordenados por prioridad:
 *   [miniatura CDN -> miniatura Supabase -> original Supabase -> NO_IMAGE_PLACEHOLDER]
 *
 * Determina el siguiente intento buscando la URL actual (img.src) dentro de la lista de candidatos,
 * lo que previene desincronizaciones cuando React actualiza el src en el mismo elemento <img>.
 * Si la URL actual no está en la lista, comienza por la primera distinta a la actual.
 * Al llegar al placeholder desactiva el onerror para evitar bucles infinitos.
 */
export function handleImageError(
  event: React.SyntheticEvent<HTMLImageElement, Event> | Event | { currentTarget?: any; target?: any },
  candidates: (string | null | undefined)[]
): void {
  const img = ((event as any)?.currentTarget || (event as any)?.target) as HTMLImageElement | null;
  if (!img) return;

  const cleanCandidates = cleanImageCandidates(candidates);
  if (cleanCandidates.length === 0) return;

  // Si la imagen actual ya contiene o termina en sin-foto.svg, detener cualquier bucle
  const currentSrc = img.src || "";
  if (currentSrc.includes(NO_IMAGE_PLACEHOLDER) || currentSrc.endsWith("sin-foto.svg")) {
    img.onerror = null;
    return;
  }

  const normCurrent = normalizeUrlForCompare(currentSrc);
  const normalizedCandidates = cleanCandidates.map(normalizeUrlForCompare);

  // Buscar la URL actual dentro de la lista de candidatos normalizados
  const currentIndex = normalizedCandidates.findIndex((norm) => norm === normCurrent);

  let nextIndex: number;
  if (currentIndex !== -1) {
    // Si la URL actual está en la lista, avanzar a la siguiente posición
    nextIndex = currentIndex + 1;
  } else {
    // Si no está, empezar por la primera distinta a la actual
    const firstDifferentIndex = normalizedCandidates.findIndex((norm) => norm !== normCurrent);
    nextIndex = firstDifferentIndex !== -1 ? firstDifferentIndex : 0;
  }

  if (nextIndex >= cleanCandidates.length) {
    img.onerror = null;
    return;
  }

  const nextUrl = cleanCandidates[nextIndex];
  img.setAttribute("data-img-step", String(nextIndex));

  if (nextUrl === NO_IMAGE_PLACEHOLDER || nextUrl.includes(NO_IMAGE_PLACEHOLDER) || nextUrl.endsWith("sin-foto.svg")) {
    img.onerror = null;
  }

  img.src = nextUrl;
}


