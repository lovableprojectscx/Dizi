# F73 · Diseño (hipótesis hasta el Paso 0)
**Datos:** sin tablas, columnas ni migración (confirmado). Sin borradores en la base (RF-73.4). `created_at` y `total_products_count` ya llegan al catálogo público por `get_public_store`.

| Parte | Archivo | Cambio |
|---|---|---|
| A | `src/components/register/CelebrationSlide.tsx`, `LivePreview.tsx`, `src/routes/register.tsx:1047` | Vista honesta y acción de fotos |
| A | `src/routes/admin.productos.tsx` (`welcomeMode` 2038-2050, `handleSaveProduct` 2634, `onAddAnother` 3542, `handleBulkFileChange`) | Fotos múltiples, un paso por producto, no saltar a Inicio |
| A | nuevo `src/components/admin/FirstSessionProgress.tsx` | "Mira cómo va quedando" con el catálogo real (`isMockup`) |
| A | nuevo `src/lib/first-session-preview.ts` + `FirstSessionPhotoFlow.tsx` + `FirstSessionProgress.tsx` + `admin.productos.tsx` | RF-73.22 (foto al instante con `blob:`, precarga temprana al guardar, revocación diferida segura, sin tocar `PublicCatalog.tsx`) y RF-73.23 (marca efímera en `sessionStorage` para reabrir "Mira cómo va quedando" con 1–4 productos y no emitir `salto_producto` falso tras recargar) |
| B | nuevo `src/lib/short-catalog.ts` | `isShortCatalog(store, visibles)`: 1–5 productos y (tienda nueva o aprobada) |
| B | `src/lib/brand-cover.ts` (ya tiene `getContrastRatio`) | `getReadableAccent(marca, fondo, texto)` |
| B | `src/components/public/PublicCatalog.tsx`, `BrandCover.tsx`, `ContactStripe.tsx` | Usar las dos funciones; sin carrusel repetido; con 1 producto la tarjeta existente ocupa el ancho. No tocar la proporción de foto (`src/lib/photo-format.ts`) |

**Riesgos**
- `PublicCatalog.tsx` tiene más de 11 mil líneas y 9 diseños en el selector: con la simplificación debería bastar una clase de ancho en la cuadrícula de cada diseño, sin tarjetas nuevas. El Paso 0 lo confirma.
- El conteo debe usar el total del servidor, no los 36 cargados ni el resultado filtrado.
- Lista de tiendas aprobadas: evitar una columna nueva si basta la fecha de creación más una lista corta en código.
- Más pasos en el registro pueden bajar la conversión: siempre hay salida visible.
- **No va en paralelo** con F72-C (en pausa) ni con otro cambio en `PublicCatalog.tsx` o `admin.productos.tsx`. A y B sí pueden ir en paralelo entre sí.
