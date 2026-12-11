# AGENTS.md — Reglas de trabajo en DIZI

Rige para cualquier agente (Antigravity, Claude u otro) que lea, cambie o documente este proyecto.
Última actualización: 30 sep 2026 · Responsable: Jack (Idenza).

## 0. Antes de empezar cualquier tarea

1. Leer `../../INFORMACIÓN NECESARIA/04-TECNICA/FUENTE-DE-VERDAD.md`. Es el único documento que
   describe el estado **verificado** del sistema. Si otro documento lo contradice, gana FUENTE-DE-VERDAD.
2. Leer el encargo concreto que se está ejecutando (`../../INFORMACIÓN NECESARIA/04-TECNICA/encargos/`).
   **No hacer nada que el encargo no pida.** Lo que se descubra fuera de alcance se anota, no se arregla.

## 1. Jerarquía de verdad (de mayor a menor)

1. **Producción real**: lo que devuelve la base de datos viva y lo que responde `https://dizi.idenza.site`.
2. **El código de este repo** en la rama `master`.
3. `FUENTE-DE-VERDAD.md`.
4. Cualquier otro documento, spec, comentario o nombre de variable. **Son hipótesis hasta verificarlas.**

Las migraciones de `supabase/migrations/` **NO representan la base de producción**: solo una está registrada
como aplicada y hay cambios hechos a mano desde `scratch/`. Para saber cómo es una función, tabla o política
se consulta producción (`pg_get_functiondef`, `pg_policies`, `information_schema`), nunca el archivo.

## 2. Reglas contra la alucinación (obligatorias)

- **Toda afirmación lleva evidencia**: `archivo:línea` del código, o el comando/SQL exacto con su salida real.
  Sin evidencia se escribe "NO VERIFICADO", nunca se deduce.
- **Salida real, no reconstruida.** Prohibido poner `...` dentro de una tabla de resultados o resumir una
  salida como si fuera la salida. Si es larga: recortar y escribir `[recortado: N filas más]`.
- **Antes de citar un archivo, confirmarlo** con `ls` / búsqueda. No inventar nombres de archivos, funciones,
  columnas, políticas ni migraciones. (Precedente: un informe citó `20260507_000000_enable_rls.sql`, que no existe.)
- **Si dos fuentes se contradicen, se reporta la contradicción** con ambas evidencias. No se elige una en silencio.
- **Números de negocio** (precios, cuántos clientes pagan, cuánto paga cada uno) los decide y confirma Jack.
  No se infieren de la base de datos ni de documentos viejos.
- Distinguir siempre **tiendas de prueba/demo** de **tiendas reales** antes de sacar conclusiones.

## 3. Reglas de seguridad

- **Nunca** escribir en archivos, informes, commits ni chats: claves, JWT, `service_role`, contraseñas,
  cadenas de conexión. Solo el nombre de la variable y `archivo:línea`.
- **Nunca** usar `service_role` ni la contraseña de `postgres` desde código que corre en el navegador.
- Datos personales de clientes (teléfono, correo, RUC, dirección) se enmascaran en cualquier informe.
- No tocar tiendas de clientes reales para probar. Las pruebas usan tiendas con slug `zz-audit-*` y se borran al final.
- **Nunca borrar datos de producción con filtros amplios (%texto%); solo por ID o por patrón exacto de prueba.**
- **Prohibido ejecutar `git credential fill`, `credential-wincred`, `cmdkey` o cualquier comando que lea credenciales guardadas.** Si un push pide autenticación, detenerse de inmediato y avisar a Jack; el push a ramas lo hace el agente; a master solo entra por PR que Jack fusiona en GitHub.
- **Prohibido leer archivos `.env` o exponer/pegar claves (incluso públicas o de anon) en comandos, scripts, terminales o informes.** Para consultar o verificar datos reales de la base de datos o APIs, pedírselo a Jack o inspeccionar a través de la aplicación/tests autorizados.
- **Prohibido buscar archivos fuera de la carpeta del proyecto y de la ruta indicada en el encargo.** Si un archivo no está en la ruta indicada, detenerse de inmediato y preguntar a Jack, sin buscar en ningún otro lugar del sistema.
- **Prohibido leer perfiles, almacenamiento, cookies, LevelDB, logs o procesos de los navegadores del usuario para obtener sesiones o tokens. Si se necesita sesión, se le pide a Jack que la inicie.**


## 4. Reglas para cambiar la base de datos

1. **Copia del mismo día antes de cualquier cambio en producción.** Jack corre "Respaldo DIZI" (doble clic) y confirma la carpeta `D:\DIZI-Respaldos\AAAA-MM-DD_HHmm` con "fallidos" solo de archivos conocidos (`s_urbanadropdemo/test_test.txt`). Sin copia del día, no se aplica nada.
2. **Todo cambio de esquema, función o política va como archivo nuevo en `supabase/migrations/`** con nombre `AAAAMMDDHHMMSS_descripcion.sql`. Los agentes **no** lo aplican: lo aplica Claude, con el OK de Jack en el chat, **antes del merge** de la rama que depende de él, así:
   a. Revisa el archivo línea por línea contra `pg_get_functiondef` / `information_schema` de producción.
   b. Lo ejecuta completo dentro de `BEGIN … COMMIT` y en la misma transacción registra en `supabase_migrations.schema_migrations` la **misma versión y nombre del archivo**.
   c. Verifica tablas, políticas, permisos (`has_table_privilege`, `has_function_privilege`) y una prueba funcional que se deshace sola (bloque `DO` que termina en `RAISE EXCEPTION`).
   d. Deja constancia en `FUENTE-DE-VERDAD.md` y en el `diseno.md` del F.
   **Prohibido** aplicar SQL suelto que no exista como archivo de migración en la rama revisada.
3. Cada migración debe ser **idempotente** (`DROP ... IF EXISTS`, `CREATE OR REPLACE`) y traer al final,
   comentado, el SQL para revertirla.
4. Funciones `SECURITY DEFINER` siempre con `SET search_path = public, pg_temp`.
5. No redefinir una función copiando una versión vieja del repo: partir de `pg_get_functiondef` de producción.

## 5. Reglas para cambiar el código

- Rama de trabajo desde `master`, un cambio lógico por commit, mensaje en español que diga el porqué.
- Correr antes de entregar: `npm run lint`, `npx vitest run`, `npm run build`. Reportar el resultado real (pasan/fallan y cuáles).
- Después de cada push, verificar que GitHub Actions quede en verde.
- Ningún cambio puede alterar cómo se ve el catálogo público de una tienda existente sin el OK de Jack, tienda por tienda. Si un análisis muestra tiendas afectadas, el agente se detiene y las lista antes de seguir.
- No subir a git: `.env`, `scratch/`, `*.bak`, `playwright-report/`, `test-results/`, `dist/`.
- **Una regla de negocio vive en un solo lugar.** Si se toca un límite o precio, listar todos los lugares donde
  hoy está duplicado (ver FUENTE-DE-VERDAD §4) y decir cuáles se cambiaron.
- No cambiar precios, límites de planes, textos comerciales ni promesas de la landing sin orden explícita de Jack.
- **Regresión obligatoria en todo cambio de código** (además de las pruebas propias del encargo), en `movil-android`:
  todas las specs `tests/e2e/f6*.spec.ts` existentes en master (F60 diseño, F63/F65 catálogo y carrito, F66 eventos, F67 panel, F68). El informe lista cuántas corrieron y cuántas pasaron; si una falla, se revierte primero.
- **Catálogo público:** si el cambio toca cualquier archivo que use el catálogo (`src/components/public/**`, `src/lib/public-*`, `src/routes/t.*`, `src/routes/bio.*`, `get_public_store`), capturas antes/después a 375 px de **3 tiendas reales con diseños distintos** (solo lectura, sin tocar sus datos) + 1 `zz-audit-*`. Cualquier diferencia visible no pedida = PARADA.
- **Datos de producción en el informe:** solo conteos o ejemplos enmascarados. Si el agente no tiene permiso para consultar producción, lo marca NO VERIFICADO y Claude lo verifica.

## 6. Reglas para documentar

- Al terminar un encargo: actualizar `FUENTE-DE-VERDAD.md` (solo lo que cambió y está verificado) y agregar
  una entrada fechada en `../../INFORMACIÓN NECESARIA/05-INFORMES/HISTORIAL-DE-CAMBIOS.md`.
- Si un documento queda obsoleto, no se borra: se agrega al inicio
  `> ⚠️ OBSOLETO desde AAAA-MM-DD — ver FUENTE-DE-VERDAD.md` y se lista en FUENTE-DE-VERDAD §6.
- `openspec/specs/` es el original; `INFORMACIÓN NECESARIA/03-PRODUCTO-Y-REQUISITOS/especificaciones-openspec/`
  es copia. Si se edita el original, se copia encima el archivo completo.

## 7. Formato de entrega de cada encargo

Un archivo `INFORME-<tema>-<fecha>.md` en `encargos/` con:
1. Tabla resumen: punto · estado (HECHO / NO HECHO / BLOQUEADO) · una línea.
2. Por punto: qué se hizo, comando/SQL exacto, salida real, cómo se verificó.
3. Commits y migraciones creadas (nombre exacto).
4. "Lo que encontré fuera de alcance" — sin arreglarlo.
5. "Lo que no pude verificar y por qué".

## 8. Cuándo detenerse y preguntar a Jack

- Cualquier acción irreversible (borrar datos, rotar claves que usa la web en vivo, cambiar dominio).
- Si una prueba de regresión falla después de un cambio: **revertir primero**, reportar después.
- Si el encargo pide algo que contradice este archivo.

## 9. Lecciones aprendidas

1. **Pegar la salida real del comando.** Nunca reescribirla ni poner números aproximados.
2. **"HTTP 200" no prueba nada en esta app:** probar que la RPC devuelve datos y que la página muestra productos.
3. **Una prueba con `if (isVisible)` que se salta el paso cuenta como fallida.**
4. **Conteo residual canónico:** `zz-audit` en tiendas/usuarios = 0, invitaciones con `audit` = 0, fotos sueltas = 4.
5. **Las invitaciones de prueba se borran;** nunca se reactivan.
6. **Fotos:** borrar solo con la API de Storage, nunca con SQL sobre `storage.objects`.
7. **Funciones:** `CREATE OR REPLACE`; nunca DROP+CREATE (se pierden permisos). `REVOKE` siempre también `FROM PUBLIC`.
8. **Pruebas de verificación en modo celular** (`movil-android`), no escritorio.
9. **Si git push pide autenticación:** detenerse de inmediato y avisar a Jack; el push a ramas lo hace el agente; a master solo entra por PR que Jack fusiona en GitHub. Prohibido ejecutar comandos como `git credential fill`, `credential-wincred`, `cmdkey` o cualquier comando que lea credenciales guardadas. Nunca pidas ni guardes un token o contraseña en archivos o chats.
10. **Nunca borrar datos de producción con filtros amplios (%texto%); solo por ID o por patrón exacto de prueba.**
11. **Después de cada push, verificar que GitHub Actions quede en verde.**
12. **El Paso 0 siempre termina en PARADA,** aunque el encargo diga "corto". No se programa nada sin el OK de Claude.
13. **Un prompt = un chat = una tarea.** Si un mismo prompt se pega en dos chats, el segundo se detiene al ver que la rama ya existe.
14. **La prueba en seco debe usar la misma versión mayor que producción** (PostgreSQL 17 hoy); con otra versión, el resultado no vale.



