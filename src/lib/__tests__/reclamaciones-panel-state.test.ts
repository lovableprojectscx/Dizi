import { describe, it, expect } from "vitest";
import {
  buildMailtoHref,
  buildTelHref,
  formatDiasHabilesBadge,
  formatReclamacionNumber,
  getLimaYear,
  isReclamacionRowDirty,
} from "../reclamaciones-panel-state";

describe("F67 Parte 2 · Libro de Reclamaciones (reclamaciones-panel-state)", () => {
  it("RF-67-R1: getLimaYear y formatReclamacionNumber usan el año real de rec.fecha en hora de Lima (incluyendo 31 dic 23:30 Lima)", () => {
    // 31 dic 2025 23:30 Lima = 1 ene 2026 04:30 UTC -> debe ser 2025 en Lima
    const dec31LimaLate = "2026-01-01T04:30:00.000Z";
    expect(getLimaYear(dec31LimaLate)).toBe(2025);
    expect(formatReclamacionNumber(14, dec31LimaLate)).toBe("N° 0014-2025");

    // También con offset explícito -05:00
    expect(getLimaYear("2025-12-31T23:30:00-05:00")).toBe(2025);
    expect(formatReclamacionNumber(7, "2025-12-31T23:30:00-05:00")).toBe("N° 0007-2025");

    // 1 ene 2026 00:15 Lima = 1 ene 2026 05:15 UTC -> debe ser 2026
    expect(getLimaYear("2026-01-01T05:15:00.000Z")).toBe(2026);
    expect(formatReclamacionNumber(1, "2026-01-01T05:15:00.000Z")).toBe("N° 0001-2026");
  });

  it("RF-67-R2: formatDiasHabilesBadge muestra textos claros en 'días hábiles' sin jerga 'dh'", () => {
    const enPlazo = formatDiasHabilesBadge(3, "pendiente");
    expect(enPlazo).toEqual({ vencido: false, text: "3 de 15 días hábiles" });

    const vencido1 = formatDiasHabilesBadge(16, "en_revision");
    expect(vencido1).toEqual({ vencido: true, text: "Vencido hace 1 día hábil" });

    const vencido5 = formatDiasHabilesBadge(20, "pendiente");
    expect(vencido5).toEqual({ vencido: true, text: "Vencido hace 5 días hábiles" });

    // Resuelto no muestra contador de plazo
    expect(formatDiasHabilesBadge(25, "resuelto")).toBeNull();
  });

  it("RF-67-R3: isReclamacionRowDirty distingue el estado guardado del borrador local", () => {
    expect(isReclamacionRowDirty("pendiente", null, "pendiente", "")).toBe(false);
    expect(isReclamacionRowDirty("pendiente", "  ", "pendiente", "")).toBe(false);
    expect(isReclamacionRowDirty("pendiente", null, "en_revision", "")).toBe(true);
    expect(isReclamacionRowDirty("pendiente", null, "pendiente", "Se coordinó cambio")).toBe(true);
    expect(
      isReclamacionRowDirty("resuelto", "Respuesta enviada", "resuelto", "Respuesta enviada  "),
    ).toBe(false);
  });

  it("RF-67-R4: buildTelHref y buildMailtoHref generan enlaces tocables válidos", () => {
    expect(buildTelHref("+51 900-000-001")).toBe("tel:+51900000001");
    expect(buildMailtoHref("demo@testdizi.com", "N° 0014-2025")).toBe(
      "mailto:demo@testdizi.com?subject=Respuesta%20a%20Hoja%20de%20Reclamaci%C3%B3n%20N%C2%B0%200014-2025",
    );
  });
});
