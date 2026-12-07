/**
 * @file cart-store.ts
 * @description Instancia única de Zustand para el carrito de compras público (`useCart`).
 * Separada de `store.ts` para que `/t/<tienda>` no descargue el store del panel ni Supabase.
 * Mantiene exactamente la misma clave `localStorage` (`dizi-carts-v1`), versión y estructura.
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Representa un artículo añadido al carrito de compras de una tienda.
 */
export interface CartItem {
  /** ID del producto */
  productId: string;
  /** Cantidad seleccionada */
  qty: number;
  /** ID de la variación elegida (si aplica) */
  variationId?: string | null;
  /** Nombre descriptivo de la variación (ej: "Talla M / Azul") */
  variationName?: string | null;
  /** Precio unitario específico de la variación */
  variationPrice?: number | null;
  /** Imagen específica de la variación */
  variationImage?: string | null;
  /** Nombre del producto guardado al añadir (respaldo si el producto deja de estar visible) */
  productName?: string | null;
  /** Imagen del producto guardada al añadir (respaldo si el producto deja de estar visible) */
  productImage?: string | null;
}

/**
 * Estado y acciones del store de carritos de compra `useCart`.
 * Soporta carritos independientes por cada tienda (`storeId`).
 */
export interface CartState {
  /** Mapa de carritos organizados por ID de tienda: Record<storeId, CartItem[]> */
  carts: Record<string, CartItem[]>;
  /** Agrega un producto o variante al carrito de la tienda especificada */
  add: (
    storeId: string,
    productId: string,
    variation?: { id?: string | null; name?: string | null; price?: number | null; image?: string | null } | null,
    productInfo?: { name?: string | null; image?: string | null } | null,
  ) => void;
  /** Actualiza la cantidad de un artículo en el carrito */
  setQty: (storeId: string, productId: string, qty: number, variationId?: string | null) => void;
  /** Elimina un producto o variante del carrito */
  remove: (storeId: string, productId: string, variationId?: string | null) => void;
  /** Vacía completamente el carrito de una tienda */
  clear: (storeId: string) => void;
}

/**
 * Hook de Zustand para la gestión de carritos de compra de los clientes.
 * Persiste los artículos en `localStorage` bajo la clave `dizi-carts-v1`
 * para no perder el pedido si el usuario recarga la página o regresa más tarde.
 */
export const useCart = create<CartState>()(
  persist(
    (set) => ({
      carts: {},
      add: (storeId, productId, variation = null, productInfo = null) =>
        set((s) => {
          const cart = s.carts[storeId] ?? [];
          const varId = variation?.id || null;
          const exists = cart.find(
            (i) => i.productId === productId && (i.variationId || null) === varId,
          );
          const next = exists
            ? cart.map((i) =>
                i.productId === productId && (i.variationId || null) === varId
                  ? {
                      ...i,
                      qty: i.qty + 1,
                      productName: i.productName || productInfo?.name || null,
                      productImage: i.productImage || productInfo?.image || null,
                    }
                  : i,
              )
            : [
                ...cart,
                {
                  productId,
                  qty: 1,
                  variationId: varId,
                  variationName: variation?.name || null,
                  variationPrice: variation?.price !== undefined ? variation.price : null,
                  variationImage: variation?.image || null,
                  productName: productInfo?.name || null,
                  productImage: productInfo?.image || null,
                },
              ];
          return { carts: { ...s.carts, [storeId]: next } };
        }),
      setQty: (storeId, productId, qty, variationId = null) =>
        set((s) => {
          const cart = s.carts[storeId] ?? [];
          const varId = variationId || null;
          const next =
            qty <= 0
              ? cart.filter((i) => !(i.productId === productId && (i.variationId || null) === varId))
              : cart.map((i) =>
                  i.productId === productId && (i.variationId || null) === varId
                    ? { ...i, qty }
                    : i,
                );
          return { carts: { ...s.carts, [storeId]: next } };
        }),
      remove: (storeId, productId, variationId = null) =>
        set((s) => {
          const varId = variationId || null;
          return {
            carts: {
              ...s.carts,
              [storeId]: (s.carts[storeId] ?? []).filter(
                (i) => !(i.productId === productId && (i.variationId || null) === varId),
              ),
            },
          };
        }),
      clear: (storeId) => set((s) => ({ carts: { ...s.carts, [storeId]: [] } })),
    }),
    { name: "dizi-carts-v1" },
  ),
);
