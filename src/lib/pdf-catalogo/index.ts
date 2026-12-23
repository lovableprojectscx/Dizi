/**
 * @file index.ts
 * @description Orquestador principal del Catálogo en PDF (F75).
 * Expone `crearCatalogoPdf` (devuelve Blob sin descargar) y `dibujarPortadaEnCanvas` (vista previa Opción B).
 */

import QRCode from "qrcode";
import type { Store } from "@/lib/types";
import { mezclar } from "./color";
import { construirDatosPdf } from "./datos";
import {
  dibujarCatalogoVitrina,
  dibujarPortadaVitrina,
  type RecursosDibujoVitrina,
} from "./estilos/vitrina";
import {
  descargarFotoBlob,
  ejecutarCola,
  procesarFotoBlob,
  type OpcionesRecorteFoto,
} from "./fotos";
import { cargarFuentesCanvas, cargarYRegistrarFuentesPdf } from "./fuentes";
import { ALTO_PAGINA, ANCHO_PAGINA } from "./lienzo";
import { decodificarDataUrlParaCanvas, LienzoCanvas } from "./lienzo-canvas";
import { LienzoPdf } from "./lienzo-pdf";
import { MEDIDAS_VITRINA, paginarCatalogo } from "./paginar";
import type {
  ContextoCreacionPdf,
  FotoFallida,
  FotoProcesada,
  OpcionesPdf,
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
export { paginarCatalogo, MEDIDAS_VITRINA } from "./paginar";
export {
  COLOR_RESPALDO,
  contraste,
  esHex6,
  legible,
  luminancia,
  mezclar,
  normalizarHex,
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
  const estilo = opciones.estilo ?? datos.estiloSugerido;
  // En Parte 1 solo está implementado Vitrina; los demás se suman en Parte 2
  const estiloEfectivo = estilo === "vitrina" ? "vitrina" : "vitrina";
  const plan = paginarCatalogo(datos.categorias, datos.totalProductos, MEDIDAS_VITRINA);

  onAvance?.({ actual: 0, total: Math.max(1, datos.totalProductos), fase: "fuentes" });

  // 1. Import dinámico de jsPDF (no aumenta el bundle inicial, RNF-75.5)
  const jsPDFModule = await import("jspdf");
  const JsPDFCtor = jsPDFModule.jsPDF || jsPDFModule.default;
  const doc = new JsPDFCtor({
    orientation: "portrait",
    unit: "pt",
    format: [ANCHO_PAGINA, ALTO_PAGINA],
    compress: true,
  });

  // 2. Fuentes TTF del estilo
  const fuentesActivas = await cargarYRegistrarFuentesPdf(doc, estiloEfectivo, { signal });
  if (signal?.aborted) {
    throw new DOMException("Cancelado", "AbortError");
  }

  // 3. Planificar trabajos de foto según el plan de páginas (sin descargar dos veces la misma URL)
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
      recorte: {
        anchoPt: 300,
        altoPt: 330,
        formatoFoto: datos.formatoFoto,
        escala: 2.5,
        maxPx: 850,
        calidad: 0.8,
        fondoSuave,
        alias: "foto-portada",
      },
    });
  }

  if (datos.logo) {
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

  for (const pag of plan.paginas) {
    if (pag.tipo === "grande" && pag.producto.imagen) {
      agregarTrabajo({
        clave: `hero:${pag.producto.id}`,
        idProducto: pag.producto.id,
        nombreProducto: pag.producto.nombre,
        url: pag.producto.imagen,
        cardImageExt: pag.producto.cardImageExt,
        preferirOriginal: true,
        recorte: {
          anchoPt: 312,
          altoPt: 320,
          formatoFoto: datos.formatoFoto,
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
        agregarTrabajo({
          clave: `duo:${prod.id}`,
          idProducto: prod.id,
          nombreProducto: prod.nombre,
          url: prod.imagen,
          cardImageExt: prod.cardImageExt,
          preferirOriginal: false,
          recorte: {
            anchoPt: 314,
            altoPt: 170,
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
      for (const prod of pag.productos) {
        if (!prod.imagen) continue;
        agregarTrabajo({
          clave: `trio:${prod.id}`,
          idProducto: prod.id,
          nombreProducto: prod.nombre,
          url: prod.imagen,
          cardImageExt: prod.cardImageExt,
          preferirOriginal: false,
          recorte: {
            anchoPt: 174,
            altoPt: 174,
            formatoFoto: datos.formatoFoto,
            escala: 2.5,
            maxPx: 460,
            calidad: 0.78,
            fondoSuave,
            alias: `img-trio-${prod.id}`,
          },
        });
      }
    } else if (pag.tipo === "cuadricula") {
      for (const bloque of pag.bloques) {
        if (bloque.tipo === "fila") {
          for (const prod of bloque.productos) {
            if (!prod.imagen) continue;
            agregarTrabajo({
              clave: `grid:${prod.id}`,
              idProducto: prod.id,
              nombreProducto: prod.nombre,
              url: prod.imagen,
              cardImageExt: prod.cardImageExt,
              preferirOriginal: false,
              recorte: {
                anchoPt: 149,
                altoPt: 148,
                formatoFoto: datos.formatoFoto,
                escala: 2.5,
                maxPx: 400,
                calidad: 0.78,
                fondoSuave,
                alias: `img-grid-${prod.id}`,
              },
            });
          }
        } else if (bloque.tipo === "ancha" && bloque.producto.imagen) {
          agregarTrabajo({
            clave: `wide:${bloque.producto.id}`,
            idProducto: bloque.producto.id,
            nombreProducto: bloque.producto.nombre,
            url: bloque.producto.imagen,
            cardImageExt: bloque.producto.cardImageExt,
            preferirOriginal: false,
            recorte: {
              anchoPt: 122,
              altoPt: 122,
              formatoFoto: datos.formatoFoto,
              escala: 2.5,
              maxPx: 400,
              calidad: 0.78,
              fondoSuave,
              alias: `img-wide-${bloque.producto.id}`,
            },
          });
        }
      }
    } else if (pag.tipo === "indice") {
      const two = datos.categorias.length > 5;
      for (const cat of pag.categorias) {
        if (!cat.fotoPortada) continue;
        agregarTrabajo({
          clave: `idx:${cat.id}`,
          idProducto: `cat:${cat.id}`,
          nombreProducto: cat.nombre,
          url: cat.fotoPortada,
          cardImageExt: cat.fotoPortadaCardExt,
          preferirOriginal: false,
          recorte: {
            anchoPt: two ? 159 : 328,
            altoPt: 92,
            formatoFoto: "square",
            escala: 2.2,
            maxPx: 420,
            calidad: 0.76,
            fondoSuave,
            gradienteOscuro: true,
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
        // C6: incluir __logo__ y __portada__, pero si la misma URL ya falló como producto,
        // no duplicar ni sobrescribir el nombre del producto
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
  const recursos: RecursosDibujoVitrina = {
    fotoPortada,
    logo,
    fotosPorClave,
    qrDataUrl,
  };
  dibujarCatalogoVitrina(lienzo, datos, plan, recursos);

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
 * Dibuja la vista previa real de la portada en un `<canvas>` HTML usando `LienzoCanvas` (Opción B).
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
  const fondoSuave = mezclar(datos.colorMarca, "#ffffff", 0.94);

  const fuentesCanvas = await cargarFuentesCanvas("vitrina", { signal });
  if (signal?.aborted) return;

  const imagenes = new Map<string, CanvasImageSource>();
  let fotoPortada: FotoProcesada | null = null;
  let logo: FotoProcesada | null = null;

  if (datos.fotoPortada) {
    const blob = await descargarFotoBlob(datos.fotoPortada, datos.fotoPortadaCardExt, {
      preferirOriginal: true,
      signal,
      cache: cacheBlobs,
    });
    if (blob) {
      fotoPortada = await procesarFotoBlob(blob, {
        anchoPt: 300,
        altoPt: 330,
        formatoFoto: datos.formatoFoto,
        escala: 2.5,
        maxPx: 850,
        calidad: 0.8,
        fondoSuave,
      });
      if (fotoPortada) {
        imagenes.set(fotoPortada.dataUrl, await decodificarDataUrlParaCanvas(fotoPortada.dataUrl));
      }
    }
  }

  if (datos.logo) {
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
  dibujarPortadaVitrina(lienzo, datos, { fotoPortada, logo });
}
