/**
 * @file clock-skew.ts
 * @description Detecta desfase entre el reloj del dispositivo y la hora del servidor (/api/time).
 * Umbral de 5 minutos (RF-64.1). Solo se guarda en memoria (RNF-64.3).
 */

export const CLOCK_SKEW_THRESHOLD_MS = 5 * 60 * 1000;
export const CLOCK_SKEW_CACHE_TTL_MS = 60 * 1000;

export interface ClockSkewResult {
  checked: boolean;
  hasSkew: boolean;
  skewMs: number;
}

let lastSkewResult: ClockSkewResult = {
  checked: false,
  hasSkew: false,
  skewMs: 0,
};
let lastCheckedAt = 0;

const listeners = new Set<(res: ClockSkewResult) => void>();

function notifyListeners(res: ClockSkewResult) {
  for (const fn of listeners) {
    try {
      fn(res);
    } catch {
      // ignore listener errors
    }
  }
}

/**
 * Evalúa si la diferencia absoluta entre el reloj local y el del servidor supera el umbral.
 */
export function evaluateClockSkew(
  clientNowMs: number,
  serverNowMs: number,
  thresholdMs: number = CLOCK_SKEW_THRESHOLD_MS,
): ClockSkewResult {
  if (!Number.isFinite(clientNowMs) || !Number.isFinite(serverNowMs) || serverNowMs <= 0) {
    return { checked: false, hasSkew: false, skewMs: 0 };
  }
  const skewMs = clientNowMs - serverNowMs;
  return {
    checked: true,
    hasSkew: Math.abs(skewMs) > thresholdMs,
    skewMs,
  };
}

/**
 * Devuelve la diferencia medida más reciente en ms (positivo = reloj adelantado, negativo = atrasado).
 */
export function getClockSkewMs(): number {
  return lastSkewResult.skewMs;
}

/**
 * Devuelve el último estado de desfase medido en memoria.
 */
export function getClockSkewState(): ClockSkewResult {
  return lastSkewResult;
}

/**
 * Permite suscribirse a cambios en la medición de desfase (para el layout del panel).
 */
export function subscribeClockSkew(fn: (res: ClockSkewResult) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Reinicia el estado en memoria (útil para pruebas).
 */
export function resetClockSkewState(): void {
  lastSkewResult = { checked: false, hasSkew: false, skewMs: 0 };
  lastCheckedAt = 0;
  notifyListeners(lastSkewResult);
}

/**
 * Consulta `/api/time` en el mismo dominio y actualiza el estado de desfase.
 * Cachea el resultado en memoria durante 60 s (salvo `force = true`) para evitar
 * peticiones repetidas durante carga masiva. Tolera fallos sin lanzar error.
 */
export async function checkClockSkew(
  fetchImpl: typeof fetch = fetch,
  thresholdMs: number = CLOCK_SKEW_THRESHOLD_MS,
  force: boolean = false,
): Promise<ClockSkewResult> {
  if (!force && lastSkewResult.checked && Date.now() - lastCheckedAt < CLOCK_SKEW_CACHE_TTL_MS) {
    return lastSkewResult;
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 4000) : null;

  try {
    const t0 = Date.now();
    const res = await fetchImpl("/api/time", {
      method: "GET",
      cache: "no-store",
      signal: controller?.signal,
    });
    const t1 = Date.now();

    if (!res.ok) {
      return lastSkewResult;
    }

    const body = await res.json();
    const serverNowMs = typeof body?.now === "number" ? body.now : Number(body?.now);
    if (!Number.isFinite(serverNowMs) || serverNowMs <= 0) {
      return lastSkewResult;
    }

    // Punto medio de la petición para compensar latencia de red (3G/4G)
    const clientMidpointMs = Math.round((t0 + t1) / 2);
    const evaluated = evaluateClockSkew(clientMidpointMs, serverNowMs, thresholdMs);
    lastSkewResult = evaluated;
    lastCheckedAt = Date.now();
    notifyListeners(evaluated);
    return evaluated;
  } catch {
    // Si /api/time falla (sin red, dev sin serverless, etc.), no mostrar aviso de reloj
    return lastSkewResult;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
