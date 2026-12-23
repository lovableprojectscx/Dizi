/**
 * @file pdf-catalogo.test.ts
 * @description Pruebas unitarias Vitest sobre el código real del motor F75 (E1–E22, E24, E26, E29–E31, E43–E47).
 */

import { describe, expect, it } from "vitest";
import type { Category, Product, Store } from "@/lib/types";
import {
  COLOR_RESPALDO,
  construirDatosPdf,
  construirNombreArchivoPdf,
  contraste,
  esHex6,
  formatearLineaMayor,
  formatearPrecioPdf,
  legible,
  limpiarTexto,
  MEDIDAS_VITRINA,
  normalizarHex,
  paginarCatalogo,
  partirLineas,
  sugerirEstiloPorRubro,
} from "../index";
import { construirPaletaVitrina } from "../estilos/vitrina";
import { construirCandidatosFoto } from "../fotos";
import { esFuenteTtfValida } from "../fuentes";

const medirMono = (texto: string, tamano: number) => texto.length * tamano * 0.56;

function crearProducto(overrides: Partial<Product> & { id: string }): Product {
  return {
    id: overrides.id,
    name: overrides.name ?? `Producto ${overrides.id}`,
    price: overrides.price !== undefined ? overrides.price : 50,
    categoryId: overrides.categoryId !== undefined ? overrides.categoryId : "cat-1",
    image:
      overrides.image !== undefined
        ? overrides.image
        : `https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_demo/products/${overrides.id}.webp`,
    cardImageExt: overrides.cardImageExt ?? "webp",
    description: overrides.description ?? "Descripción de prueba",
    isOnSale: overrides.isOnSale ?? false,
    originalPrice: overrides.originalPrice ?? null,
    visible: overrides.visible !== undefined ? overrides.visible : true,
    isSample: overrides.isSample ?? false,
    sortOrder: overrides.sortOrder ?? 10,
    tags: [],
    variations: overrides.variations ?? [],
    wholesaleTiers: overrides.wholesaleTiers ?? [],
    createdAt: overrides.createdAt ?? "2026-12-01T10:00:00.000Z",
  };
}

function crearTienda(overrides: Partial<Store> = {}): Store {
  const categorias: Category[] = overrides.categories ?? [{ id: "cat-1", name: "Flores" }];
  return {
    id: "store-1",
    slug: "bloom-test",
    name: "Bloom Regalos",
    phone: "51999111222",
    countryCode: "51",
    countryIso: "PE",
    logo: null,
    plan: "pro",
    subscriptionStatus: "active",
    planExpiresAt: "2027-12-31T00:00:00.000Z",
    model: "grid",
    brandColor: "#d81b45",
    niche: "regalos",
    bannerTagline: "Regalos y detalles que emocionan",
    bioDescription: "Bio alternativa",
    showFeatured: true,
    showDiscountPct: true,
    wholesaleEnabled: false,
    showDiziBranding: false,
    mainSellerActive: true,
    mainSellerName: "Andrea",
    sellers: [],
    categories: categorias,
    products: overrides.products ?? [crearProducto({ id: "p1" })],
    ...overrides,
  } as Store;
}

describe("F75 · Motor de Catálogo en PDF (lógica pura)", () => {
  it("E1 · 1 producto genera portada, 1 página grande y cierre", () => {
    const store = crearTienda({ products: [crearProducto({ id: "p1" })] });
    const datos = construirDatosPdf(store, {}, new Date("2026-12-23T12:00:00Z"));
    const plan = paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);

    expect(plan.modo).toBe("pocos");
    expect(plan.tieneIndice).toBe(false);
    expect(plan.paginas.map((p) => p.tipo)).toEqual(["portada", "grande", "cierre"]);
  });

  it("E2 · 5 productos en 1 categoría → sin índice y sin páginas vacías (1+3+1)", () => {
    const prods = Array.from({ length: 5 }, (_, i) => crearProducto({ id: `p${i + 1}`, sortOrder: i }));
    const store = crearTienda({ products: prods });
    const datos = construirDatosPdf(store);
    const plan = paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);

    expect(plan.tieneIndice).toBe(false);
    expect(plan.paginas.map((p) => p.tipo)).toEqual(["portada", "grande", "trio", "grande", "cierre"]);
  });

  it("E3 · 6 productos en 5 categorías → el nombre de cada categoría va sobre el producto", () => {
    const cats = Array.from({ length: 5 }, (_, i) => ({ id: `c${i + 1}`, name: `Cat ${i + 1}` }));
    const prods = [
      crearProducto({ id: "p1", categoryId: "c1", sortOrder: 1 }),
      crearProducto({ id: "p2", categoryId: "c2", sortOrder: 2 }),
      crearProducto({ id: "p3", categoryId: "c3", sortOrder: 3 }),
      crearProducto({ id: "p4", categoryId: "c4", sortOrder: 4 }),
      crearProducto({ id: "p5", categoryId: "c5", sortOrder: 5 }),
      crearProducto({ id: "p6", categoryId: "c5", sortOrder: 6 }),
    ];
    const store = crearTienda({ categories: cats, products: prods });
    const datos = construirDatosPdf(store);
    const plan = paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);

    expect(plan.tieneIndice).toBe(false);
    const grandes = plan.paginas.filter((p) => p.tipo === "grande");
    const trios = plan.paginas.filter((p) => p.tipo === "trio");
    expect(grandes.every((g) => g.tipo === "grande" && Boolean(g.etiquetaCategoria))).toBe(true);
    expect(trios.every((t) => t.tipo === "trio" && t.mostrarCategoria)).toBe(true);
  });

  it("E4 · 12 productos → composición pocos; 13 productos → composición muchos", () => {
    const make = (n: number) => {
      const prods = Array.from({ length: n }, (_, i) => crearProducto({ id: `p${i + 1}`, sortOrder: i }));
      const datos = construirDatosPdf(crearTienda({ products: prods }));
      return paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);
    };

    expect(make(12).modo).toBe("pocos");
    expect(make(13).modo).toBe("muchos");
  });

  it("E5 · 13 productos en 2 categorías → sin índice; en 3 categorías → con índice", () => {
    const make = (nCats: number) => {
      const cats = Array.from({ length: nCats }, (_, i) => ({ id: `c${i + 1}`, name: `Cat ${i + 1}` }));
      const prods = Array.from({ length: 13 }, (_, i) =>
        crearProducto({ id: `p${i + 1}`, categoryId: `c${(i % nCats) + 1}`, sortOrder: i }),
      );
      const datos = construirDatosPdf(crearTienda({ categories: cats, products: prods }));
      return paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);
    };

    const p2 = make(2);
    const p3 = make(3);
    expect(p2.tieneIndice).toBe(false);
    expect(p2.paginaIndice).toBeNull();
    expect(p3.tieneIndice).toBe(true);
    expect(p3.paginaIndice).toBe(2);
  });

  it("E6 y E7 · 32 productos en 20 categorías → cada categoría enlaza a la página donde está su título y Ver categorías regresa al índice", () => {
    const cats = Array.from({ length: 20 }, (_, i) => ({ id: `c${i + 1}`, name: `Categoría ${i + 1}` }));
    const prods = Array.from({ length: 32 }, (_, i) =>
      crearProducto({ id: `p${i + 1}`, categoryId: `c${(i % 20) + 1}`, sortOrder: i }),
    );
    const datos = construirDatosPdf(crearTienda({ categories: cats, products: prods }));
    const plan = paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);

    expect(plan.tieneIndice).toBe(true);
    expect(plan.paginaIndice).toBe(2);
    expect(plan.totalPaginasIndice).toBe(2);

    for (const cat of datos.categorias) {
      const numPag = plan.paginaPorCategoria[cat.id];
      expect(numPag).toBeGreaterThanOrEqual(4);
      const pagina = plan.paginas.find((p) => p.numero === numPag);
      expect(pagina).toBeDefined();
      if (pagina?.tipo === "cuadricula") {
        const tieneTitulo = pagina.bloques.some(
          (b) => b.tipo === "titulo" && b.categoria.id === cat.id && !b.sigue,
        );
        expect(tieneTitulo).toBe(true);
      } else if (pagina?.tipo === "grande") {
        expect(pagina.encabezadoCategoria?.id).toBe(cat.id);
      }
    }
  });

  it("E8 · Categoría de 9 productos en modo muchos → el título se repite con 'sigue' y nunca queda solo al final", () => {
    const cats = [
      { id: "c1", name: "Dulces" },
      { id: "c2", name: "Bebidas" },
    ];
    const prods = [
      ...Array.from({ length: 9 }, (_, i) => crearProducto({ id: `d${i}`, categoryId: "c1", sortOrder: i })),
      ...Array.from({ length: 5 }, (_, i) => crearProducto({ id: `b${i}`, categoryId: "c2", sortOrder: 20 + i })),
    ];
    const datos = construirDatosPdf(crearTienda({ categories: cats, products: prods }));
    const plan = paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);

    const paginasCuad = plan.paginas.filter((p) => p.tipo === "cuadricula");
    let vioSigue = false;
    for (const pg of paginasCuad) {
      if (pg.tipo !== "cuadricula") continue;
      // Ningún bloque título puede ser el último bloque de una página
      const ultimo = pg.bloques[pg.bloques.length - 1];
      expect(ultimo.tipo).not.toBe("titulo");
      if (pg.bloques.some((b) => b.tipo === "titulo" && b.categoria.id === "c1" && b.sigue)) {
        vioSigue = true;
      }
    }
    expect(vioSigue).toBe(true);
  });

  it("E9 · Categoría vacía, producto oculto y producto de ejemplo no aparecen", () => {
    const store = crearTienda({
      categories: [
        { id: "c-vacia", name: "Vacía" },
        { id: "c-ok", name: "Activa" },
      ],
      products: [
        crearProducto({ id: "p-ok", categoryId: "c-ok", visible: true, isSample: false }),
        crearProducto({ id: "p-oculto", categoryId: "c-ok", visible: false, isSample: false }),
        crearProducto({ id: "p-ejemplo", categoryId: "c-ok", visible: true, isSample: true }),
      ],
    });
    const datos = construirDatosPdf(store);
    expect(datos.totalProductos).toBe(1);
    expect(datos.productos.map((p) => p.id)).toEqual(["p-ok"]);
    expect(datos.categorias.map((c) => c.id)).toEqual(["c-ok"]);
  });

  it("E10 · Producto con categoría borrada va al final en 'Otros productos'", () => {
    const store = crearTienda({
      categories: [{ id: "c1", name: "Flores" }],
      products: [
        crearProducto({ id: "p1", categoryId: "c1", sortOrder: 1 }),
        crearProducto({ id: "p2", categoryId: "c-borrada", sortOrder: 2 }),
        crearProducto({ id: "p3", categoryId: "", sortOrder: 3 }),
      ],
    });
    const datos = construirDatosPdf(store);
    expect(datos.categorias.map((c) => c.nombre)).toEqual(["Flores", "Otros productos"]);
    expect(datos.categorias[1].productos.map((p) => p.id)).toEqual(["p2", "p3"]);
  });

  it("E11 · Orden de categorías y productos igual al catálogo público (sortOrder ASC, createdAt DESC)", () => {
    const store = crearTienda({
      categories: [
        { id: "c-b", name: "Zapatos" },
        { id: "c-a", name: "Accesorios" },
      ],
      products: [
        crearProducto({ id: "p-viejo", categoryId: "c-b", sortOrder: 2, createdAt: "2026-01-01T00:00:00Z" }),
        crearProducto({ id: "p-nuevo", categoryId: "c-b", sortOrder: 2, createdAt: "2026-12-01T00:00:00Z" }),
        crearProducto({ id: "p-primero", categoryId: "c-b", sortOrder: 1, createdAt: "2025-01-01T00:00:00Z" }),
        crearProducto({ id: "p-acc", categoryId: "c-a", sortOrder: 1 }),
      ],
    });
    const datos = construirDatosPdf(store);
    expect(datos.categorias.map((c) => c.id)).toEqual(["c-b", "c-a"]);
    expect(datos.categorias[0].productos.map((p) => p.id)).toEqual(["p-primero", "p-nuevo", "p-viejo"]);
  });

  it("E12 y E13 · Conserva tildes/eñes/¿¡ y quita emojis sin espacios dobles ni #destacado", () => {
    expect(limpiarTexto("Paño añejo ¿sí?")).toBe("Paño añejo ¿sí?");
    expect(limpiarTexto("Ño Ñañitas 🌸 del Perú")).toBe("Ño Ñañitas del Perú");
    expect(limpiarTexto("Vestido #destacado rojo 🔥🔥  premium")).toBe("Vestido rojo premium");
  });

  it("E14 y E15 · Nombre de 76 letras se ajusta sin exceder ancho y palabra de 30 letras baja de tamaño sin partirse", () => {
    const prod76 = "Vestido midi elegante de lino natural con cinturon tejido a mano edicion oro";
    expect(prod76.length).toBe(76);
    const res76 = partirLineas(prod76, 130, 2, 14, medirMono, 10.5);
    expect(res76.lineas.length).toBeLessThanOrEqual(2);
    for (const l of res76.lineas) {
      expect(medirMono(l, res76.tamano)).toBeLessThanOrEqual(130.01);
    }

    const palabra30 = "Supercalifragilisticoespialido";
    expect(palabra30.length).toBe(30);
    const res30 = partirLineas(palabra30, 220, 2, 22, medirMono, 10.5);
    expect(res30.lineas).toEqual([palabra30]);
    expect(res30.tamano).toBeLessThan(22);
    expect(medirMono(palabra30, res30.tamano)).toBeLessThanOrEqual(220.01);
  });

  it("E16 y E17 · Precios sin .00, con céntimos, miles y 'A consultar'", () => {
    expect(formatearPrecioPdf(49)).toBe("S/ 49");
    expect(formatearPrecioPdf(49.9)).toBe("S/ 49.90");
    expect(formatearPrecioPdf(1200)).toBe("S/ 1,200");
    expect(formatearPrecioPdf(null)).toBe("A consultar");
    expect(formatearPrecioPdf(undefined)).toBe("A consultar");
    expect(formatearPrecioPdf(0)).toBe("A consultar");
  });

  it("E18 · Ofertas con/sin precio original, showDiscountPct on/off y descuento < 5%", () => {
    const storeOn = crearTienda({
      showDiscountPct: true,
      products: [
        crearProducto({ id: "of-25", price: 75, originalPrice: 100, isOnSale: true }),
        crearProducto({ id: "of-sin-orig", price: 80, originalPrice: null, isOnSale: true }),
        crearProducto({ id: "of-3pct", price: 97, originalPrice: 100, isOnSale: true }),
      ],
    });
    const dOn = construirDatosPdf(storeOn);
    expect(dOn.productos[0].etiquetaOferta).toBe("-25%");
    expect(dOn.productos[0].precioOriginalTexto).toBe("S/ 100");
    expect(dOn.productos[1].etiquetaOferta).toBe("Oferta");
    expect(dOn.productos[1].precioOriginalTexto).toBeNull();
    expect(dOn.productos[2].etiquetaOferta).toBe("Oferta");

    const storeOff = crearTienda({
      showDiscountPct: false,
      products: [crearProducto({ id: "of-25", price: 75, originalPrice: 100, isOnSale: true })],
    });
    expect(construirDatosPdf(storeOff).productos[0].etiquetaOferta).toBe("Oferta");
  });

  it("E19 · Precio por mayor activo vs desactivado y fallback compacto 'Mayor desde S/ X'", () => {
    const pMayor = crearProducto({
      id: "pm",
      price: 100,
      wholesaleTiers: [
        { min_qty: 3, price: 82 },
        { min_qty: 12, price: 75 },
      ],
    });
    const dOn = construirDatosPdf(crearTienda({ wholesaleEnabled: true, products: [pMayor] }));
    expect(dOn.productos[0].escalasMayor.map((e) => e.texto)).toEqual(["3+ S/ 82", "12+ S/ 75"]);
    expect(dOn.productos[0].mayorDesdeTexto).toBe("Mayor desde S/ 75");

    // Si cabe, muestra niveles completos; si el ancho es estrecho, cae en "Mayor desde S/ 75"
    expect(formatearLineaMayor(dOn.productos[0].escalasMayor, dOn.productos[0].mayorDesdeTexto, 240, 10.5, medirMono)).toBe(
      "3+ S/ 82 · 12+ S/ 75",
    );
    expect(formatearLineaMayor(dOn.productos[0].escalasMayor, dOn.productos[0].mayorDesdeTexto, 105, 10.5, medirMono)).toBe(
      "Mayor desde S/ 75",
    );

    const dOff = construirDatosPdf(crearTienda({ wholesaleEnabled: false, products: [pMayor] }));
    expect(dOff.productos[0].escalasMayor).toEqual([]);
  });

  it("E20 · Enlace WhatsApp codifica &, #, comillas y eñes", () => {
    const store = crearTienda({
      products: [crearProducto({ id: "p1", name: 'Paño & "Café" #1 ñandú' })],
    });
    const datos = construirDatosPdf(store);
    const url = datos.productos[0].waUrl;
    expect(url.startsWith("https://wa.me/51999111222?text=")).toBe(true);
    const decoded = decodeURIComponent(url.split("?text=")[1]);
    expect(decoded).toBe('Hola, me interesa el producto "Paño & "Café" #1 ñandú" del catálogo.');
  });

  it("E21 · Principal apagado y 1 extra activo → todos los enlaces van al extra saludando por nombre", () => {
    const store = crearTienda({
      plan: "pro",
      mainSellerActive: false,
      sellers: [{ id: "s1", name: "Dianis", phone: "51935555485", countryIso: "PE", active: true }],
    });
    const datos = construirDatosPdf(store);
    expect(datos.vendedores).toHaveLength(1);
    expect(datos.vendedores[0].telefono).toBe("51935555485");
    expect(datos.productos[0].waUrl).toContain("https://wa.me/51935555485?text=");
    expect(decodeURIComponent(datos.productos[0].waUrl)).toContain("Hola Dianis,");
  });

  it("E22 · 3 vendedores activos en Pro → cierre lista 3; en Emprendedor → solo principal", () => {
    const sellers = [
      { id: "s1", name: "Luisa", phone: "51939980472", countryIso: "PE", active: true },
      { id: "s2", name: "Estefany", phone: "51973322450", countryIso: "PE", active: true },
    ];
    const pro = construirDatosPdf(crearTienda({ plan: "pro", sellers }));
    const emp = construirDatosPdf(crearTienda({ plan: "emprendedor", sellers }));

    expect(pro.vendedores).toHaveLength(3);
    expect(emp.vendedores).toHaveLength(1);
    expect(emp.vendedores[0].esPrincipal).toBe(true);
  });

  it("E24 · Marca Dizi respeta showDiziBranding en planes de pago y siempre true en Semilla", () => {
    expect(construirDatosPdf(crearTienda({ plan: "pro", showDiziBranding: false })).mostrarMarcaDizi).toBe(false);
    expect(construirDatosPdf(crearTienda({ plan: "pro", showDiziBranding: true })).mostrarMarcaDizi).toBe(true);
    expect(construirDatosPdf(crearTienda({ plan: "semilla", showDiziBranding: false })).mostrarMarcaDizi).toBe(true);
  });

  it("E26 · Producto sin foto y tienda sin ninguna foto producen DatosPdf válidos sin fallar", () => {
    const store = crearTienda({
      logo: null,
      products: [crearProducto({ id: "p1", image: "" }), crearProducto({ id: "p2", image: null as unknown as string })],
    });
    const datos = construirDatosPdf(store);
    expect(datos.fotoPortada).toBeNull();
    expect(datos.productos.every((p) => p.imagen === null)).toBe(true);
  });

  it("E29 · Blanco, negro, amarillo claro y #ff0000 cumplen contraste >= 4.5:1 en toda la paleta Vitrina", () => {
    for (const color of ["#ffffff", "#000000", "#fef08a", "#ff0000"]) {
      const p = construirPaletaVitrina(color);
      for (const hex of Object.values(p)) {
        expect(esHex6(hex)).toBe(true);
      }
      expect(contraste(p.onBrand, p.brand)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.ink, p.card)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sub, p.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.price, p.card)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.tagText, p.tag)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.pillPortadaText, p.pillPortadaBg)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.btnCierreText, p.btnCierreBg)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.placeholderInk, p.placeholderBg)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.marcaDiziColor, p.brand)).toBeGreaterThanOrEqual(4.5);
      expect(contraste(legible(color, "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("E30 · Color vacío o inválido usa respaldo #4f46e5", () => {
    expect(normalizarHex(null)).toBe(COLOR_RESPALDO);
    expect(normalizarHex("")).toBe(COLOR_RESPALDO);
    expect(normalizarHex("#ffffffcc")).toBe(COLOR_RESPALDO);
    expect(normalizarHex("rojo")).toBe(COLOR_RESPALDO);
    expect(normalizarHex("#abc")).toBe("#aabbcc");
  });

  it("E31 · Sugiere el estilo correcto para cada rubro de RF-75.3, los 4 antiguos y vacío", () => {
    expect(sugerirEstiloPorRubro("ropa")).toBe("revista");
    expect(sugerirEstiloPorRubro("calzado")).toBe("bloques");
    expect(sugerirEstiloPorRubro("tech")).toBe("bloques");
    expect(sugerirEstiloPorRubro("tecnologia")).toBe("bloques");
    expect(sugerirEstiloPorRubro("floreria")).toBe("arco");
    expect(sugerirEstiloPorRubro("belleza")).toBe("arco");
    expect(sugerirEstiloPorRubro("cosmetica")).toBe("arco");
    expect(sugerirEstiloPorRubro("bisuteria")).toBe("arco");
    expect(sugerirEstiloPorRubro("accesorios")).toBe("arco");
    expect(sugerirEstiloPorRubro("pasteleria")).toBe("postal");
    expect(sugerirEstiloPorRubro("regalos")).toBe("postal");
    expect(sugerirEstiloPorRubro("comida")).toBe("vitrina");
    expect(sugerirEstiloPorRubro("hamburgueseria")).toBe("vitrina");
    expect(sugerirEstiloPorRubro("hogar")).toBe("vitrina");
    expect(sugerirEstiloPorRubro("servicios")).toBe("vitrina");
    expect(sugerirEstiloPorRubro("general")).toBe("vitrina");
    expect(sugerirEstiloPorRubro("")).toBe("vitrina");
    expect(sugerirEstiloPorRubro(null)).toBe("vitrina");
  });

  it("E43 · Emprendedor con 150 productos visibles → el PDF trae los mismos 100 del catálogo público", () => {
    const prods = Array.from({ length: 150 }, (_, i) => crearProducto({ id: `p${i + 1}`, sortOrder: i }));
    const datos = construirDatosPdf(crearTienda({ plan: "emprendedor", products: prods }));
    expect(datos.totalProductos).toBe(100);
    expect(datos.productos[0].id).toBe("p1");
    expect(datos.productos[99].id).toBe("p100");
  });

  it("E44 · Pro vencido hace más de 3 días con por mayor y vendedores extra → datos.ts no entrega ninguno", () => {
    const vencida = crearTienda({
      plan: "pro",
      subscriptionStatus: "active",
      planExpiresAt: "2026-01-01T00:00:00.000Z", // vencida > 3 días
      wholesaleEnabled: true,
      mainSellerActive: false,
      sellers: [{ id: "s1", name: "Luisa", phone: "51939980472", countryIso: "PE", active: true }],
      products: [
        crearProducto({
          id: "pm",
          price: 100,
          wholesaleTiers: [{ min_qty: 3, price: 80 }],
        }),
      ],
    });
    const datos = construirDatosPdf(vencida);
    expect(datos.productos[0].escalasMayor).toEqual([]);
    expect(datos.vendedores).toHaveLength(1);
    expect(datos.vendedores[0].esPrincipal).toBe(true);
    expect(datos.vendedores[0].telefono).toBe("51999111222");
  });

  it("E45 · Principal apagado y 2 extras activos → productos van al primer extra; cierre lista los dos", () => {
    const store = crearTienda({
      plan: "pro",
      mainSellerActive: false,
      sellers: [
        { id: "s1", name: "Dianis", phone: "51935555485", countryIso: "PE", active: true },
        { id: "s2", name: "Luisa", phone: "51939980472", countryIso: "PE", active: true },
      ],
    });
    const datos = construirDatosPdf(store);
    expect(datos.vendedores.map((v) => v.nombre)).toEqual(["Dianis", "Luisa"]);
    expect(datos.productos[0].waUrl).toContain("https://wa.me/51935555485?text=");
    expect(datos.productos[0].waUrl).not.toContain("51999111222");
  });

  it("E46 · 13 productos en 1 categoría → el último no queda solo y pequeño: sale en página grande", () => {
    const prods = Array.from({ length: 13 }, (_, i) => crearProducto({ id: `p${i + 1}`, sortOrder: i }));
    const datos = construirDatosPdf(crearTienda({ products: prods }));
    const plan = paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);

    expect(plan.modo).toBe("muchos");
    const penultima = plan.paginas[plan.paginas.length - 2];
    expect(penultima.tipo).toBe("grande");
    if (penultima.tipo === "grande") {
      expect(penultima.producto.id).toBe("p13");
      expect(penultima.encabezadoCategoria?.id).toBe("cat-1");
      expect(penultima.sigue).toBe(true);
    }
  });

  it("E47 · Foto externa (Unsplash, dizi.idenza.site) genera candidatos sin sin-foto.svg; foto vacía devuelve []", () => {
    expect(construirCandidatosFoto("https://images.unsplash.com/photo-123.jpg", null)).toEqual([
      "https://images.unsplash.com/photo-123.jpg",
    ]);
    expect(construirCandidatosFoto("https://dizi.idenza.site/images/demos/demo.webp", null)).toEqual([
      "https://dizi.idenza.site/images/demos/demo.webp",
    ]);
    expect(construirCandidatosFoto("", null)).toEqual([]);
    expect(construirCandidatosFoto(null, null)).toEqual([]);
  });

  it("Extras · Nombre de archivo, portada #destacado respetando showFeatured, y validación mágica TTF", () => {
    expect(construirNombreArchivoPdf("bloom-regalos", new Date("2026-12-23T12:00:00Z"))).toBe(
      "catalogo-bloom-regalos-2026-12.pdf",
    );

    const p1 = crearProducto({ id: "p1", image: "https://ex.com/1.webp", description: "Normal" });
    const p2 = crearProducto({ id: "p2", image: "https://ex.com/2.webp", description: "Top #destacado" });
    expect(construirDatosPdf(crearTienda({ showFeatured: true, products: [p1, p2] })).fotoPortada).toBe(
      "https://ex.com/2.webp",
    );
    expect(construirDatosPdf(crearTienda({ showFeatured: false, products: [p1, p2] })).fotoPortada).toBe(
      "https://ex.com/1.webp",
    );

    // Validación de bytes TTF vs HTML SPA fallback 200
    expect(esFuenteTtfValida(new Uint8Array([0x00, 0x01, 0x00, 0x00, 0, 12, 0, 0, 0, 0, 0, 0]))).toBe(true);
    expect(esFuenteTtfValida(new TextEncoder().encode("<!doctype html><html></html>"))).toBe(false);
  });
});
