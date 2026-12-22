import { describe, expect, it } from "vitest";
import { parseFirstSessionPrice } from "@/components/admin/FirstSessionPhotoFlow";

describe("F73-A Cierre · parseFirstSessionPrice (A2)", () => {
  it("acepta vacio como null", () => {
    expect(parseFirstSessionPrice("")).toEqual({ ok: true, value: null });
    expect(parseFirstSessionPrice("   ")).toEqual({ ok: true, value: null });
  });

  it("trata un solo punto o coma con 3 cifras y parte entera > 0 como miles", () => {
    expect(parseFirstSessionPrice("1.200")).toEqual({ ok: true, value: 1200 });
    expect(parseFirstSessionPrice("1,200")).toEqual({ ok: true, value: 1200 });
    expect(parseFirstSessionPrice("12,500")).toEqual({ ok: true, value: 12500 });
  });

  it("acepta decimales de 1 o 2 cifras con punto o coma y formato mixto", () => {
    expect(parseFirstSessionPrice("49.90")).toEqual({ ok: true, value: 49.9 });
    expect(parseFirstSessionPrice("1200,50")).toEqual({ ok: true, value: 1200.5 });
    expect(parseFirstSessionPrice("1,200.50")).toEqual({ ok: true, value: 1200.5 });
  });

  it("rechaza 0.500, 0,500, mas de 2 decimales y texto no numerico", () => {
    expect(parseFirstSessionPrice("0.500").ok).toBe(false);
    expect(parseFirstSessionPrice("0,500").ok).toBe(false);
    expect(parseFirstSessionPrice("1,2005").ok).toBe(false);
    expect(parseFirstSessionPrice("1.2005").ok).toBe(false);
    expect(parseFirstSessionPrice("49.9999").ok).toBe(false);
    expect(parseFirstSessionPrice("12abc").ok).toBe(false);
  });

  it("49.999 con un solo punto y 3 cifras se interpreta como miles segun regla A2", () => {
    expect(parseFirstSessionPrice("49.999")).toEqual({ ok: true, value: 49999 });
  });
});
