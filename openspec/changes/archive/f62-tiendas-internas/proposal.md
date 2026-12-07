# F62 · Tiendas internas (demos y pruebas de Jack)

**Estado:** ✅ En producción (PR #65; migración `f62_es_interna` aplicada el 6 dic con respaldo).
**Por qué:** hoy "interna" se reconoce solo por la dirección (`*-demo`, `zz-*`) o por Ilimitado sin vencimiento. 13 tiendas de Jack no cumplen eso y se cuentan como clientas: inflan las cifras, entran a la conversión del 25 dic y pueden quedar en pausa. Dos de ellas (`zapatillasidezasite`, `pequeididenzasitet`) se muestran como ejemplos de Idenza: si se pausan, se rompen esos ejemplos.

## 1. Tiendas a marcar (confirmadas por Jack, 4 dic)
| Grupo | Tiendas | Plan hoy | ¿Entra el 25 dic? |
|---|---|---|---|
| Demos de su cuenta (mismo dueño que las `-demo`) | `ahorro`, `aura`, `grano-miga`, `aura-botanicals`, `nova-setup` | `ahorro` Semilla; resto Ilimitado sin vencimiento | Solo `ahorro` |
| Pruebas | `na`, `floresta`, `jackjack`, `prrrr`, `prueba-meta-ads`, `tienda-prueba-norte` | Semilla / Pro prueba vencida | Sí, las 6 |
| Ejemplos de Idenza | `zapatillasidezasite`, `pequeididenzasitet` | Semilla | Sí |
**No son de Jack (no se marcan):** `stocklovecatalogo`, `hb-one`, `hb-one-stily`, `jj-hb-one-stily`, `invita-ya`, `invitaya`, `moda5store`, `moda-5`, `artesana-victoria`, `artesanavictoria`.

## 2. Dónde se decide hoy quién es interna (verificado en `master c920b02` y producción)
| Lugar | Regla actual |
|---|---|
| Base `store_access_state()` (migración `20261123180000:127-131`) | `-demo`, `zz-`, Ilimitado sin vencimiento, Semilla → nunca pausa |
| Base `semilla_sunset_targets()` y `apply_semilla_sunset()` | excluye `-demo`, `zz-`, Ilimitado sin vencimiento |
| Cliente `access-state.ts:43-47` (espejo de la base) | igual |
| Cliente `semilla-notice.ts:190-193` (aviso F57.1) | igual |
| Cliente `survey.ts:221` (`isDemoStore`, encuesta F43 ya cerrada) | `-demo` o Ilimitado |
| Super `super.dashboard.tsx` / `super.tiendas.tsx` | **no excluye nada**: cuenta todo |

## 3. Requisitos
| RF | Qué |
|---|---|
| RF-62.1 | Columna `stores.es_interna boolean NOT NULL DEFAULT false`, protegida como `estilo_anterior` (solo super/sistema la cambia). `true` para las 13 tiendas de la tabla. |
| RF-62.2 | `store_access_state`, `semilla_sunset_targets` y `apply_semilla_sunset` tratan `es_interna = true` igual que `-demo`: nunca pausa y no entra a la conversión. |
| RF-62.3 | El espejo del cliente (`access-state.ts`, `semilla-notice.ts`) usa la misma regla. Una sola función de cliente "esInterna(store)" que incluya `-demo`, `zz-`, Ilimitado sin vencimiento y `es_interna`. |
| RF-62.4 | Super: las cifras del dashboard (tiendas, por plan, visitas) excluyen internas; en /super/tiendas se ven con etiqueta "Interna" y un filtro; el super puede marcar/desmarcar. |
| RF-62.5 | Nada cambia en cómo se ven las 13 tiendas ni sus direcciones. |
**RNF:** una sola regla en base y cliente (tabla de casos idéntica en SQL y Vitest); orden de despliegue: migración antes del merge, como F61; respaldo de funciones antes.

## 4. Escenarios
1. `ahorro` (Semilla, interna) → no está en `semilla_sunset_targets('2026-12-25')`; el conteo baja de 64 a 55 (verificar el número real al aplicar).
2. `zapatillasidezasite` con `pausa_activa` encendido (en transacción, zz- de prueba equivalente) → estado "activa".
3. Tienda normal Semilla → sigue igual (entra a la conversión).
4. Dueño intenta cambiar `es_interna` → error "columna protegida".
5. Super marca una zz- de prueba como interna → aparece con etiqueta y sale de las cifras.
6. Las 13 tiendas: catálogo idéntico antes/después (captura).
7. Aviso F57.1: una interna no lo ve.

## 5. Fuera de alcance
Unir o borrar los registros duplicados de clientas (grupo 4): lo decide Jack con cada clienta.
