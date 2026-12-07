# F64 · Guardar fotos y logo sin fallar en silencio (sesión y hora del celular)

**Estado:** 📝 Propuesta (6 dic 2026). Hipótesis hasta el Paso 0.
**Planes:** todos.
**Origen:** SOMILE (`s_jprb1xl`), 6 dic 05:10 UTC: 4 intentos de cambiar el logo. Logs: 8 × `POST /storage/v1/object/images/s_jprb1xl/logo…` → 400, 4 × `PATCH /rest/v1/stores` → 401, 4 × `rpc/claim_trial_rewards` → 401, 4 × `rpc/get_public_store` → 401. El nombre del archivo (`logo_1795142282102`) indica que el celular tenía la hora ~16 días atrasada. El panel solo mostró "Error al guardar. Intenta de nuevo.".

## 1. Problema (verificado en código, `master` con F63)
| # | Qué pasa | Evidencia |
|---|---|---|
| A | Con la hora del celular atrasada, la sesión ya venció para el servidor pero el celular cree que sigue vigente y no la renueva. Todo guardado falla con 401/400. | Logs 6 dic; `INFORME-F63-paso0.md` §4 |
| B | Si la subida de una imagen falla, `updateStore` traga el error y sigue con la imagen en base64 (logo, banner, bioLogo, bioBanner, bioBgImage). Con sesión válida eso guardaría base64 en la base y diría "guardado". | `store.ts:669, 686, 739, 765, 791` (`falling back to base64`) |
| C | El panel muestra un mensaje genérico, sin causa ni qué hacer. | `admin.configuracion.tsx:206`, `admin.link-bio.tsx:1008` |
| D | No se sabe si fotos de producto y variaciones tienen el mismo problema. | `store.ts:1353-1375, 1456` (a confirmar en Paso 0) |

Hoy hay 0 tiendas con imágenes base64 en la base (6 dic): el problema B todavía no ensució datos.

## 2. Alcance v1
- Detectar sesión vencida y hora del celular desfasada **antes** de subir, y decir qué hacer.
- Nunca guardar imágenes como base64 en la base: si la subida falla, no se guarda ese cambio y se avisa.
- Mensajes claros por causa en Configuración, Link en Bio y Productos.

**Fuera:** cambiar el sistema de login, avisos por WhatsApp, guardar errores en el super (idea para después).

## 3. Requisitos
| RF | Qué |
|---|---|
| RF-64.1 | Al abrir el panel y antes de cada guardado con imagen, comparar la hora del celular con la del servidor. Si la diferencia pasa de 5 min, mostrar un aviso fijo: "La fecha u hora de tu celular está mal. Activa 'Fecha y hora automáticas' y vuelve a entrar." |
| RF-64.2 | Si una petición responde 401 / JWT vencido: intentar renovar la sesión una vez; si falla, mostrar "Tu sesión venció. Vuelve a entrar" con botón que lleva a /login y conserva lo que la persona estaba editando cuando sea posible. |
| RF-64.3 | Si falla la subida de una imagen en `updateStore`, no se guarda en base64: el guardado se detiene, el formulario conserva lo elegido y el mensaje dice la causa (sesión, hora, conexión, archivo). |
| RF-64.4 | Lo mismo para fotos de producto y variaciones (según lo que muestre el Paso 0). |
| RF-64.5 | Mensajes de error por causa en `admin.configuracion`, `admin.link-bio` y `admin.productos`, en vez de "Error al guardar". Una sola función que traduce el error a texto (no repetida en cada pantalla). |

## 4. No funcionales
- RNF-64.1 Nada más cambia: el catálogo público y el flujo normal (hora bien, sesión vigente) se comportan igual.
- RNF-64.2 Una sola fuente de verdad para "qué error es y qué decir".
- RNF-64.3 Seguridad: no leer ni mostrar tokens; no guardar la hora del servidor de forma que se pueda manipular para saltarse algo.
- RNF-64.4 Celular primero: avisos legibles a 375 px.
- RNF-64.5 Quitar el código repetido: los 5 bloques `try { upload } catch { fallback base64 }` pasan a una sola función.

## 5. Escenarios (cada uno será una prueba)
1. Dado un celular con hora 16 días atrasada, cuando abre el panel, entonces ve el aviso de hora y cómo arreglarlo.
2. Dado sesión vencida que no se puede renovar, cuando guarda el logo, entonces ve "Tu sesión venció" y nada se guarda a medias.
3. Dado sesión vencida que sí se renueva, cuando guarda, entonces se guarda sin que la persona note nada.
4. Dado Storage responde 400 con sesión válida, cuando guarda el logo, entonces NO se guarda base64, el formulario conserva el logo elegido y el mensaje dice que no se pudo subir la imagen.
5. Igual que 4 para banner, bioLogo, bioBanner, bioBgImage.
6. Dado una foto de producto que falla al subir, entonces el producto no queda con base64 ni sin foto sin aviso.
7. Dado hora y sesión correctas, cuando guarda logo, banner y producto, entonces todo funciona como hoy.
8. Dado sin conexión, cuando guarda, entonces el mensaje dice "Sin conexión" y no "sesión".

## 6. Decisiones abiertas (Jack)
1. ¿Umbral del aviso de hora: 5 minutos?
2. ¿El aviso de hora bloquea guardar o solo avisa?
3. Aparte, chico: en la barra lateral de computadora salen categorías con 0 productos visibles ("PAÑUELOS (0)" en jhoselynperu). ¿Se ocultan? Cambia cómo se ve el catálogo de tiendas existentes → necesita tu OK. Va como RF-64.6 solo si dices que sí.

## 7. Resultado del Paso 0 (6 dic, revisado por Claude)
- Confirmado: `auth-js 2.105.4` usa `Date.now()` local (`GoTrueClient.js:2353, 3855, 4194`); con la hora atrasada no renueva ni avisa.
- La hora del servidor NO se puede leer del encabezado `Date` de Supabase (CORS). Se usará `api/time.ts` en Vercel (mismo dominio, sin migración).
- `uploadBase64ToStorage` reintenta también errores 400/401 (`supabase.ts:225`): duplica pedidos inútiles.
- Además de los 5 campos de `updateStore`, las **fotos de variaciones** se guardan en base64 si falla la subida (`store.ts:1466-1469`). Hoy hay 0 productos así en la base.
- Mensajes crudos en inglés en Productos ("exp claim timestamp check failed") y Diseño ("JWT expired").
- **Corrección de Claude a §6 del informe:** los 4 × 401 de `get_public_store` fueron de pruebas automáticas (agente `node`, 15:32 UTC), no de SOMILE.
- **Hallazgo de Claude en logs (no estaba en el informe):** SOMILE usaba **una computadora Windows** (no un celular). Desde las 05:06 UTC, `GET /rest/v1/stores` respondía 401: el panel no podía cargar sus datos y mostraba lo guardado en el navegador sin avisar. También fallaba `claim_trial_rewards`. → Se agrega RF-64.6.

| RF | Qué |
|---|---|
| RF-64.6 | Si la carga inicial de la tienda (`stores`) falla por sesión u hora, el panel lo dice (mismo aviso de RF-64.1/64.2) en vez de mostrar en silencio datos viejos guardados en el navegador. |

Textos de los avisos: decir "tu celular o computadora", no solo "celular".

## 8. Decisiones de Jack (6 dic)
1. Aviso de hora desde **5 minutos** de diferencia.
2. El aviso **solo avisa**, no bloquea guardar.
3. **Sí** esconder categorías con 0 productos visibles en la barra lateral de PC y en el panel de filtros → RF-64.7 (cambio visible aprobado por Jack para todas las tiendas).

| RF | Qué |
|---|---|
| RF-64.7 | En el catálogo público, la barra lateral de PC y el panel de filtros no muestran categorías con 0 productos visibles. Con categorías ≤1 sigue mandando F63. |

Escenarios extra: 9. Dado una tienda con una categoría de 0 productos visibles y otras con productos, cuando se abre en PC, entonces esa categoría no aparece. 10. Dado la carga inicial de `stores` responde 401, cuando se abre el panel, entonces aparece el aviso (hora o sesión) y no se muestran datos viejos como si fueran actuales sin decirlo.
