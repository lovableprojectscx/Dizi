import { describe, expect, it } from "vitest";
import type { Store } from "@/lib/types";
import {
  BIO_TYPOGRAPHY_OPTIONS,
  extractLinkBioFormSnapshot,
  formatLinkBioUrl,
  formatNewBioLinkUrl,
  getBioPlatformBadgeLabel,
  getBioPlatformInfo,
  getLinkBioBlockingIssue,
  getMapErrorMessage,
  isLinkBioStateDirty,
} from "@/lib/link-bio-panel-state";

function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    id: "store-bio-1",
    slug: "mi-tienda",
    name: "Mi Tienda",
    phone: "51999888777",
    countryCode: "51",
    countryIso: "PE",
    logo: null,
    plan: "semilla",
    active: true,
    createdAt: "2026-09-01T00:00:00.000Z",
    whatsappClicks: 0,
    bioLinksEnabled: true,
    bioDescription: "Hola mundo",
    quickLinks: [{ label: "Instagram", url: "https://instagram.com/mitienda" }],
    bioTheme: "default",
    bioTypography: "sans",
    bioButtonStyle: "pill-solid",
    showMap: true,
    categories: [],
    products: [],
    ...overrides,
  };
}

describe("link-bio-panel-state (F67 Parte 1 · PR 2)", () => {
  it("RF-67.1: detecta estado limpio y cambios sin guardar reales en snapshot", () => {
    const store = makeStore();
    const baseline = extractLinkBioFormSnapshot(store);

    expect(isLinkBioStateDirty(baseline, baseline)).toBe(false);
    expect(
      isLinkBioStateDirty({ ...baseline, bioDescription: "  Hola mundo  " }, baseline),
    ).toBe(false);
    expect(
      isLinkBioStateDirty({ ...baseline, bioDescription: "Nueva bio" }, baseline),
    ).toBe(true);
    expect(
      isLinkBioStateDirty(
        {
          ...baseline,
          customLinks: [
            ...baseline.customLinks,
            { label: "TikTok", url: "https://tiktok.com/@mitienda" },
          ],
        },
        baseline,
      ),
    ).toBe(true);
    expect(
      isLinkBioStateDirty({ ...baseline, bioTheme: "sunset" }, baseline),
    ).toBe(true);
    expect(
      isLinkBioStateDirty({ ...baseline, showMap: false }, baseline),
    ).toBe(true);
  });

  it("RF-67.1: detecta qué bloquea el guardado (título/URL vacíos o exceso de límite)", () => {
    const store = makeStore({ plan: "semilla" });

    expect(
      getLinkBioBlockingIssue({
        customLinks: [{ label: "Instagram", url: "https://instagram.com/a" }],
        store,
      }),
    ).toBeNull();

    expect(
      getLinkBioBlockingIssue({
        customLinks: [{ label: "   ", url: "https://instagram.com/a" }],
        store,
      }),
    ).toEqual({
      fieldId: "link-bio-item-0",
      message: "Escribe un título para el enlace #1",
      tab: "contenido",
    });

    expect(
      getLinkBioBlockingIssue({
        customLinks: [{ label: "Instagram", url: "  " }],
        store,
      }),
    ).toEqual({
      fieldId: "link-bio-item-0",
      message: "Escribe la dirección del enlace #1",
      tab: "contenido",
    });

    expect(
      getLinkBioBlockingIssue({
        customLinks: [
          { label: "1", url: "https://a.com" },
          { label: "2", url: "https://b.com" },
          { label: "3", url: "https://c.com" },
          { label: "4", url: "https://d.com" },
        ],
        store,
      }),
    ).toEqual({
      fieldId: "link-bio-links-section",
      message: "Tu plan actual permite hasta 3 enlaces",
      tab: "contenido",
    });
  });

  it("RF-67.3: no expone etiquetas técnicas en inglés ni errores crudos del mapa", () => {
    const info = getBioPlatformInfo({ label: "Mi Web", url: "https://miweb.com" });
    expect(getBioPlatformBadgeLabel(info.platform)).toBe("Enlace propio");
    expect(getBioPlatformBadgeLabel("instagram")).toBe("Instagram");

    const fontNames = BIO_TYPOGRAPHY_OPTIONS.map((f) => f.name).join(" ");
    expect(fontNames).not.toMatch(/\b(Inter|Playfair|Quicksand|Outfit|Sans|Serif|Rounded|Modern)\b/i);

    expect(getMapErrorMessage()).not.toContain("Error:");
    expect(formatLinkBioUrl("https://dizi.idenza.site/", "mi-tienda")).toBe(
      "https://dizi.idenza.site/bio/mi-tienda",
    );
    expect(formatNewBioLinkUrl("TikTok", "@tiendademo")).toBe("https://tiktok.com/@tiendademo");
  });
});
