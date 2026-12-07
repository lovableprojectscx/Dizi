/**
 * @file cart-validation.ts
 * @description Validación pura de líneas del carrito contra el catálogo vigente (F65).
 * Fuente única usada por el drawer del carrito, el mensaje de WhatsApp y el link `/pedido/:code`.
 */

import type { CartItem } from "./cart-store";
import type { Product, Store } from "./types";
import { getUnitPrice } from "./wholesale";

export type CartLineStatus =
  | "ok"
  | "variante_no_disponible"
  | "precio_cambiado"
  | "producto_no_disponible"
  | "sin_verificar";

export interface ValidateCartOptions {
  confirmedUnavailableIds?: ReadonlySet<string>;
  unverifiedIds?: ReadonlySet<string>;
}

export interface ValidatedCartLine extends CartItem {
  product: Product;
  status: CartLineStatus;
  basePrice: number | null;
  effectivePrice: number | null;
  totalProductQty: number;
  isWholesaleApplied: boolean;
}

/** Indica si la línea del carrito está disponible para sumar al total y enviarse en el pedido. */
export function isCartLineAvailable(line: ValidatedCartLine): boolean {
  return line.status === "ok" || line.status === "precio_cambiado";
}

function makeFallbackProduct(item: CartItem): Product {
  return {
    id: item.productId,
    name: item.productName?.trim() || "Un producto de tu pedido",
    price: item.variationPrice ?? null,
    categoryId: "",
    image: item.variationImage || item.productImage || "",
    visible: false,
  };
}

/**
 * Valida cada ítem del carrito contra la lista actual de productos visibles.
 * - Si el producto fue confirmado como borrado/oculto (`confirmedUnavailableIds`),
 *   queda marcado como `producto_no_disponible` con `effectivePrice: null`.
 * - Si no pudo verificarse por error de red (`unverifiedIds`), queda marcado como `sin_verificar`
 *   sin borrarse.
 * - Si tiene `variationId` y esa variante fue borrada, queda marcada como `variante_no_disponible`
 *   con `effectivePrice: null` para no sumar al total ni incluirse en el pedido.
 * - Si la variante sigue existiendo y su precio cambió respecto al guardado en el carrito,
 *   queda marcada como `precio_cambiado` con el precio vigente.
 */
export function validateCartLines(
  cart: CartItem[],
  products: Product[],
  store?: Store | { wholesaleEnabled?: boolean; plan?: string } | null,
  options?: ValidateCartOptions,
): ValidatedCartLine[] {
  const productMap = new Map<string, Product>();
  for (const p of products) {
    productMap.set(p.id, p);
  }

  const prelim = cart
    .map((c) => {
      const product = productMap.get(c.productId);
      if (!product) {
        if (options?.confirmedUnavailableIds?.has(c.productId)) {
          return {
            item: {
              ...c,
              variationName: c.variationName ?? null,
              variationImage: c.variationImage ?? null,
            },
            product: makeFallbackProduct(c),
            status: "producto_no_disponible" as CartLineStatus,
            basePrice: c.variationPrice ?? null,
          };
        }
        if (options?.unverifiedIds?.has(c.productId)) {
          return {
            item: {
              ...c,
              variationName: c.variationName ?? null,
              variationImage: c.variationImage ?? null,
            },
            product: makeFallbackProduct(c),
            status: "sin_verificar" as CartLineStatus,
            basePrice: c.variationPrice ?? null,
          };
        }
        return null;
      }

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
    if (entry.status !== "ok" && entry.status !== "precio_cambiado") continue;
    productQuantities.set(
      entry.product.id,
      (productQuantities.get(entry.product.id) || 0) + entry.item.qty,
    );
  }

  return prelim.map((entry) => {
    if (entry.status !== "ok" && entry.status !== "precio_cambiado") {
      return {
        ...entry.item,
        product: entry.product,
        status: entry.status,
        basePrice: entry.basePrice ?? null,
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
