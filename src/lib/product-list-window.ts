/**
 * @file product-list-window.ts
 * @description Helper puro de ventana creciente (tandas) para el listado de productos en `/admin/productos` (F70).
 */

export const PRODUCTS_PAGE_SIZE = 30;

/**
 * Calcula la nueva cantidad visible al cargar una tanda adicional.
 */
export function getNextVisibleCount(
  currentVisible: number,
  totalCount: number,
  pageSize: number = PRODUCTS_PAGE_SIZE,
): number {
  if (totalCount <= 0) return 0;
  const safeStep = pageSize > 0 ? pageSize : PRODUCTS_PAGE_SIZE;
  const base = currentVisible > 0 ? currentVisible : safeStep;
  return Math.min(totalCount, base + safeStep);
}

/**
 * Devuelve el prefijo visible de la lista filtrada sin alterar los índices relativos `0..visibleCount-1`.
 */
export function sliceVisibleProducts<T>(
  filteredProducts: readonly T[],
  visibleCount: number,
): T[] {
  if (visibleCount <= 0) return [];
  if (visibleCount >= filteredProducts.length) return filteredProducts.slice();
  return filteredProducts.slice(0, visibleCount);
}
