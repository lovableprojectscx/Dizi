# F61 · Diseño técnico

**Estado:** verificado por Claude el 3 dic 2026 contra `master df498e2`, la rama `f61-diseno` (`cb04792`) y producción (`pg_get_functiondef`). No es hipótesis.

## 1. Respaldo en decisiones ya tomadas
| Parte | Documento que la respalda |
|---|---|
| A (estilo fijo no se guarda) | `04-TECNICA/encargos/ENCARGO-Antigravity-N3a-Decisiones-disenos.md:52`: "Si el diseño tiene `estiloFijo`, se usan esos valores y **se ignoran** `store.catalogTypography`, `store.cardStyle` y `store.bannerStyle`." El panel hoy los copia y guarda (contradice N3a). |
| B (oscuro de fábrica) | `03-PRODUCTO-Y-REQUISITOS/NORMALIZACION-DISENOS.md:33`: `oscuroDeFabrica` = "arranque claro u oscuro". |
| C, D | Auditoría F60 Paso 0, punto C (`04-TECNICA/encargos/INFORME-F60-paso0.md`). |
| E (lista a la base) | `04-TECNICA/CONTEXTO-DIZI-ACTUAL.md:62,66`: pendiente "pasar `TIENDAS_CON_ESTILO_ANTERIOR` a un dato en la base" y "ofrecer a Jhoselyn el estilo nuevo". Origen: PR #11 (22 oct). |

## 2. Datos
- **Columna nueva:** `stores.estilo_anterior boolean NOT NULL DEFAULT false`.
- **Valores iniciales:** `true` solo para `jhoselynperu`, `onfeet`, `aura-botanicals`, `emessentials` (los mismos de `design-catalog.ts:961-966` en master).
- **Protección:** `protect_store_billing_columns()` (trigger `trg_protect_store_billing_columns`, BEFORE INSERT OR UPDATE). Se recrea **idéntica a producción** (comparada columna por columna el 3 dic) + en INSERT `NEW.estilo_anterior := false` y en UPDATE error `columna protegida: estilo_anterior` si cambia. Super (`app_metadata.role = super_admin`), `postgres`, `service_role` y `supabase_admin` quedan exentos (primera condición de la función, sin cambios).
- **Lectura pública:** `get_public_store(text,int,int)` se recrea **idéntica a producción** (mismos campos, rama de pausa, gracia de 3 días, `card_image_ext`) + clave `'estilo_anterior'`. La rama de pausa no la necesita.
- **Efecto colateral conocido:** el UPDATE de los 4 valores dispara `trg_stores_touch_updated_at` → `updated_at = now()` en esas 4 tiendas. Sin efecto visible (solo refresca su caché).
- **Migración:** `supabase/migrations/20261203100000_f61_estilo_anterior.sql` (411 líneas, con vuelta atrás comentada al final).

## 3. Código
| Archivo | Cambio |
|---|---|
| `design-catalog.ts` | Se borra `TIENDAS_CON_ESTILO_ANTERIOR`. |
| `types.ts:362` | `Store.estiloAnterior?: boolean`. |
| `store.ts:171, 822-823` | Lee `estilo_anterior`; el super lo puede guardar. |
| `t.$slug…tsx:265`, `bio.$slug.tsx:222` | Mapean `estilo_anterior` de la RPC. |
| `PublicCatalog.tsx:1533`, `brand-cover.ts:53` | Usan `store.estiloAnterior` en vez de la lista. |
| `super.tiendas.tsx`, `SubscriptionManager.tsx` | Etiqueta "Estilo anterior" e interruptor (solo super). |
| `design-panel-state.ts`, `DisenoUnificadoPage.tsx` | RF-61.1 a RF-61.4. |

## 4. Riesgos encontrados en la revisión de Claude (3 dic) — deben cerrarse antes del merge
1. **Caché del catálogo en el celular del visitante.** `t.$slug…tsx:23-34, 45-49` muestra primero la copia guardada (`dizi_store_cache_<slug>`) y la reemplaza al refrescar en segundo plano (`:381-397`). Una copia guardada por el código anterior no trae `estiloAnterior` → al publicar, quien vuelva a jhoselynperu, onfeet, aura-botanicals o emessentials vería **el estilo nuevo por 1–3 s** hasta que llega el refresco. **Arreglo pedido:** si `estiloAnterior` viene `undefined` (copia vieja), no pintar con esa copia: esperar el dato fresco o tratar la copia como inválida (por ejemplo, cambiar la clave de caché a `dizi_store_cache_v2_<slug>`).
2. **RF-61.2 al abrir el panel.** `resolveEffectivePanelTheme` (`DisenoUnificadoPage.tsx:353-362`) se calcula con el diseño ya guardado, no solo al elegir uno nuevo. `diazplayplus` usa Diagonal y no tiene color de fondo guardado (dato del 3 dic): si su dueña abre Diseño y guarda otra cosa, podría guardar colores oscuros sin haberlos elegido. **Arreglo pedido:** aplicar la paleta oscura solo cuando la dueña cambia de diseño en esa sesión; con el diseño guardado no tocar colores. Prueba con una copia de diazplayplus en zz-.
3. Capturas guardadas en `D:\DIZI\04-TECNICA\…` (copia vieja): moverlas a `INFORMACIÓN NECESARIA\04-TECNICA\encargos\capturas-f61\`.

## 5. Orden de despliegue
1. Cerrar los 3 riesgos (rama `f61-diseno`) y revisión de Claude.
2. Respaldo: `pg_get_functiondef` de `get_public_store` y `protect_store_billing_columns` guardado en `_respaldos/` (fuera del repo).
3. Aplicar la migración (OK de Jack). Verificar: columna existe, 4 en `true`, resto `false`, `get_public_store('onfeet')` trae `estilo_anterior: true`, catálogo en vivo sin cambios (el código publicado ignora la columna).
4. Merge de `f61-diseno`. Verificar en vivo las 4 tiendas + diazplayplus + 2 más.
5. Si algo falla: revertir el merge; la migración puede quedarse (el código viejo la ignora).
