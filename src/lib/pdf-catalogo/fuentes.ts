/**
 * @file fuentes.ts
 * @description Descarga bajo demanda, validación de firma binaria y registro de fuentes TTF
 * para jsPDF y Canvas (diseno.md §4 y §10).
 * Si una fuente falla o el servidor devuelve HTML (fallback SPA 200), cae limpiamente a Helvetica.
 */

import type { jsPDF } from "jspdf";
import type { EstiloPdf } from "./tipos";

export type NombreFuentePdf =
  | "outfitm"
  | "outfitb"
  | "serif"
  | "sans"
  | "sansb"
  | "italiana"
  | "jost"
  | "jostb"
  | "anton"
  | "pacifico"
  | "caveat";

export const FUENTES_POR_ESTILO: Record<EstiloPdf, NombreFuentePdf[]> = {
  vitrina: ["outfitm", "outfitb"],
  revista: ["serif", "sans", "sansb"],
  arco: ["italiana", "jost", "jostb"],
  bloques: ["anton", "sans", "sansb"],
  postal: ["pacifico", "caveat", "outfitm", "outfitb"],
};

const cacheBinario = new Map<NombreFuentePdf, ArrayBuffer>();
const cacheBase64 = new Map<NombreFuentePdf, string>();
const fuentesCanvasRegistradas = new Set<string>();

/**
 * Valida los primeros 4 bytes para confirmar que es un archivo TTF (00 01 00 00 / 'true')
 * o OTF ('OTTO') real, y NO el index.html de la SPA devuelto con código 200.
 */
export function esFuenteTtfValida(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 12) return false;
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];
  const esTrueType = b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00;
  const esTrueTag = b0 === 0x74 && b1 === 0x72 && b2 === 0x75 && b3 === 0x65; // "true"
  const esOpenType = b0 === 0x4f && b1 === 0x54 && b2 === 0x54 && b3 === 0x4f; // "OTTO"
  return esTrueType || esTrueTag || esOpenType;
}

export function arrayBufferABase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(bin);
}

export async function cargarFuenteBinario(
  nombre: NombreFuentePdf,
  options: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<ArrayBuffer | null> {
  if (cacheBinario.has(nombre)) {
    return cacheBinario.get(nombre)!;
  }

  const base = (options.baseUrl ?? "/fonts/pdf").replace(/\/+$/, "");
  const url = `${base}/${nombre}.ttf`;

  try {
    const res = await fetch(url, { signal: options.signal });
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!esFuenteTtfValida(bytes)) {
      return null;
    }
    cacheBinario.set(nombre, buffer);
    return buffer;
  } catch {
    return null;
  }
}

export interface MapaFuentesActivas {
  /** Resuelve un nombre lógico a la fuente realmente registrada (o "helvetica" si falló) */
  resolver: (nombre: NombreFuentePdf) => { familia: string; estilo: "normal" | "bold" };
  cargadas: NombreFuentePdf[];
  fallidas: NombreFuentePdf[];
}

/**
 * Descarga y registra en `doc` (jsPDF) solo las fuentes del estilo elegido.
 */
export async function cargarYRegistrarFuentesPdf(
  doc: jsPDF,
  estilo: EstiloPdf,
  options: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<MapaFuentesActivas> {
  const requeridas = FUENTES_POR_ESTILO[estilo] || FUENTES_POR_ESTILO.vitrina;
  const cargadas: NombreFuentePdf[] = [];
  const fallidas: NombreFuentePdf[] = [];

  await Promise.all(
    requeridas.map(async (nombre) => {
      const buf = await cargarFuenteBinario(nombre, options);
      if (!buf) {
        fallidas.push(nombre);
        return;
      }
      try {
        let b64 = cacheBase64.get(nombre);
        if (!b64) {
          b64 = arrayBufferABase64(buf);
          cacheBase64.set(nombre, b64);
        }
        const archivo = `${nombre}.ttf`;
        doc.addFileToVFS(archivo, b64);
        doc.addFont(archivo, nombre, "normal");
        cargadas.push(nombre);
      } catch {
        fallidas.push(nombre);
      }
    }),
  );

  const setCargadas = new Set(cargadas);

  return {
    cargadas,
    fallidas,
    resolver: (nombre) => {
      if (setCargadas.has(nombre)) {
        return { familia: nombre, estilo: "normal" };
      }
      // Respaldo: Helvetica de jsPDF (WinAnsi conserva tildes y eñes si no se usa safe())
      const esNegrita = nombre.endsWith("b") || nombre === "anton";
      return { familia: "helvetica", estilo: esNegrita ? "bold" : "normal" };
    },
  };
}

/**
 * Registra los mismos TTF en `document.fonts` vía FontFace para que `LienzoCanvas`
 * pinte la vista previa de portada con la tipografía real del PDF (Opción B).
 */
export async function cargarFuentesCanvas(
  estilo: EstiloPdf,
  options: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<MapaFuentesActivas> {
  const requeridas = FUENTES_POR_ESTILO[estilo] || FUENTES_POR_ESTILO.vitrina;
  const cargadas: NombreFuentePdf[] = [];
  const fallidas: NombreFuentePdf[] = [];

  await Promise.all(
    requeridas.map(async (nombre) => {
      const familiaCss = `dizi-pdf-${nombre}`;
      if (fuentesCanvasRegistradas.has(familiaCss)) {
        cargadas.push(nombre);
        return;
      }
      const buf = await cargarFuenteBinario(nombre, options);
      if (!buf || typeof FontFace === "undefined" || typeof document === "undefined") {
        fallidas.push(nombre);
        return;
      }
      try {
        const face = new FontFace(familiaCss, buf.slice(0));
        await face.load();
        document.fonts.add(face);
        fuentesCanvasRegistradas.add(familiaCss);
        cargadas.push(nombre);
      } catch {
        fallidas.push(nombre);
      }
    }),
  );

  const setCargadas = new Set(cargadas);

  return {
    cargadas,
    fallidas,
    resolver: (nombre) => {
      if (setCargadas.has(nombre)) {
        return { familia: `dizi-pdf-${nombre}`, estilo: "normal" };
      }
      const esNegrita = nombre.endsWith("b") || nombre === "anton";
      return { familia: "sans-serif", estilo: esNegrita ? "bold" : "normal" };
    },
  };
}

export function _limpiarCacheFuentesParaTest(): void {
  cacheBinario.clear();
  cacheBase64.clear();
  fuentesCanvasRegistradas.clear();
}
