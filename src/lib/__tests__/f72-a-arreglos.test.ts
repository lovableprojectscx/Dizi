import { describe, it, expect } from "vitest";
import {
  resolveEffectiveBloomBannerStyle,
  shouldRemoveMainTopPadding,
} from "../catalog-layout-helpers";

describe("F72 Parte A · Helpers de layout del catálogo", () => {
  it("A5: quita pt-6 SOLO en bloom con banner direct visible, sin BrandCover y sin filtros", () => {
    expect(
      shouldRemoveMainTopPadding({
        layout: "bloom",
        mode: "catalog",
        isNarrowing: false,
        showsBrandCover: false,
        activeBannersCount: 1,
        effectiveBannerStyle: "direct",
      }),
    ).toBe(true);
  });

  it("A5: mantiene pt-6 en bloom cuando bannerStyle es curved o framed", () => {
    expect(
      shouldRemoveMainTopPadding({
        layout: "bloom",
        mode: "catalog",
        isNarrowing: false,
        showsBrandCover: false,
        activeBannersCount: 1,
        effectiveBannerStyle: "curved",
      }),
    ).toBe(false);

    expect(
      shouldRemoveMainTopPadding({
        layout: "bloom",
        mode: "catalog",
        isNarrowing: false,
        showsBrandCover: false,
        activeBannersCount: 1,
        effectiveBannerStyle: "framed",
      }),
    ).toBe(false);
  });

  it("A5: mantiene pt-6 en bloom direct si hay BrandCover, 0 banners, filtros activos o modo bio", () => {
    expect(
      shouldRemoveMainTopPadding({
        layout: "bloom",
        mode: "catalog",
        isNarrowing: false,
        showsBrandCover: true,
        activeBannersCount: 1,
        effectiveBannerStyle: "direct",
      }),
    ).toBe(false);

    expect(
      shouldRemoveMainTopPadding({
        layout: "bloom",
        mode: "catalog",
        isNarrowing: false,
        showsBrandCover: false,
        activeBannersCount: 0,
        effectiveBannerStyle: "direct",
      }),
    ).toBe(false);

    expect(
      shouldRemoveMainTopPadding({
        layout: "bloom",
        mode: "catalog",
        isNarrowing: true,
        showsBrandCover: false,
        activeBannersCount: 1,
        effectiveBannerStyle: "direct",
      }),
    ).toBe(false);

    expect(
      shouldRemoveMainTopPadding({
        layout: "bloom",
        mode: "bio",
        isNarrowing: false,
        showsBrandCover: false,
        activeBannersCount: 1,
        effectiveBannerStyle: "direct",
      }),
    ).toBe(false);
  });

  it("A5: mantiene pt-6 en nature, bite, lookbook y otros diseños", () => {
    for (const layout of ["nature", "bite", "lookbook", "grid", "overlay", "magazine", "arch"]) {
      expect(
        shouldRemoveMainTopPadding({
          layout,
          mode: "catalog",
          isNarrowing: false,
          showsBrandCover: false,
          activeBannersCount: 1,
          effectiveBannerStyle: "direct",
        }),
      ).toBe(false);
    }
  });

  it("A5: resolveEffectiveBloomBannerStyle respeta estiloFijo, estilo_anterior y fallback por rubro", () => {
    expect(
      resolveEffectiveBloomBannerStyle({
        niche: "tech",
        bannerStyle: "direct",
        isTiendaEstiloAnterior: false,
      }),
    ).toBe("direct");

    // bloom_floral tiene estiloFijo.corteBanner = "curved"
    expect(
      resolveEffectiveBloomBannerStyle({
        niche: "floreria",
        bannerStyle: "direct",
        isTiendaEstiloAnterior: false,
        fixedCorteBanner: "curved",
      }),
    ).toBe("curved");

    // tienda con estilo_anterior respeta su bannerStyle guardado
    expect(
      resolveEffectiveBloomBannerStyle({
        niche: "general",
        bannerStyle: "direct",
        isTiendaEstiloAnterior: true,
        fixedCorteBanner: "curved",
      }),
    ).toBe("direct");

    // fallback sin bannerStyle: floreria -> curved, otros -> framed
    expect(
      resolveEffectiveBloomBannerStyle({
        niche: "floreria",
        bannerStyle: null,
        isTiendaEstiloAnterior: false,
      }),
    ).toBe("curved");

    expect(
      resolveEffectiveBloomBannerStyle({
        niche: "general",
        bannerStyle: null,
        isTiendaEstiloAnterior: false,
      }),
    ).toBe("framed");
  });
});
