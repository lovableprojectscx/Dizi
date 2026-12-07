/**
 * @file config-panel-state.ts
 * @description Helpers puros para el estado de `/admin/configuracion` (F67 Parte 1):
 * - Snapshot canónico de los campos editables para detección real de `isDirty` y resincronización SWR.
 * - Cálculo determinista del motivo que bloquea el guardado y el campo destino al cual desplazarse.
 * - Formateo del prefijo de dominio real para el enlace de la tienda.
 */

import { getEffectivePlan, type Store } from "./types";
import { validateLibroReclamacionesConfig } from "./libro-reclamaciones";

export type SlugCheckStatus = "idle" | "checking" | "available" | "taken" | "invalid" | "error";

export interface ConfigFormSnapshot {
  name: string;
  phone: string;
  countryIso: string;
  countryCode: string;
  logo: string;
  slug: string;
  priceFilterEnabled: boolean;
  libroReclamacionesActivo: boolean;
  empresaRuc: string;
  empresaRazonSocial: string;
  empresaDireccion: string;
  showDiziBranding: boolean;
  orderLinkEnabled: boolean;
}

export function extractConfigFormSnapshot(store: Store): ConfigFormSnapshot {
  return {
    name: store.name || "",
    phone: store.phone || "",
    countryIso: store.countryIso || "PE",
    countryCode: store.countryCode || "51",
    logo: store.logo ?? "",
    slug: store.slug || "",
    priceFilterEnabled: store.priceFilterEnabled ?? false,
    libroReclamacionesActivo: store.libroReclamacionesActivo ?? false,
    empresaRuc: store.empresaRuc ?? "",
    empresaRazonSocial: store.empresaRazonSocial ?? "",
    empresaDireccion: store.empresaDireccion ?? "",
    showDiziBranding: store.showDiziBranding ?? getEffectivePlan(store) === "semilla",
    orderLinkEnabled: store.orderLinkEnabled ?? false,
  };
}

export function serializeConfigSnapshot(snapshot: ConfigFormSnapshot): string {
  return JSON.stringify({
    ...snapshot,
    name: snapshot.name.trim(),
    empresaRuc: snapshot.empresaRuc.trim(),
    empresaRazonSocial: snapshot.empresaRazonSocial.trim(),
    empresaDireccion: snapshot.empresaDireccion.trim(),
  });
}

export function isConfigStateDirty(
  current: ConfigFormSnapshot,
  baseline: ConfigFormSnapshot | null,
): boolean {
  if (!baseline) return false;
  return serializeConfigSnapshot(current) !== serializeConfigSnapshot(baseline);
}

export interface ConfigBlockingIssue {
  fieldId: string;
  message: string;
}

export interface ConfigBlockingInput {
  name: string;
  phone: string;
  isPhoneValid: boolean;
  slug: string;
  slugStatus: SlugCheckStatus;
  libroActivo: boolean;
  empresaRuc: string;
  empresaRazonSocial: string;
  empresaDireccion: string;
  /** Cuando es true, incluye errores del Libro de Reclamaciones en el aviso del botón. */
  includeLibroErrors?: boolean;
}

/**
 * Devuelve el primer error que impide guardar la configuración (en orden visual de la página),
 * junto con el `id` del campo al cual hacer scroll y enfocar.
 */
export function getConfigBlockingIssue(input: ConfigBlockingInput): ConfigBlockingIssue | null {
  if (input.slugStatus === "checking") {
    return {
      fieldId: "config-slug-field",
      message: "Comprobando si tu enlace está disponible...",
    };
  }
  if (input.slug.length < 3 || input.slugStatus === "invalid") {
    return {
      fieldId: "config-slug-field",
      message: "El enlace de tu tienda debe tener al menos 3 caracteres",
    };
  }
  if (input.slugStatus === "taken") {
    return {
      fieldId: "config-slug-field",
      message: "Ese enlace ya está en uso, elige otro",
    };
  }
  if (input.slugStatus === "error") {
    return {
      fieldId: "config-slug-field",
      message: "No pudimos comprobar el enlace. Vuelve a intentarlo",
    };
  }
  if (!input.name.trim()) {
    return {
      fieldId: "config-name-field",
      message: "Escribe el nombre de tu tienda para guardar",
    };
  }
  if (!input.phone.trim() || !input.isPhoneValid) {
    return {
      fieldId: "config-phone-field",
      message: "Corrige el número de WhatsApp para guardar",
    };
  }

  if (input.libroActivo) {
    const libroValidation = validateLibroReclamacionesConfig({
      activo: input.libroActivo,
      ruc: input.empresaRuc,
      razonSocial: input.empresaRazonSocial,
      direccion: input.empresaDireccion,
    });
    if (!libroValidation.ok && input.includeLibroErrors !== false) {
      if (libroValidation.errors.ruc) {
        return {
          fieldId: "config-ruc-field",
          message: "Completa el RUC (11 dígitos) para activar el Libro de Reclamaciones",
        };
      }
      if (libroValidation.errors.razonSocial) {
        return {
          fieldId: "config-razon-field",
          message: "Completa la Razón Social para activar el Libro de Reclamaciones",
        };
      }
      if (libroValidation.errors.direccion) {
        return {
          fieldId: "config-direccion-field",
          message: "Completa la Dirección Fiscal para activar el Libro de Reclamaciones",
        };
      }
    }
  }

  return null;
}

/**
 * Formatea el prefijo visible del enlace de la tienda a partir de `window.location.origin`
 * sin incluir el esquema `https://` ni barras sobrantes (ej. `dizi.idenza.site/t/`).
 */
export function formatStoreLinkPrefix(origin: string): string {
  const clean = origin.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return `${clean || "dizi.idenza.site"}/t/`;
}
