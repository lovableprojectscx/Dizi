/**
 * @file product-order.ts
 * @description Traduce índices de reordenamiento en una lista filtrada de productos
 * a los índices reales en `store.products` usando IDs.
 */

export interface ProductWithId {
  id: string;
}

/**
 * Dado el arreglo completo de productos (`allProducts`), la vista filtrada (`filteredProducts`)
 * y dos posiciones en la vista filtrada (`fromFilteredIdx`, `toFilteredIdx`),
 * devuelve los índices reales `[realFromIdx, realToIdx]` dentro de `allProducts`,
 * o `null` si alguno está fuera de rango o no existe.
 */
export function resolveFilteredSwapIndices(
  allProducts: readonly ProductWithId[],
  filteredProducts: readonly ProductWithId[],
  fromFilteredIdx: number,
  toFilteredIdx: number,
): [number, number] | null {
  if (
    fromFilteredIdx < 0 ||
    fromFilteredIdx >= filteredProducts.length ||
    toFilteredIdx < 0 ||
    toFilteredIdx >= filteredProducts.length ||
    fromFilteredIdx === toFilteredIdx
  ) {
    return null;
  }

  const fromProduct = filteredProducts[fromFilteredIdx];
  const toProduct = filteredProducts[toFilteredIdx];
  if (!fromProduct || !toProduct) return null;

  const realFromIdx = allProducts.findIndex((p) => p.id === fromProduct.id);
  const realToIdx = allProducts.findIndex((p) => p.id === toProduct.id);
  if (realFromIdx === -1 || realToIdx === -1) return null;

  return [realFromIdx, realToIdx];
}
