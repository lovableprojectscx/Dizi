/**
 * @file estilos/arco.ts
 * @description Estilo Arco del catálogo en PDF (RF-75.2, diseno.md §3 y §12).
 * Referencia visual: `ref-arco-bloques-postal.cjs`, `ref-muchos-productos.cjs`
 * y `ref-arco-bloques-postal-casos-especiales.cjs`.
 */

import { contraste, legible, mezclar, textoSobre } from "../color";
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
  type RecursosDibujo,
} from "./comun";

export interface PaletaArco {
  bg: string;
  soft: string;
  deep: string;
  onDeep: string;
  deepSobreBlanco: string;
  ink: string;
  sub: string;
  cardAnchaBg: string;
  cierreCirculo: string;
  lineaSuave: string;
  placeholderBg: string;
  placeholderInk: string;
  marcaDiziColor: string;
}

export function construirPaletaArco(brandColor: string): PaletaArco {
  const bg = mezclar(brandColor, "#fffaf3", 0.9);
  const soft = mezclar(brandColor, "#fffaf3", 0.76);
  const deepBase = mezclar(legible(brandColor, bg, 4.6), "#1c1512", 0.35);
  const deep = legible(legible(deepBase, bg, 4.6), soft, 4.6);
  const onDeep = textoSobre(deep);
  const deepSobreBlanco = legible(deep, "#ffffff", 4.6);
  const ink = legible(mezclar(brandColor, "#1c1512", 0.82), soft, 7);
  const sub = legible(mezclar(ink, bg, 0.35), soft, 4.6);
  const cardAnchaBg = mezclar(bg, "#ffffff", 0.55);
  const cierreCirculo =
    contraste("#ffffff", deep) > 12 ? mezclar(deep, "#ffffff", 0.07) : mezclar(deep, "#000000", 0.08);
  const lineaSuave = mezclar(deep, bg, 0.45);
  const placeholderBg = mezclar(brandColor, "#fffaf3", 0.78);
  const placeholderInk = legible(deep, placeholderBg, 4.6);

  return {
    bg,
    soft,
    deep,
    onDeep,
    deepSobreBlanco,
    ink,
    sub,
    cardAnchaBg,
    cierreCirculo,
    lineaSuave,
    placeholderBg,
    placeholderInk,
    marcaDiziColor: onDeep,
  };
}

function dibujarPrecioCentrado(
  lienzo: Lienzo,
  paleta: PaletaArco,
  prod: ProductoPdf,
  cx: number,
  y: number,
  tamano = 15.5,
): void {
  lienzo.fuente("jostb", tamano, paleta.deep);
  const w1 = lienzo.medirTexto(prod.precioTexto);
  if (prod.precio !== null && prod.precioOriginalTexto) {
    lienzo.fuente("jost", 12, paleta.sub);
    const w2 = lienzo.medirTexto(prod.precioOriginalTexto);
    const x0 = cx - (w1 + 7 + w2) / 2;
    lienzo.fuente("jostb", tamano, paleta.deep);
    lienzo.texto(prod.precioTexto, x0, y);
    lienzo.fuente("jost", 12, paleta.sub);
    lienzo.texto(prod.precioOriginalTexto, x0 + w1 + 7, y);
    lienzo.linea(x0 + w1 + 6, y - 3.6, x0 + w1 + 8 + w2, y - 3.6, paleta.sub, 0.8);
  } else {
    lienzo.texto(prod.precioTexto, cx, y, { alineacion: "c" });
  }
}

function dibujarBadgeOferta(
  lienzo: Lienzo,
  paleta: PaletaArco,
  etiqueta: string | null,
  cx: number,
  cy: number,
): void {
  dibujarEtiquetaOfertaComun(lienzo, etiqueta, cx, cy, {
    fuente: "jostb",
    tamano: 11.5,
    fondo: "#ffffff",
    colorTexto: paleta.deepSobreBlanco,
    borde: paleta.deepSobreBlanco,
    radio: 11,
    alto: 22,
    paddingX: 10,
    centrada: true,
  });
}

function dibujarPlaceholderArco(
  lienzo: Lienzo,
  paleta: PaletaArco,
  nombre: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  dibujarPlaceholderFotoComun(lienzo, nombre, x, y, w, h, {
    fondo: paleta.placeholderBg,
    colorInicial: paleta.placeholderInk,
    fuente: "italiana",
    forma: "arch",
  });
}

/**
 * Portada de Arco (compartida por LienzoPdf y LienzoCanvas).
 */
export function dibujarPortadaArco(
  lienzo: Lienzo,
  datos: DatosPdf,
  recursos: Pick<RecursosDibujo, "fotoPortada" | "logo">,
): void {
  const paleta = construirPaletaArco(datos.colorMarca);
  const W = lienzo.ancho;
  const H = lienzo.alto;

  lienzo.pagina(paleta.bg);
  lienzo.circulo(W + 20, 120, 170, paleta.soft);
  lienzo.circulo(10, H - 70, 120, paleta.soft);

  lienzo.fuente("jostb", 11.5, paleta.deep);
  lienzo.texto("CATÁLOGO", W / 2, 42, { alineacion: "c", espaciado: 4 });

  lienzo.arcoBorde(48, 62, 264, 392, paleta.deep, 0.9);
  if (recursos.fotoPortada) {
    lienzo.foto(recursos.fotoPortada, 58, 72, 244, 382, { forma: "arch" });
  } else {
    dibujarPlaceholderArco(lienzo, paleta, datos.nombre, 58, 72, 244, 382);
  }

  // Nombre de la tienda en Italiana (baja de tamaño o pasa a 2 líneas si es largo)
  const medIt = crearMedidor(lienzo, "italiana");
  const sUna = ajustarTamanoUnaLinea(datos.nombre, W - 44, 58, 28, medIt);
  let lineasNombre: string[];
  let tamNombre = sUna;
  if (medIt(datos.nombre, sUna) <= W - 44) {
    lineasNombre = [datos.nombre];
  } else {
    const res = partirLineas(datos.nombre, W - 44, 2, 30, medIt, 18);
    lineasNombre = res.lineas;
    tamNombre = res.tamano;
  }

  const yNombre = lineasNombre.length === 1 ? 514 : 496;
  const lh = tamNombre * 1.08;
  lienzo.fuente("italiana", tamNombre, paleta.ink);
  lineasNombre.forEach((linea, idx) => {
    lienzo.texto(linea, W / 2, yNombre + idx * lh, { alineacion: "c" });
  });

  if (datos.frase) {
    const medJost = crearMedidor(lienzo, "jost");
    const yFrase = yNombre + (lineasNombre.length - 1) * lh + 30;
    const resFrase = partirLineas(datos.frase, W - 56, lineasNombre.length === 1 ? 2 : 1, 14.5, medJost, 11);
    lienzo.fuente("jost", resFrase.tamano, paleta.sub);
    resFrase.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, W / 2, yFrase + idx * (resFrase.tamano * 1.18), { alineacion: "c" });
    });
  }

  lienzo.linea(W / 2 - 18, 578, W / 2 + 18, 578, paleta.deep, 1);
  const medJb = crearMedidor(lienzo, "jostb");
  const sCamp = ajustarTamanoUnaLinea(datos.campana, W - 48, 12.5, 10.5, medJb);
  lienzo.fuente("jostb", sCamp, paleta.deep);
  lienzo.texto(truncarLinea(datos.campana, W - 48, sCamp, medJb), W / 2, 602, { alineacion: "c" });
}

function dibujarPie(
  lienzo: Lienzo,
  paleta: PaletaArco,
  datos: DatosPdf,
  plan: PlanPaginas,
  numeroPagina: number,
  mostrarVerCategorias = true,
): void {
  dibujarPieComun(lienzo, datos, plan, numeroPagina, {
    fuenteNormal: "jost",
    fuenteNegrita: "jostb",
    colorTexto: paleta.sub,
    colorVerCategorias: paleta.deep,
    mostrarVerCategorias,
    margenX: 22,
    yTexto: lienzo.alto - 16,
  });
}

function dibujarPaginaGrande(
  lienzo: Lienzo,
  paleta: PaletaArco,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "grande" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const prod = pagina.producto;
  const flip = (pagina.indiceGrande ?? 0) % 2 === 1;
  const pb = flip ? paleta.soft : paleta.bg;

  lienzo.pagina(pb);
  lienzo.circulo(flip ? -10 : W + 10, 470, 130, flip ? paleta.bg : paleta.soft);

  lienzo.arcoBorde(34, 26, 292, 364, paleta.deep, 0.8);
  const foto = recursos.fotosPorClave.get(`hero:${prod.id}`);
  if (foto) {
    lienzo.foto(foto, 43, 35, 274, 355, { forma: "arch" });
  } else {
    dibujarPlaceholderArco(lienzo, paleta, prod.nombre, 43, 35, 274, 355);
  }

  // Círculo de precio
  const cx = flip ? 70 : W - 70;
  lienzo.circulo(cx, 378, 43, paleta.deep);
  const medJb = crearMedidor(lienzo, "jostb");
  if (prod.precio === null) {
    lienzo.fuente("jostb", 13.5, paleta.onDeep);
    lienzo.texto("A", cx, 374, { alineacion: "c" });
    lienzo.texto("consultar", cx, 390, { alineacion: "c" });
  } else {
    const sPr = ajustarTamanoUnaLinea(prod.precioTexto, 72, 21, 12.5, medJb);
    lienzo.fuente("jostb", sPr, paleta.onDeep);
    lienzo.texto(prod.precioTexto, cx, prod.precioOriginalTexto ? 381 : 385, { alineacion: "c" });
    if (prod.precioOriginalTexto) {
      lienzo.fuente("jost", 11.5, paleta.onDeep);
      const wOrig = lienzo.texto(prod.precioOriginalTexto, cx, 398, { alineacion: "c" });
      lienzo.linea(cx - wOrig / 2 - 1, 394.5, cx + wOrig / 2 + 1, 394.5, paleta.onDeep, 0.8);
    }
  }

  // Oferta centrada sobre el círculo
  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, cx, 335);

  const catLabel = pagina.etiquetaCategoria || pagina.encabezadoCategoria?.nombre || null;
  let z = 446;
  if (catLabel) {
    const medJbCat = crearMedidor(lienzo, "jostb", 1.8);
    lienzo.fuente("jostb", 11, paleta.deep);
    lienzo.texto(truncarLinea(catLabel.toUpperCase(), W - 64, 11, medJbCat), W / 2, 428, {
      alineacion: "c",
      espaciado: 1.8,
    });
    z = 456;
  }

  const tieneMayor = prod.escalasMayor.length > 0;
  const medIt = crearMedidor(lienzo, "italiana");
  const maxLineasNombre = !catLabel && !tieneMayor && !prod.descripcion ? 3 : 2;
  const resNombre = partirLineas(prod.nombre, W - 56, maxLineasNombre, 27, medIt, 16);
  const lh = resNombre.tamano * 1.1;
  lienzo.fuente("italiana", resNombre.tamano, paleta.ink);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, W / 2, z + idx * lh, { alineacion: "c" });
  });
  let y = z + (resNombre.lineas.length - 1) * lh;

  if (tieneMayor) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, W / 2, y + 11, W - 64, {
      fuente: "jostb",
      tamano: 12,
      colorTexto: paleta.deepSobreBlanco,
      prefijo: "Por mayor: ",
      alineacion: "c",
      pildoraFondo: "#ffffff",
      pildoraAlto: 24,
      pildoraRadio: 12,
      pildoraPadX: 13,
    });
    y += 28;
  }

  if (prod.descripcion && y + 26 < H - 88) {
    const medJost = crearMedidor(lienzo, "jost");
    const resDesc = partirLineas(
      prod.descripcion,
      W - 80,
      tieneMayor ? 1 : 2,
      13.5,
      medJost,
      11,
    );
    lienzo.fuente("jost", resDesc.tamano, paleta.sub);
    resDesc.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, W / 2, y + 22 + idx * 17, { alineacion: "c" });
    });
  }

  lienzo.boton(W / 2 - 92, H - 82, 184, 42, {
    relleno: paleta.deep,
    colorTexto: paleta.onDeep,
    etiqueta: "Pedir por WhatsApp",
    fuente: "jostb",
    tamano: 14,
    radio: 21,
  });

  lienzo.enlaceUrl(0, 0, W, H - 34, prod.waUrl);
  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarTarjetaArco(
  lienzo: Lienzo,
  paleta: PaletaArco,
  recursos: RecursosDibujo,
  prod: ProductoPdf,
  claveFoto: string,
  colIdx: number,
  y: number,
  mostrarCat: boolean,
): void {
  const x = 26 + colIdx * 164;
  const fotoH = mostrarCat ? 142 : 156;
  const foto = recursos.fotosPorClave.get(claveFoto);

  if (foto) {
    lienzo.foto(foto, x, y, 144, fotoH, { forma: "arch" });
  } else {
    dibujarPlaceholderArco(lienzo, paleta, prod.nombre, x, y, 144, fotoH);
  }

  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, x + 72, y + fotoH);

  let z = y + fotoH + (prod.etiquetaOferta ? 33 : 20);
  const medJb = crearMedidor(lienzo, "jostb", 0.8);
  if (mostrarCat && prod.categoriaNombre) {
    lienzo.fuente("jostb", 10.5, paleta.deep);
    lienzo.texto(
      truncarLinea(prod.categoriaNombre.toUpperCase(), 144, 10.5, medJb),
      x + 72,
      z - 3,
      { alineacion: "c", espaciado: 0.8 },
    );
    z += 16;
  }

  const medIt = crearMedidor(lienzo, "italiana");
  const resNombre = partirLineas(prod.nombre, 144, 2, 18, medIt, 12.5);
  lienzo.fuente("italiana", resNombre.tamano, paleta.ink);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, x + 72, z + idx * 19, { alineacion: "c" });
  });
  const e = z + (resNombre.lineas.length - 1) * 19;

  dibujarPrecioCentrado(lienzo, paleta, prod, x + 72, e + 20, 15);

  if (prod.escalasMayor.length > 0) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, x + 72, e + 34, 146, {
      fuente: "jostb",
      tamano: 10.5,
      colorTexto: paleta.deep,
      alineacion: "c",
    });
  }

  lienzo.enlaceUrl(x, y, 144, 234, prod.waUrl);
}

function dibujarTarjetaAncha(
  lienzo: Lienzo,
  paleta: PaletaArco,
  recursos: RecursosDibujo,
  prod: ProductoPdf,
  claveFoto: string,
  y: number,
  mostrarCat = false,
): void {
  const W = lienzo.ancho;
  lienzo.rect(24, y + 4, W - 48, 144, paleta.cardAnchaBg, 20);
  const foto = recursos.fotosPorClave.get(claveFoto);
  if (foto) {
    lienzo.foto(foto, 36, y + 14, 104, 126, { forma: "arch" });
  } else {
    dibujarPlaceholderArco(lienzo, paleta, prod.nombre, 36, y + 14, 104, 126);
  }
  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, 88, y + 136);

  const medJb = crearMedidor(lienzo, "jostb", 0.8);
  if (mostrarCat && prod.categoriaNombre) {
    lienzo.fuente("jostb", 10.5, paleta.deep);
    lienzo.texto(truncarLinea(prod.categoriaNombre.toUpperCase(), 162, 10.5, medJb), 156, y + 25, {
      espaciado: 0.8,
    });
  }

  const medIt = crearMedidor(lienzo, "italiana");
  const resNombre = partirLineas(prod.nombre, 162, 2, 20.5, medIt, 13.5);
  const yNom = y + (mostrarCat ? 44 : 36);
  lienzo.fuente("italiana", resNombre.tamano, paleta.ink);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 156, yNom + idx * 21);
  });
  const e = yNom + (resNombre.lineas.length - 1) * 21;

  lienzo.fuente("jostb", 16, paleta.deep);
  const w1 = lienzo.texto(prod.precioTexto, 156, e + 21);
  if (prod.precio !== null && prod.precioOriginalTexto) {
    lienzo.fuente("jost", 12, paleta.sub);
    const w2 = lienzo.texto(prod.precioOriginalTexto, 156 + w1 + 7, e + 21);
    lienzo.linea(156 + w1 + 6, e + 17.5, 156 + w1 + 8 + w2, e + 17.5, paleta.sub, 0.8);
  }

  if (prod.escalasMayor.length > 0) {
    dibujarLineaMayorComun(lienzo, prod.escalasMayor, prod.mayorDesdeTexto, 156, e + 35, 162, {
      fuente: "jostb",
      tamano: 10.5,
      colorTexto: paleta.deep,
    });
  }

  lienzo.boton(156, y + 112, 96, 28, {
    relleno: paleta.deep,
    colorTexto: paleta.onDeep,
    etiqueta: "Pedir",
    fuente: "jostb",
    tamano: 13,
    radio: 14,
  });

  lienzo.enlaceUrl(24, y + 4, W - 48, 144, prod.waUrl);
}

function dibujarPaginaCuarteto(
  lienzo: Lienzo,
  paleta: PaletaArco,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "cuarteto" }>,
): void {
  const W = lienzo.ancho;
  lienzo.pagina(paleta.bg);

  let yInicio = 46;
  if (pagina.encabezadoCategoria) {
    const cat = pagina.encabezadoCategoria;
    lienzo.fuente("jostb", 11, paleta.deep);
    lienzo.texto(
      `${datos.totalProductos} ${datos.totalProductos === 1 ? "PRODUCTO" : "PRODUCTOS"}`,
      W / 2,
      32,
      { alineacion: "c", espaciado: 2.5 },
    );
    const medIt = crearMedidor(lienzo, "italiana");
    const s = ajustarTamanoUnaLinea(cat.nombre, W - 48, 30, 18, medIt);
    lienzo.fuente("italiana", s, paleta.ink);
    lienzo.texto(truncarLinea(cat.nombre, W - 48, s, medIt), W / 2, 62, { alineacion: "c" });
    yInicio = 78;
  }

  pagina.productos.forEach((prod, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    dibujarTarjetaArco(
      lienzo,
      paleta,
      recursos,
      prod,
      `grid:${prod.id}`,
      col,
      yInicio + row * 260,
      pagina.mostrarCategoria,
    );
  });

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarPaginaTrio(
  lienzo: Lienzo,
  paleta: PaletaArco,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "trio" }>,
): void {
  const W = lienzo.ancho;
  lienzo.pagina(paleta.bg);
  lienzo.circulo(W + 20, 90, 130, paleta.soft);

  let yTop = 74;
  if (pagina.encabezadoCategoria) {
    const cat = pagina.encabezadoCategoria;
    lienzo.fuente("jostb", 11, paleta.deep);
    lienzo.texto(
      `${datos.totalProductos} ${datos.totalProductos === 1 ? "PRODUCTO" : "PRODUCTOS"}`,
      W / 2,
      32,
      { alineacion: "c", espaciado: 2.5 },
    );
    const medIt = crearMedidor(lienzo, "italiana");
    const s = ajustarTamanoUnaLinea(cat.nombre, W - 48, 30, 18, medIt);
    lienzo.fuente("italiana", s, paleta.ink);
    lienzo.texto(truncarLinea(cat.nombre, W - 48, s, medIt), W / 2, 62, { alineacion: "c" });
    yTop = 86;
  }

  dibujarTarjetaArco(lienzo, paleta, recursos, pagina.productos[0], `grid:${pagina.productos[0].id}`, 0, yTop, pagina.mostrarCategoria);
  dibujarTarjetaArco(lienzo, paleta, recursos, pagina.productos[1], `grid:${pagina.productos[1].id}`, 1, yTop, pagina.mostrarCategoria);
  dibujarTarjetaAncha(lienzo, paleta, recursos, pagina.productos[2], `wide:${pagina.productos[2].id}`, 396, pagina.mostrarCategoria);

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarBloqueTitulo(
  lienzo: Lienzo,
  paleta: PaletaArco,
  bloque: Extract<Bloque, { tipo: "titulo" }>,
): void {
  const W = lienzo.ancho;
  const sig = bloque.sigue;
  const medIt = crearMedidor(lienzo, "italiana");
  const s = ajustarTamanoUnaLinea(bloque.categoria.nombre, W - 108, sig ? 21 : 26, 15, medIt);
  lienzo.fuente("italiana", s, paleta.ink);
  const txt = truncarLinea(bloque.categoria.nombre, W - 108, s, medIt);
  const w = lienzo.texto(txt, W / 2, bloque.y + 24, { alineacion: "c" });
  const xIzqFin = W / 2 - w / 2 - 12;
  const xDerIni = W / 2 + w / 2 + 12;
  if (xIzqFin > 24) {
    lienzo.linea(24, bloque.y + 17, xIzqFin, bloque.y + 17, paleta.lineaSuave, 0.8);
  }
  if (xDerIni < W - 24) {
    lienzo.linea(xDerIni, bloque.y + 17, W - 24, bloque.y + 17, paleta.lineaSuave, 0.8);
  }
  if (sig) {
    lienzo.fuente("jost", 11.5, paleta.sub);
    lienzo.texto("sigue", W / 2, bloque.y + 37, { alineacion: "c" });
  }
}

function dibujarIndice(
  lienzo: Lienzo,
  paleta: PaletaArco,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pag: Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>,
): void {
  const W = lienzo.ancho;
  lienzo.fuente("italiana", 34, paleta.ink);
  lienzo.texto("¿Qué buscas?", W / 2, 58, { alineacion: "c" });
  if (pag.totalPartes > 1) {
    lienzo.fuente("jost", 12, paleta.sub);
    lienzo.texto(`${pag.parte} de ${pag.totalPartes}`, W / 2, 78, { alineacion: "c" });
  }

  const medJb = crearMedidor(lienzo, "jostb");
  pag.categorias.forEach((cat, i) => {
    const x = 24 + (i % 3) * 108;
    const y = 94 + Math.floor(i / 3) * 126;
    const foto = recursos.fotosPorClave.get(`idx:${cat.id}`);
    if (foto) {
      lienzo.foto(foto, x, y, 96, 86, { forma: "arch" });
    } else {
      dibujarPlaceholderArco(lienzo, paleta, cat.nombre, x, y, 96, 86);
    }
    const resCat = partirLineas(cat.nombre, 102, 2, 12, medJb, 10.5);
    lienzo.fuente("jostb", resCat.tamano, paleta.ink);
    resCat.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, x + 48, y + 101 + idx * 13.5, { alineacion: "c" });
    });
    const dest = plan.paginaPorCategoria[cat.id];
    if (dest) {
      lienzo.enlacePagina(x, y, 96, 120, dest);
    }
  });

  dibujarPie(lienzo, paleta, datos, plan, pag.numero, false);
}

function dibujarCierre(
  lienzo: Lienzo,
  paleta: PaletaArco,
  datos: DatosPdf,
  recursos: RecursosDibujo,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;

  lienzo.pagina(paleta.deep);
  lienzo.circulo(W + 10, 60, 150, paleta.cierreCirculo);
  lienzo.circulo(0, H - 40, 140, paleta.cierreCirculo);

  const vendedores = datos.vendedores;

  if (vendedores.length >= 2) {
    dibujarCierreVendedoresComun(lienzo, datos, recursos.qrDataUrl, {
      fuenteNegrita: "jostb",
      fuenteNormal: "jost",
      colorTextoFondo: paleta.onDeep,
      colorBotonFondo: paleta.bg,
      colorBotonTexto: paleta.deep,
      radioBoton: 23,
      yInicioBase: 146,
      gapQr: 18,
      colorMarcaDizi: paleta.marcaDiziColor,
      dibujarTitulo: (d) => {
        lienzo.fuente("italiana", 42, paleta.onDeep);
        lienzo.texto("Hecho para ti", W / 2, 96 + d, { alineacion: "c" });
        lienzo.fuente("jost", 14.5, paleta.onDeep);
        lienzo.texto("Escríbenos y te ayudamos a elegir", W / 2, 124 + d, { alineacion: "c" });
      },
      dibujarQr: (x, y, qr) => {
        if (qr) {
          lienzo.arco(x, y - 14, 112, 136, "#ffffff");
          lienzo.imagenDataUrl(qr, "PNG", x + 18, y + 32, 76, 76, "qr-tienda");
        }
      },
    });
    return;
  }

  // 1 vendedor (o 0)
  lienzo.fuente("italiana", 46, paleta.onDeep);
  lienzo.texto("Hecho", W / 2, 118, { alineacion: "c" });
  lienzo.texto("para ti", W / 2, 164, { alineacion: "c" });
  lienzo.fuente("jost", 14.5, paleta.onDeep);
  lienzo.texto("Escríbenos y te ayudamos a elegir", W / 2, 196, { alineacion: "c" });

  const unico = vendedores[0];
  if (unico) {
    lienzo.boton(52, 224, W - 104, 52, {
      relleno: paleta.bg,
      colorTexto: paleta.deep,
      etiqueta: unico.telefonoVisible,
      fuente: "jostb",
      tamano: 18.5,
      radio: 26,
    });
    lienzo.enlaceUrl(52, 224, W - 104, 52, unico.waUrl);
  }

  if (recursos.qrDataUrl) {
    lienzo.arco(W / 2 - 82, 316, 164, 202, "#ffffff");
    lienzo.imagenDataUrl(recursos.qrDataUrl, "PNG", W / 2 - 54, 386, 108, 108, "qr-tienda");
  }

  lienzo.fuente("jostb", 14, paleta.onDeep);
  lienzo.texto("Precios y stock al día en nuestra tienda", W / 2, 550, { alineacion: "c" });
  const medJost = crearMedidor(lienzo, "jost");
  const sUrl = ajustarTamanoUnaLinea(datos.urlTiendaVisible, W - 48, 12.5, 10.5, medJost);
  lienzo.fuente("jost", sUrl, paleta.onDeep);
  lienzo.texto(truncarLinea(datos.urlTiendaVisible, W - 48, sUrl, medJost), W / 2, 570, {
    alineacion: "c",
  });
  lienzo.enlaceUrl(40, 316, W - 80, 260, datos.urlTienda);

  if (datos.mostrarMarcaDizi) {
    lienzo.fuente("jost", 11, paleta.marcaDiziColor);
    lienzo.texto("Catálogo hecho con Dizi", W / 2, H - 22, { alineacion: "c" });
  }
}

export function dibujarCatalogoArco(
  lienzo: Lienzo,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
): void {
  const paleta = construirPaletaArco(datos.colorMarca);
  const paginasIndice: Array<Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>> = [];

  for (const pag of plan.paginas) {
    if (pag.tipo === "portada") {
      dibujarPortadaArco(lienzo, datos, recursos);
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
          dibujarTarjetaArco(
            lienzo,
            paleta,
            recursos,
            bloque.productos[0],
            `grid:${bloque.productos[0].id}`,
            0,
            bloque.y,
            false,
          );
          dibujarTarjetaArco(
            lienzo,
            paleta,
            recursos,
            bloque.productos[1],
            `grid:${bloque.productos[1].id}`,
            1,
            bloque.y,
            false,
          );
        } else if (bloque.tipo === "ancha") {
          dibujarTarjetaAncha(
            lienzo,
            paleta,
            recursos,
            bloque.producto,
            `wide:${bloque.producto.id}`,
            bloque.y,
            false,
          );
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
