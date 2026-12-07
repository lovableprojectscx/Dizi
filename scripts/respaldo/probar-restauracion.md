# Cómo probar la restauración de un respaldo de DIZI

> **REGLA OBLIGATORIA:** Nunca restaures una copia sobre el proyecto de **producción** (`zkqzdwxjthjdjchimmds`).
> Usa siempre un **proyecto nuevo de prueba en Supabase** o una **base PostgreSQL local vacía** en tu PC.

Una copia de seguridad solo sirve si comprobaste que se puede restaurar. Esta guía te lleva paso a paso para verificar integridad, restaurar los archivos `db/` y comprobar los conteos de las tablas principales (`stores`, `products`, `categories`, `orders`).

---

## 1. Qué herramientas necesitas en Windows

Necesitas `psql` (viene junto con `pg_dump` en PostgreSQL).

- **Comprobar si ya lo tienes:**
  ```powershell
  Test-Path "C:\Program Files\PostgreSQL\16\bin\psql.exe"
  ```
  Si devuelve `True`, ya lo tienes instalado (solo agrega esa carpeta al PATH temporal de la ventana con `$env:PATH = "C:\Program Files\PostgreSQL\16\bin;$env:PATH"`).
- **Si no lo tienes, instálalo con un solo comando:**
  ```powershell
  winget install PostgreSQL.PostgreSQL.16
  ```
- **Alternativa (si prefieres Supabase CLI + Docker Desktop encendido):**
  ```powershell
  npm install -g supabase
  ```

---

## 2. Verificar integridad del respaldo antes de restaurar (`SHA256SUMS.txt`)

Reemplaza `2026-12-07_2300` por la carpeta del respaldo que quieres probar:

```powershell
$carpeta = "D:\DIZI-Respaldos\2026-12-07_2300"
$fallos = 0

Get-Content (Join-Path $carpeta "SHA256SUMS.txt") | ForEach-Object {
    if ($_ -match '^([0-9a-f]{64})\s\s(.+)$') {
        $esperado = $Matches[1]
        $rel = $Matches[2]
        $ruta = Join-Path $carpeta ($rel -replace '/', '\')
        if (-not (Test-Path $ruta)) {
            Write-Host "FALTA: $rel" -ForegroundColor Red
            $fallos++
        } else {
            $actual = (Get-FileHash -LiteralPath $ruta -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($actual -ne $esperado) {
                Write-Host "CORRUPTO: $rel" -ForegroundColor Red
                $fallos++
            }
        }
    }
}

if ($fallos -eq 0) {
    Write-Host "OK: todos los archivos coinciden con SHA256SUMS.txt" -ForegroundColor Green
} else {
    Write-Host "ERROR: $fallos archivo(s) con problemas." -ForegroundColor Red
}
```

---

## 3. Preparar un destino de prueba (elige una opción)

### Opción A — Proyecto vacío de prueba en Supabase (recomendada para validar todo, incluyendo `auth` y `storage`)
1. Entra a [supabase.com/dashboard](https://supabase.com/dashboard) y crea un proyecto temporal (por ejemplo `dizi-prueba-restauracion`).
2. Espera a que termine de crearse (2–3 minutos).
3. Ve a **Connect** (arriba) → **Direct connection** (o **Session pooler** si tu red no tiene IPv6) y copia la cadena `postgresql://...`.
4. **Confirma que el ID del proyecto NO sea `zkqzdwxjthjdjchimmds`.**

### Opción B — Base PostgreSQL local vacía en tu PC (para validar esquema `public` y datos sin internet)
1. Crea una base temporal en tu PostgreSQL local (ej. `dizi_restore_test`):
   ```powershell
   $env:PATH = "C:\Program Files\PostgreSQL\16\bin;$env:PATH"
   createdb -U postgres dizi_restore_test
   ```
2. Tu cadena de conexión local será `postgresql://postgres:<tu_clave_local>@localhost:5432/dizi_restore_test`.

---

## 4. Restaurar la copia en el proyecto de prueba

Abre PowerShell y ejecuta el bloque siguiente. Te pedirá la cadena de conexión **del proyecto de prueba** con entrada oculta (nunca queda guardada):

```powershell
$env:PATH = "C:\Program Files\PostgreSQL\16\bin;$env:PATH"
$carpeta = "D:\DIZI-Respaldos\2026-12-07_2300"

$sec = Read-Host -Prompt "Pega la cadena postgresql:// del proyecto DE PRUEBA" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
$dbUrlPrueba = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
[System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)

# Seguro anti-error: impedir restauracion accidental sobre produccion
if ($dbUrlPrueba -match 'zkqzdwxjthjdjchimmds') {
    $dbUrlPrueba = $null
    throw "DETENIDO: esa cadena apunta a PRODUCCION. Usa un proyecto de prueba."
}

try {
    Write-Host "1/3 Roles (opcional en Supabase gestionado)..." -ForegroundColor Cyan
    # En un proyecto Supabase nuevo, los roles base (anon, authenticated, service_role) ya existen.
    # Solo aplica 01_roles.sql si restauras en un Postgres propio desde cero:
    # psql $dbUrlPrueba -f (Join-Path $carpeta "db\01_roles.sql")

    Write-Host "2/3 Restaurando esquema..." -ForegroundColor Cyan
    psql $dbUrlPrueba -v ON_ERROR_STOP=0 -f (Join-Path $carpeta "db\02_esquema.sql")

    Write-Host "3/3 Restaurando datos..." -ForegroundColor Cyan
    psql $dbUrlPrueba -v ON_ERROR_STOP=0 -f (Join-Path $carpeta "db\03_datos.sql")
} finally {
    $dbUrlPrueba = $null
}
```

> **Nota sobre `ON_ERROR_STOP=0`:** en un proyecto de Supabase nuevo ya existen tablas internas de `auth` y `storage`, por lo que `02_esquema.sql` puede mostrar avisos de "ya existe" para esos esquemas mientras crea todas las tablas, funciones y políticas de `public`. Si quieres restaurar **solo `public`** en un proyecto Supabase nuevo, puedes verificar al final con los conteos del paso 5.

---

## 5. Verificar conteos (`stores`, `products`, `categories`, `orders`)

Con la misma conexión de prueba, corre esta consulta de verificación:

```powershell
$sec = Read-Host -Prompt "Pega de nuevo la cadena postgresql:// del proyecto DE PRUEBA" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
$dbUrlPrueba = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
[System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)

if ($dbUrlPrueba -match 'zkqzdwxjthjdjchimmds') {
    $dbUrlPrueba = $null
    throw "DETENIDO: usa solo el proyecto de prueba."
}

$sql = @"
SELECT 'stores'     AS tabla, COUNT(*) AS filas FROM public.stores
UNION ALL
SELECT 'products'   AS tabla, COUNT(*) AS filas FROM public.products
UNION ALL
SELECT 'categories' AS tabla, COUNT(*) AS filas FROM public.categories
UNION ALL
SELECT 'orders'     AS tabla, COUNT(*) AS filas FROM public.orders
ORDER BY tabla;
"@

try {
    psql $dbUrlPrueba -c $sql
} finally {
    $dbUrlPrueba = $null
}
```

### Qué deberías ver
Una tabla con los conteos reales de las 4 tablas principales:
- `categories`: > 0
- `orders`: >= 0 (el total real de pedidos)
- `products`: ~800+ (según el estado actual de DIZI)
- `stores`: ~70+ (según el estado actual de DIZI)

Compara esos números con los que ves en `/super/tiendas` o en el último registro de `FUENTE-DE-VERDAD.md`. Si coinciden (salvo actividad posterior a la hora del respaldo), **la copia está comprobada**.

---

## 6. Verificar las fotos respaldadas

Las fotos se listan desde `storage.objects` y se descargan por su URL pública (sin clave de Storage). Comprueba que la carpeta `fotos\images` tiene las carpetas de las tiendas (`s_*`), que `RESUMEN.txt` no reporta fallidas pendientes y que una foto cualquiera abre correctamente:

```powershell
$carpeta = "D:\DIZI-Respaldos\2026-12-07_2300"
$fotos = Get-ChildItem (Join-Path $carpeta "fotos\images") -File -Recurse
Write-Host "Fotos respaldadas: $($fotos.Count)"
Write-Host "Tamano total:      $([math]::Round((($fotos | Measure-Object Length -Sum).Sum / 1MB), 2)) MB"
```

---

## 7. Limpiar al terminar

Cuando termines la prueba, **borra el proyecto temporal** en Supabase (Settings → General → Delete project) o borra la base local (`dropdb -U postgres dizi_restore_test`) para no ocupar cuota ni confundirlo después con producción.
