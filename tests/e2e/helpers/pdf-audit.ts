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
}

export interface EnlaceExtraido {
  pagina: number;
  url?: string;
  destPagina?: number;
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
  qrUrl: string | null;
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

  for (let p = 1; p <= numPages; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const pw = viewport.width;
    const ph = viewport.height;

    const textContent = await page.getTextContent();
    const cajas: CajaTexto[] = [];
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
      const x = item.transform[4];
      const yBase = item.transform[5]; // origen abajo-izquierda en PDF
      const h = Math.max(4, Math.abs(item.height || item.transform[3] || 10));
      const w = Math.max(1, item.width || 1);
      const yTop = ph - yBase - h;

      const caja: CajaTexto = { pagina: p, texto: str, x, y: yTop, w, h };
      cajas.push(caja);

      if (
        x < -tolerancia ||
        x + w > pw + tolerancia ||
        yTop < -tolerancia ||
        yTop + h > ph + tolerancia
      ) {
        textosFueraDePagina.push(caja);
      }
    }

    textoPorPagina.push(partes.join(" "));

    // Detectar solapes significativos entre cajas de texto distintas en la misma página
    for (let i = 0; i < cajas.length; i++) {
      for (let j = i + 1; j < cajas.length; j++) {
        const a = cajas[i];
        const b = cajas[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        // Requerir intersección real (> 2 pt en X y > 35% de la altura menor en Y) para evitar falsos positivos de kerning
        const minH = Math.min(a.h, b.h);
        if (ox > 2.5 && oy > minH * 0.35) {
          solapesTexto.push({ pagina: p, a, b });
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
