/**
 * Parser único de montos en soles (F56.1).
 *
 * Reglas:
 * - Vacío / solo espacios -> { ok: true, value: null }
 * - Tolera prefijo "S/" (dictado o pegado) y espacios alrededor.
 * - "1,200" y "1.200" -> 1200 (miles). Excepción: parte entera 0 ("0,500" / "0.500") -> error.
 * - "1,200.50" y "1.200,50" -> 1200.5 (el último separador es el decimal).
 * - "1200,50", "49,90", "49.90", "35.5" -> 1200.5, 49.9, 49.9, 35.5.
 * - "1,200,000" / "1.200.000" -> 1200000.
 * - ".50" / ",50" -> 0.5.
 * - "49." / "49," -> 49.
 * - Rechaza: "0,500", "0.500", "1,2005", "1.2005", "49.9999", "12abc", "-5", "1.2.3".
 * - "49.999" -> 49999 (miles; se muestra "Se verá S/ 49,999.00" antes de guardar).
 */

export type PriceParseResult =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

const INVALID_MSG = "Escribe un precio válido (ej: 49.90 o 1,200.50).";
const MAX_DECIMALS_MSG = "Escribe un precio válido (máximo 2 decimales).";

export function stripPricePrefix(raw: string): string {
  return raw.trim().replace(/^s\/\s*/i, "").trim();
}

export function parsePriceInput(raw: string): PriceParseResult {
  const trimmed = stripPricePrefix(raw);
  if (trimmed === "") return { ok: true, value: null };

  // Rechazar cualquier carácter que no sea dígito, coma o punto
  if (!/^[0-9.,]+$/.test(trimmed)) {
    return { ok: false, error: INVALID_MSG };
  }

  // Rechazar solo separadores sin dígitos
  if (!/[0-9]/.test(trimmed)) {
    return { ok: false, error: INVALID_MSG };
  }

  const hasComma = trimmed.includes(",");
  const hasDot = trimmed.includes(".");
  let normalized = trimmed;

  if (hasComma && hasDot) {
    // Formato mixto: el ÚLTIMO separador es el decimal y el otro es de miles.
    // Ej: "1,200.50" -> miles=",", dec="." | "1.200,50" -> miles=".", dec=","
    const lastComma = trimmed.lastIndexOf(",");
    const lastDot = trimmed.lastIndexOf(".");
    const decSep = lastComma > lastDot ? "," : ".";
    const thouSep = decSep === "," ? "." : ",";

    const decParts = trimmed.split(decSep);
    if (decParts.length !== 2) {
      return { ok: false, error: INVALID_MSG };
    }

    const [intRaw, fracRaw] = decParts;
    if (fracRaw.length > 2) {
      return { ok: false, error: MAX_DECIMALS_MSG };
    }

    const thouGroups = intRaw.split(thouSep);
    // La parte entera debe tener al menos un grupo de miles válido:
    // primer grupo: 1..3 dígitos y > 0; siguientes: exactamente 3 dígitos
    if (
      thouGroups.length < 2 ||
      !/^[1-9][0-9]{0,2}$/.test(thouGroups[0]) ||
      thouGroups.slice(1).some((g) => !/^[0-9]{3}$/.test(g))
    ) {
      return { ok: false, error: INVALID_MSG };
    }

    const intDigits = thouGroups.join("");
    normalized = fracRaw.length === 0 ? intDigits : `${intDigits}.${fracRaw}`;
  } else if (hasComma || hasDot) {
    const sep = hasComma ? "," : ".";
    const parts = trimmed.split(sep);

    if (parts.length > 2) {
      // Múltiples separadores iguales: solo válido como separador de miles (ej: 1,200,000)
      if (
        !/^[1-9][0-9]{0,2}$/.test(parts[0]) ||
        parts.slice(1).some((g) => !/^[0-9]{3}$/.test(g))
      ) {
        return { ok: false, error: INVALID_MSG };
      }
      normalized = parts.join("");
    } else {
      const [intPart, fracPart] = parts;
      if (fracPart.length === 0) {
        // Ej: "49." o "49," -> 49
        if (intPart.length === 0) return { ok: false, error: INVALID_MSG };
        normalized = intPart;
      } else if (fracPart.length === 3) {
        // Exactamente 3 cifras después de un solo separador:
        // - Parte entera > 0 (ej: 1,200 / 1.200 / 49.999) -> miles
        // - Parte entera 0 o vacía (ej: 0,500 / 0.500 / .500) -> error
        if (intPart.length > 0 && Number(intPart) > 0) {
          normalized = `${intPart}${fracPart}`;
        } else {
          return { ok: false, error: MAX_DECIMALS_MSG };
        }
      } else if (fracPart.length > 2) {
        return { ok: false, error: MAX_DECIMALS_MSG };
      } else {
        // 1 o 2 decimales (ej: ".50", "49.90", "49,90", "1200,50", "35.5", "1.2")
        normalized = `${intPart || "0"}.${fracPart}`;
      }
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { ok: false, error: INVALID_MSG };
  }
  return { ok: true, value: parsed };
}

/**
 * Determina si conviene mostrar "Se verá S/ X" bajo el campo (RF-56.1.6):
 * - Solo cuando hay separador de miles o coma (o prefijo "S/").
 * - Con un número simple ("49.90", "25", "1200") no muestra nada para no recargar el formulario.
 */
export function shouldShowPricePreview(raw: string): boolean {
  const cleaned = stripPricePrefix(raw);
  if (cleaned === "") return false;
  const parsed = parsePriceInput(raw);
  if (!parsed.ok || parsed.value === null || parsed.value <= 0) return false;
  const hasComma = cleaned.includes(",");
  const hasThousandsDot = /\.[0-9]{3}(?![0-9])/.test(cleaned);
  const hasCurrencyPrefix = /^s\//i.test(raw.trim());
  return hasComma || hasThousandsDot || hasCurrencyPrefix;
}

/**
 * Resuelve el valor final de un campo de precio respetando RF-56.1.8:
 * si la usuaria no tocó el campo, conserva el número original exacto (ej. 19.999 o 0.001).
 */
export function resolvePriceValue(
  raw: string,
  touched: boolean,
  originalValue: number | null | undefined,
): PriceParseResult {
  if (!touched) {
    return { ok: true, value: originalValue ?? null };
  }
  return parsePriceInput(raw);
}
