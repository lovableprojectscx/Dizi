/**
 * @file store-events.ts
 * @description Módulo único de registro de eventos del catálogo público y Link en Bio (F66 PR 1 + PR 1b).
 * - Fire-and-forget: nunca bloquea la UI ni muestra errores al comprador (incluso si la RPC
 *   aún no existe en producción o responde 404/500).
 * - Sin datos personales ni cookies: genera un `session_hash` anónimo aleatorio y guarda
 *   únicamente etiquetas cortas (`source`, `device`, `entry`) en `sessionStorage`.
 * - Excluye dueño logueado, bots conocidos y modo mockup.
 */

import { publicRpc } from "./public-supabase";

export type StoreEventType =
  | "store_view"
  | "bio_view"
  | "product_view"
  | "add_to_cart"
  | "whatsapp_click"
  | "search"
  | "order_sent";

export type TrafficSource =
  | "instagram"
  | "tiktok"
  | "facebook"
  | "whatsapp"
  | "google"
  | "qr"
  | "otro"
  | "directo";

export type DeviceType = "celular" | "pc" | "tablet";

export type EntryPage = "bio" | "catalogo";

export interface SessionAttribution {
  source: TrafficSource;
  device: DeviceType;
  entry: EntryPage;
}

export const STORE_SESSION_STORAGE_KEY = "dizi_analytics_sid_v1";
export const STORE_ATTRIBUTION_STORAGE_KEY = "dizi_analytics_attr_v1";

const VALID_SOURCES = new Set<TrafficSource>([
  "instagram",
  "tiktok",
  "facebook",
  "whatsapp",
  "google",
  "qr",
  "otro",
  "directo",
]);

const VALID_DEVICES = new Set<DeviceType>(["celular", "pc", "tablet"]);
const VALID_ENTRIES = new Set<EntryPage>(["bio", "catalogo"]);

const BOT_UA_REGEX = /bot|google|baidu|bing|msn|duckduckbot|teoma|slurp|yandex|lighthouse/i;

let memoryFallbackSessionHash: string | null = null;
let memoryFallbackAttribution: SessionAttribution | null = null;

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
export function getOrCreateStoreSessionHash(
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): string {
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

/**
 * Clasifica el dispositivo desde el user agent (solo etiqueta corta, sin guardar el UA).
 */
export function detectDeviceType(userAgent?: string): DeviceType {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== "undefined"
        ? navigator.userAgent
        : "";

  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return "tablet";
  }
  if (/mobi|iphone|ipod|android.*mobile|windows phone|blackberry|opera mini|iemobile/i.test(ua)) {
    return "celular";
  }
  return "pc";
}

function classifyUtmSource(raw: string): TrafficSource {
  const v = raw.trim().toLowerCase();
  if (!v) return "directo";
  if (v === "instagram" || v === "ig" || v === "insta" || v.includes("instagram")) {
    return "instagram";
  }
  if (v === "tiktok" || v === "tt" || v.includes("tiktok")) {
    return "tiktok";
  }
  if (v === "facebook" || v === "fb" || v === "meta" || v.includes("facebook")) {
    return "facebook";
  }
  if (v === "whatsapp" || v === "wa" || v === "wsp" || v.includes("whatsapp")) {
    return "whatsapp";
  }
  if (v === "google" || v === "gads" || v === "adwords" || v.includes("google")) {
    return "google";
  }
  if (v === "qr" || v === "qr-code" || v === "qrcode") {
    return "qr";
  }
  if (v === "directo" || v === "direct") {
    return "directo";
  }
  return "otro";
}

function classifyReferrerHost(hostname: string): TrafficSource {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  if (host === "instagram.com" || host.endsWith(".instagram.com") || host === "ig.me") {
    return "instagram";
  }
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    return "tiktok";
  }
  if (
    host === "facebook.com" ||
    host.endsWith(".facebook.com") ||
    host === "fb.com" ||
    host.endsWith(".fb.com") ||
    host === "fb.me" ||
    host === "messenger.com" ||
    host.endsWith(".messenger.com")
  ) {
    return "facebook";
  }
  if (host === "whatsapp.com" || host.endsWith(".whatsapp.com") || host === "wa.me") {
    return "whatsapp";
  }
  if (/(^|\.)google\.[a-z.]+$/.test(host) || host === "ampproject.org" || host.endsWith(".ampproject.org")) {
    return "google";
  }
  return "otro";
}

function classifyInAppUserAgent(ua: string): TrafficSource | null {
  if (/instagram/i.test(ua)) return "instagram";
  if (/tiktok|musical_ly|bytedancewebview/i.test(ua)) return "tiktok";
  if (/fban|fbav|fb_iab|messenger/i.test(ua)) return "facebook";
  if (/whatsapp|waios|wa4a/i.test(ua)) return "whatsapp";
  return null;
}

export interface DetectTrafficSourceOptions {
  search?: string;
  referrer?: string;
  userAgent?: string;
  currentOrigin?: string;
}

/**
 * Detecta la fuente de tráfico desde parámetros UTM/click-ids, `document.referrer`
 * y señales in-app del UA. Devuelve únicamente una etiqueta de la lista blanca
 * (nunca guarda ni envía la URL completa).
 */
export function detectTrafficSource(opts: DetectTrafficSourceOptions = {}): TrafficSource {
  const search =
    opts.search !== undefined
      ? opts.search
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  const referrer =
    opts.referrer !== undefined
      ? opts.referrer
      : typeof document !== "undefined"
        ? document.referrer
        : "";
  const userAgent =
    opts.userAgent !== undefined
      ? opts.userAgent
      : typeof navigator !== "undefined"
        ? navigator.userAgent
        : "";
  const currentOrigin =
    opts.currentOrigin !== undefined
      ? opts.currentOrigin
      : typeof window !== "undefined"
        ? window.location.origin
        : "";

  // 1. Parámetros explícitos en URL (utm_source, fbclid, ttclid, gclid)
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const utmSource = params.get("utm_source");
      if (utmSource && utmSource.trim()) {
        return classifyUtmSource(utmSource);
      }
      if (params.has("fbclid")) {
        return /instagram/i.test(userAgent) ? "instagram" : "facebook";
      }
      if (params.has("ttclid")) {
        return "tiktok";
      }
      if (params.has("gclid") || params.has("gbraid") || params.has("wbraid")) {
        return "google";
      }
    } catch {
      // Ignorar query malformada
    }
  }

  // 2. Referrer externo (ignorar navegación interna del mismo origen)
  if (referrer && referrer.trim()) {
    try {
      const parsed = new URL(referrer);
      if (!currentOrigin || parsed.origin !== currentOrigin) {
        return classifyReferrerHost(parsed.hostname);
      }
    } catch {
      // Referrer malformado -> continuar al fallback
    }
  }

  // 3. Fallback de navegadores in-app que omiten referrer
  const inAppSource = classifyInAppUserAgent(userAgent);
  if (inAppSource) {
    return inAppSource;
  }

  return "directo";
}

export interface GetSessionAttributionOptions extends DetectTrafficSourceOptions {
  entry?: EntryPage;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}

/**
 * Calcula UNA sola vez por sesión la fuente, el dispositivo y la página de entrada
 * (`bio` | `catalogo`) en la primera página abierta, y los persiste en `sessionStorage`
 * para que todos los eventos de la sesión compartan la misma atribución.
 */
export function getOrCreateSessionAttribution(
  opts: GetSessionAttributionOptions = {},
): SessionAttribution {
  const store =
    opts.storage !== undefined
      ? opts.storage
      : typeof sessionStorage !== "undefined"
        ? sessionStorage
        : null;

  if (store) {
    try {
      const raw = store.getItem(STORE_ATTRIBUTION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SessionAttribution>;
        if (
          parsed &&
          parsed.source &&
          VALID_SOURCES.has(parsed.source) &&
          parsed.device &&
          VALID_DEVICES.has(parsed.device) &&
          parsed.entry &&
          VALID_ENTRIES.has(parsed.entry)
        ) {
          return {
            source: parsed.source,
            device: parsed.device,
            entry: parsed.entry,
          };
        }
      }
    } catch {
      // Ignorar JSON corrupto o storage bloqueado
    }
  } else if (memoryFallbackAttribution) {
    return memoryFallbackAttribution;
  }

  const resolvedEntry: EntryPage = opts.entry === "bio" ? "bio" : "catalogo";
  const computed: SessionAttribution = {
    source: detectTrafficSource({
      search: opts.search,
      referrer: opts.referrer,
      userAgent: opts.userAgent,
      currentOrigin: opts.currentOrigin,
    }),
    device: detectDeviceType(opts.userAgent),
    entry: resolvedEntry,
  };

  if (store) {
    try {
      store.setItem(STORE_ATTRIBUTION_STORAGE_KEY, JSON.stringify(computed));
    } catch {
      memoryFallbackAttribution = computed;
    }
  } else {
    memoryFallbackAttribution = computed;
  }

  return computed;
}

/**
 * Normaliza un término de búsqueda del catálogo:
 * minúsculas, sin tildes, solo letras/números/espacios, máx. 40 caracteres.
 * Devuelve `null` si queda vacío o con menos de 2 caracteres.
 */
export function normalizeSearchTerm(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40)
    .trim();

  return cleaned.length >= 2 ? cleaned : null;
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
  normalizedTerm?: string | null,
): string | null {
  if (eventType === "store_view") return `dizi_ev_sv_${storeId}`;
  if (eventType === "bio_view") return `dizi_ev_bv_${storeId}`;
  if (eventType === "product_view" && productId) return `dizi_ev_pv_${storeId}_${productId}`;
  if (eventType === "search" && normalizedTerm) return `dizi_ev_srch_${storeId}_${normalizedTerm}`;
  return null;
}

export interface RecordStoreEventParams {
  storeId: string;
  eventType: StoreEventType;
  productId?: string | null;
  entry?: EntryPage;
  term?: string | null;
  zeroResults?: boolean;
  items?: number | null;
  value?: number | null;
  isMockup?: boolean;
  isOwner?: boolean;
  userAgent?: string;
  search?: string;
  referrer?: string;
  currentOrigin?: string;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  rpcImpl?: typeof publicRpc;
}

/**
 * Envía un evento de catálogo o Bio a la RPC `record_store_event` de forma asíncrona y silenciosa.
 * Devuelve `true` si despachó la llamada o `false` si fue omitida por filtros/dedup local.
 */
export function recordStoreEvent(params: RecordStoreEventParams): boolean {
  const {
    storeId,
    eventType,
    productId = null,
    entry,
    term = null,
    zeroResults = false,
    items = null,
    value = null,
    isMockup = false,
    isOwner = false,
    userAgent,
    search,
    referrer,
    currentOrigin,
    storage,
    rpcImpl = publicRpc,
  } = params;

  if (shouldSkipStoreEvent({ storeId, isMockup, isOwner, userAgent })) {
    return false;
  }

  if ((eventType === "product_view" || eventType === "add_to_cart") && !productId) {
    return false;
  }

  let normalizedTerm: string | null = null;
  if (eventType === "search") {
    normalizedTerm = normalizeSearchTerm(term);
    if (!normalizedTerm) {
      return false;
    }
  }

  const resolvedStorage =
    storage !== undefined
      ? storage
      : typeof sessionStorage !== "undefined"
        ? sessionStorage
        : null;

  // Calcular o recuperar la atribución de la sesión (1 vez por sesión)
  const attribution = getOrCreateSessionAttribution({
    entry: entry ?? (eventType === "bio_view" ? "bio" : "catalogo"),
    search,
    referrer,
    userAgent,
    currentOrigin,
    storage: resolvedStorage,
  });

  // Deduplicación local para store_view, bio_view, product_view y search
  const dedupKey = getClientDedupKey(storeId, eventType, productId, normalizedTerm);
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

  const payload: Record<string, unknown> = {
    p_store_id: storeId,
    p_event_type: eventType,
    p_session_hash: sessionHash,
    p_product_id: productId ?? null,
    p_source: attribution.source,
    p_device: attribution.device,
    p_entry: attribution.entry,
  };

  if (eventType === "search") {
    payload.p_term = normalizedTerm;
    payload.p_zero_results = Boolean(zeroResults);
  }

  if (eventType === "order_sent") {
    const safeItems =
      typeof items === "number" && Number.isFinite(items) && items > 0
        ? Math.min(Math.round(items), 1000)
        : null;
    const safeValue =
      typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100000
        ? Math.round(value * 100) / 100
        : null;
    payload.p_items = safeItems;
    payload.p_value = safeValue;
  }

  try {
    void Promise.resolve(rpcImpl("record_store_event", payload)).catch(() => {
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
  memoryFallbackAttribution = null;
}
