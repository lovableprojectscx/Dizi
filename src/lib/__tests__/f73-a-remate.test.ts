import { describe, expect, it } from "vitest";
import { RUBROS, getRubroDefaults } from "@/lib/rubros";
import { buildPreviewStore } from "@/lib/register-preview";
import { getDefaultTagline } from "@/lib/brand-cover";

describe("F73-A Remate #6 · Paridad de los 12 rubros en buildPreviewStore", () => {
  it("los 12 rubros coinciden con getRubroDefaults y valores de tienda nueva real", () => {
    expect(RUBROS.length).toBe(12);

    for (const rubro of RUBROS) {
      const defaults = getRubroDefaults(rubro.id);
      const preview = buildPreviewStore({
        storeName: `Tienda ${rubro.label}`,
        niche: rubro.id,
        phone: "987654321",
        countryCode: "51",
        countryIso: "PE",
      });

      expect(preview.niche).toBe(defaults.rubro.id);
      expect(preview.model).toBe(defaults.model);
      expect(preview.brandColor).toBe(defaults.preset.values.brandColor);
      expect(preview.bgColor).toBe(defaults.preset.values.bgColor);
      expect(preview.cardBg).toBe(defaults.preset.values.cardBg);
      expect(preview.textColor).toBe(defaults.preset.values.textColor);
      expect(preview.accentColor).toBe(defaults.preset.values.accentColor);
      expect(preview.catalogTypography).toBe(defaults.preset.values.typography);
      expect(preview.cardStyle).toBe(defaults.preset.values.cardStyle);
      expect(preview.photoFormat).toBe(defaults.photoFormat);
      expect(preview.bannerTagline).toBe(getDefaultTagline(defaults.rubro.id));
      expect(preview.plan).toBe("pro");
      expect(preview.subscriptionStatus).toBe("trial");
      expect(preview.showFeatured).toBe(true);
      expect(preview.showDiziBranding).toBe(false);
    }
  });
});
