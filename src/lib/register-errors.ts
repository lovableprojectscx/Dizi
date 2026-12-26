/**
 * @file register-errors.ts
 * @description Clasificador puro de errores del registro (RF-74.8, Ajuste 5).
 * Nunca expone `err.message` ni términos técnicos/inglés (como "Supabase") a la clienta.
 */

import { isNetworkError } from "./save-errors";

export const REGISTER_ERROR_MESSAGES = {
  network: "Sin conexión. Revisa tu internet e intenta de nuevo.",
  rateLimit: "Demasiados intentos en poco tiempo. Espera unos minutos e intenta de nuevo.",
  emailAlreadyRegistered: "Este correo ya tiene una cuenta. Inicia sesión con tu contraseña.",
  autoSignInFailed:
    "Tu cuenta se creó, pero no pudimos entrar automáticamente. Inicia sesión con tu correo y contraseña.",
  slugTaken: "No pudimos generar el enlace de tu tienda. Intenta de nuevo en unos segundos.",
  categoryConflict: "No pudimos terminar de crear tu catálogo. Intenta de nuevo.",
  invalidEmail: "Revisa que tu correo electrónico esté bien escrito.",
  weakPassword: "Tu contraseña es muy corta o débil. Prueba con una más larga y segura.",
  generic: "No pudimos crear tu cuenta en este momento. Intenta de nuevo en unos minutos.",
} as const;

function extractRawErrorMessage(err: unknown): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  const e = err as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof e.message === "string") parts.push(e.message);
  if (typeof e.error === "string") parts.push(e.error);
  if (typeof e.error_description === "string") parts.push(e.error_description);
  if (typeof e.code === "string") parts.push(e.code);
  return parts.join(" | ");
}

function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as Record<string, unknown>;
  const raw = e.status ?? e.statusCode;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return undefined;
}

/**
 * Clasifica cualquier error producido durante `handleRegister` en un mensaje claro en español.
 * Nunca devuelve `err.message` crudo.
 */
export function classifyRegisterError(err: unknown): string {
  if (isNetworkError(err)) {
    return REGISTER_ERROR_MESSAGES.network;
  }

  const status = extractStatus(err);
  const raw = extractRawErrorMessage(err);
  const code =
    err && typeof err === "object" && typeof (err as Record<string, unknown>).code === "string"
      ? String((err as Record<string, unknown>).code)
      : "";

  if (
    status === 429 ||
    /rate\s*limit|over_email_send_rate_limit|too\s*many\s*requests/i.test(raw)
  ) {
    return REGISTER_ERROR_MESSAGES.rateLimit;
  }

  if (/stores_slug_key|stores_slug_lower_key|slug_reservado/i.test(raw)) {
    return REGISTER_ERROR_MESSAGES.slugTaken;
  }

  if (/categories_pkey/i.test(raw)) {
    return REGISTER_ERROR_MESSAGES.categoryConflict;
  }

  if (code === "23505") {
    return REGISTER_ERROR_MESSAGES.slugTaken;
  }

  if (
    /EMAIL_ALREADY_REGISTERED|user\s*already\s*registered|already\s*registered|already\s*exists/i.test(
      raw,
    )
  ) {
    return REGISTER_ERROR_MESSAGES.emailAlreadyRegistered;
  }

  if (/AUTO_SIGNIN_FAILED/i.test(raw)) {
    return REGISTER_ERROR_MESSAGES.autoSignInFailed;
  }

  if (/password/i.test(raw)) {
    const minMatch = raw.match(/at\s+least\s+(\d+)\s+character/i);
    if (minMatch) {
      const minChars = Number(minMatch[1]);
      if (Number.isFinite(minChars) && minChars > 0) {
        return `Tu contraseña debe tener al menos ${minChars} caracteres.`;
      }
    }
    return REGISTER_ERROR_MESSAGES.weakPassword;
  }

  if (
    /invalid\s*email|unable\s*to\s*validate\s*email|email.*invalid|invalid\s*format/i.test(raw)
  ) {
    return REGISTER_ERROR_MESSAGES.invalidEmail;
  }

  return REGISTER_ERROR_MESSAGES.generic;
}
