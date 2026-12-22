import { describe, it, expect } from "vitest";
import {
  ALL_MODELS,
  DESIGN_SPECS,
  DESIGN_STRUCTURES,
  resolvePreviewDesignOverride,
  resolveRenderModel,
} from "../design-catalog";

describe("F72-C — Grilla v2 (design-catalog y preview override)", () => {
  it("E1: grid_v2 existe en DESIGN_SPECS, DESIGN_STRUCTURES y ALL_MODELS, pero NO es la primera opción", () => {
    expect(DESIGN_SPECS.grid_v2).toBeDefined();
    expect(DESIGN_SPECS.grid_v2.enSelector).toBe(true);
    expect(DESIGN_SPECS.grid_v2.familia).toBe("estandar");
    expect(DESIGN_SPECS.grid_v2.formatosFoto).toEqual(["square", "portrait", "contain"]);

    expect(DESIGN_STRUCTURES.some((s) => s.id === "grid_v2")).toBe(true);
    expect(resolveRenderModel("grid_v2")).toBe("grid_v2");

    expect(ALL_MODELS[0].id).toBe("grid");
    const idxV2 = ALL_MODELS.findIndex((m) => m.id === "grid_v2");
    expect(idxV2).toBeGreaterThan(0);
  });

  it("E2: ?design=grid_v2 funciona solo fuera de producción", () => {
    expect(resolvePreviewDesignOverride("grid", "?design=grid_v2", "localhost")).toBe("grid_v2");
    expect(resolvePreviewDesignOverride("grid", "?design=grid_v2", "f72-c.dizi-dhx.pages.dev")).toBe(
      "grid_v2",
    );
    expect(resolvePreviewDesignOverride("grid", "?design=other", "f72-c.dizi-dhx.pages.dev")).toBe(
      "grid",
    );
  });

  it("E3: ?design=grid_v2 se ignora completamente en producción", () => {
    expect(resolvePreviewDesignOverride("grid", "?design=grid_v2", "dizi.idenza.site")).toBe("grid");
    expect(resolvePreviewDesignOverride("grid", "?design=grid_v2", "dizicatalogo.com")).toBe("grid");
    expect(resolvePreviewDesignOverride("grid", "?design=grid_v2", "www.dizicatalogo.com")).toBe(
      "grid",
    );
  });
});
