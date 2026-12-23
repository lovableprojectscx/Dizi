/**
 * @file lienzo-pdf.ts
 * @description Implementación de `Lienzo` sobre jsPDF (360 × 640 pt).
 * Garantiza colores estrictamente de 6 cifras (#rrggbb) y sin NaN/undefined.
 */

import type { jsPDF } from "jspdf";
import { normalizarHex } from "./color";
import type { MapaFuentesActivas, NombreFuentePdf } from "./fuentes";
import {
  ALTO_PAGINA,
  ANCHO_PAGINA,
  type Lienzo,
  type OpcionesBoton,
  type OpcionesTexto,
} from "./lienzo";
import type { FotoProcesada } from "./tipos";

export class LienzoPdf implements Lienzo {
  readonly ancho = ANCHO_PAGINA;
  readonly alto = ALTO_PAGINA;

  private primeraPagina = true;
  private paginaActual = 1;
  private doc: jsPDF;
  private fuentes: MapaFuentesActivas;

  constructor(doc: jsPDF, fuentes: MapaFuentesActivas) {
    this.doc = doc;
    this.fuentes = fuentes;
  }

  pagina(colorFondo: string): void {
    if (!this.primeraPagina) {
      this.doc.addPage([this.ancho, this.alto]);
      this.paginaActual = this.doc.getNumberOfPages();
    } else {
      this.primeraPagina = false;
      this.paginaActual = 1;
    }
    this.rect(0, 0, this.ancho, this.alto, colorFondo);
  }

  rect(x: number, y: number, w: number, h: number, color: string, radio = 0): void {
    const c = normalizarHex(color);
    this.doc.setFillColor(c);
    if (radio > 0) {
      this.doc.roundedRect(x, y, w, h, radio, radio, "F");
    } else {
      this.doc.rect(x, y, w, h, "F");
    }
  }

  rectBorde(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    grosor = 0.8,
    radio = 0,
  ): void {
    const c = normalizarHex(color);
    this.doc.setDrawColor(c);
    this.doc.setLineWidth(grosor);
    if (radio > 0) {
      this.doc.roundedRect(x, y, w, h, radio, radio, "S");
    } else {
      this.doc.rect(x, y, w, h, "S");
    }
  }

  circulo(cx: number, cy: number, r: number, color: string): void {
    const c = normalizarHex(color);
    this.doc.setFillColor(c);
    this.doc.circle(cx, cy, r, "F");
  }

  circuloBorde(cx: number, cy: number, r: number, color: string, grosor = 0.8): void {
    const c = normalizarHex(color);
    this.doc.setDrawColor(c);
    this.doc.setLineWidth(grosor);
    this.doc.circle(cx, cy, r, "S");
  }

  linea(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    grosor = 0.7,
    guiones?: number[],
  ): void {
    const c = normalizarHex(color);
    this.doc.setDrawColor(c);
    this.doc.setLineWidth(grosor);
    if (guiones && guiones.length > 0) {
      this.doc.setLineCap("round");
      this.doc.setLineDashPattern(guiones, 0);
    }
    this.doc.line(x1, y1, x2, y2);
    if (guiones && guiones.length > 0) {
      this.doc.setLineDashPattern([], 0);
      this.doc.setLineCap("butt");
    }
  }

  fuente(nombre: NombreFuentePdf, tamanoPt: number, color?: string): void {
    const resolved = this.fuentes.resolver(nombre);
    this.doc.setFont(resolved.familia, resolved.estilo);
    this.doc.setFontSize(tamanoPt);
    if (color) {
      this.doc.setTextColor(normalizarHex(color));
    }
  }

  medirTexto(texto: string, espaciado = 0): number {
    if (!texto) return 0;
    const base = this.doc.getTextWidth(texto);
    return base + (espaciado ? espaciado * Math.max(0, texto.length - 1) : 0);
  }

  texto(texto: string, x: number, y: number, opciones: OpcionesTexto = {}): number {
    if (!texto) return 0;
    const a = opciones.alineacion ?? "l";
    const ls = opciones.espaciado ?? 0;
    const w = this.medirTexto(texto, ls);
    const drawX = a === "c" ? x - w / 2 : a === "r" ? x - w : x;
    if (ls !== 0) {
      this.doc.text(texto, drawX, y, { charSpace: ls });
    } else {
      this.doc.text(texto, drawX, y);
    }
    return w;
  }

  foto(
    foto: FotoProcesada,
    x: number,
    y: number,
    w: number,
    h: number,
    opciones: { forma?: "rect" | "circle"; radio?: number } = {},
  ): void {
    const forma = opciones.forma ?? "rect";
    const radio = opciones.radio ?? 0;
    this.doc.saveGraphicsState();
    if (forma === "circle") {
      const r = Math.min(w, h) / 2;
      this.doc.circle(x + w / 2, y + h / 2, r, null);
      this.doc.clip();
      this.doc.discardPath();
    } else if (radio > 0) {
      this.doc.roundedRect(x, y, w, h, radio, radio, null);
      this.doc.clip();
      this.doc.discardPath();
    }
    this.doc.addImage(foto.dataUrl, foto.format, x, y, w, h, foto.alias, "FAST");
    this.doc.restoreGraphicsState();
  }

  imagenDataUrl(
    dataUrl: string,
    formato: "PNG" | "JPEG",
    x: number,
    y: number,
    w: number,
    h: number,
    alias?: string,
  ): void {
    this.doc.addImage(dataUrl, formato, x, y, w, h, alias, "FAST");
  }

  iconoWhatsApp(cx: number, cy: number, r: number, color: string, fondoPuntos: string): void {
    const c = normalizarHex(color);
    const bg = normalizarHex(fondoPuntos);
    this.doc.setFillColor(c);
    this.doc.circle(cx, cy, r, "F");
    this.doc.triangle(
      cx - r * 0.98,
      cy + r * 1.02,
      cx - r * 0.85,
      cy + r * 0.1,
      cx - r * 0.1,
      cy + r * 0.85,
      "F",
    );
    this.doc.setFillColor(bg);
    for (const k of [-0.42, 0, 0.42]) {
      this.doc.circle(cx + k * r, cy, r * 0.13, "F");
    }
  }

  boton(x: number, y: number, w: number, h: number, opciones: OpcionesBoton): void {
    const r = opciones.radio ?? h / 2;
    if (opciones.relleno) {
      this.rect(x, y, w, h, opciones.relleno, r);
    }
    if (opciones.borde) {
      this.rectBorde(x, y, w, h, opciones.borde, 0.9, r);
    }
    const f = opciones.fuente ?? "outfitb";
    const s = opciones.tamano ?? 13.5;
    const ic = opciones.conIconoWhatsApp !== false;
    this.fuente(f, s, opciones.colorTexto);
    const lw = this.medirTexto(opciones.etiqueta);
    const iconoAncho = ic ? 18 : 0;
    const x0 = x + (w - lw - iconoAncho) / 2;
    if (ic) {
      this.iconoWhatsApp(
        x0 + 5.5,
        y + h / 2,
        5.6,
        opciones.colorTexto,
        opciones.relleno || "#ffffff",
      );
    }
    this.fuente(f, s, opciones.colorTexto);
    this.texto(opciones.etiqueta, x0 + iconoAncho, y + h / 2 + s * 0.35);
  }

  enlaceUrl(x: number, y: number, w: number, h: number, url: string): void {
    if (!url) return;
    this.doc.link(x, y, w, h, { url });
  }

  enlacePagina(x: number, y: number, w: number, h: number, numeroPagina: number): void {
    if (!numeroPagina || numeroPagina < 1) return;
    this.doc.link(x, y, w, h, { pageNumber: numeroPagina });
  }

  irAPagina(numeroPagina: number): void {
    this.doc.setPage(numeroPagina);
    this.paginaActual = numeroPagina;
  }

  numeroPaginaActual(): number {
    return this.paginaActual;
  }

  totalPaginas(): number {
    return this.doc.getNumberOfPages();
  }
}
