/**
 * @file datos.ts
 * @description Transformación pura de `Store` a `DatosPdf` (diseno.md §2 y §10).
 * Centraliza TODAS las reglas de negocio del PDF: los estilos nunca deciden reglas de negocio.
 */

import {
  getEffectivePlan,
  getEffectiveProductLimit,
  type Product,
  type Store,
} from "@/lib/types";
import { getOfferBadgeText } from "@/lib/discount";
import { getTiers, isStoreWholesaleEnabled, isWholesaleEligible } from "@/lib/wholesale";
import { resolveActiveSellers, resolvePublicStoreSellers } from "@/lib/sellers";
import { buildSellerMessage, buildWaUrl, formatPrice, normalizeStorePhone } from "@/lib/whatsapp";
import { formatPhoneDisplay, getCountry } from "@/lib/phone";
import { suggestPhotoFormat } from "@/lib/photo-format";
import { cleanDescription } from "@/lib/products";
import { cleanCategoryName } from "@/lib/category-link";
import { normalizarHex } from "./color";
import { limpiarTexto, recortarCaracteres } from "./texto";
import type {
  CategoriaPdf,
  DatosPdf,
  EscalaMayorPdf,
  EstiloPdf,
  FormatoFotoPdf,
  OpcionesPdf,
  ProductoPdf,
  VendedorPdf,
} from "./tipos";

const MESES_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/**
 * Sugiere el estilo de PDF según el rubro de la tienda (RF-75.3, E31).
 */
export function sugerirEstiloPorRubro(niche?: string | null): EstiloPdf {
  const normalizado = (niche || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (normalizado === "ropa") return "revista";
  if (normalizado === "calzado" || normalizado === "tech" || normalizado === "tecnologia") {
    return "bloques";
  }
  if (
    normalizado === "floreria" ||
    normalizado === "belleza" ||
    normalizado === "cosmetica" ||
    normalizado === "bisuteria" ||
    normalizado === "accesorios"
  ) {
    return "arco";
  }
  if (normalizado === "pasteleria" || normalizado === "regalos") return "postal";
  return "vitrina";
}

/**
 * Formatea un precio usando `formatPrice` de `whatsapp.ts` y quitando ".00" cuando no hay céntimos
 * (RF-75.13, E16, E17, diseno.md §10).
 */
export function formatearPrecioPdf(precio?: number | null): string {
  const base = formatPrice(precio);
  if (base === "A consultar") return base;
  return base.replace(/\.00$/, "");
}

/**
 * Detecta si un producto está marcado como destacado (`#destacado` en descripción o nombre),
 * igual que el catálogo público (RF-75.5).
 */
export function esProductoDestacado(producto: Pick<Product, "name" | "description">): boolean {
  return (
    /#destacado/i.test(producto.description || "") ||
    /#destacado/i.test(producto.name || "")
  );
}

/**
 * Formatea el texto de campaña por defecto: "<Mes> <Año>" (ej. "Diciembre 2026").
 */
export function textoCampanaPorDefecto(fecha: Date = new Date()): string {
  const mes = MESES_ES[fecha.getMonth()] || "Enero";
  return `${mes} ${fecha.getFullYear()}`;
}

/**
 * Construye el nombre de archivo estándar `catalogo-<slug>-<AAAA-MM>.pdf` (RF-75.24).
 */
export function construirNombreArchivoPdf(slug: string, fecha: Date = new Date()): string {
  const slugLimpio = (slug || "tienda")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "") || "tienda";
  const anio = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  return `catalogo-${slugLimpio}-${anio}-${mes}.pdf`;
}

function resolverFormatoFoto(store: Store): FormatoFotoPdf {
  const f = store.photoFormat;
  if (f === "square" || f === "portrait" || f === "contain") {
    return f;
  }
  return suggestPhotoFormat(store.niche);
}

function resolverFrase(store: Store, opciones?: OpcionesPdf): string | null {
  if (opciones && opciones.frase !== undefined) {
    const custom = opciones.frase ? recortarCaracteres(opciones.frase, 60) : "";
    return custom || null;
  }
  const tagline = limpiarTexto(store.bannerTagline);
  if (tagline) return tagline;
  const bio = limpiarTexto(store.bioDescription);
  if (bio) return bio;
  return null;
}

/**
 * Ordena productos igual que el panel y catálogo público: `sortOrder ASC`, luego `createdAt DESC`.
 */
function ordenarProductos(productos: Product[]): Product[] {
  return [...productos].sort((a, b) => {
    const sa = a.sortOrder ?? 0;
    const sb = b.sortOrder ?? 0;
    if (sa !== sb) return sa - sb;
    const da = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const db = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    const va = Number.isNaN(da) ? 0 : da;
    const vb = Number.isNaN(db) ? 0 : db;
    return vb - va;
  });
}

function resolverVendedoresPdf(store: Store, nombreTienda: string): VendedorPdf[] {
  const publicSellers = resolvePublicStoreSellers(store);
  const activos = resolveActiveSellers({
    ...store,
    mainSellerActive: publicSellers.mainSellerActive,
    sellers: publicSellers.sellers,
  });

  const lista: VendedorPdf[] = [];
  for (const v of activos) {
    // C4: el principal usa el código de la tienda; cada extra usa el código de su propio país
    const dialVendedor = v.isMain
      ? store.countryCode || getCountry(store.countryIso).dial
      : getCountry(v.countryIso || store.countryIso).dial;
    const phoneDigits = normalizeStorePhone(v.phone, dialVendedor);
    if (!phoneDigits) continue;
    const nombreVendedor = limpiarTexto(v.name) || nombreTienda;
    const msgBase = `Hola, vi el catálogo de ${nombreTienda} y quiero hacer un pedido.`;
    const msgFinal = v.isMain ? msgBase : buildSellerMessage(nombreVendedor, msgBase);
    lista.push({
      id: v.id,
      nombre: nombreVendedor,
      telefono: phoneDigits,
      telefonoVisible: formatPhoneDisplay(phoneDigits, v.countryIso || store.countryIso || "PE"),
      esPrincipal: Boolean(v.isMain),
      waUrl: buildWaUrl(phoneDigits, msgFinal),
    });
  }

  // Respaldo: si no hubiera ningún vendedor activo con teléfono pero la tienda tiene teléfono principal
  if (lista.length === 0 && store.phone) {
    const dialTienda = store.countryCode || getCountry(store.countryIso).dial;
    const phoneDigits = normalizeStorePhone(store.phone, dialTienda);
    if (phoneDigits) {
      const msgBase = `Hola, vi el catálogo de ${nombreTienda} y quiero hacer un pedido.`;
      lista.push({
        id: "main",
        nombre: limpiarTexto(store.mainSellerName) || nombreTienda,
        telefono: phoneDigits,
        telefonoVisible: formatPhoneDisplay(phoneDigits, store.countryIso || "PE"),
        esPrincipal: true,
        waUrl: buildWaUrl(phoneDigits, msgBase),
      });
    }
  }

  return lista.slice(0, 5);
}

/**
 * Convierte `Store` + `OpcionesPdf` en un `DatosPdf` completamente normalizado y listo para paginar/dibujar.
 */
export function construirDatosPdf(
  store: Store,
  opciones: OpcionesPdf = {},
  fecha: Date = new Date(),
): DatosPdf {
  const planEfectivo = getEffectivePlan(store);
  // diseno.md §10: pasar copia con plan efectivo a wholesale.ts (evita bug con tiendas vencidas)
  const storeEfectiva: Store = { ...store, plan: planEfectivo };
  const limiteProductos = getEffectiveProductLimit(store);

  const nombreTienda = limpiarTexto(store.name) || "Mi Tienda";
  const colorMarca = normalizarHex(opciones.color ?? store.brandColor);
  const formatoFoto = resolverFormatoFoto(store);
  const mostrarMarcaDizi =
    planEfectivo === "semilla" ? true : Boolean(store.showDiziBranding);

  const vendedores = resolverVendedoresPdf(store, nombreTienda);
  const vendedorProducto = vendedores[0] || null;

  const origen = (opciones.origenUrl || "https://dizi.idenza.site").replace(/\/+$/, "");
  const urlTienda = `${origen}/t/${store.slug}`;
  const urlTiendaVisible = `${origen.replace(/^https?:\/\//, "")}/t/${store.slug}`;

  // Filtrar visibles, sin isSample, ordenar y aplicar tope del plan (RF-75.11, E9, E43)
  const filtrados = ordenarProductos(
    (store.products || []).filter((p) => p.visible === true && !p.isSample),
  ).slice(0, limiteProductos);

  // Mapa de categorías válidas para resolver nombres
  const mapaCategorias = new Map<string, string>();
  for (const c of store.categories || []) {
    mapaCategorias.set(c.id, limpiarTexto(cleanCategoryName(c.name)) || "Categoría");
  }

  const wholesaleActivo = isStoreWholesaleEnabled(storeEfectiva);

  const productosPdf: ProductoPdf[] = filtrados.map((p) => {
    const destacado = esProductoDestacado(p);
    const nombreLimpio = limpiarTexto(p.name) || "Producto";
    const descripcionLimpia = limpiarTexto(cleanDescription(p.description));
    const catNombre =
      p.categoryId && mapaCategorias.has(p.categoryId)
        ? mapaCategorias.get(p.categoryId)!
        : "Otros productos";

    const precioValido =
      p.price !== null && p.price !== undefined && Number(p.price) > 0
        ? Number(p.price)
        : null;
    const precioTexto = formatearPrecioPdf(precioValido);

    const enOferta = Boolean(p.isOnSale);
    const precioOriginalValido =
      enOferta &&
      p.originalPrice !== null &&
      p.originalPrice !== undefined &&
      precioValido !== null &&
      Number(p.originalPrice) > precioValido
        ? Number(p.originalPrice)
        : null;
    const precioOriginalTexto = precioOriginalValido
      ? formatearPrecioPdf(precioOriginalValido)
      : null;

    const etiquetaOferta = enOferta
      ? getOfferBadgeText(precioValido, precioOriginalValido, store.showDiscountPct)
      : null;

    // Precio por mayor (RF-75.14, E19, E44)
    let escalasMayor: EscalaMayorPdf[] = [];
    let mayorDesdeTexto: string | null = null;
    if (wholesaleActivo && isWholesaleEligible(p, storeEfectiva)) {
      const tiers = getTiers(p, storeEfectiva);
      if (tiers.length > 0) {
        escalasMayor = tiers.map((t) => ({
          minQty: t.min_qty,
          price: t.price,
          texto: `${t.min_qty}+ ${formatearPrecioPdf(t.price)}`,
        }));
        const ultimo = tiers[tiers.length - 1];
        mayorDesdeTexto = `Mayor desde ${formatearPrecioPdf(ultimo.price)}`;
      }
    }

    // Enlace de WhatsApp del producto (RF-75.15, C1: mantiene nombre original sin #destacado, con emojis)
    let waUrl = "";
    if (vendedorProducto) {
      const nombreParaWa =
        String(p.name || "")
          .replace(/#destacado/gi, " ")
          .replace(/\s+/g, " ")
          .trim() || nombreLimpio;
      const msgBase = `Hola, me interesa el producto "${nombreParaWa}" del catálogo.`;
      const msgFinal = vendedorProducto.esPrincipal
        ? msgBase
        : buildSellerMessage(vendedorProducto.nombre, msgBase);
      waUrl = buildWaUrl(vendedorProducto.telefono, msgFinal);
    }

    const imagen = p.image && p.image.trim().length > 0 ? p.image.trim() : null;
    const cardImageExt =
      p.cardImageExt === "webp" || p.cardImageExt === "jpg" ? p.cardImageExt : null;

    return {
      id: p.id,
      nombre: nombreLimpio,
      descripcion: descripcionLimpia,
      categoriaId: p.categoryId && mapaCategorias.has(p.categoryId) ? p.categoryId : null,
      categoriaNombre: catNombre,
      imagen,
      cardImageExt,
      precio: precioValido,
      precioTexto,
      precioOriginal: precioOriginalValido,
      precioOriginalTexto,
      enOferta,
      etiquetaOferta,
      escalasMayor,
      mayorDesdeTexto,
      waUrl,
      destacado,
    };
  });

  // Agrupar por categoría respetando el orden de `store.categories` (RF-75.10, E9, E10, E11)
  const categorias: CategoriaPdf[] = [];
  const usadosEnCat = new Set<string>();

  for (const c of store.categories || []) {
    const items = productosPdf.filter((p) => p.categoriaId === c.id);
    if (items.length === 0) continue;
    items.forEach((p) => usadosEnCat.add(p.id));
    const primeroConFoto = items.find((p) => p.imagen);
    categorias.push({
      id: c.id,
      nombre: limpiarTexto(cleanCategoryName(c.name)) || "Categoría",
      productos: items,
      fotoPortada: primeroConFoto?.imagen || null,
      fotoPortadaCardExt: primeroConFoto?.cardImageExt || null,
    });
  }

  // Productos sin categoría o con categoría borrada -> "Otros productos" al final (E10)
  const otros = productosPdf.filter((p) => !usadosEnCat.has(p.id));
  if (otros.length > 0) {
    const primeroConFoto = otros.find((p) => p.imagen);
    categorias.push({
      id: "__otros__",
      nombre: "Otros productos",
      productos: otros,
      fotoPortada: primeroConFoto?.imagen || null,
      fotoPortadaCardExt: primeroConFoto?.cardImageExt || null,
    });
  }

  // Foto de portada (RF-75.5): opción elegida → primer destacado con foto (si showFeatured !== false) → primer producto con foto → null
  let fotoPortada: string | null = null;
  let fotoPortadaCardExt: "webp" | "jpg" | null = null;

  if (opciones.fotoPortada && opciones.fotoPortada.trim()) {
    fotoPortada = opciones.fotoPortada.trim();
    const match = productosPdf.find((p) => p.imagen === fotoPortada);
    fotoPortadaCardExt = match?.cardImageExt || null;
  } else {
    const conFoto = productosPdf.filter((p) => p.imagen);
    const destacadoConFoto =
      store.showFeatured === false ? undefined : conFoto.find((p) => p.destacado);
    const elegido = destacadoConFoto || conFoto[0] || null;
    fotoPortada = elegido?.imagen || null;
    fotoPortadaCardExt = elegido?.cardImageExt || null;
  }

  const campana =
    opciones.campana !== undefined && opciones.campana !== null && limpiarTexto(opciones.campana)
      ? recortarCaracteres(opciones.campana, 24)
      : textoCampanaPorDefecto(fecha);

  return {
    tiendaId: store.id,
    slug: store.slug,
    nombre: nombreTienda,
    logo: store.logo && store.logo.trim() ? store.logo.trim() : null,
    colorMarca,
    formatoFoto,
    frase: resolverFrase(store, opciones),
    campana,
    urlTienda,
    urlTiendaVisible,
    fotoPortada,
    fotoPortadaCardExt,
    mostrarMarcaDizi,
    vendedores,
    categorias,
    productos: productosPdf,
    totalProductos: productosPdf.length,
    estiloSugerido: sugerirEstiloPorRubro(store.niche),
    nombreArchivo: construirNombreArchivoPdf(store.slug, fecha),
  };
}
