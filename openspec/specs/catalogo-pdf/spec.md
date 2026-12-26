# Spec: Catálogo en PDF (F75)

## Propósito
Permitir a las tiendas en planes de pago (Emprendedor, Catálogo Pro e Ilimitado) crear y compartir un catálogo digital en PDF pensado para verse y leerse en celular (`360×640 pt`), con 5 estilos modernos (**Revista, Arco, Bloques, Postal y Vitrina**), el color de marca de la tienda con contraste WCAG AA (≥ 4,5:1), fotos reales sin recortes forzados ni estiramientos, índice interactivo con fotos, enlaces directos a WhatsApp y manejo transparente de fotos que fallan al cargar. Reemplaza los 5 temas A4 anteriores y cubre RF-21, F19, F39/F39b, F40, RF-42.8 y F75.

## Requisitos

### Requisito: Formato celular y 5 estilos (RF-75.1 a RF-75.3)
El sistema DEBE generar un PDF vertical de `360×640 pt` (letra mínima `10,5 pt`, `11 pt` en elementos tocables) eligiendo entre 5 estilos: **Revista**, **Arco**, **Bloques**, **Postal** y **Vitrina**. El diálogo DEBE sugerir un estilo según el rubro de la tienda (incluyendo rubros históricos `tecnologia`, `cosmetica`, `accesorios`, `hamburgueseria`), permitiendo elegir cualquiera de los 5.

#### Escenario: Estilo sugerido por rubro
- **Dado** una tienda con rubro `ropa`, `tech`, `floreria`, `pasteleria` o `comida`
- **Cuando** abre el diálogo de Catálogo en PDF (`PdfCatalogoDialog`)
- **Entonces** se preselecciona el estilo sugerido correspondiente (`Revista`, `Bloques`, `Arco`, `Postal` o `Vitrina`) y la dueña puede cambiarlo libremente.

### Requisito: Color de marca y contraste accesible (RF-75.4)
El PDF DEBE usar `store.brandColor` (o el color elegido en el diálogo; respaldo `#4f46e5` si falta o es inválido) siempre en formato hexadecimal de 6 cifras (`#rrggbb`, nunca hex de 8 cifras). Todo texto DEBE alcanzar contraste ≥ 4,5:1 contra su fondo usando `src/lib/pdf-catalogo/color.ts`.

#### Escenario: Color extremo mantiene legibilidad
- **Dado** un color de marca blanco, negro, amarillo claro o rojo puro
- **Cuando** se genera el PDF en cualquiera de los 5 estilos
- **Entonces** todos los textos, precios y botones alcanzan ≥ 4,5:1 de contraste sin instrucciones PDF inválidas.

### Requisito: Portada, composición adaptable e índice interactivo (RF-75.5 a RF-75.11, RF-75.25)
- La portada usa la foto del primer producto destacado con foto (o el primer producto con foto si no hay destacados o `showFeatured === false`), limpiando `#destacado` y los íconos de categoría (`Nombre|icono`). Sin fotos, genera portada de color con logo o inicial.
- **Hasta 12 productos:** páginas grandes alternadas sin índice ni páginas vacías.
- **Más de 12 productos:** cuadrícula de 2 columnas; si queda un único producto en la última página de cuadrícula, se dibuja en página grande. Con 3 o más categorías, genera índice con fotos cuyos enlaces llevan a cada categoría y pie `"Ver categorías"` de regreso al índice.
- Solo incluye productos visibles y sin muestra (`visible === true && !isSample`), respetando el orden del catálogo público y el tope del plan efectivo (`getEffectiveProductLimit`).

#### Escenario: Catálogo corto vs catálogo amplio
- **Dado** una tienda con 5 productos en 1 categoría frente a otra con 15 productos en 3 categorías
- **Cuando** se crea el PDF en cada caso
- **Entonces** la de 5 productos produce portada, páginas grandes y cierre sin índice; la de 15 productos incluye índice con enlaces y cuadrícula de 2 columnas.

### Requisito: Precios, ofertas, por mayor y vendedores (RF-75.13 a RF-75.18)
- Usa `formatPrice` sin `.00` cuando no hay céntimos, `"A consultar"` si falta o es 0, precio tachado y etiqueta de oferta con `%` cuando `showDiscountPct` está activo, y escalas por mayor si el plan efectivo lo permite.
- Cada producto enlaza a WhatsApp con el vendedor activo resuelto por `sellers.ts` (nunca al número principal si está apagado). El cierre muestra QR verificable, link, vendedores activos (hasta 5 según plan) y respeta `showDiziBranding`.
- Conserva tildes, eñes y signos del español; elimina emojis sin soporte de fuente sin dejar cuadros ni huecos.

### Requisito: Fotos con respaldo CDN/Supabase y aviso de faltantes (RF-75.12, RF-75.22, RF-75.23)
- Las fotos nunca se estiran y respetan `photoFormat` (`square`, `portrait`, `contain` o sugerido por rubro). Se cargan desde CDN con respaldo en Supabase (`_c900` → original).
- Muestra progreso real (`"X de N fotos"`) y permite cancelar en cualquier momento (cerrar la ventana cancela).
- Si alguna foto falla por red, DEBE avisar antes de entregar con el conteo exacto y ofrecer **"Reintentar"** (solo las faltantes) o **"Crear igual"**.

### Requisito: Personalización local, compartir en celular y carga diferida (RF-75.19 a RF-75.24, RNF-75.5)
- Permite personalizar estilo, color, foto de portada, frase y texto de campaña con vista previa; guarda preferencias en `localStorage` por tienda sin modificar la tienda ni el catálogo público.
- Al terminar ofrece **"Compartir"** (Web Share API con archivo `catalogo-<slug>-<AAAA-MM>.pdf` cuando el navegador lo soporta) y **"Descargar"**.
- `jsPDF`, las fuentes y el motor del PDF se cargan de forma diferida solo al crear el PDF; el catálogo público y el inicio del panel no cargan este código.

### Requisito: Restricción por plan y estado vacío
- Disponible en planes efectivos `emprendedor`, `pro` e `ilimitado`. En `semilla` (o plan vencido fuera de los 3 días de gracia) muestra el aviso de plan de pago.
- Con 0 productos visibles el botón queda desactivado con aviso tanto en Inicio como en Diseño.

## Trazabilidad
- Motor y estilos: `src/lib/pdf-catalogo/tipos.ts`, `color.ts`, `datos.ts`, `fotos.ts`, `fuentes.ts`, `lienzo-pdf.ts`, `paginacion.ts`, `generar.ts`, `preferencias.ts`, `estilos/*`
- Interfaz: `src/components/admin/PdfCatalogoDialog.tsx`, `src/components/public/CatalogPdfExport.tsx`, `src/routes/admin.dashboard.tsx`, `src/components/admin/DisenoUnificadoPage.tsx`
- Pruebas: `src/lib/pdf-catalogo/__tests__/*`, `tests/e2e/f75-*.spec.ts`
