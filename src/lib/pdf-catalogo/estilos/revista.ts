/**
 * @file estilos/revista.ts
 * @description Estilo Revista del catálogo en PDF (RF-75.2, diseno.md §3 y §12).
 * Referencia visual: `ref-vitrina-revista.cjs` y `ref-revista-casos-especiales.cjs`.
 */

import { legible, mezclar } from "../color";
import type { Lienzo } from "../lienzo";
import {
  ajustarTamanoUnaLinea,
  formatearLineaMayor,
  partirLineas,
  truncarLinea,
} from "../texto";
import type {
  Bloque,
  CategoriaPdf,
  DatosPdf,
  PlanPaginas,
  ProductoPdf,
} from "../tipos";
import {
  crearMedidor,
  dibujarCierreVendedoresComun,
  dibujarEtiquetaOfertaComun,
  dibujarPieComun,
  dibujarPlaceholderFotoComun,
  resolverSuperficieMarca,
  type RecursosDibujo,
} from "./comun";

export interface PaletaRevista {
  brand: string;
  onBrand: string;
  bg: string;
  ink: string;
  sub: string;
  price: string;
  verCategorias: string;
  tag: string;
  tagText: string;
  placeholderBg: string;
  placeholderInk: string;
  btnCierreBg: string;
  btnCierreText: string;
  marcaDiziColor: string;
  lineaSuave: string;
}

export function construirPaletaRevista(brandColor: string): PaletaRevista {
  const bg = "#faf6f0";
  const ink = "#1f1a17";
  const sub = legible("#6b615a", bg, 4.6);
  const { brand, onBrand, brandMuyClaro } = resolverSuperficieMarca(brandColor);
  const price = legible(brandColor, bg, 4.6);
  const verCategorias = price;
  const tag = brand;
  const tagText = onBrand;
  const placeholderBg = mezclar(brand, "#ffffff", 0.86);
  const placeholderInk = legible(brand, placeholderBg, 4.6);
  const btnCierreBg = brandMuyClaro ? "#161211" : "#ffffff";
  const btnCierreText = brandMuyClaro ? "#ffffff" : legible(brand, "#ffffff", 4.6);
  const marcaDiziColor = onBrand;
  const lineaSuave = mezclar(sub, bg, 0.6);

  return {
    brand,
    onBrand,
    bg,
    ink,
    sub,
    price,
    verCategorias,
    tag,
    tagText,
    placeholderBg,
    placeholderInk,
    btnCierreBg,
    btnCierreText,
    marcaDiziColor,
    lineaSuave,
  };
}

function dibujarPrecioInline(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  prod: ProductoPdf,
  x: number,
  y: number,
  tamano: number,
): void {
  if (prod.precio === null) {
    lienzo.fuente("sansb", Math.max(11.5, tamano * 0.68), paleta.price);
    lienzo.texto(prod.precioTexto, x, y);
    return;
  }
  lienzo.fuente("sansb", tamano, paleta.price);
  const w1 = lienzo.texto(prod.precioTexto, x, y);
  if (prod.precioOriginalTexto) {
    const sOrig = Math.max(11, tamano * 0.62);
    lienzo.fuente("sans", sOrig, paleta.sub);
    const w2 = lienzo.texto(prod.precioOriginalTexto, x + w1 + 7, y);
    lienzo.linea(x + w1 + 7, y - tamano * 0.2, x + w1 + 7 + w2, y - tamano * 0.2, paleta.sub, 0.8);
  }
}

function dibujarBadgeOferta(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  etiqueta: string | null,
  x: number,
  y: number,
): void {
  dibujarEtiquetaOfertaComun(lienzo, etiqueta, x, y, {
    fuente: "sansb",
    tamano: 11.5,
    fondo: paleta.tag,
    colorTexto: paleta.tagText,
    radio: 0,
    alto: 21,
    paddingX: 8,
  });
}

function dibujarPlaceholder(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  nombre: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  dibujarPlaceholderFotoComun(lienzo, nombre, x, y, w, h, {
    fondo: paleta.placeholderBg,
    colorInicial: paleta.placeholderInk,
    fuente: "serif",
  });
}

/**
 * Dibuja la portada de Revista (compartida por LienzoPdf y LienzoCanvas).
 */
export function dibujarPortadaRevista(
  lienzo: Lienzo,
  datos: DatosPdf,
  recursos: Pick<RecursosDibujo, "fotoPortada" | "logo">,
): void {
  const paleta = construirPaletaRevista(datos.colorMarca);
  const W = lienzo.ancho;
  const H = lienzo.alto;

  const tieneFoto = Boolean(recursos.fotoPortada);
  const colorTexto = tieneFoto ? "#ffffff" : paleta.onBrand;

  lienzo.pagina(tieneFoto ? paleta.bg : paleta.brand);

  if (recursos.fotoPortada) {
    lienzo.foto(recursos.fotoPortada, 0, 0, W, H);
  } else {
    // Portada sin foto: recuadro interior en tono suave con inicial editorial (diseno.md §12)
    const marco = mezclar(paleta.brand, colorTexto === "#ffffff" ? "#000000" : "#ffffff", 0.14);
    lienzo.rect(24, 72, W - 48, 300, marco);
    const inicial = (datos.nombre.trim().charAt(0) || "D").toUpperCase();
    lienzo.fuente("serif", 116, colorTexto);
    lienzo.texto(inicial, W / 2, 260, { alineacion: "c" });
  }

  // Barra superior
  lienzo.fuente("sansb", 11, colorTexto);
  lienzo.texto("CATÁLOGO", 24, 40, { espaciado: 2.2 });
  const campMayus = datos.campana.toUpperCase();
  const medBoldCamp = crearMedidor(lienzo, "sansb", 1.4);
  const sCamp = ajustarTamanoUnaLinea(campMayus, 190, 11, 10.5, medBoldCamp);
  lienzo.fuente("sansb", sCamp, colorTexto);
  lienzo.texto(truncarLinea(campMayus, 195, sCamp, medBoldCamp), W - 24, 40, {
    alineacion: "r",
    espaciado: 1.4,
  });
  lienzo.linea(24, 52, W - 24, 52, colorTexto, 0.6);

  // Nombre de la tienda en Serif grande (ajustado para nombres largos E14/E15)
  const medSerif = crearMedidor(lienzo, "serif");
  const resNombre = partirLineas(datos.nombre, W - 46, 3, 56, medSerif, 22);
  const lh = resNombre.tamano * 1.02;
  const baseAbajo = datos.frase ? H - 112 : H - 82;
  const yInicioNombre = baseAbajo - (resNombre.lineas.length - 1) * lh;
  lienzo.fuente("serif", resNombre.tamano, colorTexto);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 22, yInicioNombre + idx * lh);
  });

  // Frase opcional (RF-75.6, máx 2 líneas)
  if (datos.frase) {
    const medSans = crearMedidor(lienzo, "sans");
    const resFrase = partirLineas(datos.frase, W - 48, 2, 14, medSans, 11);
    const yFrase = resFrase.lineas.length > 1 ? H - 86 : H - 74;
    lienzo.fuente("sans", resFrase.tamano, colorTexto);
    resFrase.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, 24, yFrase + idx * (resFrase.tamano * 1.2));
    });
  }

  lienzo.linea(24, H - 56, W - 24, H - 56, colorTexto, 0.6);
  lienzo.fuente("sans", 12.5, colorTexto);
  const etiquetaTotal = `${datos.totalProductos} ${datos.totalProductos === 1 ? "producto" : "productos"}`;
  lienzo.texto(etiquetaTotal, 24, H - 32);
}

function dibujarPie(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  datos: DatosPdf,
  plan: PlanPaginas,
  numeroPagina: number,
  mostrarVerCategorias = true,
): void {
  dibujarPieComun(lienzo, datos, plan, numeroPagina, {
    fuenteNormal: "sans",
    fuenteNegrita: "sansb",
    colorTexto: paleta.sub,
    colorVerCategorias: paleta.verCategorias,
    mostrarVerCategorias,
  });
}

function dibujarEncabezadoHero(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  cat: CategoriaPdf,
  sigue = false,
): number {
  const W = lienzo.ancho;
  const y = 54;
  lienzo.fuente("sansb", 11, paleta.price);
  const sub = sigue
    ? "SIGUE"
    : `${cat.productos.length} ${cat.productos.length === 1 ? "PRODUCTO" : "PRODUCTOS"}`;
  lienzo.texto(sub, 24, y - 24, { espaciado: 1.6 });
  const medSerif = crearMedidor(lienzo, "serif");
  const s = ajustarTamanoUnaLinea(cat.nombre, W - 48, 32, 18, medSerif);
  lienzo.fuente("serif", s, paleta.ink);
  lienzo.texto(truncarLinea(cat.nombre, W - 48, s, medSerif), 23, y + 10);
  return y + 26;
}

function dibujarPaginaGrande(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "grande" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const prod = pagina.producto;
  lienzo.pagina(paleta.bg);

  const conEncabezado = Boolean(pagina.encabezadoCategoria);
  const y0 = pagina.encabezadoCategoria
    ? dibujarEncabezadoHero(lienzo, paleta, pagina.encabezadoCategoria, pagina.sigue)
    : 0;

  const tieneMayor = prod.escalasMayor.length > 0;
  const ih = conEncabezado ? (tieneMayor ? 372 : 392) : pagina.etiquetaCategoria ? 444 : 464;
  const foto = recursos.fotosPorClave.get(`hero:${prod.id}`);

  if (conEncabezado) {
    if (foto) {
      lienzo.foto(foto, 24, y0, W - 24, ih - 18);
    } else {
      dibujarPlaceholder(lienzo, paleta, prod.nombre, 24, y0, W - 24, ih - 18);
    }
    dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, 24, y0 + 14);
  } else {
    if (foto) {
      lienzo.foto(foto, 0, 0, W, ih);
    } else {
      dibujarPlaceholder(lienzo, paleta, prod.nombre, 0, 0, W, ih);
    }
    dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, 0, 22);
  }

  const baseFoto = conEncabezado ? y0 + ih - 18 : ih;
  const yNombre = baseFoto + (pagina.etiquetaCategoria ? 44 : 28);

  if (pagina.etiquetaCategoria) {
    const medBoldEsp = crearMedidor(lienzo, "sansb", 1.4);
    lienzo.fuente("sansb", 11, paleta.price);
    lienzo.texto(
      truncarLinea(pagina.etiquetaCategoria.toUpperCase(), W - 48, 11, medBoldEsp),
      24,
      yNombre - 24,
      { espaciado: 1.4 },
    );
  }

  const by = H - 80;
  const limiteTexto = tieneMayor ? by - 24 : by - 8;
  const medSerif = crearMedidor(lienzo, "serif");
  const maxLineasNombre = !conEncabezado && !prod.descripcion && !tieneMayor ? 3 : 2;
  const resNombre = partirLineas(prod.nombre, W - 48, maxLineasNombre, 22, medSerif, 14);
  const lhNombre = resNombre.tamano * 1.12;
  lienzo.fuente("serif", resNombre.tamano, paleta.ink);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 24, yNombre + idx * lhNombre);
  });

  const yDespuesNombre = yNombre + (resNombre.lineas.length - 1) * lhNombre;
  if (!conEncabezado && prod.descripcion && yDespuesNombre + 22 < limiteTexto) {
    const medSans = crearMedidor(lienzo, "sans");
    const resDesc = partirLineas(prod.descripcion, W - 48, 1, 13, medSans, 11);
    lienzo.fuente("sans", resDesc.tamano, paleta.sub);
    resDesc.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, 24, yDespuesNombre + 19 + idx * 16);
    });
  }

  if (tieneMayor) {
    const medBold = crearMedidor(lienzo, "sansb");
    const lineaMayor = formatearLineaMayor(
      prod.escalasMayor,
      prod.mayorDesdeTexto,
      W - 48,
      12,
      medBold,
      "Por mayor: ",
    );
    if (lineaMayor) {
      lienzo.fuente("sansb", 12, paleta.price);
      lienzo.texto(lineaMayor, 24, by - 6);
    }
  }

  dibujarPrecioInline(lienzo, paleta, prod, 24, by + 27, 22);
  lienzo.boton(W - 24 - 128, by + 3, 128, 38, {
    borde: paleta.ink,
    colorTexto: paleta.ink,
    etiqueta: "Pedir",
    fuente: "sansb",
    tamano: 14,
    radio: 19,
  });

  lienzo.enlaceUrl(0, y0, W, H - y0 - 34, prod.waUrl);
  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarPaginaDuo(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "duo" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  lienzo.pagina(paleta.bg);

  const pw = 204;
  const ph = 290;
  const medSerif = crearMedidor(lienzo, "serif");
  const medBold = crearMedidor(lienzo, "sansb");

  pagina.productos.forEach((prod, k) => {
    const y = k === 0 ? 0 : H - ph - 34;
    const xFoto = k === 0 ? 0 : W - pw;
    const tx0 = k === 0 ? pw + 14 : 20;
    const tw0 = W - pw - 34;

    const foto = recursos.fotosPorClave.get(`duo:${prod.id}`);
    if (foto) {
      lienzo.foto(foto, xFoto, y, pw, ph);
    } else {
      dibujarPlaceholder(lienzo, paleta, prod.nombre, xFoto, y, pw, ph);
    }
    dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, xFoto, y + (k === 0 ? 18 : 0));

    let yy = y + (k === 0 ? 40 : 34);
    if (pagina.mostrarCategoria && prod.categoriaNombre) {
      const medBoldCat = crearMedidor(lienzo, "sansb", 1);
      lienzo.fuente("sansb", 10.5, paleta.price);
      lienzo.texto(
        truncarLinea(prod.categoriaNombre.toUpperCase(), tw0, 10.5, medBoldCat),
        tx0,
        yy,
        { espaciado: 1 },
      );
      yy += 24;
    } else {
      yy += 16;
    }

    const tieneMayor = prod.escalasMayor.length > 0;
    const maxLineas = tieneMayor ? 3 : 4;
    const resNombre = partirLineas(prod.nombre, tw0, maxLineas, 19, medSerif, 13);
    const lh = resNombre.tamano * 1.15;
    lienzo.fuente("serif", resNombre.tamano, paleta.ink);
    resNombre.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, tx0, yy + idx * lh);
    });
    yy += (resNombre.lineas.length - 1) * lh + 26;

    if (prod.precio === null) {
      lienzo.fuente("sansb", 13.5, paleta.price);
      lienzo.texto(prod.precioTexto, tx0, yy);
    } else {
      const sPrecio = ajustarTamanoUnaLinea(prod.precioTexto, tw0, 18, 13, medBold);
      lienzo.fuente("sansb", sPrecio, paleta.price);
      lienzo.texto(prod.precioTexto, tx0, yy);
      if (prod.precioOriginalTexto) {
        lienzo.fuente("sans", 11.5, paleta.sub);
        const w2 = lienzo.texto(prod.precioOriginalTexto, tx0, yy + 16);
        lienzo.linea(tx0, yy + 12.5, tx0 + w2, yy + 12.5, paleta.sub, 0.8);
        yy += 16;
      }
    }

    if (tieneMayor) {
      const lineaMayor = formatearLineaMayor(
        prod.escalasMayor,
        prod.mayorDesdeTexto,
        tw0,
        10.5,
        medBold,
      );
      if (lineaMayor) {
        lienzo.fuente("sansb", 10.5, paleta.price);
        lienzo.texto(lineaMayor, tx0, yy + 16);
        yy += 16;
      }
    }

    const yBtn = Math.min(y + ph - 44, yy + 16);
    lienzo.boton(tx0, yBtn, Math.min(tw0, 96), 34, {
      borde: paleta.ink,
      colorTexto: paleta.ink,
      etiqueta: "Pedir",
      fuente: "sansb",
      tamano: 13,
      radio: 17,
    });

    lienzo.enlaceUrl(0, y, W, ph, prod.waUrl);
  });

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarBloqueTitulo(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  bloque: Extract<Bloque, { tipo: "titulo" }>,
): void {
  const m = 22;
  const W = lienzo.ancho;
  const sig = bloque.sigue;
  const medSerif = crearMedidor(lienzo, "serif");
  const labelDer = sig
    ? "sigue"
    : `${bloque.categoria.productos.length} ${bloque.categoria.productos.length === 1 ? "producto" : "productos"}`;

  lienzo.fuente("sans", 12, paleta.sub);
  const wDer = lienzo.texto(labelDer, W - m, bloque.y + (sig ? 14 : 21), { alineacion: "r" });

  const sTit = sig ? 17 : 24;
  const maxW = Math.max(80, W - 2 * m - wDer - 12);
  lienzo.fuente("serif", sTit, paleta.ink);
  lienzo.texto(truncarLinea(bloque.categoria.nombre, maxW, sTit, medSerif), m, bloque.y + (sig ? 14 : 22));

  const yLinea = bloque.y + (sig ? 22 : 31);
  lienzo.linea(m, yLinea, W - m, yLinea, paleta.lineaSuave, 0.6);
}

function dibujarTarjetaCuadricula(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  recursos: RecursosDibujo,
  prod: ProductoPdf,
  x: number,
  y: number,
  w: number,
  altoFila: number,
  tieneMayorFila: boolean,
): void {
  const capH = 66 + (tieneMayorFila ? 15 : 0);
  const ih = Math.max(96, altoFila - capH);
  const foto = recursos.fotosPorClave.get(`grid:${prod.id}`);

  if (foto) {
    lienzo.foto(foto, x, y, w, ih);
  } else {
    dibujarPlaceholder(lienzo, paleta, prod.nombre, x, y, w, ih);
  }
  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, x, y);

  const medBold = crearMedidor(lienzo, "sansb");
  const resNombre = partirLineas(prod.nombre, w - 2, 2, 13.5, medBold, 11);
  lienzo.fuente("sansb", resNombre.tamano, paleta.ink);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, x, y + ih + 17 + idx * 16);
  });

  const py = y + ih + 17 + 2 * 16 + 4;
  dibujarPrecioInline(lienzo, paleta, prod, x, py, 15.5);

  if (prod.escalasMayor.length > 0) {
    const lineaMayor = formatearLineaMayor(
      prod.escalasMayor,
      prod.mayorDesdeTexto,
      w - 2,
      10.5,
      medBold,
    );
    if (lineaMayor) {
      lienzo.fuente("sansb", 10.5, paleta.price);
      lienzo.texto(lineaMayor, x, py + 15);
    }
  }

  lienzo.enlaceUrl(x, y, w, altoFila, prod.waUrl);
}

function dibujarTarjetaAncha(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  recursos: RecursosDibujo,
  prod: ProductoPdf,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const iw = Math.round(h * 0.86);
  const foto = recursos.fotosPorClave.get(`wide:${prod.id}`);
  if (foto) {
    lienzo.foto(foto, x, y, iw, h);
  } else {
    dibujarPlaceholder(lienzo, paleta, prod.nombre, x, y, iw, h);
  }
  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, x, y);

  const x0 = x + iw + 18;
  const tw0 = w - iw - 24;
  const medSerif = crearMedidor(lienzo, "serif");
  const medBold = crearMedidor(lienzo, "sansb");
  const resNombre = partirLineas(prod.nombre, tw0, 2, 18.5, medSerif, 13);
  lienzo.fuente("serif", resNombre.tamano, paleta.ink);
  resNombre.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, x0, y + 32 + idx * 21);
  });

  const yPrecio = y + 32 + (resNombre.lineas.length - 1) * 21 + 26;
  dibujarPrecioInline(lienzo, paleta, prod, x0, yPrecio, 16.5);

  if (prod.escalasMayor.length > 0) {
    const lineaMayor = formatearLineaMayor(
      prod.escalasMayor,
      prod.mayorDesdeTexto,
      tw0,
      10.5,
      medBold,
    );
    if (lineaMayor) {
      lienzo.fuente("sansb", 10.5, paleta.price);
      lienzo.texto(lineaMayor, x0, yPrecio + 16);
    }
  }

  lienzo.boton(x0, y + h - 42, 96, 33, {
    borde: paleta.ink,
    colorTexto: paleta.ink,
    etiqueta: "Pedir",
    fuente: "sansb",
    tamano: 13.5,
    radio: 16.5,
  });

  lienzo.enlaceUrl(x, y, w, h, prod.waUrl);
}

function dibujarIndice(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
  pag: Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const y0 = 62;

  lienzo.fuente("serif", 32, paleta.ink);
  lienzo.texto("Categorías", 23, y0);

  if (pag.totalPartes > 1) {
    lienzo.fuente("sans", 13, paleta.sub);
    lienzo.texto(`${pag.parte} de ${pag.totalPartes}`, W - 22, y0, { alineacion: "r" });
  }

  const two = datos.categorias.length > 5;
  const g = 12;
  const rows = two ? 5 : Math.max(1, pag.categorias.length);
  const h = (H - y0 - 22 - 44 - g * (rows - 1)) / rows;
  const m = 22;
  const w = two ? (W - 2 * m - g) / 2 : W - 2 * m;
  const medSerif = crearMedidor(lienzo, "serif");

  pag.categorias.forEach((cat, i) => {
    const x = two ? m + (i % 2) * (w + g) : m;
    const y = y0 + 22 + (two ? Math.floor(i / 2) : i) * (h + g);
    const foto = recursos.fotosPorClave.get(`idx:${cat.id}`);
    const textoSobreTarjeta = foto ? "#ffffff" : paleta.onBrand;

    if (foto) {
      lienzo.foto(foto, x, y, w, h);
    } else {
      lienzo.rect(x, y, w, h, paleta.brand);
    }

    const etiquetaCant = `${cat.productos.length} ${cat.productos.length === 1 ? "producto" : "productos"}`;
    if (two) {
      const resCat = partirLineas(cat.nombre, w - 24, 2, 16.5, medSerif, 12);
      lienzo.fuente("serif", resCat.tamano, textoSobreTarjeta);
      resCat.lineas.forEach((linea, z) => {
        lienzo.texto(linea, x + 12, y + h - 28 - (resCat.lineas.length - 1 - z) * 18);
      });
      lienzo.fuente("sans", 11.5, textoSobreTarjeta);
      lienzo.texto(etiquetaCant, x + 12, y + h - 12);
    } else {
      lienzo.fuente("sans", 12.5, textoSobreTarjeta);
      const wCant = lienzo.texto(etiquetaCant, x + w - 14, y + h - 20, { alineacion: "r" });
      const maxAnchoNombre = Math.max(80, w - 36 - wCant);
      const sCat = ajustarTamanoUnaLinea(cat.nombre, maxAnchoNombre, 23, 14, medSerif);
      lienzo.fuente("serif", sCat, textoSobreTarjeta);
      lienzo.texto(truncarLinea(cat.nombre, maxAnchoNombre, sCat, medSerif), x + 14, y + h - 19);
    }

    const paginaDestino = plan.paginaPorCategoria[cat.id];
    if (paginaDestino) {
      lienzo.enlacePagina(x, y, w, h, paginaDestino);
    }
  });

  dibujarPie(lienzo, paleta, datos, plan, pag.numero, false);
}

function dibujarCierre(
  lienzo: Lienzo,
  paleta: PaletaRevista,
  datos: DatosPdf,
  recursos: RecursosDibujo,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;

  lienzo.pagina(paleta.brand);
  const vendedores = datos.vendedores;

  if (vendedores.length >= 2) {
    dibujarCierreVendedoresComun(lienzo, datos, recursos.qrDataUrl, {
      fuenteNegrita: "sansb",
      fuenteNormal: "sans",
      colorTextoFondo: paleta.onBrand,
      colorBotonFondo: paleta.btnCierreBg,
      colorBotonTexto: paleta.btnCierreText,
      radioBoton: 0,
      yInicioBase: 142,
      gapQr: 18,
      colorMarcaDizi: paleta.marcaDiziColor,
      dibujarTitulo: (d) => {
        lienzo.fuente("serif", 36, paleta.onBrand);
        lienzo.texto("¿Te gustó algo?", W / 2, 78 + d, { alineacion: "c" });
        lienzo.texto("Escríbenos.", W / 2, 116 + d, { alineacion: "c" });
      },
      dibujarQr: (x, y, qr) => {
        if (qr) {
          lienzo.rect(x, y, 112, 112, "#ffffff", 0);
          lienzo.imagenDataUrl(qr, "PNG", x + 7, y + 7, 98, 98, "qr-tienda");
        }
      },
    });
    return;
  }

  // 1 vendedor (o 0)
  lienzo.fuente("serif", 38, paleta.onBrand);
  lienzo.texto("¿Te gustó algo?", W / 2, 118, { alineacion: "c" });
  lienzo.texto("Escríbenos.", W / 2, 162, { alineacion: "c" });
  lienzo.fuente("sans", 14.5, paleta.onBrand);
  lienzo.texto("Te confirmamos stock, tallas y entrega.", W / 2, 196, { alineacion: "c" });

  const unico = vendedores[0];
  if (unico) {
    lienzo.boton(40, 224, W - 80, 54, {
      relleno: paleta.btnCierreBg,
      colorTexto: paleta.btnCierreText,
      etiqueta: unico.telefonoVisible,
      fuente: "sansb",
      tamano: 18,
      radio: 27,
    });
    lienzo.enlaceUrl(40, 224, W - 80, 54, unico.waUrl);
  }

  if (recursos.qrDataUrl) {
    lienzo.rect(W / 2 - 66, 336, 132, 132, "#ffffff", 0);
    lienzo.imagenDataUrl(recursos.qrDataUrl, "PNG", W / 2 - 58, 344, 116, 116, "qr-tienda");
  }

  lienzo.fuente("sansb", 14.5, paleta.onBrand);
  lienzo.texto("Precios y stock al día en nuestra tienda", W / 2, 500, { alineacion: "c" });
  const medSans = crearMedidor(lienzo, "sans");
  const sUrl = ajustarTamanoUnaLinea(datos.urlTiendaVisible, W - 48, 13, 10.5, medSans);
  lienzo.fuente("sans", sUrl, paleta.onBrand);
  lienzo.texto(truncarLinea(datos.urlTiendaVisible, W - 48, sUrl, medSans), W / 2, 522, {
    alineacion: "c",
  });
  lienzo.enlaceUrl(40, 330, W - 80, 200, datos.urlTienda);

  if (datos.mostrarMarcaDizi) {
    lienzo.fuente("sans", 11, paleta.marcaDiziColor);
    lienzo.texto("Catálogo hecho con Dizi", W / 2, H - 22, { alineacion: "c" });
  }
}

export function dibujarCatalogoRevista(
  lienzo: Lienzo,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujo,
): void {
  const paleta = construirPaletaRevista(datos.colorMarca);
  const paginasIndice: Array<Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>> = [];

  for (const pag of plan.paginas) {
    if (pag.tipo === "portada") {
      dibujarPortadaRevista(lienzo, datos, recursos);
    } else if (pag.tipo === "indice") {
      lienzo.pagina(paleta.bg);
      paginasIndice.push(pag);
    } else if (pag.tipo === "grande") {
      dibujarPaginaGrande(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "duo") {
      dibujarPaginaDuo(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "cuadricula") {
      lienzo.pagina(paleta.bg);
      const m = 22;
      const g = 14;
      const colW = (lienzo.ancho - 2 * m - g) / 2;
      for (const bloque of pag.bloques) {
        if (bloque.tipo === "titulo") {
          dibujarBloqueTitulo(lienzo, paleta, bloque);
        } else if (bloque.tipo === "fila") {
          dibujarTarjetaCuadricula(
            lienzo,
            paleta,
            recursos,
            bloque.productos[0],
            m,
            bloque.y,
            colW,
            bloque.alto,
            bloque.tieneMayor,
          );
          dibujarTarjetaCuadricula(
            lienzo,
            paleta,
            recursos,
            bloque.productos[1],
            m + colW + g,
            bloque.y,
            colW,
            bloque.alto,
            bloque.tieneMayor,
          );
        } else if (bloque.tipo === "ancha") {
          dibujarTarjetaAncha(
            lienzo,
            paleta,
            recursos,
            bloque.producto,
            m,
            bloque.y,
            lienzo.ancho - 2 * m,
            bloque.alto,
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
