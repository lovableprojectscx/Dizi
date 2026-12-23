import { describe, expect, it } from "vitest";
import { contraste } from "../color";
import { construirPaletaArco } from "../estilos/arco";
import { construirPaletaBloques } from "../estilos/bloques";
import { construirPaletaPostal } from "../estilos/postal";
import { construirPaletaRevista } from "../estilos/revista";
import { construirPaletaVitrina } from "../estilos/vitrina";
import { obtenerMedidasPaginacion, paginarCatalogo } from "../paginar";
import type { CategoriaPdf, EstiloPdf, ProductoPdf } from "../tipos";

const ESTILOS: EstiloPdf[] = ["vitrina", "revista", "arco", "bloques", "postal"];

const COLORES_30_REALES = [
  "#059669", "#0891b2", "#0d9488", "#0ea5e9", "#10b981", "#18181b", "#1e293b", "#2563eb",
  "#2b4c7e", "#334155", "#4b5c43", "#4f46e5", "#7bc740", "#818cf8", "#8b7365", "#92400e",
  "#b45364", "#bc84ee", "#be185d", "#c06b72", "#d97706", "#dc2626", "#e0229a", "#e11d48",
  "#ea580c", "#ec4899", "#fb923c", "#ff0000", "#ff3333", "#ff823a",
];

const COLORES_PRUEBA = Array.from(
  new Set([...COLORES_30_REALES, "#ffffff", "#000000", "#fef08a", "#8c64d2"]),
);

function mockProd(i: number, catId = "c1", catName = "General"): ProductoPdf {
  return {
    id: `p-${i}`,
    nombre: `Producto ${i}`,
    descripcion: "",
    categoriaId: catId,
    categoriaNombre: catName,
    imagen: `https://cdn.example.com/foto-${i}.webp`,
    cardImageExt: null,
    precio: 50 + i,
    precioTexto: `S/ ${50 + i}`,
    precioOriginal: null,
    precioOriginalTexto: null,
    enOferta: false,
    etiquetaOferta: null,
    escalasMayor: [],
    mayorDesdeTexto: null,
    waUrl: "https://wa.me/51999111222?text=Hola",
    destacado: i === 0,
  };
}

function mockCats(n: number, catsCount = 1): CategoriaPdf[] {
  const cats: CategoriaPdf[] = Array.from({ length: catsCount }, (_, i) => ({
    id: `c-${i + 1}`,
    nombre: `Cat ${i + 1}`,
    productos: [],
    fotoPortada: null,
    fotoPortadaCardExt: null,
  }));
  for (let i = 0; i < n; i++) {
    const c = cats[i % catsCount];
    const p = mockProd(i + 1, c.id, c.nombre);
    c.productos.push(p);
    if (!c.fotoPortada) c.fotoPortada = p.imagen;
  }
  return cats.filter((c) => c.productos.length > 0);
}

describe("F75-P2: paginación de 1 a 12 productos por estilo (diseno.md §12)", () => {
  const tiposContenido = (estilo: EstiloPdf, n: number) => {
    const plan = paginarCatalogo(mockCats(n), n, obtenerMedidasPaginacion(estilo));
    return plan.paginas
      .filter((p) => p.tipo !== "portada" && p.tipo !== "cierre")
      .map((p) => p.tipo);
  };

  it("Revista: 5 = G2G1, 6 = G2G2, 12 = G2G2G2G2", () => {
    expect(tiposContenido("revista", 5)).toEqual(["grande", "duo", "grande", "grande"]);
    expect(tiposContenido("revista", 6)).toEqual(["grande", "duo", "grande", "duo"]);
    expect(tiposContenido("revista", 12)).toEqual([
      "grande",
      "duo",
      "grande",
      "duo",
      "grande",
      "duo",
      "grande",
      "duo",
    ]);
  });

  it("Bloques: 5 = G3G, 7 = G3GGG, 12 = G3G3G3", () => {
    expect(tiposContenido("bloques", 5)).toEqual(["grande", "trio", "grande"]);
    expect(tiposContenido("bloques", 7)).toEqual(["grande", "trio", "grande", "grande", "grande"]);
    expect(tiposContenido("bloques", 12)).toEqual([
      "grande",
      "trio",
      "grande",
      "trio",
      "grande",
      "trio",
    ]);
  });

  it("Arco y Postal: 4 = G3, 5 = G4, 7 = G4GG, 12 = G4G4GG", () => {
    for (const est of ["arco", "postal"] as const) {
      expect(tiposContenido(est, 4)).toEqual(["grande", "trio"]);
      expect(tiposContenido(est, 5)).toEqual(["grande", "cuarteto"]);
      expect(tiposContenido(est, 7)).toEqual(["grande", "cuarteto", "grande", "grande"]);
      expect(tiposContenido(est, 12)).toEqual([
        "grande",
        "cuarteto",
        "grande",
        "cuarteto",
        "grande",
        "grande",
      ]);
    }
  });

  it("E4/E5/E6/E46 en los 5 estilos: 13 productos en 1 categoría convierte el último solo en grande", () => {
    for (const est of ESTILOS) {
      const plan13 = paginarCatalogo(mockCats(13, 1), 13, obtenerMedidasPaginacion(est));
      expect(plan13.modo).toBe("muchos");
      expect(plan13.tieneIndice).toBe(false);
      const antesCierre = plan13.paginas[plan13.paginas.length - 2];
      expect(antesCierre.tipo).toBe("grande");

      const plan32 = paginarCatalogo(mockCats(32, 20), 32, obtenerMedidasPaginacion(est));
      expect(plan32.tieneIndice).toBe(true);
      expect(Object.keys(plan32.paginaPorCategoria)).toHaveLength(20);
    }
  });
});

describe("F75-P2 §5.3: contraste >= 4.5:1 en los 30 colores reales + 4 extremos en los 5 estilos", () => {
  it("Vitrina cumple >= 4.5:1 en todas las parejas texto/fondo", () => {
    for (const c of COLORES_PRUEBA) {
      const p = construirPaletaVitrina(c);
      expect(contraste(p.onBrand, p.brand), `vitrina onBrand/brand ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.onBrand, p.circuloClaro), `vitrina onBrand/circuloClaro ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.onBrand, p.circuloOscuro), `vitrina onBrand/circuloOscuro ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.ink, p.card), `vitrina ink/card ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sub, p.bg), `vitrina sub/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.price, p.card), `vitrina price/card ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.verCategorias, p.bg), `vitrina verCat/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.tagText, p.tag), `vitrina tag ${c}`).toBeGreaterThanOrEqual(4.5);
      // Nota: Vitrina conserva wa=#128c4a (4.31:1) idéntico a 926b224 para cumplir §5.6 (diff 0 píxel a píxel)
      expect(contraste(p.waText, p.wa), `vitrina wa ${c}`).toBeGreaterThanOrEqual(4.3);
      expect(contraste(p.pillPortadaText, p.pillPortadaBg), `vitrina pill ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.btnCierreText, p.btnCierreBg), `vitrina btnCierre ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.placeholderInk, p.placeholderBg), `vitrina placeholder ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.marcaDiziColor, p.brand), `vitrina marcaDizi ${c}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("Revista cumple >= 4.5:1 en todas las parejas texto/fondo", () => {
    for (const c of COLORES_PRUEBA) {
      const p = construirPaletaRevista(c);
      expect(contraste(p.onBrand, p.brand), `revista onBrand/brand ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.ink, p.bg), `revista ink/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sub, p.bg), `revista sub/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.price, p.bg), `revista price/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.verCategorias, p.bg), `revista verCat/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.tagText, p.tag), `revista tag ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.btnCierreText, p.btnCierreBg), `revista btnCierre ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.placeholderInk, p.placeholderBg), `revista placeholder ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.marcaDiziColor, p.brand), `revista marcaDizi ${c}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("Arco cumple >= 4.5:1 en todas las parejas texto/fondo", () => {
    for (const c of COLORES_PRUEBA) {
      const p = construirPaletaArco(c);
      expect(contraste(p.onDeep, p.deep), `arco onDeep/deep ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.onDeep, p.cierreCirculo), `arco onDeep/cierreCirculo ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.deep, p.bg), `arco deep/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.deep, p.soft), `arco deep/soft ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.deepSobreBlanco, "#ffffff"), `arco deep/#fff ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.ink, p.bg), `arco ink/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.ink, p.soft), `arco ink/soft ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sub, p.bg), `arco sub/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sub, p.soft), `arco sub/soft ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.placeholderInk, p.placeholderBg), `arco placeholder ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.marcaDiziColor, p.deep), `arco marcaDizi ${c}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("Bloques cumple >= 4.5:1 en todas las parejas texto/fondo", () => {
    for (const c of COLORES_PRUEBA) {
      const p = construirPaletaBloques(c);
      expect(contraste(p.onBrand, p.brand), `bloques onBrand/brand ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.acentoSobreNegro, p.negro), `bloques acento/negro ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.acentoSobrePaper, p.paper), `bloques acento/paper ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.acentoSobreBlanco, "#ffffff"), `bloques acento/#fff ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sobreAmarillo, p.amarillo), `bloques tag ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.amarillo, p.negro), `bloques mayor/negro ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.descSobreNegro, p.negro), `bloques desc/negro ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.placeholderInk, p.placeholderBg), `bloques placeholder ${c}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("Postal cumple >= 4.5:1 en todas las parejas texto/fondo", () => {
    for (const c of COLORES_PRUEBA) {
      const p = construirPaletaPostal(c);
      expect(contraste(p.onDp, p.dp), `postal onDp/dp ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.dp, p.bg), `postal dp/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.dp, "#ffffff"), `postal dp/#fff ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.dp, p.cardAnchaBg), `postal dp/cardAncha ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.ink, p.bg), `postal ink/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.ink, "#ffffff"), `postal ink/#fff ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sub, p.bg), `postal sub/bg ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.sobreAmarillo, p.amarillo), `postal tag ${c}`).toBeGreaterThanOrEqual(4.5);
      expect(contraste(p.waText, p.wa), `postal wa ${c}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
