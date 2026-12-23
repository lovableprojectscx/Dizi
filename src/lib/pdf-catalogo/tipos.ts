/**
 * @file tipos.ts
 * @description Tipos de dominio del motor de Catálogo en PDF (F75).
 */

export type EstiloPdf = "revista" | "arco" | "bloques" | "postal" | "vitrina";

export type FormatoFotoPdf = "square" | "portrait" | "contain";

export interface OpcionesPdf {
  estilo?: EstiloPdf;
  color?: string | null;
  fotoPortada?: string | null;
  frase?: string | null;
  campana?: string | null;
  origenUrl?: string;
}

export interface EscalaMayorPdf {
  minQty: number;
  price: number;
  texto: string;
}

export interface VendedorPdf {
  id: string;
  nombre: string;
  telefono: string;
  telefonoVisible: string;
  esPrincipal: boolean;
  waUrl: string;
}

export interface ProductoPdf {
  id: string;
  nombre: string;
  descripcion: string;
  categoriaId: string | null;
  categoriaNombre: string;
  imagen: string | null;
  cardImageExt: "webp" | "jpg" | null;
  precio: number | null;
  precioTexto: string;
  precioOriginal: number | null;
  precioOriginalTexto: string | null;
  enOferta: boolean;
  etiquetaOferta: string | null;
  escalasMayor: EscalaMayorPdf[];
  mayorDesdeTexto: string | null;
  waUrl: string;
  destacado: boolean;
}

export interface CategoriaPdf {
  id: string;
  nombre: string;
  productos: ProductoPdf[];
  fotoPortada: string | null;
  fotoPortadaCardExt: "webp" | "jpg" | null;
}

export interface DatosPdf {
  tiendaId: string;
  slug: string;
  nombre: string;
  logo: string | null;
  colorMarca: string;
  formatoFoto: FormatoFotoPdf;
  frase: string | null;
  campana: string;
  urlTienda: string;
  urlTiendaVisible: string;
  fotoPortada: string | null;
  fotoPortadaCardExt: "webp" | "jpg" | null;
  mostrarMarcaDizi: boolean;
  vendedores: VendedorPdf[];
  categorias: CategoriaPdf[];
  productos: ProductoPdf[];
  totalProductos: number;
  estiloSugerido: EstiloPdf;
  nombreArchivo: string;
}

export interface FotoProcesada {
  dataUrl: string;
  width: number;
  height: number;
  format: "JPEG" | "PNG";
  alias?: string;
}

export interface FotoFallida {
  id: string;
  nombre: string;
  url: string;
}

export interface AvancePdf {
  actual: number;
  total: number;
  fase: "fuentes" | "fotos" | "dibujo" | "listo";
}

export interface ContextoCreacionPdf {
  signal?: AbortSignal;
  onAvance?: (avance: AvancePdf) => void;
  /** Caché reutilizable entre intentos para que "Reintentar" solo descargue las faltantes (diseno.md §10) */
  fotos?: Map<string, Blob>;
  /** Fecha de referencia opcional para determinismo en pruebas */
  fecha?: Date;
}

export interface ResultadoPdf {
  blob: Blob;
  nombre: string;
  paginas: number;
  fotosFallidas: FotoFallida[];
  datos: DatosPdf;
}

/** Bloques dentro de una página de cuadrícula ("muchos") */
export type Bloque =
  | {
      tipo: "titulo";
      categoria: CategoriaPdf;
      sigue: boolean;
      y: number;
      alto: number;
    }
  | {
      tipo: "fila";
      productos: [ProductoPdf, ProductoPdf];
      y: number;
      alto: number;
      tieneMayor: boolean;
    }
  | {
      tipo: "ancha";
      producto: ProductoPdf;
      y: number;
      alto: number;
    };

export type PaginaPlan =
  | { tipo: "portada"; numero: number }
  | {
      tipo: "indice";
      numero: number;
      parte: number;
      totalPartes: number;
      categorias: CategoriaPdf[];
    }
  | {
      tipo: "grande";
      numero: number;
      producto: ProductoPdf;
      encabezadoCategoria?: CategoriaPdf | null;
      sigue?: boolean;
      etiquetaCategoria?: string | null;
      /** Índice correlativo de páginas grandes (0, 1, 2...) para alternar lado/fondo (diseno.md §12) */
      indiceGrande?: number;
    }
  | {
      tipo: "duo";
      numero: number;
      productos: [ProductoPdf, ProductoPdf];
      mostrarCategoria: boolean;
    }
  | {
      tipo: "trio";
      numero: number;
      productos: [ProductoPdf, ProductoPdf, ProductoPdf];
      mostrarCategoria: boolean;
      encabezadoCategoria?: CategoriaPdf | null;
    }
  | {
      tipo: "cuarteto";
      numero: number;
      productos: [ProductoPdf, ProductoPdf, ProductoPdf, ProductoPdf];
      mostrarCategoria: boolean;
      encabezadoCategoria?: CategoriaPdf | null;
    }
  | {
      tipo: "cuadricula";
      numero: number;
      bloques: Bloque[];
    }
  | { tipo: "cierre"; numero: number };

export interface PlanPaginas {
  modo: "pocos" | "muchos";
  tieneIndice: boolean;
  paginaIndice: number | null;
  totalPaginasIndice: number;
  paginaPorCategoria: Record<string, number>;
  paginas: PaginaPlan[];
}
