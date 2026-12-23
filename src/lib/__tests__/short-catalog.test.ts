import { describe, expect, it } from "vitest";
import {
  APPROVED_SHORT_CATALOG_SLUGS,
  SHORT_CATALOG_CUTOFF_ISO,
  getShortCatalogLayout,
  getShortCatalogProductCount,
  getShortCatalogReadablePalette,
  isShortCatalogEnabled,
  productHasRealImage,
  resolveEffectiveSurfaceHex,
  resolveReadableColor,
} from "../short-catalog";
import { getContrastRatio } from "../brand-cover";
import { parseCssColor } from "../short-catalog";

describe("F73-B short-catalog helpers", () => {
  it("lista de slugs aprobados inicia vacía", () => {
    expect(APPROVED_SHORT_CATALOG_SLUGS.size).toBe(0);
    expect(SHORT_CATALOG_CUTOFF_ISO).toBe("2026-12-26T05:00:00.000Z");
  });

  it("isShortCatalogEnabled: sin fecha o anterior al corte => false; posterior => true", () => {
    expect(isShortCatalogEnabled(null)).toBe(false);
    expect(isShortCatalogEnabled({ slug: "tienda-vieja", createdAt: null })).toBe(false);
    expect(isShortCatalogEnabled({ slug: "tienda-vieja", createdAt: "" })).toBe(false);
    expect(
      isShortCatalogEnabled({ slug: "tienda-vieja", createdAt: "2026-12-26T04:59:59.000Z" }),
    ).toBe(false);
    expect(
      isShortCatalogEnabled({ slug: "tienda-nueva", createdAt: "2026-12-26T05:00:00.000Z" }),
    ).toBe(true);
    expect(
      isShortCatalogEnabled({ slug: "tienda-nueva", created_at: "2026-12-27T12:00:00.000Z" }),
    ).toBe(true);
  });

  it("C1: getShortCatalogProductCount usa totalProductsCount si existe; si no, excluye ocultos y muestra", () => {
    expect(
      getShortCatalogProductCount({
        totalProductsCount: 3,
        products: [{ visible: true }, { visible: false }],
      }),
    ).toBe(3);

    expect(
      getShortCatalogProductCount({
        products: [
          { visible: true },
          { visible: false },
          { visible: true, isSample: true },
          { visible: true, is_sample: true },
          { visible: undefined },
        ],
      }),
    ).toBe(2);
  });

  it("RF-73.10: getShortCatalogLayout cubre 1..6 productos, búsqueda, publicidad, overlay, diagonal y sin foto", () => {
    const base = {
      enabled: true,
      designId: "grid",
      totalProductsCount: 1,
      isNarrowing: false,
      hasGridAd: false,
      hasFirstImage: true,
      hasBanner: false,
      aspectRatio: "1/1",
    };

    // 1 producto con foto
    expect(getShortCatalogLayout(base)).toMatchObject({
      isShortActive: true,
      mode: "single-full",
      hideSearch: true,
      hideCarouselAll: true,
      hideCarouselFallback: true,
      useLargeBrandCover: true,
    });

    // 1 producto sin foto => horizontal
    expect(getShortCatalogLayout({ ...base, hasFirstImage: false }).mode).toBe(
      "single-horizontal",
    );

    // 1 producto vertical => portada compacta 96px (useLargeBrandCover false)
    expect(getShortCatalogLayout({ ...base, aspectRatio: "3/4" }).useLargeBrandCover).toBe(false);

    // Perfil no lleva portada grande
    expect(getShortCatalogLayout({ ...base, designId: "perfil" }).useLargeBrandCover).toBe(false);

    // 2 y 4 => default (2 columnas)
    expect(getShortCatalogLayout({ ...base, totalProductsCount: 2 }).mode).toBe("default");
    expect(getShortCatalogLayout({ ...base, totalProductsCount: 4 }).mode).toBe("default");

    // 3 y 5 => último horizontal (salvo arch, overlay y publicidad en Semilla)
    expect(getShortCatalogLayout({ ...base, totalProductsCount: 3 }).mode).toBe("last-horizontal");
    expect(getShortCatalogLayout({ ...base, totalProductsCount: 5 }).mode).toBe("last-horizontal");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 3, designId: "overlay" }).mode,
    ).toBe("last-full");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 5, designId: "overlay" }).mode,
    ).toBe("last-full");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 3, designId: "arch" }).mode,
    ).toBe("last-centered");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 5, designId: "arch" }).mode,
    ).toBe("last-centered");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 3, designId: "arch", hasGridAd: true }).mode,
    ).toBe("default");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 5, designId: "arch", hasGridAd: true }).mode,
    ).toBe("default");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 1, designId: "arch", hasFirstImage: false }).mode,
    ).toBe("single-horizontal");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 2, designId: "arch" }).mode,
    ).toBe("default");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 4, designId: "arch" }).mode,
    ).toBe("default");
    expect(
      getShortCatalogLayout({ ...base, totalProductsCount: 5, hasGridAd: true }).mode,
    ).toBe("default");

    // Diagonal ya es 1 columna
    expect(getShortCatalogLayout({ ...base, designId: "diagonal" }).mode).toBe("default");

    // Búsqueda/categoría con 1 resultado en tienda corta => default (no agranda)
    expect(getShortCatalogLayout({ ...base, isNarrowing: true }).mode).toBe("default");

    // 6 productos => apagado
    expect(getShortCatalogLayout({ ...base, totalProductsCount: 6 })).toMatchObject({
      isShortActive: false,
      mode: "default",
      hideSearch: false,
      hideCarouselAll: false,
      hideCarouselFallback: false,
      useLargeBrandCover: false,
    });
  });

  it("RF-73.8 / C9: colores legibles contra fondo compuesto real (cmtech, #7bc740, emessentials #526f69)", () => {
    // Marca clara sobre blanco
    const lightBrand = resolveReadableColor("#7bc740", "#ffffff", ["#0f172a", "#f8fafc"], 4.5);
    expect(lightBrand).toBe("#0f172a");
    expect(getContrastRatio(parseCssColor(lightBrand)!, parseCssColor("#ffffff")!)).toBeGreaterThanOrEqual(4.5);

    // Marca oscura sobre tarjeta oscura (#1e293b) — cmtech
    const darkOnDark = getShortCatalogReadablePalette({
      brandColor: "#1e293b",
      cardBg: "#1e293b",
      pageBg: "#0f172a",
      textColor: "#f8fafc",
      mutedColor: "#a1a1aa",
      isDark: true,
    });
    expect(
      getContrastRatio(parseCssColor(darkOnDark.readablePrice)!, parseCssColor(darkOnDark.surfaceHex)!),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      getContrastRatio(parseCssColor(darkOnDark.readableBrandOutline)!, parseCssColor(darkOnDark.surfaceHex)!),
    ).toBeGreaterThanOrEqual(3.0);

    // Nature semi-transparente sobre #526f69 — emessentials
    const em = getShortCatalogReadablePalette({
      brandColor: "#0d9488",
      cardBg: "#ffffff",
      pageBg: "#526f69",
      textColor: "#18181b",
      mutedColor: "#71717a",
      isDark: false,
      cardAlpha: 0.12,
    });
    expect(em.surfaceHex).not.toBe("#ffffff");
    expect(getContrastRatio(parseCssColor(em.readablePrice)!, parseCssColor(em.surfaceHex)!)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(parseCssColor(em.readableText)!, parseCssColor(em.surfaceHex)!)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(parseCssColor(em.readableMuted)!, parseCssColor(em.surfaceHex)!)).toBeGreaterThanOrEqual(4.5);

    // resolveEffectiveSurfaceHex con alpha 1 devuelve el cardBg
    expect(resolveEffectiveSurfaceHex("#ffffff", "#526f69", 1)).toBe("#ffffff");
  });

  it("productHasRealImage detecta sin-foto y vacío", () => {
    expect(productHasRealImage(null)).toBe(false);
    expect(productHasRealImage({ image: "" })).toBe(false);
    expect(productHasRealImage({ image: "/images/sin-foto.svg" })).toBe(false);
    expect(productHasRealImage({ image: "/images/demos/boutique-demo/prod_01.webp" })).toBe(true);
  });
});
