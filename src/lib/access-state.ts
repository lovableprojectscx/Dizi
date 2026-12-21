/**
 * @file access-state.ts
 * @description Fuente única de verdad en TypeScript para el estado de acceso de tiendas (F57).
 * Espejo exacto de la función SQL `public.store_access_state(p_store_id)` y su matriz de casos.
 */

import { useState, useEffect } from "react";
import type { Store } from "./types";
import { supabase } from "./supabase";

export type StoreAccessState = "activa" | "gracia" | "pausa";

export interface AppConfigState {
  pausaActiva: boolean;
  pausaDesde?: string | null;
  semillaFin?: string | null;
}

const GRACE_PERIOD_MS = 3 * 24 * 60 * 60 * 1000; // 3 días

export type EsInternaStoreInput = Pick<Store, "slug" | "plan"> & {
  planExpiresAt?: string | null;
  esInterna?: boolean | null;
  es_interna?: boolean | null;
};

/**
 * RF-62.3: Fuente única de verdad en cliente para determinar si una tienda es interna.
 * Incluye:
 * - `es_interna = true` en BD (`esInterna` / `es_interna`)
 * - Demos (`*-demo`)
 * - Auditorías y pruebas (`zz-*`)
 * - Cuentas internas con plan `ilimitado` sin vencimiento
 */
export function esInterna(store: EsInternaStoreInput | null | undefined): boolean {
  if (!store) return false;
  if (store.esInterna === true || store.es_interna === true) return true;
  const slug = (store.slug || "").toLowerCase();
  if (slug.endsWith("-demo")) return true;
  if (slug.startsWith("zz-")) return true;
  if (store.plan === "ilimitado" && !store.planExpiresAt) return true;
  return false;
}

/**
 * Determina el estado de acceso de una tienda ('activa' | 'gracia' | 'pausa').
 * Espejo fiel de public.store_access_state() en Postgres.
 *
 * @param store Datos de la tienda (plan, slug, planExpiresAt, esInterna).
 * @param config Configuración global de la plataforma (pausaActiva, pausaDesde, semillaFin).
 * @param now Instante temporal de evaluación (permite pruebas deterministas).
 */
export function getStoreAccessState(
  store: EsInternaStoreInput & {
    subscriptionStatus?: string | null;
  },
  config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  now: Date = new Date(),
): StoreAccessState {
  if (!store) return "pausa";

  // 1. Excepciones: tiendas internas nunca se pausan (RF-62.2 / RF-62.3)
  if (esInterna(store)) {
    return "activa";
  }

  // 2. Regla Semilla (F57.2): Una Semilla NUNCA pasa a 'pausa' directamente.
  // La pausa solo llega después de que apply_semilla_sunset la convierte en prueba y esa prueba vence + 3 días.
  if (store.plan === "semilla") {
    return "activa";
  }

  const { pausaActiva, pausaDesde } = config;

  // 3. Si el interruptor general está apagado (false), todo es idéntico a hoy (nadie entra en pausa)
  if (!pausaActiva) {
    return "activa";
  }

  // 4. Tiendas sin fecha de expiración
  if (!store.planExpiresAt) {
    return "activa";
  }

  const expiresMs = new Date(store.planExpiresAt).getTime();
  const graceEndMs = expiresMs + GRACE_PERIOD_MS;
  const nowMs = now.getTime();

  // 5. Tiendas pagadas que vencieron ANTES de que se active la pausa (Milance, Giosathi, etc.)
  // Si plan <> 'semilla' y (plan_expires_at + 3 días) < pausa_desde -> 'activa' (régimen anterior: como Semilla efectiva)
  if (pausaDesde) {
    const pausaDesdeMs = new Date(pausaDesde).getTime();
    if (graceEndMs < pausaDesdeMs) {
      return "activa";
    }
  }

  // 6. Régimen nuevo (con pausa_activa = true):
  if (nowMs <= expiresMs) {
    return "activa";
  }
  if (nowMs <= graceEndMs) {
    return "gracia";
  }
  return "pausa";
}

/**
 * Retorna true si la tienda se encuentra en pausa comercial efectiva.
 */
export function isStorePaused(
  store: Pick<Store, "slug" | "plan"> & {
    planExpiresAt?: string | null;
    subscriptionStatus?: string | null;
  },
  config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  now: Date = new Date(),
): boolean {
  return getStoreAccessState(store, config, now) === "pausa";
}

/**
 * Retorna true si la tienda se encuentra en período de gracia de 3 días.
 */
export function isStoreInGrace(
  store: Pick<Store, "slug" | "plan"> & {
    planExpiresAt?: string | null;
    subscriptionStatus?: string | null;
  },
  config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  now: Date = new Date(),
): boolean {
  return getStoreAccessState(store, config, now) === "gracia";
}

/**
 * Retorna true únicamente si la tienda tiene un plan PAGADO y VIGENTE (RF-57.3.3).
 * En prueba (`trial`), gracia, pausa, cancelada, vencida o Semilla retorna `false`,
 * de modo que ninguna tarjeta en Mi Plan se marque como "Plan actual / Plan activo".
 */
export function hasPaidActivePlan(
  store: Pick<Store, "slug" | "plan"> & {
    planExpiresAt?: string | null;
    subscriptionStatus?: string | null;
    active?: boolean;
  },
  config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  now: Date = new Date(),
): boolean {
  if (!store) return false;
  if (store.active === false) return false;
  if (store.plan === "semilla") return false;
  if (store.subscriptionStatus === "trial" || store.subscriptionStatus === "cancelled") {
    return false;
  }
  const accessState = getStoreAccessState(store, config, now);
  if (accessState !== "activa") return false;
  if (store.planExpiresAt) {
    const expiresMs = new Date(store.planExpiresAt).getTime();
    if (!Number.isNaN(expiresMs) && expiresMs <= now.getTime()) {
      return false;
    }
  }
  return true;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Calcula cuántos días lleva una tienda en pausa comercial efectiva (RF-57.2.11).
 * Inicio de la pausa = el mayor entre (vencimiento + 3 días de gracia) y pausa_desde.
 * Si la tienda no está en pausa efectiva, retorna 0.
 */
export function getDaysInPause(
  store: Pick<Store, "slug" | "plan"> & {
    planExpiresAt?: string | null;
    subscriptionStatus?: string | null;
    active?: boolean;
  },
  config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  now: Date = new Date(),
): number {
  const accessState = getStoreAccessState(store, config, now);
  if (accessState !== "pausa") {
    return 0;
  }

  if (!store.planExpiresAt) return 0;
  const expiresMs = new Date(store.planExpiresAt).getTime();
  if (Number.isNaN(expiresMs)) return 0;

  const graceEndMs = expiresMs + GRACE_PERIOD_MS;
  const pausaDesdeMs = config.pausaDesde ? new Date(config.pausaDesde).getTime() : 0;
  const pauseStartMs = Math.max(graceEndMs, Number.isNaN(pausaDesdeMs) ? 0 : pausaDesdeMs);

  const diffMs = now.getTime() - pauseStartMs;
  if (diffMs <= 0) return 0;

  return Math.floor(diffMs / DAY_MS);
}

/**
 * Determina si una tienda es candidata a ser considerada inactiva para liberación de enlace (RF-57.2.11):
 * - Catálogo en pausa hace 90 días o más.
 * - Poca actividad: menos de 10 visitas y 0 clics de WhatsApp.
 */
export function isStoreInactiveCandidate(
  store: any,
  config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  now: Date = new Date(),
): boolean {
  if (!store || !store.active) return false;

  const daysInPause = getDaysInPause(store, config, now);
  if (daysInPause < 90) return false;

  const views = store.views || 0;
  const clicks = store.whatsappClicks || 0;
  if (views >= 10 || clicks > 0) return false;

  return true;
}

let cachedConfig: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null };
let cachedConfigAt = 0;
let inFlightConfigPromise: Promise<AppConfigState> | null = null;
const APP_CONFIG_TTL_MS = 60 * 1000;

/**
 * Limpia el caché en memoria de app_config (solo para pruebas).
 */
export function resetAppConfigCacheForTest(): void {
  cachedConfig = { pausaActiva: false, pausaDesde: null, semillaFin: null };
  cachedConfigAt = 0;
  inFlightConfigPromise = null;
}

/**
 * Consulta la configuración global de app_config en Supabase con deduplicación en vuelo y TTL corto.
 */
export async function fetchAppConfig(force: boolean = false): Promise<AppConfigState> {
  if (!force && cachedConfigAt > 0 && Date.now() - cachedConfigAt < APP_CONFIG_TTL_MS) {
    return cachedConfig;
  }
  if (!force && inFlightConfigPromise) {
    return inFlightConfigPromise;
  }

  const promise = (async () => {
    try {
      const { data, error } = await supabase.from("app_config").select("key, value");
      if (!error && data) {
        const config: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null };
        for (const row of data as any[]) {
          if (row.key === "pausa_activa") {
            config.pausaActiva = row.value === true || row.value === "true";
          }
          if (row.key === "pausa_desde") {
            config.pausaDesde = row.value ? String(row.value).replace(/"/g, "") : null;
          }
          if (row.key === "semilla_fin") {
            config.semillaFin = row.value ? String(row.value).replace(/"/g, "") : null;
          }
        }
        cachedConfig = config;
        cachedConfigAt = Date.now();
        return config;
      }
    } catch {
      // Si la tabla aún no existe o hay falla de red, mantiene valor seguro
    }
    return cachedConfig;
  })().finally(() => {
    if (inFlightConfigPromise === promise) {
      inFlightConfigPromise = null;
    }
  });

  inFlightConfigPromise = promise;
  return promise;
}

/**
 * Hook de React para consumir la configuración global de app_config de manera reactiva.
 */
export function useAppConfig(): AppConfigState {
  const [config, setConfig] = useState<AppConfigState>(cachedConfig);

  useEffect(() => {
    let isMounted = true;
    fetchAppConfig().then((cfg) => {
      if (isMounted) {
        setConfig(cfg);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  return config;
}
