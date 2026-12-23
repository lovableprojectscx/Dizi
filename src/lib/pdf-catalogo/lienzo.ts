/**
 * @file lienzo.ts
 * @description Interfaz común de dibujo `Lienzo` con dos implementaciones:
 * `LienzoPdf` (jsPDF) y `LienzoCanvas` (HTML5 Canvas 2D para vista previa de portada, Opción B).
 * Coordenadas en puntos (360 × 640 pt), origen arriba a la izquierda.
 */

import type { NombreFuentePdf } from "./fuentes";
import type { FotoProcesada } from "./tipos";

export const ANCHO_PAGINA = 360;
export const ALTO_PAGINA = 640;

export type AlineacionTexto = "l" | "c" | "r";

export interface OpcionesTexto {
  alineacion?: AlineacionTexto;
  espaciado?: number;
  soloBorde?: { color: string; grosor?: number };
}

export interface ParadaDegradado {
  offset: number;
  color: string;
  opacidad: number;
}

export interface OpcionesBoton {
  relleno?: string;
  borde?: string;
  colorTexto: string;
  etiqueta: string;
  fuente?: NombreFuentePdf;
  tamano?: number;
  radio?: number;
  conIconoWhatsApp?: boolean;
}

export interface Lienzo {
  readonly ancho: number;
  readonly alto: number;

  pagina(colorFondo: string): void;
  rect(x: number, y: number, w: number, h: number, color: string, radio?: number): void;
  rectBorde(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    grosor?: number,
    radio?: number,
  ): void;
  circulo(cx: number, cy: number, r: number, color: string): void;
  circuloBorde(cx: number, cy: number, r: number, color: string, grosor?: number): void;
  arco(x: number, y: number, w: number, h: number, color: string): void;
  arcoBorde(x: number, y: number, w: number, h: number, color: string, grosor?: number): void;
  poligono(puntos: Array<[number, number]>, color: string): void;
  degradadoVertical(
    x: number,
    y: number,
    w: number,
    h: number,
    paradas: ParadaDegradado[],
  ): void;
  rotar(grados: number, cx: number, cy: number, fn: () => void): void;
  opacidad(valor: number, fn: () => void): void;
  linea(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    grosor?: number,
    guiones?: number[],
  ): void;

  fuente(nombre: NombreFuentePdf, tamanoPt: number, color?: string): void;
  medirTexto(texto: string, espaciado?: number): number;
  texto(texto: string, x: number, y: number, opciones?: OpcionesTexto): number;

  foto(
    foto: FotoProcesada,
    x: number,
    y: number,
    w: number,
    h: number,
    opciones?: { forma?: "rect" | "circle" | "arch"; radio?: number },
  ): void;

  imagenDataUrl(
    dataUrl: string,
    formato: "PNG" | "JPEG",
    x: number,
    y: number,
    w: number,
    h: number,
    alias?: string,
  ): void;

  iconoWhatsApp(cx: number, cy: number, r: number, color: string, fondoPuntos: string): void;
  boton(x: number, y: number, w: number, h: number, opciones: OpcionesBoton): void;

  enlaceUrl(x: number, y: number, w: number, h: number, url: string): void;
  enlacePagina(x: number, y: number, w: number, h: number, numeroPagina: number): void;

  irAPagina(numeroPagina: number): void;
  numeroPaginaActual(): number;
  totalPaginas(): number;
}
