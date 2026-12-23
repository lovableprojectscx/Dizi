/**
 * @file paginar.ts
 * @description Motor puro de paginación para "pocos" (≤12) y "muchos" (>12) productos
 * (RF-75.7, RF-75.8, RF-75.9, RF-75.25, diseno.md §3 y §11).
 */

import type { Bloque, CategoriaPdf, PaginaPlan, PlanPaginas, ProductoPdf } from "./tipos";

export interface MedidasPaginacion {
  inicioY: number;
  limiteInferior: number;
  altoTitulo: number;
  altoTituloSigue: number;
  separacionCategoria: number;
  gap: number;
  /** Altura de una fila de 2 productos (puede crecer si alguno tiene por mayor, diseno.md §11) */
  altoFila: (par: [ProductoPdf, ProductoPdf]) => number;
  altoAncha: (producto: ProductoPdf) => number;
  porPaginaIndice: number;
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
};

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

  // ── MODO POCOS: ≤ 12 productos (RF-75.7, diseno.md §11) ──
  if (totalProductos <= 12) {
    const variasCategorias = categorias.length > 1;
    const cola = categorias.flatMap((cat) =>
      cat.productos.map((producto) => ({
        producto,
        categoria: cat,
      })),
    );

    const catUnica = variasCategorias ? null : categorias[0];
    let turno = 0;

    while (cola.length > 0) {
      const num = paginas.length + 1;
      if (turno % 2 === 0 || cola.length === 1) {
        const item = cola.shift()!;
        if (!paginaPorCategoria[item.categoria.id]) {
          paginaPorCategoria[item.categoria.id] = num;
        }
        paginas.push({
          tipo: "grande",
          numero: num,
          producto: item.producto,
          encabezadoCategoria: turno === 0 ? catUnica : null,
          etiquetaCategoria: variasCategorias ? item.categoria.nombre : null,
        });
      } else if (cola.length >= 3) {
        const trio = cola.splice(0, 3);
        for (const it of trio) {
          if (!paginaPorCategoria[it.categoria.id]) {
            paginaPorCategoria[it.categoria.id] = num;
          }
        }
        paginas.push({
          tipo: "trio",
          numero: num,
          productos: [trio[0].producto, trio[1].producto, trio[2].producto],
          mostrarCategoria: variasCategorias,
        });
      } else {
        const duo = cola.splice(0, 2);
        for (const it of duo) {
          if (!paginaPorCategoria[it.categoria.id]) {
            paginaPorCategoria[it.categoria.id] = num;
          }
        }
        paginas.push({
          tipo: "duo",
          numero: num,
          productos: [duo[0].producto, duo[1].producto],
          mostrarCategoria: variasCategorias,
        });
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
  const per = categorias.length > 5 ? medidas.porPaginaIndice : Math.min(5, medidas.porPaginaIndice);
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
