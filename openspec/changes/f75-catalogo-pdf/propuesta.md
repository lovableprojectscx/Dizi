# F75 · Catálogo en PDF hermoso y hecho para el celular — Propuesta

**Estado (23 dic 2026):** diseño aprobado por Jack ("vamos a programarlo"). Paso 0 revisado y aprobado el 23 dic. Nada programado. Sale con 5 estilos: **Revista, Arco, Bloques, Postal y Vitrina**. Carta y Noche quedan para después.
**Planes:** Emprendedor, Pro e Ilimitado, igual que hoy (`getEffectivePlan`). Semilla ve el aviso para subir de plan.
**Reemplaza:** los 5 temas de `CatalogPdfExport.tsx`. Actualiza RF-21, F19, F39, F40 y RF-42.8 y la spec `openspec/specs/catalogo-pdf/spec.md`.

## 1. Por qué
Revisado por Claude generando los PDF reales con el código de `master` (22 y 23 dic). Detalle en `notas-iniciales.md`.

| # | Problema de hoy | Dónde |
|---|---|---|
| P1 | Es A4: en el celular la letra es diminuta y la foto pequeña | `CatalogPdfExport.tsx:351-356` |
| P2 | Quita tildes y eñes: "paño" sale "pano" | `safe()`, `:305` |
| P3 | Colores con transparencia (`#ffffffcc`, `accent + "80"`) escriben instrucciones inválidas: en Premium Dark hay textos negros sobre negro (visor de Chrome) y páginas sin productos (visor poppler) | `:496, :736, :744, :1042, :1074` |
| P4 | Páginas casi vacías: con 3 productos salen 4 páginas | portada, índice y cierre fijos |
| P5 | No usa el color de la tienda | `PDF_THEMES`, `:48` |
| P6 | Si una foto tarda más de 2,5 s, el producto sale con una letra en su lugar **y nadie avisa** | `urlToBase64`, `:171` |
| P7 | Descarga la foto original directo de Supabase, una por una | `:179-196`, bucle `:765` |
| P8 | Siempre dice "Catalogo generado por Dizi", aunque la tienda haya apagado la marca (16 tiendas) | cierre, `:1016-1021` |
| P9 | "Pedir" va siempre al número principal, aunque ese vendedor esté apagado (0 tiendas hoy, pero se puede) | `:924-926` |
| P10 | Solo descarga. En el celular la dueña tiene que buscar el archivo para mandarlo | `doc.save`, `:1094` |
| P11 | No filtra productos de ejemplo (`isSample`); el catálogo público sí | `:638`, `:1202` |

## 2. Datos reales que el diseño debe aguantar (producción, 23 dic)
997 productos visibles: 349 sin precio, 4 sin foto, 342 con variantes (36 con precio propio en alguna), 3 en oferta sin precio original, 436 sin versión `_c900`, 0 sin categoría.
96 tiendas activas: 59 son de rubro "general"; 2 con vendedores extra; 2 con precio por mayor; 45 tienen frase; el nombre más largo mide 36 letras y 2 llevan emoji.
En planes de pago o prueba: de 1 a 251 productos, de 1 a 20 categorías, nombres de producto de hasta 76 letras. Hay tiendas con 6 productos en 5 categorías.
Rubros guardados que no están en `RUBROS`: `tecnologia`, `cosmetica`, `accesorios`, `hamburgueseria`.

## 3. Requisitos funcionales
| N.º | Requisito |
|---|---|
| RF-75.1 | Página vertical de 360×640 pt. Letra mínima: 10,5 pt; 11 pt para lo que se toca. |
| RF-75.2 | Cinco estilos: Revista, Arco, Bloques, Postal y Vitrina. Se ven como las muestras de `muestras/`. |
| RF-75.3 | **Estilo sugerido por rubro:** ropa → Revista · calzado, tech y tecnologia → Bloques · floreria, belleza, cosmetica, bisuteria y accesorios → Arco · pasteleria y regalos → Postal · comida, hamburgueseria, hogar, servicios, general y cualquier otro o vacío → Vitrina. La dueña puede elegir cualquiera. |
| RF-75.4 | El color sale de `brandColor`. Si falta o no es un hexadecimal válido, usa `#4f46e5`. Todo texto llega a contraste 4,5:1: si no llega, se oscurece o aclara solo. |
| RF-75.5 | **Portada:** foto del primer producto destacado con foto; si no hay, la del primer producto con foto. "Destacado" es la marca `#destacado` en la descripción o el nombre, igual que en el catálogo; si la tienda apagó los destacados (`showFeatured === false`), se salta ese paso. La marca `#destacado` nunca se imprime. Nunca el banner: es horizontal y puede traer texto. Sin ninguna foto: portada de color con el logo o la inicial. Un nombre largo baja de tamaño o pasa a más líneas; nunca se corta ni se encima. |
| RF-75.6 | La frase es `bannerTagline`; si falta, `bioDescription` en 2 líneas como máximo; si falta, no se pone nada. |
| RF-75.7 | **Hasta 12 productos:** páginas grandes alternadas como en las muestras "pocos". Con más de una categoría, su nombre va sobre el nombre del producto; no hay índice ni páginas de categoría. |
| RF-75.8 | **Más de 12:** cuadrícula de 2 columnas como en las muestras "muchos". Las categorías pequeñas comparten página; un título nunca queda solo al final; al pasar de página se repite con "sigue"; el producto que queda solo en su fila usa la tarjeta ancha. |
| RF-75.9 | **Índice con fotos** solo con más de 12 productos y 3 categorías o más. Cada categoría lleva a su página, y cada página de productos tiene "Ver categorías" al pie, que regresa al índice. |
| RF-75.10 | El orden de categorías y productos es el mismo del catálogo público. Las categorías sin productos visibles no aparecen. Productos sin categoría o con una que ya no existe: al final, en "Otros productos". Orden de productos: `sortOrder` y luego el más nuevo; categorías: como llegan en `store.categories`. |
| RF-75.11 | Solo productos visibles y que no sean de ejemplo, **hasta el tope del plan** (`getEffectiveProductLimit`), como el catálogo público. |
| RF-75.12 | **Fotos:** nunca se estiran. Respeta `photoFormat`: vertical se ajusta desde arriba, para no cortar cabezas; cuadrada, al centro; "completa" se ve entera sobre un fondo suave; sin elegir, lo que sugiere `suggestPhotoFormat` según el rubro. Producto sin foto: recuadro del color de la marca con su inicial. |
| RF-75.13 | **Precio:** el mismo del catálogo (`formatPrice`), sin ".00" cuando no hay céntimos. Sin precio o 0: "A consultar". En oferta: precio original tachado y etiqueta según `getOfferBadgeText`; si no hay precio original, solo la etiqueta "Oferta". |
| RF-75.14 | **Precio por mayor** (F42): los niveles bajo el precio, con las mismas condiciones de hoy y el plan efectivo. Si no caben, "Mayor desde S/ X". |
| RF-75.15 | **Tocar un producto abre WhatsApp** con el mensaje de hoy: `Hola, me interesa el producto "X" del catálogo.` El número lo resuelven las funciones de `sellers.ts` según el plan: el principal si está activo; si no, el primer vendedor activo, saludándolo por su nombre. |
| RF-75.16 | **Cierre:** teléfono que abre WhatsApp, QR y link de la tienda, y "Precios y stock al día en nuestra tienda". Con varios vendedores activos, los lista todos (hasta 5), cada uno con su enlace. |
| RF-75.17 | "Catálogo hecho con Dizi" sigue la misma regla del catálogo público (`showDiziBranding`). |
| RF-75.18 | Tildes, eñes y signos se conservan. Emojis y símbolos sin dibujo en la fuente se quitan sin dejar huecos ni cuadros. |
| RF-75.19 | **Personalizar, con vista previa de la portada:** estilo, color, foto de portada, frase (60 letras) y texto de campaña (24 letras; por defecto, mes y año). Si no toca nada, sale bien. |
| RF-75.20 | Las elecciones se recuerdan en ese celular, por tienda. No cambian el catálogo público ni los datos de la tienda. |
| RF-75.21 | Al terminar ofrece **"Compartir"** (manda el archivo a WhatsApp) y **"Descargar"**. Si el navegador no puede compartir archivos, solo "Descargar". |
| RF-75.22 | Muestra el avance ("12 de 251 fotos") y se puede cancelar. Cerrar la ventana cancela. |
| RF-75.23 | **Si faltan fotos por mala conexión, lo dice** antes de entregar: "No cargaron 3 fotos", con "Reintentar" y "Crear igual". Nunca entrega un PDF incompleto sin avisar. |
| RF-75.24 | Nombre del archivo: `catalogo-<slug>-<AAAA-MM>.pdf`. |
| RF-75.25 | **Ninguna página queda con un solo producto pequeño:** si en una página de cuadrícula hay un único producto, se dibuja como página grande con el nombre de su categoría. |

## 4. Requisitos no funcionales
- **RNF-75.1 Nada más cambia:** catálogo público, Bio, carrito, pedidos, imágenes para estados y resto del panel quedan idénticos.
- **RNF-75.2 Peso:** 26 productos ≤ 1,5 MB; 100 ≤ 4 MB; 251 ≤ 8 MB.
- **RNF-75.3 Tiempo**, CPU 4× más lenta y Fast 4G simulado: 26 productos ≤ 15 s; 251 ≤ 90 s. La pantalla no se congela.
- **RNF-75.4 Memoria:** con 251 productos no se cierra la pestaña. Cada foto se libera apenas se usa.
- **RNF-75.5 Carga:** fuentes, jsPDF y estilos se descargan solo al crear el PDF. El inicio del panel y el catálogo público no pesan más que hoy.
- **RNF-75.6 El archivo es válido:** ninguna instrucción inválida; abre en Chrome, Adobe y el visor de Android.
- **RNF-75.7 Consumo:** las fotos salen del CDN, con Supabase de respaldo. Cambia RF5 de `ARQUITECTURA-CDN-FOTOS.md`, que hoy dice que el PDF usa Supabase directo.
- **RNF-75.8 Una regla, un lugar:** precio, descuento, por mayor, vendedores, teléfono, formato de foto, plan y marca Dizi usan las funciones que ya existen.
- **RNF-75.9 Base de datos:** la primera versión no la cambia.
- **RNF-75.10** Celular primero: 360×640 a 412×915. Botones de 44 px o más. Se puede usar con teclado y lector de pantalla.

## 5. Escenarios (cada uno es una prueba con su número)
**Contenido**
- E1. Dado 1 producto, cuando creo el PDF, entonces salen portada, 1 página grande y cierre.
- E2. 5 productos en 1 categoría → sin índice y sin páginas vacías.
- E3. 6 productos en 5 categorías → el nombre de cada categoría va sobre el producto.
- E4. 12 productos → composición de "pocos"; 13 → composición de "muchos".
- E5. 13 productos en 2 categorías → sin índice; en 3 → con índice.
- E6. 32 productos en 20 categorías → cada una de las 20 enlaza a la página donde está su título.
- E7. Cada "Ver categorías" lleva a la primera página del índice.
- E8. Una categoría de 9 productos → el título se repite con "sigue" y nunca queda solo al final.
- E9. Categoría vacía, producto oculto y producto de ejemplo → no aparecen.
- E10. Producto con categoría borrada → "Otros productos", al final.
- E11. El orden es igual al del catálogo público con los mismos datos.
**Textos**
- E12. "Paño añejo ¿sí?" se lee igual al extraer el texto del PDF.
- E13. Tienda "Ño Ñañitas 🌸 del Perú" → sin cuadros ni espacios dobles.
- E14. Producto de 76 letras y tienda de 36 → nada se encima ni sale de la página, en los 5 estilos.
- E15. Una sola palabra de 30 letras → baja de tamaño, no se corta a la mitad.
**Precios**
- E16. S/ 49.00 → "S/ 49"; S/ 49.90 → "S/ 49.90"; 1200 → "S/ 1,200".
- E17. Sin precio y precio 0 → "A consultar".
- E18. Oferta con y sin precio original; `showDiscountPct` encendido y apagado; descuento menor a 5 %.
- E19. Con y sin precio por mayor.
**Contacto**
- E20. El enlace de cada producto lleva el número y el nombre correctos, con `&`, `#`, comillas y eñes.
- E21. Principal apagado y 1 extra activo → todos los enlaces van al extra.
- E22. 3 vendedores activos en Pro → el cierre lista los 3. La misma tienda en Emprendedor → solo el principal.
- E23. El QR se lee con `jsQR` y lleva a la tienda correcta.
- E24. Marca Dizi apagada → no aparece en ninguna página; encendida → aparece en el cierre.
**Fotos**
- E25. Formatos cuadrado, vertical, completo y sin elegir → sin estirar.
- E26. Producto sin foto y tienda sin ninguna foto → todo se ve terminado.
- E27. El CDN falla → usa Supabase. Fallan los dos en 3 productos → aviso con el número exacto; "Reintentar" pide solo esas 3; "Crear igual" termina.
- E28. Producto sin `_c900` → usa la original reducida.
**Color**
- E29. Blanco, negro, amarillo claro y `#ff0000` → todo el texto a 4,5:1 o más, en los 5 estilos.
- E30. Color vacío o inválido → usa el de respaldo.
**Uso**
- E31. Sugiere el estilo según cada rubro de RF-75.3, incluidos los 4 antiguos y vacío.
- E32. Cambio estilo, color, foto, frase y campaña → la vista previa y el PDF muestran lo mismo; al volver, siguen elegidos.
- E33. Sin `localStorage` → todo funciona, solo no recuerda.
- E34. "Compartir" recibe un archivo `.pdf` con el nombre correcto. Sin soporte → solo "Descargar".
- E35. Cancelo a la mitad o cierro → se detienen las descargas y no baja ningún archivo.
- E36. Doble toque en "Crear PDF" → un solo archivo.
- E37. 0 productos → botón desactivado con su aviso, en Inicio y también en Diseño (hoy Diseño abre la ventana igual).
- E38. Semilla o plan vencido con más de 3 días de gracia → el aviso que hoy tiene cada pantalla (en Diseño, "Desbloquear").
- E39. En planes de pago funciona igual desde Inicio y desde Diseño.
**Rendimiento y archivo**
- E40. 26, 100 y 251 productos → cumple RNF-75.2 a RNF-75.4.
- E41. Ningún PDF de prueba contiene colores de 8 cifras ni instrucciones desconocidas.
- E42. Al abrir Inicio, Diseño y un catálogo público no se descarga jsPDF ni las fuentes del PDF.

**Agregados tras el Paso 0**
- E43. Emprendedor con 150 productos visibles → el PDF trae los mismos 100 que el catálogo público.
- E44. Pro vencido hace más de 3 días con por mayor y vendedores extra → `datos.ts` no entrega ninguno de los dos.
- E45. Principal apagado y 2 extras activos → los productos van al primer extra, nunca al número apagado; el cierre lista los dos.
- E46. 13 productos en 1 categoría → el último no queda solo y pequeño: sale en página grande.
- E47. Foto en otra dirección (Unsplash, `dizi.idenza.site`) → se usa si carga; si no, cuenta como foto que falta. Foto vacía → recuadro con inicial, sin contarla como falla.

## 6. Fuera de la primera versión
A4 para imprimir · estilos Carta y Noche · elegir qué productos o categorías incluir · mostrar tallas y variantes · guardar la personalización en la base · PDF desde el catálogo público · medir cuántos PDF se crean (necesita migración, ver `diseno.md` §9).

## 7. Decisiones de Jack
| Tema | Estado |
|---|---|
| 5 estilos de salida | ✅ 23 dic |
| Sin A4 por ahora | ✅ propuesto por Claude, sin objeción |
| Quitar los 5 temas viejos | Propuesto: sí, los nuevos los reemplazan |
| Respetar el interruptor de marca Dizi (hoy el PDF la pone siempre) | Propuesto: sí, para que sea igual que el catálogo |
| Medir el uso | Abierta: pide un cambio pequeño en la base |
