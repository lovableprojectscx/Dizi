import { describe, it, expect } from "vitest";
import { DESIGN_STRUCTURES } from "../design-catalog";
import { PLANS } from "../types";
import {
  ACTIVE_DESIGN_ROWS,
  AYUDA_CHAPTERS,
  AYUDA_QUICK_FAQS,
  EMPRENDEDOR_PRICE_LABEL,
  filterAyudaChapters,
  formatPenPrice,
  normalizeAyudaText,
} from "../ayuda-content";

describe("F67 Parte 2 · PR 3: Centro de Ayuda (ayuda-content)", () => {
  it("RF-67-A1: normalizeAyudaText y filterAyudaChapters filtran sin tildes, con varias palabras y manejan sin resultados", () => {
    expect(normalizeAyudaText("  DISEÑO y Configuración  ")).toBe("diseno y configuracion");

    const byYape = filterAyudaChapters(AYUDA_CHAPTERS, "YAPE");
    expect(byYape.totalMatches).toBeGreaterThanOrEqual(1);
    expect(byYape.chapters.some((c) => c.chapter.id === "plan")).toBe(true);

    const byDiseno = filterAyudaChapters(AYUDA_CHAPTERS, "diseño");
    expect(byDiseno.totalMatches).toBeGreaterThanOrEqual(1);
    expect(byDiseno.chapters.some((c) => c.chapter.id === "diseno")).toBe(true);

    const byVendedor = filterAyudaChapters(AYUDA_CHAPTERS, "vendedor turno");
    expect(byVendedor.totalMatches).toBeGreaterThanOrEqual(1);
    expect(byVendedor.chapters.some((c) => c.chapter.id === "vendedores")).toBe(true);

    const noMatch = filterAyudaChapters(AYUDA_CHAPTERS, "palabrainexistente12345");
    expect(noMatch.totalMatches).toBe(0);
    expect(noMatch.chapters).toHaveLength(0);
  });

  it("RF-67-A2: los diseños mostrados en Ayuda coinciden exactamente con design-catalog.ts (enSelector)", () => {
    const expectedIds = DESIGN_STRUCTURES.filter((d) => d.spec.enSelector).map((d) => d.id);
    const expectedNames = DESIGN_STRUCTURES.filter((d) => d.spec.enSelector).map(
      (d) => d.spec.nombre,
    );

    expect(ACTIVE_DESIGN_ROWS.map((r) => r.id)).toEqual(expectedIds);
    expect(ACTIVE_DESIGN_ROWS.map((r) => r.nombre)).toEqual(expectedNames);
    expect(ACTIVE_DESIGN_ROWS).toHaveLength(10);
  });

  it("RF-67-A3: el precio mostrado en Ayuda se deriva directamente de PLANS.emprendedor.price", () => {
    expect(EMPRENDEDOR_PRICE_LABEL).toBe(formatPenPrice(PLANS.emprendedor.price));
    const planChapter = AYUDA_CHAPTERS.find((c) => c.id === "plan");
    expect(planChapter).toBeDefined();
    const text = planChapter!.items.flatMap((i) => i.paragraphs).join(" ");
    expect(text).toContain(EMPRENDEDOR_PRICE_LABEL);
  });

  it("RF-67-A4: contrato F57.2 intacto y sin contenido obsoleto ni contradictorio", () => {
    const fullText = AYUDA_CHAPTERS.flatMap((c) => [
      c.title,
      c.subtitle,
      ...c.items.flatMap((i) => [
        i.question,
        ...i.paragraphs,
        ...(i.steps ?? []),
        i.tip ?? "",
        i.warn ?? "",
      ]),
    ]).join("\n");

    const lower = fullText.toLowerCase();

    // Contrato F57.2
    expect(fullText).toContain("90 días");
    expect(lower).not.toContain("plan gratuito");
    expect(lower).not.toContain("gratis para siempre");
    expect(fullText).not.toContain("Plan Semilla");

    // Desactualizaciones eliminadas
    expect(lower).not.toContain("productos de ejemplo");
    expect(lower).not.toContain("dark fashion");
    expect(lower).not.toContain("sunset glow");
    expect(lower).not.toContain("llave en mano");
    expect(lower).not.toContain("u subir");
    expect(lower).not.toContain("webp ultraligero");

    // Contenidos nuevos confirmados
    expect(fullText).toContain("nace limpio");
    expect(fullText).toContain("No quiero mostrar el precio");
    expect(fullText).toContain("Yape o transferencia");
    expect(lower).toContain("te ayudamos a configurar tu tienda");
  });

  it("RF-67-A5: existen exactamente 5 dudas frecuentes y todas apuntan a capítulos e ítems reales", () => {
    expect(AYUDA_QUICK_FAQS).toHaveLength(5);
    for (const faq of AYUDA_QUICK_FAQS) {
      const ch = AYUDA_CHAPTERS.find((c) => c.id === faq.chapterId);
      expect(ch).toBeDefined();
      expect(ch!.items.some((i) => i.id === faq.itemId)).toBe(true);
    }
  });
});
