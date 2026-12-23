/**
 * @file estilos/bloques.ts
 * @description Estilo Bloques del catálogo en PDF (RF-75.2, diseno.md §3 y §12).
 * Referencia visual: `ref-arco-bloques-postal.cjs`, `ref-muchos-productos.cjs`
 * y `ref-arco-bloques-postal-casos-especiales.cjs`.
 */

import { legible, mezclar } from "../color";
import type { Lienzo } from "../lienzo";
import {
  ajustarTamanoUnaLinea,
  partirLineas,
  truncarLinea,
} from "../texto";
import type {
  Bloque,
  DatosPdf,
  PlanPaginas,
  ProductoPdf,
} from "../tipos";
import {
  crearMedidor,
  dibujarCierreVendedoresComun,
  dibujarEtiquetaOfertaComun,
  dibujarLineaMayorComun,
  dibujarPieComun,
  dibujarPlaceholderFotoComun,
  resolverSuperficieMarca,
  type RecursosDibujo,
} from "./comun";

export interface PaletaBloques {
  brand: string;
  onBrand: string;
  negro: string;
  paper: string;
  amarillo: string;
  sobreAmarillo: string;
  acentoSobreNegro: string;
  acentoSobrePaper: string;
  acentoSobreBlanco: string;
  descSobreNegro: string;
  strokePortada: string;
  placeholderBg: string;
  placeholderInk: string;
}

export function construirPaletaBloques(brandColor: string): PaletaBloques {
  const negro = "#121212";
  const paper = "#f4f1ec";
  const amarillo = "#ffd564";
  const sobreAmarillo = "#121212";
  const { brand, onBrand } = resolverSuperficieMarca(brandColor);
  const acentoSobreNegro = legible(brandColor, negro, 4.6);
  const acentoSobrePaper = legible(brandColor, paper, 4.6);
  const acentoSobreBlanco = legible(brandColor, "#ffffff", 4.6);
  const descSobreNegro = "#d5d2cc";
  const strokePortada = mezclar(brand, onBrand, 0.55);
  const placeholderBg = mezclar(brand, "#ffffff", 0.82);
  const placeholderInk = legible(brand, placeholderBg, 4.6);

  return {
    brand,
    onBrand,
    negro,
    paper,
    amarillo,
    sobreAmarillo,
    acentoSobreNegro,
    acentoSobrePaper,
    acentoSobreBlanco,
    descSobreNegro,
    strokePortada,
    placeholderBg,
    placeholderInk,
  };
}

function dibujarBadgeOferta(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  etiqueta: string | null,
  x: number,
  y: number,
): void {
  dibujarEtiquetaOfertaComun(lienzo, etiqueta, x, y, {
    fuente: "anton",
    tamano: 14.5,
    fondo: paleta.amarillo,
    colorTexto: paleta.sobreAmarillo,
    radio: 0,
    alto: 26,
    paddingX: 8,
    mayusculas: true,
  });
}

/**
 * Bloque de precio de Bloques: el precio anterior tachado va DENTRO del bloque de precio,
 * a la derecha del actual (diseno.md §12, ref-arco-bloques-postal-casos-especiales.cjs:29).
 */
function dibujarBloquePrecio(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  prod: ProductoPdf,
  x: number,
  yb: number,
  tamano: number,
  maxAncho: number,
  alinearDerecha?: number,
): void {
  const pr = prod.precio === null ? "A CONSULTAR" : prod.precioTexto;
  const medAnton = crearMedidor(lienzo, "anton");
  const medBold = crearMedidor(lienzo, "sansb");

  const orig = prod.precio !== null ? prod.precioOriginalTexto : null;
  const wOrig = orig ? medBold(orig, 11.5) + 8 : 0;
  const sPr = ajustarTamanoUnaLinea(pr, Math.max(60, maxAncho - 20 - wOrig), tamano, 14, medAnton);
  const w1 = medAnton(pr, sPr);
  const w = Math.min(maxAncho, w1 + 20 + wOrig);
  const h = sPr * 1.65;
  const x0 = alinearDerecha !== undefined ? alinearDerecha - w : x;

  lienzo.rect(x0, yb - h, w, h, paleta.brand);
  lienzo.fuente("anton", sPr, paleta.onBrand);
  lienzo.texto(pr, x0 + 10, yb - h / 2 + sPr * 0.42);

  if (orig) {
    const ox = x0 + 10 + w1 + 8;
    const oy = yb - h / 2 + 4.5;
    lienzo.fuente("sansb", 11.5, paleta.onBrand);
    const w2 = lienzo.texto(orig, ox, oy);
    lienzo.linea(ox - 1, oy - 3.5, ox + w2 + 1, oy - 3.5, paleta.onBrand, 0.9);
  }
}

function dibujarPlaceholder(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  nombre: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  dibujarPlaceholderFotoComun(lienzo, nombre, x, y, w, h, {
    fondo: paleta.placeholderBg,
    colorInicial: paleta.placeholderInk,
    fuente: "anton",
  });
}

/**
 * Portada de Bloques (compartida por LienzoPdf y LienzoCanvas).
 */
export function dibujarPortadaBloques(
  lienzo: Lienzo,
  datos: DatosPdf,
  recursos: Pick<RecursosDibujo, "fotoPortada" | "logo">,
): void {
  const paleta = construirPaletaBloques(datos.colorMarca);
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const nombreMayus = datos.nombre.toUpperCase();

  lienzo.pagina(paleta.brand);

  const medAnton = crearMedidor(lienzo, "anton");
  const s = ajustarTamanoUnaLinea(nombreMayus, W - 28, 170, 18, medAnton);
  const sh = Math.min(130, s * 0.86);

  // Nombre principal arriba + repetición decorativa solo-borde detrás de la foto
  lienzo.fuente("anton", s, paleta.onBrand);
  lienzo.texto(nombreMayus, W / 2, 40 + sh, { alineacion: "c" });
  for (let i = 1; i < 4; i++) {
    const yRep = 40 + sh + i * (sh + 16);
    if (yRep > H - 105) break;
    lienzo.fuente("anton", s);
    lienzo.texto(nombreMayus, W / 2, yRep, {
      alineacion: "c",
      soloBorde: { color: paleta.strokePortada, grosor: 1 },
    });
  }

  const yFoto = Math.min(200, 40 + sh + 18);
  const hFoto = Math.max(240, H - 104 - yFoto);
  if (recursos.fotoPortada) {
    lienzo.foto(recursos.fotoPortada, 66, yFoto, 228, hFoto);
  } else {
    dibujarPlaceholder(lienzo, paleta, datos.nombre, 66, yFoto, 228, hFoto);
  }

  // Barra inferior negra
  lienzo.rect(0, H - 96, W, 96, paleta.negro);
  lienzo.fuente("sansb", 12, "#ffffff");
  lienzo.texto("CATÁLOGO", 22, H - 64, { espaciado: 2 });

  if (datos.frase) {
    const medSans = crearMedidor(lienzo, "sans");
    const resFrase = partirLineas(datos.frase, 210, 2, 14, medSans, 11);
    lienzo.fuente("sans", resFrase.tamano, "#ffffff");
    resFrase.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, 22, H - 40 + idx * 17);
    });
  } else {
    lienzo.fuente("sans", 13.5, "#ffffff");
    lienzo.texto(
      `${datos.totalProductos} ${datos.totalProductos === 1 ? "producto" : "productos"}`,
      22,
      H - 38,
    );
  }

  // Cuadro blanco derecho con campaña o cantidad
  lienzo.rect(W - 104, H - 118, 86, 86, "#ffffff");
  if (datos.totalProductos > 12) {
    const numStr = String(datos.totalProductos);
    const sNum = ajustarTamanoUnaLinea(numStr, 74, 42, 22, medAnton);
    lienzo.fuente("anton", sNum, paleta.negro);
    lienzo.texto(numStr, W - 61, H - 68, { alineacion: "c" });
    lienzo.fuente("sansb", 10.5, paleta.negro);
    lienzo.texto("PRODUCTOS", W - 61, H - 48, { alineacion: "c", espaciado: 0.5 });
  } else {
    const partes = datos.campana.trim().split(/\s+/);
    const topTxt = (partes[0] || "CAT").slice(0, 3).toUpperCase();
    const botTxt = (partes[1] || "").slice(0, 8).toUpperCase();
    const sTop = ajustarTamanoUnaLinea(topTxt, 72, 34, 18, medAnton);
    lienzo.fuente("anton", sTop, paleta.negro);
    lienzo.texto(topTxt, W - 61, botTxt ? H - 70 : H - 62, { alineacion: "c" });
    if (botTxt) {
      lienzo.fuente("sansb", 12, paleta.negro);
      lienzo.texto(botTxt, W - 61, H - 48, { alineacion: "c", espaciado: 1 });
    }
  }
}

function dibujarPie(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  datos: DatosPdf,
  plan: PlanPaginas,
  numeroPagina: number,
  conBarra = true,
  mostrarVerCategorias = true,
): void {
  dibujarPieComun(lienzo, datos, plan, numeroPagina, {
    fuenteNormal: "sansb",
    fuenteNegrita: "sansb",
    colorTexto: "#ffffff",
    colorVerCategorias: "#ffffff",
    mostrarVerCategorias,
    fondoBarra: conBarra ? paleta.negro : undefined,
    margenX: 18,
    yTexto: lienzo.alto - 14,
    mayusculas: true,
    numeroDosDigitos: true,
    espaciadoNombre: 0.8,
  });
}

function dibujarPaginaGrande(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "grande" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const prod = pagina.producto;

  lienzo.pagina(paleta.negro);

  const foto = recursos.fotosPorClave.get(`hero:${prod.id}`);
  if (foto) {
    lienzo.foto(foto, 0, 0, W, 412);
  } else {
    dibujarPlaceholder(lienzo, paleta, prod.nombre, 0, 0, W, 412);
  }

  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, 0, 24);
  dibujarBloquePrecio(lienzo, paleta, prod, 0, 442, prod.precioOriginalTexto ? 26 : 30, W - 20, W);

  const catLabel = pagina.etiquetaCategoria || pagina.encabezadoCategoria?.nombre || null;
  let z = 486;
  if (catLabel) {
    const medBold = crearMedidor(lienzo, "sansb", 1.4);
    lienzo.fuente("sansb", 11, paleta.acentoSobreNegro);
    lienzo.texto(truncarLinea(catLabel.toUpperCase(), W - 40, 11, medBold), 20, 463, {
      espaciado: 1.4,
    });
    z = 504;
  }

  const nm = prod.nombre.toUpperCase();
  const tieneMayor = prod.escalasMayor.length > 0;
  const medAnton = crearMedidor(lienzo, "anton");
  const maxLineas = !catLabel && !tieneMayor && !prod.descripcion ? 3 : 2;
  const fsBase = nm.length > 17 ? 28 : 34;
  const resNombre = partirLineas(nm, W - 40, maxLineas, fsBase, medAnton, 16);
  const lh = resNombre.tamano * 1.1;
  lienzo.fuente("anton", resNombre.tamano, "#ffffff");
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 20, z + idx * lh);
  });
  let y = z + (resNombre.lineas.length - 1) * lh;

  if (tieneMayor) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, 20, y + 19, W - 40, {
      fuente: "sansb",
      tamano: 12,
      colorTexto: paleta.amarillo,
      prefijo: "Por mayor: ",
    });
    y += 18;
  }

  if (prod.descripcion && y + 24 < H - 86) {
    const medSans = crearMedidor(lienzo, "sans");
    const resDesc = partirLineas(prod.descripcion, W - 40, 1, 13, medSans, 11);
    lienzo.fuente("sans", resDesc.tamano, paleta.descSobreNegro);
    resDesc.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, 20, y + 19 + idx * 16);
    });
  }

  lienzo.boton(20, H - 82, W - 40, 40, {
    relleno: "#ffffff",
    colorTexto: paleta.negro,
    etiqueta: "Pedir por WhatsApp",
    fuente: "sansb",
    tamano: 14.5,
    radio: 0,
  });

  lienzo.enlaceUrl(0, 0, W, H - 36, prod.waUrl);
  dibujarPie(lienzo, paleta, datos, plan, pagina.numero, false);
}

function dibujarPaginaTrio(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "trio" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  lienzo.pagina(paleta.paper);

  const h = (H - 36) / 3;
  const medAnton = crearMedidor(lienzo, "anton");
  const medBold = crearMedidor(lienzo, "sansb");

  pagina.productos.forEach((prod, i) => {
    const y = i * h;
    const izq = i % 2 === 0;
    const fondos = [paleta.brand, paleta.negro, "#ffffff"];
    const bc = fondos[i];
    const tc = i === 0 ? paleta.onBrand : i === 1 ? "#ffffff" : paleta.negro;
    const colorPrecio =
      i === 0 ? paleta.onBrand : i === 1 ? paleta.acentoSobreNegro : paleta.acentoSobreBlanco;

    const xFoto = izq ? 0 : W - 180;
    const xTexto = izq ? 180 : 0;
    const wTexto = W - 180;

    const foto = recursos.fotosPorClave.get(`trio:${prod.id}`);
    if (foto) {
      lienzo.foto(foto, xFoto, y, 180, h);
    } else {
      dibujarPlaceholder(lienzo, paleta, prod.nombre, xFoto, y, 180, h);
    }
    dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, xFoto, y);

    lienzo.rect(xTexto, y, wTexto, h + 0.5, bc);

    let z = y + 32;
    if (pagina.mostrarCategoria && prod.categoriaNombre) {
      const medBoldCat = crearMedidor(lienzo, "sansb", 0.8);
      lienzo.fuente("sansb", 10.5, tc);
      lienzo.texto(truncarLinea(prod.categoriaNombre.toUpperCase(), wTexto - 26, 10.5, medBoldCat), xTexto + 14, y + 21, {
        espaciado: 0.8,
      });
      z = y + 44;
    }

    const resNombre = partirLineas(prod.nombre.toUpperCase(), wTexto - 26, 2, 21, medAnton, 13);
    lienzo.fuente("anton", resNombre.tamano, tc);
    resNombre.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, xTexto + 14, z + idx * (resNombre.tamano * 1.12));
    });
    const e = z + (resNombre.lineas.length - 1) * (resNombre.tamano * 1.12);

    const pr = prod.precio === null ? "A CONSULTAR" : prod.precioTexto;
    const orig = prod.precio !== null ? prod.precioOriginalTexto : null;
    const wOrig = orig ? medBold(orig, 11.5) + 7 : 0;
    const sPr = ajustarTamanoUnaLinea(pr, wTexto - 26 - wOrig, 23, 13.5, medAnton);
    lienzo.fuente("anton", sPr, colorPrecio);
    const pw = lienzo.texto(pr, xTexto + 14, e + 30);
    if (orig) {
      lienzo.fuente("sansb", 11.5, tc);
      const w2 = lienzo.texto(orig, xTexto + 14 + pw + 7, e + 30);
      lienzo.linea(xTexto + 14 + pw + 6, e + 26.5, xTexto + 14 + pw + 8 + w2, e + 26.5, tc, 0.8);
    }

    if (prod.escalasMayor.length > 0) {
      dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, xTexto + 14, e + 46, wTexto - 26, {
        fuente: "sansb",
        tamano: 10.5,
        colorTexto: tc,
      });
    }

    lienzo.boton(xTexto + 14, y + h - 44, 92, 30, {
      borde: tc,
      colorTexto: tc,
      etiqueta: "Pedir",
      fuente: "sansb",
      tamano: 13,
      radio: 0,
    });

    lienzo.enlaceUrl(0, y, W, h, prod.waUrl);
  });

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero, true);
}

function dibujarBloqueTitulo(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  bloque: Extract<Bloque, { tipo: "titulo" }>,
): void {
  const W = lienzo.ancho;
  lienzo.rect(0, bloque.y, W, 50, paleta.negro);
  lienzo.rect(0, bloque.y, 10, 50, paleta.brand);

  const labelDer = bloque.sigue
    ? "sigue"
    : `${bloque.categoria.productos.length} ${bloque.categoria.productos.length === 1 ? "producto" : "productos"}`;
  lienzo.fuente("sansb", 12, "#ffffff");
  const wDer = lienzo.texto(labelDer, W - 18, bloque.y + 31, { alineacion: "r" });

  const medAnton = crearMedidor(lienzo, "anton");
  const maxW = Math.max(80, W - 24 - 24 - wDer);
  const tit = bloque.categoria.nombre.toUpperCase();
  const s = ajustarTamanoUnaLinea(tit, maxW, 24, 15, medAnton);
  lienzo.fuente("anton", s, "#ffffff");
  lienzo.texto(truncarLinea(tit, maxW, s, medAnton), 24, bloque.y + 34);
}

function dibujarTarjetaCuadricula(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  recursos: RecursosDibujo,
  prod: ProductoPdf,
  colIdx: number,
  y: number,
  altoFila: number,
): void {
  const x = colIdx * 180;
  const foto = recursos.fotosPorClave.get(`grid:${prod.id}`);
  if (foto) {
    lienzo.foto(foto, x, y, 180, 170);
  } else {
    dibujarPlaceholder(lienzo, paleta, prod.nombre, x, y, 180, 170);
  }
  if (colIdx === 1) {
    lienzo.rect(x - 1, y, 2, altoFila, paleta.paper);
  }
  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, x, y);
  dibujarBloquePrecio(lienzo, paleta, prod, x, y + 182, prod.precioOriginalTexto ? 17 : 20, 174);

  const medAnton = crearMedidor(lienzo, "anton");
  const resNombre = partirLineas(prod.nombre.toUpperCase(), 156, 2, 16.5, medAnton, 12);
  lienzo.fuente("anton", resNombre.tamano, paleta.negro);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, x + 12, y + 203 + idx * 19);
  });
  const e = y + 203 + (resNombre.lineas.length - 1) * 19;

  if (prod.escalasMayor.length > 0) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, x + 12, e + 16, 156, {
      fuente: "sansb",
      tamano: 10.5,
      colorTexto: paleta.acentoSobrePaper,
    });
  }

  lienzo.enlaceUrl(x, y, 180, altoFila, prod.waUrl);
}

function dibujarTarjetaAncha(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  recursos: RecursosDibujo,
  prod: ProductoPdf,
  y: number,
): void {
  const W = lienzo.ancho;
  const foto = recursos.fotosPorClave.get(`wide:${prod.id}`);
  if (foto) {
    lienzo.foto(foto, 0, y, 168, 150);
  } else {
    dibujarPlaceholder(lienzo, paleta, prod.nombre, 0, y, 168, 150);
  }
  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, 0, y);

  lienzo.rect(168, y, W - 168, 150, paleta.brand);
  const medAnton = crearMedidor(lienzo, "anton");
  const medBold = crearMedidor(lienzo, "sansb");
  const resNombre = partirLineas(prod.nombre.toUpperCase(), W - 168 - 26, 2, 20.5, medAnton, 13);
  lienzo.fuente("anton", resNombre.tamano, paleta.onBrand);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 182, y + 32 + idx * 23);
  });
  const e = y + 32 + (resNombre.lineas.length - 1) * 23;

  const pr = prod.precio === null ? "A CONSULTAR" : prod.precioTexto;
  const orig = prod.precio !== null ? prod.precioOriginalTexto : null;
  const wOrig = orig ? medBold(orig, 12) + 8 : 0;
  const sPr = ajustarTamanoUnaLinea(pr, W - 168 - 26 - wOrig, 23, 14, medAnton);
  lienzo.fuente("anton", sPr, paleta.onBrand);
  const w1 = lienzo.texto(pr, 182, e + 29);
  if (orig) {
    lienzo.fuente("sansb", 12, paleta.onBrand);
    const w2 = lienzo.texto(orig, 182 + w1 + 8, e + 29);
    lienzo.linea(182 + w1 + 7, e + 25.5, 182 + w1 + 9 + w2, e + 25.5, paleta.onBrand, 0.8);
  }

  if (prod.escalasMayor.length > 0) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, 182, e + 44, W - 168 - 26, {
      fuente: "sansb",
      tamano: 10.5,
      colorTexto: paleta.onBrand,
    });
  }

  lienzo.boton(182, y + 112, 92, 29, {
    borde: paleta.onBrand,
    colorTexto: paleta.onBrand,
    etiqueta: "Pedir",
    fuente: "sansb",
    tamano: 13,
    radio: 0,
  });

  lienzo.enlaceUrl(0, y, W, 150, prod.waUrl);
}

function dibujarIndice(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pag: Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  lienzo.rect(0, 0, W, H, paleta.negro);
  lienzo.fuente("anton", 38, "#ffffff");
  lienzo.texto("¿QUÉ BUSCAS?", 20, 60);
  if (pag.totalPartes > 1) {
    lienzo.fuente("sansb", 12, "#ffffff");
    lienzo.texto(`${pag.parte} / ${pag.totalPartes}`, W - 20, 56, { alineacion: "r" });
  }

  const medAnton = crearMedidor(lienzo, "anton");
  const altoFila = 52;
  pag.categorias.forEach((cat, i) => {
    const y = 80 + i * altoFila;
    const par = i % 2 === 0;
    const bc = par ? paleta.brand : "#ffffff";
    const tc = par ? paleta.onBrand : paleta.negro;

    lienzo.rect(0, y, W, altoFila, bc);
    const foto = recursos.fotosPorClave.get(`idx:${cat.id}`);
    if (foto) {
      lienzo.foto(foto, W - 86, y, 86, altoFila);
    } else {
      dibujarPlaceholder(lienzo, paleta, cat.nombre, W - 86, y, 86, altoFila);
    }

    const tit = cat.nombre.toUpperCase();
    const s = ajustarTamanoUnaLinea(tit, 195, 25, 14, medAnton);
    lienzo.fuente("anton", s, tc);
    lienzo.texto(truncarLinea(tit, 195, s, medAnton), 20, y + 35);

    lienzo.fuente("sansb", 12, tc);
    lienzo.texto(String(cat.productos.length), W - 102, y + 33, { alineacion: "r" });

    const dest = plan.paginaPorCategoria[cat.id];
    if (dest) {
      lienzo.enlacePagina(0, y, W, altoFila, dest);
    }
  });

  dibujarPie(lienzo, paleta, datos, plan, pag.numero, true, false);
}

function dibujarCierre(
  lienzo: Lienzo,
  paleta: PaletaBloques,
  datos: DatosPdf,
  recursos: RecursosDibujo,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;

  lienzo.pagina(paleta.negro);
  const vendedores = datos.vendedores;
  const medAnton = crearMedidor(lienzo, "anton");

  if (vendedores.length >= 2) {
    dibujarCierreVendedoresComun(lienzo, datos, recursos.qrDataUrl, {
      fuenteNegrita: "sansb",
      fuenteNormal: "sans",
      colorTextoFondo: "#ffffff",
      colorBotonFondo: paleta.brand,
      colorBotonTexto: paleta.onBrand,
      radioBoton: 0,
      yInicioBase: 146,
      gapQr: 18,
      colorMarcaDizi: "#ffffff",
      mostrarMarcaDizi: false,
      dibujarTitulo: (d) => {
        const z = ajustarTamanoUnaLinea("¿CUÁL TE LLEVAS?", W - 56, 54, 34, medAnton);
        lienzo.fuente("anton", z, "#ffffff");
        lienzo.texto("¿CUÁL TE", 28, 66 + d);
        lienzo.fuente("anton", z, paleta.acentoSobreNegro);
        lienzo.texto("LLEVAS?", 28, 66 + d + z * 1.08);
      },
      dibujarQr: (x, y, qr) => {
        if (qr) {
          lienzo.rect(x, y, 112, 112, "#ffffff");
          lienzo.imagenDataUrl(qr, "PNG", x + 9, y + 9, 94, 94, "qr-tienda");
        }
      },
    });
    if (datos.mostrarMarcaDizi) {
      lienzo.fuente("sans", 11, "#ffffff");
      lienzo.texto("Catálogo hecho con Dizi", W / 2, H - 28, { alineacion: "c" });
    }
    for (let i = 0; i < 9; i++) {
      lienzo.rect(i * 40, H - 16, 20, 16, paleta.brand);
    }
    return;
  }

  // 1 vendedor (o 0)
  lienzo.fuente("anton", 84, "#ffffff");
  lienzo.texto("¿CUÁL", 18, 118);
  const z = ajustarTamanoUnaLinea("TE LLEVAS?", W - 36, 84, 48, medAnton);
  lienzo.fuente("anton", z, paleta.acentoSobreNegro);
  lienzo.texto("TE LLEVAS?", 18, 118 + z * 1.1);

  const unico = vendedores[0];
  if (unico) {
    lienzo.boton(18, 258, W - 36, 56, {
      relleno: paleta.brand,
      colorTexto: paleta.onBrand,
      etiqueta: unico.telefonoVisible,
      fuente: "sansb",
      tamano: 19,
      radio: 0,
    });
    lienzo.enlaceUrl(18, 258, W - 36, 56, unico.waUrl);
  }

  if (recursos.qrDataUrl) {
    lienzo.rect(18, 344, 150, 150, "#ffffff");
    lienzo.imagenDataUrl(recursos.qrDataUrl, "PNG", 29, 355, 128, 128, "qr-tienda");
  }

  const medBold = crearMedidor(lienzo, "sansb");
  const resCta = partirLineas("Precios y stock al día en nuestra tienda", 156, 4, 15, medBold, 12);
  lienzo.fuente("sansb", resCta.tamano, "#ffffff");
  resCta.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 184, 374 + idx * 20);
  });

  const medSans = crearMedidor(lienzo, "sans");
  const sUrl = ajustarTamanoUnaLinea(datos.urlTiendaVisible, W - 36, 12, 10.5, medSans);
  lienzo.fuente("sans", sUrl, paleta.descSobreNegro);
  lienzo.texto(truncarLinea(datos.urlTiendaVisible, W - 36, sUrl, medSans), 18, 522);
  lienzo.enlaceUrl(18, 344, W - 36, 190, datos.urlTienda);

  if (datos.mostrarMarcaDizi) {
    lienzo.fuente("sans", 11, "#ffffff");
    lienzo.texto("Catálogo hecho con Dizi", W / 2, H - 48, { alineacion: "c" });
  }
  for (let i = 0; i < 9; i++) {
    lienzo.rect(i * 40, H - 34, 20, 34, paleta.brand);
  }
}

export function dibujarCatalogoBloques(
  lienzo: Lienzo,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
): void {
  const paleta = construirPaletaBloques(datos.colorMarca);
  const paginasIndice: Array<Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>> = [];

  for (const pag of plan.paginas) {
    if (pag.tipo === "portada") {
      dibujarPortadaBloques(lienzo, datos, recursos);
    } else if (pag.tipo === "indice") {
      lienzo.pagina(paleta.negro);
      paginasIndice.push(pag);
    } else if (pag.tipo === "grande") {
      dibujarPaginaGrande(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "trio") {
      dibujarPaginaTrio(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "cuadricula") {
      lienzo.pagina(paleta.paper);
      for (const bloque of pag.bloques) {
        if (bloque.tipo === "titulo") {
          dibujarBloqueTitulo(lienzo, paleta, bloque);
        } else if (bloque.tipo === "fila") {
          dibujarTarjetaCuadricula(lienzo, paleta, recursos, bloque.productos[0], 0, bloque.y, bloque.alto);
          dibujarTarjetaCuadricula(lienzo, paleta, recursos, bloque.productos[1], 1, bloque.y, bloque.alto);
        } else if (bloque.tipo === "ancha") {
          dibujarTarjetaAncha(lienzo, paleta, recursos, bloque.producto, bloque.y);
        }
      }
      dibujarPie(lienzo, paleta, datos, plan, pag.numero, true);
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
