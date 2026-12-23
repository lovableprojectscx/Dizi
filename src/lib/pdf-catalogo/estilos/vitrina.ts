/**
 * @file estilos/vitrina.ts
 * @description Estilo Vitrina del catálogo en PDF (RF-75.2, diseno.md §3 y §11).
 * Referencia visual: `muestras/5-estilos-pocos-productos.png`, `5-estilos-muchos-productos.png`
 * y `vitrina-casos-especiales.png` (`prototipos/ref-vitrina-casos-especiales.cjs`).
 * No decide ninguna regla de negocio: solo dibuja `DatosPdf` + `PlanPaginas` sobre `Lienzo`.
 */

import { contraste, legible, mezclar, oscurecerParaBlanco, textoSobre } from "../color";
import type { Lienzo } from "../lienzo";
import type { NombreFuentePdf } from "../fuentes";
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
  FotoProcesada,
  PlanPaginas,
  ProductoPdf,
} from "../tipos";

export interface PaletaVitrina {
  brand: string;
  onBrand: string;
  circuloClaro: string;
  circuloOscuro: string;
  bg: string;
  card: string;
  ink: string;
  sub: string;
  price: string;
  verCategorias: string;
  tag: string;
  tagText: string;
  wa: string;
  waText: string;
  placeholderBg: string;
  placeholderInk: string;
  pillPortadaBg: string;
  pillPortadaText: string;
  btnCierreBg: string;
  btnCierreText: string;
  marcaDiziColor: string;
}

/**
 * Calcula toda la paleta de Vitrina a partir del `brandColor` garantizando contraste >= 4.5:1
 * en TODOS los textos, incluso para blanco (#ffffff), negro (#000000), amarillo claro y #ff0000 (E29).
 */
export function construirPaletaVitrina(brandColor: string): PaletaVitrina {
  const bg = mezclar(brandColor, "#ffffff", 0.9);
  const card = "#ffffff";
  const ink = legible(mezclar(brandColor, "#1a0e12", 0.85), card, 7);
  const sub = legible(mezclar(ink, bg, 0.35), bg, 4.6);
  const price = legible(brandColor, card, 4.6);
  const verCategorias = legible(brandColor, bg, 4.6);
  const tag = "#ffd34d";
  const tagText = legible("#3a2200", tag, 7);
  const wa = "#128c4a";
  const waText = "#ffffff";

  // Regla C5: si el blanco tiene >= 3.5:1 sobre el color de marca, texto blanco y superficie
  // oscurecida lo mínimo hasta llegar a 4.6:1; círculos más oscuros (o más claros si ya es muy oscura).
  let brand: string;
  let onBrand: string;
  let circuloClaro: string;
  let circuloOscuro: string;
  const brandMuyClaro = contraste("#ffffff", brandColor) < 1.35;

  if (contraste("#ffffff", brandColor) >= 3.5) {
    onBrand = "#ffffff";
    brand = oscurecerParaBlanco(brandColor, 4.6);
    if (contraste("#ffffff", brand) > 12) {
      circuloClaro = mezclar(brand, "#ffffff", 0.1);
      circuloOscuro = mezclar(brand, "#ffffff", 0.06);
    } else {
      circuloClaro = mezclar(brand, "#000000", 0.08);
      circuloOscuro = mezclar(brand, "#000000", 0.13);
    }
  } else {
    brand = brandColor;
    onBrand = textoSobre(brand);
    if (brandMuyClaro) {
      circuloClaro = mezclar(brand, "#000000", 0.05);
      circuloOscuro = mezclar(brand, "#000000", 0.09);
    } else {
      circuloClaro = mezclar(brand, "#ffffff", 0.2);
      circuloOscuro = mezclar(brand, "#ffffff", 0.12);
    }
  }

  const pillPortadaBg = brandMuyClaro ? "#161211" : "#ffffff";
  const pillPortadaText = brandMuyClaro ? "#ffffff" : legible(brand, "#ffffff", 4.6);

  const btnCierreBg = brandMuyClaro ? "#161211" : "#ffffff";
  const btnCierreText = brandMuyClaro ? "#ffffff" : legible(brand, "#ffffff", 4.6);

  const placeholderBg = mezclar(brand, "#ffffff", 0.82);
  const placeholderInk = legible(brand, placeholderBg, 4.6);

  // C5.3: "Catálogo hecho con Dizi" usa el mismo color del texto de portada/cierre
  const marcaDiziColor = onBrand;

  return {
    brand,
    onBrand,
    circuloClaro,
    circuloOscuro,
    bg,
    card,
    ink,
    sub,
    price,
    verCategorias,
    tag,
    tagText,
    wa,
    waText,
    placeholderBg,
    placeholderInk,
    pillPortadaBg,
    pillPortadaText,
    btnCierreBg,
    btnCierreText,
    marcaDiziColor,
  };
}

export interface RecursosDibujoVitrina {
  fotoPortada: FotoProcesada | null;
  logo: FotoProcesada | null;
  /** Fotos ya recortadas por clave de uso (ej. `hero:<id>`, `grid:<id>`, `idx:<catId>`) */
  fotosPorClave: Map<string, FotoProcesada>;
  qrDataUrl: string | null;
}

function crearMedidor(lienzo: Lienzo, fuente: NombreFuentePdf) {
  return (texto: string, tamano: number) => {
    lienzo.fuente(fuente, tamano);
    return lienzo.medirTexto(texto);
  };
}

function dibujarPlaceholderFoto(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  nombre: string,
  x: number,
  y: number,
  w: number,
  h: number,
  radio: number,
): void {
  lienzo.rect(x, y, w, h, paleta.placeholderBg, radio);
  const inicial = (nombre.trim().charAt(0) || "P").toUpperCase();
  const s = Math.max(24, Math.min(64, Math.round(Math.min(w, h) * 0.34)));
  lienzo.fuente("outfitb", s, paleta.placeholderInk);
  lienzo.texto(inicial, x + w / 2, y + h / 2 + s * 0.35, { alineacion: "c" });
}

function dibujarBadgeOferta(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  etiqueta: string | null,
  x: number,
  y: number,
): void {
  if (!etiqueta) return;
  lienzo.fuente("outfitb", 11.5, paleta.tagText);
  const w = lienzo.medirTexto(etiqueta) + 16;
  lienzo.rect(x, y, w, 21, paleta.tag, 10.5);
  lienzo.fuente("outfitb", 11.5, paleta.tagText);
  lienzo.texto(etiqueta, x + 8, y + 14.6);
}

function dibujarPrecioInline(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  prod: ProductoPdf,
  x: number,
  y: number,
  tamano: number,
): void {
  if (prod.precio === null) {
    lienzo.fuente("outfitb", Math.max(11.5, tamano * 0.68), paleta.price);
    lienzo.texto(prod.precioTexto, x, y);
    return;
  }
  lienzo.fuente("outfitb", tamano, paleta.price);
  const w1 = lienzo.texto(prod.precioTexto, x, y);
  if (prod.precioOriginalTexto) {
    const sOrig = Math.max(11, tamano * 0.62);
    lienzo.fuente("outfitm", sOrig, paleta.sub);
    const w2 = lienzo.texto(prod.precioOriginalTexto, x + w1 + 7, y);
    lienzo.linea(x + w1 + 7, y - tamano * 0.2, x + w1 + 7 + w2, y - tamano * 0.2, paleta.sub, 0.8);
  }
}

/**
 * Dibuja únicamente la portada de Vitrina. Usado tanto por `LienzoPdf` como por `LienzoCanvas` (Opción B).
 */
export function dibujarPortadaVitrina(
  lienzo: Lienzo,
  datos: DatosPdf,
  recursos: Pick<RecursosDibujoVitrina, "fotoPortada" | "logo">,
): void {
  const paleta = construirPaletaVitrina(datos.colorMarca);
  const W = lienzo.ancho;
  const H = lienzo.alto;

  lienzo.pagina(paleta.brand);
  lienzo.circulo(W + 10, 40, 150, paleta.circuloClaro);
  lienzo.circulo(-20, H - 60, 130, paleta.circuloOscuro);

  // Encabezado de campaña
  lienzo.fuente("outfitb", 12, paleta.onBrand);
  const textoCampana = `Catálogo · ${datos.campana}`;
  const sCamp = ajustarTamanoUnaLinea(
    textoCampana,
    W - 40,
    12,
    10.5,
    crearMedidor(lienzo, "outfitb"),
  );
  lienzo.fuente("outfitb", sCamp, paleta.onBrand);
  lienzo.texto(textoCampana, W / 2, 56, { alineacion: "c" });

  // Foto principal o portada de color con inicial cuando no hay fotos (RF-75.5, E26)
  if (recursos.fotoPortada) {
    lienzo.foto(recursos.fotoPortada, 30, 96, W - 60, 330, { radio: 34 });
  } else {
    lienzo.rect(30, 96, W - 60, 330, paleta.circuloClaro, 34);
    const inicial = (datos.nombre.charAt(0) || "D").toUpperCase();
    lienzo.fuente("outfitb", 104, paleta.onBrand);
    lienzo.texto(inicial, W / 2, 290, { alineacion: "c" });
  }

  // Círculo de logo o inicial
  lienzo.circulo(W / 2, 426, 50, "#ffffff");
  if (recursos.logo) {
    lienzo.foto(recursos.logo, W / 2 - 45, 426 - 45, 90, 90, { forma: "circle" });
  } else {
    const inicialLogo = (datos.nombre.charAt(0) || "D").toUpperCase();
    const colorInicial = legible(paleta.brand, "#ffffff", 4.6);
    lienzo.fuente("outfitb", 40, colorInicial);
    lienzo.texto(inicialLogo, W / 2, 426 + 14, { alineacion: "c" });
  }

  // Nombre de la tienda (baja de tamaño o pasa a 2 líneas si es largo, E14, E15)
  const medidorBold = crearMedidor(lienzo, "outfitb");
  const anchoNombre = W - 44;
  let tamNombre = ajustarTamanoUnaLinea(datos.nombre, anchoNombre, 38, 22, medidorBold);
  let lineasNombre: string[];
  if (medidorBold(datos.nombre, tamNombre) <= anchoNombre) {
    lineasNombre = [datos.nombre];
  } else {
    const res = partirLineas(datos.nombre, anchoNombre, 2, 24, medidorBold, 14);
    lineasNombre = res.lineas;
    tamNombre = res.tamano;
  }

  const yNombreBase = lineasNombre.length === 1 ? 514 : 502;
  const lhNombre = tamNombre * 1.12;
  lienzo.fuente("outfitb", tamNombre, paleta.onBrand);
  lineasNombre.forEach((linea, idx) => {
    lienzo.texto(linea, W / 2, yNombreBase + idx * lhNombre, { alineacion: "c" });
  });

  // Frase opcional (RF-75.6, máx 2 líneas)
  if (datos.frase) {
    const yFrase = yNombreBase + (lineasNombre.length - 1) * lhNombre + 22;
    const maxLineasFrase = lineasNombre.length === 1 ? 2 : 1;
    const resFrase = partirLineas(
      datos.frase,
      W - 56,
      maxLineasFrase,
      13.5,
      crearMedidor(lienzo, "outfitm"),
      11,
    );
    lienzo.fuente("outfitm", resFrase.tamano, paleta.onBrand);
    resFrase.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, W / 2, yFrase + idx * (resFrase.tamano * 1.2), { alineacion: "c" });
    });
  }

  // Pastilla de cantidad de productos
  const etiquetaTotal = `${datos.totalProductos} ${datos.totalProductos === 1 ? "producto" : "productos"}`;
  lienzo.fuente("outfitb", 13, paleta.pillPortadaText);
  const wPill = lienzo.medirTexto(etiquetaTotal) + 34;
  lienzo.rect((W - wPill) / 2, 578, wPill, 34, paleta.pillPortadaBg, 17);
  lienzo.fuente("outfitb", 13, paleta.pillPortadaText);
  lienzo.texto(etiquetaTotal, W / 2, 599.5, { alineacion: "c" });
}

function dibujarPie(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  datos: DatosPdf,
  plan: PlanPaginas,
  numeroPagina: number,
  mostrarVerCategorias = true,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const verCat = mostrarVerCategorias && plan.tieneIndice && Boolean(plan.paginaIndice);
  const maxNombreAncho = verCat ? 105 : 220;
  const nombrePie = truncarLinea(datos.nombre, maxNombreAncho, 10.5, crearMedidor(lienzo, "outfitm"));

  lienzo.fuente("outfitm", 10.5, paleta.sub);
  lienzo.texto(nombrePie, 20, H - 17);
  lienzo.texto(String(numeroPagina), W - 20, H - 17, { alineacion: "r" });
  lienzo.enlaceUrl(0, H - 32, Math.min(130, W / 2 - 55), 32, datos.urlTienda);

  if (verCat && plan.paginaIndice) {
    lienzo.fuente("outfitb", 11.5, paleta.verCategorias);
    const w = lienzo.texto("Ver categorías", W / 2, H - 17, { alineacion: "c" });
    lienzo.linea(W / 2 - w / 2, H - 14, W / 2 + w / 2, H - 14, paleta.verCategorias, 0.6);
    lienzo.enlacePagina(W / 2 - 60, H - 34, 120, 34, plan.paginaIndice);
  }
}

function dibujarEncabezadoHero(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  cat: CategoriaPdf,
  sigue = false,
): number {
  const W = lienzo.ancho;
  const y = 58;
  lienzo.rect(0, 0, W, y + 36, paleta.brand);
  const medBold = crearMedidor(lienzo, "outfitb");
  const s = ajustarTamanoUnaLinea(cat.nombre, W - 44, 28, 16, medBold);
  lienzo.fuente("outfitb", s, paleta.onBrand);
  lienzo.texto(truncarLinea(cat.nombre, W - 44, s, medBold), 22, y + 4);
  lienzo.fuente("outfitm", 13, paleta.onBrand);
  const sub = sigue
    ? "sigue"
    : `${cat.productos.length} ${cat.productos.length === 1 ? "producto" : "productos"}`;
  lienzo.texto(sub, 22, y + 23);
  return y + 54;
}

function dibujarPaginaGrande(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujoVitrina,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "grande" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const prod = pagina.producto;
  const tieneMayor = prod.escalasMayor.length > 0;
  const conEncabezado = Boolean(pagina.encabezadoCategoria);

  lienzo.pagina(paleta.bg);
  const y0 = pagina.encabezadoCategoria
    ? dibujarEncabezadoHero(lienzo, paleta, pagina.encabezadoCategoria, pagina.sigue)
    : 24;

  // diseno.md §11: con título de categoría y por mayor, la foto baja 26 pt y no va descripción
  const ih = Math.min(W - 40, H - y0 - 236 - (conEncabezado && tieneMayor ? 26 : 0));
  lienzo.rect(16, y0, W - 32, H - y0 - 40, paleta.card, 26);

  const foto = recursos.fotosPorClave.get(`hero:${prod.id}`);
  if (foto) {
    lienzo.foto(foto, 24, y0 + 8, W - 48, ih, { radio: 20 });
  } else {
    dibujarPlaceholderFoto(lienzo, paleta, prod.nombre, 24, y0 + 8, W - 48, ih, 20);
  }

  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, 36, y0 + 20);

  const y = y0 + 8 + ih + (pagina.etiquetaCategoria ? 46 : 32);
  if (pagina.etiquetaCategoria) {
    const medBold = crearMedidor(lienzo, "outfitb");
    lienzo.fuente("outfitb", 11, paleta.price);
    lienzo.texto(
      truncarLinea(pagina.etiquetaCategoria.toUpperCase(), W - 76, 11, medBold),
      36,
      y - 24,
      { espaciado: 0.6 },
    );
  }

  // C8: en página grande sin título de categoría, permitir hasta 3 líneas si no choca con lo de abajo
  const limiteInferiorTexto = tieneMayor ? H - 172 : H - 140;
  const medBold = crearMedidor(lienzo, "outfitb");
  const maxLineasNombre = !conEncabezado && y + 2 * (20 * 1.15) + 12 < limiteInferiorTexto ? 3 : 2;
  const tamNombreBase = maxLineasNombre === 3 ? 20 : 22;
  const resNom = partirLineas(prod.nombre, W - 76, maxLineasNombre, tamNombreBase, medBold, 13);
  lienzo.fuente("outfitb", resNom.tamano, paleta.ink);
  const lhNom = resNom.tamano * 1.15;
  resNom.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, 36, y + idx * lhNom);
  });
  const yDespuesNombre = y + (resNom.lineas.length - 1) * lhNom;

  // Pastilla de por mayor sobre el precio (diseno.md §11)
  if (tieneMayor) {
    const medMayor = crearMedidor(lienzo, "outfitb");
    const txtMayor = formatearLineaMayor(
      prod.escalasMayor,
      prod.mayorDesdeTexto,
      W - 104,
      12,
      medMayor,
      "Por mayor: ",
    );
    if (txtMayor) {
      lienzo.fuente("outfitb", 12, paleta.price);
      const q = lienzo.medirTexto(txtMayor) + 22;
      const pillBg = mezclar(paleta.brand, "#ffffff", 0.88);
      const pillInk = legible(paleta.brand, pillBg, 4.6);
      lienzo.rect(36, H - 164, q, 24, pillBg, 12);
      lienzo.fuente("outfitb", 12, pillInk);
      lienzo.texto(txtMayor, 47, H - 147.6);
    }
  }

  // Descripción solo si cabe sin encimarse con por mayor o precio
  const limiteDescY = tieneMayor ? H - 172 : H - 140;
  if (prod.descripcion && !(conEncabezado && tieneMayor) && yDespuesNombre + 22 < limiteDescY) {
    const maxLineasDesc = yDespuesNombre + 40 < limiteDescY ? 2 : 1;
    const resDesc = partirLineas(
      prod.descripcion,
      W - 76,
      maxLineasDesc,
      13,
      crearMedidor(lienzo, "outfitm"),
      10.5,
    );
    lienzo.fuente("outfitm", resDesc.tamano, paleta.sub);
    resDesc.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, 36, yDespuesNombre + 20 + idx * 16.5);
    });
  }

  dibujarPrecioInline(lienzo, paleta, prod, 36, H - 114, 24);
  lienzo.boton(32, H - 98, W - 64, 46, {
    fill: undefined,
    relleno: paleta.wa,
    colorTexto: paleta.waText,
    etiqueta: "Pedir por WhatsApp",
    fuente: "outfitb",
    tamano: 15,
  } as Parameters<Lienzo["boton"]>[4]);
  lienzo.enlaceUrl(16, y0, W - 32, H - y0 - 40, prod.waUrl);

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarPaginaDuo(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujoVitrina,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "duo" }>,
): void {
  const W = lienzo.ancho;
  lienzo.pagina(paleta.bg);
  const m = 16;
  const ih = 180;
  const ww = W - 2 * m;
  let y = 20;

  for (const prod of pagina.productos) {
    lienzo.rect(m, y, ww, 278, paleta.card, 22);
    const foto = recursos.fotosPorClave.get(`duo:${prod.id}`);
    if (foto) {
      lienzo.foto(foto, m + 7, y + 7, ww - 14, ih - 10, { radio: 16 });
    } else {
      dibujarPlaceholderFoto(lienzo, paleta, prod.nombre, m + 7, y + 7, ww - 14, ih - 10, 16);
    }
    dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, m + 18, y + 18);

    const medBold = crearMedidor(lienzo, "outfitb");
    let yNom = y + ih + 20;
    if (pagina.mostrarCategoria) {
      lienzo.fuente("outfitb", 10.5, paleta.price);
      lienzo.texto(
        truncarLinea(prod.categoriaNombre.toUpperCase(), ww - 36, 10.5, medBold),
        m + 18,
        y + ih + 14,
        { espaciado: 0.6 },
      );
      yNom = y + ih + 31;
    }

    const resNom = partirLineas(prod.nombre, ww - 36, 1, 17, medBold, 11.5);
    lienzo.fuente("outfitb", resNom.tamano, paleta.ink);
    lienzo.texto(resNom.lineas[0] || prod.nombre, m + 18, yNom);

    dibujarPrecioInline(lienzo, paleta, prod, m + 18, y + ih + 62, 20);
    if (prod.escalasMayor.length > 0) {
      const txtMayor = formatearLineaMayor(
        prod.escalasMayor,
        prod.mayorDesdeTexto,
        ww - 160,
        10.5,
        medBold,
      );
      if (txtMayor) {
        lienzo.fuente("outfitb", 10.5, paleta.price);
        lienzo.texto(txtMayor, m + 18, y + ih + 78);
      }
    }

    lienzo.boton(m + ww - 130, y + ih + 38, 114, 38, {
      relleno: paleta.wa,
      colorTexto: paleta.waText,
      etiqueta: "Pedir",
      fuente: "outfitb",
      tamano: 14,
    });
    lienzo.enlaceUrl(m, y, ww, 278, prod.waUrl);
    y += 290;
  }

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarPaginaTrio(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujoVitrina,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "trio" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  lienzo.pagina(paleta.bg);

  const m = 14;
  const g = 10;
  const h = (H - 16 - 40 - 2 * g) / 3;
  const q = h - 14;
  let y = 16;

  pagina.productos.forEach((prod, k) => {
    const izq = k % 2 === 0;
    const ix = izq ? m + 7 : W - m - q - 7;
    const x0 = izq ? ix + q + 14 : m + 14;
    const wTxt = W - 2 * m - q - 34;

    lienzo.rect(m, y, W - 2 * m, h, paleta.card, 22);
    const foto = recursos.fotosPorClave.get(`trio:${prod.id}`);
    if (foto) {
      lienzo.foto(foto, ix, y + 7, q, q, { radio: 16 });
    } else {
      dibujarPlaceholderFoto(lienzo, paleta, prod.nombre, ix, y + 7, q, q, 16);
    }
    dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, ix + 9, y + 16);

    const medBold = crearMedidor(lienzo, "outfitb");
    if (pagina.mostrarCategoria) {
      lienzo.fuente("outfitb", 10.5, paleta.price);
      lienzo.texto(
        truncarLinea(prod.categoriaNombre.toUpperCase(), wTxt, 10.5, medBold),
        x0,
        y + 24,
        { espaciado: 0.5 },
      );
    }

    const tieneMayor = prod.escalasMayor.length > 0;
    const maxLineasNom = tieneMayor || pagina.mostrarCategoria ? 2 : 3;
    const resNom = partirLineas(prod.nombre, wTxt, maxLineasNom, 15.5, medBold, 10.5);
    const lhNom = resNom.tamano * 1.2;
    const yNom = y + (pagina.mostrarCategoria ? 42 : 32);
    lienzo.fuente("outfitb", resNom.tamano, paleta.ink);
    resNom.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, x0, yNom + idx * lhNom);
    });

    const yPrecio = yNom + (resNom.lineas.length - 1) * lhNom + 22;
    if (prod.precio !== null && prod.precioOriginalTexto) {
      lienzo.fuente("outfitb", 16.5, paleta.price);
      lienzo.texto(prod.precioTexto, x0, yPrecio);
      lienzo.fuente("outfitm", 11.5, paleta.sub);
      const w2 = lienzo.texto(prod.precioOriginalTexto, x0, yPrecio + 14);
      lienzo.linea(x0, yPrecio + 10, x0 + w2, yPrecio + 10, paleta.sub, 0.8);
    } else {
      dibujarPrecioInline(lienzo, paleta, prod, x0, yPrecio, 16.5);
    }

    if (tieneMayor) {
      const txtMayor = formatearLineaMayor(
        prod.escalasMayor,
        prod.mayorDesdeTexto,
        wTxt,
        10.5,
        medBold,
      );
      if (txtMayor) {
        lienzo.fuente("outfitb", 10.5, paleta.price);
        lienzo.texto(txtMayor, x0, y + h - 54);
      }
    }

    lienzo.boton(x0, y + h - 46, Math.min(wTxt, 112), 34, {
      relleno: paleta.wa,
      colorTexto: paleta.waText,
      etiqueta: "Pedir",
      fuente: "outfitb",
      tamano: 13.5,
    });
    lienzo.enlaceUrl(m, y, W - 2 * m, h, prod.waUrl);
    y += h + g;
  });

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero);
}

function dibujarTarjetaCuadricula(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  recursos: RecursosDibujoVitrina,
  prod: ProductoPdf,
  x: number,
  y: number,
  w: number,
  altoTotal: number,
): void {
  const ih = 154;
  const pad = 9;
  const wTxt = w - pad * 2 - 2;

  lienzo.rect(x, y, w, altoTotal, paleta.card, 18);
  const foto = recursos.fotosPorClave.get(`grid:${prod.id}`);
  if (foto) {
    lienzo.foto(foto, x + 6, y + 6, w - 12, ih - 6, { radio: 13 });
  } else {
    dibujarPlaceholderFoto(lienzo, paleta, prod.nombre, x + 6, y + 6, w - 12, ih - 6, 13);
  }

  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, x + 13, y + 13);

  const medMed = crearMedidor(lienzo, "outfitm");
  const resNom = partirLineas(prod.nombre, wTxt, 2, 13.5, medMed, 10.5);
  lienzo.fuente("outfitm", resNom.tamano, paleta.ink);
  const lhNom = resNom.tamano * 1.18;
  resNom.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, x + pad + 1, y + ih + 17 + idx * lhNom);
  });

  const yPrecio = y + ih + 52;
  const px = x + pad + 1;
  if (prod.precio !== null && prod.precioOriginalTexto) {
    lienzo.fuente("outfitb", 15.5, paleta.price);
    lienzo.texto(prod.precioTexto, px, yPrecio);
    lienzo.fuente("outfitm", 11, paleta.sub);
    const w2 = lienzo.texto(prod.precioOriginalTexto, px, yPrecio + 13.5);
    lienzo.linea(px, yPrecio + 9.5, px + w2, yPrecio + 9.5, paleta.sub, 0.8);
  } else {
    dibujarPrecioInline(lienzo, paleta, prod, px, yPrecio, 15.5);
  }

  if (prod.escalasMayor.length > 0) {
    const medBold = crearMedidor(lienzo, "outfitb");
    const txtMayor = formatearLineaMayor(
      prod.escalasMayor,
      prod.mayorDesdeTexto,
      w - pad * 2 - 32,
      10.5,
      medBold,
    );
    if (txtMayor) {
      lienzo.fuente("outfitb", 10.5, paleta.price);
      lienzo.texto(txtMayor, px, yPrecio + (prod.precioOriginalTexto ? 27 : 15.5));
    }
  }

  // Botón circular WhatsApp abajo a la derecha (área táctil = toda la tarjeta)
  const gy = y + altoTotal - 20;
  lienzo.circulo(x + w - 20, gy, 13, paleta.wa);
  lienzo.iconoWhatsApp(x + w - 20, gy, 6, paleta.waText, paleta.wa);

  lienzo.enlaceUrl(x, y, w, altoTotal, prod.waUrl);
}

function dibujarTarjetaAncha(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  recursos: RecursosDibujoVitrina,
  prod: ProductoPdf,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  lienzo.rect(x, y, w, h, paleta.card, 18);
  const q = h - 12;
  const foto = recursos.fotosPorClave.get(`wide:${prod.id}`);
  if (foto) {
    lienzo.foto(foto, x + 6, y + 6, q, q, { radio: 13 });
  } else {
    dibujarPlaceholderFoto(lienzo, paleta, prod.nombre, x + 6, y + 6, q, q, 13);
  }
  dibujarBadgeOferta(lienzo, paleta, prod.etiquetaOferta, x + 13, y + 13);

  const x0 = x + q + 18;
  const tw0 = w - q - 30;
  const medBold = crearMedidor(lienzo, "outfitb");
  const resNom = partirLineas(prod.nombre, tw0, 2, 16.5, medBold, 11.5);
  lienzo.fuente("outfitb", resNom.tamano, paleta.ink);
  const lhNom = resNom.tamano * 1.18;
  resNom.lineas.forEach((linea, idx) => {
    lienzo.texto(linea, x0, y + 26 + idx * lhNom);
  });

  const yPrecio = y + 26 + (resNom.lineas.length - 1) * lhNom + 22;
  dibujarPrecioInline(lienzo, paleta, prod, x0, yPrecio, 16.5);

  if (prod.escalasMayor.length > 0) {
    const txtMayor = formatearLineaMayor(
      prod.escalasMayor,
      prod.mayorDesdeTexto,
      tw0,
      10.5,
      medBold,
    );
    if (txtMayor) {
      lienzo.fuente("outfitb", 10.5, paleta.price);
      lienzo.texto(txtMayor, x0, y + h - 49);
    }
  }

  lienzo.boton(x0, y + h - 41, 96, 32, {
    relleno: paleta.wa,
    colorTexto: paleta.waText,
    etiqueta: "Pedir",
    fuente: "outfitb",
    tamano: 13,
  });
  lienzo.enlaceUrl(x, y, w, h, prod.waUrl);
}

function dibujarBloqueTitulo(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  bloque: Extract<Bloque, { tipo: "titulo" }>,
): void {
  const W = lienzo.ancho;
  const m = 14;
  const h = bloque.sigue ? 32 : 36;
  lienzo.rect(m, bloque.y, W - 2 * m, h, paleta.brand, h / 2);

  const subTexto = bloque.sigue
    ? "sigue"
    : `${bloque.categoria.productos.length} ${bloque.categoria.productos.length === 1 ? "producto" : "productos"}`;
  lienzo.fuente("outfitm", 12, paleta.onBrand);
  const wSub = lienzo.texto(subTexto, W - m - 18, bloque.y + h / 2 + 4.2, { alineacion: "r" });

  const sTit = bloque.sigue ? 14.5 : 17;
  const maxAnchoTit = W - 2 * m - 36 - wSub - 10;
  const medBold = crearMedidor(lienzo, "outfitb");
  const tit = truncarLinea(bloque.categoria.nombre, maxAnchoTit, sTit, medBold);
  lienzo.fuente("outfitb", sTit, paleta.onBrand);
  lienzo.texto(tit, m + 18, bloque.y + h / 2 + (bloque.sigue ? 5 : 6));
}

function dibujarIndice(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujoVitrina,
  pagina: Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;
  const y0 = 60;

  lienzo.fuente("outfitb", 28, paleta.ink);
  lienzo.texto("¿Qué buscas?", 20, y0);
  if (pagina.totalPartes > 1) {
    lienzo.fuente("outfitm", 12.5, paleta.sub);
    lienzo.texto(`${pagina.parte} de ${pagina.totalPartes}`, W - 22, y0, { alineacion: "r" });
  }

  const two = datos.categorias.length > 5;
  const g = 10;
  const rows = two ? 5 : pagina.categorias.length;
  const h = (H - y0 - 22 - 44 - g * (rows - 1)) / rows;
  const m = 16;
  const w = two ? (W - 2 * m - g) / 2 : W - 2 * m;
  const medBold = crearMedidor(lienzo, "outfitb");

  pagina.categorias.forEach((cat, i) => {
    const x = two ? m + (i % 2) * (w + g) : m;
    const y = y0 + 22 + (two ? Math.floor(i / 2) : i) * (h + g);

    const foto = recursos.fotosPorClave.get(`idx:${cat.id}`);
    if (foto) {
      lienzo.foto(foto, x, y, w, h, { radio: 18 });
    } else {
      lienzo.rect(x, y, w, h, paleta.brand, 18);
    }

    const colorTextoIdx = foto ? "#ffffff" : paleta.onBrand;
    const cantTexto = `${cat.productos.length} ${cat.productos.length === 1 ? "producto" : "productos"}`;

    if (two) {
      const resCat = partirLineas(cat.nombre, w - 24, 2, 16, medBold, 11.5);
      lienzo.fuente("outfitb", resCat.tamano, colorTextoIdx);
      resCat.lineas.forEach((linea, z) => {
        lienzo.texto(linea, x + 12, y + h - 28 - (resCat.lineas.length - 1 - z) * 17.5);
      });
      lienzo.fuente("outfitm", 11.5, colorTextoIdx);
      lienzo.texto(cantTexto, x + 12, y + h - 11);
    } else {
      lienzo.fuente("outfitm", 12.5, colorTextoIdx);
      const wCant = lienzo.texto(cantTexto, x + w - 16, y + h - 20, { alineacion: "r" });
      const nom = truncarLinea(cat.nombre, w - 44 - wCant, 22, medBold);
      lienzo.fuente("outfitb", 22, colorTextoIdx);
      lienzo.texto(nom, x + 16, y + h - 19);
    }

    const targetPage = plan.paginaPorCategoria[cat.id];
    if (targetPage) {
      lienzo.enlacePagina(x, y, w, h, targetPage);
    }
  });

  dibujarPie(lienzo, paleta, datos, plan, pagina.numero, false);
}

function dibujarCierre(
  lienzo: Lienzo,
  paleta: PaletaVitrina,
  datos: DatosPdf,
  recursos: RecursosDibujoVitrina,
): void {
  const W = lienzo.ancho;
  const H = lienzo.alto;

  lienzo.pagina(paleta.brand);
  lienzo.circulo(W + 15, 50, 140, paleta.circuloClaro);
  lienzo.circulo(-15, H - 50, 120, paleta.circuloOscuro);

  const vendedores = datos.vendedores;

  if (vendedores.length >= 2) {
    // Diseño multi-vendedor (2 a 5): ref-vitrina-casos-especiales.cjs:93 y diseno.md §11
    const n = vendedores.length;
    const d = (5 - n) * 20;
    lienzo.fuente("outfitb", 34, paleta.onBrand);
    lienzo.texto("¿Ya elegiste?", W / 2, 78 + d, { alineacion: "c" });
    lienzo.texto("¡Escríbenos!", W / 2, 116 + d, { alineacion: "c" });

    let y = 142 + d;
    const medBold = crearMedidor(lienzo, "outfitb");
    for (const v of vendedores) {
      lienzo.rect(28, y, W - 56, 46, paleta.btnCierreBg, 23);
      lienzo.iconoWhatsApp(52, y + 23, 7, paleta.btnCierreText, paleta.btnCierreBg);
      lienzo.fuente("outfitb", 14.5, paleta.btnCierreText);
      const pw = lienzo.texto(v.telefonoVisible, W - 46, y + 28, { alineacion: "r" });
      const maxNombre = Math.max(40, W - 56 - 36 - 18 - pw - 14);
      const nombreCorto = truncarLinea(v.nombre, maxNombre, 14.5, medBold);
      lienzo.fuente("outfitb", 14.5, paleta.btnCierreText);
      lienzo.texto(nombreCorto, 68, y + 28);
      lienzo.enlaceUrl(28, y, W - 56, 46, v.waUrl);
      y += 54;
    }

    y += 18;
    if (recursos.qrDataUrl) {
      lienzo.rect(28, y, 112, 112, "#ffffff", 16);
      lienzo.imagenDataUrl(recursos.qrDataUrl, "PNG", 35, y + 7, 98, 98, "qr-tienda");
    }
    const resCta = partirLineas(
      "Precios y stock al día en nuestra tienda",
      W - 56 - 128,
      3,
      14.5,
      medBold,
      12,
    );
    lienzo.fuente("outfitb", resCta.tamano, paleta.onBrand);
    resCta.lineas.forEach((linea, idx) => {
      lienzo.texto(linea, 156, y + 34 + idx * 19);
    });
    lienzo.fuente("outfitm", 11.5, paleta.onBrand);
    const urlCorta = truncarLinea(datos.urlTiendaVisible, W - 56 - 128, 11.5, crearMedidor(lienzo, "outfitm"));
    lienzo.texto(urlCorta, 156, y + 96);
    lienzo.enlaceUrl(28, y, W - 56, 112, datos.urlTienda);
  } else {
    // Diseño clásico 1 vendedor (o 0)
    lienzo.fuente("outfitb", 38, paleta.onBrand);
    lienzo.texto("¿Ya elegiste?", W / 2, 118, { alineacion: "c" });
    lienzo.texto("¡Escríbenos!", W / 2, 162, { alineacion: "c" });
    lienzo.fuente("outfitm", 14.5, paleta.onBrand);
    lienzo.texto("Te confirmamos stock y entrega.", W / 2, 196, { alineacion: "c" });

    const unico = vendedores[0];
    if (unico) {
      lienzo.boton(40, 224, W - 80, 54, {
        relleno: paleta.btnCierreBg,
        colorTexto: paleta.btnCierreText,
        etiqueta: unico.telefonoVisible,
        fuente: "outfitb",
        tamano: 18,
        radio: 27,
      });
      lienzo.enlaceUrl(40, 224, W - 80, 54, unico.waUrl);
    }

    if (recursos.qrDataUrl) {
      lienzo.rect(W / 2 - 66, 336, 132, 132, "#ffffff", 18);
      lienzo.imagenDataUrl(recursos.qrDataUrl, "PNG", W / 2 - 58, 344, 116, 116, "qr-tienda");
    }

    lienzo.fuente("outfitb", 14.5, paleta.onBrand);
    lienzo.texto("Precios y stock al día en nuestra tienda", W / 2, 500, { alineacion: "c" });

    const medMed = crearMedidor(lienzo, "outfitm");
    const sUrl = ajustarTamanoUnaLinea(datos.urlTiendaVisible, W - 48, 13, 10.5, medMed);
    lienzo.fuente("outfitm", sUrl, paleta.onBrand);
    lienzo.texto(truncarLinea(datos.urlTiendaVisible, W - 48, sUrl, medMed), W / 2, 522, {
      alineacion: "c",
    });
    lienzo.enlaceUrl(40, 330, W - 80, 200, datos.urlTienda);
  }

  // Marca Dizi solo si showDiziBranding lo indica (RF-75.17, E24)
  if (datos.mostrarMarcaDizi) {
    lienzo.fuente("outfitm", 11, paleta.marcaDiziColor);
    lienzo.texto("Catálogo hecho con Dizi", W / 2, H - 22, { alineacion: "c" });
  }
}

/**
 * Dibuja todas las páginas del catálogo en estilo Vitrina sobre `lienzo`.
 */
export function dibujarCatalogoVitrina(
  lienzo: Lienzo,
  datos: DatosPdf,
  plan: PlanPaginas,
  recursos: RecursosDibujoVitrina,
): void {
  const paleta = construirPaletaVitrina(datos.colorMarca);
  const paginasIndice: Array<Extract<PlanPaginas["paginas"][number], { tipo: "indice" }>> = [];

  for (const pag of plan.paginas) {
    if (pag.tipo === "portada") {
      dibujarPortadaVitrina(lienzo, datos, recursos);
    } else if (pag.tipo === "indice") {
      // Reservar página para dibujar al final con `irAPagina` (diseno.md §6)
      lienzo.pagina(paleta.bg);
      paginasIndice.push(pag);
    } else if (pag.tipo === "grande") {
      dibujarPaginaGrande(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "duo") {
      dibujarPaginaDuo(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "trio") {
      dibujarPaginaTrio(lienzo, paleta, datos, plan, recursos, pag);
    } else if (pag.tipo === "cuadricula") {
      lienzo.pagina(paleta.bg);
      const m = 14;
      const g = 10;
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

  // Dibujar páginas de índice reservadas al final con `irAPagina`
  if (paginasIndice.length > 0) {
    const ultima = lienzo.totalPaginas();
    for (const pagIdx of paginasIndice) {
      lienzo.irAPagina(pagIdx.numero);
      dibujarIndice(lienzo, paleta, datos, plan, recursos, pagIdx);
    }
    lienzo.irAPagina(ultima);
  }
}
