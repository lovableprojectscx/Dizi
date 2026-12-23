/**
 * @file lienzo-pdf.ts
 * @description Implementación de `Lienzo` sobre jsPDF (360 × 640 pt).
 * Garantiza colores estrictamente de 6 cifras (#rrggbb) y sin NaN/undefined.
 */

import type { jsPDF } from "jspdf";
import { mezclar, normalizarHex } from "./color";
import type { MapaFuentesActivas, NombreFuentePdf } from "./fuentes";
import {
  ALTO_PAGINA,
  ANCHO_PAGINA,
  type Lienzo,
  type OpcionesBoton,
  type OpcionesTexto,
  type ParadaDegradado,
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

  private trazarArco(x: number, y: number, w: number, h: number, estilo: "F" | "S" | null): void {
    const r = Math.min(w / 2, h);
    const k = 0.5523 * r;
    const recta = Math.max(0, h - r);
    this.doc.lines(
      [
        [0, -recta],
        [0, -k, r - k, -r, r, -r],
        [k, 0, r, r - k, r, r],
        [0, recta],
        [-w, 0],
      ],
      x,
      y + h,
      [1, 1],
      estilo,
      true,
    );
  }

  arco(x: number, y: number, w: number, h: number, color: string): void {
    this.doc.setFillColor(normalizarHex(color));
    this.trazarArco(x, y, w, h, "F");
  }

  arcoBorde(x: number, y: number, w: number, h: number, color: string, grosor = 0.8): void {
    this.doc.setDrawColor(normalizarHex(color));
    this.doc.setLineWidth(grosor);
    this.trazarArco(x, y, w, h, "S");
  }

  poligono(puntos: Array<[number, number]>, color: string): void {
    if (puntos.length < 3) return;
    this.doc.setFillColor(normalizarHex(color));
    const v = puntos.slice(1).map((p, i) => [p[0] - puntos[i][0], p[1] - puntos[i][1]]);
    this.doc.lines(v, puntos[0][0], puntos[0][1], [1, 1], "F", true);
  }

  degradadoVertical(
    x: number,
    y: number,
    w: number,
    h: number,
    paradas: ParadaDegradado[],
  ): void {
    if (paradas.length === 0 || w <= 0 || h <= 0) return;
    const ordenadas = [...paradas].sort((a, b) => a.offset - b.offset);
    const pasos = 24;
    const altoBanda = h / pasos;
    for (let i = 0; i < pasos; i++) {
      const t = (i + 0.5) / pasos;
      let p0 = ordenadas[0];
      let p1 = ordenadas[ordenadas.length - 1];
      for (let j = 0; j < ordenadas.length - 1; j++) {
        if (t >= ordenadas[j].offset && t <= ordenadas[j + 1].offset) {
          p0 = ordenadas[j];
          p1 = ordenadas[j + 1];
          break;
        }
      }
      const span = p1.offset - p0.offset;
      const frac = span > 0 ? Math.max(0, Math.min(1, (t - p0.offset) / span)) : 0;
      const op = p0.opacidad + (p1.opacidad - p0.opacidad) * frac;
      if (op <= 0.005) continue;
      const col = mezclar(p0.color, p1.color, frac);
      this.opacidad(op, () => {
        this.rect(x, y + i * altoBanda, w, altoBanda + 0.5, col);
      });
    }
  }

  rotar(grados: number, cx: number, cy: number, fn: () => void): void {
    if (!grados) {
      fn();
      return;
    }
    const rad = (-grados * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const py = this.alto - cy;
    this.doc.saveGraphicsState();
    this.doc.setCurrentTransformationMatrix(
      this.doc.Matrix(c, s, -s, c, cx - c * cx + s * py, py - s * cx - c * py),
    );
    fn();
    this.doc.restoreGraphicsState();
  }

  opacidad(valor: number, fn: () => void): void {
    const v = Math.max(0, Math.min(1, valor));
    this.doc.saveGraphicsState();
    const docConGState = this.doc as unknown as {
      GState?: new (params: { opacity: number; "stroke-opacity"?: number }) => unknown;
      setGState?: (gs: unknown) => void;
    };
    if (docConGState.GState && docConGState.setGState) {
      docConGState.setGState(new docConGState.GState({ opacity: v, "stroke-opacity": v }));
    }
    fn();
    this.doc.restoreGraphicsState();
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
    if (opciones.soloBorde) {
      this.doc.setDrawColor(normalizarHex(opciones.soloBorde.color));
      this.doc.setLineWidth(opciones.soloBorde.grosor ?? 1);
      this.doc.text(texto, drawX, y, {
        ...(ls !== 0 ? { charSpace: ls } : {}),
        renderingMode: "stroke",
      });
    } else if (ls !== 0) {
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
    opciones: { forma?: "rect" | "circle" | "arch"; radio?: number } = {},
  ): void {
    const forma = opciones.forma ?? "rect";
    const radio = opciones.radio ?? 0;
    this.doc.saveGraphicsState();
    if (forma === "arch") {
      this.trazarArco(x, y, w, h, null);
      this.doc.clip();
      this.doc.discardPath();
    } else if (forma === "circle") {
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
