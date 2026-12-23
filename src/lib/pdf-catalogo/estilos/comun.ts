/**
 * @file estilos/comun.ts
 * @description Partes comunes a los 5 estilos del catálogo PDF (F75, encargo P2 §2):
 * - Regla de color y superficie de marca (contraste >= 4.5:1)
 * - Pie de página con "Ver categorías"
 * - Etiqueta de oferta
 * - Línea / píldora de precio por mayor
 * - Bloque de cierre con 2 a 5 vendedores + QR + marca Dizi
 * - Placeholder de producto sin foto
 */

import { contraste, mezclar, oscurecerParaBlanco, textoSobre } from "../color";
import type { NombreFuentePdf } from "../fuentes";
import type { Lienzo } from "../lienzo";
import { formatearLineaMayor, partirLineas, truncarLinea } from "../texto";
import type { DatosPdf, EscalaMayorPdf, FotoProcesada, PlanPaginas } from "../tipos";

export interface RecursosDibujo {
  fotoPortada: FotoProcesada | null;
  /** Fotos adicionales para la portada de Postal (hasta 3 productos distintos, diseno.md §12) */
  fotosPortadaExtra?: FotoProcesada[];
  logo: FotoProcesada | null;
  /** Fotos ya recortadas por clave de uso (ej. `hero:<id>`, `grid:<id>`, `idx:<catId>`) */
  fotosPorClave: Map<string, FotoProcesada>;
  qrDataUrl: string | null;
}

export interface SuperficieMarca {
  brand: string;
  onBrand: "#ffffff" | "#161211" | "#000000";
  circuloClaro: string;
  circuloOscuro: string;
  brandMuyClaro: boolean;
}

/**
 * Regla única de superficie de marca (diseno.md §10):
 * Si el blanco llega a >= 3.5:1 sobre `brandColor`, se usa texto blanco y se oscurece la superficie
 * lo mínimo hasta 4.6:1; si no, texto oscuro (#161211 / #000000) y superficie intacta.
 * Los círculos decorativos nunca acercan el fondo al color del texto.
 */
export function resolverSuperficieMarca(brandColor: string): SuperficieMarca {
  const brandMuyClaro = contraste("#ffffff", brandColor) < 1.35;

  if (contraste("#ffffff", brandColor) >= 3.5) {
    const onBrand = "#ffffff" as const;
    const brand = oscurecerParaBlanco(brandColor, 4.6);
    if (contraste("#ffffff", brand) > 12) {
      return {
        brand,
        onBrand,
        circuloClaro: mezclar(brand, "#ffffff", 0.1),
        circuloOscuro: mezclar(brand, "#ffffff", 0.06),
        brandMuyClaro,
      };
    }
    return {
      brand,
      onBrand,
      circuloClaro: mezclar(brand, "#000000", 0.08),
      circuloOscuro: mezclar(brand, "#000000", 0.13),
      brandMuyClaro,
    };
  }

  const brand = brandColor;
  const onBrand = textoSobre(brand);
  if (brandMuyClaro) {
    return {
      brand,
      onBrand,
      circuloClaro: mezclar(brand, "#000000", 0.05),
      circuloOscuro: mezclar(brand, "#000000", 0.09),
      brandMuyClaro,
    };
  }
  return {
    brand,
    onBrand,
    circuloClaro: mezclar(brand, "#ffffff", 0.2),
    circuloOscuro: mezclar(brand, "#ffffff", 0.12),
    brandMuyClaro,
  };
}

export const COLOR_BOTON_WA = oscurecerParaBlanco("#128c4a", 4.6);

export function crearMedidor(lienzo: Lienzo, fuente: NombreFuentePdf, espaciado = 0) {
  return (texto: string, tamano: number) => {
    lienzo.fuente(fuente, tamano);
    return lienzo.medirTexto(texto, espaciado);
  };
}

export interface OpcionesPieComun {
  fuenteNormal: NombreFuentePdf;
  fuenteNegrita: NombreFuentePdf;
  colorTexto: string;
  colorVerCategorias: string;
  mostrarVerCategorias?: boolean;
  /** Barra de fondo del pie (ej. Bloques usa fondo #121212) */
  fondoBarra?: string;
  margenX?: number;
  yTexto?: number;
  mayusculas?: boolean;
  numeroDosDigitos?: boolean;
  espaciadoNombre?: number;
}

export function dibujarPieComun(
  lienzo: Lienzo,
  datos: DatosPdf,
  plan: PlanPaginas,
  numeroPagina: number,
  opts: OpcionesPieComun,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const margenX = opts.margenX ?? 20;
  const yTexto = opts.yTexto ?? H - 17;
  const verCat =
    opts.mostrarVerCategorias !== false && plan.tieneIndice && Boolean(plan.paginaIndice);

  if (opts.fondoBarra) {
    lienzo.rect(0, H - 36, W, 36, opts.fondoBarra);
  }

  const maxNombreAncho = verCat ? 105 : 220;
  const textoBase = opts.mayusculas ? datos.nombre.toUpperCase() : datos.nombre;
  const nombrePie = truncarLinea(
    textoBase,
    maxNombreAncho,
    10.5,
    crearMedidor(lienzo, opts.fuenteNormal, opts.espaciadoNombre ?? 0),
  );
  const numStr = opts.numeroDosDigitos
    ? String(numeroPagina).padStart(2, "0")
    : String(numeroPagina);

  lienzo.fuente(opts.fuenteNormal, 10.5, opts.colorTexto);
  lienzo.texto(
    nombrePie,
    margenX,
    yTexto,
    opts.espaciadoNombre ? { espaciado: opts.espaciadoNombre } : undefined,
  );
  lienzo.texto(numStr, W - margenX, yTexto, { alineacion: "r" });
  lienzo.enlaceUrl(0, H - 32, Math.min(130, W / 2 - 55), 32, datos.urlTienda);

  if (verCat && plan.paginaIndice) {
    lienzo.fuente(opts.fuenteNegrita, 11.5, opts.colorVerCategorias);
    const w = lienzo.texto("Ver categorías", W / 2, yTexto, { alineacion: "c" });
    lienzo.linea(W / 2 - w / 2, yTexto + 3, W / 2 + w / 2, yTexto + 3, opts.colorVerCategorias, 0.6);
    lienzo.enlacePagina(W / 2 - 60, H - 34, 120, 34, plan.paginaIndice);
  }
}

export interface OpcionesOfertaComun {
  fuente: NombreFuentePdf;
  tamano?: number;
  fondo: string;
  colorTexto: string;
  borde?: string;
  radio?: number;
  alto?: number;
  paddingX?: number;
  centrada?: boolean;
  mayusculas?: boolean;
}

export function dibujarEtiquetaOfertaComun(
  lienzo: Lienzo,
  etiqueta: string | null,
  x: number,
  y: number,
  opts: OpcionesOfertaComun,
): number {
  if (!etiqueta) return 0;
  const texto = opts.mayusculas ? etiqueta.toUpperCase() : etiqueta;
  const tamano = opts.tamano ?? 11.5;
  const alto = opts.alto ?? 21;
  const padX = opts.paddingX ?? 8;
  const radio = opts.radio ?? 0;

  lienzo.fuente(opts.fuente, tamano, opts.colorTexto);
  const w = lienzo.medirTexto(texto) + padX * 2;
  const x0 = opts.centrada ? x - w / 2 : x;
  const y0 = opts.centrada ? y - alto / 2 : y;

  lienzo.rect(x0, y0, w, alto, opts.fondo, radio);
  if (opts.borde) {
    lienzo.rectBorde(x0, y0, w, alto, opts.borde, 0.8, radio);
  }
  lienzo.fuente(opts.fuente, tamano, opts.colorTexto);
  if (opts.centrada) {
    lienzo.texto(texto, x, y0 + alto / 2 + tamano * 0.35, { alineacion: "c" });
  } else {
    lienzo.texto(texto, x0 + padX, y0 + alto / 2 + tamano * 0.35);
  }
  return w;
}

export interface OpcionesLineaMayor {
  fuente: NombreFuentePdf;
  tamano: number;
  colorTexto: string;
  prefijo?: string;
  alineacion?: "l" | "c";
  pildoraFondo?: string;
  pildoraRadio?: number;
  pildoraAlto?: number;
  pildoraPadX?: number;
}

export function dibujarLineaMayorComun(
  lienzo: Lienzo,
  escalasMayor: EscalaMayorPdf[],
  mayorDesdeTexto: string | null,
  x: number,
  y: number,
  maxAncho: number,
  opts: OpcionesLineaMayor,
): boolean {
  if (escalasMayor.length === 0) return false;
  const med = crearMedidor(lienzo, opts.fuente);
  const texto = formatearLineaMayor(
    escalasMayor,
    mayorDesdeTexto,
    opts.pildoraFondo ? maxAncho - (opts.pildoraPadX ?? 13) * 2 : maxAncho,
    opts.tamano,
    med,
    opts.prefijo ?? "",
  );
  if (!texto) return false;

  const alin = opts.alineacion ?? "l";
  if (opts.pildoraFondo) {
    const padX = opts.pildoraPadX ?? 13;
    const alto = opts.pildoraAlto ?? 26;
    const radio = opts.pildoraRadio ?? alto / 2;
    lienzo.fuente(opts.fuente, opts.tamano, opts.colorTexto);
    const w = Math.min(maxAncho, lienzo.medirTexto(texto) + padX * 2);
    const xRect = alin === "c" ? x - w / 2 : x;
    lienzo.rect(xRect, y, w, alto, opts.pildoraFondo, radio);
    lienzo.fuente(opts.fuente, opts.tamano, opts.colorTexto);
    if (alin === "c") {
      lienzo.texto(texto, x, y + alto / 2 + opts.tamano * 0.35, { alineacion: "c" });
    } else {
      lienzo.texto(texto, xRect + padX, y + alto / 2 + opts.tamano * 0.35);
    }
    return true;
  }

  lienzo.fuente(opts.fuente, opts.tamano, opts.colorTexto);
  lienzo.texto(texto, x, y, { alineacion: alin });
  return true;
}

export interface OpcionesCierreVendedores {
  fuenteNegrita: NombreFuentePdf;
  fuenteNormal: NombreFuentePdf;
  colorTextoFondo: string;
  colorBotonFondo: string;
  colorBotonTexto: string;
  radioBoton: number;
  yInicioBase?: number;
  gapQr?: number;
  dibujarTitulo: (desplazamientoY: number) => void;
  dibujarQr: (x: number, y: number, qrDataUrl: string | null) => void;
  colorMarcaDizi?: string;
  mostrarMarcaDizi?: boolean;
}

/**
 * Cierre multi-vendedor (2 a 5 vendedores) compartido por los 5 estilos (diseno.md §11 y §12).
 */
export function dibujarCierreVendedoresComun(
  lienzo: Lienzo,
  datos: DatosPdf,
  qrDataUrl: string | null,
  opts: OpcionesCierreVendedores,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const vendedores = datos.vendedores;
  const n = vendedores.length;
  const d = (5 - n) * 20;

  opts.dibujarTitulo(d);

  let y = (opts.yInicioBase ?? 142) + d;
  const medBold = crearMedidor(lienzo, opts.fuenteNegrita);

  for (const v of vendedores) {
    lienzo.rect(28, y, W - 56, 46, opts.colorBotonFondo, opts.radioBoton);
    lienzo.iconoWhatsApp(52, y + 23, 7, opts.colorBotonTexto, opts.colorBotonFondo);
    lienzo.fuente(opts.fuenteNegrita, 14.5, opts.colorBotonTexto);
    const pw = lienzo.texto(v.telefonoVisible, W - 46, y + 28, { alineacion: "r" });
    const maxNombre = Math.max(40, W - 56 - 36 - 18 - pw - 14);
    const nombreCorto = truncarLinea(v.nombre, maxNombre, 14.5, medBold);
    lienzo.fuente(opts.fuenteNegrita, 14.5, opts.colorBotonTexto);
    lienzo.texto(nombreCorto, 68, y + 28);
    lienzo.enlaceUrl(28, y, W - 56, 46, v.waUrl);
    y += 54;
  }

  y += opts.gapQr ?? 18;
  opts.dibujarQr(28, y, qrDataUrl);

  const resCta = partirLineas(
    "Precios y stock al día en nuestra tienda",
    W - 56 - 128,
    3,
    14.5,
    medBold,
    12,
  );
  lienzo.fuente(opts.fuenteNegrita, resCta.tamano, opts.colorTextoFondo);
  resCta.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 156, y + 34 + idx * 19);
  });

  lienzo.fuente(opts.fuenteNormal, 11.5, opts.colorTextoFondo);
  const urlCorta = truncarLinea(
    datos.urlTiendaVisible,
    W - 56 - 128,
    11.5,
    crearMedidor(lienzo, opts.fuenteNormal),
  );
  lienzo.texto(urlCorta, 156, y + 96);
  lienzo.enlaceUrl(28, y, W - 56, 112, datos.urlTienda);

  if (opts.mostrarMarcaDizi !== false && datos.mostrarMarcaDizi) {
    lienzo.fuente(opts.fuenteNormal, 11, opts.colorMarcaDizi ?? opts.colorTextoFondo);
    lienzo.texto("Catálogo hecho con Dizi", W / 2, H - 22, { alineacion: "c" });
  }
}

export function dibujarPlaceholderFotoComun(
  lienzo: Lienzo,
  nombre: string,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    fondo: string;
    colorInicial: string;
    fuente: NombreFuentePdf;
    forma?: "rect" | "arch" | "circle";
    radio?: number;
  },
): void {
  const forma = opts.forma ?? "rect";
  if (forma === "arch") {
    lienzo.arco(x, y, w, h, opts.fondo);
  } else if (forma === "circle") {
    lienzo.circulo(x + w / 2, y + h / 2, Math.min(w, h) / 2, opts.fondo);
  } else {
    lienzo.rect(x, y, w, h, opts.fondo, opts.radio ?? 0);
  }
  const inicial = (nombre.trim().charAt(0) || "P").toUpperCase();
  const s = Math.max(24, Math.min(64, Math.round(Math.min(w, h) * 0.34)));
  lienzo.fuente(opts.fuente, s, opts.colorInicial);
  lienzo.texto(inicial, x + w / 2, y + h / 2 + s * 0.35, { alineacion: "c" });
}
