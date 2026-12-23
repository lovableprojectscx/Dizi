/**
 * @file pdf-audit.ts
 * @description Auditoría automática de PDFs para F75 (solo pruebas / devDependencies):
 * - Extrae texto, bounding boxes y enlaces con `pdfjs-dist` (Apache-2.0)
 * - Detecta colores de 8 cifras, `NaN` o `undefined` en streams descomprimidos
 * - Detecta texto fuera de la página (360×640 pt) y textos encimados entre sí
 * - Renderiza páginas con `@hyzyla/pdfium` (MIT) y compara contra PNG de un segundo motor
 * - Lee el QR con `jsqr` + `sharp`
 */

import zlib from "node:zlib";
import { PDFiumLibrary } from "@hyzyla/pdfium";
import jsQR from "jsqr";
import sharp from "sharp";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// Usar build legacy de pdfjs-dist para Node (sin depender de DOMMatrix del navegador)
const pdfjsLib = require("pdfjs-dist/legacy/build/pdf.mjs");

export interface CajaTexto {
  pagina: number;
  texto: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Tamaño efectivo de fuente en puntos PDF */
  tamanoPt: number;
  /** Ángulo de rotación en grados (0 = horizontal; distinto de 0 en stickers/cintas de Postal) */
  anguloDeg: number;
  /** Esquinas del rectángulo orientado (OBB) en coordenadas pantalla (origen arriba-izquierda) */
  esquinas: Array<[number, number]>;
}

function crearObbEncogido(
  x: number,
  yBaseScreen: number,
  w: number,
  h: number,
  ux: number,
  uy: number,
  vx: number,
  vy: number,
  margenX: number,
  margenY: number,
): Array<[number, number]> {
  const mx = Math.min(margenX, w * 0.2);
  const my = Math.min(margenY, h * 0.25);
  const w0 = Math.max(0.5, w - 2 * mx);
  const h0 = Math.max(0.5, h - 2 * my);
  const ox = x + ux * mx + vx * my;
  const oy = yBaseScreen + uy * mx + vy * my;
  return [
    [ox, oy],
    [ox + ux * w0, oy + uy * w0],
    [ox + ux * w0 + vx * h0, oy + uy * w0 + vy * h0],
    [ox + vx * h0, oy + vy * h0],
  ];
}

function obbsSeSolapan(polyA: Array<[number, number]>, polyB: Array<[number, number]>): boolean {
  const polys = [polyA, polyB];
  for (const poly of polys) {
    for (let i = 0; i < 4; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % 4];
      const ax = -(p2[1] - p1[1]);
      const ay = p2[0] - p1[0];
      const len = Math.hypot(ax, ay);
      if (len < 1e-6) continue;
      const nx = ax / len;
      const ny = ay / len;

      let minA = Infinity;
      let maxA = -Infinity;
      for (const p of polyA) {
        const proj = p[0] * nx + p[1] * ny;
        if (proj < minA) minA = proj;
        if (proj > maxA) maxA = proj;
      }

      let minB = Infinity;
      let maxB = -Infinity;
      for (const p of polyB) {
        const proj = p[0] * nx + p[1] * ny;
        if (proj < minB) minB = proj;
        if (proj > maxB) maxB = proj;
      }

      if (maxA <= minB || maxB <= minA) {
        return false;
      }
    }
  }
  return true;
}

export interface EnlaceExtraido {
  pagina: number;
  url?: string;
  destPagina?: number;
}

export interface CajaFoto {
  pagina: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ReporteAuditoriaPdf {
  paginas: number;
  textoCompleto: string;
  textoPorPagina: string[];
  enlaces: EnlaceExtraido[];
  colores8Cifras: string[];
  streamsConNan: number;
  streamsConUndefined: number;
  textosFueraDePagina: CajaTexto[];
  solapesTexto: Array<{ pagina: number; a: CajaTexto; b: CajaTexto }>;
  fotos: CajaFoto[];
  textosSobreFotos: Array<{ pagina: number; texto: CajaTexto; foto: CajaFoto }>;
  /** V6: cualquier texto por debajo del mínimo de 10.5 pt (tolerancia 0.05 pt) */
  textosMuyChicos: CajaTexto[];
  qrUrl: string | null;
}

function multiplicarMatrices(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

/**
 * Busca colores hex de 8 cifras, `NaN` o `undefined` en los streams de contenido del PDF.
 */
export function auditarStreamsPdf(pdfBytes: Uint8Array): {
  colores8Cifras: string[];
  streamsConNan: number;
  streamsConUndefined: number;
} {
  const buf = Buffer.from(pdfBytes);
  const raw = buf.toString("latin1");
  const colores8Cifras: string[] = [];
  let streamsConNan = 0;
  let streamsConUndefined = 0;

  // Buscar literales hex de 8 dígitos en el archivo entero
  const hex8Matches = raw.match(/#[0-9a-fA-F]{8}\b/g);
  if (hex8Matches) {
    colores8Cifras.push(...hex8Matches);
  }

  const streamRegex = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const startIdx = match.index + match[0].length;
    const endIdx = raw.indexOf("endstream", startIdx);
    if (endIdx === -1) break;
    const sliced = buf.subarray(startIdx, endIdx);
    let content: string | null = null;
    try {
      const inflated = zlib.inflateSync(sliced);
      content = inflated.toString("latin1");
    } catch {
      // Puede ser stream sin compresión o imagen JPEG (ignorar binarios JPEG)
      if (sliced[0] !== 0xff || sliced[1] !== 0xd8) {
        content = sliced.toString("latin1");
      }
    }
    if (!content) continue;
    // Ignorar streams de fuentes embebidas (TTF/CFF) o imágenes
    if (content.startsWith("\x00\x01\x00\x00") || content.includes("JFIF")) continue;

    if (/\bNaN\b/.test(content)) streamsConNan++;
    if (/\bundefined\b/.test(content)) streamsConUndefined++;
    const inStreamHex8 = content.match(/#[0-9a-fA-F]{8}\b/g);
    if (inStreamHex8) colores8Cifras.push(...inStreamHex8);
  }

  return { colores8Cifras, streamsConNan, streamsConUndefined };
}

/**
 * Audita texto, bounding boxes, solapes, límites de página y enlaces usando `pdfjs-dist`.
 */
export async function auditarPdf(
  pdfBytes: Uint8Array,
  opciones: { verificarQr?: boolean; toleranciaBordePt?: number } = {},
): Promise<ReporteAuditoriaPdf> {
  const tolerancia = opciones.toleranciaBordePt ?? 4;
  const streamReport = auditarStreamsPdf(pdfBytes);

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBytes),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const numPages: number = doc.numPages;

  const textoPorPagina: string[] = [];
  const enlaces: EnlaceExtraido[] = [];
  const textosFueraDePagina: CajaTexto[] = [];
  const solapesTexto: Array<{ pagina: number; a: CajaTexto; b: CajaTexto }> = [];
  const fotos: CajaFoto[] = [];
  const textosSobreFotos: Array<{ pagina: number; texto: CajaTexto; foto: CajaFoto }> = [];
  const textosMuyChicos: CajaTexto[] = [];

  for (let p = 1; p <= numPages; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const pw = viewport.width;
    const ph = viewport.height;

    const textContent = await page.getTextContent();
    const cajas: Array<{ caja: CajaTexto; obbInterno: Array<[number, number]> }> = [];
    const partes: string[] = [];

    for (const item of textContent.items as Array<{
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
    }>) {
      const str = (item.str || "").trim();
      if (!str || !item.transform) continue;
      partes.push(str);
      const [ta, tb, , td, te, tf] = item.transform;
      const scaleX = Math.hypot(ta, tb) || 1;
      // Vector unitario a lo largo de la línea base en coordenadas pantalla (Y hacia abajo)
      const ux = ta / scaleX;
      const uy = -tb / scaleX;
      // Vector unitario hacia arriba del texto en coordenadas pantalla (perpendicular a u)
      const vx = uy;
      const vy = -ux;

      const anguloDeg = +(Math.atan2(uy, ux) * (180 / Math.PI)).toFixed(2);
      const tamanoPt = +Math.hypot(item.transform[2], td).toFixed(2);
      const h = Math.max(4, Math.abs(item.height || tamanoPt || 10));
      const w = Math.max(1, item.width || 1);
      const yBaseScreen = ph - tf;

      const esquinas: Array<[number, number]> = [
        [te, yBaseScreen],
        [te + ux * w, yBaseScreen + uy * w],
        [te + ux * w + vx * h, yBaseScreen + uy * w + vy * h],
        [te + vx * h, yBaseScreen + vy * h],
      ];

      const xs = esquinas.map((pt) => pt[0]);
      const ys = esquinas.map((pt) => pt[1]);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);

      const caja: CajaTexto = {
        pagina: p,
        texto: str,
        x: minX,
        y: minY,
        w: maxX - minX,
        h: maxY - minY,
        tamanoPt,
        anguloDeg,
        esquinas,
      };
      if (tamanoPt > 0 && tamanoPt < 10.45) {
        textosMuyChicos.push(caja);
      }
      // Encoger ligeramente el OBB (1.25 pt en ancho, 18% en altura) para evitar falsos positivos de kerning
      const obbInterno = crearObbEncogido(te, yBaseScreen, w, h, ux, uy, vx, vy, 1.25, h * 0.18);
      cajas.push({ caja, obbInterno });

      if (
        minX < -tolerancia ||
        maxX > pw + tolerancia ||
        minY < -tolerancia ||
        maxY > ph + tolerancia
      ) {
        textosFueraDePagina.push(caja);
      }
    }

    textoPorPagina.push(partes.join(" "));

    // Detectar solapes significativos usando SAT sobre OBB (soporta textos horizontales y girados de Postal)
    for (let i = 0; i < cajas.length; i++) {
      for (let j = i + 1; j < cajas.length; j++) {
        const a = cajas[i];
        const b = cajas[j];
        // Filtro rápido AABB antes de SAT
        if (
          a.caja.x + a.caja.w <= b.caja.x ||
          b.caja.x + b.caja.w <= a.caja.x ||
          a.caja.y + a.caja.h <= b.caja.y ||
          b.caja.y + b.caja.h <= a.caja.y
        ) {
          continue;
        }
        if (obbsSeSolapan(a.obbInterno, b.obbInterno)) {
          solapesTexto.push({ pagina: p, a: a.caja, b: b.caja });
        }
      }
    }

    // A3: Extraer bounding boxes de fotos (paintImageXObject / paintInlineImageXObject) y detectar textos encima
    const opList = await page.getOperatorList();
    const OPS = pdfjsLib.OPS;
    const pilaCtm: number[][] = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    const fotosPagina: CajaFoto[] = [];
    for (let idx = 0; idx < opList.fnArray.length; idx++) {
      const fn = opList.fnArray[idx];
      const args = opList.argsArray[idx];
      if (fn === OPS.save) {
        pilaCtm.push([...ctm]);
      } else if (fn === OPS.restore) {
        ctm = pilaCtm.pop() ?? [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.transform && Array.isArray(args) && args.length === 6) {
        ctm = multiplicarMatrices(ctm, args as number[]);
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageXObjectRepeat
      ) {
        // Un XObject de imagen en PDF ocupa [0,0]..[1,1] en espacio de usuario transformado por ctm
        const pts: Array<[number, number]> = [
          [ctm[4], ph - ctm[5]],
          [ctm[0] + ctm[4], ph - (ctm[1] + ctm[5])],
          [ctm[2] + ctm[4], ph - (ctm[3] + ctm[5])],
          [ctm[0] + ctm[2] + ctm[4], ph - (ctm[1] + ctm[3] + ctm[5])],
        ];
        const xs = pts.map((pt) => pt[0]);
        const ys = pts.map((pt) => pt[1]);
        const fx = Math.min(...xs);
        const fy = Math.min(...ys);
        const fw = Math.max(...xs) - fx;
        const fh = Math.max(...ys) - fy;
        // Ignorar imágenes minúsculas (iconos) o el QR del cierre
        if (fw >= 40 && fh >= 40) {
          const cf: CajaFoto = { pagina: p, x: fx, y: fy, w: fw, h: fh };
          fotosPagina.push(cf);
          fotos.push(cf);
        }
      }
    }

    for (const item of cajas) {
      const t = item.caja;
      for (const f of fotosPagina) {
        const ox = Math.min(t.x + t.w, f.x + f.w) - Math.max(t.x, f.x);
        const oy = Math.min(t.y + t.h, f.y + f.h) - Math.max(t.y, f.y);
        if (ox > 2 && oy > 2) {
          textosSobreFotos.push({ pagina: p, texto: t, foto: f });
        }
      }
    }

    // Extraer enlaces (externos URL e internos GoTo)
    const annotations = await page.getAnnotations();
    for (const ann of annotations as Array<{
      subtype?: string;
      url?: string;
      dest?: unknown;
    }>) {
      if (ann.subtype !== "Link") continue;
      if (ann.url) {
        enlaces.push({ pagina: p, url: ann.url });
      } else if (ann.dest) {
        let destArr = ann.dest;
        if (typeof destArr === "string") {
          destArr = await doc.getDestination(destArr);
        }
        if (Array.isArray(destArr) && destArr[0]) {
          try {
            const pageIdx = await doc.getPageIndex(destArr[0]);
            enlaces.push({ pagina: p, destPagina: pageIdx + 1 });
          } catch {
            // ignorar destino no resuelto
          }
        }
      }
    }
  }

  let qrUrl: string | null = null;
  if (opciones.verificarQr !== false) {
    const pngs = await renderizarPdfConPdfium(pdfBytes, { paginas: [numPages], scale: 2 });
    if (pngs[0]) {
      qrUrl = await decodificarQrDePng(pngs[0]);
    }
  }

  if (typeof doc.destroy === "function") {
    await doc.destroy();
  } else if (typeof loadingTask.destroy === "function") {
    await loadingTask.destroy();
  }

  return {
    paginas: numPages,
    textoCompleto: textoPorPagina.join("\n"),
    textoPorPagina,
    enlaces,
    colores8Cifras: streamReport.colores8Cifras,
    streamsConNan: streamReport.streamsConNan,
    streamsConUndefined: streamReport.streamsConUndefined,
    textosFueraDePagina,
    solapesTexto,
    fotos,
    textosSobreFotos,
    textosMuyChicos,
    qrUrl,
  };
}

let pdfiumPromise: Promise<PDFiumLibrary> | null = null;
function obtenerPdfium(): Promise<PDFiumLibrary> {
  if (!pdfiumPromise) {
    pdfiumPromise = PDFiumLibrary.init();
  }
  return pdfiumPromise;
}

/**
 * Renderiza páginas de un PDF a PNG usando `@hyzyla/pdfium` (MIT, WASM).
 */
export async function renderizarPdfConPdfium(
  pdfBytes: Uint8Array,
  opciones: { paginas?: number[]; scale?: number } = {},
): Promise<Buffer[]> {
  const lib = await obtenerPdfium();
  const doc = await lib.loadDocument(pdfBytes);
  const scale = opciones.scale ?? 2;
  const total = doc.getPageCount();
  const indices = opciones.paginas
    ? opciones.paginas.map((p) => p - 1).filter((idx) => idx >= 0 && idx < total)
    : Array.from({ length: total }, (_, i) => i);

  const resultados: Buffer[] = [];
  for (const idx of indices) {
    const page = doc.getPage(idx);
    const img = await page.render({
      scale,
      render: async (opt) =>
        sharp(opt.data, {
          raw: { width: opt.width, height: opt.height, channels: 4 },
        })
          .png()
          .toBuffer(),
    });
    resultados.push(Buffer.from(img.data));
  }
  doc.destroy();
  return resultados;
}

/**
 * Decodifica un código QR presente en un PNG usando `jsqr` + `sharp`.
 */
export async function decodificarQrDePng(pngBuffer: Buffer): Promise<string | null> {
  const { data, info } = await sharp(pngBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  return code?.data ?? null;
}

/**
 * Compara dos PNGs (ej. PDFium vs PDF.js, o LienzoCanvas vs PDF pág. 1)
 * devolviendo la diferencia media por canal (0–100 %) y el % de píxeles con delta > 25.
 */
export async function compararImagenesPng(
  pngA: Buffer,
  pngB: Buffer,
): Promise<{ maePct: number; diffPixelsPct: number; width: number; height: number }> {
  const metaA = await sharp(pngA).metadata();
  const width = metaA.width || 720;
  const height = metaA.height || 1280;

  const [rawA, rawB] = await Promise.all([
    sharp(pngA).resize(width, height).removeAlpha().raw().toBuffer(),
    sharp(pngB).resize(width, height).removeAlpha().raw().toBuffer(),
  ]);

  let sumAbs = 0;
  let diffPixels = 0;
  const totalPixels = width * height;

  for (let i = 0; i < totalPixels; i++) {
    const off = i * 3;
    const dr = Math.abs(rawA[off] - rawB[off]);
    const dg = Math.abs(rawA[off + 1] - rawB[off + 1]);
    const db = Math.abs(rawA[off + 2] - rawB[off + 2]);
    sumAbs += (dr + dg + db) / 3;
    if (dr > 25 || dg > 25 || db > 25) {
      diffPixels++;
    }
  }

  return {
    maePct: +((sumAbs / totalPixels / 255) * 100).toFixed(2),
    diffPixelsPct: +((diffPixels / totalPixels) * 100).toFixed(2),
    width,
    height,
  };
}

/**
 * Arma una hoja de contacto PNG horizontal/grilla con las páginas de un PDF para inspección visual.
 */
export async function crearLaminaContacto(
  pngs: Buffer[],
  cols = 5,
  thumbW = 360,
  thumbH = 640,
  gap = 16,
): Promise<Buffer> {
  const rows = Math.ceil(pngs.length / cols);
  const totalW = cols * thumbW + (cols + 1) * gap;
  const totalH = rows * thumbH + (rows + 1) * gap;

  const resized = await Promise.all(
    pngs.map((buf) => sharp(buf).resize(thumbW, thumbH, { fit: "contain", background: "#e5e7eb" }).png().toBuffer()),
  );

  const composites = resized.map((input, idx) => ({
    input,
    left: gap + (idx % cols) * (thumbW + gap),
    top: gap + Math.floor(idx / cols) * (thumbH + gap),
  }));

  return sharp({
    create: {
      width: totalW,
      height: totalH,
      channels: 4,
      background: { r: 243, g: 244, b: 246, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toBuffer();
}
