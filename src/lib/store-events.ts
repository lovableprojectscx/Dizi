/**
 * @file store-events.ts
 * @description Módulo único de registro de eventos del catálogo público (F66 PR 1).
 * - Fire-and-forget: nunca bloquea la UI ni muestra errores al comprador (incluso si la RPC
 *   aún no existe en producción o responde 404/500).
 * - Sin datos personales: genera un `session_hash` anónimo aleatorio en `sessionStorage`.
 * - Excluye dueño logueado, bots conocidos y modo mockup.
 */

import { publicRpc } from "./public-supabase";

export type StoreEventType = "store_view" | "product_view" | "add_to_cart" | "whatsapp_click";

export const STORE_SESSION_STORAGE_KEY = "dizi_analytics_sid_v1";

const BOT_UA_REGEX = /bot|google|baidu|bing|msn|duckduckbot|teoma|slurp|yandex|lighthouse/i;

let memoryFallbackSessionHash: string | null = null;

function generateRandomSessionHash(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID().replace(/-/g, "");
    }
  } catch {
    // Fallback abajo
  }
  const part1 = Math.random().toString(36).slice(2, 14);
  const part2 = Date.now().toString(36);
  const part3 = Math.random().toString(36).slice(2, 10);
  return `${part1}${part2}${part3}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32).padEnd(20, "0");
}

/**
 * Obtiene o crea un identificador anónimo de sesión en `sessionStorage` (sin PII ni cookies).
 */
export function getOrCreateStoreSessionHash(storage?: Pick<Storage, "getItem" | "setItem"> | null): string {
  const store =
    storage !== undefined
      ? storage
      : typeof sessionStorage !== "undefined"
        ? sessionStorage
        : null;

  if (store) {
    try {
      const existing = store.getItem(STORE_SESSION_STORAGE_KEY);
      if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) {
        return existing;
      }
      const created = generateRandomSessionHash();
      store.setItem(STORE_SESSION_STORAGE_KEY, created);
      return created;
    } catch {
      // sessionStorage bloqueado (modo privado estricto / iframe) -> fallback en memoria
    }
  }

  if (!memoryFallbackSessionHash) {
    memoryFallbackSessionHash = generateRandomSessionHash();
  }
  return memoryFallbackSessionHash;
}

export function isBotUserAgent(userAgent?: string): boolean {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== "undefined"
        ? navigator.userAgent
        : "";
  return BOT_UA_REGEX.test(ua);
}

export interface ShouldSkipOptions {
  storeId?: string | null;
  isMockup?: boolean;
  isOwner?: boolean;
  userAgent?: string;
}

export function shouldSkipStoreEvent(opts: ShouldSkipOptions): boolean {
  if (!opts.storeId || !opts.storeId.trim()) return true;
  if (opts.isMockup) return true;
  if (opts.isOwner) return true;
  if (isBotUserAgent(opts.userAgent)) return true;
  return false;
}

function getClientDedupKey(
  storeId: string,
  eventType: StoreEventType,
  productId?: string | null,
): string | null {
  if (eventType === "store_view") return `dizi_ev_sv_${storeId}`;
  if (eventType === "product_view" && productId) return `dizi_ev_pv_${storeId}_${productId}`;
  return null;
}

export interface RecordStoreEventParams {
  storeId: string;
  eventType: StoreEventType;
  productId?: string | null;
  isMockup?: boolean;
  isOwner?: boolean;
  userAgent?: string;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  rpcImpl?: typeof publicRpc;
}

/**
 * Envía un evento de catálogo a la RPC `record_store_event` de forma asíncrona y silenciosa.
 * Devuelve `true` si despachó la llamada o `false` si fue omitida por filtros/dedup local.
 */
export function recordStoreEvent(params: RecordStoreEventParams): boolean {
  const {
    storeId,
    eventType,
    productId = null,
    isMockup = false,
    isOwner = false,
    userAgent,
    storage,
    rpcImpl = publicRpc,
  } = params;

  if (shouldSkipStoreEvent({ storeId, isMockup, isOwner, userAgent })) {
    return false;
  }

  if ((eventType === "product_view" || eventType === "add_to_cart") && !productId) {
    return false;
  }

  const resolvedStorage =
    storage !== undefined
      ? storage
      : typeof sessionStorage !== "undefined"
        ? sessionStorage
        : null;

  // Deduplicación local para store_view y product_view (evita requests redundantes al navegar/F5)
  const dedupKey = getClientDedupKey(storeId, eventType, productId);
  if (dedupKey && resolvedStorage) {
    try {
      if (resolvedStorage.getItem(dedupKey)) {
        return false;
      }
      resolvedStorage.setItem(dedupKey, "1");
    } catch {
      // Continuar igualmente; el servidor aplica la deduplicación real de 30 min
    }
  }

  const sessionHash = getOrCreateStoreSessionHash(resolvedStorage);

  try {
    void Promise.resolve(
      rpcImpl("record_store_event", {
        p_store_id: storeId,
        p_event_type: eventType,
        p_session_hash: sessionHash,
        p_product_id: productId ?? null,
      }),
    ).catch(() => {
      // Silencioso: nunca interrumpe la experiencia del comprador
    });
  } catch {
    // Silencioso
  }

  return true;
}

/** Solo para tests unitarios */
export function _resetStoreEventMemorySessionForTests(): void {
  memoryFallbackSessionHash = null;
}
