import { describe, expect, it } from "vitest";
import { contraste } from "../color";
import { construirPaletaVitrina } from "../estilos/vitrina";
import { truncarLinea } from "../texto";

describe("F75-P3 §1: arreglos A2 y A7 (unitarios TDD)", () => {
  it("A2 · truncarLinea con medidor que incluye espaciado no excede el ancho disponible", () => {
    const anchoBasePorLetra = 7;
    const espaciado = 1.4;
    const medirConEspaciado = (t: string) =>
      t.length * anchoBasePorLetra + espaciado * Math.max(0, t.length - 1);
    const maxAncho = 114;

    const resultado = truncarLinea("VESTIDOS Y ENTERIZOS", maxAncho, 10.5, medirConEspaciado);
    expect(medirConEspaciado(resultado)).toBeLessThanOrEqual(maxAncho);
  });

  it("A7 · botón WhatsApp de Vitrina cumple contraste WCAG >= 4.5:1 con texto blanco", () => {
    const paleta = construirPaletaVitrina("#e11d48");
    expect(contraste(paleta.waText, paleta.wa)).toBeGreaterThanOrEqual(4.5);
  });
});
