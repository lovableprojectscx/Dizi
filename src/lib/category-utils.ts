import type { Category, Product } from "./types";

/**
 * Devuelve las categorías que tienen al menos un producto visible (no sample).
 * Si la categoría trae `productCount` desde el servidor, se usa ese conteo;
 * de lo contrario se verifica sobre el arreglo de productos en memoria.
 */
export function getCategoriesWithVisibleProducts(
  categories: Category[],
  products: Product[],
): Category[] {
  if (!Array.isArray(categories) || categories.length === 0) return [];

  const visibleCategoryIds = new Set(
    (products || [])
      .filter((p) => p.visible && !p.isSample && Boolean(p.categoryId))
      .map((p) => p.categoryId as string),
  );

  return categories.filter((c) =>
    c.productCount !== undefined ? c.productCount > 0 : visibleCategoryIds.has(c.id),
  );
}

/**
 * RF-63.1: Muestra la barra/selector de categorías solo si hay 2 o más categorías
 * con productos visibles. Con 0 o 1 categoría con productos, se oculta.
 */
export function shouldShowCategoryBar(
  categories: Category[],
  products: Product[],
): boolean {
  return getCategoriesWithVisibleProducts(categories, products).length >= 2;
}
