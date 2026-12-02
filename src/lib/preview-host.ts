/**
 * @file preview-host.ts
 * @description Detección liviana de hosts productivos vs modo prueba (F53/F58/F59b).
 * Aislada de `register-preview.ts` para que `meta-pixel.ts` no arrastre datos de
 * catálogos demo (`DEMO_STORES`) al bundle inicial de `/t/<tienda>`.
 */

/** Dominios reales donde el registro crea cuentas y tiendas en Supabase. */
export const PRODUCTION_REGISTER_HOSTS = [
  "dizi.idenza.site",
  "www.dizi.idenza.site",
  "dizicatalogo.com",
  "www.dizicatalogo.com",
] as const;

const PRODUCTION_HOST_SET = new Set<string>(PRODUCTION_REGISTER_HOSTS);

/**
 * Indica si el hostname corresponde a un dominio productivo autorizado para crear cuentas reales.
 */
export function isProductionRegisterHost(hostname?: string | null): boolean {
  if (!hostname) return false;
  const normalized = hostname.trim().toLowerCase();
  return PRODUCTION_HOST_SET.has(normalized);
}

/**
 * En cualquier dominio distinto de producción (Preview de Vercel, localhost, etc.)
 * el registro corre siempre en modo prueba sin llamar a signUp, addStore, markInviteUsed ni logFunnelStep.
 */
export function isPreviewTestMode(hostname?: string | null): boolean {
  const host =
    hostname !== undefined
      ? hostname
      : typeof window !== "undefined"
        ? window.location.hostname
        : "";
  return !isProductionRegisterHost(host);
}
