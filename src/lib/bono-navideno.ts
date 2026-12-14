/**
 * @file bono-navideno.ts
 * @description Fuente única de verdad para el popup "Bono navideño" en el panel (F69).
 * Reglas:
 * - Elegibilidad: !hasPaidActivePlan(store, config, now) && !esInterna(store) && !impersonating && store.active !== false.
 * - Fecha límite en UNA constante (America/Lima): 24 dic 2026 23:59:59 (-05:00).
 * - Frecuencia: máximo 1 vez al día por tienda (fecha calendario Lima en localStorage).
 * - Enlace WhatsApp: buildWaUrl + DIZI_SUPPORT_PHONE + nombre y enlace de la tienda.
 */

import { esInterna, hasPaidActivePlan, type AppConfigState } from "@/lib/access-state";
import { buildPublicStoreUrl } from "@/lib/plan-panel-state";
import type { Store } from "@/lib/types";
import { DIZI_SUPPORT_PHONE, buildWaUrl } from "@/lib/whatsapp";

/** Fecha y hora límite oficial del bono navideño (America/Lima, UTC-5). */
export const BONO_NAVIDENO_ENDS_AT = "2026-12-24T23:59:59-05:00";

/** Flyer optimizado en formato WebP (900x1125, 4:5). */
export const BONO_NAVIDENO_IMAGE_SRC = "/images/promos/bono-navideno-2026.webp";
export const BONO_NAVIDENO_IMAGE_WIDTH = 900;
export const BONO_NAVIDENO_IMAGE_HEIGHT = 1125;
export const BONO_NAVIDENO_IMAGE_ALT =
  "Bono navideño DIZI: 50% en tu primer mes. Emprendedor S/ 9.95, Pro S/ 19.95, Ilimitado S/ 34.95. Válido hasta el 24 de diciembre.";

const STORAGE_KEY_PREFIX = "dizi_bono_navideno_seen_";

const limaDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Lima",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export type BonoNavidenoStoreInput = Pick<Store, "slug" | "plan"> & {
  id?: string;
  name?: string;
  planExpiresAt?: string | null;
  subscriptionStatus?: string | null;
  active?: boolean;
  esInterna?: boolean | null;
  es_interna?: boolean | null;
  createdAt?: string | null;
  created_at?: string | null;
  products?: unknown[] | null;
};

export interface BonoNavidenoEligibilityOptions {
  impersonating?: boolean;
  hasWelcomeModal?: boolean;
  now?: Date;
}

/**
 * Indica si la ruta actual corresponde al modal de bienvenida tras registrarse (`/admin/productos?bienvenida=1`).
 */
export function isBienvenidaModalActive(
  pathname?: string | null,
  searchStr?: string | null,
): boolean {
  if (!pathname || !pathname.startsWith("/admin/productos")) return false;
  if (!searchStr) return false;
  try {
    const params = new URLSearchParams(searchStr);
    return params.get("bienvenida")?.replace(/"/g, "") === "1";
  } catch {
    return false;
  }
}

/**
 * Retorna `true` cuando la tienda fue creada hoy (día 0 en hora Lima) y aún tiene 0 productos.
 * En ese momento priorizamos que suba su primer producto antes de mostrar el aviso promocional.
 */
export function isDayZeroWithoutProducts(
  store: Pick<BonoNavidenoStoreInput, "createdAt" | "created_at" | "products"> | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!store) return false;
  const productCount = Array.isArray(store.products) ? store.products.length : 0;
  if (productCount > 0) return false;

  const rawCreated = store.createdAt ?? store.created_at;
  if (!rawCreated) return false;
  const createdDate = new Date(rawCreated);
  if (Number.isNaN(createdDate.getTime())) return false;

  const todayKey = getLimaDateKey(now);
  const createdKey = getLimaDateKey(createdDate);
  return Boolean(todayKey && createdKey && createdKey === todayKey);
}

export interface BonoNavidenoPreloadOptions extends BonoNavidenoEligibilityOptions {
  storeId?: string | null;
  storage?: Pick<Storage, "getItem"> | null;
}

/**
 * Devuelve la fecha calendario `YYYY-MM-DD` en zona horaria `America/Lima`.
 */
export function getLimaDateKey(now: Date = new Date()): string {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    return "";
  }
  const parts = limaDateFormatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (!year || !month || !day) return "";
  return `${year}-${month}-${day}`;
}

/**
 * Retorna `true` si la promoción del bono navideño sigue vigente en el instante `now`.
 * Deja de mostrarse automáticamente después del 24 dic 2026 23:59:59 hora Lima.
 */
export function isBonoNavidenoActive(now: Date = new Date()): boolean {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    return false;
  }
  const endMs = new Date(BONO_NAVIDENO_ENDS_AT).getTime();
  return now.getTime() <= endMs;
}

/**
 * Decide si una tienda es elegible para ver el popup del bono navideño (sin evaluar frecuencia diaria).
 * Ven el aviso: Semilla, en prueba, prueba vencida y pagadas vencidas.
 * Nunca lo ven: pagando al día, tiendas internas (`esInterna`), superadmin impersonando o inactivas.
 */
export function shouldShowBonoNavideno(
  store: BonoNavidenoStoreInput | null | undefined,
  config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  options: BonoNavidenoEligibilityOptions = {},
): boolean {
  const now = options.now ?? new Date();
  if (!store) return false;
  if (store.active === false) return false;
  if (options.impersonating) return false;
  if (options.hasWelcomeModal) return false;
  if (esInterna(store)) return false;
  if (isDayZeroWithoutProducts(store, now)) return false;
  if (!isBonoNavidenoActive(now)) return false;
  if (hasPaidActivePlan(store, config, now)) return false;
  return true;
}

/**
 * Clave de localStorage por tienda para registrar el último día (hora Lima) en que se vio el bono.
 */
export function getBonoNavidenoStorageKey(storeId: string): string {
  return `${STORAGE_KEY_PREFIX}${storeId}`;
}

/**
 * Retorna `true` si el aviso ya se mostró/cerró hoy (hora Lima) para esta tienda.
 */
export function hasSeenBonoNavidenoToday(
  storeId: string | null | undefined,
  now: Date = new Date(),
  storage?: Pick<Storage, "getItem"> | null,
): boolean {
  if (!storeId) return false;
  const todayKey = getLimaDateKey(now);
  if (!todayKey) return false;
  const targetStorage =
    storage !== undefined ? storage : typeof window !== "undefined" ? window.localStorage : null;
  if (!targetStorage) return false;
  try {
    return targetStorage.getItem(getBonoNavidenoStorageKey(storeId)) === todayKey;
  } catch {
    return false;
  }
}

/**
 * Marca el aviso como visto hoy (hora Lima) para esta tienda en localStorage.
 */
export function markBonoNavidenoSeenToday(
  storeId: string | null | undefined,
  now: Date = new Date(),
  storage?: Pick<Storage, "setItem"> | null,
): void {
  if (!storeId) return;
  const todayKey = getLimaDateKey(now);
  if (!todayKey) return;
  const targetStorage =
    storage !== undefined ? storage : typeof window !== "undefined" ? window.localStorage : null;
  if (!targetStorage) return;
  try {
    targetStorage.setItem(getBonoNavidenoStorageKey(storeId), todayKey);
  } catch {
    // Silencioso si el navegador bloquea localStorage
  }
}

/**
 * Construye el mensaje prellenado de WhatsApp con el nombre y enlace público de la tienda.
 */
export function buildBonoNavidenoWhatsAppMessage(
  store: Pick<Store, "name" | "slug">,
  origin?: string,
): string {
  const storeUrl = buildPublicStoreUrl(store.slug, origin);
  return `Hola Dizi, quiero el bono navideño (50% el primer mes) para mi tienda "${store.name}" (${storeUrl}).`;
}

/**
 * Construye el enlace de WhatsApp hacia soporte DIZI usando `buildWaUrl` y `DIZI_SUPPORT_PHONE`.
 */
export function buildBonoNavidenoWhatsAppUrl(
  store: Pick<Store, "name" | "slug">,
  origin?: string,
): string {
  const message = buildBonoNavidenoWhatsAppMessage(store, origin);
  return buildWaUrl(DIZI_SUPPORT_PHONE, message);
}

/**
 * Decide si conviene precargar el flyer apenas monta el panel (sin esperar al diálogo).
 * - Si ya tenemos los datos de la tienda: solo precarga si es elegible y aún no lo vio hoy.
 * - Si la tienda todavía está cargando (`!store`): precarga solo si la promo está vigente,
 *   no hay impersonación y (si se conoce `storeId`) no lo vio hoy.
 */
export function shouldPreloadBonoNavideno(
  store: BonoNavidenoStoreInput | null | undefined,
  config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  options: BonoNavidenoPreloadOptions = {},
): boolean {
  const now = options.now ?? new Date();
  if (options.impersonating || options.hasWelcomeModal) return false;
  if (!isBonoNavidenoActive(now)) return false;

  const targetStoreId = store?.id ?? options.storeId ?? null;
  if (targetStoreId && hasSeenBonoNavidenoToday(targetStoreId, now, options.storage)) {
    return false;
  }

  if (!store) {
    return true;
  }

  return shouldShowBonoNavideno(store, config, {
    impersonating: options.impersonating,
    hasWelcomeModal: options.hasWelcomeModal,
    now,
  });
}

let preloadedBonoImage = false;

/**
 * Precarga el flyer del bono navideño en `<head>` (`<link rel="preload" as="image">`)
 * y en caché de imagen del navegador (`new Image()`), de forma idempotente.
 */
export function preloadBonoNavidenoImage(): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;

  if (!document.querySelector('link[rel="preload"][data-preload="bono-navideno"]')) {
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "image";
    link.href = BONO_NAVIDENO_IMAGE_SRC;
    link.setAttribute("fetchpriority", "high");
    link.setAttribute("data-preload", "bono-navideno");
    document.head.appendChild(link);
  }

  if (!preloadedBonoImage) {
    preloadedBonoImage = true;
    const img = new window.Image();
    img.decoding = "async";
    if ("fetchPriority" in img) {
      (img as HTMLImageElement & { fetchPriority: string }).fetchPriority = "high";
    }
    img.src = BONO_NAVIDENO_IMAGE_SRC;
  }
}
