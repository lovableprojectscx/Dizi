# F70 · Velocidad del panel — Propuesta

Estado: aprobada para Parte A (21 dic 2026) · Base: `04-TECNICA/encargos/INFORME-F70-Paso0.md` (16 dic)
Planes: todos (es el panel de cualquier tienda).

## Por qué
En celular con 4G lento el panel tarda **~5 s** en mostrar Inicio y **~8,9 s** en Productos para una tienda de 275 productos (ADORNIA). La causa principal no son los datos: es JavaScript que se descarga en serie y no hace falta al entrar, y 23 mil elementos dibujados a la vez en Productos. El cliente percibe "DIZI es lento".

## Alcance
**Parte A (este encargo, riesgo bajo):**
1. Productos: no dibujar las 275 tarjetas/filas a la vez (por tandas o ventana) y no montar la tabla de escritorio en celular.
2. Sacar del arranque lo que no se necesita: `libphonenumber` (`admin.tsx:75`), `qrcode` + plantillas de imagen (`ShareStoreCard.tsx:14,42-45`), `ayuda.tsx` en el código de entrada (`admin.ayuda.tsx:2`).
3. `app_config` una sola vez por carga (`access-state.ts`).
4. Mosaico de Inicio con miniaturas, no fotos originales (`ProductMosaic.tsx:50`).

**Parte B (otro encargo, riesgo medio):** pedidos en paralelo desde `beforeLoad`, pintar con la caché local y la sesión guardada sin esperar `refresh_token`, caché de Métricas.

**Fuera:** cambiar qué columnas se traen de productos (propuesta 6, riesgo alto); dividir `admin.productos.tsx` (propuesta 5, después).

## Requisitos
| RF | Descripción |
|---|---|
| RF-70.1 | En Productos, con 275 productos, el primer contenido útil aparece en ≤ 5 s (4G lento, CPU x4) y el DOM inicial tiene ≤ 3.000 nodos. |
| RF-70.2 | Buscar, filtrar por categoría, ordenar/reordenar, seleccionar varios, editar, duplicar, ocultar y borrar siguen funcionando sobre **todos** los productos, no solo los dibujados. |
| RF-70.3 | En celular no se monta la tabla de escritorio; en escritorio no se montan las tarjetas de celular. |
| RF-70.4 | `phone`, `qrcode`/plantillas de imagen y `ayuda` no se descargan al abrir `/admin/dashboard` ni `/admin/productos`; se cargan solo cuando se usan. |
| RF-70.5 | `app_config` se pide una sola vez por carga del panel. |
| RF-70.6 | El mosaico de Inicio usa miniaturas (`_thumb`) con respaldo a la original si falta. |

| RNF | Descripción |
|---|---|
| RNF-70.1 | Nada visible cambia salvo la velocidad (y, si se elige, el botón "Ver más"). |
| RNF-70.2 | Catálogo público (`/t/*`, `/bio/*`) intacto: mismo JS, mismas consultas, mismo OG. `vendor-supabase` sigue fuera de `/t/*`. |
| RNF-70.3 | El banner de WhatsApp inválido, la tarjeta de Compartir, el QR y la Ayuda siguen funcionando igual. |
| RNF-70.4 | Medición antes/después con la misma metodología del Paso 0. |

## Escenarios
1. Dado ADORNIA-like (275 prod.) en celular 4G lento, cuando abro Productos, entonces veo las primeras tarjetas en ≤ 5 s.
2. Dado 275 productos, cuando busco un producto que está en la posición 250, entonces aparece.
3. Dado 275 productos, cuando filtro por una categoría, entonces el conteo y la lista son correctos.
4. Dado 275 productos, cuando reordeno, entonces el orden guardado es el mismo que antes del cambio para los productos no movidos.
5. Dado selección múltiple, cuando elijo "seleccionar todo", entonces se seleccionan los 275 (o lo que hacía antes, idéntico).
6. Dado Inicio, cuando lo abro, entonces no se descargan `phone`, `qrcode` ni plantillas de imagen hasta que se necesiten.
7. Dado un WhatsApp inválido, cuando abro el panel, entonces el banner aparece igual que hoy.
8. Dado Inicio, cuando abro Compartir, entonces la imagen y el QR salen igual que hoy.
9. Dado `/admin/ayuda` y `/ayuda`, cuando los abro, entonces se ven igual que hoy.
10. Dado cualquier carga del panel, entonces `app_config` se pide 1 vez.
11. Dado el catálogo público, entonces los archivos JS que carga `/t/:slug` son los mismos (nombres y tamaños ±1 %) y el OG es idéntico.
12. Dado un producto sin `_thumb`, cuando se ve en el mosaico, entonces se muestra la original.

## Decisiones abiertas (Jack)
- Productos: ¿botón "Ver más" (tandas de 40) o lista que carga sola al bajar? Recomendado: carga sola al bajar (no cambia lo que ve el cliente).
