import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  getAutoContrastCoverStyles,
  resolveAutoContrastPalette,
} from "../auto-contrast";
import { buildLogoPalettes } from "../logo-colors";
import { contraste } from "../pdf-catalogo/color";
import { DESIGN_SPECS, type OfficialDesignId } from "../design-catalog";
import type { Store } from "../types";

// Mock mínimo de router para montar PublicCatalog en jsdom sin navegar
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => vi.fn(),
  useSearch: () => ({}),
  useParams: () => ({}),
}));

import { PublicCatalog } from "@/components/public/PublicCatalog";

const THIRTEEN_BRANDS = [
  "#d9a817",
  "#740f1c",
  "#faf8bb",
  "#0771f3",
  "#d877a4",
  "#fc6e06",
  "#ef0a09",
  "#4d1827",
  "#094f37",
  "#05ecf9",
  "#f0d38c",
  "#f5acae",
  "#1f2c4e",
];

function makeStoreForDesign(designId: OfficialDesignId, extra: Partial<Store> = {}): Store {
  return {
    id: `s_test_${designId}`,
    slug: `zz-test-${designId}`,
    name: "Tienda Prueba",
    phone: "51999888777",
    countryCode: "51",
    countryIso: "PE",
    plan: "pro",
    model: designId,
    niche: "ropa",
    brandColor: "#d9a817",
    bgColor: "#ffffff",
    cardBg: "#f8fafc",
    textColor: "#18181b",
    accentColor: "#e2e8f0",
    isDark: false,
    active: true,
    isPublished: true,
    createdAt: "2026-10-01T00:00:00.000Z",
    categories: [{ id: "cat-1", name: "Catálogo", storeId: `s_test_${designId}`, order: 1 }],
    products: [
      {
        id: "prod-1",
        storeId: `s_test_${designId}`,
        categoryId: "cat-1",
        name: "Zapatilla Retro 1",
        price: 80,
        originalPrice: 99,
        isOnSale: true,
        image: "/images/sin-foto.svg",
        visible: true,
        isSample: false,
        description: "Descripción de prueba",
      },
    ],
    ...extra,
  } as Store;
}

const TRACKED_CSS_VARS = [
  "--background",
  "--card",
  "--foreground",
  "--card-foreground",
  "--foreground-muted",
  "--muted-foreground",
  "--muted",
  "--secondary",
  "--border",
  "--primary",
  "--primary-foreground",
  "--price-color",
  "--wa-outline-color",
] as const;

function readRootCssVars(html: string): Record<string, string> {
  const styleMatch = html.match(/style="([^"]*--background[^"]*)"/i);
  const styleAttr = styleMatch ? styleMatch[1] : "";
  const out: Record<string, string> = {};
  for (const name of TRACKED_CSS_VARS) {
    const re = new RegExp(`(?:^|;)\\s*${name.replace(/-/g, "\\-")}\\s*:\\s*([^;"]+)`, "i");
    const m = styleAttr.match(re);
    out[name] = m ? m[1].trim() : "";
  }
  return out;
}

describe("F77 Parte 1 — Contraste automático (13 marcas × 3 opciones)", () => {
  it("Las 13 marcas × Claro / Suave / Oscuro cumplen precio >= 4.5, textos >= 4.5, texto de botón >= 4.5, botón vs tarjeta >= 2.0 y portada >= 4.5", () => {
    for (const brand of THIRTEEN_BRANDS) {
      const { options } = buildLogoPalettes(brand, { niche: "general" });
      expect(options).toHaveLength(3);

      for (const opt of options) {
        const pal = resolveAutoContrastPalette({
          brandColor: opt.brandColor,
          pageBg: opt.bgColor,
          cardBg: opt.cardBg,
          textColor: opt.textColor,
          mutedColor: opt.isDark ? "#a1a1aa" : "#52525b",
          isDark: opt.isDark,
        });

        // Precio >= 4.5 contra tarjeta
        expect(
          contraste(pal.priceColor, pal.surfaceHex),
          `priceColor ${brand} (${opt.id})`,
        ).toBeGreaterThanOrEqual(4.5);

        // Texto principal y secundario >= 4.5 contra tarjeta y fondo
        expect(
          contraste(pal.textColor, pal.surfaceHex),
          `textColor vs card ${brand} (${opt.id})`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contraste(pal.textColor, pal.pageBgHex),
          `textColor vs bg ${brand} (${opt.id})`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contraste(pal.mutedColor, pal.surfaceHex),
          `mutedColor vs card ${brand} (${opt.id})`,
        ).toBeGreaterThanOrEqual(4.5);

        // Texto de botón >= 4.5 sobre botón de marca
        expect(
          contraste(pal.primaryForeground, pal.primary),
          `primaryForeground ${brand} (${opt.id})`,
        ).toBeGreaterThanOrEqual(4.5);

        // Botón contra tarjeta >= 2.0
        expect(
          contraste(pal.primary, pal.surfaceHex),
          `primary vs card ${brand} (${opt.id})`,
        ).toBeGreaterThanOrEqual(2.0);

        // Portada >= 4.5 sobre el color de marca
        const cover = getAutoContrastCoverStyles(brand, "grid", opt.isDark);
        expect(
          contraste(cover.textColor, brand),
          `cover text ${brand} (${opt.id})`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contraste(cover.taglineColor, brand),
          `cover tagline ${brand} (${opt.id})`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("Corrección #3: Giosathi (#d9a817) mantiene su dorado en --primary (2.10 >= 2.0), mientras #740f1c en Oscuro y #faf8bb en Claro se ajustan a >= 2.0", () => {
    const giosathiClaro = resolveAutoContrastPalette({
      brandColor: "#d9a817",
      pageBg: "#ffffff",
      cardBg: "#f8fafc",
      isDark: false,
    });
    expect(giosathiClaro.primary).toBe("#d9a817");
    expect(contraste(giosathiClaro.priceColor, "#f8fafc")).toBeGreaterThanOrEqual(4.5);

    const vinoOscuro = resolveAutoContrastPalette({
      brandColor: "#740f1c",
      pageBg: "#0b0b0e",
      cardBg: "#17171c",
      isDark: true,
    });
    expect(vinoOscuro.primary).not.toBe("#740f1c");
    expect(contraste(vinoOscuro.primary, "#17171c")).toBeGreaterThanOrEqual(2.0);

    const milanceClaro = resolveAutoContrastPalette({
      brandColor: "#faf8bb",
      pageBg: "#ffffff",
      cardBg: "#f8fafc",
      isDark: false,
    });
    expect(milanceClaro.primary).not.toBe("#faf8bb");
    expect(contraste(milanceClaro.primary, "#f8fafc")).toBeGreaterThanOrEqual(2.0);
  });

  it("F77 manda sobre isShortCatalogEnabled cuando ambos son true", () => {
    const store = makeStoreForDesign("grid", {
      createdAt: "2026-12-28T12:00:00.000Z", // isShortCatalogEnabled = true
      brandColor: "#d9a817",
      autoContrast: true,
    });
    const html = renderToStaticMarkup(
      <PublicCatalog store={store} mode="catalog" isMockup={true} />,
    );
    const vars = readRootCssVars(html);
    const expected = resolveAutoContrastPalette({
      brandColor: "#d9a817",
      pageBg: "#ffffff",
      cardBg: "#f8fafc",
      textColor: "#18181b",
      mutedColor: "#52525b",
      isDark: false,
    });
    expect(vars["--price-color"]).toBe(expected.priceColor);
    expect(vars["--primary-foreground"]).toBe(expected.primaryForeground);
  });

  it("Item 5 y 6: placa blanca en logo en Oscuro y texto del cintillo solo cuando auto_contrast === true", () => {
    // 1) PublicCatalog barra superior + cintillo con auto_contrast: true en Oscuro
    const storeDarkAuto = makeStoreForDesign("grid", {
      logo: "/images/sin-foto.svg",
      brandColor: "#d9a817",
      bgColor: "#0b0b0e",
      cardBg: "#17171c",
      textColor: "#f4f4f5",
      isDark: true,
      autoContrast: true,
      promoBarEnabled: true,
      promoBarText: "Envío gratis hoy",
    });
    const htmlDarkAuto = renderToStaticMarkup(
      <PublicCatalog store={storeDarkAuto} mode="catalog" isMockup={true} />,
    );
    expect(htmlDarkAuto).toContain("bg-white p-0.5 rounded-lg");
    expect(htmlDarkAuto).toContain("color:var(--primary-foreground)");

    // 2) Misma tienda con auto_contrast: false → sin placa blanca y cintillo mantiene #ffffff
    const storeDarkLegacy = makeStoreForDesign("grid", {
      logo: "/images/sin-foto.svg",
      brandColor: "#d9a817",
      bgColor: "#0b0b0e",
      cardBg: "#17171c",
      textColor: "#f4f4f5",
      isDark: true,
      autoContrast: false,
      promoBarEnabled: true,
      promoBarText: "Envío gratis hoy",
    });
    const htmlDarkLegacy = renderToStaticMarkup(
      <PublicCatalog store={storeDarkLegacy} mode="catalog" isMockup={true} />,
    );
    expect(htmlDarkLegacy).not.toContain("bg-white p-0.5 rounded-lg");
    expect(htmlDarkLegacy).toContain("color:#ffffff");

    // 3) ProfileHeader con auto_contrast: true en Oscuro → bg-white; false → bg-card
    const perfilDarkAuto = makeStoreForDesign("perfil", {
      logo: "/images/sin-foto.svg",
      brandColor: "#d9a817",
      bgColor: "#0b0b0e",
      cardBg: "#17171c",
      textColor: "#f4f4f5",
      isDark: true,
      autoContrast: true,
    });
    const htmlPerfilAuto = renderToStaticMarkup(
      <PublicCatalog store={perfilDarkAuto} mode="catalog" isMockup={true} />,
    );
    expect(htmlPerfilAuto).toContain('data-testid="profile-logo"><div class="rounded-2xl p-1 shadow-lg border-2 border-background bg-white');

    const perfilDarkLegacy = makeStoreForDesign("perfil", {
      logo: "/images/sin-foto.svg",
      brandColor: "#d9a817",
      bgColor: "#0b0b0e",
      cardBg: "#17171c",
      textColor: "#f4f4f5",
      isDark: true,
      autoContrast: false,
    });
    const htmlPerfilLegacy = renderToStaticMarkup(
      <PublicCatalog store={perfilDarkLegacy} mode="catalog" isMockup={true} />,
    );
    expect(htmlPerfilLegacy).toContain('data-testid="profile-logo"><div class="rounded-2xl p-1 shadow-lg border-2 border-background bg-card');
  });
});

describe("F77 Parte 1 — E5 Nada cambia en los 17 diseños cuando auto_contrast es ausente, null o false", () => {
  const allDesignIds = Object.keys(DESIGN_SPECS) as OfficialDesignId[];

  it("Los 17 diseños oficiales producen variables CSS idénticas con auto_contrast ausente, null y false", () => {
    expect(allDesignIds).toHaveLength(17);

    for (const designId of allDesignIds) {
      const storeUndefined = makeStoreForDesign(designId, {
        autoContrast: undefined,
      });
      const storeNull = makeStoreForDesign(designId, {
        autoContrast: null as any,
        auto_contrast: null as any,
      });
      const storeFalse = makeStoreForDesign(designId, {
        autoContrast: false,
        auto_contrast: false,
      });

      const varsUndefined = readRootCssVars(
        renderToStaticMarkup(
          <PublicCatalog store={storeUndefined} mode="catalog" isMockup={true} />,
        ),
      );
      const varsNull = readRootCssVars(
        renderToStaticMarkup(<PublicCatalog store={storeNull} mode="catalog" isMockup={true} />),
      );
      const varsFalse = readRootCssVars(
        renderToStaticMarkup(<PublicCatalog store={storeFalse} mode="catalog" isMockup={true} />),
      );

      expect(varsNull, `${designId} null vs undefined`).toEqual(varsUndefined);
      expect(varsFalse, `${designId} false vs undefined`).toEqual(varsUndefined);
      // En tienda anterior al 26 dic sin auto_contrast, --price-color NO debe estar seteado
      expect(varsFalse["--price-color"], `${designId} sin --price-color`).toBe("");
    }
  });
});
