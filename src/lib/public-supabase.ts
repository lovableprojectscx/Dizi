/**
 * @file public-supabase.ts
 * @description Cliente liviano basado en `fetch` para las rutas públicas (/t/*, /bio/*, /pedido/*).
 * Evita descargar `@supabase/supabase-js` (~200 KB: auth, realtime, storage) en el catálogo público,
 * manteniendo exactamente la misma URL, clave pública, cabeceras PostgREST, timeout de 30 s
 * y lógica de reintentos ante errores de red/5xx.
 */

const DEFAULT_SUPABASE_URL = "https://zkqzdwxjthjdjchimmds.supabase.co";

export const PUBLIC_SUPABASE_URL = (
  import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL
).replace(/\/+$/, "");

export const PUBLIC_SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

export interface PublicRequestConfig {
  url?: string;
  anonKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface PublicRetryOptions extends PublicRequestConfig {
  maxRetries?: number;
  delays?: number[];
  onRetry?: (attempt: number, delay: number, error: any) => void;
}

export interface PublicPostgrestError {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
}

/**
 * Cabeceras exactas que envía `@supabase/supabase-js` en POST `/rest/v1/rpc/*`
 * (verificadas en vivo en `/t/onfeet`).
 */
export function buildPublicRpcHeaders(anonKey: string = PUBLIC_SUPABASE_ANON_KEY): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    "Content-Type": "application/json",
    "Content-Profile": "public",
    Accept: "application/json",
  };
}

/**
 * Cabeceras exactas para lecturas GET `/rest/v1/*`.
 */
export function buildPublicSelectHeaders(anonKey: string = PUBLIC_SUPABASE_ANON_KEY): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    "Accept-Profile": "public",
    Accept: "application/json",
  };
}

/**
 * Wrapper de `fetch` con timeout de 30 s (respaldo ante redes móviles 3G/4G con alta latencia).
 */
export function publicCustomFetch(
  url: RequestInfo | URL,
  options?: RequestInit,
  timeoutMs: number = 30000,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  return fetchImpl(url, { ...options, signal: controller.signal })
    .then((res) => {
      clearTimeout(id);
      return res;
    })
    .catch((err) => {
      clearTimeout(id);
      throw err;
    });
}

/**
 * Determina si un error retornado por PostgREST o la red es transitorio y apto para reintento.
 * - Retorna true ante HTTP 5xx o excepciones de red/fetch/timeout.
 * - Retorna false ante HTTP 4xx para evitar reintentos inútiles.
 */
export function isRetryableError(error: any): boolean {
  if (!error) return false;

  const status =
    error.status ||
    error.statusCode ||
    (typeof error.code === "number" ? error.code : parseInt(error.code, 10));

  if (!isNaN(status)) {
    if (status >= 400 && status < 500) return false;
    if (status >= 500 && status < 600) return true;
  }

  const msg = (error.message || String(error)).toLowerCase();
  if (
    msg.includes("failed to fetch") ||
    msg.includes("network error") ||
    msg.includes("networkerror") ||
    msg.includes("timeout") ||
    msg.includes("abort") ||
    msg.includes("bad gateway") ||
    msg.includes("gateway timeout") ||
    msg.includes("service unavailable") ||
    msg.includes("internal server error") ||
    msg.includes("econnrefused") ||
    msg.includes("load failed") ||
    error.name === "AbortError" ||
    error.name === "TypeError"
  ) {
    return true;
  }

  return false;
}

async function parsePostgrestResponse<T>(res: Response): Promise<{ data: T | null; error: PublicPostgrestError | null }> {
  const text = await res.text();

  if (!res.ok) {
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    const error: PublicPostgrestError = {
      message: parsed?.message || parsed?.error_description || parsed?.error || res.statusText || `HTTP ${res.status}`,
      code: parsed?.code,
      details: parsed?.details ?? null,
      hint: parsed?.hint ?? null,
      status: res.status,
    };
    return { data: null, error };
  }

  if (res.status === 204 || !text.trim()) {
    return { data: null, error: null };
  }

  try {
    return { data: JSON.parse(text) as T, error: null };
  } catch (err: any) {
    return {
      data: null,
      error: {
        message: err?.message || "Respuesta JSON inválida",
        status: res.status,
      },
    };
  }
}

/**
 * Invoca una función RPC pública de PostgreSQL vía PostgREST (`POST /rest/v1/rpc/<rpcName>`).
 */
export async function publicRpc<T = any>(
  rpcName: string,
  params: Record<string, any> = {},
  config: PublicRequestConfig = {},
): Promise<{ data: T | null; error: PublicPostgrestError | null }> {
  const baseUrl = (config.url || PUBLIC_SUPABASE_URL).replace(/\/+$/, "");
  const anonKey = config.anonKey ?? PUBLIC_SUPABASE_ANON_KEY;
  const endpoint = `${baseUrl}/rest/v1/rpc/${encodeURIComponent(rpcName)}`;

  try {
    const res = await publicCustomFetch(
      endpoint,
      {
        method: "POST",
        headers: buildPublicRpcHeaders(anonKey),
        body: JSON.stringify(params ?? {}),
      },
      config.timeoutMs ?? 30000,
      config.fetchImpl ?? fetch,
    );
    return await parsePostgrestResponse<T>(res);
  } catch (err: any) {
    return {
      data: null,
      error: {
        message: err?.message || String(err),
        code: err?.name,
      },
    };
  }
}

/**
 * Ejecuta una RPC pública con reintentos automáticos y backoff creciente (1 s, 3 s, 6 s).
 * Solo reintenta ante errores de red o HTTP 5xx; nunca ante 4xx.
 */
export async function invokePublicRpcWithRetry<T = any>(
  rpcName: string,
  params: Record<string, any> = {},
  options: PublicRetryOptions = {},
): Promise<{ data: T | null; error: any }> {
  const maxRetries = options.maxRetries ?? 3;
  const delays = options.delays ?? [1000, 3000, 6000];

  let attempt = 0;
  while (true) {
    const { data: resultData, error: resultError } = await publicRpc<T>(rpcName, params, options);

    if (!resultError) {
      return { data: resultData, error: null };
    }

    const retryable = isRetryableError(resultError);
    if (retryable && attempt < maxRetries) {
      const delay = delays[attempt] ?? delays[delays.length - 1];
      console.warn(
        `[Supabase Retry] ${rpcName} falló (intento ${attempt + 1}/${maxRetries}). Reintentando en ${delay}ms...`,
        resultError,
      );
      if (options.onRetry) {
        options.onRetry(attempt + 1, delay, resultError);
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
      attempt++;
      continue;
    }

    const statusCode = resultError.status || resultError.code || "UNKNOWN";
    console.error(
      `[Supabase Error Final] Endpoint: ${rpcName}, Status: ${statusCode}, Error:`,
      resultError,
    );
    return { data: null, error: resultError };
  }
}

/**
 * Lectura pública puntual de `products` vía PostgREST (`GET /rest/v1/products?...`).
 * Usada para el fallback de imágenes cuando faltan en RPC y para deep-links `?p=<id>`.
 */
export async function publicSelectProducts<T = any[]>(
  queryParams: Record<string, string>,
  config: PublicRequestConfig = {},
): Promise<{ data: T | null; error: PublicPostgrestError | null }> {
  const baseUrl = (config.url || PUBLIC_SUPABASE_URL).replace(/\/+$/, "");
  const anonKey = config.anonKey ?? PUBLIC_SUPABASE_ANON_KEY;
  const qs = new URLSearchParams(queryParams).toString();
  const endpoint = `${baseUrl}/rest/v1/products${qs ? `?${qs}` : ""}`;

  try {
    const res = await publicCustomFetch(
      endpoint,
      {
        method: "GET",
        headers: buildPublicSelectHeaders(anonKey),
      },
      config.timeoutMs ?? 30000,
      config.fetchImpl ?? fetch,
    );
    return await parsePostgrestResponse<T>(res);
  } catch (err: any) {
    return {
      data: null,
      error: {
        message: err?.message || String(err),
        code: err?.name,
      },
    };
  }
}

/**
 * Comprueba en `localStorage` si la sesión del panel pertenece a la tienda actual
 * para evitar contar vistas propias, sin importar `store.ts`.
 */
export function isLoggedInStoreOwner(storeId: string): boolean {
  if (typeof window === "undefined" || !storeId) return false;
  try {
    const raw = window.localStorage.getItem("dizi-catalogos-v2");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const stores = parsed?.state?.stores;
    return Array.isArray(stores) && stores.some((st: any) => st?.id === storeId);
  } catch {
    return false;
  }
}
