/**
 * @file cart-validation.ts
 * @description Validación pura de líneas del carrito contra el catálogo vigente (F65).
 * Fuente única usada por el drawer del carrito, el mensaje de WhatsApp y el link `/pedido/:code`.
 */

import type { CartItem } from "./cart-store";
import type { Product, Store } from "./types";
import { getUnitPrice } from "./wholesale";

export type CartLineStatus = "ok" | "variante_no_disponible" | "precio_cambiado";

export interface ValidatedCartLine extends CartItem {
  product: Product;
  status: CartLineStatus;
  basePrice: number | null;
  effectivePrice: number | null;
  totalProductQty: number;
  isWholesaleApplied: boolean;
}

/**
 * Valida cada ítem del carrito contra la lista actual de productos visibles.
 * - Si el producto ya no existe, la línea se omite (como hoy).
 * - Si tiene `variationId` y esa variante fue borrada, queda marcada como `variante_no_disponible`
 *   con `effectivePrice: null` para no sumar al total ni incluirse en el pedido.
 * - Si la variante sigue existiendo y su precio cambió respecto al guardado en el carrito,
 *   queda marcada como `precio_cambiado` con el precio vigente.
 */
export function validateCartLines(
  cart: CartItem[],
  products: Product[],
  store?: Store | { wholesaleEnabled?: boolean; plan?: string } | null,
): ValidatedCartLine[] {
  const productMap = new Map<string, Product>();
  for (const p of products) {
    productMap.set(p.id, p);
  }

  const prelim = cart
    .map((c) => {
      const product = productMap.get(c.productId);
      if (!product) return null;

      if (c.variationId) {
        const currentVar = product.variations?.find((v) => v.id === c.variationId);
        if (!currentVar) {
          return {
            item: {
              ...c,
              variationName: c.variationName ?? null,
              variationImage: c.variationImage ?? null,
            },
            product,
            status: "variante_no_disponible" as CartLineStatus,
            basePrice: c.variationPrice ?? product.price ?? null,
          };
        }

        const currentPrice =
          (currentVar.price !== null && currentVar.price !== undefined
            ? currentVar.price
            : product.price) ?? null;
        const prevPrice =
          c.variationPrice !== null && c.variationPrice !== undefined ? c.variationPrice : null;
        const priceChanged =
          prevPrice !== null
            ? currentPrice !== prevPrice
            : currentVar.price !== null && currentVar.price !== undefined;

        return {
          item: {
            ...c,
            variationName: currentVar.name || c.variationName || null,
            variationPrice: currentVar.price !== undefined ? currentVar.price : null,
            variationImage: currentVar.image ?? c.variationImage ?? null,
          },
          product,
          status: (priceChanged ? "precio_cambiado" : "ok") as CartLineStatus,
          basePrice: currentPrice,
        };
      }

      return {
        item: c,
        product,
        status: "ok" as CartLineStatus,
        basePrice: product.price ?? null,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const productQuantities = new Map<string, number>();
  for (const entry of prelim) {
    if (entry.status === "variante_no_disponible") continue;
    productQuantities.set(
      entry.product.id,
      (productQuantities.get(entry.product.id) || 0) + entry.item.qty,
    );
  }

  return prelim.map((entry) => {
    if (entry.status === "variante_no_disponible") {
      return {
        ...entry.item,
        product: entry.product,
        status: entry.status,
        basePrice: entry.basePrice,
        effectivePrice: null,
        totalProductQty: 0,
        isWholesaleApplied: false,
      };
    }

    const totalProductQty = productQuantities.get(entry.product.id) || entry.item.qty;
    const calc = getUnitPrice(entry.product, totalProductQty, store);
    const isWholesaleApplied = calc.isWholesaleApplied;
    const effectivePrice = isWholesaleApplied ? calc.unitPrice : entry.basePrice ?? null;

    return {
      ...entry.item,
      product: entry.product,
      status: entry.status,
      basePrice: entry.basePrice ?? null,
      effectivePrice,
      totalProductQty,
      isWholesaleApplied,
    };
  });
}
