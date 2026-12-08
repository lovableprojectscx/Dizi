/**
 * @file plan-panel-state.ts
 * @description Lógica pura compartida entre Mi Plan (/admin/plan) e Inicio (/admin/dashboard) en F67:
 * - Conteo de productos visibles y límite efectivo unificado (RF-67.5).
 * - Textos singulares/plurales de vigencia y manejo seguro de fechas vacías.
 * - Mensajes prellenados de WhatsApp para activación/renovación de planes y referidos.
 */

import {
  getStoreAccessState,
  type AppConfigState,
  type StoreAccessState,
} from "@/lib/access-state";
import {
  formatDate,
  getEffectiveProductLimit,
  type Product,
  type Store,
} from "@/lib/types";

/** Texto oficial (Decisión de Jack, 7 dic 2026): pago por Yape o transferencia coordinado por WhatsApp. */
export const PAYMENT_INFO_TEXT =
  "Pagas por Yape o transferencia. Te escribimos por WhatsApp con los datos y activamos tu plan al confirmar el pago. Te ayudamos a configurar tu tienda.";

/** Línea incluida en los planes de pago (reemplaza el bloque "Servicio Opcional Llave en Mano"). */
export const INCLUDED_SETUP_HELP_TEXT = "Te ayudamos a configurar tu tienda";

export interface StoreProductUsage {
  /** Cantidad de productos visibles (`p.visible === true`), igual en Inicio y Mi Plan. */
  used: number;
  /** Límite real de productos (0 si cancelada o en pausa; plan efectivo en el resto). */
  limit: number;
  accessState: StoreAccessState;
  isCancelled: boolean;
  isPaused: boolean;
  showNoActivePlan: boolean;
  isUnlimited: boolean;
  progressPercent: number;
  /** Formato compacto para Inicio: "2/300", "2/20", "2/∞" o "2" cuando no hay plan activo. */
  dashboardValue: string;
  /** Formato explícito para Mi Plan: "2 / 300", "2 / 20", "2 / ∞" o "2 / 0 (en pausa)". */
  planUsageLabel: string;
}

/**
 * Cuenta únicamente los productos visibles de la tienda (misma regla que Inicio y el catálogo público).
 */
export function countVisibleProducts(products: readonly Pick<Product, "visible">[] | null | undefined): number {
  if (!products?.length) return 0;
  return products.filter((p) => p.visible).length;
}

/**
 * Calcula el uso de productos y el límite efectivo de la tienda para Inicio y Mi Plan.
 * Garantiza que ambas pantallas muestren exactamente el mismo conteo y el mismo límite real:
 * - Activo / vence hoy / en gracia: límite del plan contratado (`getEffectiveProductLimit`).
 * - Vencido sin pausa (> 3 días de gracia, `pausaActiva = false`): límite efectivo de Semilla (20).
 * - En pausa o cancelada (`accessState === "pausa"`, `active === false` o `subscriptionStatus === "cancelled"`): límite 0.
 */
export function getStoreProductUsage(
  store: Store,
  appConfig: AppConfigState,
  now: Date = new Date(),
): StoreProductUsage {
  const accessState = getStoreAccessState(store, appConfig, now);
  const isCancelled = store.subscriptionStatus === "cancelled";
  const isPaused = accessState === "pausa" || store.active === false;
  const showNoActivePlan = isCancelled || isPaused;

  const used = countVisibleProducts(store.products);
  const limit = showNoActivePlan ? 0 : getEffectiveProductLimit(store);
  const isUnlimited = limit === Infinity;

  const progressPercent = isUnlimited
    ? 25
    : limit === 0
      ? used > 0
        ? 100
        : 0
      : Math.min(100, (used / limit) * 100);

  const limitStr = isUnlimited ? "∞" : String(limit);
  const dashboardValue = showNoActivePlan ? String(used) : `${used}/${limitStr}`;
  const planUsageLabel = `${used} / ${limitStr}${showNoActivePlan ? " (en pausa)" : ""}`;

  return {
    used,
    limit,
    accessState,
    isCancelled,
    isPaused,
    showNoActivePlan,
    isUnlimited,
    progressPercent,
    dashboardValue,
    planUsageLabel,
  };
}

/**
 * Verifica si una fecha ISO/string es válida antes de formatearla.
 */
function hasValidDate(dateStr: string | null | undefined): dateStr is string {
  if (!dateStr || !dateStr.trim()) return false;
  return !Number.isNaN(new Date(dateStr).getTime());
}

/**
 * Devuelve "1 día restante" o "N días restantes" (vacío si days <= 0 o null).
 */
export function formatRemainingDaysLabel(days: number | null): string {
  if (days === null || days <= 0) return "";
  return days === 1 ? "1 día restante" : `${days} días restantes`;
}

/**
 * Titular para el banner de suscripción próxima a vencer (singular correcto y hoy).
 */
export function formatExpiringSoonHeadline(days: number | null, expiresToday: boolean): string {
  if (expiresToday || days === null || days <= 0) {
    return "Tu suscripción vence hoy";
  }
  return days === 1
    ? "Tu suscripción vence en 1 día"
    : `Tu suscripción vence en ${days} días`;
}

/**
 * Frase de vencimiento sin producir nunca "venció el ." cuando falta `planExpiresAt`.
 */
export function formatPlanExpiredDateSentence(planExpiresAt: string | null | undefined): string {
  if (hasValidDate(planExpiresAt)) {
    return `Tu plan venció el ${formatDate(planExpiresAt)}.`;
  }
  return "Tu plan venció.";
}

/**
 * Frase de próxima fecha de vencimiento sin producir nunca "Vence el ." si falta `planExpiresAt`.
 */
export function formatPlanExpiresOnSentence(planExpiresAt: string | null | undefined): string {
  if (hasValidDate(planExpiresAt)) {
    return `Vence el ${formatDate(planExpiresAt)}.`;
  }
  return "";
}

/**
 * Construye el enlace público del catálogo de la tienda usando el origen actual o el dominio de producción.
 */
export function buildPublicStoreUrl(slug: string, origin?: string): string {
  const base = (origin || "https://dizi.idenza.site").replace(/\/+$/, "");
  return `${base}/t/${slug}`;
}

/**
 * Mensaje prellenado de WhatsApp para activar o cambiar un plan.
 * Incluye plan, periodicidad (Mensual/Anual) y enlace de la tienda, sin datos personales.
 */
export function buildPlanActivationWhatsAppMessage(params: {
  planName: string;
  isAnnual: boolean;
  storeName: string;
  storeUrl: string;
  isLowerPlan?: boolean;
}): string {
  const period = params.isAnnual ? "Anual" : "Mensual";
  const action = params.isLowerPlan ? "cambiar al" : "activar el";
  return `Hola Dizi, quiero ${action} plan ${params.planName} (${period}) para mi tienda "${params.storeName}" (${params.storeUrl}).`;
}

/**
 * Mensaje prellenado de WhatsApp para renovar desde un banner de vencimiento o pausa.
 */
export function buildPlanRenewalWhatsAppMessage(params: {
  storeName: string;
  storeUrl: string;
}): string {
  return `Hola Dizi, quiero renovar mi plan para mi tienda "${params.storeName}" (${params.storeUrl}).`;
}

/**
 * Mensaje prellenado de WhatsApp para el programa de referidos.
 * Alineado con el registro actual (`register.tsx:138, 142`): prueba de 7 días gratis del plan Pro (sin "Regístrate gratis").
 */
export function buildReferralWhatsAppMessage(referralUrl: string): string {
  return `Hola, te recomiendo Dizi para crear el catálogo digital de tu tienda. Es rápido, profesional y te permite recibir pedidos por WhatsApp. Prueba 7 días gratis del plan Pro usando mi enlace y si activas un plan de pago, ¡ambos ganamos 1 mes gratis adicional! 🚀\n\n${referralUrl}`;
}
