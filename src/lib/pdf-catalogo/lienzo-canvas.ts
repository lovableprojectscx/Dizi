/**
 * @file lienzo-canvas.ts
 * @description Implementación de `Lienzo` sobre HTML5 Canvas 2D para vista previa de portada
 * (Opción B de diseno.md §10). Usa los mismos TTF cargados vía FontFace y las mismas coordenadas 360×640 pt.
 */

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

function trazarRectRedondeado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export class LienzoCanvas implements Lienzo {
  readonly ancho = ANCHO_PAGINA;
  readonly alto = ALTO_PAGINA;

  private ctx: CanvasRenderingContext2D;
  private fuentes: MapaFuentesActivas;
  private imagenes: Map<string, CanvasImageSource>;
  private tamanoActual = 12;

  constructor(
    canvas: HTMLCanvasElement,
    fuentes: MapaFuentesActivas,
    imagenes: Map<string, CanvasImageSource>,
    escala = 2,
  ) {
    canvas.width = Math.round(ANCHO_PAGINA * escala);
    canvas.height = Math.round(ALTO_PAGINA * escala);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("No se pudo obtener el contexto 2D del canvas.");
    }
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    this.ctx = ctx;
    this.fuentes = fuentes;
    this.imagenes = imagenes;
  }

  pagina(colorFondo: string): void {
    this.rect(0, 0, this.ancho, this.alto, colorFondo);
  }

  rect(x: number, y: number, w: number, h: number, color: string, radio = 0): void {
    this.ctx.fillStyle = normalizarHex(color);
    if (radio > 0) {
      trazarRectRedondeado(this.ctx, x, y, w, h, radio);
      this.ctx.fill();
    } else {
      this.ctx.fillRect(x, y, w, h);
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
    this.ctx.strokeStyle = normalizarHex(color);
    this.ctx.lineWidth = grosor;
    if (radio > 0) {
      trazarRectRedondeado(this.ctx, x, y, w, h, radio);
      this.ctx.stroke();
    } else {
      this.ctx.strokeRect(x, y, w, h);
    }
  }

  circulo(cx: number, cy: number, r: number, color: string): void {
    this.ctx.fillStyle = normalizarHex(color);
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, r, 0, Math.PI * 2);
    this.ctx.fill();
  }

  circuloBorde(cx: number, cy: number, r: number, color: string, grosor = 0.8): void {
    this.ctx.strokeStyle = normalizarHex(color);
    this.ctx.lineWidth = grosor;
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, r, 0, Math.PI * 2);
    this.ctx.stroke();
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
    this.ctx.save();
    this.ctx.strokeStyle = normalizarHex(color);
    this.ctx.lineWidth = grosor;
    if (guiones && guiones.length > 0) {
      this.ctx.lineCap = "round";
      this.ctx.setLineDash(guiones);
    }
    this.ctx.beginPath();
    this.ctx.moveTo(x1, y1);
    this.ctx.lineTo(x2, y2);
    this.ctx.stroke();
    this.ctx.restore();
  }

  fuente(nombre: NombreFuentePdf, tamanoPt: number, color?: string): void {
    const resolved = this.fuentes.resolver(nombre);
    const weight = resolved.estilo === "bold" ? "bold " : "";
    this.tamanoActual = tamanoPt;
    this.ctx.font = `${weight}${tamanoPt}px "${resolved.familia}", sans-serif`;
    if (color) {
      this.ctx.fillStyle = normalizarHex(color);
    }
  }

  medirTexto(texto: string, espaciado = 0): number {
    if (!texto) return 0;
    const base = this.ctx.measureText(texto).width;
    return base + (espaciado ? espaciado * Math.max(0, texto.length - 1) : 0);
  }

  texto(texto: string, x: number, y: number, opciones: OpcionesTexto = {}): number {
    if (!texto) return 0;
    const a = opciones.alineacion ?? "l";
    const ls = opciones.espaciado ?? 0;
    const w = this.medirTexto(texto, ls);
    let drawX = a === "c" ? x - w / 2 : a === "r" ? x - w : x;
    this.ctx.textAlign = "left";
    this.ctx.textBaseline = "alphabetic";
    if (ls === 0) {
      this.ctx.fillText(texto, drawX, y);
    } else {
      for (const ch of Array.from(texto)) {
        this.ctx.fillText(ch, drawX, y);
        drawX += this.ctx.measureText(ch).width + ls;
      }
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
    const img = this.imagenes.get(foto.dataUrl);
    if (!img) return;
    const forma = opciones.forma ?? "rect";
    const radio = opciones.radio ?? 0;

    this.ctx.save();
    if (forma === "circle") {
      const r = Math.min(w, h) / 2;
      this.ctx.beginPath();
      this.ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
      this.ctx.clip();
    } else if (radio > 0) {
      trazarRectRedondeado(this.ctx, x, y, w, h, radio);
      this.ctx.clip();
    }
    this.ctx.drawImage(img, x, y, w, h);
    this.ctx.restore();
  }

  imagenDataUrl(
    dataUrl: string,
    _formato: "PNG" | "JPEG",
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const img = this.imagenes.get(dataUrl);
    if (!img) return;
    this.ctx.drawImage(img, x, y, w, h);
  }

  iconoWhatsApp(cx: number, cy: number, r: number, color: string, fondoPuntos: string): void {
    const c = normalizarHex(color);
    const bg = normalizarHex(fondoPuntos);
    this.circulo(cx, cy, r, c);
    this.ctx.fillStyle = c;
    this.ctx.beginPath();
    this.ctx.moveTo(cx - r * 0.98, cy + r * 1.02);
    this.ctx.lineTo(cx - r * 0.85, cy + r * 0.1);
    this.ctx.lineTo(cx - r * 0.1, cy + r * 0.85);
    this.ctx.closePath();
    this.ctx.fill();
    for (const k of [-0.42, 0, 0.42]) {
      this.circulo(cx + k * r, cy, r * 0.13, bg);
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
    void this.tamanoActual;
  }

  enlaceUrl(): void {
    // En vista previa canvas no hay enlaces PDF
  }

  enlacePagina(): void {
    // En vista previa canvas no hay enlaces PDF
  }

  irAPagina(): void {
    // Solo portada (página 1)
  }

  numeroPaginaActual(): number {
    return 1;
  }

  totalPaginas(): number {
    return 1;
  }
}

/**
 * Decodifica un dataURL a `HTMLImageElement` para que `LienzoCanvas` pueda dibujarlo síncronamente.
 */
export function decodificarDataUrlParaCanvas(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}
