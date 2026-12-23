# F75 · Diseño técnico
**Revisado contra `master` `a024172` y con el Paso 0 (23 dic).** Las decisiones de §10 y §11 mandan sobre las secciones anteriores.

## 1. Qué hay hoy
- `src/components/public/CatalogPdfExport.tsx` (1457 líneas): temas, descarga de fotos, dibujo y ventana, todo junto. Exporta `CatalogPdfExportButton`, `generateCatalogPdf` y `urlToBase64`.
- Se abre desde `ShareStoreCard.tsx:45, :562` (Inicio, variante `compact`) y `DisenoUnificadoPage.tsx:63, :2003` (Diseño, variante `admin`). `ShareCatalogCard.tsx:219` también lo usa, pero no se encontró quién importa ese componente: confirmar.
- El panel recibe todos los productos con la tienda (`store.ts`, `fetchData`: `products!products_store_id_fkey(*)`), y los guarda en `localStorage`. Confirmar que no hay tope de filas para 251 y qué orden traen.
- `jspdf ^4.2.1`, `qrcode ^1.5.4` y `jsqr` ya están en `package.json`. jsPDF va en `vendor-pdf` y no se precarga (`vite.config.ts`).
- DIZI ya comparte archivos y dibuja imágenes: `src/lib/share-image/` y `ShareImageDialog.tsx:455-500`. Reusar su manera de compartir y su respaldo CDN → Supabase (`toSupabaseUrl`). No tocar esos archivos salvo que el Paso 0 proponga mover una función pura a un lugar común, sin cambiar su comportamiento.

**Pruebas que ya existen y deben seguir pasando:** `CatalogPdfExport.test.ts` (se reescribe junto con el módulo), `f55-1-share-store-card.test.tsx`, `f67-p3a.test.tsx` y `tests/e2e/f67-p3a.spec.ts:355-445`. Esta última exige `btn-pdf`, `pdf-zero-products-notice`, `pdf-modal-counts` con "15 productos · 1 categoría" y `pdf-generate-btn` visible sin bajar.

## 2. Piezas nuevas
| Archivo | Responsabilidad | ¿Pura? |
|---|---|---|
| `src/lib/pdf-catalogo/tipos.ts` | Tipos: `DatosPdf`, `OpcionesPdf`, `EstiloPdf`, `Bloque` | sí |
| `src/lib/pdf-catalogo/datos.ts` | De `Store` a `DatosPdf`: filtra, ordena, agrupa, arma precio, oferta, por mayor, enlaces, vendedores, frase y marca Dizi. **Aquí están las reglas; los estilos no deciden nada de negocio.** | sí |
| `src/lib/pdf-catalogo/color.ts` | Contraste, mezcla, `legible(color, fondo)`. Solo entrega hexadecimales de 6 cifras | sí |
| `src/lib/pdf-catalogo/paginar.ts` | Decide páginas: "pocos", "muchos", índice, "sigue", tarjeta ancha. Recibe las alturas del estilo y devuelve una lista de páginas | sí |
| `src/lib/pdf-catalogo/texto.ts` | Limpiar emojis, partir líneas, ajustar tamaño | sí (recibe el medidor) |
| `src/lib/pdf-catalogo/fuentes.ts` | Descargar y registrar solo las fuentes del estilo elegido | no |
| `src/lib/pdf-catalogo/fotos.ts` | Descargar con cola de 4, recortar en canvas, reintentar, cancelar, liberar | no |
| `src/lib/pdf-catalogo/lienzo.ts` | Envoltura de jsPDF: texto, foto recortada en rectángulo, arco o círculo, giro, sticker, botón, enlaces | no |
| `src/lib/pdf-catalogo/estilos/{revista,arco,bloques,postal,vitrina}.ts` | Dibujo de portada, páginas, índice y cierre | no |
| `src/lib/pdf-catalogo/index.ts` | `crearCatalogoPdf(store, opciones, { signal, onAvance })` → `{ blob, nombre, paginas, fotosFallidas }`. **No descarga: devuelve el archivo.** | no |
| `src/lib/pdf-catalogo/preferencias.ts` | Leer y guardar en `localStorage` (`dizi_pdf_<storeId>`), con validación | sí |
| `src/components/admin/PdfCatalogoDialog.tsx` | Ventana: estilo, vista previa, personalizar, avance, resultado | — |
| `src/components/public/CatalogPdfExport.tsx` | Queda solo el botón, con sus 3 variantes y `data-testid`, que abre la ventana nueva | — |

## 3. Medidas y aspecto
Mandan los programas de `prototipos/`, que generaron las muestras. Coordenadas en puntos, origen arriba a la izquierda.
- Revista y Vitrina: `ref-vitrina-revista.cjs`. Arco, Bloques y Postal con pocos productos: `ref-arco-bloques-postal.cjs`. Con muchos: `ref-muchos-productos.cjs`. Funciones comunes: `lib.cjs`.
- **No se copian tal cual:** usan `sharp` y archivos locales, tienen datos inventados (número, frases, "Desliza para ver", "Hecho hoy") y no cubren todos los casos.
- Diferencias que mandan sobre el prototipo: "A consultar" en todas partes, precios sin ".00", mensaje de WhatsApp de hoy, portada sin banner, "Pedir" con contraste 4,5:1 y todo lo de `propuesta.md`.

**Alturas para paginar (pt):**
| Estilo | Inicio | Título | Fila de 2 | Tarjeta ancha | Índice por página |
|---|---|---|---|---|---|
| Revista | 26 | 43 | según formato | 150 | 10 |
| Arco | 20 | 46 | 240 | 158 | 12 |
| Bloques | 0 | 50 | 246 | 150 | 10 |
| Postal | 14 | 50 | 240 | 156 | 12 |
| Vitrina | 16 | 46 | 234 | 134 | 10 |
Límite inferior: 602 a 604. Pie: los últimos 36.

## 4. Fuentes
`prototipos/fuentes-pdf.zip`: 11 archivos TTF recortados a letras latinas, de 22 a 59 KB cada uno. Playfair Display (`serif`), DM Sans (`sans`, `sansb`), Outfit (`outfitm`, `outfitb`), Italiana, Jost (`jost`, `jostb`), Anton, Pacifico y Caveat.
- El Paso 0 confirma la licencia de cada familia (se espera SIL OFL) en su fuente oficial, y si el recorte obliga a cambiar el nombre o a incluir el texto de la licencia.
- Van en `public/fonts/pdf/`, con caché en `public/_headers`. Si una fuente no carga, la respuesta puede ser el `index.html` de la SPA con código 200: validar los primeros bytes. Si falla, usar Helvetica **conservando tildes y eñes** y seguir.

## 5. Fotos
1. Direcciones, en orden: `getCardImageUrl(image, cardImageExt)` → `getCardImageFallbackCandidates(...)`. Para la portada, la original si la tarjeta mide menos de lo necesario.
2. `fetch` con señal de cancelación, 15 s por intento y 1 reintento por dirección. Cola de 4 a la vez.
3. Recorte en canvas a 2,5 veces el tamaño en la página (tope 1000 px), JPEG 0,78. Cuadrícula: unos 400 px.
4. Una foto repetida se descarga una vez y se incrusta una vez (alias de jsPDF).
5. Cerrar `ImageBitmap`, vaciar el canvas y soltar la memoria antes de la siguiente tanda.
6. Las que fallan se devuelven en `fotosFallidas`; la ventana decide (RF-75.23).

## 6. Reglas de jsPDF
- Prohibidos los colores de 8 cifras. Transparencia: mezclar el color, o `GState` dentro de `saveGraphicsState` / `restoreGraphicsState`.
- Texto con fuentes TTF registradas. Nunca `safe()`.
- Enlaces con `encodeURIComponent` a través de `buildWaUrl`.
- El índice se dibuja al final, sobre páginas ya reservadas, con `setPage`.

## 7. Ventana
Celular: hoja desde abajo, hasta 92dvh. Orden: conteos → vista previa grande de la portada → fila de 5 estilos con miniatura (la sugerida dice "Recomendado para tu rubro") → "Personalizar" plegado (color, foto, frase, campaña) → botón fijo abajo.
- **Vista previa:** la portada real hecha con el mismo código. Opción A: crear el PDF de solo la portada y mostrarlo como imagen. Opción B: que `lienzo.ts` pueda dibujar también en canvas. El Paso 0 recomienda una, midiendo peso y tiempo. No se acepta una imitación en HTML que se vea distinta al PDF.
- Estados: elegir → creando (avance y cancelar) → faltan fotos → listo (Compartir y Descargar) → error con reintento.
- "Compartir" necesita un toque de la persona después de crear el archivo: por eso son dos pasos.
- Navegadores internos de Instagram, Facebook y TikTok pueden no descargar: el Paso 0 dice qué pasa y qué aviso dar.

## 8. Riesgos
| Riesgo | Qué hacer |
|---|---|
| Celular modesto con 251 productos | Medir primero (Paso 0). Si no alcanza: fotos más chicas en la cuadrícula |
| Bunny sin permiso CORS | Hoy las imágenes para estados ya caen a Supabase. Medir cuántas fotos caen. **Resuelto:** Bunny ya permite leerlas (F46); Supabase queda de respaldo |
| Cambia lo que ya usan las tiendas de pago | Mismo botón en el mismo lugar; capturas antes y después |
| `store.products` viejo por caché | Usar los datos en memoria, como hoy |
| Archivos tocados a la vez por otra rama | No mezclar con F70-B ni con cambios de `ShareStoreCard` o `DisenoUnificadoPage` |
| Vuelta atrás | Cada parte es un PR que se puede revertir solo. La parte 1 no cambia nada visible |

## 9. Hallazgo aparte (no se arregla aquí)
En producción, `share_events.style` solo acepta `etiqueta, editorial, marco-color, oferta, catalogo`. El código tiene además el estilo `navidad` (`share-image/types.ts:6`): sus registros de uso serían rechazados. No afecta a la clienta, solo a las métricas. Medir el PDF necesitaría ampliar esa misma lista: conviene hacerlo todo en una migración pequeña, con OK de Jack.

## 10. Decisiones de Claude tras el Paso 0 (23 dic)
Comprobadas en `a024172` y en producción.

| Tema | Decisión |
|---|---|
| Vista previa | **Opción B:** `Lienzo` es una interfaz con dos versiones, `lienzo-pdf.ts` y `lienzo-canvas.ts`. Los estilos solo hablan con la interfaz. La portada en canvas usa los mismos TTF |
| Reintentar | `crearCatalogoPdf(store, opciones, { signal, onAvance, fotos })`. `fotos` es un `Map` que vive mientras la ventana está abierta; al reintentar solo se piden las que faltan |
| Plan | `datos.ts` empieza con `plan: getEffectivePlan(store)` y pasa esa copia a `wholesale.ts` |
| Vendedores | `resolvePublicStoreSellers(store)` → `resolveActiveSellers({ ...store, ...resultado })` → el primero de la lista recibe los pedidos. `buildSellerMessage` si no es el principal. **No usar `resolveWhatsAppDispatch`:** con dos o más activos devuelve el número principal aunque esté apagado |
| Precio | Función propia en `datos.ts`: `formatPrice(n)` y quitar `.00` del final. No se toca `whatsapp.ts` |
| Orden | Producción tiene 0 productos con `sort_order` vacío: el orden del panel y el del catálogo coinciden. No se cambia `store.ts` |
| Tope de filas | La tienda más grande tiene 275 productos contando ocultos. En los roles de la base no hay un límite propio; el de la API no se pudo leer desde SQL (Supabase trae 1000 por defecto). Hoy sobra margen |
| Respaldo de fotos | `getCardImageFallbackCandidates` no incluye Supabase: pasar la lista por `cleanImageCandidates` y quitar `NO_IMAGE_PLACEHOLDER` |
| Fotos de otros sitios | 45 visibles: 35 de `dizi.idenza.site` y 10 de Unsplash, Picsum y TheMealDB. Mismo camino que las demás; si no se pueden leer, cuentan como fotos que faltan |
| Fuentes | Italiana **y también Playfair Display** tienen nombre reservado. `fuentes-pdf.zip` ya trae los 11 archivos renombrados por dentro y `OFL.txt` con las 8 licencias |
| Revisión del PDF | `pdfjs-dist` (Apache-2.0) y `@hyzyla/pdfium` (MIT). `mupdf` no: es AGPL |
| `ShareCatalogCard.tsx` | Código sin uso. No se borra aquí |
| Navegador interno | Aviso de Instagram, Facebook y TikTok solo si no se puede compartir **y** la dirección del navegador lo identifica (Parte 3) |

**Punto del Paso 0 que no procede:** "Kit de spa en casa" de Arco no se encima con nada; se ve en la lámina. Sí son ciertos el "A consultar" apretado en el sticker de Postal y el precio tachado de Bloques pegado al nombre: se corrigen en la Parte 2.

**Agregado tras revisar la Parte 1 (23 dic), vale para los 5 estilos**
- **Color:** si el blanco llega a 3,5:1 sobre el color de marca, texto blanco y superficie oscurecida lo mínimo hasta 4,6:1; si no, texto `#161211` y superficie intacta. Los adornos nunca acercan el fondo al color del texto. Ver `muestras/colores-antes-y-despues.png`.
- **Texto:** NFC, todas las letras latinas de la fuente y NFKC para letras decorativas. El mensaje de WhatsApp lleva el nombre original.
- **Teléfono de un vendedor:** código del país del vendedor, no de la tienda.
- **Fotos:** el límite de tiempo y la cancelación cubren toda la descarga; pedidos simultáneos de la misma foto comparten una descarga; logo y portada también cuentan como fotos que faltan.

## 11. Vitrina: casos que faltaban
Aspecto en `muestras/vitrina-casos-especiales.png`, medidas en `prototipos/ref-vitrina-casos-especiales.cjs`.
- **Hasta 12 productos:** se alternan página grande y página de tres. Turno impar o último producto → grande; turno par con 3 o más por poner → de tres; con 2 → de dos. Ejemplos: 5 = 1+3+1; 6 = 1+3+1+1; 12 = 1+3+1+3+1+3.
- **Por mayor:** página grande, etiqueta "Por mayor: 3+ S/ 82 · 12+ S/ 75" sobre el precio. Con título de categoría en la misma página, la foto baja 26 pt y no va la descripción. Página de tres y tarjetas: una línea de 10,5 pt; en la de tres el nombre usa 2 líneas como máximo.
- **Altura de la cuadrícula:** la fila mide 15 pt más si alguna de sus dos tarjetas tiene por mayor. `paginar.ts` recibe la altura **por fila**, no una sola para todo.
- **Oferta:** "-25%" u "Oferta" arriba a la izquierda de la foto, según `getOfferBadgeText`.
- **Cierre con 1 vendedor:** botón grande y QR al centro. **Con 2 a 5:** un botón de 46 pt por vendedor con nombre y número, cada uno abre su WhatsApp; el QR pasa abajo a la izquierda, con el texto al lado. El bloque se centra según cuántos haya. Un nombre largo se corta con "…", el número nunca.
- **Portada con pocas fotos:** Vitrina usa una sola. Sin logo, el círculo lleva la inicial.

## 12. Revista, Arco, Bloques y Postal: casos que faltaban (23 dic)
Aspecto en `muestras/4-estilos-casos-especiales.png`; medidas en `prototipos/ref-revista-casos-especiales.cjs` y `prototipos/ref-arco-bloques-postal-casos-especiales.cjs`. Si chocan con los prototipos anteriores, mandan estos.

**Hasta 12 productos.** Se alternan página grande (G) y página de grupo:
| Estilo | Grupo | Si no alcanza | Ejemplos |
|---|---|---|---|
| Revista | 2 en zigzag | grande | 5 = G2G1 · 6 = G2G2 · 12 = G2G2G2G2 |
| Bloques | 3 en franjas | grande | 5 = G3G · 7 = G3GGG · 12 = G3G3G3 |
| Arco y Postal | 4, o 3 (fila de 2 y tarjeta ancha) | grande | 4 = G3 · 5 = G4 · 7 = G4GG · 12 = G4G4GG |

Con una sola categoría, la primera página de grupo de Arco y Postal lleva su nombre arriba. Con varias, cada producto lleva el nombre de la suya. Las páginas grandes seguidas alternan lado y fondo.

**Por mayor.** Página grande: "Por mayor: 3+ S/ 68 · 12+ S/ 60", en etiqueta blanca en Arco y Postal, y en texto en Revista y Bloques. Grupo, cuadrícula y tarjeta ancha: una línea de 11 pt bajo el precio (bajo el nombre en Bloques y Postal). La fila mide 15 pt más si una de sus tarjetas lo tiene.

**Oferta.** Arco: etiqueta blanca con borde, centrada en la base del arco. Bloques: recuadro amarillo en la esquina de la foto. Postal: cinta amarilla girada en la esquina contraria al precio. Revista: recuadro del color de la marca.

**"A consultar".** Postal: cinta alargada, no el sticker redondo, porque no cabe. Bloques: dentro del bloque de precio.

**Precio anterior en Bloques:** dentro del bloque de precio, a la derecha del actual. Nunca debajo.

**Confeti de Postal:** nunca detrás de un texto.

**Portada de Postal:** 3 fotos o más, tres polaroids; 2 fotos, dos; 1 foto, una grande; ninguna, una polaroid con la inicial. Las fotos son de productos distintos, empezando por la portada elegida. Arco, Bloques y Revista sin foto: la misma forma en un tono suave de la marca con la inicial.

**Cierre con 2 a 5 vendedores:** como en Vitrina, con la forma, las letras y el título de cada estilo. "Catálogo hecho con Dizi" va en los 5 cuando corresponde, aunque en algunas láminas no se vea.

**Categoría larga:** se corta con "…" dentro de su columna; nunca pisa la foto.

## 13. Ventana (23 dic)
Orden, textos y estados en `muestras/ventana-pdf.png`; comportamiento en `ENCARGO-Antigravity-F75-P3-Ventana.md` §2.
- Los conteos salen de `construirDatosPdf`: lo que dice la ventana es lo que trae el PDF.
- La fila de estilos usa las portadas reales de la tienda, no dibujos genéricos.
- Las fotos siempre respetan `photoFormat`; en vertical se ajustan desde arriba, también en Postal y en los índices. La portada de Revista siempre llena la página.
- Los textos con espacio entre letras se miden con ese espacio.
