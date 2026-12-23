/**
 * @file index.ts
 * @description Orquestador principal del Catálogo en PDF (F75).
 * Expone `crearCatalogoPdf` (devuelve Blob sin descargar) y `dibujarPortadaEnCanvas` (vista previa Opción B)
 * para los 5 estilos: Revista, Arco, Bloques, Postal y Vitrina.
 */

import QRCode from "qrcode";
import type { Store } from "@/lib/types";
import { mezclar } from "./color";
import { construirDatosPdf } from "./datos";
import type { RecursosDibujo } from "./estilos/comun";
import {
  descargarFotoBlob,
  ejecutarCola,
  procesarFotoBlob,
  type OpcionesRecorteFoto,
} from "./fotos";
import { cargarFuentesCanvas, cargarYRegistrarFuentesPdf } from "./fuentes";
import { ALTO_PAGINA, ANCHO_PAGINA, type Lienzo } from "./lienzo";
import { decodificarDataUrlParaCanvas, LienzoCanvas } from "./lienzo-canvas";
import { LienzoPdf } from "./lienzo-pdf";
import {
  MEDIDAS_ARCO,
  MEDIDAS_BLOQUES,
  MEDIDAS_POSTAL,
  MEDIDAS_VITRINA,
  obtenerMedidasPaginacion,
  paginarCatalogo,
} from "./paginar";
import type {
  ContextoCreacionPdf,
  DatosPdf,
  EstiloPdf,
  FotoFallida,
  FotoProcesada,
  OpcionesPdf,
  PlanPaginas,
  ResultadoPdf,
} from "./tipos";

export * from "./tipos";
export {
  construirDatosPdf,
  construirNombreArchivoPdf,
  esProductoDestacado,
  formatearPrecioPdf,
  sugerirEstiloPorRubro,
  textoCampanaPorDefecto,
} from "./datos";
export {
  paginarCatalogo,
  obtenerMedidasPaginacion,
  MEDIDAS_VITRINA,
  MEDIDAS_ARCO,
  MEDIDAS_BLOQUES,
  MEDIDAS_POSTAL,
} from "./paginar";
export {
  COLOR_RESPALDO,
  contraste,
  esHex6,
  legible,
  luminancia,
  mezclar,
  normalizarHex,
  oscurecerParaBlanco,
  textoSobre,
} from "./color";
export {
  ajustarTamanoUnaLinea,
  formatearLineaMayor,
  limpiarTexto,
  partirLineas,
  truncarLinea,
} from "./texto";

interface TrabajoFoto {
  clave: string;
  idProducto: string;
  nombreProducto: string;
  url: string;
  cardImageExt: "webp" | "jpg" | null;
  preferirOriginal: boolean;
  recorte: OpcionesRecorteFoto;
}

interface ModuloEstilo {
  dibujarCatalogo: (
    lienzo: Lienzo,
    datos: DatosPdf,
    plan: PlanPaginas,
    recursos: RecursosDibujo,
  ) => void;
  dibujarPortada: (
    lienzo: Lienzo,
    datos: DatosPdf,
    recursos: Pick<RecursosDibujo, "fotoPortada" | "fotosPortadaExtra" | "logo">,
  ) => void;
}

async function cargarModuloEstilo(estilo: EstiloPdf): Promise<ModuloEstilo> {
  switch (estilo) {
    case "revista": {
      const m = await import("./estilos/revista");
      return { dibujarCatalogo: m.dibujarCatalogoRevista, dibujarPortada: m.dibujarPortadaRevista };
    }
    case "arco": {
      const m = await import("./estilos/arco");
      return { dibujarCatalogo: m.dibujarCatalogoArco, dibujarPortada: m.dibujarPortadaArco };
    }
    case "bloques": {
      const m = await import("./estilos/bloques");
      return { dibujarCatalogo: m.dibujarCatalogoBloques, dibujarPortada: m.dibujarPortadaBloques };
    }
    case "postal": {
      const m = await import("./estilos/postal");
      return { dibujarCatalogo: m.dibujarCatalogoPostal, dibujarPortada: m.dibujarPortadaPostal };
    }
    case "vitrina":
    default: {
      const m = await import("./estilos/vitrina");
      return { dibujarCatalogo: m.dibujarCatalogoVitrina, dibujarPortada: m.dibujarPortadaVitrina };
    }
  }
}

function seleccionarFotosExtraPostal(
  datos: DatosPdf,
): Array<{ id: string; nombre: string; url: string; cardImageExt: "webp" | "jpg" | null }> {
  const usadas = new Set<string>();
  if (datos.fotoPortada) usadas.add(datos.fotoPortada);
  const extras: Array<{
    id: string;
    nombre: string;
    url: string;
    cardImageExt: "webp" | "jpg" | null;
  }> = [];
  for (const prod of datos.productos) {
    if (!prod.imagen || usadas.has(prod.imagen)) continue;
    usadas.add(prod.imagen);
    extras.push({
      id: prod.id,
      nombre: prod.nombre,
      url: prod.imagen,
      cardImageExt: prod.cardImageExt,
    });
    if (extras.length >= 2) break;
  }
  return extras;
}

function recortePortadaPorEstilo(
  estilo: EstiloPdf,
  datos: DatosPdf,
  fondoSuave: string,
): OpcionesRecorteFoto {
  switch (estilo) {
    case "revista":
      return {
        anchoPt: 360,
        altoPt: 640,
        formatoFoto: datos.formatoFoto === "contain" ? "contain" : "portrait",
        escala: 2.2,
        maxPx: 900,
        calidad: 0.8,
        fondoSuave,
        gradientePortada: true,
        alias: "foto-portada",
      };
    case "arco":
      return {
        anchoPt: 244,
        altoPt: 382,
        formatoFoto: datos.formatoFoto,
        escala: 2.4,
        maxPx: 850,
        calidad: 0.8,
        fondoSuave,
        alias: "foto-portada",
      };
    case "bloques":
      return {
        anchoPt: 228,
        altoPt: 346,
        formatoFoto: datos.formatoFoto === "contain" ? "contain" : "portrait",
        escala: 2.4,
        maxPx: 850,
        calidad: 0.8,
        fondoSuave,
        alias: "foto-portada",
      };
    case "postal":
      return {
        anchoPt: 250,
        altoPt: 250,
        formatoFoto: datos.formatoFoto === "contain" ? "contain" : "square",
        escala: 2.5,
        maxPx: 700,
        calidad: 0.8,
        fondoSuave,
        alias: "foto-portada",
      };
    case "vitrina":
    default:
      return {
        anchoPt: 300,
        altoPt: 330,
        formatoFoto: datos.formatoFoto,
        escala: 2.5,
        maxPx: 850,
        calidad: 0.8,
        fondoSuave,
        alias: "foto-portada",
      };
  }
}

/**
 * Crea el catálogo PDF completo en memoria y devuelve `{ blob, nombre, paginas, fotosFallidas, datos }`.
 * No descarga automáticamente (diseno.md §2). Soporta cancelación vía `signal` y reintento incremental vía `fotos`.
 */
export async function crearCatalogoPdf(
  store: Store,
  opciones: OpcionesPdf = {},
  contexto: ContextoCreacionPdf = {},
): Promise<ResultadoPdf> {
  const { signal, onAvance, fecha } = contexto;
  const cacheBlobs = contexto.fotos ?? new Map<string, Blob>();

  if (signal?.aborted) {
    throw new DOMException("Cancelado", "AbortError");
  }

  const datos = construirDatosPdf(store, opciones, fecha);
  const estilo: EstiloPdf = opciones.estilo ?? datos.estiloSugerido;
  const medidas = obtenerMedidasPaginacion(estilo, datos.formatoFoto);
  const plan = paginarCatalogo(datos.categorias, datos.totalProductos, medidas);

  onAvance?.({ actual: 0, total: Math.max(1, datos.totalProductos), fase: "fuentes" });

  // 1. Import dinámico de jsPDF y del módulo del estilo elegido (RNF-75.5)
  const [jsPDFModule, moduloEstilo] = await Promise.all([
    import("jspdf"),
    cargarModuloEstilo(estilo),
  ]);
  const JsPDFCtor = jsPDFModule.jsPDF || jsPDFModule.default;
  const doc = new JsPDFCtor({
    orientation: "portrait",
    unit: "pt",
    format: [ANCHO_PAGINA, ALTO_PAGINA],
    compress: true,
  });

  // 2. Fuentes TTF solo del estilo elegido
  const fuentesActivas = await cargarYRegistrarFuentesPdf(doc, estilo, { signal });
  if (signal?.aborted) {
    throw new DOMException("Cancelado", "AbortError");
  }

  // 3. Planificar trabajos de foto según el estilo y el plan de páginas
  const fondoSuave = mezclar(datos.colorMarca, "#ffffff", 0.94);
  const trabajos: TrabajoFoto[] = [];
  const agregadas = new Set<string>();

  const agregarTrabajo = (t: TrabajoFoto) => {
    if (agregadas.has(t.clave)) return;
    agregadas.add(t.clave);
    trabajos.push(t);
  };

  if (datos.fotoPortada) {
    agregarTrabajo({
      clave: "__portada__",
      idProducto: "__portada__",
      nombreProducto: "Foto de portada",
      url: datos.fotoPortada,
      cardImageExt: datos.fotoPortadaCardExt,
      preferirOriginal: true,
      recorte: recortePortadaPorEstilo(estilo, datos, fondoSuave),
    });
  }

  if (estilo === "postal") {
    const extras = seleccionarFotosExtraPostal(datos);
    extras.forEach((ext, idx) => {
      agregarTrabajo({
        clave: `__portada_extra_${idx}__`,
        idProducto: ext.id,
        nombreProducto: ext.nombre,
        url: ext.url,
        cardImageExt: ext.cardImageExt,
        preferirOriginal: false,
        recorte: {
          anchoPt: 180,
          altoPt: 180,
          formatoFoto: datos.formatoFoto === "contain" ? "contain" : "square",
          escala: 2.3,
          maxPx: 460,
          calidad: 0.78,
          fondoSuave,
          alias: `foto-portada-extra-${idx}`,
        },
      });
    });
  }

  if (datos.logo && estilo === "vitrina") {
    agregarTrabajo({
      clave: "__logo__",
      idProducto: "__logo__",
      nombreProducto: "Logo de tienda",
      url: datos.logo,
      cardImageExt: null,
      preferirOriginal: true,
      recorte: {
        anchoPt: 90,
        altoPt: 90,
        formatoFoto: "contain",
        escala: 3,
        maxPx: 360,
        calidad: 0.85,
        fondoSuave: "#ffffff",
        alias: "foto-logo",
      },
    });
  }

  const dimHero: Record<EstiloPdf, { w: number; h: number }> = {
    vitrina: { w: 312, h: 320 },
    revista: { w: 360, h: 464 },
    arco: { w: 274, h: 355 },
    bloques: { w: 360, h: 412 },
    postal: { w: 256, h: 256 },
  };
  const dimGrid: Record<EstiloPdf, { w: number; h: number }> = {
    vitrina: { w: 149, h: 148 },
    revista: { w: 151, h: 168 },
    arco: { w: 144, h: 156 },
    bloques: { w: 180, h: 170 },
    postal: { w: 132, h: 132 },
  };
  const dimWide: Record<EstiloPdf, { w: number; h: number }> = {
    vitrina: { w: 122, h: 122 },
    revista: { w: 129, h: 150 },
    arco: { w: 104, h: 126 },
    bloques: { w: 168, h: 150 },
    postal: { w: 104, h: 104 },
  };

  const agregarGrid = (prod: DatosPdf["productos"][number]) => {
    if (!prod.imagen) return;
    const d = dimGrid[estilo];
    agregarTrabajo({
      clave: `grid:${prod.id}`,
      idProducto: prod.id,
      nombreProducto: prod.nombre,
      url: prod.imagen,
      cardImageExt: prod.cardImageExt,
      preferirOriginal: false,
      recorte: {
        anchoPt: d.w,
        altoPt: d.h,
        formatoFoto: estilo === "postal" && datos.formatoFoto !== "contain" ? "square" : datos.formatoFoto,
        escala: 2.5,
        maxPx: 400,
        calidad: 0.78,
        fondoSuave,
        alias: `img-grid-${prod.id}`,
      },
    });
  };

  const agregarWide = (prod: DatosPdf["productos"][number]) => {
    if (!prod.imagen) return;
    const d = dimWide[estilo];
    agregarTrabajo({
      clave: `wide:${prod.id}`,
      idProducto: prod.id,
      nombreProducto: prod.nombre,
      url: prod.imagen,
      cardImageExt: prod.cardImageExt,
      preferirOriginal: false,
      recorte: {
        anchoPt: d.w,
        altoPt: d.h,
        formatoFoto: estilo === "postal" && datos.formatoFoto !== "contain" ? "square" : datos.formatoFoto,
        escala: 2.5,
        maxPx: 400,
        calidad: 0.78,
        fondoSuave,
        alias: `img-wide-${prod.id}`,
      },
    });
  };

  for (const pag of plan.paginas) {
    if (pag.tipo === "grande" && pag.producto.imagen) {
      const d = dimHero[estilo];
      agregarTrabajo({
        clave: `hero:${pag.producto.id}`,
        idProducto: pag.producto.id,
        nombreProducto: pag.producto.nombre,
        url: pag.producto.imagen,
        cardImageExt: pag.producto.cardImageExt,
        preferirOriginal: true,
        recorte: {
          anchoPt: d.w,
          altoPt: d.h,
          formatoFoto:
            estilo === "postal" && datos.formatoFoto !== "contain" ? "square" : datos.formatoFoto,
          escala: 2.5,
          maxPx: 800,
          calidad: 0.78,
          fondoSuave,
          alias: `img-hero-${pag.producto.id}`,
        },
      });
    } else if (pag.tipo === "duo") {
      for (const prod of pag.productos) {
        if (!prod.imagen) continue;
        const esRev = estilo === "revista";
        agregarTrabajo({
          clave: `duo:${prod.id}`,
          idProducto: prod.id,
          nombreProducto: prod.nombre,
          url: prod.imagen,
          cardImageExt: prod.cardImageExt,
          preferirOriginal: false,
          recorte: {
            anchoPt: esRev ? 204 : 314,
            altoPt: esRev ? 290 : 170,
            formatoFoto: datos.formatoFoto,
            escala: 2.2,
            maxPx: 700,
            calidad: 0.78,
            fondoSuave,
            alias: `img-duo-${prod.id}`,
          },
        });
      }
    } else if (pag.tipo === "trio") {
      if (estilo === "arco" || estilo === "postal") {
        agregarGrid(pag.productos[0]);
        agregarGrid(pag.productos[1]);
        agregarWide(pag.productos[2]);
      } else {
        for (const prod of pag.productos) {
          if (!prod.imagen) continue;
          const esBloq = estilo === "bloques";
          agregarTrabajo({
            clave: `trio:${prod.id}`,
            idProducto: prod.id,
            nombreProducto: prod.nombre,
            url: prod.imagen,
            cardImageExt: prod.cardImageExt,
            preferirOriginal: false,
            recorte: {
              anchoPt: esBloq ? 180 : 174,
              altoPt: esBloq ? 202 : 174,
              formatoFoto: datos.formatoFoto,
              escala: 2.5,
              maxPx: 460,
              calidad: 0.78,
              fondoSuave,
              alias: `img-trio-${prod.id}`,
            },
          });
        }
      }
    } else if (pag.tipo === "cuarteto") {
      for (const prod of pag.productos) {
        agregarGrid(prod);
      }
    } else if (pag.tipo === "cuadricula") {
      for (const bloque of pag.bloques) {
        if (bloque.tipo === "fila") {
          agregarGrid(bloque.productos[0]);
          agregarGrid(bloque.productos[1]);
        } else if (bloque.tipo === "ancha") {
          agregarWide(bloque.producto);
        }
      }
    } else if (pag.tipo === "indice") {
      const two = datos.categorias.length > 5;
      const conGradiente = estilo === "vitrina" || estilo === "revista";
      for (const cat of pag.categorias) {
        if (!cat.fotoPortada) continue;
        const anchoIdx =
          estilo === "arco"
            ? 96
            : estilo === "bloques"
              ? 86
              : estilo === "postal"
                ? 80
                : two
                  ? 159
                  : 328;
        const altoIdx =
          estilo === "arco" ? 86 : estilo === "bloques" ? 52 : estilo === "postal" ? 80 : 92;
        agregarTrabajo({
          clave: `idx:${cat.id}`,
          idProducto: `cat:${cat.id}`,
          nombreProducto: cat.nombre,
          url: cat.fotoPortada,
          cardImageExt: cat.fotoPortadaCardExt,
          preferirOriginal: false,
          recorte: {
            anchoPt: anchoIdx,
            altoPt: altoIdx,
            formatoFoto: "square",
            escala: 2.2,
            maxPx: conGradiente ? 420 : 280,
            calidad: 0.76,
            fondoSuave,
            gradienteOscuro: conGradiente,
            alias: `img-idx-${cat.id}`,
          },
        });
      }
    }
  }

  // 4. Descargar y procesar fotos con cola de 4 (liberando blobs temporales al terminar)
  const fotosPorClave = new Map<string, FotoProcesada>();
  const fallidasPorUrl = new Map<string, FotoFallida>();
  let fotoPortada: FotoProcesada | null = null;
  const fotosPortadaExtra: Array<FotoProcesada | null> = [null, null];
  let logo: FotoProcesada | null = null;
  let completadas = 0;
  const totalFotos = trabajos.length;

  await ejecutarCola(
    trabajos,
    async (trabajo) => {
      const blob = await descargarFotoBlob(trabajo.url, trabajo.cardImageExt, {
        preferirOriginal: trabajo.preferirOriginal,
        signal,
        cache: cacheBlobs,
      });

      const registrarFalla = () => {
        if (trabajo.clave.startsWith("idx:")) return;
        const previa = fallidasPorUrl.get(trabajo.url);
        if (previa && trabajo.clave.startsWith("__")) return;
        fallidasPorUrl.set(trabajo.url, {
          id: trabajo.idProducto,
          nombre: trabajo.nombreProducto,
          url: trabajo.url,
        });
      };

      if (blob) {
        const procesada = await procesarFotoBlob(blob, trabajo.recorte);
        if (procesada) {
          if (trabajo.clave === "__portada__") {
            fotoPortada = procesada;
          } else if (trabajo.clave === "__portada_extra_0__") {
            fotosPortadaExtra[0] = procesada;
          } else if (trabajo.clave === "__portada_extra_1__") {
            fotosPortadaExtra[1] = procesada;
          } else if (trabajo.clave === "__logo__") {
            logo = procesada;
          } else {
            fotosPorClave.set(trabajo.clave, procesada);
          }
        } else {
          registrarFalla();
        }
      } else {
        registrarFalla();
      }

      completadas++;
      onAvance?.({
        actual: completadas,
        total: Math.max(1, totalFotos),
        fase: "fotos",
      });
    },
    { concurrencia: 4, signal },
  );

  if (signal?.aborted) {
    throw new DOMException("Cancelado", "AbortError");
  }

  // 5. Generar QR de la tienda
  let qrDataUrl: string | null = null;
  try {
    qrDataUrl = await QRCode.toDataURL(datos.urlTienda, {
      margin: 1,
      width: 600,
      color: { dark: "#111111", light: "#ffffff" },
    });
  } catch {
    qrDataUrl = null;
  }

  // 6. Dibujar todas las páginas en jsPDF
  onAvance?.({ actual: totalFotos, total: Math.max(1, totalFotos), fase: "dibujo" });
  const lienzo = new LienzoPdf(doc, fuentesActivas);
  const recursos: RecursosDibujo = {
    fotoPortada,
    fotosPortadaExtra: fotosPortadaExtra.filter((f): f is FotoProcesada => f !== null),
    logo,
    fotosPorClave,
    qrDataUrl,
  };
  moduloEstilo.dibujarCatalogo(lienzo, datos, plan, recursos);

  // Liberar referencias a dataURLs antes de emitir el blob
  fotosPorClave.clear();

  const blob = doc.output("blob");
  const paginas = doc.getNumberOfPages();

  onAvance?.({ actual: totalFotos, total: Math.max(1, totalFotos), fase: "listo" });

  return {
    blob,
    nombre: datos.nombreArchivo,
    paginas,
    fotosFallidas: Array.from(fallidasPorUrl.values()),
    datos,
  };
}

/**
 * Dibuja la vista previa real de la portada en un `<canvas>` HTML usando `LienzoCanvas` (Opción B)
 * para cualquiera de los 5 estilos.
 */
export async function dibujarPortadaEnCanvas(
  store: Store,
  opciones: OpcionesPdf,
  canvas: HTMLCanvasElement,
  contexto: Pick<ContextoCreacionPdf, "signal" | "fotos" | "fecha"> & { escala?: number } = {},
): Promise<void> {
  const { signal, fecha, escala = 2 } = contexto;
  const cacheBlobs = contexto.fotos ?? new Map<string, Blob>();
  const datos = construirDatosPdf(store, opciones, fecha);
  const estilo: EstiloPdf = opciones.estilo ?? datos.estiloSugerido;
  const fondoSuave = mezclar(datos.colorMarca, "#ffffff", 0.94);

  const [fuentesCanvas, moduloEstilo] = await Promise.all([
    cargarFuentesCanvas(estilo, { signal }),
    cargarModuloEstilo(estilo),
  ]);
  if (signal?.aborted) return;

  const imagenes = new Map<string, CanvasImageSource>();
  let fotoPortada: FotoProcesada | null = null;
  const fotosPortadaExtra: FotoProcesada[] = [];
  let logo: FotoProcesada | null = null;

  if (datos.fotoPortada) {
    const blob = await descargarFotoBlob(datos.fotoPortada, datos.fotoPortadaCardExt, {
      preferirOriginal: true,
      signal,
      cache: cacheBlobs,
    });
    if (blob) {
      fotoPortada = await procesarFotoBlob(blob, recortePortadaPorEstilo(estilo, datos, fondoSuave));
      if (fotoPortada) {
        imagenes.set(fotoPortada.dataUrl, await decodificarDataUrlParaCanvas(fotoPortada.dataUrl));
      }
    }
  }

  if (estilo === "postal") {
    const extras = seleccionarFotosExtraPostal(datos);
    for (const ext of extras) {
      if (signal?.aborted) return;
      const blob = await descargarFotoBlob(ext.url, ext.cardImageExt, {
        preferirOriginal: false,
        signal,
        cache: cacheBlobs,
      });
      if (!blob) continue;
      const proc = await procesarFotoBlob(blob, {
        anchoPt: 180,
        altoPt: 180,
        formatoFoto: datos.formatoFoto === "contain" ? "contain" : "square",
        escala: 2.3,
        maxPx: 460,
        calidad: 0.78,
        fondoSuave,
      });
      if (proc) {
        fotosPortadaExtra.push(proc);
        imagenes.set(proc.dataUrl, await decodificarDataUrlParaCanvas(proc.dataUrl));
      }
    }
  }

  if (datos.logo && estilo === "vitrina") {
    const blob = await descargarFotoBlob(datos.logo, null, {
      preferirOriginal: true,
      signal,
      cache: cacheBlobs,
    });
    if (blob) {
      logo = await procesarFotoBlob(blob, {
        anchoPt: 90,
        altoPt: 90,
        formatoFoto: "contain",
        escala: 3,
        maxPx: 360,
        calidad: 0.85,
        fondoSuave: "#ffffff",
      });
      if (logo) {
        imagenes.set(logo.dataUrl, await decodificarDataUrlParaCanvas(logo.dataUrl));
      }
    }
  }

  if (signal?.aborted) return;
  const lienzo = new LienzoCanvas(canvas, fuentesCanvas, imagenes, escala);
  moduloEstilo.dibujarPortada(lienzo, datos, { fotoPortada, fotosPortadaExtra, logo });
}
