import { describe, expect, it } from "vitest";
import {
  parsePriceInput,
  resolvePriceValue,
  shouldShowPricePreview,
} from "@/lib/price-input";

describe("F56.1 · parsePriceInput (E1, E17)", () => {
  it("acepta vacío y solo espacios como null", () => {
    expect(parsePriceInput("")).toEqual({ ok: true, value: null });
    expect(parsePriceInput("   ")).toEqual({ ok: true, value: null });
  });

  it("interpreta separadores de miles y decimales (RF-56.1.3)", () => {
    expect(parsePriceInput("1,200")).toEqual({ ok: true, value: 1200 });
    expect(parsePriceInput("1.200")).toEqual({ ok: true, value: 1200 });
    expect(parsePriceInput("1,200.50")).toEqual({ ok: true, value: 1200.5 });
    expect(parsePriceInput("1.200,50")).toEqual({ ok: true, value: 1200.5 });
    expect(parsePriceInput("1200,50")).toEqual({ ok: true, value: 1200.5 });
    expect(parsePriceInput("49.90")).toEqual({ ok: true, value: 49.9 });
    expect(parsePriceInput("49,90")).toEqual({ ok: true, value: 49.9 });
    expect(parsePriceInput("35.5")).toEqual({ ok: true, value: 35.5 });
    expect(parsePriceInput("1,200,000")).toEqual({ ok: true, value: 1200000 });
    expect(parsePriceInput("1.200.000")).toEqual({ ok: true, value: 1200000 });
    expect(parsePriceInput(".50")).toEqual({ ok: true, value: 0.5 });
    expect(parsePriceInput(",50")).toEqual({ ok: true, value: 0.5 });
    expect(parsePriceInput("49.")).toEqual({ ok: true, value: 49 });
    expect(parsePriceInput("49,")).toEqual({ ok: true, value: 49 });
    expect(parsePriceInput("49.999")).toEqual({ ok: true, value: 49999 });
  });

  it("tolera prefijo S/ y espacios (E17)", () => {
    expect(parsePriceInput("S/ 1,200")).toEqual({ ok: true, value: 1200 });
    expect(parsePriceInput("s/49,90")).toEqual({ ok: true, value: 49.9 });
    expect(parsePriceInput("  S/  1.200,50  ")).toEqual({ ok: true, value: 1200.5 });
  });

  it("rechaza formatos inválidos o ambiguos (RF-56.1.4)", () => {
    expect(parsePriceInput("0,500").ok).toBe(false);
    expect(parsePriceInput("0.500").ok).toBe(false);
    expect(parsePriceInput(".500").ok).toBe(false);
    expect(parsePriceInput("1,2005").ok).toBe(false);
    expect(parsePriceInput("1.2005").ok).toBe(false);
    expect(parsePriceInput("49.9999").ok).toBe(false);
    expect(parsePriceInput("12abc").ok).toBe(false);
    expect(parsePriceInput("-5").ok).toBe(false);
    expect(parsePriceInput("1.2.3").ok).toBe(false);
    expect(parsePriceInput("1,20,0.50").ok).toBe(false);
    expect(parsePriceInput(".").ok).toBe(false);
    expect(parsePriceInput(",").ok).toBe(false);
  });

  it("muestra vista previa 'Se verá' solo cuando hay miles, coma o prefijo S/ (RF-56.1.6)", () => {
    expect(shouldShowPricePreview("1,200")).toBe(true);
    expect(shouldShowPricePreview("1.200")).toBe(true);
    expect(shouldShowPricePreview("1.200,50")).toBe(true);
    expect(shouldShowPricePreview("1200,50")).toBe(true);
    expect(shouldShowPricePreview("49,90")).toBe(true);
    expect(shouldShowPricePreview("49.999")).toBe(true);
    expect(shouldShowPricePreview("S/ 1,200")).toBe(true);

    expect(shouldShowPricePreview("49.90")).toBe(false);
    expect(shouldShowPricePreview("25")).toBe(false);
    expect(shouldShowPricePreview("1200")).toBe(false);
    expect(shouldShowPricePreview("12abc")).toBe(false);
    expect(shouldShowPricePreview("")).toBe(false);
  });

  it("conserva el número original cuando el campo no se tocó (RF-56.1.8)", () => {
    expect(resolvePriceValue("19.999", false, 19.999)).toEqual({ ok: true, value: 19.999 });
    expect(resolvePriceValue("0.001", false, 0.001)).toEqual({ ok: true, value: 0.001 });
    expect(resolvePriceValue("19.999", true, 19.999)).toEqual({ ok: true, value: 19999 });
  });
});
