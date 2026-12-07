# F63 · Productos: categoría "General" y carga masiva sin duplicados

**Estado:** ✅ En producción (6 dic 2026, rama `f63-productos` 9e6d50a; informes `INFORME-F63-paso0.md` e `INFORME-F63-correcciones.md`). Problema E (logo/sesión por hora del celular) pasa a F64. Jack aprobó ocultar la barra de categorías cuando hay una sola (6 dic).
**Origen:** reporte de Jack con la tienda SOMILE (5 dic).

## 1. Problemas (verificados en `master 153408f` y producción)
| # | Qué pasa | Evidencia |
|---|---|---|
| A | La categoría "General" se crea sola (registro e `admin.productos.tsx:2283` en carga masiva). Si es la única, el catálogo muestra "Ver todo" y "General", que muestran lo mismo. | 47 de 72 tiendas reales tienen solo "General" (6 dic). |
| B | No se puede borrar una categoría con productos (`admin.productos.tsx:3070-3075`, mensaje "Mueve o elimina los productos antes…"). Sí se puede renombrar (`:2530`), pero la dueña no lo descubre. | Jack creyó que "General" no se podía tocar. |
| C | Carga masiva: el 5 dic (SOMILE) la primera subida creó los 5 productos, pero Jack creyó que había fallado, borró 2 y volvió a subir las 5 → 3 duplicados. | Logs de Supabase 23:02:52–23:03:31 UTC: 5 POST 201, 2 DELETE, 5 POST 201. |
| D | Al borrar un producto, sus archivos de foto (original, `_thumb`, `_c900`) quedan en Storage. | Archivos de `tldxfu36` y `n6mswq8z` siguen existiendo. |

## 2. Requisitos
| RF | Qué |
|---|---|
| RF-63.1 | Catálogo público: si la tienda tiene **una sola categoría con productos**, no se muestra la barra/selector de categorías en ningún diseño. Con 2 o más, igual que hoy. |
| RF-63.2 | Panel: en la tarjeta de la categoría, "Cambiar nombre" visible (no escondido). Al crear la primera categoría propia, si "General" queda vacía, ofrecer borrarla. |
| RF-63.3 | Panel: borrar una categoría con productos pregunta "¿A qué categoría muevo sus N productos?" y los mueve antes de borrar (nunca deja productos sin categoría). |
| RF-63.4 | Carga masiva: al terminar muestra "N de N fotos subidas" y la lista se actualiza con todos los productos creados. Si algo falla, dice cuáles. "Cancelar" detiene las que faltan y avisa cuáles ya se crearon. |
| RF-63.5 | Carga masiva: si la misma foto (mismo archivo) ya se subió en los últimos 10 min, avisar antes de duplicar. |
| RF-63.6 | Borrar un producto borra también sus 3 archivos de foto. |
**RNF:** ningún producto ni categoría existente cambia; la única diferencia visible en catálogos existentes es RF-63.1 (aprobada); celular primero.

## 3. Escenarios
1. Tienda con solo "General" → catálogo sin barra de categorías (capturas de 3 diseños).
2. Tienda con 2 categorías → barra igual que hoy.
3. Renombrar "General" a "Polos" → el catálogo muestra "Polos" (si hay más de una).
4. Borrar categoría con 3 productos → pide destino, los mueve, borra.
5. Carga masiva de 5 fotos en 3G → mensaje "5 de 5" y lista con 5.
6. Cancelar a la mitad → aviso con los ya creados.
7. Subir otra vez las mismas 5 → aviso de posible duplicado.
8. Borrar un producto → sus 3 archivos ya no existen en Storage.

## 4. Fuera de alcance
Limpiar los archivos huérfanos ya existentes (se hace aparte con un script de solo lectura + OK de Jack).
