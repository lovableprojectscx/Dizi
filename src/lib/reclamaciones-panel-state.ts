/**
 * @file reclamaciones-panel-state.ts
 * @description Helpers puros para la pantalla `/admin/reclamaciones` (F67 Parte 2 · PR 2):
 * - Cálculo del año real del reclamo en zona horaria de Lima (`America/Lima`).
 * - Formato de número correlativo `N° 0014-2025`.
 * - Cálculo y textos legibles en español para el plazo legal de 15 días hábiles (sin jerga "dh").
 * - Detección de cambios sin guardar (estado guardado vs borrador local) y enlaces tocables `tel:`/`mailto:`.
 */

export type ReclamacionEstado = "pendiente" | "en_revision" | "resuelto";

export const LIMA_TIME_ZONE = "America/Lima";
export const LEGAL_DEADLINE_BUSINESS_DAYS = 15;
export const MANUAL_REPLY_NOTICE =
  "Guardar no envía tu respuesta al cliente; respóndele por WhatsApp o correo.";

/**
 * Obtiene el año calendario en hora oficial de Lima (`America/Lima`) a partir de una fecha ISO.
 * Garantiza que un reclamo del 31 dic a las 23:30 Lima (1 ene 04:30 UTC) conserve el año de Lima.
 */
export function getLimaYear(isoDate: string, fallbackNow: Date = new Date()): number {
  const parsed = new Date(isoDate);
  const target = Number.isNaN(parsed.getTime()) ? fallbackNow : parsed;
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: LIMA_TIME_ZONE,
    year: "numeric",
  }).format(target);
  const year = Number.parseInt(formatted, 10);
  return Number.isFinite(year) ? year : target.getFullYear();
}

/**
 * Formatea el número oficial de la hoja de reclamación usando el año de `fechaIso` en hora Lima.
 */
export function formatReclamacionNumber(
  numeroCorrelativo: number,
  fechaIso: string,
  fallbackNow: Date = new Date(),
): string {
  const year = getLimaYear(fechaIso, fallbackNow);
  return `N° ${String(numeroCorrelativo).padStart(4, "0")}-${year}`;
}

/**
 * Formatea una fecha ISO en formato legible peruano (`es-PE`) en zona horaria de Lima.
 */
export function formatReclamacionFechaLima(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleString("es-PE", {
    timeZone: LIMA_TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * Cuenta los días hábiles (lunes a viernes) transcurridos entre `desdeIso` y `now`.
 */
export function diasHabilesTranscurridos(desdeIso: string, now: Date = new Date()): number {
  const d = new Date(desdeIso);
  if (Number.isNaN(d.getTime())) return 0;
  let count = 0;
  while (d < now) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) count++;
  }
  return count;
}

export interface PlazoBadgeInfo {
  vencido: boolean;
  text: string;
}

/**
 * Devuelve la etiqueta legible de días hábiles basada SIEMPRE en el estado guardado en servidor.
 * - Si el estado guardado es `"resuelto"`, devuelve `null`.
 * - Si superó los 15 días hábiles: `"Vencido hace N día(s) hábil(es)"`.
 * - Si sigue dentro del plazo: `"N de 15 días hábiles"`.
 */
export function formatDiasHabilesBadge(
  diasTranscurridos: number,
  savedEstado: ReclamacionEstado,
): PlazoBadgeInfo | null {
  if (savedEstado === "resuelto") return null;

  if (diasTranscurridos > LEGAL_DEADLINE_BUSINESS_DAYS) {
    const overdue = diasTranscurridos - LEGAL_DEADLINE_BUSINESS_DAYS;
    return {
      vencido: true,
      text: `Vencido hace ${overdue} ${overdue === 1 ? "día hábil" : "días hábiles"}`,
    };
  }

  return {
    vencido: false,
    text: `${diasTranscurridos} de ${LEGAL_DEADLINE_BUSINESS_DAYS} días hábiles`,
  };
}

/**
 * Compara el estado guardado con el borrador local de una fila de reclamación.
 */
export function isReclamacionRowDirty(
  savedEstado: ReclamacionEstado,
  savedRespuesta: string | null,
  draftEstado: ReclamacionEstado,
  draftRespuesta: string,
): boolean {
  return draftEstado !== savedEstado || draftRespuesta.trim() !== (savedRespuesta ?? "").trim();
}

/**
 * Construye un enlace `tel:` limpio para tocar desde celular.
 */
export function buildTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  return `tel:${cleaned}`;
}

/**
 * Construye un enlace `mailto:` con asunto prellenado para responder al consumidor.
 */
export function buildMailtoHref(email: string, numeroFmt: string): string {
  const subject = encodeURIComponent(`Respuesta a Hoja de Reclamación ${numeroFmt}`);
  return `mailto:${email.trim()}?subject=${subject}`;
}
