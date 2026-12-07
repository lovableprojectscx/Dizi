# F65 · Tallas y colores borrados que siguen llegando en pedidos

**Estado:** ✅ En producción (7 dic 2026, commit 367c0db). Migración aplicada el 7 dic con respaldo `_respaldos/2026-12-07_f65_create_public_order_antes.sql`; la función en producción coincide con el archivo de migración (md5 sin espacios a7c0e908…).
**Origen:** audio de jhoselynperu (6 dic): "a algunas personas les aparece un color que ya desactivamos, hacen pedidos y nos perjudica… eliminamos la talla o el color pero al cliente le sigue apareciendo".
**Planes:** todos.

## 1. Lo que Claude ya verificó (código `master` 1a97851 y base, 6 dic)
| # | Hallazgo | Evidencia |
|---|---|---|
| A | Las variantes no tienen "desactivar": solo se borran. Claves en jhoselynperu: `id, name, price, image`. | consulta a `products.variations` (116 productos, 68 editados en 10 días) |
| B | **El carrito del comprador guarda la variante con su nombre y precio** (`dizi-carts-v1` en su navegador) y al armar el pedido solo revisa que el **producto** exista, no la **variante**. Quien agregó un color antes de que lo borraran lo sigue viendo en el carrito y lo envía por WhatsApp. | `cart-store.ts:20-26`; `PublicCatalog.tsx:2446-2472` (`cartLines` filtra por `productId`, nunca por `variationId`) |
| C | El catálogo abre primero la **copia guardada en el navegador** (`dizi_store_cache_<slug>`) y la reemplaza cuando llega la versión nueva. En 3G pueden ser varios segundos con las variantes viejas; si el refresco falla, se queda la copia vieja. | `t.$slug.{-$categoria}.tsx:24-61, 389-404` |
| D | La base sí avisa cambios: editar un producto actualiza `stores.updated_at` (trigger `trg_products_touch_store`). El problema no es la base. | `pg_trigger` |
| E | El comentario de `fetchStoreBySlug` describe una "micro-consulta de updated_at" que el código ya no hace. Documentación desactualizada. | `t.$slug.{-$categoria}.tsx:158-170` |
| F | (de F64) En Nature y Bite, la barra de categorías sigue mostrando categorías con 0 productos (ej. "PAÑUELOS" en jhoselynperu). | verificación en vivo 6 dic |

## 2. Requisitos
| RF | Qué |
|---|---|
| RF-65.1 | Al mostrar el carrito y al armar el mensaje de WhatsApp, cada línea con variante se valida contra el producto actual: si la variante ya no existe, la línea se marca "Ya no disponible" y **no se incluye en el pedido**; el comprador puede quitarla. Si cambió el precio de la variante, se usa el precio actual. |
| RF-65.2 | Lo mismo para el link de pedido (`/pedido/CÓDIGO`, F51), si guarda variantes. |
| RF-65.3 | Mientras se muestra la copia guardada y aún no llegó la versión nueva, no se puede agregar al carrito una variante… (decisión de Jack: ver §4) |
| RF-65.4 | Bite y Nature esconden categorías con 0 productos visibles (completa RF-64.7). |
| RF-65.5 | Corregir el comentario desactualizado de `fetchStoreBySlug`. |

## 3. Escenarios (cada uno una prueba)
1. Dado un carrito con "Polo X – Rojo" y la tienda borra "Rojo", cuando el comprador abre el carrito, entonces ve "Ya no disponible" y el mensaje de WhatsApp no incluye esa línea.
2. Dado una variante con precio cambiado, el carrito muestra y envía el precio nuevo.
3. Dado una variante que sigue existiendo, nada cambia.
4. Dado un producto borrado, su línea desaparece como hoy.
5. Dado catálogo abierto desde la copia guardada con una variante ya borrada, cuando llega la versión nueva, la variante desaparece de la ficha abierta.
6. Nature y Bite no muestran categorías con 0 productos.

## 4. Decisión abierta (Jack)
- Ficha abierta desde la copia guardada: ¿(a) dejarla como está y confiar en la validación del carrito (RF-65.1), o (b) desactivar "Añadir" hasta que llegue la versión nueva (puede tardar en 3G)? Recomendación de Claude: (a), porque RF-65.1 ya impide que el pedido llegue con la variante borrada y no frena a los compradores.

## 5. Resultado del Paso 0 (6 dic, revisado por Claude)
- Confirmados B, C, E, F. D confirmado por Claude en la base viva (trigger `trg_products_touch_store`).
- Los `id` de variantes se conservan al editar o renombrar: validar por `variationId` es seguro.
- WhatsApp del carrito y link `/pedido/CÓDIGO` usan `cartLines` (`PublicCatalog.tsx:2502`, `1310`).
- **Servidor (verificado por Claude en `create_public_order` de producción):** si la variante ya no existe, no rechaza la línea: la guarda sin nombre de variante y con el precio base del producto.
- La ficha abierta (`viewingProduct`, `PublicCatalog.tsx:1193`) es una copia que no se actualiza al llegar la versión nueva.
- Reproducido: carrito con "Rojo" borrado → WhatsApp "• Polo X (Opción: Rojo) x2 — S/ 110.00".

## 6. Decisión aplicada
- §4 opción (a): no se frena "Añadir"; la protección está en el carrito, en la ficha y en el servidor.
- RF-65.6 (nuevo): `create_public_order` rechaza una línea cuya variante ya no existe ("Una opción de tu pedido ya no está disponible"). Migración solo como archivo; se aplica después del merge con OK de Jack y respaldo.
- RF-65.7 (nuevo): al llegar la versión nueva, la ficha abierta se actualiza con el producto nuevo (o se cierra con aviso si el producto ya no está visible).
