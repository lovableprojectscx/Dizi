# F64 · Diseño (HIPÓTESIS hasta el Paso 0)

## Datos
- Sin migración prevista. La hora del servidor se toma del encabezado `Date` de una respuesta que el panel ya hace (o de una RPC simple `select now()` si el encabezado no está disponible por CORS: confirmar en Paso 0).

## Piezas de frontend
| Archivo | Responsabilidad |
|---|---|
| `src/lib/save-errors.ts` (nuevo) | Clasifica un error (401/JWT vencido, Storage 400 por JWT, red, tamaño, otro) y devuelve el texto para la persona. Única fuente. |
| `src/lib/clock-skew.ts` (nuevo) | Mide la diferencia entre la hora del celular y la del servidor; expone `getClockSkewMs()`. |
| `src/lib/supabase.ts` | `uploadBase64ToStorage`: no reintentar a ciegas un 400 de JWT; devolver el error clasificado. |
| `src/lib/store.ts` `updateStore` | Una sola función `uploadImageField` para los 5 campos; si falla, lanza y no sigue con base64. |
| `src/lib/store.ts` `upsertProduct` | Confirmar y aplicar lo mismo a foto principal, _thumb, _c900 y variaciones. |
| Panel (layout admin) | Aviso fijo de hora desfasada y de sesión vencida. |
| `admin.configuracion.tsx`, `admin.link-bio.tsx`, `admin.productos.tsx` | Usan `save-errors.ts` para el mensaje. |

## Riesgos
- Renovar sesión con hora mal puede no servir (el token nuevo vuelve a parecer válido en el celular): el aviso de hora es la solución real.
- Tocar `updateStore` afecta todos los guardados de la tienda: pruebas de regresión del flujo normal obligatorias.
- No puede ir en paralelo con encargos que toquen `store.ts` o el panel de Diseño.
