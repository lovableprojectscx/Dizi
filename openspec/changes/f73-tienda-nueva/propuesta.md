# F73 · Tienda nueva que engancha

Estado: 📝 Propuesta v2 (22 dic 2026, Claude). Reemplaza la v1 del mismo día, que tenía cifras mal contadas (ver "Correcciones").
Pedido de Jack: "entran y crean su catálogo pero si lo miran vacío y feíto lo dejan; en eso quería enfocarme".
Planes: todos. F72-C (Grilla v2) queda en pausa: limpiaba, pero se veía más simple.

## 1. Qué pasa hoy (producción, 22 dic)
Base: 51 tiendas creadas en los últimos 90 días. Sin internas, `zz-*`, `*-demo` ni 5 pruebas (jack, bro, bro-lima, paolo, camin; las dos últimas llevan el número de Jack, las otras tres se tratan como prueba por nombre y número).

| | Antes del 23 nov (41) | Desde el 23 nov (10) | Total (51) |
|---|---|---|---|
| 0 productos | 9 | 1 | 10 |
| 1–2 productos | 19 | 5 | 24 |
| 3 o más productos en 48 h | 12 | 4 | 16 (31 %) |
| Subieron algo pasadas 24 h | 6 | 1 | 7 (14 %) |
| Pagaron (incluye 2 vencidas: giosathi y annaishastore) | 7 | 2 | 9 |

- **34 de 51 (67 %) tienen 2 productos o menos.** En ellas, el último producto se subió a los **4 minutos** de crear la tienda (mediana; 1,4 min en las recientes). Prueban y se van.
- **Las que pagan vuelven.** Solo 7 de las 51 subieron algo pasadas 24 h, y 6 de esas 7 pagaron (jhoselynperu, evka-store, onfeet, vintagecore, milance, somile). De las 9 que pagaron, 8 tenían 2 productos o menos en su primera hora. Es relación, no causa: quien paga también tiene más motivo para volver, y no sabemos en cuáles ayudó Jack a cargar.
- **Subir mucho el primer día no basta:** 7 tiendas subieron 5 o más en la primera hora y solo 1 paga (smartperu).
- Conclusión con cautela (muestra chica): el objetivo de la primera sesión es **que quieran volver**, no solo que suban más.

**Embudo del registro desde el 23 nov** (`signup_funnel_events`, sesiones): 146 ven → 30 ponen nombre → 22 completan datos → 18 crean cuenta → 9 crean producto. **Corrección tras el Paso 0:** 60 de las 146 llegaron con la fuente `meta-pdf` (casi todas el 24 y 25 nov), con un solo evento y ningún avance; otras 7 son `meta-julio` y `prueba-claude`. Sin ellas: **79 ven → 30 ponen nombre (38 %) → 18 crean cuenta**. No se sabe si las 60 eran bots o clics que no interesaban: la tabla no lo guarda.

## 2. Causas encontradas en el código (`origin/master` 9d45321)
| # | Causa | Evidencia |
|---|---|---|
| C1 | **Le mostramos una tienda llena y la suya está vacía.** La celebración enseña su catálogo con fotos de ejemplo y dice "ya está en línea". Al abrir su link lee "Esta tienda está preparando su catálogo". | `CelebrationSlide.tsx`, `register-preview.ts`, `PublicCatalog.tsx:4347-4352`; verificado en vivo en `/t/sky-market` |
| C2 | **Tras el primer producto la mandamos a Inicio.** No ve su catálogo con su producto. | `admin.productos.tsx:2634-2641` (`navigate` a `/admin/dashboard`) |
| C3 | **"Agregar otro" del aviso quizá no funciona en la bienvenida**: el aviso llama a la pantalla que acaba de cerrarse. **Hipótesis, confirmar.** | `:785-788`, `:3542` |
| C4 | **Precio que no se lee.** El precio usa el color de marca sin revisar contraste con la tarjeta. cmtech: `#1E293B` sobre `#1e293b` = **1,0:1** (invisible). En emessentials el texto gris sobre su fondo da 1,1:1. | `PublicCatalog.tsx` `themeVars` (~1860) |
| C5 | **El mismo producto sale dos veces** con 1–4 productos: el carrusel de recomendados usa los primeros 4 si no hay destacados. Tiendas: flores-maria, emessentials, mundo-mobiliario, jasseaatelier, viverodecoalicia, urban-house, cmtech. | `PublicCatalog.tsx:7870` (Bloom), `:7096` (Nature), `:6270` (Bite) |
| C6 | **Huecos:** con 1–2 productos la tarjeta mide lo mismo que con 100. Las fotos verticales salen recortadas. | capturas cmtech, kanae, emessentials |
| C7 | **Color que no es suyo:** 34 de 64 tiendas tienen el color por defecto o vacío; 23 de esas sí tienen logo. | consulta 22 dic |

**Ya existe, no repetir:** inicial como logo en portada y header (F45/F53), portada de marca, franja "¿Buscas algo más?" con 1–3 productos (F45), premio de +3 días por 3 productos con foto (F55), formulario fácil y "Agregar otro" (F56), carga de varias fotos (F63), "Completa tu tienda" (F49).

## 3. Alcance
### Parte A · Primera sesión (registro y panel)
| RF | Descripción |
|---|---|
| RF-73.1 | La celebración no presenta fotos de ejemplo como si fueran la tienda. Con 0 productos muestra la tienda real (nombre, color, portada) y la acción principal "Elige 5 fotos de lo que vendes". |
| RF-73.2 | Esa acción abre la galería con selección múltiple, reutilizando la carga de F63. Alternativa visible: "Solo tengo una foto por ahora" (formulario de F56). |
| RF-73.3 | Después pide nombre y precio de cada foto, uno por pantalla, con "A consultar" disponible y **sin marcar por defecto** (F56). |
| RF-73.4 | **Sin borradores en la base** (decidido tras el Paso 0). Cada foto se publica recién cuando la dueña le pone nombre y toca "Guardar y seguir". El nombre empieza vacío: nunca se usa el nombre del archivo. Motivo: la base rechaza productos sin nombre (`products_name_not_empty`) y mezclarlos con los productos ocultos a propósito confundiría. |
| RF-73.5 | Al guardar el primer producto (por cualquiera de los dos caminos) ve "Mira cómo va quedando": su catálogo real, avance "N de 5", y tres acciones: agregar más, compartir, ir al panel. |
| RF-73.6 | "Agregar otro" funciona también en la bienvenida (C3). |
| RF-73.7 | Si sale a la mitad, lo guardado queda publicado y las fotos sin nombre se descartan (siguen en su galería). Antes de salir con fotos pendientes se le avisa. Al volver con menos de 5 productos, el panel ofrece seguir agregando. |
| RF-73.22 | **Foto al instante en "Mira cómo va quedando":** al abrir la vista previa, la foto recién subida se ve desde el primer instante usando la copia local (`blob:`) del celular. La versión publicada se precarga apenas se guarda cada producto; cuando termina de decodificar, reemplaza a la local sin parpadeo ni cambio de tamaño y libera la memoria (`revokeObjectURL`). Si la publicada falla, se conserva la local; si la local es ilegible (p. ej. HEIC), se usa la publicada desde el inicio; si "Corregir" cambia la foto, la copia local anterior nunca vuelve a mostrarse. `PublicCatalog.tsx` no cambia. |
| RF-73.23 | **Recarga sin perder la guía:** mientras exista la marca efímera de primera sesión en `sessionStorage` y la tienda tenga de 1 a 4 productos reales publicados, recargar `/admin/productos` reabre "Mira cómo va quedando" con "Agregar más productos", "Corregir" (último producto creado) y "Compartir mi tienda" operativos. La marca se limpia al tocar "Administrar mi tienda", al cerrar con la X o al llegar a 5 productos. Tras recargar, cerrar con la X teniendo productos ya publicados no envía `salto_producto`, y `creo_producto` se registra una sola vez. Si `sessionStorage` no está disponible, se comporta como antes; tiendas existentes nunca ven esta pantalla. |

### Parte B · Catálogo con 1–5 productos
| RF | Descripción |
|---|---|
| RF-73.8 | Precio y textos con contraste ≥ 4,5:1 contra su fondo real. Si el color de marca no llega, se usa el texto del tema; botones y acentos conservan la marca. |
| RF-73.9 | Con 4 productos o menos no hay carrusel de recomendados que repita la grilla. |
| RF-73.10 | **Simplificado (22 dic, Jack lo vio complicado).** Con exactamente 1 producto en la tienda, la misma tarjeta de su diseño ocupa todo el ancho. Desde 2 productos, la cuadrícula es la de hoy, sin cambios. **La proporción de la foto nunca la cambia el sistema:** manda `photo_format` (cuadrada, vertical, completa) y, si está vacío, la de su diseño. Cuenta el total de productos visibles, no el resultado de una búsqueda o categoría. |
| RF-73.11 | Pasa a Parte C: portada de marca más grande. En A y B la portada queda como está. |
| RF-73.12 | Cierre "¿Buscas algo más?" integrado con los colores de la tienda, sin hueco antes. |
| RF-73.13 | Con 6 o más productos, el catálogo es idéntico al actual (salvo RF-73.8 donde Jack apruebe). |

### Parte C · Después de medir A y B
Colores sugeridos desde el logo (F72 §3b; siempre los acepta la dueña) y lista diaria en el super de tiendas nuevas con 0–2 productos para que Jack escriba.

### Fuera
Rediseñar diseños completos, cambiar planes o premios, mensajes automáticos por WhatsApp, primera pantalla del registro (se investiga aparte).

## 4. Requisitos no funcionales
- RNF-73.1 Las 35 tiendas existentes con 1–5 productos **no cambian sin el OK de Jack, tienda por tienda**. Entre ellas hay dos que pagaron: somile (vigente) y annaishastore (vencida). Para tiendas creadas desde el despliegue aplica directo.
- RNF-73.2 Una sola función decide "catálogo corto" y otra el color legible; todos los diseños las usan.
- RNF-73.3 Celular primero (360 px). Sin aumentar el JS inicial de `/t/*` más de 5 KB gzip.
- RNF-73.4 Sin migración, si el Paso 0 lo confirma.
- RNF-73.5 No aumentar los productos sin precio (F56: 0 de 22 en la primera medición de diciembre).

## 5. Escenarios (cada uno es una prueba)
1. Registro terminado con 0 productos → no hay fotos de ejemplo presentadas como propias.
2. Elijo 3 fotos → me pide nombre y precio de la primera, con el nombre vacío; todavía no se creó ningún producto.
3. Sin nombre no puedo guardar esa foto; puedo saltarla o quitarla. No se crea ningún producto sin nombre.
4. Guardo el primero → veo mi catálogo real con ese producto y "1 de 5".
5. "Agregar otro" en la bienvenida abre el formulario.
6. Guardo 1 de 3 y cierro → ese producto está publicado, no hay productos a medias y al volver puedo seguir.
7. "Solo tengo una foto" → formulario de F56 y luego la pantalla del escenario 4.
8. Color de marca igual al de la tarjeta → el precio se lee (≥ 4,5:1), en claro y oscuro.
9. Bloom, Nature y Bite con 1 producto → sale una sola vez.
10. 1, 2, 3 y 5 productos en cada diseño del selector, 360 px y Pixel 7 → sin desbordes; desde 2, la cuadrícula es igual a la de master.
11. 6 productos → captura idéntica a master.
12. Tienda existente con 1–5 productos sin OK → captura idéntica a master.
13. Sin datos de envío o pago → no aparece ninguna etiqueta inventada.
14. Producto sin foto en catálogo corto → se ve ordenado.
15. Con 1 producto y foto cuadrada, vertical o completa → la foto conserva esa proporción y el precio se ve sin bajar demasiado; al subir el segundo, vuelve la cuadrícula normal.
16. Tienda de 20 productos con una búsqueda o categoría de 1 resultado → tarjeta de tamaño normal, no la grande.

## 6. Cómo sabremos si funciona
Tiendas nuevas reales, 30 días después del despliegue:
| Métrica | Línea base | Meta |
|---|---|---|
| 3+ productos en 48 h | 4 de 10 desde el 23 nov; 16 de 51 (31 %) en 90 días | 50 % |
| Suben algo pasadas 24 h | 7 de 51 (14 %) | 25 % |
Entran ~10 tiendas al mes: los números serán orientativos, no una prueba estadística.
Antes del merge: 8 agentes (4 dueñas, 2 diseñadores, 2 compradores) comparan hoy contra la propuesta con dos notas separadas, "¿se ve profesional?" y "¿es fácil comprar?". Las dueñas responden además "¿seguirías subiendo?". Debe ganar en profesional y no bajar en facilidad.

## 7. Decisiones de Jack
1. ¿Empezar por A y B? **Recomendado: sí.** Son la causa directa y no tocan los mismos archivos.
2. ¿Aplicar B a tiendas existentes? **Recomendado:** primero solo nuevas; después, lista con capturas.
3. ¿Cuándo? **Recomendado:** analizar ya y publicar después del 25 dic, para no mezclar con la conversión de Semilla.

## 8. Correcciones a la v1
- "44 de 56 nunca compartieron" era incorrecto: las visitas detalladas se miden recién desde el 8 dic.
- "Las que funcionaron subieron todo el primer día" y "todo se decide en la primera sesión" eran exagerados: somile tardó más de un día y casi todas las que pagan volvieron después.
- "Logo automático" ya existía (inicial). Se retira.
- "8 de 14 quedaron con 0–1" estaba mal contado: eran 10 de 14, con pruebas incluidas.

Imágenes de concepto (dirección visual, **no** copiar píxel a píxel): `concepto-catalogo.png`, `concepto-primera-sesion.png`, `concepto-crecimiento.png`. **Ojo:** las imágenes son anteriores a la simplificación. Ya no aplican la foto alta forzada, la tarjeta horizontal del tercero ni la portada grande; manda el texto de RF-73.10.
