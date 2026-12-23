/**
 * @file estilos/postal.ts
 * @description Estilo Postal del catálogo en PDF (RF-75.2, diseno.md §3 y §12).
 * Referencia visual: `ref-arco-bloques-postal.cjs`, `ref-muchos-productos.cjs`
 * y `ref-arco-bloques-postal-casos-especiales.cjs`.
 */

import { legible, mezclar, oscurecerParaBlanco } from "../color";
import type { Lienzo } from "../lienzo";
import {
  ajustarTamanoUnaLinea,
  partirLineas,
  truncarLinea,
} from "../texto";
import type {
  Bloque,
  DatosPdf,
  FotoProcesada,
  PlanPaginas,
  ProductoPdf,
} from "../tipos";
import {
  COLOR_BOTON_WA,
  crearMedidor,
  dibujarCierreVendedoresComun,
  dibujarLineaMayorComun,
  dibujarPieComun,
  type RecursosDibujo,
} from "./comun";

export interface PaletaPostal {
  brandRaw: string;
  bg: string;
  dp: string;
  onDp: "#ffffff";
  ink: string;
  sub: string;
  amarillo: string;
  sobreAmarillo: string;
  wa: string;
  waText: string;
  cardAnchaBg: string;
  lineaPunteada: string;
  placeholderBg: string;
  confeti1: string;
}

export function construirPaletaPostal(brandColor: string): PaletaPostal {
  const bg = mezclar(brandColor, "#fff8ef", 0.86);
  // Garantizar que `dp` tenga >= 4.6:1 sobre `bg`, sobre `#ffffff` y para texto `#ffffff` encima
  const dpBase = legible(brandColor, bg, 4.6);
  const dp = oscurecerParaBlanco(legible(dpBase, "#ffffff", 4.6), 4.6);
  const ink = "#3a2a2a";
  const sub = legible("#6f5a58", bg, 4.6);
  const amarillo = "#ffd564";
  const sobreAmarillo = "#3a2200";
  const wa = COLOR_BOTON_WA;
  const waText = "#ffffff";
  const cardAnchaBg = mezclar(bg, "#ffffff", 0.6);
  const lineaPunteada = mezclar(dp, bg, 0.4);
  const placeholderBg = mezclar(brandColor, "#ffffff", 0.82);
  const confeti1 = mezclar(brandColor, bg, 0.35);

  return {
    brandRaw: brandColor,
    bg,
    dp,
    onDp: "#ffffff",
    ink,
    sub,
    amarillo,
    sobreAmarillo,
    wa,
    waText,
    cardAnchaBg,
    lineaPunteada,
    placeholderBg,
    confeti1,
  };
}

/**
 * Confeti determinista que NUNCA se dibuja dentro de la zona de exclusión `excluirY`
 * donde hay texto (diseno.md §12).
 */
function dibujarConfeti(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  seed: number,
  cantidad: number,
  y0 = 0,
  y1 = lienzo.alto,
  excluirY?: [number, number],
): void {
  const W = lienzo.ancho;
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const colores = [paleta.confeti1, paleta.amarillo, "#ffffff"];
  for (let i = 0; i < cantidad; i++) {
    const x = rnd() * W;
    const y = y0 + rnd() * (y1 - y0);
    const k = rnd();
    if (excluirY && x > 10 && x < W - 10 && y > excluirY[0] && y < excluirY[1]) {
      continue;
    }
    const c = colores[i % 3];
    if (k < 0.5) {
      lienzo.circulo(x, y, 2 + rnd() * 3.2, c);
    } else {
      const q = 3 + rnd() * 2.8;
      lienzo.poligono(
        [
          [x, y - q],
          [x + q, y + q * 0.7],
          [x - q, y + q * 0.7],
        ],
        c,
      );
    }
  }
}

function dibujarPolaroid(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  foto: FotoProcesada | null | undefined,
  cx: number,
  cy: number,
  w: number,
  deg: number,
  extraAbajo = 0,
  inicial = "D",
): void {
  const pad = w * 0.055;
  const iw = w - 2 * pad;
  const h = iw + 2 * pad + extraAbajo;
  lienzo.rotar(deg, cx, cy, () => {
    const x = cx - w / 2;
    const y = cy - h / 2;
    lienzo.opacidad(0.13, () => {
      lienzo.rect(x + 3, y + 5, w, h, "#3a1a1a", 3);
    });
    lienzo.rect(x, y, w, h, "#ffffff", 3);
    if (foto) {
      lienzo.foto(foto, x + pad, y + pad, iw, iw);
    } else {
      lienzo.rect(x + pad, y + pad, iw, iw, paleta.placeholderBg);
      const letra = (inicial.trim().charAt(0) || "D").toUpperCase();
      const s = Math.max(24, Math.min(88, Math.round(iw * 0.45)));
      lienzo.fuente("pacifico", s, paleta.dp);
      lienzo.texto(letra, cx, y + pad + iw * 0.64, { alineacion: "c" });
    }
    if (w > 90) {
      lienzo.opacidad(0.72, () => {
        lienzo.rect(cx - w * 0.13, y - 9, w * 0.26, 18, paleta.amarillo);
      });
    }
  });
}

/**
 * Sticker de precio de Postal:
 * - Con precio: sello dentado de 16 puntas en `dp` con texto `#ffffff`, mínimo 10.5 pt (RF-75.1, V6).
 * - Si el precio anterior no entra a >= 10.5 pt ni creciendo el sticker, devuelve `false` para que el
 *   llamador lo dibuje tachado debajo del nombre.
 * - Sin precio ("A consultar"): cinta alargada (diseno.md §12) para que nunca quede apretado.
 */
function dibujarStickerPrecio(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  prod: ProductoPdf,
  cx: number,
  cy: number,
  rr: number,
  deg = 0,
): boolean {
  let precioOriginalEnSticker = !prod.precioOriginalTexto;

  lienzo.rotar(deg, cx, cy, () => {
    if (prod.precio === null) {
      const s = Math.max(11, Math.min(16, rr * 0.36));
      lienzo.fuente("outfitb", s, paleta.onDp);
      const w = lienzo.medirTexto(prod.precioTexto) + s * 1.5;
      const h = s * 1.95;
      lienzo.rect(cx - w / 2, cy - h / 2, w, h, paleta.dp, h / 2);
      lienzo.fuente("outfitb", s, paleta.onDp);
      lienzo.texto(prod.precioTexto, cx, cy + s * 0.35, { alineacion: "c" });
      precioOriginalEnSticker = true;
      return;
    }

    const MIN_PT = 10.5;
    const medBold = crearMedidor(lienzo, "outfitb");
    const medOut = crearMedidor(lienzo, "outfitm");

    // V6: el texto nunca baja de 10.5 pt; el sticker crece lo necesario dentro del margen seguro
    const rrMax = rr <= 26 ? 34 : 54;
    const wPrMin = medBold(prod.precioTexto, MIN_PT);
    const rrParaPrecio = Math.max(rr, Math.ceil(wPrMin / 1.56));

    let incluirOrigEnSticker = false;
    let rrEf = Math.min(rrMax, rrParaPrecio);

    if (prod.precioOriginalTexto) {
      const wOrigMin = medOut(prod.precioOriginalTexto, MIN_PT);
      const rrConOrig = Math.max(rrParaPrecio, Math.ceil(wOrigMin / 1.48));
      if (rrConOrig <= rrMax) {
        rrEf = rrConOrig;
        incluirOrigEnSticker = true;
      }
    }
    precioOriginalEnSticker = incluirOrigEnSticker;

    const maxWPrecio = rrEf * 1.56;
    const maxWOrig = rrEf * 1.48;
    // V6: si el sticker creció en tarjeta, subir su centro para no acercarse al nombre del producto
    const cyEf = rr <= 26 && rrEf > rr ? cy - (rrEf - rr) * 0.95 : cy;

    const puntas = 16;
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < puntas * 2; i++) {
      const a = (i * Math.PI) / puntas;
      const q = i % 2 ? rrEf : rrEf * 1.13;
      pts.push([cx + Math.cos(a) * q, cyEf + Math.sin(a) * q]);
    }
    lienzo.poligono(pts, paleta.dp);

    const sPr = ajustarTamanoUnaLinea(
      prod.precioTexto,
      maxWPrecio,
      Math.max(MIN_PT, rrEf * 0.58),
      MIN_PT,
      medBold,
    );
    lienzo.fuente("outfitb", sPr, paleta.onDp);
    lienzo.texto(prod.precioTexto, cx, cyEf + (incluirOrigEnSticker ? 0 : rrEf * 0.2), {
      alineacion: "c",
    });

    if (incluirOrigEnSticker && prod.precioOriginalTexto) {
      const sOrig = ajustarTamanoUnaLinea(
        prod.precioOriginalTexto,
        maxWOrig,
        Math.max(MIN_PT, rrEf * 0.3),
        MIN_PT,
        medOut,
      );
      lienzo.fuente("outfitm", sOrig, paleta.onDp);
      const w2 = lienzo.texto(prod.precioOriginalTexto, cx, cyEf + rrEf * 0.42, { alineacion: "c" });
      lienzo.linea(
        cx - w2 / 2 - 1,
        cyEf + rrEf * 0.42 - sOrig * 0.3,
        cx + w2 / 2 + 1,
        cyEf + rrEf * 0.42 - sOrig * 0.3,
        paleta.onDp,
        0.8,
      );
    }
  });

  return precioOriginalEnSticker;
}

function dibujarCintaOferta(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  etiqueta: string | null,
  cx: number,
  cy: number,
  tamano = 12,
  deg = -6,
): void {
  if (!etiqueta) return;
  lienzo.rotar(deg, cx, cy, () => {
    lienzo.fuente("outfitb", tamano, paleta.sobreAmarillo);
    const w = lienzo.medirTexto(etiqueta) + tamano * 1.4;
    const h = tamano * 1.85;
    lienzo.rect(cx - w / 2, cy - h / 2, w, h, paleta.amarillo, 4);
    lienzo.fuente("outfitb", tamano, paleta.sobreAmarillo);
    lienzo.texto(etiqueta, cx, cy + tamano * 0.35, { alineacion: "c" });
  });
}

/**
 * Portada de Postal (compartida por LienzoPdf y LienzoCanvas).
 * 3+ fotos → 3 polaroids; 2 fotos → 2; 1 foto → 1 grande; 0 → 1 polaroid con inicial (diseno.md §12).
 */
export function dibujarPortadaPostal(
  lienzo: Lienzo,
  datos: DatosPdf,
  recursos: Pick<RecursosDibujo, "fotoPortada" | "fotosPortadaExtra" | "logo">,
): void {
  const paleta = construirPaletaPostal(datos.colorMarca);
  const W = lienzo.ancho;

  lienzo.pagina(paleta.bg);
  dibujarConfeti(lienzo, paleta, 77, 32, 0, 415);

  const fotos: FotoProcesada[] = [];
  if (recursos.fotoPortada) fotos.push(recursos.fotoPortada);
  if (recursos.fotosPortadaExtra) {
    for (const f of recursos.fotosPortadaExtra) {
      if (fotos.length < 3) fotos.push(f);
    }
  }

  const inicial = (datos.nombre.trim().charAt(0) || "D").toUpperCase();
  if (fotos.length >= 3) {
    dibujarPolaroid(lienzo, paleta, fotos[1], 92, 170, 176, -11, 0, inicial);
    dibujarPolaroid(lienzo, paleta, fotos[2], 272, 190, 176, 9, 0, inicial);
    dibujarPolaroid(lienzo, paleta, fotos[0], 180, 268, 226, -3, 0, inicial);
  } else if (fotos.length === 2) {
    dibujarPolaroid(lienzo, paleta, fotos[1], 248, 160, 190, 8, 0, inicial);
    dibujarPolaroid(lienzo, paleta, fotos[0], 142, 272, 230, -5, 0, inicial);
  } else {
    dibujarPolaroid(lienzo, paleta, fotos[0] ?? null, 180, 216, 276, -3, 0, inicial);
  }

  // Nombre de la tienda en Pacifico
  const medPac = crearMedidor(lienzo, "pacifico");
  const sUna = ajustarTamanoUnaLinea(datos.nombre, W - 44, 62, 28, medPac);
  let lineasNombre: string[];
  let tamNombre = sUna;
  if (medPac(datos.nombre, sUna) <= W - 44) {
    lineasNombre = [datos.nombre];
  } else {
    const res = partirLineas(datos.nombre, W - 44, 2, 32, medPac, 18);
    lineasNombre = res.lineas;
    tamNombre = res.tamano;
  }

  const yNombre = lineasNombre.length === 1 ? 476 : 458;
  const lh = tamNombre * 1.15;
  lienzo.fuente("pacifico", tamNombre, paleta.dp);
  lineasNombre.forEach((linea, idx) => {
    lienzo.texto(linea, W / 2, yNombre + idx * lh, { alineacion: "c" });
  });

  if (datos.frase) {
    const medOut = crearMedidor(lienzo, "outfitm");
    const yFrase = yNombre + (lineasNombre.length - 1) * lh + 36;
    const resFrase = partirLineas(
      datos.frase,
      W - 56,
      lineasNombre.length === 1 ? 2 : 1,
      14.5,
      medOut,
      11,
    );
    lienzo.fuente("outfitm", resFrase.tamano, paleta.ink);
    resFrase.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, W / 2, yFrase + idx * (resFrase.tamano * 1.18), { alineacion: "c" });
    });
  }

  // Píldora de campaña
  const medBold = crearMedidor(lienzo, "outfitb");
  const sCamp = ajustarTamanoUnaLinea(datos.campana, W - 96, 13.5, 11, medBold);
  const campTxt = truncarLinea(datos.campana, W - 96, sCamp, medBold);
  lienzo.fuente("outfitb", sCamp, paleta.onDp);
  const wPill = lienzo.medirTexto(campTxt) + 40;
  lienzo.rect((W - wPill) / 2, 550, wPill, 38, paleta.dp, 19);
  lienzo.fuente("outfitb", sCamp, paleta.onDp);
  lienzo.texto(campTxt, W / 2, 573.5, { alineacion: "c" });
}

function dibujarPie(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  datos: DatosPdf,
  plan: PlanPaginas,
  numeroPagina: number,
  mostrarVerCategorias = true,
): void {
  dibujarPieComun(lienzo, datos, plan, numeroPagina, {
    fuenteNormal: "outfitm",
    fuenteNegrita: "outfitb",
    colorTexto: paleta.sub,
    colorVerCategorias: paleta.dp,
    mostrarVerCategorias,
    margenX: 20,
    yTexto: lienzo.alto - 14,
  });
}

function dibujarPaginaGrande(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "grande" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const prod = pagina.producto;
  const d = (pagina.indiceGrande ?? 0) % 2 === 0 ? 1 : -1;

  lienzo.pagina(paleta.bg);
  dibujarConfeti(lienzo, paleta, 11 + pagina.numero * 7, 18, 0, 385);

  const foto = recursos.fotosPorClave.get(`hero:${prod.id}`);
  dibujarPolaroid(lienzo, paleta, foto, W / 2, 194, 286, -2.5 * d, 0, prod.nombre);

  const cxSticker =
    d > 0 ? W - (prod.precio === null ? 86 : 62) : prod.precio === null ? 86 : 62;
  const origEnStickerHero = dibujarStickerPrecio(
    lienzo,
    paleta,
    prod,
    cxSticker,
    356,
    45,
    prod.precio === null ? -4 * d : 9 * d,
  );
  dibujarCintaOferta(lienzo, paleta, prod.etiquetaOferta, d > 0 ? 58 : W - 58, 56, 14.5, -8 * d);

  const catLabel = pagina.etiquetaCategoria || pagina.encabezadoCategoria?.nombre || null;
  let z = 436;
  if (catLabel) {
    const medBold = crearMedidor(lienzo, "outfitb", 1.5);
    lienzo.fuente("outfitb", 11, paleta.dp);
    lienzo.texto(truncarLinea(catLabel.toUpperCase(), W - 64, 11, medBold), W / 2, 410, {
      alineacion: "c",
      espaciado: 1.5,
    });
    z = 444;
  }

  const tieneMayor = prod.escalasMayor.length > 0;
  const medCav = crearMedidor(lienzo, "caveat");
  const maxLineas = !catLabel && !tieneMayor && !prod.descripcion ? 3 : 2;
  const resNombre = partirLineas(prod.nombre, W - 48, maxLineas, 36, medCav, 20);
  const lh = resNombre.tamano * 0.96;
  lienzo.fuente("caveat", resNombre.tamano, paleta.dp);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, W / 2, z + idx * lh, { alineacion: "c" });
  });
  let y = z + (resNombre.lineas.length - 1) * lh;

  if (!origEnStickerHero && prod.precio !== null && prod.precioOriginalTexto) {
    lienzo.fuente("outfitm", 11.5, paleta.sub);
    const wOrig = lienzo.texto(prod.precioOriginalTexto, W / 2, y + 18, { alineacion: "c" });
    lienzo.linea(W / 2 - wOrig / 2 - 1, y + 14.2, W / 2 + wOrig / 2 + 1, y + 14.2, paleta.sub, 0.9);
    y += 20;
  }

  if (tieneMayor) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, W / 2, y + 10, W - 64, {
      fuente: "outfitb",
      tamano: 12,
      colorTexto: paleta.dp,
      prefijo: "Por mayor: ",
      alineacion: "c",
      pildoraFondo: "#ffffff",
      pildoraAlto: 24,
      pildoraRadio: 12,
      pildoraPadX: 13,
    });
    y += 28;
  }

  if (prod.descripcion && y + 24 < H - 88) {
    const medOut = crearMedidor(lienzo, "outfitm");
    const resDesc = partirLineas(prod.descripcion, W - 76, tieneMayor ? 1 : 2, 13.5, medOut, 11);
    lienzo.fuente("outfitm", resDesc.tamano, paleta.sub);
    resDesc.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, W / 2, y + 22 + idx * 17, { alineacion: "c" });
    });
  }

  lienzo.boton(44, H - 84, W - 88, 44, {
    relleno: paleta.wa,
    colorTexto: paleta.waText,
    etiqueta: "Pedir por WhatsApp",
    fuente: "outfitb",
    tamano: 15,
    radio: 22,
  });

  lienzo.enlaceUrl(0, 0, W, H - 30, prod.waUrl);
  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarTarjetaPostal(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  recursos: RecursosDibujo,
  prod: ProductoPdf,
  claveFoto: string,
  colIdx: number,
  y: number,
  mostrarCat: boolean,
): void {
  const x = 98 + colIdx * 164;
  const foto = recursos.fotosPorClave.get(claveFoto);
  dibujarPolaroid(lienzo, paleta, foto, x, y + 86, 140, colIdx ? 2.2 : -2.2, 14, prod.nombre);

  let z = y + 186;
  const medBold = crearMedidor(lienzo, "outfitb", 0.7);
  if (mostrarCat && prod.categoriaNombre) {
    lienzo.fuente("outfitb", 10.5, paleta.dp);
    lienzo.texto(truncarLinea(prod.categoriaNombre.toUpperCase(), 148, 10.5, medBold), x, z - 3, {
      alineacion: "c",
      espaciado: 0.7,
    });
    z += 16;
  }

  const medCav = crearMedidor(lienzo, "caveat");
  const resNombre = partirLineas(prod.nombre, 152, 2, 21, medCav, 14);
  lienzo.fuente("caveat", resNombre.tamano, paleta.ink);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, x, z + idx * 18.5, { alineacion: "c" });
  });
  const e = z + (resNombre.lineas.length - 1) * 18.5;

  const dxStick = (colIdx ? 1 : -1) * (prod.precio === null ? 32 : 48);
  const origEnSticker = dibujarStickerPrecio(lienzo, paleta, prod, x + dxStick, y + 144, 24, 0);
  dibujarCintaOferta(lienzo, paleta, prod.etiquetaOferta, x + (colIdx ? -48 : 48), y + 26, 11.5, colIdx ? -7 : 7);

  let yBajoNombre = e;
  if (!origEnSticker && prod.precio !== null && prod.precioOriginalTexto) {
    lienzo.fuente("outfitm", 10.5, paleta.sub);
    const wOrig = lienzo.texto(prod.precioOriginalTexto, x, yBajoNombre + 15, { alineacion: "c" });
    lienzo.linea(
      x - wOrig / 2 - 1,
      yBajoNombre + 11.5,
      x + wOrig / 2 + 1,
      yBajoNombre + 11.5,
      paleta.sub,
      0.85,
    );
    yBajoNombre += 15;
  }

  if (prod.escalasMayor.length > 0) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, x, yBajoNombre + 16, 152, {
      fuente: "outfitb",
      tamano: 10.5,
      colorTexto: paleta.dp,
      alineacion: "c",
    });
  }

  lienzo.enlaceUrl(x - 74, y, 148, 232, prod.waUrl);
}

function dibujarTarjetaAncha(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  recursos: RecursosDibujo,
  prod: ProductoPdf,
  claveFoto: string,
  y: number,
  mostrarCat = false,
): void {
  const W = lienzo.ancho;
  lienzo.rect(18, y + 4, W - 36, 142, paleta.cardAnchaBg, 22);
  const foto = recursos.fotosPorClave.get(claveFoto);
  dibujarPolaroid(lienzo, paleta, foto, 86, y + 74, 116, -3, 0, prod.nombre);
  dibujarCintaOferta(lienzo, paleta, prod.etiquetaOferta, 46, y + 30, 11.5, -6);

  const medBold = crearMedidor(lienzo, "outfitb", 0.8);
  if (mostrarCat && prod.categoriaNombre) {
    lienzo.fuente("outfitb", 10.5, paleta.dp);
    lienzo.texto(truncarLinea(prod.categoriaNombre.toUpperCase(), 166, 10.5, medBold), 160, y + 23, {
      espaciado: 0.8,
    });
  }

  const medCav = crearMedidor(lienzo, "caveat");
  const resNombre = partirLineas(prod.nombre, 166, 2, 25, medCav, 15);
  const yNom = y + (mostrarCat ? 44 : 36);
  lienzo.fuente("caveat", resNombre.tamano, paleta.ink);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 160, yNom + idx * 21);
  });
  const e = yNom + (resNombre.lineas.length - 1) * 21;

  lienzo.fuente("outfitb", 17, paleta.dp);
  const w1 = lienzo.texto(prod.precioTexto, 160, e + 21);
  if (prod.precio !== null && prod.precioOriginalTexto) {
    lienzo.fuente("outfitm", 12, paleta.sub);
    const w2 = lienzo.texto(prod.precioOriginalTexto, 160 + w1 + 7, e + 21);
    lienzo.linea(160 + w1 + 6, e + 17.5, 160 + w1 + 8 + w2, e + 17.5, paleta.sub, 0.8);
  }

  if (prod.escalasMayor.length > 0) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, 160, e + 35, 166, {
      fuente: "outfitb",
      tamano: 10.5,
      colorTexto: paleta.dp,
    });
  }

  lienzo.boton(160, y + 110, 98, 28, {
    relleno: paleta.wa,
    colorTexto: paleta.waText,
    etiqueta: "Pedir",
    fuente: "outfitb",
    tamano: 13,
    radio: 14,
  });

  lienzo.enlaceUrl(18, y + 4, W - 36, 142, prod.waUrl);
}

function dibujarPaginaCuarteto(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "cuarteto" }>,
): void {
  const W = lienzo.ancho;
  lienzo.pagina(paleta.bg);
  dibujarConfeti(lienzo, paleta, 311, 36, 0, lienzo.alto, [14, 600]);

  let yInicio = 42;
  if (pagina.encabezadoCategoria) {
    const medPac = crearMedidor(lienzo, "pacifico");
    const s = ajustarTamanoUnaLinea(pagina.encabezadoCategoria.nombre, W - 48, 28, 17, medPac);
    lienzo.fuente("pacifico", s, paleta.dp);
    lienzo.texto(truncarLinea(pagina.encabezadoCategoria.nombre, W - 48, s, medPac), W / 2, 46, {
      alineacion: "c",
    });
    yInicio = 68;
  }

  pagina.productos.forEach((prod, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    dibujarTarjetaPostal(
      lienzo,
      paleta,
      recursos,
      prod,
      `grid:${prod.id}`,
      col,
      yInicio + row * 262,
      pagina.mostrarCategoria,
    );
  });

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarPaginaTrio(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "trio" }>,
): void {
  const W = lienzo.ancho;
  lienzo.pagina(paleta.bg);
  dibujarConfeti(lienzo, paleta, 99, 36, 0, lienzo.alto, [20, 600]);

  let yTop = 54;
  if (pagina.encabezadoCategoria) {
    const medPac = crearMedidor(lienzo, "pacifico");
    const s = ajustarTamanoUnaLinea(pagina.encabezadoCategoria.nombre, W - 48, 28, 17, medPac);
    lienzo.fuente("pacifico", s, paleta.dp);
    lienzo.texto(truncarLinea(pagina.encabezadoCategoria.nombre, W - 48, s, medPac), W / 2, 44, {
      alineacion: "c",
    });
    yTop = 66;
  }

  dibujarTarjetaPostal(lienzo, paleta, recursos, pagina.productos[0], `grid:${pagina.productos[0].id}`, 0, yTop, pagina.mostrarCategoria);
  dibujarTarjetaPostal(lienzo, paleta, recursos, pagina.productos[1], `grid:${pagina.productos[1].id}`, 1, yTop, pagina.mostrarCategoria);
  dibujarTarjetaAncha(lienzo, paleta, recursos, pagina.productos[2], `wide:${pagina.productos[2].id}`, 376, pagina.mostrarCategoria);

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarBloqueTitulo(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  bloque: Extract<Bloque, { tipo: "titulo" }>,
): void {
  const W = lienzo.ancho;
  const sig = bloque.sigue;
  const medPac = crearMedidor(lienzo, "pacifico");
  const maxW = sig ? W - 110 : W - 56;
  const s = ajustarTamanoUnaLinea(bloque.categoria.nombre, maxW, sig ? 19 : 24, 14, medPac);
  lienzo.fuente("pacifico", s, paleta.dp);
  const w = lienzo.texto(truncarLinea(bloque.categoria.nombre, maxW, s, medPac), 22, bloque.y + 30);

  const xIniLinea = 22 + w + 12;
  const xFinLinea = sig ? W - 72 : W - 22;
  if (xFinLinea > xIniLinea + 8) {
    lienzo.linea(xIniLinea, bloque.y + 24, xFinLinea, bloque.y + 24, paleta.lineaPunteada, 2, [0.1, 6]);
  }
  if (sig) {
    lienzo.fuente("outfitm", 12, paleta.sub);
    lienzo.texto("sigue", W - 22, bloque.y + 28, { alineacion: "r" });
  }
}

function dibujarIndice(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pag: Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>,
): void {
  const W = lienzo.ancho;
  lienzo.fuente("pacifico", 30, paleta.dp);
  lienzo.texto("¿Qué se te antoja?", W / 2, 56, { alineacion: "c" });
  if (pag.totalPartes > 1) {
    lienzo.fuente("outfitm", 12, paleta.sub);
    lienzo.texto(`${pag.parte} de ${pag.totalPartes}`, W / 2, 78, { alineacion: "c" });
  }

  const medCav = crearMedidor(lienzo, "caveat");
  const angulos = [-3, 2, -1.5, 3];
  pag.categorias.forEach((cat, i) => {
    const x = 70 + (i % 3) * 110;
    const y = 142 + Math.floor(i / 3) * 126;
    const foto = recursos.fotosPorClave.get(`idx:${cat.id}`);
    dibujarPolaroid(lienzo, paleta, foto, x, y - 6, 86, angulos[i % 4], 0, cat.nombre);

    const resCat = partirLineas(cat.nombre, 102, 2, 17.5, medCav, 12);
    lienzo.fuente("caveat", resCat.tamano, paleta.ink);
    resCat.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, x, y + 54 + idx * 15, { alineacion: "c" });
    });

    const dest = plan.paginaPorCategoria[cat.id];
    if (dest) {
      lienzo.enlacePagina(x - 46, y - 48, 92, 120, dest);
    }
  });

  dibujarPie(lienzo, paleta, datos, plan, pag.numero, false);
}

function dibujarCierre(
  lienzo: Lienzo,
  paleta: PaletaPostal,
  datos: DatosPdf,
  recursos: RecursosDibujo,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;

  lienzo.pagina(paleta.dp);
  const vendedores = datos.vendedores;

  if (vendedores.length >= 2) {
    const d = (5 - vendedores.length) * 20;
    dibujarConfeti(lienzo, paleta, 19, 60, 0, H, [48 + d, H - 10]);
    dibujarCierreVendedoresComun(lienzo, datos, recursos.qrDataUrl, {
      fuenteNegrita: "outfitb",
      fuenteNormal: "outfitm",
      colorTextoFondo: paleta.onDp,
      colorBotonFondo: "#ffffff",
      colorBotonTexto: paleta.dp,
      radioBoton: 23,
      yInicioBase: 146,
      gapQr: 18,
      colorMarcaDizi: paleta.onDp,
      dibujarTitulo: (desp) => {
        lienzo.fuente("pacifico", 34, paleta.onDp);
        lienzo.texto("¡Haz feliz a alguien!", W / 2, 88 + desp, { alineacion: "c" });
        lienzo.fuente("outfitm", 14.5, paleta.onDp);
        lienzo.texto("Escríbenos y lo preparamos", W / 2, 122 + desp, { alineacion: "c" });
      },
      dibujarQr: (x, y, qr) => {
        if (qr) {
          lienzo.rotar(-3, x + 56, y + 56, () => {
            lienzo.rect(x, y, 112, 112, "#ffffff", 4);
            lienzo.imagenDataUrl(qr, "PNG", x + 9, y + 9, 94, 94, "qr-tienda");
          });
        }
      },
    });
    return;
  }

  // 1 vendedor (o 0)
  dibujarConfeti(lienzo, paleta, 19, 44, 0, H, [58, H - 10]);

  lienzo.fuente("pacifico", 40, paleta.onDp);
  lienzo.texto("¡Haz feliz", W / 2, 108, { alineacion: "c" });
  lienzo.texto("a alguien!", W / 2, 160, { alineacion: "c" });
  lienzo.fuente("outfitm", 14.5, paleta.onDp);
  lienzo.texto("Escríbenos y lo preparamos", W / 2, 196, { alineacion: "c" });

  const unico = vendedores[0];
  if (unico) {
    lienzo.boton(48, 224, W - 96, 54, {
      relleno: "#ffffff",
      colorTexto: paleta.dp,
      etiqueta: unico.telefonoVisible,
      fuente: "outfitb",
      tamano: 18.5,
      radio: 27,
    });
    lienzo.enlaceUrl(48, 224, W - 96, 54, unico.waUrl);
  }

  if (recursos.qrDataUrl) {
    lienzo.rotar(-3, W / 2, 410, () => {
      lienzo.opacidad(0.18, () => {
        lienzo.rect(W / 2 - 86, 319, 176, 204, "#000000", 4);
      });
      lienzo.rect(W / 2 - 90, 312, 180, 204, "#ffffff", 4);
      lienzo.imagenDataUrl(recursos.qrDataUrl!, "PNG", W / 2 - 72, 330, 144, 144, "qr-tienda");
      lienzo.fuente("caveat", 21, paleta.ink);
      lienzo.texto("Mira la tienda completa", W / 2, 500, { alineacion: "c" });
    });
  }

  lienzo.fuente("outfitb", 13.5, paleta.onDp);
  lienzo.texto("Precios y stock al día en nuestra tienda", W / 2, 548, { alineacion: "c" });
  const medOut = crearMedidor(lienzo, "outfitm");
  const sUrl = ajustarTamanoUnaLinea(datos.urlTiendaVisible, W - 48, 12.5, 10.5, medOut);
  lienzo.fuente("outfitm", sUrl, paleta.onDp);
  lienzo.texto(truncarLinea(datos.urlTiendaVisible, W - 48, sUrl, medOut), W / 2, 568, {
    alineacion: "c",
  });
  lienzo.enlaceUrl(40, 312, W - 80, 265, datos.urlTienda);

  if (datos.mostrarMarcaDizi) {
    lienzo.fuente("outfitm", 11, paleta.onDp);
    lienzo.texto("Catálogo hecho con Dizi", W / 2, H - 22, { alineacion: "c" });
  }
}

export function dibujarCatalogoPostal(
  lienzo: Lienzo,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
): void {
  const paleta = construirPaletaPostal(datos.colorMarca);
  const paginasIndice: Array<Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>> = [];

  for (const pag of plan.paginas) {
    if (pag.tipo === "portada") {
      dibujarPortadaPostal(lienzo, datos, recursos);
    } else if (pag.tipo === "indice") {
      lienzo.pagina(paleta.bg);
      paginasIndice.push(pag);
    } else if (pag.tipo === "grande") {
      dibujarPaginaGrande(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "cuarteto") {
      dibujarPaginaCuarteto(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "trio") {
      dibujarPaginaTrio(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "cuadricula") {
      lienzo.pagina(paleta.bg);
      for (const bloque of pag.bloques) {
        if (bloque.tipo === "titulo") {
          dibujarBloqueTitulo(lienzo, paleta, bloque);
        } else if (bloque.tipo === "fila") {
          dibujarTarjetaPostal(lienzo, paleta, recursos, bloque.productos[0], `grid:${bloque.productos[0].id}`, 0, bloque.y, false);
          dibujarTarjetaPostal(lienzo, paleta, recursos, bloque.productos[1], `grid:${bloque.productos[1].id}`, 1, bloque.y, false);
        } else if (bloque.tipo === "ancha") {
          dibujarTarjetaAncha(lienzo, paleta, recursos, bloque.producto, `wide:${bloque.producto.id}`, bloque.y, false);
        }
      }
      dibujarPie(lienzo, paleta, datos, plan, pag.numero);
    } else if (pag.tipo === "cierre") {
      dibujarCierre(lienzo, paleta, datos, recursos);
    }
  }

  if (paginasIndice.length > 0) {
    const ultima = lienzo.totalPaginas();
    for (const pagIdx of paginasIndice) {
      lienzo.irAPagina(pagIdx.numero);
      dibujarIndice(lienzo, paleta, datos, plan, recursos, pagIdx);
    }
    lienzo.irAPagina(ultima);
  }
}
