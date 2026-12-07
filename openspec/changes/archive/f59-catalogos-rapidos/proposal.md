# F59 · Catálogos rápidos sin perder calidad

**Estado:** ✅ F59a (PR #55), F59b (PR #58, #59) y F59c v1 productos (PR #56, #57) en producción. **Pendiente F59c-2:** miniaturas de 900 px para variaciones (257) y banners (40).

**Origen:** encuesta F43 de Onfeet (Pro, 29 nov): "a veces el catálogo no carga del todo a los clientes", recomienda 6/10, "tal vez" renueva.
**Regla de Jack (29–30 nov):** **cero pérdida de calidad visible.** Diagnosticar con datos antes de arreglar.

## Diagnóstico (Paso 0 y 0b, verificados por Claude)
- Código inicial `index-*.js` 1.075 KB: 3–8 s en 3G antes del primer producto (todas las tiendas) → **F59b**.
- Se bajaban fotos fuera de pantalla (onfeet 9 de 14) → **F59a ✅ en producción 30 nov (PR #55)**: 7 fotos al abrir en vez de 28.
- Miniaturas existentes chicas para pantallas 3×: webp de 400 px (jhoselynperu, Adornia) y jpg de 300–600 px (fotos subidas desde iPhone: onfeet, evka, giosathi, stocklove). Las tarjetas de 2 columnas piden 474–564 px reales; las de 1 columna, la original. Usar las `_thumb.jpg` actuales se **descartó** (onfeet se veía borroso).
- evka-store: originales .jpg de ~800 KB c/u (4 primeras = 3,2 MB).
- Base y Bunny descartados como causa (RPC ~10 ms, Bunny sin errores).

## F59c · Miniaturas de tarjeta de 900 px (esta etapa)
- Archivo **nuevo** por foto: `<nombre>_c900.webp` (lado largo 900 px, sin agrandar si la original es menor; en ese caso la tarjeta usa la original). Las originales y las `_thumb` actuales **no se tocan ni se borran**.
- Calidad elegida por comparación, no por número fijo: en Pixel 7 3× la tarjeta con `_c900` debe verse **igual o más nítida** que hoy (comparación lado a lado aprobada por Jack antes de publicar).
- La web usa `_c900` en tarjetas de 2 columnas solo si existe (marcado en la base para no generar pedidos fallidos); diseños de 1 columna, carruseles grandes y el detalle siguen con la original.
- Las fotos nuevas (formulario, carga masiva, variaciones, iPhone incluido) generan `_c900` al subir.
- Relleno de las fotos existentes con un script, **con respaldo y OK de Jack**, por tandas, empezando por una tienda demo.

## Requisitos F59c
| ID | Requisito |
|---|---|
| RF-59c.1 | Generar `_c900.webp` (o `_c900.jpg` si el navegador no codifica webp) al subir cualquier foto de producto/variación. |
| RF-59c.2 | Marca en la base de que la foto tiene `_c900` (columna o lista), para no pedir archivos que no existen. |
| RF-59c.3 | Tarjetas de 2 columnas: `_c900` si existe; si no, comportamiento actual. 1 columna y detalle: original. |
| RF-59c.4 | Script de relleno: solo crea archivos nuevos, idempotente, por tienda, con registro de lo hecho y forma de deshacer (borrar solo `_c900`). |
| RF-59c.5 | Comparación de calidad 3× aprobada por Jack antes del merge. |

| ID | No funcional |
|---|---|
| RNF-59c.1 | Ninguna tarjeta se ve menos nítida que hoy en Pixel 7 3× (4 tiendas: onfeet, evka-store, jhoselynperu, catalogo). |
| RNF-59c.2 | Originales y `_thumb` intactas (conteo y md5 de una muestra antes/después). |
| RNF-59c.3 | Peso de la primera pantalla de evka-store baja de forma medible (Fast 3G). |

## Escenarios F59c
1. Subir foto .webp en Chrome → se crean original, `_thumb` y `_c900`; la marca queda en la base.
2. Subir foto desde Safari/iPhone simulado (sin webp) → `_c900.jpg`, nítida.
3. Foto original de 600 px (onfeet) → no se crea `_c900` agrandada; la tarjeta usa la original.
4. Tarjeta 2 columnas con `_c900` → la usa; sin marca → como hoy.
5. Diseño de 1 columna y detalle → original.
6. Script en tienda demo: crea N archivos, no toca otros; segunda corrida crea 0.
7. Comparación 3× lado a lado (4 tiendas) igual o mejor que hoy.
8. Fast 3G evka-store: KB y tiempo a 4 productos antes/después.

## Decisiones de Jack (30 nov, tras el Paso 0 de F59c)
- ✅ Calidad: **WebP q85** (fallback JPEG q85 en iPhone). Comparación al 200 % revisada por Claude: igual a hoy en evka y onfeet, y **más nítida** que las `_thumb` de 400 px de jhoselynperu/Adornia.
- ✅ Marca en base: **Opción A** `products.card_image_ext text NULL` ('webp' | 'jpg' | NULL), expuesta en `get_public_store_products`.
- ✅ Alcance v1: **productos visibles** (~820). Variaciones (257) y banners (40) en otra etapa.
- ✅ Originales .webp < 900 px: la tarjeta usa la **original** (no se crea `_c900`). Originales .jpg < 900 px: `_c900.webp` sin agrandar.
- ✅ El relleno lo corre **Antigravity con OK explícito de Jack para usar la clave de servicio solo en esa corrida**: variable de sesión (nunca en archivos, informes ni commits), `upsert:false`, `--dry-run` primero, piloto en tienda demo → onfeet y evka-store → resto, registro de cada archivo y script para deshacer (borra solo `*_c900.*` y limpia `card_image_ext`).

## Decisiones abiertas (resueltas arriba)
- **Cómo se escriben los archivos nuevos en Storage** (hace falta una clave de servicio): (a) el script lo corres tú desde tu PC con la clave puesta por ti, o (b) le das OK explícito a Antigravity para usarla solo en esa corrida. Recomendación: (a) con instrucciones paso a paso, o (b) con OK y registro.
