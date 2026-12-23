/**
 * @file CatalogPdfExport.test.ts
 * @description Pruebas unitarias de `CatalogPdfExportButton` y utilidades de `PdfCatalogoDialog` (F75 Parte 3).
 *
 * Nota de reemplazo de cobertura anterior:
 * - Las 4 pruebas anteriores de `urlToBase64` fueron reemplazadas por `src/lib/pdf-catalogo/__tests__/fotos.test.ts`
 *   (descarga CDN/Supabase, reintentos, abort, descargas compartidas y recorte en canvas).
 * - La prueba anterior de `generateCatalogPdf` fue reemplazadas por `src/lib/pdf-catalogo/__tests__/datos.test.ts`,
 *   `paginar.test.ts`, `estilos-p2.test.ts`, `arreglos-p3.test.ts` y las pruebas E2E `f75-p1-motor.spec.ts` /
 *   `f75-p2-estilos.spec.ts` / `f75-p3-ventana.spec.ts`.
 */

import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CatalogPdfExportButton } from "../CatalogPdfExport";
import {
  contieneEmojis,
  esErrorCargaModulo,
  esNavegadorInternoSocial,
} from "@/components/admin/PdfCatalogoDialog";
import type { Store } from "@/lib/types";

function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    id: "store-test-1",
    slug: "zz-audit-unit",
    name: "Luna Boutique",
    phone: "51999888777",
    countryIso: "PE",
    plan: "pro",
    planExpiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    active: true,
    createdAt: "2026-11-01T00:00:00Z",
    whatsappClicks: 0,
    categories: [{ id: "cat-1", name: "Vestidos", storeId: "store-test-1" }],
    products: [
      {
        id: "prod-1",
        name: "Vestido Lino",
        price: 120,
        visible: true,
        categoryId: "cat-1",
        image: "https://example.com/vestido.jpg",
      },
    ],
    ...overrides,
  } as Store;
}

describe("CatalogPdfExportButton (F75 Parte 3)", () => {
  it("desactiva el botón y muestra aviso con 0 productos visibles en variante admin (Diseño)", () => {
    const store = makeStore({ products: [] });
    const html = renderToStaticMarkup(
      createElement(CatalogPdfExportButton, { store, variant: "admin" }),
    );

    expect(html).toContain('data-testid="btn-pdf-admin"');
    expect(html).toContain("disabled");
    expect(html).toContain('data-testid="pdf-zero-products-notice"');
    expect(html).toContain("Agrega al menos 1 producto para crear tu PDF");
  });

  it("habilita el botón en variante admin (Diseño) cuando hay productos visibles sin mostrar aviso de 0", () => {
    const store = makeStore();
    const html = renderToStaticMarkup(
      createElement(CatalogPdfExportButton, { store, variant: "admin" }),
    );

    expect(html).toContain('data-testid="btn-pdf-admin"');
    expect(html).not.toContain('data-testid="pdf-zero-products-notice"');
    expect(html).toContain("Descargar PDF");
  });

  it("desactiva btn-pdf en variante compact (Inicio) con 0 productos visibles", () => {
    const store = makeStore({
      products: [
        {
          id: "prod-hidden",
          name: "Oculto",
          price: 10,
          visible: false,
          categoryId: "cat-1",
        } as unknown as Store["products"][number],
      ],
    });
    const html = renderToStaticMarkup(
      createElement(CatalogPdfExportButton, {
        store,
        variant: "compact",
        label: "Catálogo PDF",
      }),
    );

    expect(html).toContain('data-testid="btn-pdf"');
    expect(html).toContain("disabled");
    expect(html).toContain("Catálogo PDF");
  });

  it("V5: excluye productos de ejemplo (isSample) en compact y admin", () => {
    const storeOnlySamples = makeStore({
      products: [
        {
          id: "sample-1",
          name: "Producto Demo",
          price: 50,
          visible: true,
          isSample: true,
          categoryId: "cat-1",
        } as unknown as Store["products"][number],
      ],
    });
    const htmlCompact = renderToStaticMarkup(
      createElement(CatalogPdfExportButton, {
        store: storeOnlySamples,
        variant: "compact",
        label: "Catálogo PDF",
      }),
    );
    expect(htmlCompact).toMatch(/<button[^>]*disabled=""/);

    const htmlAdmin = renderToStaticMarkup(
      createElement(CatalogPdfExportButton, {
        store: storeOnlySamples,
        variant: "admin",
      }),
    );
    expect(htmlAdmin).toMatch(/<button[^>]*disabled=""/);
    expect(htmlAdmin).toContain("Agrega al menos 1 producto para crear tu PDF");
  });

  it("no abre el diálogo al render inicial (carga diferida al tocar el botón)", () => {
    const store = makeStore();
    const html = renderToStaticMarkup(
      createElement(CatalogPdfExportButton, { store, variant: "compact", label: "Catálogo PDF" }),
    );

    expect(html).not.toContain('data-testid="pdf-export-modal"');
    expect(html).toContain('data-testid="btn-pdf"');
  });

  it("mantiene variante catalog desactivada sin productos y habilitada con productos", () => {
    const htmlEmpty = renderToStaticMarkup(
      createElement(CatalogPdfExportButton, { store: makeStore({ products: [] }), variant: "catalog" }),
    );
    expect(htmlEmpty).toMatch(/<button[^>]*disabled=""/);
    expect(htmlEmpty).toContain("PDF");

    const htmlWith = renderToStaticMarkup(
      createElement(CatalogPdfExportButton, { store: makeStore(), variant: "catalog" }),
    );
    expect(htmlWith).not.toMatch(/<button[^>]*disabled=""/);
  });
});

describe("Utilidades de PdfCatalogoDialog", () => {
  it("detecta emojis sin falsos positivos en tildes, eñes ni moneda", () => {
    expect(contieneEmojis("Nueva colección Perú · S/ 89")).toBe(false);
    expect(contieneEmojis("Envíos a todo el país ✨")).toBe(true);
    expect(contieneEmojis("Oferta 🔥")).toBe(true);
  });

  it("detecta navegadores internos de Instagram, Facebook y TikTok", () => {
    expect(
      esNavegadorInternoSocial(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Mobile/15E148 Instagram 310.0",
      ),
    ).toBe(true);
    expect(esNavegadorInternoSocial("Mozilla/5.0 FBAN/FBIOS; FBAV/400.0")).toBe(true);
    expect(esNavegadorInternoSocial("Mozilla/5.0 BytedanceWebview/d8a21c6 TikTok")).toBe(true);
    expect(
      esNavegadorInternoSocial(
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe(false);
  });

  it("detecta errores de carga de chunk tras un deploy nuevo", () => {
    expect(
      esErrorCargaModulo(new TypeError("Failed to fetch dynamically imported module: /assets/x.js")),
    ).toBe(true);
    expect(esErrorCargaModulo(new Error("ChunkLoadError: Loading chunk 12 failed"))).toBe(true);
    expect(esErrorCargaModulo(new Error("Network error"))).toBe(false);
  });
});
