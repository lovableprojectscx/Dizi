/**
 * @file catalog-pagination.ts
 * @description Helpers puros de paginación por vista y ordenamiento canónico del catálogo público (F78 Remate).
 * Mantiene la posición de lectura de la base separada de `allProducts` (que mezcla lotes de
 * "Todos", categorías, búsquedas y filtro de precio) y conserva el orden de la base:
 * `ORDER BY sort_order ASC NULLS LAST, created_at DESC`.
 */

import type { Product } from "./types";

/**
 * Compara dos productos replicando el orden de `get_public_store` / `get_public_store_products`:
 * `sort_order ASC NULLS LAST, created_at DESC`.
 * Ante empate total, devuelve 0 para que el sort estable preserve el orden de llegada.
 */
export function compareProductsDbOrder(a: Product, b: Product): number {
  const aOrder =
    typeof a.sortOrder === "number" && Number.isFinite(a.sortOrder)
      ? a.sortOrder
      : Number.MAX_SAFE_INTEGER;
  const bOrder =
    typeof b.sortOrder === "number" && Number.isFinite(b.sortOrder)
      ? b.sortOrder
      : Number.MAX_SAFE_INTEGER;

  if (aOrder !== bOrder) {
    return aOrder - bOrder;
  }

  const aCreated = a.createdAt ? Date.parse(a.createdAt) : NaN;
  const bCreated = b.createdAt ? Date.parse(b.createdAt) : NaN;
  if (Number.isFinite(aCreated) && Number.isFinite(bCreated) && aCreated !== bCreated) {
    return bCreated - aCreated;
  }

  return 0;
}

/**
 * Fusiona un lote entrante en `prev` evitando duplicados por `id` y manteniendo
 * el orden canónico de la base (`sort_order ASC, created_at DESC`).
 */
export function mergeProductsInDbOrder(prev: Product[], incoming: Product[]): Product[] {
  if (!incoming || incoming.length === 0) return prev;
  const existingIds = new Set(prev.map((p) => p.id));
  const trulyNew = incoming.filter((p) => !existingIds.has(p.id));
  if (trulyNew.length === 0) return prev;
  return [...prev, ...trulyNew].sort(compareProductsDbOrder);
}

/**
 * Calcula la posición inicial de lectura (offset en BD) para una vista cuando aún no
 * se ha paginado explícitamente desde la base.
 */
export function computeInitialViewCursor(params: {
  initialStoreProducts: Product[];
  activeCat: string;
  query: string;
  hasPriceFilter: boolean;
}): number {
  const { initialStoreProducts, activeCat, query, hasPriceFilter } = params;
  if (hasPriceFilter || query.trim().length >= 2) {
    return 0;
  }
  if (activeCat === "all") {
    return initialStoreProducts.length;
  }
  if (activeCat === "sale") {
    return initialStoreProducts.filter((p) => p.isOnSale && p.visible && !p.isSample).length;
  }
  return initialStoreProducts.filter(
    (p) => p.categoryId === activeCat && p.visible && !p.isSample,
  ).length;
}

/**
 * Tope seguro de páginas consecutivas en una sola acción "Ver más" según el total esperado,
 * evitando bucles infinitos si la base devolviera solo repetidos.
 */
export function computeMaxPagesForView(viewTotal: number, pageLimit: number = 24): number {
  const safeLimit = Math.max(1, pageLimit);
  const safeTotal = Math.max(viewTotal, safeLimit);
  return Math.max(1, Math.ceil(safeTotal / safeLimit) + 1);
}
