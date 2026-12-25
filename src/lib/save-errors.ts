/**
 * @file save-errors.ts
 * @description Única fuente de verdad para clasificar errores de guardado/carga en el panel
 * y devolver mensajes claros en español (RF-64.1 a RF-64.6, RNF-64.2).
 */

import { getClockSkewState } from "./clock-skew";

export type SaveErrorKind =
  | "clock_skew"
  | "session_expired"
  | "network"
  | "file_too_large"
  | "image_upload"
  | "plan_limit"
  | "conflict"
  | "slug_taken"
  | "slug_rate_limit"
  | "unknown";

export interface ClassifiedSaveError {
  kind: SaveErrorKind;
  message: string;
  requiresLogin: boolean;
}

export const SAVE_ERROR_MESSAGES = {
  clock_skew:
    "La fecha u hora de tu celular o computadora está mal. Activa la hora automática y vuelve a entrar.",
  session_expired: "Tu sesión venció. Vuelve a entrar.",
  network: "Sin conexión. Revisa tu internet e intenta de nuevo.",
  file_too_large: "La imagen es muy pesada. Prueba con una foto más liviana.",
  image_upload: "No se pudo subir la imagen. Intenta de nuevo o prueba con otra foto.",
  unknown: "No se pudo guardar. Intenta de nuevo.",
} as const;

/**
 * Error explícito al subir una imagen a Storage, preservando el error original para clasificación.
 */
export class ImageUploadError extends Error {
  public readonly causeError: unknown;
  public readonly status?: number;
  public readonly code?: string;

  constructor(causeError: unknown, fallbackMessage: string = SAVE_ERROR_MESSAGES.image_upload) {
    super(fallbackMessage);
    this.name = "ImageUploadError";
    this.causeError = causeError;
    const errObj = causeError as any;
    const rawStatus = errObj?.status ?? errObj?.statusCode;
    this.status = typeof rawStatus === "number" ? rawStatus : Number(rawStatus) || undefined;
    this.code = typeof errObj?.code === "string" ? errObj.code : undefined;
  }
}

function extractStatus(err: any): number | undefined {
  if (!err) return undefined;
  const raw =
    err.status ??
    err.statusCode ??
    err?.causeError?.status ??
    err?.causeError?.statusCode;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return undefined;
}

function extractMessage(err: any): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  const parts: string[] = [];
  if (typeof err.message === "string") parts.push(err.message);
  if (typeof err.error === "string") parts.push(err.error);
  if (typeof err.error_description === "string") parts.push(err.error_description);
  if (err.causeError) {
    const nested = extractMessage(err.causeError);
    if (nested) parts.push(nested);
  }
  return parts.join(" | ");
}

/**
 * Determina si un error corresponde a JWT vencido / sesión inválida (401 o Storage 400 InvalidJWT).
 */
export function isAuthOrJwtError(err: unknown): boolean {
  if (!err) return false;
  const e = err as any;
  const status = extractStatus(e);
  const code = String(e?.code || e?.causeError?.code || "").toUpperCase();
  const msg = extractMessage(e);

  if (status === 401 || code === "PGRST301" || code === "401") {
    return true;
  }

  // Storage devuelve 400 con InvalidJWT / exp claim timestamp check failed.
  // No tratar 403 ni "Unauthorized" a secas como sesión vencida.
  if (
    /jwt\s*expired|invalid\s*jwt|exp\s*claim|token.*expired|session.*not\s*found|refresh_token_not_found|invalid_grant|invalid\s*refresh\s*token/i.test(
      msg,
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Determina si el error se debe a falta de conexión o falla de red.
 */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  const e = err as any;
  const status = extractStatus(e);
  if (status === 502 || status === 503 || status === 504 || status === 0) {
    return true;
  }
  const msg = extractMessage(e).toLowerCase();
  const name = String(e?.name || e?.causeError?.name || "");
  if (name === "AbortError") return true;
  if (name === "TypeError" && (msg.includes("fetch") || msg.includes("network") || msg.includes("load"))) {
    return true;
  }
  return (
    msg.includes("failed to fetch") ||
    msg.includes("network error") ||
    msg.includes("networkerror") ||
    msg.includes("err_internet_disconnected") ||
    msg.includes("load failed") ||
    msg.includes("timeout") ||
    msg.includes("econnrefused") ||
    msg.includes("bad gateway") ||
    msg.includes("gateway timeout") ||
    msg.includes("service unavailable")
  );
}

/**
 * Clasifica cualquier error de guardado o carga inicial y devuelve un mensaje claro en español.
 * Nunca expone textos técnicos en inglés.
 */
export function classifySaveError(
  err: unknown,
  options?: { context?: "image" | "store" | "product" | "load"; hasClockSkew?: boolean },
): ClassifiedSaveError {
  const hasSkew = options?.hasClockSkew ?? getClockSkewState().hasSkew;

  if (isNetworkError(err)) {
    return {
      kind: "network",
      message: SAVE_ERROR_MESSAGES.network,
      requiresLogin: false,
    };
  }

  if (isAuthOrJwtError(err)) {
    if (hasSkew) {
      return {
        kind: "clock_skew",
        message: SAVE_ERROR_MESSAGES.clock_skew,
        requiresLogin: true,
      };
    }
    return {
      kind: "session_expired",
      message: SAVE_ERROR_MESSAGES.session_expired,
      requiresLogin: true,
    };
  }

  const e = err as any;
  const status = extractStatus(e);
  const msg = extractMessage(e);

  if (
    status === 413 ||
    /payload too large|entity too large|maximum.*size|file.*too\s*large|exceeded.*size/i.test(msg)
  ) {
    return {
      kind: "file_too_large",
      message: SAVE_ERROR_MESSAGES.file_too_large,
      requiresLogin: false,
    };
  }

  if (e instanceof ImageUploadError || options?.context === "image") {
    return {
      kind: "image_upload",
      message: SAVE_ERROR_MESSAGES.image_upload,
      requiresLogin: false,
    };
  }

  if (/límite de (tu plan|productos)|limite de (tu plan|productos)/i.test(msg)) {
    return {
      kind: "plan_limit",
      message: "Llegaste al límite de productos de tu plan. Oculta alguno o mejora tu plan.",
      requiresLogin: false,
    };
  }

  if (e?.name === "ProductConflictError" || e?.code === "PRODUCT_VERSION_CONFLICT") {
    return {
      kind: "conflict",
      message:
        "Este producto se modificó desde otro dispositivo. Te mostramos la versión actual; revisa y vuelve a guardar.",
      requiresLogin: false,
    };
  }

  if (/slug_demasiados_cambios/i.test(msg)) {
    return {
      kind: "slug_rate_limit",
      message: "Ya cambiaste tu enlace 3 veces hoy. Intenta mañana.",
      requiresLogin: false,
    };
  }

  if (
    /slug_reservado|stores_slug_key|stores_slug_lower_key/i.test(msg) ||
    (options?.context === "store" && String(e?.code || "") === "23505")
  ) {
    return {
      kind: "slug_taken",
      message: "Ese enlace ya no está disponible. Prueba con otro.",
      requiresLogin: false,
    };
  }

  if (/slug_invalido/i.test(msg)) {
    return {
      kind: "unknown",
      message: "El enlace de tu tienda debe tener al menos 3 caracteres (letras, números y guiones).",
      requiresLogin: false,
    };
  }

  return {
    kind: "unknown",
    message: SAVE_ERROR_MESSAGES.unknown,
    requiresLogin: false,
  };
}
