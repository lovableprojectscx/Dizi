/**
 * @file register-offer.ts
 * @description Única fuente de verdad para los textos de oferta y estado de invitación
 * en las pantallas 1 y 5 del registro (F74: RF-74.2, RF-74.3 y ajustes 1–4).
 */

import { PLANS, type Plan, type PlanId } from "./types";

export const INVALID_INVITE_MESSAGE =
  "Esta invitación ya no es válida. Puedes empezar tu prueba de 7 días gratis igual.";

export const NETWORK_ERROR_INVITE_MESSAGE =
  "No pudimos verificar tu invitación por un problema de conexión. Revisa tu internet y recarga la página.";

export type RegisterInviteState =
  | { status: "none" }
  | { status: "loading" }
  | {
      status: "valid";
      plan: PlanId;
      isTrial: boolean;
      durationText: string;
      customPrice: number | null;
    }
  | { status: "invalid" }
  | { status: "network_error" };

export interface RegisterOfferCopy {
  /** Si debe mostrarse el bloque de oferta debajo de "Continuar" en Pantalla 1 */
  showStep1Offer: boolean;
  /** Título en negrita de la oferta en Pantalla 1 */
  step1Title: string;
  /** Bajada de la oferta en Pantalla 1 */
  step1Body: string;
  /** Texto de la caja superior de Pantalla 5 */
  step5OfferText: string;
  /** Leyenda inferior (hint) de Pantalla 5 */
  step5Hint: string;
  /** Mensaje de invitación inválida/vencida (solo si status === "invalid") */
  invalidInviteMessage: string | null;
  /** Mensaje de error de red verificando invitación (solo si status === "network_error") */
  networkErrorInviteMessage: string | null;
}

export interface GetRegisterOfferCopyParams {
  requestedPlan: PlanId | null;
  inviteState: RegisterInviteState;
  plans?: Record<PlanId, Plan>;
}

/**
 * Formatea la duración legible de una invitación (días o meses).
 */
export function formatInviteDuration(
  durationUnit: "days" | "months" | null,
  durationValue: number | null,
  durationMonths: number,
): string {
  if (durationUnit === "days" && durationValue) {
    return `${durationValue} ${durationValue === 1 ? "día" : "días"}`;
  }
  if (durationUnit === "months" && durationValue) {
    return `${durationValue} ${durationValue === 1 ? "mes" : "meses"}`;
  }
  if (durationMonths && durationMonths > 0) {
    return `${durationMonths} ${durationMonths === 1 ? "mes" : "meses"}`;
  }
  if (durationValue) {
    return `${durationValue} ${durationValue === 1 ? "día" : "días"}`;
  }
  return "15 días";
}

/**
 * Devuelve todos los textos de oferta y pistas para las pantallas 1 y 5 del registro,
 * garantizando coherencia total entre pantallas y sin menciones al antiguo Plan Semilla.
 */
export function getRegisterOfferCopy({
  requestedPlan,
  inviteState,
  plans = PLANS,
}: GetRegisterOfferCopyParams): RegisterOfferCopy {
  // Mientras se consulta ?invite=, no mostrar oferta general ni aviso de vencida (evita parpadeo)
  if (inviteState.status === "loading") {
    return {
      showStep1Offer: false,
      step1Title: "",
      step1Body: "",
      step5OfferText: "Verificando invitación...",
      step5Hint: "Tu catálogo queda listo al instante.",
      invalidInviteMessage: null,
      networkErrorInviteMessage: null,
    };
  }

  // Si falló la red al verificar ?invite=, NO decir que venció ni mostrar oferta contradictoria
  if (inviteState.status === "network_error") {
    return {
      showStep1Offer: false,
      step1Title: "",
      step1Body: "",
      step5OfferText:
        "No pudimos verificar tu invitación por un problema de conexión. Revisa tu internet y recarga la página antes de continuar.",
      step5Hint: "Tu catálogo queda listo al instante.",
      invalidInviteMessage: null,
      networkErrorInviteMessage: NETWORK_ERROR_INVITE_MESSAGE,
    };
  }

  // Invitación válida de un plan vigente (Emprendedor, Pro o Ilimitado).
  // Si por algún dato antiguo viniera plan "semilla", se trata como flujo normal de 7 días.
  if (inviteState.status === "valid" && inviteState.plan !== "semilla") {
    const planName = plans[inviteState.plan]?.name || inviteState.plan.toUpperCase();
    const step5OfferText = inviteState.isTrial
      ? `Se activará tu Plan ${planName} (prueba de ${inviteState.durationText}) gratis al crear tu cuenta.`
      : `Tu catálogo se creará con el Plan ${planName} por ${inviteState.durationText}.`;

    return {
      showStep1Offer: false,
      step1Title: "",
      step1Body: "",
      step5OfferText,
      step5Hint: "Tu catálogo queda listo al instante con el plan de tu invitación.",
      invalidInviteMessage: null,
      networkErrorInviteMessage: null,
    };
  }

  // Flujo normal (sin invitación, invitación vencida/inválida, o invitación histórica de semilla)
  const invalidInviteMessage =
    inviteState.status === "invalid" ? INVALID_INVITE_MESSAGE : null;
  const step1Title = "Prueba 7 días gratis, sin tarjeta";
  const step5Hint = "Tu catálogo queda listo al instante con 7 días de prueba gratis.";

  if (requestedPlan && requestedPlan !== "semilla" && plans[requestedPlan]) {
    const target = plans[requestedPlan];
    const priceStr = target.price.toFixed(2);
    return {
      showStep1Offer: true,
      step1Title,
      step1Body: `No se cobra solo. Después activas el Plan ${target.name} (S/ ${priceStr} al mes) desde Mi Plan.`,
      step5OfferText: `Empiezas con 7 días de Pro gratis, sin tarjeta. Cuando quieras quedarte con el Plan ${target.name} (S/ ${priceStr} al mes), lo activas desde Mi Plan.`,
      step5Hint,
      invalidInviteMessage,
      networkErrorInviteMessage: null,
    };
  }

  const basePrice = plans.emprendedor.price.toFixed(2);
  return {
    showStep1Offer: true,
    step1Title,
    step1Body: `No se cobra solo. Después eliges tu plan desde S/ ${basePrice} al mes.`,
    step5OfferText: `Empiezas con 7 días de Pro gratis, sin tarjeta. Después eliges tu plan desde S/ ${basePrice} al mes (no se cobra solo y no se borra nada).`,
    step5Hint,
    invalidInviteMessage,
    networkErrorInviteMessage: null,
  };
}
