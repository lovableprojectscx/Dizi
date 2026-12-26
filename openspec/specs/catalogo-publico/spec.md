# Spec: Catálogo Público

## Propósito
Exponer el catálogo de cada comercio en una URL pública propia, sin autenticación, renderizando productos, categorías y la identidad visual configurada con soporte para navegación directa por categoría, modo resultados, imágenes en alta definición HD, visualización de porcentaje de descuento en ofertas y escalas de precios por volumen. Cubre RF-01, RF-03, RF-35, RF-36, RF-37, RF-38, RF-40 y RF-42.

## Requisitos

### Requisito: Publicación por slug (RF-01)
El sistema DEBE servir el catálogo en `/t/:slug` para tiendas publicadas (`is_published = true`), mostrando productos activos, categorías, logo y paleta de colores.

#### Escenario: Acceso exitoso
- **Dado** que la tienda "pasteleria-diana" existe y está publicada
- **Cuando** un visitante accede a `/t/pasteleria-diana`
- **Entonces** se muestran los productos activos, categorías, logo y colores configurados.

#### Escenario: Catálogo despublicado
- **Dado** que la tienda tiene `is_published = false`
- **Cuando** un visitante accede a su URL pública
- **Entonces** se muestra 404 o el mensaje "catálogo temporalmente desactivo".

### Requisito: Formateo de precios en soles (RF-03)
Todo precio DEBE mostrarse con prefijo `S/` y dos decimales; sin precio definido DEBE mostrarse "A consultar".

#### Escenario: Precio con decimales
- **Dado** un producto con precio `15.5`
- **Cuando** se renderiza su tarjeta
- **Entonces** el precio se muestra como "S/ 15.50".

#### Escenario: Producto sin precio
- **Dado** un producto con precio `null`, `undefined` o `0`
- **Cuando** se despliega en el catálogo
- **Entonces** la tarjeta muestra "A consultar".

### Requisito: Navegación y Enlace Directo por Categoría (RF-35, RF-36)
El sistema DEBE soportar enlaces amigables por categoría en la ruta `/t/:slug/<categoria>`, normalizando el nombre a slug sin diacríticos ni emojis mediante `category-link.ts`. Asimismo, DEBE mantener compatibilidad retroactiva con el parámetro query `?c=<categoria>`, resolviendo la categoría activa sin recargas y actualizando la meta-etiqueta OpenGraph (`api/seo.ts`).

#### Escenario: Acceso directo por ruta limpia de categoría
- **Dado** que la tienda `jhoselynperu` tiene la categoría "Polos Algodón"
- **Cuando** un comprador entra directamente a la URL `/t/jhoselynperu/polos-algodon`
- **Entonces** el catálogo activa y filtra automáticamente dicha categoría sin pantalla en blanco.

#### Escenario: Compatibilidad con query param legacy
- **Dado** un enlace compartido con formato `/t/catalogo?c=flores-follajes`
- **Cuando** el usuario ingresa al catálogo
- **Entonces** el sistema resuelve la categoría correspondiente y filtra sus productos.

### Requisito: Modo Resultados al Filtrar (RF-37)
Al realizar una búsqueda (`searchQuery`), seleccionar una categoría (`activeCat !== "all"`) o aplicar un recorte activo de rango de precio (`activePriceFilter !== null`), el catálogo público en sus diseños DEBE ocultar el carrusel de banners y la sección de productos destacados, mostrando en su lugar la barra de resultados con el conteo de coincidencias reales y chips independientes para limpiar cada filtro. En caso de no existir resultados tras finalizar cualquier carga en servidor, DEBE desplegar el estado vacío con botón "Ver todo" y botón de contacto por WhatsApp.

#### Escenario: Activación del modo resultados
- **Dado** un catálogo con carrusel de banners y productos destacados visibles
- **Cuando** el visitante busca un producto, hace clic en una categoría o ajusta el filtro de precio dentro del universo total
- **Entonces** la portada y los destacados se ocultan para destacar de forma inmediata los productos resultantes.

### Requisito: Filtro por Rango de Precios (RF-FP)
Cuando `stores.price_filter_enabled = true` y existen al menos dos precios filtrables distintos (`bounds.min < bounds.max`), el catálogo público DEBE ofrecer un control dual Min–Max (`Desde S/ min — Hasta S/ max`) con área táctil mínima de `44×44 px` (`RNF-03`) y contraste adaptativo al tema de la tienda:
- **Apagado (`price_filter_enabled = false`):** NO debe renderizar el bloque "Rango de precio" en PC ni botones o deslizadores de precio adicionales en móvil (0 px de alteración visual).
- **Escritorio (`>= md`) y móvil:** En escritorio se muestra dentro del `<aside>` lateral izquierdo bajo Categorías; en móvil (y vistas `isMockup`) se accede desde el Drawer mediante el botón "Filtros" ubicado en el header/barra de cada diseño (y en `bite`, dentro de la fila del título `Categorías` para conservar su buscador full-width sin chocar con el botón flotante de WhatsApp) únicamente cuando `hasPriceFilter === true`.
- **Variaciones y "A consultar":** Al existir un rango activo (`min > bounds.min` o `max < bounds.max`), los productos "A consultar" (precio `<= 0` o nulo sin variaciones positivas) DEBEN quedar ocultos, y los productos con variaciones coinciden si su precio base positivo o alguna variación positiva pertenece a `[min, max]`. Al regresar ambos extremos a `[bounds.min, bounds.max]`, el rango se normaliza a `null` (`isNarrowing = false`), restaurando portada y productos "A consultar".
- **Catálogos grandes (> 36 ítems):** `get_public_store` entrega `price_bounds` reales sobre el catálogo completo acotado al límite efectivo del plan, y al filtrar se consulta en servidor `get_public_store_products` con `p_min_price` y `p_max_price` (con degradación transparente a paginación de 5 argumentos ante error `PGRST202`/`42883` previo a migración).
- **Barra de resultados y conteo combinado:** Con categoría + rango de precio simultáneos, la barra refleja las coincidencias reales de la intersección y muestra el chip unificado `"S/ min – S/ max"`.

#### Escenario: Preservar UX/UI con interruptor apagado
- **Dado** una tienda con `price_filter_enabled = false`
- **Cuando** se abre `/t/:slug` en móvil (`375 px`) o escritorio (`1280 px`)
- **Entonces** no aparece la sección de precio en el Drawer ni en el sidebar `<aside>`, ni se añaden botones en `bite`.

#### Escenario: Filtro dual en escritorio y móvil con retorno a estado neutro
- **Dado** una tienda con `price_filter_enabled = true` y productos desde `S/ 20` hasta `S/ 150`
- **Cuando** el usuario restringe mínimo o máximo y luego devuelve ambos controles a `20` y `150`
- **Entonces** primero activa el modo resultados con chip `"S/ min – S/ max"` y, al restaurar los extremos, reaparecen la portada y los productos "A consultar".

### Requisito: Imágenes en Alta Calidad y Miniaturas Duales (RF-38)
El procesamiento de imágenes en cliente Canvas (`src/lib/image-utils.ts`) DEBE aplicar los siguientes presets (`IMAGE_PRESETS`):
- **Producto HD:** Dimensión máxima 1600 px, calidad WebP 0.80.
- **Miniatura de cuadrícula:** Dimensión máxima 600 px, calidad WebP 0.78 (`_thumb.webp`).
- **Banner de portada:** Dimensión máxima 1920 px, calidad WebP 0.80.
- **Logo:** Dimensión máxima 512 px, calidad WebP 0.90.
Si la imagen original es menor a la dimensión máxima, no debe agrandarse. Las cuadrículas del catálogo solicitan la miniatura de 600 px (`getThumbnailUrl`), reservando la descarga de 1600 px para el modal de detalle y zoom.

#### Escenario: Descarga optimizada en grilla vs modal
- **Dado** un producto con imagen HD y miniatura complementaria
- **Cuando** el visitante navega por el catálogo
- **Entonces** las tarjetas descargan la miniatura ligera de 600 px (`_thumb.webp`), y solo al abrir el modal de detalle se carga la versión HD de 1600 px.

### Requisito: Módulo de Porcentaje de Descuento en Ofertas (RF-40)
Cuando la tienda active `stores.show_discount_pct = true` en Diseño → Módulos, los productos con `is_on_sale = true` y precio original mayor al precio regular con descuento ≥ 5% DEBEN sustituir la insignia "Oferta" por la insignia dinámica `"-X%"` calculada con `Math.floor(((originalPrice - price) / originalPrice) * 100)`. El modal de detalle DEBE exhibir `"Ahorras S/ X.XX"`. Si el descuento es menor al 5% o el módulo está apagado, se muestra la insignia tradicional "Oferta".

#### Escenario: Insignia de porcentaje y ahorro en detalle
- **Dado** un producto con precio original S/ 50 y precio oferta S/ 35 en una tienda con módulo activo
- **Cuando** se visualiza en el catálogo público
- **Entonces** la tarjeta muestra la insignia "-30%" y el modal de detalle resalta "Ahorras S/ 15.00".

### Requisito: Módulo de Precios por Mayor y Escalas por Volumen (RF-42)
El catálogo público DEBE soportar escalas de precios por volumen (hasta 3 niveles) cuando la tienda active el módulo (`stores.wholesale_enabled = true`) y el plan comercial lo permita (Emprendedor, Pro, Ilimitado).

#### Escenario 1: Apagado = hoy (comportamiento estándar sin alteración)
- **Dado** que la tienda tiene el interruptor de precios por mayor apagado (`wholesale_enabled = false`)
- **Cuando** un comprador consulta productos o añade 3 o más unidades al carrito
- **Entonces** la tarjeta, el modal de detalle, el carrito y el mensaje de WhatsApp son idénticos al catálogo estándar sin mostrar avisos de precio por mayor.

#### Escenario 2: Suma de variaciones (tallas y colores suman juntos)
- **Dado** un producto con precio base S/ 35 y escala mayorista "desde 3 unidades a S/ 28 c/u"
- **Cuando** el cliente añade al carrito 2 unidades en talla M y 1 unidad en talla L (total 3 unidades del mismo producto)
- **Entonces** cada unidad se factura a S/ 28, el subtotal de la línea es S/ 84 y el pie del carrito desglosa un ahorro de S/ 21.

#### Escenario 3: Sugerencia de progreso ("Falta poco")
- **Dado** el mismo producto con escala desde 3 unidades a S/ 28 c/u
- **Cuando** el cliente añade 2 unidades al carrito
- **Entonces** el carrito muestra el aviso "Agrega 1 más y pagas S/ 28 c/u" y calcula el total al precio base regular (S/ 35).

#### Escenario 4: Aplicación del mejor nivel alcanzado
- **Dado** un producto con niveles "desde 3 u. a S/ 28" y "desde 12 u. a S/ 24"
- **Cuando** el carrito alcanza 12 o más unidades acumuladas
- **Entonces** se aplica la tarifa mayorista más beneficiosa (S/ 24 c/u) y se recalcula el ahorro correspondiente.

#### Escenario 5: Oferta contra mayor (gana el menor precio)
- **Dado** un producto con oferta especial vigente de S/ 26 y un nivel mayorista de "desde 3 u. a S/ 28"
- **Cuando** el comprador añade 3 unidades al carrito
- **Entonces** se cobra el precio menor (S/ 26 de la oferta) y no se muestra la etiqueta de precio por mayor aplicado ni se duplican descuentos.

#### Escenario 6: Degradación en Plan Semilla o vencido
- **Dado** una tienda con plan efectivo Semilla o cuya suscripción vencida superó los 3 días de gracia
- **Cuando** los clientes navegan por el catálogo público
- **Entonces** el catálogo ignora completamente las escalas mayoristas guardadas y opera exclusivamente con precios regulares.

#### Escenario 7: Validación de niveles en servidor y panel
- **Dado** un intento de configurar un nivel mayorista con precio unitario mayor o igual al precio regular del producto
- **Cuando** se intenta guardar en el formulario o en la base de datos
- **Entonces** la operación es rechazada con mensaje de error explicativo y el trigger `trg_validate_wholesale_tiers` bloquea el guardado.

#### Escenario 8: Restricción en productos con precios de variación dispares
- **Dado** un producto cuyas variaciones poseen precios distintos entre sí
- **Cuando** la dueña abre la sección de precios por mayor en el panel de productos
- **Entonces** la sección se muestra deshabilitada, explicando que no es posible aplicar precios por mayor en productos con variaciones a distinto precio.

### Requisito: Preservación de Modelo Visual y Carrusel Multi-Banner Responsivo
El servidor DEBE entregar en `get_public_store` el modelo visual elegido por el dueño (`model`) y la lista completa de banners cargados concatenados por `|||` desde la columna `banners` o `banner_image`. El catálogo público DEBE renderizarlos con una relación de aspecto responsiva (`aspect-[16/7]` en móvil y `aspect-[21/7]` en PC) eliminando barras borrosas laterales (`blur-lg`), ofreciendo rotación automática cada 5 segundos y botones/puntos de navegación interactivos.

### Requisito: Caché Nativo de Catálogo y Zero-Egress en SessionStorage
Las rutas públicas `/t/:slug` y `/bio/:slug` DEBEN implementar almacenamiento en `sessionStorage` (`dizi_store_cache_<slug>`, TTL 5 min) y `staleTime: 5min` en el enrutador para eliminar llamadas redundantes en sesión, garantizando 0 bytes de egress en navegación interna o recargas. El Service Worker DEBE interceptar peticiones GET de imágenes y cachearlas con *Stale-While-Revalidate*.

### Requisito: Paginación Inicial Lazy Loading (36 items) y Carga Bajo Demanda por Categoría o Precio
El loader público de `/t/:slug` y el RPC `get_public_store` DEBEN limitar la entrega inicial a los primeros 36 productos de la tienda, entregando además `price_bounds` globales del catálogo permitido. Al seleccionar cualquier categoría específica o aplicar un rango de precio sin tener todos los productos en memoria, el sistema DEBE consultar `get_public_store_products` enviando `p_category_id` o `p_min_price` / `p_max_price` (con fallback a paginación de 5 argumentos si aún falta la migración) y desplegar de inmediato los productos sin pantallas vacías.

### Requisito: Conteo Real de Productos en Categorías de Base de Datos
El RPC `get_public_store` DEBE calcular y entregar en el array `categories` el campo `product_count` real por cada categoría activa desde PostgreSQL, asegurando que la barra lateral y los botones de navegación muestren el número exacto de productos disponibles sin requerir la descarga de todo el catálogo.

### Requisito: Búsqueda Global en Servidor con Debounce
Al ingresar un término de búsqueda de 2 o más caracteres, el catálogo DEBE ejecutar una consulta debounce (300 ms) hacia `get_public_store_products` con `p_search_query` utilizando ILIKE en PostgreSQL.

### Requisito: Diseño Oficial "Perfil" y Etiquetas Extensibles (RF-50.1 a RF-50.10)
Cuando `store.model = 'perfil'`, el catálogo público DEBE renderizar arriba la tarjeta `ProfileHeader` (banner ancho de portada o degradado con `brandColor`, logo cuadrado redondeado superpuesto en la esquina inferior izquierda, nombre y eslogan único) seguida de la grilla de productos:
- **Estándar responsivo de portada (alineado a `PortadaEstandar` / `N1`):** Mantiene `corteBanner = false` (exclusivo de Bloom); en móvil (`< 640px`) y en vista simulada `isMockup` ocupa todo el ancho sin marco exterior (`rounded-none`, `aspect-[5/2]`); en laptop/PC (`sm+`) se alinea con `max-w-7xl` en tarjeta enmarcada (`rounded-3xl`) con proporción estándar `aspect-[3/1]` y tope `max-h-[360px]` acorde con `1200 × 400 px`.
- **Barra flotante por visibilidad real:** La barra superior fija permanece oculta mientras `[data-testid="profile-header"]` intersecta el viewport (`IntersectionObserver`) y se revela únicamente cuando la tarjeta sale completamente de pantalla, exhibiendo la acción principal de WhatsApp y el acceso compacto `Info` (`/bio/:slug`) si `bioLinksEnabled = true`.
- **Integración nativa con Link en Bio:** Si `store.bioLinksEnabled = true`, `ProfileHeader` muestra el botón secundario `Info` hacia `/bio/:slug` junto a `Pedir por WhatsApp` y `Compartir`. Si `store.quickLinks` contiene enlaces sociales/rápidos, renderiza una fila compacta de íconos debajo de las etiquetas.
- **Etiquetas comerciales extensibles y configurables:** La columna `stores.profile_tags` (`jsonb DEFAULT '[]'`) almacena hasta 6 etiquetas activas en orden configurado, combinando presets oficiales (`src/lib/profile-tags.ts`: `delivery`, `recojo`, `envios_provincia`, `yape`, `plin`, `tarjeta`, `contraentrega`, `horario` — cada uno con texto opcional editable de hasta 40 caracteres) y etiquetas personalizadas (`id: "custom"` con texto e ícono curado). Se configuran en `/admin/diseno` únicamente cuando el diseño elegido es `perfil`. Si `profile_tags` está vacío y no existe `locationAddress`, la fila de etiquetas no se renderiza; ninguno de los otros 8 diseños oficiales cambia su presentación.

#### Escenario: Scroll sin solapamiento sobre la tarjeta Perfil
- **Dado** un catálogo con `model = 'perfil'` visible en pantalla (con o sin barra promocional superior)
- **Cuando** el usuario realiza un desplazamiento corto manteniendo visible parte de `ProfileHeader`
- **Entonces** la barra superior fija permanece oculta (`opacity: 0`) y solo se muestra cuando `ProfileHeader` sale completamente del viewport.

#### Escenario: Integración de redes (`quickLinks`), Link en Bio y etiquetas
- **Dado** una tienda con `model = 'perfil'`, `bioLinksEnabled = true`, `quickLinks` con TikTok/Instagram y `profile_tags` con `delivery`, `yape` y `horario`
- **Cuando** se carga `/t/:slug`
- **Entonces** `ProfileHeader` muestra los chips de etiquetas, los íconos de redes enlazados y el botón `Info` hacia `/bio/:slug` sin ocultar `Pedir por WhatsApp`.

#### Escenario: Retrocompatibilidad en tiendas existentes
- **Dado** una tienda en `model = 'perfil'` sin `profile_tags` ni `quickLinks` ni `locationAddress`, o una tienda en cualquiera de los otros 8 diseños
- **Cuando** se renderiza su catálogo público
- **Entonces** no se inventan chips ni redes vacías y los otros 8 diseños conservan intacto su encabezado y diseño.

### Requisito: Contraste Automático y Colores del Logo (F77 · `stores.auto_contrast`)
Cuando `stores.auto_contrast = true` (encendido únicamente al aplicar una opción de F77; nace en `false`), el catálogo público DEBE garantizar legibilidad WCAG AA (≥ 4,5:1 en textos y ≥ 3,0:1 en íconos de botón) sin alterar el color de marca guardado:
- **Regla única de tinta (`--primary-ink`):** calculada contra todas las superficies visibles (fondo, tarjeta, ficha, carrito `#28282b` en oscuro, filtros y tinte `bg-primary/10`). `--price-color`, `--wa-outline-color`, `text-primary` y los textos/íconos en color de marca la usan únicamente con `auto_contrast = true`.
- **Botones y cintillo sobre `--primary`:** usan `--primary-foreground` (incluyendo el cintillo promocional cuando no se definió `promoBarTextColor` ni `promoBarBgColor`).
- **Fondo de tarjeta (`card_bg`):** se pasa al catálogo público únicamente cuando `auto_contrast = true`.
- **Logo visible en modo oscuro:** con `auto_contrast = true` y modo oscuro activo, el logo en la barra superior (`PublicCatalog`) y en `ProfileHeader` lleva fondo blanco redondeado detrás (sin leer píxeles; el caso de logos con letras blancas sobre fondo transparente queda pendiente para la Parte 2).
- **Motor y lector (`logo-colors.ts` / `logo-image-reader.ts`, solo panel admin):** doble compuerta cromática (vivos/oscuros + pasteles), color principal por encima de adornos pequeños, exclusión de fondos crema/beige/papel en bordes salvo si todo el logo es ese pastel (`milance`), sin `warningKind` ni `recommended`, 3 opciones (`claro`, `suave`, `oscuro`), función única `buildLogoThemePatch` de 7 campos, y resultado explícito `"ok" | "monochrome" | "error"` usando `fetch(..., { mode: "cors", cache: "no-store" })` para URLs remotas.
- **Retrocompatibilidad estricta:** con `auto_contrast = false`, `null` o ausente, los 17 diseños (claro y oscuro), la ficha y el carrito mantienen 0 cambios visuales frente a `master`.

## Trazabilidad
Casos de prueba: CP-01 a CP-04, CP-14, SW-01 a SW-04, E2E-LL-01 a E2E-LL-08, F50v2, F50.1, Filtro de Precios (E1–E7), F77 Parte 1 · Vitest: `category-lazy-loading.test.ts`, `lazy-load-egress.test.ts`, `category-link.test.ts`, `discount.test.ts`, `wholesale.test.ts`, `image-utils.test.ts`, `profile-tags.test.ts`, `price-filter.test.ts`, `f50v2-diseno-perfil.test.tsx`, `ProfileHeader.test.tsx`, `f77-logo-colors.test.ts`, `f77-auto-contrast.test.tsx` · Playwright: `tests/e2e/filtro-precios.spec.ts`, `tests/e2e/f77-p1-motor.spec.ts`, `tests/e2e/f77-auditoria-contraste.spec.ts`, `tests/e2e/f77-nada-cambia.spec.ts` · Código: `src/routes/t.$slug.{-$categoria}.tsx`, `src/routes/bio.$slug.tsx`, `src/lib/category-link.ts`, `src/lib/image-utils.ts`, `src/lib/discount.ts`, `src/lib/wholesale.ts`, `src/lib/profile-tags.ts`, `src/lib/price-filter.ts`, `src/lib/auto-contrast.ts`, `src/lib/logo-colors.ts`, `src/lib/logo-image-reader.ts`, `src/components/public/PublicCatalog.tsx`, `src/components/public/ProfileHeader.tsx`, `src/components/public/WholesaleHint.tsx`, `src/components/public/WholesaleTable.tsx`, `src/components/public/WholesaleProgress.tsx`, RPC `get_public_store`, `get_public_store_products`.
