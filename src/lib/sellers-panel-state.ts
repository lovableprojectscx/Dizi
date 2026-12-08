/**
 * @file sellers-panel-state.ts
 * @description Helpers puros para la pantalla `/admin/vendedores` (F67 Parte 2 · PR 1):
 * - Validación estricta del formulario de vendedor usando `validatePhone` (mismo criterio que Configuración).
 * - Detección determinista de cuándo un vendedor es el único activo (para deshabilitar su switch).
 * - Serialización idéntica a la persistida en `stores.sellers` (`jsonb` en producción).
 */

import { getCountry, validatePhone } from "./phone";
import type { Seller, Store } from "./types";

export interface SellerFormInput {
  name: string;
  phone: string;
  countryIso: string;
}

export interface SellerFormErrors {
  name?: string;
  phone?: string;
}

export interface SellerFormValidationResult {
  ok: boolean;
  errors: SellerFormErrors;
  normalized?: {
    name: string;
    phone: string;
    countryIso: string;
  };
}

export interface PersistedSellerRecord {
  id: string;
  name: string;
  phone: string;
  country_iso: string;
  active: boolean;
}

export const ONLY_ACTIVE_SELLER_NOTE = "Debe quedar al menos un vendedor atendiendo";

/**
 * Valida nombre y WhatsApp de un vendedor extra usando `validatePhone` (idéntico a Configuración).
 * Devuelve `normalized.phone` en formato E.164 solo dígitos sin `+` (ej. `51987654321`).
 */
export function validateSellerForm(input: SellerFormInput): SellerFormValidationResult {
  const errors: SellerFormErrors = {};
  const trimmedName = input.name.trim();
  const country = getCountry(input.countryIso);

  if (!trimmedName) {
    errors.name = "Escribe el nombre del vendedor.";
  } else if (trimmedName.length > 40) {
    errors.name = "El nombre no puede superar los 40 caracteres.";
  }

  const phoneValidation = validatePhone(country.iso, input.phone);
  if (!phoneValidation.ok || !phoneValidation.e164Digits) {
    errors.phone =
      phoneValidation.reason === "no_es_celular"
        ? `Debe ser un celular con WhatsApp. Ejemplo: ${country.example}`
        : `Ingresa un celular válido de ${country.name}. Ejemplo: ${country.example}`;
  }

  if (errors.name || errors.phone) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: {},
    normalized: {
      name: trimmedName,
      phone: phoneValidation.e164Digits!,
      countryIso: country.iso,
    },
  };
}

/**
 * Indica si el vendedor principal es el único vendedor activo actualmente.
 * Cuando es `true`, su switch debe deshabilitarse con `ONLY_ACTIVE_SELLER_NOTE`.
 */
export function isMainSellerOnlyActive(
  store: Pick<Store, "mainSellerActive" | "sellers">,
): boolean {
  const isMainActive = store.mainSellerActive !== false;
  if (!isMainActive) return false;
  const activeExtras = (store.sellers || []).filter((s) => s.active && Boolean(s.phone)).length;
  return activeExtras === 0;
}

/**
 * Indica si un vendedor extra específico es el único vendedor activo actualmente
 * (por ejemplo, cuando el principal descansa y solo queda ese vendedor atendiendo).
 */
export function isExtraSellerOnlyActive(
  store: Pick<Store, "mainSellerActive" | "sellers">,
  sellerId: string,
): boolean {
  const isMainActive = store.mainSellerActive !== false;
  if (isMainActive) return false;
  const sellers = store.sellers || [];
  const target = sellers.find((s) => s.id === sellerId);
  if (!target || !target.active) return false;
  const otherActiveExtras = sellers.filter(
    (s) => s.id !== sellerId && s.active && Boolean(s.phone),
  ).length;
  return otherActiveExtras === 0;
}

/**
 * Convierte un `Seller` de memoria al formato exacto guardado en `stores.sellers` (`jsonb`).
 * Claves: `id`, `name`, `phone`, `country_iso`, `active`.
 */
export function toPersistedSellerRecord(seller: Seller): PersistedSellerRecord {
  return {
    id: seller.id,
    name: seller.name,
    phone: seller.phone,
    country_iso: (seller.countryIso || "PE").toUpperCase(),
    active: seller.active ?? true,
  };
}

/**
 * Etiqueta del badge de `PanelHero` en Vendedores.
 */
export function formatSellersHeroBadge(
  isProOrUnlimited: boolean,
  totalActiveCount: number,
  maxTotalSellers: number,
): string {
  if (!isProOrUnlimited) {
    return "Disponible en Pro";
  }
  return `${totalActiveCount} de ${maxTotalSellers} activos`;
}
