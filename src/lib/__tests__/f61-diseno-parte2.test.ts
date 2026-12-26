import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { DESIGN_SPECS } from "@/lib/design-catalog";
import {
  applyThemePresetToDesignState,
  extractDesignFormSnapshot,
  getInitialThemeColorsForStore,
  hasStoreCustomBgColor,
  normalizePhotoFormatForDesign,
  resolveEffectivePanelTheme,
  shouldShowFeaturedNoOffersNotice,
} from "@/lib/design-panel-state";
import { shouldShowBrandCover } from "@/lib/brand-cover";
import type { Store } from "@/lib/types";

describe("F61 — Diseño parte 2 (lógica pura y migración)", () => {
  it("E2 Preset aplicado en un diseño con estilo fijo no cambia letra ni tarjeta guardadas", () => {
    const current = {
      brandColor: "#4f46e5",
      bgColor: "#ffffff",
      textColor: "#1e293b",
      cardBg: "#f8fafc",
      accentColor: "#e0e7ff",
      borderRadius: "12px",
      imgShape: "rounded" as const,
      isDark: false,
      typography: "sans" as const,
      cardStyle: "standard" as const,
    };
    const preset = {
      brandColor: "#be185d",
      bgColor: "#fff5f7",
      textColor: "#831843",
      cardBg: "#ffffff",
      accentColor: "#fbcfe8",
      borderRadius: "24px",
      imgShape: "circle" as const,
      isDark: true,
      typography: "serif" as const,
      cardStyle: "curved" as const,
    };

    // En diseño con estiloFijo (bite / nature): aplica colores + isDark del preset (F78), sin cambiar tipografía ni tarjeta
    const resBite = applyThemePresetToDesignState(current, preset, DESIGN_SPECS.bite);
    expect(resBite.brandColor).toBe("#be185d");
    expect(resBite.bgColor).toBe("#fff5f7");
    expect(resBite.typography).toBe("sans");
    expect(resBite.cardStyle).toBe("standard");
    expect(resBite.isDark).toBe(true);

    // En diseño sin estiloFijo pero sin "tarjeta" en temaEditable (grid): cambia tipografía/oscuro, no tarjeta
    const resGrid = applyThemePresetToDesignState(current, preset, DESIGN_SPECS.grid);
    expect(resGrid.typography).toBe("serif");
    expect(resGrid.cardStyle).toBe("standard");
    expect(resGrid.isDark).toBe(true);

    // En bloom_general (admite tipografia y tarjeta): sí cambia ambos
    const resBloom = applyThemePresetToDesignState(current, preset, DESIGN_SPECS.bloom_general);
    expect(resBloom.typography).toBe("serif");
    expect(resBloom.cardStyle).toBe("curved");
  });

  it("E3 Tienda sin fondo propio elige Diagonal o Bite → usa colores oscuros de fábrica", () => {
    const storeWithoutBg = { bgColor: null } as unknown as Partial<Store>;
    expect(hasStoreCustomBgColor(storeWithoutBg)).toBe(false);

    const lightState = {
      bgColor: "#ffffff",
      textColor: "#1e293b",
      cardBg: "#f8fafc",
      accentColor: "#e0e7ff",
      isDark: false,
    };

    const diag = resolveEffectivePanelTheme(lightState, "diagonal", false, "grid");
    expect(diag.isDark).toBe(true);
    expect(diag.bgColor).toBe("#0d1117");
    expect(diag.cardBg).toBe("#1c2128");

    const bite = resolveEffectivePanelTheme(lightState, "bite", false, "grid");
    expect(bite.isDark).toBe(true);
    expect(bite.bgColor).toBe("#0f172a");

    // Si la tienda YA estaba guardada en Diagonal (caso diazplayplus), NO pisa los colores
    const diagSaved = resolveEffectivePanelTheme(lightState, "diagonal", false, "diagonal");
    expect(diagSaved).toEqual(lightState);

    // Si vuelve a Bloom (no oscuro de fábrica), vuelve a claro sin ensuciar el estado
    const bloom = resolveEffectivePanelTheme(lightState, "bloom_general", false, "grid");
    expect(bloom.isDark).toBe(false);
    expect(bloom.bgColor).toBe("#ffffff");
  });

  it("E4 Tienda con fondo propio elige Diagonal → mantiene su fondo", () => {
    const storeWithBg = { bgColor: "#fffbeb" } as unknown as Partial<Store>;
    expect(hasStoreCustomBgColor(storeWithBg)).toBe(true);

    const customState = {
      bgColor: "#fffbeb",
      textColor: "#451a03",
      cardBg: "#ffffff",
      accentColor: "#fef3c7",
      isDark: false,
    };

    const diag = resolveEffectivePanelTheme(customState, "diagonal", true, "grid");
    expect(diag.bgColor).toBe("#fffbeb");
    expect(diag.isDark).toBe(false);
  });

  it("E6 Foto Completa en Grilla, cambia a Overlay → se normaliza a vacío (null)", () => {
    expect(normalizePhotoFormatForDesign("contain", "grid")).toBe("contain");
    expect(normalizePhotoFormatForDesign("contain", "overlay")).toBeNull();
    expect(normalizePhotoFormatForDesign("contain", "diagonal")).toBeNull();
    expect(normalizePhotoFormatForDesign("contain", "arch")).toBeNull();
    expect(normalizePhotoFormatForDesign("portrait", "overlay")).toBe("portrait");
    expect(normalizePhotoFormatForDesign(null, "grid")).toBeNull();
  });

  it("E7 Destacados encendido y 0 ofertas → aviso visible; con 1 oferta o apagado → no aparece", () => {
    expect(shouldShowFeaturedNoOffersNotice(true, true, 0)).toBe(true);
    expect(shouldShowFeaturedNoOffersNotice(true, true, 1)).toBe(false);
    expect(shouldShowFeaturedNoOffersNotice(true, false, 0)).toBe(false);
    expect(shouldShowFeaturedNoOffersNotice(false, true, 0)).toBe(false);
  });

  it("E8 Columna estilo_anterior: tiendas con estiloAnterior=true no muestran BrandCover; nueva (false) sí", () => {
    expect(shouldShowBrandCover({ slug: "zz-nueva", plan: "semilla", estiloAnterior: false })).toBe(true);
    expect(shouldShowBrandCover({ slug: "zz-nueva", plan: "semilla" })).toBe(true);
    expect(shouldShowBrandCover({ slug: "zz-legada", plan: "semilla", estiloAnterior: true })).toBe(false);
  });

  it("RF-61.5 Migración SQL contiene columna, backfill de las 4 tiendas, protección en trigger y get_public_store", () => {
    const migPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20261203202301_f61_estilo_anterior.sql"
    );
    const sql = fs.readFileSync(migPath, "utf-8");

    expect(sql).toContain("ADD COLUMN IF NOT EXISTS estilo_anterior boolean NOT NULL DEFAULT false");
    expect(sql).toContain("WHERE slug IN ('jhoselynperu', 'onfeet', 'aura-botanicals', 'emessentials')");
    expect(sql).toContain("NEW.estilo_anterior := false;");
    expect(sql).toContain("IF NEW.estilo_anterior IS DISTINCT FROM OLD.estilo_anterior THEN");
    expect(sql).toContain("RAISE EXCEPTION 'columna protegida: estilo_anterior'");
    expect(sql).toContain("'estilo_anterior', COALESCE(store_row.estilo_anterior, false)");
    expect(sql).toContain("ROLLBACK");
  });

  it("E12 Tienda Diagonal con colores vacíos en BD inicia selectores con los colores oscuros reales del diseño", () => {
    const diazStore = {
      id: "st-diaz",
      slug: "zz-audit-f61-diaz",
      name: "Diaz Demo",
      model: "diagonal",
      bgColor: null,
      textColor: null,
      cardBg: null,
      accentColor: null,
      isDark: null,
    } as unknown as Store;

    const initial = getInitialThemeColorsForStore(diazStore, "diagonal");
    expect(initial.bgColor).toBe("#0d1117");
    expect(initial.cardBg).toBe("#1c2128");
    expect(initial.textColor).toBe("#f4f4f5");
    expect(initial.accentColor).toBe("#21262d");
    expect(initial.isDark).toBe(true);

    const snap = extractDesignFormSnapshot(diazStore);
    expect(snap.bgColor).toBe("#0d1117");
    expect(snap.cardBg).toBe("#1c2128");
    expect(snap.textColor).toBe("#f4f4f5");
    expect(snap.accentColor).toBe("#21262d");
    expect(snap.isDark).toBe(true);
  });
});
