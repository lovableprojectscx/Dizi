/**
 * @file paginar.ts
 * @description Motor puro de paginación para "pocos" (≤12) y "muchos" (>12) productos
 * en los 5 estilos (RF-75.7, RF-75.8, RF-75.9, RF-75.25, diseno.md §3, §11 y §12).
 */

import type {
  Bloque,
  CategoriaPdf,
  EstiloPdf,
  FormatoFotoPdf,
  PaginaPlan,
  PlanPaginas,
  ProductoPdf,
} from "./tipos";

export type ComposicionPocos = "vitrina" | "revista" | "bloques" | "arco_postal";

export interface MedidasPaginacion {
  inicioY: number;
  limiteInferior: number;
  altoTitulo: number;
  altoTituloSigue: number;
  separacionCategoria: number;
  gap: number;
  /** Altura de una fila de 2 productos (puede crecer si alguno tiene por mayor, diseno.md §11 y §12) */
  altoFila: (par: [ProductoPdf, ProductoPdf]) => number;
  altoAncha: (producto: ProductoPdf) => number;
  porPaginaIndice: number;
  /** Cantidad por página de índice cuando hay ≤5 categorías (Vitrina y Revista usan 5 filas grandes) */
  porPaginaIndiceChico?: number;
  composicionPocos?: ComposicionPocos;
}

export const MEDIDAS_VITRINA: MedidasPaginacion = {
  inicioY: 16,
  limiteInferior: 604,
  altoTitulo: 46, // 36 barra + 10 gap
  altoTituloSigue: 42, // 32 barra + 10 gap
  separacionCategoria: 4,
  gap: 10,
  altoFila: ([a, b]) => {
    const tieneMayor = a.escalasMayor.length > 0 || b.escalasMayor.length > 0;
    // 154 foto + 80 capH base (+15 si hay por mayor, diseno.md §11)
    return 234 + (tieneMayor ? 15 : 0);
  },
  altoAncha: () => 134,
  porPaginaIndice: 10,
  porPaginaIndiceChico: 5,
  composicionPocos: "vitrina",
};

export function crearMedidasRevista(formatoFoto: FormatoFotoPdf = "portrait"): MedidasPaginacion {
  const ratio = formatoFoto === "portrait" ? 1.3 : 1.0;
  // m=22, g=14, colW=151; tope ih=168 para que 2 filas + título quepan en 602 pt (ref-vitrina-revista.cjs:65)
  const ih = Math.min(Math.round(151 * ratio), 168);
  return {
    inicioY: 26,
    limiteInferior: 602,
    altoTitulo: 43,
    altoTituloSigue: 34,
    separacionCategoria: 8,
    gap: 14,
    altoFila: ([a, b]) => {
      const tieneMayor = a.escalasMayor.length > 0 || b.escalasMayor.length > 0;
      return ih + 66 + (tieneMayor ? 15 : 0);
    },
    altoAncha: () => 150,
    porPaginaIndice: 10,
    porPaginaIndiceChico: 5,
    composicionPocos: "revista",
  };
}

export const MEDIDAS_ARCO: MedidasPaginacion = {
  inicioY: 20,
  limiteInferior: 604,
  altoTitulo: 46,
  altoTituloSigue: 46,
  separacionCategoria: 0,
  gap: 0,
  altoFila: ([a, b]) => {
    const tieneMayor = a.escalasMayor.length > 0 || b.escalasMayor.length > 0;
    return 240 + (tieneMayor ? 15 : 0);
  },
  altoAncha: () => 158,
  porPaginaIndice: 12,
  composicionPocos: "arco_postal",
};

export const MEDIDAS_BLOQUES: MedidasPaginacion = {
  inicioY: 0,
  limiteInferior: 604,
  altoTitulo: 50,
  altoTituloSigue: 50,
  separacionCategoria: 0,
  gap: 0,
  altoFila: ([a, b]) => {
    const tieneMayor = a.escalasMayor.length > 0 || b.escalasMayor.length > 0;
    return 246 + (tieneMayor ? 15 : 0);
  },
  altoAncha: () => 150,
  porPaginaIndice: 10,
  composicionPocos: "bloques",
};

export const MEDIDAS_POSTAL: MedidasPaginacion = {
  inicioY: 14,
  limiteInferior: 604,
  altoTitulo: 50,
  altoTituloSigue: 50,
  separacionCategoria: 0,
  gap: 0,
  altoFila: ([a, b]) => {
    const tieneMayor = a.escalasMayor.length > 0 || b.escalasMayor.length > 0;
    return 240 + (tieneMayor ? 15 : 0);
  },
  altoAncha: () => 156,
  porPaginaIndice: 12,
  composicionPocos: "arco_postal",
};

export function obtenerMedidasPaginacion(
  estilo: EstiloPdf,
  formatoFoto: FormatoFotoPdf = "square",
): MedidasPaginacion {
  switch (estilo) {
    case "revista":
      return crearMedidasRevista(formatoFoto);
    case "arco":
      return MEDIDAS_ARCO;
    case "bloques":
      return MEDIDAS_BLOQUES;
    case "postal":
      return MEDIDAS_POSTAL;
    case "vitrina":
    default:
      return MEDIDAS_VITRINA;
  }
}

/**
 * Genera el plan completo de páginas (portada, índice opcional, contenido y cierre)
 * sin tocar jsPDF ni el DOM.
 */
export function paginarCatalogo(
  categorias: CategoriaPdf[],
  totalProductos: number,
  medidas: MedidasPaginacion = MEDIDAS_VITRINA,
): PlanPaginas {
  const paginas: PaginaPlan[] = [{ tipo: "portada", numero: 1 }];
  const paginaPorCategoria: Record<string, number> = {};

  if (totalProductos === 0 || categorias.length === 0) {
    paginas.push({ tipo: "cierre", numero: 2 });
    return {
      modo: "pocos",
      tieneIndice: false,
      paginaIndice: null,
      totalPaginasIndice: 0,
      paginaPorCategoria,
      paginas,
    };
  }

  // ── MODO POCOS: ≤ 12 productos (RF-75.7, diseno.md §11 y §12) ──
  if (totalProductos <= 12) {
    const variasCategorias = categorias.length > 1;
    const cola = categorias.flatMap((cat) =>
      cat.productos.map((producto) => ({
        producto,
        categoria: cat,
      })),
    );

    const catUnica = variasCategorias ? null : categorias[0];
    const modoPocos: ComposicionPocos = medidas.composicionPocos ?? "vitrina";
    let turno = 0;
    let indiceGrande = 0;
    let primerGrupoUsado = false;

    const registrarCat = (items: Array<{ categoria: CategoriaPdf }>, num: number) => {
      for (const it of items) {
        if (!paginaPorCategoria[it.categoria.id]) {
          paginaPorCategoria[it.categoria.id] = num;
        }
      }
    };

    const agregarGrande = (num: number) => {
      const item = cola.shift()!;
      registrarCat([item], num);
      // En Vitrina y Revista con 1 categoría, la primera página grande lleva el encabezado de categoría.
      // En Arco y Postal con 1 categoría, el encabezado va en la primera página de grupo (diseno.md §12).
      const encabezado =
        turno === 0 && (modoPocos === "vitrina" || modoPocos === "revista") ? catUnica : null;
      paginas.push({
        tipo: "grande",
        numero: num,
        producto: item.producto,
        encabezadoCategoria: encabezado,
        etiquetaCategoria: variasCategorias ? item.categoria.nombre : null,
        indiceGrande: indiceGrande++,
      });
    };

    while (cola.length > 0) {
      const num = paginas.length + 1;
      if (modoPocos === "revista") {
        // Revista: G, 2 en zigzag; si no alcanza (1) → G. Ej: 5=G2G1(G), 6=G2G2, 12=G2G2G2G2
        if (turno % 2 === 0 || cola.length < 2) {
          agregarGrande(num);
        } else {
          const duo = cola.splice(0, 2);
          registrarCat(duo, num);
          paginas.push({
            tipo: "duo",
            numero: num,
            productos: [duo[0].producto, duo[1].producto],
            mostrarCategoria: variasCategorias,
          });
        }
      } else if (modoPocos === "bloques") {
        // Bloques: G, 3 en franjas; si no alcanza (<3) → G. Ej: 5=G3G, 7=G3GGG, 12=G3G3G3
        if (turno % 2 === 0 || cola.length < 3) {
          agregarGrande(num);
        } else {
          const trio = cola.splice(0, 3);
          registrarCat(trio, num);
          paginas.push({
            tipo: "trio",
            numero: num,
            productos: [trio[0].producto, trio[1].producto, trio[2].producto],
            mostrarCategoria: variasCategorias,
          });
        }
      } else if (modoPocos === "arco_postal") {
        // Arco y Postal: G, 4 (o 3 = fila de 2 + ancha); si no alcanza (<3) → G. Ej: 4=G3, 5=G4, 7=G4GG, 12=G4G4GG
        if (turno % 2 === 0 || cola.length < 3) {
          agregarGrande(num);
        } else if (cola.length >= 4) {
          const cuatro = cola.splice(0, 4);
          registrarCat(cuatro, num);
          paginas.push({
            tipo: "cuarteto",
            numero: num,
            productos: [
              cuatro[0].producto,
              cuatro[1].producto,
              cuatro[2].producto,
              cuatro[3].producto,
            ],
            mostrarCategoria: variasCategorias,
            encabezadoCategoria: !primerGrupoUsado ? catUnica : null,
          });
          primerGrupoUsado = true;
        } else {
          const trio = cola.splice(0, 3);
          registrarCat(trio, num);
          paginas.push({
            tipo: "trio",
            numero: num,
            productos: [trio[0].producto, trio[1].producto, trio[2].producto],
            mostrarCategoria: variasCategorias,
            encabezadoCategoria: !primerGrupoUsado ? catUnica : null,
          });
          primerGrupoUsado = true;
        }
      } else {
        // Vitrina: G, 3 si >=3, 2 si ==2, else G
        if (turno % 2 === 0 || cola.length === 1) {
          agregarGrande(num);
        } else if (cola.length >= 3) {
          const trio = cola.splice(0, 3);
          registrarCat(trio, num);
          paginas.push({
            tipo: "trio",
            numero: num,
            productos: [trio[0].producto, trio[1].producto, trio[2].producto],
            mostrarCategoria: variasCategorias,
          });
        } else {
          const duo = cola.splice(0, 2);
          registrarCat(duo, num);
          paginas.push({
            tipo: "duo",
            numero: num,
            productos: [duo[0].producto, duo[1].producto],
            mostrarCategoria: variasCategorias,
          });
        }
      }
      turno++;
    }

    paginas.push({ tipo: "cierre", numero: paginas.length + 1 });

    return {
      modo: "pocos",
      tieneIndice: false,
      paginaIndice: null,
      totalPaginasIndice: 0,
      paginaPorCategoria,
      paginas,
    };
  }

  // ── MODO MUCHOS: > 12 productos (RF-75.8, RF-75.9, RF-75.25) ──
  const tieneIndice = categorias.length >= 3;
  const per =
    medidas.porPaginaIndiceChico && categorias.length <= 5
      ? medidas.porPaginaIndiceChico
      : medidas.porPaginaIndice;
  const totalPaginasIndice = tieneIndice ? Math.ceil(categorias.length / per) : 0;
  const paginaIndice = tieneIndice ? 2 : null;

  if (tieneIndice) {
    for (let k = 0; k < totalPaginasIndice; k++) {
      paginas.push({
        tipo: "indice",
        numero: paginas.length + 1,
        parte: k + 1,
        totalPartes: totalPaginasIndice,
        categorias: categorias.slice(k * per, (k + 1) * per),
      });
    }
  }

  // Flujo de cuadrícula compartiendo página entre categorías pequeñas
  const paginasCuadricula: Array<{ numero: number; bloques: Bloque[] }> = [];
  let y = 0;

  const obtenerPaginaActual = () =>
    paginasCuadricula.length > 0 ? paginasCuadricula[paginasCuadricula.length - 1] : null;

  const abrirPagina = () => {
    const num = paginas.length + paginasCuadricula.length + 1;
    const nueva = { numero: num, bloques: [] as Bloque[] };
    paginasCuadricula.push(nueva);
    y = medidas.inicioY;
    return nueva;
  };

  for (const cat of categorias) {
    const cola = [...cat.productos];
    let esInicioCat = true;

    while (cola.length > 0) {
      const esUno = cola.length === 1;
      const altoBloque = esUno
        ? medidas.altoAncha(cola[0])
        : medidas.altoFila([cola[0], cola[1]]);
      const altoTituloNecesario = esInicioCat ? medidas.altoTitulo : medidas.altoTituloSigue;
      let paginaActual = obtenerPaginaActual();
      const sepExtra =
        esInicioCat && paginaActual && paginaActual.bloques.length > 0
          ? medidas.separacionCategoria
          : 0;

      // Un título NUNCA queda solo al final (RF-75.8, E8)
      const necesitaNuevaPagina =
        !paginaActual ||
        y + sepExtra + (esInicioCat ? altoTituloNecesario : 0) + altoBloque >
          medidas.limiteInferior;

      if (!paginaActual || necesitaNuevaPagina) {
        paginaActual = abrirPagina();
        const sigue = !esInicioCat;
        const hTit = sigue ? medidas.altoTituloSigue : medidas.altoTitulo;
        if (!sigue && !paginaPorCategoria[cat.id]) {
          paginaPorCategoria[cat.id] = paginaActual.numero;
        }
        paginaActual.bloques.push({
          tipo: "titulo",
          categoria: cat,
          sigue,
          y,
          alto: hTit,
        });
        y += hTit;
      } else if (esInicioCat) {
        y += sepExtra;
        if (!paginaPorCategoria[cat.id]) {
          paginaPorCategoria[cat.id] = paginaActual.numero;
        }
        paginaActual.bloques.push({
          tipo: "titulo",
          categoria: cat,
          sigue: false,
          y,
          alto: medidas.altoTitulo,
        });
        y += medidas.altoTitulo;
      }

      esInicioCat = false;

      if (esUno) {
        const prod = cola.shift()!;
        paginaActual.bloques.push({
          tipo: "ancha",
          producto: prod,
          y,
          alto: altoBloque,
        });
        y += altoBloque + medidas.gap;
      } else {
        const p1 = cola.shift()!;
        const p2 = cola.shift()!;
        const tieneMayor = p1.escalasMayor.length > 0 || p2.escalasMayor.length > 0;
        paginaActual.bloques.push({
          tipo: "fila",
          productos: [p1, p2],
          y,
          alto: altoBloque,
          tieneMayor,
        });
        y += altoBloque + medidas.gap;
      }
    }
  }

  // RF-75.25 / E46: Si una página de cuadrícula contiene un único producto,
  // se convierte en página "grande" con el encabezado de su categoría.
  for (const pg of paginasCuadricula) {
    const bloquesProducto = pg.bloques.filter((b) => b.tipo === "fila" || b.tipo === "ancha");
    if (bloquesProducto.length === 1 && bloquesProducto[0].tipo === "ancha") {
      const bloqueTitulo = pg.bloques.find((b) => b.tipo === "titulo");
      const prod = bloquesProducto[0].producto;
      paginas.push({
        tipo: "grande",
        numero: pg.numero,
        producto: prod,
        encabezadoCategoria:
          bloqueTitulo && bloqueTitulo.tipo === "titulo" ? bloqueTitulo.categoria : null,
        sigue: bloqueTitulo && bloqueTitulo.tipo === "titulo" ? bloqueTitulo.sigue : false,
        etiquetaCategoria: null,
      });
    } else {
      paginas.push({
        tipo: "cuadricula",
        numero: pg.numero,
        bloques: pg.bloques,
      });
    }
  }

  paginas.push({ tipo: "cierre", numero: paginas.length + 1 });

  return {
    modo: "muchos",
    tieneIndice,
    paginaIndice,
    totalPaginasIndice,
    paginaPorCategoria,
    paginas,
  };
}
