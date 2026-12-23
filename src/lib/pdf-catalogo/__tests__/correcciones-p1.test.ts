/**
 * @file correcciones-p1.test.ts
 * @description Pruebas TDD para las correcciones C1–C6 de la Parte 1 de F75.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Product, Store } from "@/lib/types";
import {
  construirDatosPdf,
  contraste,
  crearCatalogoPdf,
  esHex6,
  limpiarTexto,
  textoSobre,
} from "../index";
import { construirPaletaVitrina } from "../estilos/vitrina";
import { descargarFotoBlob } from "../fotos";

function crearProducto(overrides: Partial<Product> & { id: string }): Product {
  return {
    id: overrides.id,
    name: overrides.name ?? `Producto ${overrides.id}`,
    price: overrides.price !== undefined ? overrides.price : 50,
    categoryId: overrides.categoryId ?? "cat-1",
    image:
      overrides.image !== undefined
        ? overrides.image
        : `https://example.test/img/${overrides.id}.webp`,
    cardImageExt: overrides.cardImageExt ?? null,
    description: overrides.description ?? "",
    isOnSale: overrides.isOnSale ?? false,
    originalPrice: overrides.originalPrice ?? null,
    visible: overrides.visible !== undefined ? overrides.visible : true,
    isSample: overrides.isSample ?? false,
    sortOrder: overrides.sortOrder ?? 1,
    tags: [],
    variations: [],
    wholesaleTiers: [],
    createdAt: "2026-12-01T10:00:00.000Z",
  };
}

function crearTienda(overrides: Partial<Store> = {}): Store {
  return {
    id: "store-c",
    slug: "tienda-c",
    name: "Tienda Prueba",
    phone: "51999111222",
    countryCode: "51",
    countryIso: "PE",
    logo: null,
    plan: "pro",
    subscriptionStatus: "active",
    planExpiresAt: "2027-12-31T00:00:00.000Z",
    model: "grid",
    brandColor: "#d81b45",
    niche: "general",
    bannerTagline: "Frase",
    showFeatured: true,
    showDiscountPct: true,
    wholesaleEnabled: false,
    showDiziBranding: true,
    mainSellerActive: true,
    mainSellerName: "Principal",
    sellers: [],
    categories: [{ id: "cat-1", name: "General" }],
    products: [crearProducto({ id: "p1" })],
    ...overrides,
  } as Store;
}

describe("F75 Parte 1 · Correcciones C1–C6", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("C1 · limpiarTexto conserva letras latinas, NFD, letras decorativas NFKC, ½, ´→', •→· y WhatsApp mantiene nombre original", () => {
    expect(limpiarTexto("Häagen-Dazs")).toBe("Häagen-Dazs");
    expect(limpiarTexto("Citroën")).toBe("Citroën");
    expect(limpiarTexto("Moët")).toBe("Moët");
    expect(limpiarTexto("João")).toBe("João");
    expect(limpiarTexto("paño con tía".normalize("NFD"))).toBe("paño con tía");
    expect(limpiarTexto("𝓑𝓮𝓵𝓵𝓪 𝓜𝓸𝓭𝓪")).toBe("Bella Moda");
    expect(limpiarTexto("½ kilo")).toBe("½ kilo");
    expect(limpiarTexto("d´oliva")).toBe("d'oliva");
    expect(limpiarTexto("uno • dos")).toBe("uno · dos");
    expect(limpiarTexto("Ño Ñañitas 🌸 del Perú")).toBe("Ño Ñañitas del Perú");

    // El mensaje de WhatsApp conserva el nombre original del producto (sin #destacado, con emojis)
    const store = crearTienda({
      name: "𝓑𝓮𝓵𝓵𝓪 𝓜𝓸𝓭𝓪",
      products: [crearProducto({ id: "p1", name: "Helado Häagen-Dazs 🍨 #destacado" })],
    });
    const datos = construirDatosPdf(store);
    expect(datos.nombre).toBe("Bella Moda");
    expect(datos.productos[0].nombre).toBe("Helado Häagen-Dazs");
    expect(decodeURIComponent(datos.productos[0].waUrl)).toBe(
      'https://wa.me/51999111222?text=Hola, me interesa el producto "Helado Häagen-Dazs 🍨" del catálogo.',
    );
  });

  it("C2 · Timeout y cancelación cubren la lectura del cuerpo res.blob() y no reintenta 4xx", async () => {
    let calls404 = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("notfound")) {
        calls404++;
        return new Response("not found", { status: 404 });
      }
      // Headers llegan inmediato, pero blob() cuelga para siempre
      return {
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "image/webp" }),
        blob: () =>
          new Promise<Blob>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          }),
      } as unknown as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    // Caso 1: vence el tiempo durante res.blob() → no queda colgado y devuelve null
    const t0 = Date.now();
    const resTimeout = await descargarFotoBlob("https://example.test/hung-timeout.webp", null, {
      timeoutMs: 80,
    });
    expect(resTimeout).toBeNull();
    expect(Date.now() - t0).toBeLessThan(800);

    // Caso 2: cancelación durante res.blob() → termina con AbortError
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 50);
    await expect(
      descargarFotoBlob("https://example.test/hung-abort.webp", null, {
        timeoutMs: 5000,
        signal: ctrl.signal,
      }),
    ).rejects.toThrow();

    // Caso 3: respuesta 404 no se reintenta sobre la misma dirección
    calls404 = 0;
    const res404 = await descargarFotoBlob("https://example.test/notfound.webp", null, {
      timeoutMs: 500,
    });
    expect(res404).toBeNull();
    expect(calls404).toBe(1);
  });

  it("C3 · 3 descargas simultáneas de la misma foto hacen solo 1 petición; si falla se limpia para reintentar", async () => {
    let peticiones = 0;
    let debeFallar = false;

    const fetchMock = vi.fn().mockImplementation(async () => {
      peticiones++;
      await new Promise((r) => setTimeout(r, 30));
      if (debeFallar) {
        return new Response("err", { status: 500 });
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "content-type": "image/webp" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const cache = new Map<string, Blob>();
    const url = "https://example.test/compartida.webp";

    // 3 pedidos en paralelo -> 1 sola descarga
    const [b1, b2, b3] = await Promise.all([
      descargarFotoBlob(url, null, { cache }),
      descargarFotoBlob(url, null, { cache }),
      descargarFotoBlob(url, null, { cache }),
    ]);
    expect(b1).not.toBeNull();
    expect(b2).not.toBeNull();
    expect(b3).not.toBeNull();
    expect(peticiones).toBe(1);

    // Si falla, el siguiente intento vuelve a pedir y logra éxito
    debeFallar = true;
    const urlFail = "https://example.test/reintentable.webp";
    const fallido = await descargarFotoBlob(urlFail, null, { cache });
    expect(fallido).toBeNull();

    debeFallar = false;
    const recuperado = await descargarFotoBlob(urlFail, null, { cache });
    expect(recuperado).not.toBeNull();
  });

  it("C4 · Vendedor de otro país usa su propio código de país (PE en PE, CL en PE, sin código y principal EC)", () => {
    const store = crearTienda({
      phone: "999111222", // sin código de país -> completa con PE (51)
      countryCode: "51",
      countryIso: "PE",
      sellers: [
        { id: "s-cl", name: "Camila Chile", phone: "56912345678", countryIso: "CL", active: true },
        { id: "s-cl-local", name: "Mateo Chile", phone: "961234567", countryIso: "CL", active: true },
      ],
    });
    const datos = construirDatosPdf(store);
    expect(datos.vendedores[0].telefono).toBe("51999111222");
    expect(datos.vendedores[1].telefono).toBe("56912345678");
    expect(datos.vendedores[2].telefono).toBe("56961234567");

    // Principal de Ecuador
    const storeEc = crearTienda({
      phone: "991234567",
      countryCode: "593",
      countryIso: "EC",
    });
    const datosEc = construirDatosPdf(storeEc);
    expect(datosEc.vendedores[0].telefono).toBe("593991234567");
  });

  it("C5 · Todos los 30 colores reales + 4 extremos pasan >= 4.5:1 en toda pareja texto/fondo (incluidos círculos y Ver categorías) y rojo/rosado/naranja fuerte usan texto blanco", () => {
    const colores = [
      "#059669", "#0891b2", "#0d9488", "#0ea5e9", "#10b981", "#18181b", "#1e293b", "#2563eb",
      "#2b4c7e", "#334155", "#4b5c43", "#4f46e5", "#7bc740", "#818cf8", "#8b7365", "#92400e",
      "#b45364", "#bc84ee", "#be185d", "#c06b72", "#d97706", "#dc2626", "#e0229a", "#e11d48",
      "#ea580c", "#ec4899", "#fb923c", "#ff0000", "#ff3333", "#ff823a",
      "#ffffff", "#000000", "#fef08a", "#8c64d2",
    ];

    for (const c of colores) {
      // textoSobre siempre >= 4.5:1 (incluso #8b7365 y #e0229a)
      const sobre = textoSobre(c);
      expect(contraste(sobre, c), `textoSobre(${c})`).toBeGreaterThanOrEqual(4.5);

      const p = construirPaletaVitrina(c);
      for (const hex of Object.values(p)) {
        expect(esHex6(hex), `hex6 en ${c}`).toBe(true);
      }

      // Texto sobre superficie de marca Y sobre ambos círculos decorativos >= 4.5:1
      expect(contraste(p.onBrand, p.brand), `onBrand/brand ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.onBrand, p.circuloClaro), `onBrand/circuloClaro ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.onBrand, p.circuloOscuro), `onBrand/circuloOscuro ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.marcaDiziColor, p.brand), `marcaDizi/brand ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.marcaDiziColor, p.circuloClaro), `marcaDizi/circuloClaro ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.marcaDiziColor, p.circuloOscuro), `marcaDizi/circuloOscuro ${c}`).toBeGreaterThanOrEqual(4.5);

      // Ver categorías y subtexto sobre bg >= 4.5:1
      expect(contraste(p.verCategorias, p.bg), `verCategorias/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sub, p.bg), `sub/bg ${c}`).toBeGreaterThanOrEqual(4.5);

      // Textos sobre tarjeta blanca y botones
      expect(contraste(p.ink, p.card), `ink/card ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.price, p.card), `price/card ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.tagText, p.tag), `tagText/tag ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.pillPortadaText, p.pillPortadaBg), `pill/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.btnCierreText, p.btnCierreBg), `btn/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.placeholderInk, p.placeholderBg), `placeholder ${c}`).toBeGreaterThanOrEqual(4.5);
    }

    // Rojos, rosados y naranjas fuertes deben llevar texto blanco (no negro)
    for (const vivo of ["#ff0000", "#ff3333", "#dc2626", "#e11d48", "#ec4899", "#e0229a", "#ea580c"]) {
      const p = construirPaletaVitrina(vivo);
      expect(p.onBrand, `blanco sobre ${vivo}`).toBe("#ffffff");
    }
  });

  it("C6 · Si falla el logo o una foto de portada distinta, aparece en fotosFallidas sin duplicar productos ya fallidos", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/fonts/pdf/")) {
        return new Response("not found", { status: 404 });
      }
      if (url.includes("logo-roto") || url.includes("portada-rota") || url.includes("prod-roto")) {
        return new Response("err", { status: 404 });
      }
      return new Response("err", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    // Caso A: falla logo + foto de portada custom + producto distinto -> 3 entradas en fotosFallidas
    const storeA = crearTienda({
      logo: "https://example.test/logo-roto.webp",
      products: [crearProducto({ id: "p1", name: "Producto Uno", image: "https://example.test/prod-roto.webp" })],
    });
    const resA = await crearCatalogoPdf(storeA, {
      fotoPortada: "https://example.test/portada-rota.webp",
    });
    const nombresA = resA.fotosFallidas.map((f) => f.nombre);
    expect(nombresA).toContain("Logo de tienda");
    expect(nombresA).toContain("Foto de portada");
    expect(nombresA).toContain("Producto Uno");
    expect(resA.fotosFallidas).toHaveLength(3);

    // Caso B: la portada es la misma URL que p1 -> NO duplica (cuenta una sola vez)
    const storeB = crearTienda({
      logo: "https://example.test/logo-roto.webp",
      products: [crearProducto({ id: "p1", name: "Producto Uno", image: "https://example.test/prod-roto.webp" })],
    });
    const resB = await crearCatalogoPdf(storeB);
    expect(resB.fotosFallidas).toHaveLength(2);
    expect(resB.fotosFallidas.map((f) => f.nombre)).toContain("Logo de tienda");
  });
});
