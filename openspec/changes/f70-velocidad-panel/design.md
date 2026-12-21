# F70 · Diseño (hipótesis hasta el Paso 0 de implementación)

## Datos
Sin cambios en la base. Sin migraciones.

## Piezas
| Archivo | Cambio |
|---|---|
| `src/routes/admin.productos.tsx` (`:2986`, `:3027`) | Render por tandas/ventana sobre `filteredProducts`; montar solo la vista que corresponde (`useIsMobile` o media query). La lógica de búsqueda/filtro/orden/selección sigue sobre la lista completa. |
| `src/routes/admin.tsx:75,198` | `validatePhone` cargado bajo demanda (import dinámico) o una validación ligera sin `libphonenumber` para el banner; mismo resultado. |
| `src/components/admin/ShareStoreCard.tsx:14,42-45,122,134` | `qrcode`, `share-image/*` con import dinámico; el canvas se genera cuando la tarjeta es visible o al abrir. |
| `src/routes/admin.ayuda.tsx:2` | Mover `AyudaContent` a `src/components/ayuda/` para que `ayuda.tsx` y `admin.ayuda.tsx` lo importen sin meter `auth`/`supabase` en el entry. |
| `src/lib/access-state.ts:257-273` | `useAppConfig` con promesa compartida en vuelo + TTL corto. |
| `src/components/admin/ProductMosaic.tsx:50` | Usar el helper de miniaturas existente con respaldo. |

## Riesgos
- Reordenar (drag-and-drop, `admin.productos.tsx:154`) usa índices: con ventana/tandas, verificar que los índices son de la lista completa.
- `vite.config.ts` excluye `vendor-supabase` de modulePreload a propósito (catálogo público). No tocar esa regla.
- No puede ir en paralelo con encargos que toquen `admin.productos.tsx` (arreglos de celular de Productos).
