/**
 * @file libro-reclamaciones.ts
 * @description Validación de los datos legales obligatorios para activar el Libro de Reclamaciones
 * en Configuración (Ley N° 29571 / DS N° 101-2022-PCM).
 */

export interface LibroReclamacionesConfigInput {
  activo: boolean;
  ruc: string;
  razonSocial: string;
  direccion: string;
}

export interface LibroReclamacionesFieldErrors {
  ruc?: string;
  razonSocial?: string;
  direccion?: string;
}

export interface LibroReclamacionesValidationResult {
  ok: boolean;
  errors: LibroReclamacionesFieldErrors;
}

export function validateLibroReclamacionesConfig(
  input: LibroReclamacionesConfigInput,
): LibroReclamacionesValidationResult {
  if (!input.activo) {
    return { ok: true, errors: {} };
  }

  const errors: LibroReclamacionesFieldErrors = {};
  const rucClean = input.ruc.replace(/\D/g, "");
  if (!rucClean) {
    errors.ruc = "Ingresa el RUC de tu empresa (11 dígitos).";
  } else if (rucClean.length !== 11) {
    errors.ruc = "El RUC debe tener exactamente 11 dígitos.";
  }

  if (!input.razonSocial.trim()) {
    errors.razonSocial = "Ingresa la Razón Social o nombre legal.";
  }

  if (!input.direccion.trim()) {
    errors.direccion = "Ingresa la Dirección Fiscal o del establecimiento.";
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
  };
}
