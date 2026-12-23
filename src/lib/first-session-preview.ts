/**
 * @file first-session-preview.ts
 * @description Lógica pura para mostrar al instante las fotos recién subidas en
 * "Mira cómo va quedando" (F73-A) reutilizando la copia local (`blob:`) hasta que
 * la versión publicada termine de descargar y decodificar, sin tocar `PublicCatalog.tsx`.
 */

import { getCardImageUrl, getOptimizedImageUrl } from "./image-utils";
import type { Product, Store } from "./types";

export interface LocalPreviewEntry {
  /** URL `blob:` local creada desde el archivo elegido en el celular. */
  localUrl: string;
  /** URL publicada exacta (`p.image`) a la que corresponde esta copia local (A3). */
  publishedUrl: string;
  /** Si la copia local pudo leerse/decodificarse en el navegador (`false` ej. HEIC ilegible, A4). */
  localReadable: boolean;
  /** Si la versión publicada ya cargó y decodificó (`true` => usar publicada y revocar local, A1/A2). */
  remoteReady: boolean;
}

/**
 * Devuelve la URL publicada exacta que usará la tarjeta en `PublicCatalog` para un producto.
 */
export function getPublishedCardPreviewUrl(
  product: Pick<Product, "image" | "cardImageExt">,
): string {
  if (!product.image) return "";
  return getOptimizedImageUrl(
    getCardImageUrl(product.image, product.cardImageExt) || product.image,
    400,
  );
}

/**
 * Determina si debe mostrarse la copia local (`blob:`) para un producto dado.
 * - A1/A2: solo mientras `remoteReady === false`.
 * - A3: solo si `p.image` coincide exactamente con `entry.publishedUrl` (si "Corregir" cambió la foto, nunca se muestra la vieja).
 * - A4: solo si `entry.localReadable === true` (si la copia local es ilegible, usa la publicada desde el inicio).
 */
export function shouldUseLocalPreview(
  product: Pick<Product, "id" | "image">,
  entry: LocalPreviewEntry | undefined,
): boolean {
  if (!entry) return false;
  if (!entry.localUrl) return false;
  if (!entry.localReadable) return false;
  if (entry.remoteReady) return false;
  if (!product.image || entry.publishedUrl !== product.image) return false;
  return true;
}

/**
 * Construye una copia ligera de `Store` para `<FirstSessionProgress />` sustituyendo
 * `p.image` por la copia local `blob:` únicamente para los productos pendientes de descarga.
 * Si ningún producto requiere sustitución, devuelve el mismo objeto `store`.
 */
export function resolveFirstSessionPreviewStore(
  store: Store,
  localPreviews: Record<string, LocalPreviewEntry>,
): Store {
  const keys = Object.keys(localPreviews);
  if (keys.length === 0 || !store.products?.length) {
    return store;
  }

  let changed = false;
  const nextProducts = store.products.map((p) => {
    const entry = localPreviews[p.id];
    if (!shouldUseLocalPreview(p, entry)) {
      return p;
    }
    changed = true;
    return {
      ...p,
      image: entry.localUrl,
      cardImageExt: null,
    };
  });

  if (!changed) {
    return store;
  }

  return {
    ...store,
    products: nextProducts,
  };
}

/**
 * Precarga una imagen publicada en segundo plano y avisa solo cuando ya está cargada y decodificada.
 * Devuelve una función de cancelación para ignorar respuestas tardías si se reemplaza o desmonta.
 */
export function preloadPublishedImage(
  url: string,
  onLoaded: () => void,
  onError?: () => void,
): () => void {
  if (!url || typeof Image === "undefined") {
    return () => {};
  }

  let cancelled = false;
  const img = new Image();
  img.decoding = "async";

  img.onload = () => {
    if (cancelled) return;
    const finish = () => {
      if (cancelled) return;
      if (img.naturalWidth > 0) {
        onLoaded();
      } else {
        onError?.();
      }
    };

    if (typeof img.decode === "function") {
      img.decode().then(finish, finish);
    } else {
      finish();
    }
  };

  img.onerror = () => {
    if (cancelled) return;
    onError?.();
  };

  img.src = url;

  return () => {
    cancelled = true;
    img.onload = null;
    img.onerror = null;
  };
}

/**
 * Revoca un `blob:` URL después de dos frames de pintado para garantizar que React
 * ya reemplazó el `<img src>` en pantalla antes de liberar la memoria (A5).
 */
export function scheduleSafeRevoke(
  url: string,
  revokeFn: (u: string) => void = (u) => {
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(u);
    }
  },
): void {
  if (!url) return;
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        revokeFn(url);
      });
    });
    return;
  }
  setTimeout(() => revokeFn(url), 0);
}

// ─── Parte B · Recarga sin perder la guía (B1–B6) ────────────────────────────

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function getFirstSessionProgressKey(storeId: string): string {
  return `dizi_f73a_progress_active_${storeId}`;
}

function resolveSessionStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function markFirstSessionProgressActive(
  storeId: string,
  storage?: StorageLike | null,
): void {
  const s = resolveSessionStorage(storage);
  if (!s || !storeId) return;
  try {
    s.setItem(getFirstSessionProgressKey(storeId), "1");
  } catch {
    // B5: si sessionStorage no está disponible, comportarse como hoy sin romper
  }
}

export function clearFirstSessionProgressActive(
  storeId: string,
  storage?: StorageLike | null,
): void {
  const s = resolveSessionStorage(storage);
  if (!s || !storeId) return;
  try {
    s.removeItem(getFirstSessionProgressKey(storeId));
  } catch {
    // B5
  }
}

export function isFirstSessionProgressActive(
  storeId: string,
  storage?: StorageLike | null,
): boolean {
  const s = resolveSessionStorage(storage);
  if (!s || !storeId) return false;
  try {
    return s.getItem(getFirstSessionProgressKey(storeId)) === "1";
  } catch {
    return false;
  }
}

/**
 * B1/B2/B6: decide si al cargar `/admin/productos` debe reabrirse "Mira cómo va quedando".
 * Solo cuando la marca efímera de sesión está activa y la tienda tiene entre 1 y 4 productos reales.
 */
export function shouldReopenFirstSessionProgress(params: {
  progressActive: boolean;
  publishedCount: number;
  targetCount?: number;
}): boolean {
  const target = params.targetCount ?? 5;
  return params.progressActive && params.publishedCount >= 1 && params.publishedCount < target;
}

/**
 * B3: solo registrar `salto_producto` si la dueña realmente no tiene ningún producto publicado
 * ni guardó ninguno en la sesión actual (evita falsos `salto_producto` tras recargar).
 */
export function shouldLogSaltoProducto(params: {
  savedCountInSession: number;
  publishedCount: number;
}): boolean {
  return params.savedCountInSession === 0 && params.publishedCount === 0;
}

/**
 * B4: obtiene el último producto real creado (por `createdAt` más reciente,
 * desempatando por `sortOrder` más alto / última posición) para "Corregir" tras recargar.
 */
export function findLastCreatedProduct(products: Product[] | undefined): Product | undefined {
  if (!products || products.length === 0) return undefined;
  const realVisible = products.filter((p) => p.visible && !p.isSample);
  if (realVisible.length === 0) return undefined;

  let best = realVisible[0];
  let bestTime = best.createdAt ? Date.parse(best.createdAt) : Number.NaN;

  for (let i = 1; i < realVisible.length; i++) {
    const candidate = realVisible[i];
    const candTime = candidate.createdAt ? Date.parse(candidate.createdAt) : Number.NaN;
    const bothFinite = Number.isFinite(bestTime) && Number.isFinite(candTime);

    if (bothFinite) {
      if (candTime > bestTime) {
        best = candidate;
        bestTime = candTime;
      } else if (candTime === bestTime && (candidate.sortOrder ?? 0) >= (best.sortOrder ?? 0)) {
        best = candidate;
        bestTime = candTime;
      }
    } else if (Number.isFinite(candTime) && !Number.isFinite(bestTime)) {
      best = candidate;
      bestTime = candTime;
    } else if (!Number.isFinite(candTime) && !Number.isFinite(bestTime)) {
      if ((candidate.sortOrder ?? 0) >= (best.sortOrder ?? 0)) {
        best = candidate;
      }
    }
  }

  return best;
}

