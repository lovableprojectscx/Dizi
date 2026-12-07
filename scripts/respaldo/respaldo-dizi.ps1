<#
.SYNOPSIS
    Respaldo local de DIZI (base de datos PostgreSQL/Supabase + fotos del bucket images).

.DESCRIPTION
    Crea una copia de seguridad completa en D:\DIZI-Respaldos\AAAA-MM-DD_HHmm\ (fuera del repositorio).
    - Pide UN SOLO DATO: la cadena de conexion de PostgreSQL con entrada oculta.
    - NUNCA guarda contraseñas ni cadenas de conexion en archivos, logs ni historial.
    - Base de datos: usa `supabase db dump` (si la CLI y Docker estan activos) o `pg_dump` (roles, esquema y datos por separado).
    - Fotos: obtiene la lista desde `storage.objects` con `psql` (misma conexion, sin clave de Storage)
      y descarga cada archivo por su URL publica (Supabase Storage o Bunny CDN, sin cabeceras de clave).
    - Si una foto falla, reintenta 2 veces, sigue con las demas y la registra en `RESUMEN.txt`.
    - Genera `SHA256SUMS.txt` y `RESUMEN.txt` con tamaños y conteos.
    - Borra copias antiguas de mas de 8 semanas (56 dias) unicamente dentro de la carpeta destino configurada.

.PARAMETER DestinoBase
    Carpeta raiz donde se guardan las copias. Por defecto: D:\DIZI-Respaldos

.PARAMETER ProyectoRef
    Referencia publica del proyecto de Supabase (sin claves). Por defecto: zkqzdwxjthjdjchimmds

.PARAMETER Bucket
    Nombre del bucket publico de fotos a respaldar. Por defecto: images

.PARAMETER CdnBaseUrl
    Opcional. URL base de Bunny CDN (ej. https://tu-zona.b-cdn.net) para descargar las fotos desde el CDN
    con respaldo automatico a la URL publica de Supabase Storage si algun archivo falla.

.PARAMETER MotorDb
    Motor para respaldar la base: 'auto' (por defecto), 'supabase' o 'pg_dump'.

.PARAMETER RetencionSemanas
    Numero de semanas a conservar antes de borrar copias viejas. Por defecto: 8 (56 dias).

.PARAMETER SoloBase
    Respalda solo la base de datos y omite las fotos.

.PARAMETER SoloFotos
    Respalda solo las fotos (listadas desde `storage.objects`) y omite el dump de la base de datos.

.PARAMETER StoragePublicBaseUrl
    Opcional (pruebas en seco). URL base publica para descargar objetos del bucket sin clave.

.PARAMETER DbUrlSecure
    Opcional. Cadena de conexion como SecureString para ejecucion automatizada en memoria (nunca texto plano).

.PARAMETER PostgresBinDir
    Opcional. Ruta explicita a la carpeta bin de PostgreSQL (por defecto elige la version mas alta instalada).

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\respaldo\respaldo-dizi.ps1
#>

[CmdletBinding()]
param(
    [string]$DestinoBase = "D:\DIZI-Respaldos",
    [string]$ProyectoRef = "zkqzdwxjthjdjchimmds",
    [string]$Bucket = "images",
    [string]$CdnBaseUrl = "",
    [ValidateSet("auto", "supabase", "pg_dump")]
    [string]$MotorDb = "auto",
    [int]$RetencionSemanas = 8,
    [switch]$SoloBase,
    [switch]$SoloFotos,
    [string]$StoragePublicBaseUrl = "",
    [System.Security.SecureString]$DbUrlSecure = $null,
    [string]$PostgresBinDir = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# Habilitar TLS 1.2 en Windows PowerShell 5.1
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
} catch {
    # En PowerShell moderno TLS 1.2/1.3 ya viene activo
}

if ($SoloBase -and $SoloFotos) {
    throw "No puedes usar -SoloBase y -SoloFotos al mismo tiempo."
}

if ($RetencionSemanas -lt 1) {
    throw "-RetencionSemanas debe ser al menos 1."
}

if ($Bucket -notmatch '^[a-zA-Z0-9_-]+$') {
    throw "Nombre de bucket invalido: '$Bucket'."
}

#region Utilidades de seguridad y formato

function Convert-SecureStringToPlainText {
    param([Parameter(Mandatory = $true)][System.Security.SecureString]$SecureValue)
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    } finally {
        if ($bstr -ne [IntPtr]::Zero) {
            [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        }
    }
}

function Format-Bytes {
    param([long]$Bytes)
    if ($Bytes -ge 1GB) { return ("{0:N2} GB" -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ("{0:N2} MB" -f ($Bytes / 1MB)) }
    if ($Bytes -ge 1KB) { return ("{0:N2} KB" -f ($Bytes / 1KB)) }
    return "$Bytes B"
}

function Assert-DestinoFueraDelRepo {
    param([string]$RutaDestino)
    $fullDestino = [System.IO.Path]::GetFullPath($RutaDestino).TrimEnd('\')
    $repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\..")).TrimEnd('\')
    if ($fullDestino.Equals($repoRoot, [System.StringComparison]::OrdinalIgnoreCase) -or
        $fullDestino.StartsWith($repoRoot + "\", [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "La carpeta destino ($fullDestino) no puede estar dentro del repositorio ($repoRoot). Usa D:\DIZI-Respaldos."
    }
}

function Parse-PostgresUri {
    param([string]$UriString)
    $trimmed = $UriString.Trim()
    if (-not ($trimmed -match '^postgres(ql)?://')) {
        throw "La cadena de conexion debe empezar con postgresql:// o postgres://"
    }

    # Parseo manual seguro para tolerar caracteres especiales en la contraseña
    $sinEsquema = $trimmed -replace '^postgres(ql)?://', ''
    $lastAt = $sinEsquema.LastIndexOf('@')
    if ($lastAt -lt 1) {
        throw "Formato invalido de cadena de conexion (falta usuario:contraseña@host)."
    }

    $userInfo = $sinEsquema.Substring(0, $lastAt)
    $hostAndRest = $sinEsquema.Substring($lastAt + 1)

    $firstColon = $userInfo.IndexOf(':')
    if ($firstColon -lt 0) {
        $pgUser = [System.Uri]::UnescapeDataString($userInfo)
        $pgPass = ""
    } else {
        $pgUser = [System.Uri]::UnescapeDataString($userInfo.Substring(0, $firstColon))
        $pgPass = [System.Uri]::UnescapeDataString($userInfo.Substring($firstColon + 1))
    }

    $queryPart = ""
    $qIndex = $hostAndRest.IndexOf('?')
    if ($qIndex -ge 0) {
        $queryPart = $hostAndRest.Substring($qIndex + 1)
        $hostAndRest = $hostAndRest.Substring(0, $qIndex)
    }

    $slashIndex = $hostAndRest.IndexOf('/')
    if ($slashIndex -ge 0) {
        $hostPort = $hostAndRest.Substring(0, $slashIndex)
        $pgDb = [System.Uri]::UnescapeDataString($hostAndRest.Substring($slashIndex + 1))
    } else {
        $hostPort = $hostAndRest
        $pgDb = "postgres"
    }
    if ([string]::IsNullOrWhiteSpace($pgDb)) {
        $pgDb = "postgres"
    }

    $pgHost = $hostPort
    $pgPort = "5432"
    if ($hostPort -match '^\[([^\]]+)\]:(\d+)$') {
        $pgHost = $Matches[1]
        $pgPort = $Matches[2]
    } elseif ($hostPort -match '^([^:]+):(\d+)$') {
        $pgHost = $Matches[1]
        $pgPort = $Matches[2]
    }

    $sslMode = ""
    if (-not [string]::IsNullOrWhiteSpace($queryPart)) {
        foreach ($pair in ($queryPart -split '&')) {
            if ($pair -match '^sslmode=(.+)$') {
                $sslMode = [System.Uri]::UnescapeDataString($Matches[1])
            }
        }
    }

    return @{
        Host     = $pgHost
        Port     = $pgPort
        User     = $pgUser
        Password = $pgPass
        Database = $pgDb
        SslMode  = $sslMode
    }
}

function Get-PgDumpVersionInfo {
    param([Parameter(Mandatory = $true)][string]$BinDir)

    $pgDumpExe = Join-Path $BinDir "pg_dump.exe"
    if (-not (Test-Path $pgDumpExe)) {
        $pgDumpExe = Join-Path $BinDir "pg_dump"
    }
    if (-not (Test-Path $pgDumpExe)) {
        return $null
    }

    try {
        $salida = & $pgDumpExe --version 2>$null
        if ($LASTEXITCODE -ne 0 -or -not $salida) {
            return $null
        }
        $raw = (($salida | Select-Object -First 1) -as [string]).Trim()
        if ($raw -match '(\d+)(?:\.(\d+))?(?:\.(\d+))?') {
            $major = [int]$Matches[1]
            $minor = if ($Matches.ContainsKey(2) -and $Matches[2]) { [int]$Matches[2] } else { 0 }
            $patch = if ($Matches.ContainsKey(3) -and $Matches[3]) { [int]$Matches[3] } else { 0 }
            $versionText = if ($Matches.ContainsKey(3) -and $Matches[3]) {
                "$major.$minor.$patch"
            } elseif ($Matches.ContainsKey(2) -and $Matches[2]) {
                "$major.$minor"
            } else {
                "$major"
            }
            $sortScore = ([long]$major * 100000000L) + ([long]$minor * 10000L) + [long]$patch

            return @{
                BinDir      = $BinDir
                Raw         = $raw
                Major       = $major
                Minor       = $minor
                Patch       = $patch
                VersionText = $versionText
                SortScore   = $sortScore
            }
        }
    } catch {
        return $null
    }
    return $null
}

function Find-PostgresBinDir {
    $rutasBrutas = New-Object System.Collections.Generic.List[string]

    foreach ($cmdName in @("pg_dump.exe", "pg_dump")) {
        $cmds = @(Get-Command $cmdName -All -ErrorAction SilentlyContinue)
        foreach ($cmd in $cmds) {
            if ($cmd.PSObject.Properties['Source'] -and $cmd.Source) {
                $rutasBrutas.Add((Split-Path -Parent $cmd.Source))
            }
        }
    }

    $baseDirs = New-Object System.Collections.Generic.List[string]
    $baseDirs.Add("C:\Program Files\PostgreSQL")
    $baseDirs.Add("C:\Program Files (x86)\PostgreSQL")
    if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
        $baseDirs.Add((Join-Path $env:LOCALAPPDATA "Programs\PostgreSQL"))
    }
    $baseDirs.Add("C:\PostgreSQL")

    foreach ($baseDir in $baseDirs) {
        if (Test-Path $baseDir) {
            $subDirs = @(Get-ChildItem -Path $baseDir -Directory -ErrorAction SilentlyContinue)
            foreach ($dir in $subDirs) {
                $rutasBrutas.Add((Join-Path $dir.FullName "bin"))
                $rutasBrutas.Add($dir.FullName)
            }
        }
    }

    $vistas = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
    $candidatos = New-Object System.Collections.Generic.List[hashtable]

    foreach ($ruta in $rutasBrutas) {
        if ([string]::IsNullOrWhiteSpace($ruta) -or -not (Test-Path $ruta)) { continue }
        $fullDir = [System.IO.Path]::GetFullPath($ruta).TrimEnd('\')
        if (-not $vistas.Add($fullDir)) { continue }

        $info = Get-PgDumpVersionInfo -BinDir $fullDir
        if ($null -ne $info) {
            $candidatos.Add($info)
        }
    }

    if ($candidatos.Count -eq 0) {
        return $null
    }

    $ganador = $candidatos |
        Sort-Object -Property @{ Expression = { $_.SortScore }; Descending = $true }, @{ Expression = { $_.BinDir }; Descending = $false } |
        Select-Object -First 1

    return $ganador.BinDir
}

function Resolve-ActivePostgresBinDir {
    param([string]$ExplicitBinDir = "")

    if (-not [string]::IsNullOrWhiteSpace($ExplicitBinDir)) {
        if (-not (Test-Path $ExplicitBinDir)) {
            throw "La carpeta -PostgresBinDir no existe: $ExplicitBinDir"
        }
        $fullDir = [System.IO.Path]::GetFullPath($ExplicitBinDir).TrimEnd('\')
        $info = Get-PgDumpVersionInfo -BinDir $fullDir
        if ($null -eq $info) {
            throw "No se encontro un pg_dump ejecutable valido en -PostgresBinDir: $fullDir"
        }
        return $fullDir
    }

    return (Find-PostgresBinDir)
}

function Test-DockerDisponible {
    $dockerCmd = Get-Command "docker" -ErrorAction SilentlyContinue
    if (-not $dockerCmd) { return $false }
    try {
        $null = & $dockerCmd.Source info --format "{{.ServerVersion}}" 2>$null
        return ($LASTEXITCODE -eq 0)
    } catch {
        return $false
    }
}

function Find-SupabaseCli {
    $cmd = Get-Command "supabase" -ErrorAction SilentlyContinue
    if ($cmd) {
        return @{
            Executable = $cmd.Source
            PrefixArgs = @()
            Display    = "supabase"
        }
    }
    $npxCmd = Get-Command "npx.cmd" -ErrorAction SilentlyContinue
    if ($npxCmd) {
        return @{
            Executable = $npxCmd.Source
            PrefixArgs = @("--yes", "supabase")
            Display    = "npx supabase"
        }
    }
    return $null
}

function Clear-PgEnv {
    $vars = @("PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGSSLMODE")
    foreach ($v in $vars) {
        Remove-Item -Path ("Env:" + $v) -ErrorAction SilentlyContinue
    }
}

function Set-PgEnvFromParsed {
    param([hashtable]$Parsed)
    $env:PGHOST     = $Parsed.Host
    $env:PGPORT     = $Parsed.Port
    $env:PGUSER     = $Parsed.User
    $env:PGPASSWORD = $Parsed.Password
    $env:PGDATABASE = $Parsed.Database
    if (-not [string]::IsNullOrWhiteSpace($Parsed.SslMode)) {
        $env:PGSSLMODE = $Parsed.SslMode
    }
}

#endregion

#region Respaldo de base de datos

function Resolve-DatabaseBackupMotor {
    param(
        [string]$MotorSolicitado,
        [string]$PgBinDir
    )

    $supabaseCli = Find-SupabaseCli
    $dockerOk    = Test-DockerDisponible

    if ($MotorSolicitado -eq "supabase") {
        if (-not $supabaseCli) {
            throw "Se solicito -MotorDb supabase pero no se encontro Supabase CLI. Instalala con: npm install -g supabase (o usa -MotorDb pg_dump)."
        }
        if (-not $dockerOk) {
            throw "supabase db dump requiere Docker Desktop encendido. Abre Docker Desktop o usa -MotorDb pg_dump."
        }
        return @{
            Motor       = "supabase"
            SupabaseCli = $supabaseCli
        }
    } elseif ($MotorSolicitado -eq "pg_dump") {
        if (-not $PgBinDir) {
            throw "Se solicito -MotorDb pg_dump pero no se encontro pg_dump.exe. Instalalo con: winget install PostgreSQL.PostgreSQL.17"
        }
        return @{
            Motor       = "pg_dump"
            SupabaseCli = $supabaseCli
        }
    } else {
        # Modo auto: usa supabase db dump si CLI + Docker estan listos; si no, pg_dump nativo (sin Docker)
        if ($supabaseCli -and $dockerOk) {
            return @{
                Motor       = "supabase"
                SupabaseCli = $supabaseCli
            }
        } elseif ($PgBinDir) {
            return @{
                Motor       = "pg_dump"
                SupabaseCli = $supabaseCli
            }
        } else {
            throw @"
No se encontro ninguna herramienta lista para respaldar la base de datos.
Instala UNA de estas dos opciones y vuelve a correr el script:
  Opcion 1 (recomendada, no requiere Docker):
    winget install PostgreSQL.PostgreSQL.17
  Opcion 2 (Supabase CLI + Docker Desktop abierto):
    npm install -g supabase
"@
        }
    }
}

function Assert-PgClientCompatibleWithServer {
    param(
        [Parameter(Mandatory = $true)][string]$PgBinDir,
        [Parameter(Mandatory = $true)][string]$DbUrlPlain
    )

    $pgInfo = Get-PgDumpVersionInfo -BinDir $PgBinDir
    if ($null -eq $pgInfo) {
        throw "No se pudo verificar la version de pg_dump en $PgBinDir."
    }

    $psqlExe = Join-Path $PgBinDir "psql.exe"
    if (-not (Test-Path $psqlExe)) {
        $psqlExe = Join-Path $PgBinDir "psql"
    }
    if (-not (Test-Path $psqlExe)) {
        throw "No se encontro psql.exe en $PgBinDir para verificar la version del servidor."
    }

    $parsed = Parse-PostgresUri -UriString $DbUrlPlain
    try {
        Set-PgEnvFromParsed -Parsed $parsed
        $salida = & $psqlExe -t -A -c "SHOW server_version_num;" 2>&1
        $exitCode = $LASTEXITCODE
    } finally {
        Clear-PgEnv
        $parsed.Password = $null
    }

    $lineas = @($salida | ForEach-Object { ($_ -as [string]).Trim() } | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    if ($exitCode -ne 0) {
        $detalle = ($lineas -join " ")
        throw "No se pudo conectar o consultar la version del servidor PostgreSQL (codigo $exitCode): $detalle"
    }

    $versionNumLinea = $lineas | Where-Object { $_ -match '^\d+$' } | Select-Object -First 1
    if (-not $versionNumLinea) {
        throw "El servidor no devolvio un valor valido para SHOW server_version_num: $($lineas -join ' ')"
    }

    $serverVersionNum = [int]$versionNumLinea
    $serverMajor = [int][math]::Floor($serverVersionNum / 10000)

    Write-Host "[BD] Cliente pg_dump: $($pgInfo.VersionText) | Servidor PostgreSQL: $serverMajor (server_version_num=$serverVersionNum)" -ForegroundColor Cyan

    if ($pgInfo.Major -lt $serverMajor) {
        throw "Tu pg_dump es $($pgInfo.Major) y la base es $serverMajor. Instala PostgreSQL ${serverMajor}: winget install PostgreSQL.PostgreSQL.${serverMajor} (o desde https://www.postgresql.org/download/windows/)."
    }

    return @{
        ClientInfo       = $pgInfo
        ServerVersionNum = $serverVersionNum
        ServerMajor      = $serverMajor
    }
}

function Invoke-DatabaseBackup {
    param(
        [string]$DbDir,
        [string]$MotorSolicitado,
        [string]$DbUrlPlain,
        [string]$PgBinDir = "",
        [switch]$SkipVersionCheck
    )

    if ([string]::IsNullOrWhiteSpace($PgBinDir)) {
        $PgBinDir = Find-PostgresBinDir
    }

    $resolucionMotor = Resolve-DatabaseBackupMotor -MotorSolicitado $MotorSolicitado -PgBinDir $PgBinDir
    $motorElegido = $resolucionMotor.Motor
    $supabaseCli  = $resolucionMotor.SupabaseCli

    if (($motorElegido -eq "pg_dump") -and (-not $SkipVersionCheck)) {
        $null = Assert-PgClientCompatibleWithServer -PgBinDir $PgBinDir -DbUrlPlain $DbUrlPlain
    }

    New-Item -ItemType Directory -Path $DbDir -Force | Out-Null

    $rolesFile  = Join-Path $DbDir "01_roles.sql"
    $schemaFile = Join-Path $DbDir "02_esquema.sql"
    $dataFile   = Join-Path $DbDir "03_datos.sql"

    Write-Host "[BD] Motor seleccionado: $motorElegido" -ForegroundColor Cyan

    $notas = New-Object System.Collections.Generic.List[string]

    if ($motorElegido -eq "supabase") {
        Write-Host "[BD] 1/3 Exportando roles con $($supabaseCli.Display) db dump..." -ForegroundColor Gray
        $argsRoles = @($supabaseCli.PrefixArgs + @("db", "dump", "--db-url", $DbUrlPlain, "--role-only", "-f", $rolesFile))
        & $supabaseCli.Executable @argsRoles
        if ($LASTEXITCODE -ne 0) {
            $notas.Add("Aviso: supabase db dump --role-only devolvio codigo $LASTEXITCODE (comun en plan gratis por permisos de cluster). Se continua con esquema y datos.")
            Set-Content -Path $rolesFile -Value "-- Aviso: no se pudieron exportar roles con supabase db dump --role-only (codigo $LASTEXITCODE)." -Encoding UTF8
        }

        Write-Host "[BD] 2/3 Exportando esquema con $($supabaseCli.Display) db dump..." -ForegroundColor Gray
        $argsSchema = @($supabaseCli.PrefixArgs + @("db", "dump", "--db-url", $DbUrlPlain, "-f", $schemaFile))
        & $supabaseCli.Executable @argsSchema
        if ($LASTEXITCODE -ne 0) {
            throw "Fallo la exportacion del esquema con supabase db dump (codigo $LASTEXITCODE)."
        }

        Write-Host "[BD] 3/3 Exportando datos con $($supabaseCli.Display) db dump..." -ForegroundColor Gray
        $argsData = @($supabaseCli.PrefixArgs + @("db", "dump", "--db-url", $DbUrlPlain, "--data-only", "--use-copy", "-f", $dataFile))
        & $supabaseCli.Executable @argsData
        if ($LASTEXITCODE -ne 0) {
            throw "Fallo la exportacion de datos con supabase db dump (codigo $LASTEXITCODE)."
        }
    } else {
        $pgDump    = Join-Path $PgBinDir "pg_dump.exe"
        $pgDumpAll = Join-Path $PgBinDir "pg_dumpall.exe"
        $psqlExe   = Join-Path $PgBinDir "psql.exe"

        $parsed = Parse-PostgresUri -UriString $DbUrlPlain
        try {
            Set-PgEnvFromParsed -Parsed $parsed

            # Detectar que esquemas objetivo existen en la base (en Supabase: public, auth, storage; en Postgres local: public/storage)
            $esquemasDeseados = @("public", "auth", "storage")
            $esquemasPresentes = @()
            if (Test-Path $psqlExe) {
                $queryEsquemas = "SELECT schema_name FROM information_schema.schemata WHERE schema_name IN ('public','auth','storage') ORDER BY schema_name;"
                $salidaEsquemas = & $psqlExe -t -A -c $queryEsquemas 2>$null
                if ($LASTEXITCODE -eq 0 -and $salidaEsquemas) {
                    foreach ($linea in $salidaEsquemas) {
                        $s = ($linea -as [string]).Trim()
                        if ($esquemasDeseados -contains $s) {
                            $esquemasPresentes += $s
                        }
                    }
                }
            }
            if ($esquemasPresentes.Count -eq 0) {
                $esquemasPresentes = @("public")
            }
            Write-Host "[BD] Esquemas detectados: $($esquemasPresentes -join ', ')" -ForegroundColor Gray

            # 1/3 Roles
            Write-Host "[BD] 1/3 Exportando roles con pg_dumpall..." -ForegroundColor Gray
            $rolesOk = $false
            if (Test-Path $pgDumpAll) {
                $null = & $pgDumpAll --roles-only --no-role-passwords --file="$rolesFile" 2>&1
                if ($LASTEXITCODE -eq 0 -and (Test-Path $rolesFile) -and (Get-Item $rolesFile).Length -gt 0) {
                    $rolesOk = $true
                }
            }
            if (-not $rolesOk) {
                $notas.Add("Aviso: pg_dumpall --roles-only no tuvo permisos en el servidor (normal en Supabase plan gratis). Se exporto listado informativo de roles.")
                if (Test-Path $psqlExe) {
                    $rolesInfo = & $psqlExe -t -A -c "SELECT '-- rol: ' || rolname FROM pg_roles WHERE rolname NOT LIKE 'pg_%' ORDER BY rolname;" 2>$null
                    if ($LASTEXITCODE -eq 0 -and $rolesInfo) {
                        $header = @("-- Listado de roles (pg_dumpall restringido por permisos del proveedor)")
                        Set-Content -Path $rolesFile -Value ($header + $rolesInfo) -Encoding UTF8
                    } else {
                        Set-Content -Path $rolesFile -Value "-- Roles no exportados (permisos del proveedor)." -Encoding UTF8
                    }
                } else {
                    Set-Content -Path $rolesFile -Value "-- Roles no exportados (pg_dumpall/psql no disponible)." -Encoding UTF8
                }
            }

            $schemaArgs = @()
            foreach ($esq in $esquemasPresentes) {
                $schemaArgs += "--schema=$esq"
            }

            # 2/3 Esquema
            Write-Host "[BD] 2/3 Exportando esquema con pg_dump..." -ForegroundColor Gray
            $argsSchema = @("--schema-only", "--no-owner", "--no-privileges", "--encoding=UTF8") + $schemaArgs + @("--file=$schemaFile")
            & $pgDump @argsSchema
            if ($LASTEXITCODE -ne 0) {
                throw "Fallo pg_dump (esquema) con codigo $LASTEXITCODE."
            }

            # 3/3 Datos
            Write-Host "[BD] 3/3 Exportando datos con pg_dump..." -ForegroundColor Gray
            $argsData = @("--data-only", "--no-owner", "--no-privileges", "--encoding=UTF8") + $schemaArgs + @("--file=$dataFile")
            & $pgDump @argsData
            if ($LASTEXITCODE -ne 0) {
                throw "Fallo pg_dump (datos) con codigo $LASTEXITCODE."
            }
        } finally {
            Clear-PgEnv
            $parsed.Password = $null
        }
    }

    $archivosBd = @($rolesFile, $schemaFile, $dataFile | ForEach-Object { Get-Item $_ })
    $bytesBd = ($archivosBd | Measure-Object -Property Length -Sum).Sum
    if ($null -eq $bytesBd) { $bytesBd = 0 }

    return @{
        Motor     = $motorElegido
        Archivos  = $archivosBd
        Bytes     = [long]$bytesBd
        Notas     = $notas
    }
}

#endregion

#region Respaldo de fotos (lista desde storage.objects + descarga publica sin clave)

function Get-StorageObjectsFromDb {
    param(
        [string]$DbUrlPlain,
        [string]$BucketName,
        [string]$PgBinDir = ""
    )

    if ([string]::IsNullOrWhiteSpace($PgBinDir)) {
        $PgBinDir = Find-PostgresBinDir
    }
    if (-not $PgBinDir) {
        throw "No se encontro psql.exe para listar storage.objects. Instalalo con: winget install PostgreSQL.PostgreSQL.17"
    }
    $psqlExe = Join-Path $PgBinDir "psql.exe"
    if (-not (Test-Path $psqlExe)) {
        throw "No se encontro psql.exe en $PgBinDir."
    }

    $parsed = Parse-PostgresUri -UriString $DbUrlPlain
    $resultados = New-Object System.Collections.Generic.List[string]
    try {
        Set-PgEnvFromParsed -Parsed $parsed
        $sql = "SELECT name, COALESCE(metadata->>'size', ''), COALESCE(updated_at::text, '') FROM storage.objects WHERE bucket_id = '$BucketName' ORDER BY name;"
        $salida = & $psqlExe -t -A -F "`t" -c $sql
        if ($LASTEXITCODE -ne 0) {
            throw "Fallo la consulta de storage.objects con psql (codigo $LASTEXITCODE)."
        }

        foreach ($linea in @($salida)) {
            $texto = ($linea -as [string])
            if ([string]::IsNullOrWhiteSpace($texto)) { continue }
            $partes = $texto -split "`t", 3
            $name = $partes[0].Trim()
            if ([string]::IsNullOrWhiteSpace($name)) { continue }
            if ($name -eq ".emptyFolderPlaceholder" -or $name.EndsWith("/.emptyFolderPlaceholder")) { continue }
            $resultados.Add($name)
        }
    } finally {
        Clear-PgEnv
        $parsed.Password = $null
    }

    return $resultados
}

function ConvertTo-EncodedStoragePath {
    param([string]$RelativePath)
    $segmentos = $RelativePath -split '/'
    $codificados = foreach ($seg in $segmentos) {
        [System.Uri]::EscapeDataString($seg)
    }
    return ($codificados -join '/')
}

function Download-PublicFileWithRetry {
    param(
        [string]$Url,
        [string]$DestinoArchivo,
        [int]$Reintentos = 2
    )

    # 1 intento inicial + $Reintentos reintentos
    $totalIntentos = 1 + $Reintentos
    for ($intento = 1; $intento -le $totalIntentos; $intento++) {
        try {
            # Descarga publica directa sin cabeceras apikey ni Authorization
            Invoke-WebRequest -Uri $Url -OutFile $DestinoArchivo -UseBasicParsing -TimeoutSec 60
            return $true
        } catch {
            if (Test-Path $DestinoArchivo) {
                Remove-Item -LiteralPath $DestinoArchivo -Force -ErrorAction SilentlyContinue
            }
            if ($intento -lt $totalIntentos) {
                Start-Sleep -Milliseconds (400 * $intento)
            } else {
                return $false
            }
        }
    }
    return $false
}

function Invoke-PhotosBackup {
    param(
        [string]$FotosDir,
        [string]$DbUrlPlain,
        [string]$PublicBaseUrl,
        [string]$CdnUrl,
        [string]$BucketName,
        [string]$PgBinDir = ""
    )

    $bucketDir = Join-Path $FotosDir $BucketName
    New-Item -ItemType Directory -Path $bucketDir -Force | Out-Null

    Write-Host "[FOTOS] Listando archivos desde storage.objects (bucket '$BucketName')..." -ForegroundColor Cyan
    $rutas = @(Get-StorageObjectsFromDb -DbUrlPlain $DbUrlPlain -BucketName $BucketName -PgBinDir $PgBinDir)
    $totalListados = $rutas.Count
    Write-Host "[FOTOS] Encontrados: $totalListados archivo(s)." -ForegroundColor Cyan

    $descargados = 0
    $fallidos = New-Object System.Collections.Generic.List[string]
    $bytesTotales = [long]0
    $fullBucketDir = [System.IO.Path]::GetFullPath($bucketDir)

    $usaCdn = -not [string]::IsNullOrWhiteSpace($CdnUrl)
    $cdnClean = if ($usaCdn) { $CdnUrl.TrimEnd('/') } else { "" }
    $publicClean = $PublicBaseUrl.TrimEnd('/')

    $idx = 0
    foreach ($ruta in $rutas) {
        $idx++
        # Proteccion contra path traversal
        $rutaNormalizada = ($ruta -replace '\\', '/').TrimStart('/')
        if ($rutaNormalizada -match '(^|/)\.\.(/|$)') {
            $fallidos.Add("$ruta (ruta insegura omitida)")
            continue
        }

        $destinoLocal = [System.IO.Path]::GetFullPath((Join-Path $bucketDir ($rutaNormalizada -replace '/', '\')))
        if (-not $destinoLocal.StartsWith($fullBucketDir + "\", [System.StringComparison]::OrdinalIgnoreCase)) {
            $fallidos.Add("$ruta (fuera de carpeta destino)")
            continue
        }

        $carpetaPadre = Split-Path -Parent $destinoLocal
        if (-not (Test-Path $carpetaPadre)) {
            New-Item -ItemType Directory -Path $carpetaPadre -Force | Out-Null
        }

        $encodedPath = ConvertTo-EncodedStoragePath -RelativePath $rutaNormalizada
        $ok = $false

        if ($usaCdn) {
            $urlCdn = "$cdnClean/$encodedPath"
            $ok = Download-PublicFileWithRetry -Url $urlCdn -DestinoArchivo $destinoLocal -Reintentos 1
        }

        if (-not $ok) {
            $urlPublica = "$publicClean/$encodedPath"
            $ok = Download-PublicFileWithRetry -Url $urlPublica -DestinoArchivo $destinoLocal -Reintentos 2
        }

        if ($ok -and (Test-Path $destinoLocal)) {
            $descargados++
            $bytesTotales += (Get-Item $destinoLocal).Length
        } else {
            $fallidos.Add($ruta)
        }

        if (($idx % 100 -eq 0) -or ($idx -eq $totalListados)) {
            Write-Host "[FOTOS] Progreso: $idx / $totalListados (OK: $descargados, fallidos: $($fallidos.Count))" -ForegroundColor Gray
        }
    }

    return @{
        Listados    = $totalListados
        Descargados = $descargados
        Fallidos    = $fallidos
        Bytes       = $bytesTotales
    }
}

#endregion

#region Integridad (SHA256) y retencion (8 semanas)

function Write-Sha256Manifest {
    param([string]$CarpetaRespaldo)

    $manifestPath = Join-Path $CarpetaRespaldo "SHA256SUMS.txt"
    $fullBase = [System.IO.Path]::GetFullPath($CarpetaRespaldo).TrimEnd('\')

    $archivos = @(Get-ChildItem -Path $CarpetaRespaldo -File -Recurse |
        Where-Object { $_.FullName -ne $manifestPath -and $_.Name -ne "RESUMEN.txt" } |
        Sort-Object FullName)

    $lineas = New-Object System.Collections.Generic.List[string]
    foreach ($archivo in $archivos) {
        $hash = (Get-FileHash -LiteralPath $archivo.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        $rel = $archivo.FullName.Substring($fullBase.Length + 1) -replace '\\', '/'
        $lineas.Add("$hash  $rel")
    }

    Set-Content -Path $manifestPath -Value $lineas -Encoding UTF8
    return @{
        Ruta          = $manifestPath
        TotalArchivos = $archivos.Count
    }
}

function Remove-OldBackups {
    param(
        [string]$RaizRespaldos,
        [int]$Semanas,
        [string]$NombreCarpetaActual
    )

    $eliminadas = New-Object System.Collections.Generic.List[string]
    if (-not (Test-Path $RaizRespaldos)) {
        return $eliminadas
    }

    $limite = (Get-Date).AddDays(-7 * $Semanas)
    $patron = '^\d{4}-\d{2}-\d{2}_\d{4}$'

    $subcarpetas = Get-ChildItem -Path $RaizRespaldos -Directory -ErrorAction SilentlyContinue
    foreach ($dir in $subcarpetas) {
        if ($dir.Name -eq $NombreCarpetaActual) { continue }
        if ($dir.Name -notmatch $patron) { continue }

        $fechaCarpeta = [datetime]::MinValue
        $parseOk = [datetime]::TryParseExact(
            $dir.Name,
            "yyyy-MM-dd_HHmm",
            [System.Globalization.CultureInfo]::InvariantCulture,
            [System.Globalization.DateTimeStyles]::None,
            [ref]$fechaCarpeta
        )

        if ($parseOk -and ($fechaCarpeta -lt $limite)) {
            Remove-Item -LiteralPath $dir.FullName -Recurse -Force
            $eliminadas.Add($dir.Name)
        }
    }

    return $eliminadas
}

#endregion

#region Flujo principal

Assert-DestinoFueraDelRepo -RutaDestino $DestinoBase

$ahora = Get-Date
$nombreCarpeta = $ahora.ToString("yyyy-MM-dd_HHmm")
$carpetaRespaldo = Join-Path $DestinoBase $nombreCarpeta

$pgBinDirActivo = Resolve-ActivePostgresBinDir -ExplicitBinDir $PostgresBinDir
$pgInfoActivo = if ($pgBinDirActivo) { Get-PgDumpVersionInfo -BinDir $pgBinDirActivo } else { $null }

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  RESPALDO LOCAL DE DIZI" -ForegroundColor Cyan
Write-Host "  Destino: $carpetaRespaldo" -ForegroundColor Cyan
if ($null -ne $pgInfoActivo) {
    Write-Host "  pg_dump: $($pgInfoActivo.Raw) ($pgBinDirActivo)" -ForegroundColor Cyan
} else {
    Write-Host "  pg_dump: no encontrado (requiere PostgreSQL 17)" -ForegroundColor Yellow
}
Write-Host "=====================================================" -ForegroundColor Cyan

# Pedir UN SOLO DATO (cadena de PostgreSQL) con entrada oculta antes de crear carpetas
$dbUrlPlain = $null

try {
    if ($null -eq $DbUrlSecure) {
        Write-Host ""
        Write-Host "Pega la cadena de conexion de PostgreSQL (postgresql://...)." -ForegroundColor Yellow
        Write-Host "Solo se pide este dato. La entrada esta oculta y NUNCA se guarda en disco ni en logs." -ForegroundColor DarkGray
        $DbUrlSecure = Read-Host -Prompt "Cadena de conexion PostgreSQL" -AsSecureString
    }
    $dbUrlPlain = Convert-SecureStringToPlainText -SecureValue $DbUrlSecure
    if ([string]::IsNullOrWhiteSpace($dbUrlPlain)) {
        throw "No se ingreso la cadena de conexion de PostgreSQL."
    }

    # Verificar compatibilidad de version antes de crear carpetas de respaldo
    if (-not $SoloFotos) {
        $resolucionPrevia = Resolve-DatabaseBackupMotor -MotorSolicitado $MotorDb -PgBinDir $pgBinDirActivo
        if ($resolucionPrevia.Motor -eq "pg_dump") {
            $null = Assert-PgClientCompatibleWithServer -PgBinDir $pgBinDirActivo -DbUrlPlain $dbUrlPlain
        }
    }

    # Crear carpeta de respaldo solo despues de validar conexion y version
    New-Item -ItemType Directory -Path $carpetaRespaldo -Force | Out-Null

    $resBd = $null
    $resFotos = $null

    if (-not $SoloFotos) {
        $dbDir = Join-Path $carpetaRespaldo "db"
        $resBd = Invoke-DatabaseBackup -DbDir $dbDir -MotorSolicitado $MotorDb -DbUrlPlain $dbUrlPlain -PgBinDir $pgBinDirActivo -SkipVersionCheck
    }

    if (-not $SoloBase) {
        $pubBase = if (-not [string]::IsNullOrWhiteSpace($StoragePublicBaseUrl)) {
            $StoragePublicBaseUrl
        } else {
            "https://$ProyectoRef.supabase.co/storage/v1/object/public/$Bucket"
        }

        $fotosDir = Join-Path $carpetaRespaldo "fotos"
        $resFotos = Invoke-PhotosBackup `
            -FotosDir $fotosDir `
            -DbUrlPlain $dbUrlPlain `
            -PublicBaseUrl $pubBase `
            -CdnUrl $CdnBaseUrl `
            -BucketName $Bucket `
            -PgBinDir $pgBinDirActivo
    }

    Write-Host ""
    Write-Host "[SHA256] Calculando hashes de integridad..." -ForegroundColor Cyan
    $resSha = Write-Sha256Manifest -CarpetaRespaldo $carpetaRespaldo

    # Limpieza de copias de mas de RetencionSemanas (solo dentro de $DestinoBase)
    $eliminadas = @(Remove-OldBackups -RaizRespaldos $DestinoBase -Semanas $RetencionSemanas -NombreCarpetaActual $nombreCarpeta)

    $bytesTotal = [long]0
    if ($null -ne $resBd) { $bytesTotal += $resBd.Bytes }
    if ($null -ne $resFotos) { $bytesTotal += $resFotos.Bytes }

    $lineasResumen = New-Object System.Collections.Generic.List[string]
    $lineasResumen.Add("RESPALDO LOCAL DE DIZI — RESUMEN")
    $lineasResumen.Add("Fecha:            $($ahora.ToString('yyyy-MM-dd HH:mm:ss'))")
    $lineasResumen.Add("Carpeta:          $carpetaRespaldo")
    $lineasResumen.Add("Retencion:        $RetencionSemanas semanas ($($RetencionSemanas * 7) dias)")
    $lineasResumen.Add("")

    if ($null -ne $resBd) {
        $lineasResumen.Add("BASE DE DATOS (motor: $($resBd.Motor)):")
        foreach ($f in $resBd.Archivos) {
            $lineasResumen.Add("  - db/$($f.Name): $(Format-Bytes -Bytes $f.Length)")
        }
        $lineasResumen.Add("  Subtotal BD: $(Format-Bytes -Bytes $resBd.Bytes)")
        foreach ($n in $resBd.Notas) {
            $lineasResumen.Add("  * $n")
        }
        $lineasResumen.Add("")
    }

    if ($null -ne $resFotos) {
        $origenFotos = if (-not [string]::IsNullOrWhiteSpace($CdnBaseUrl)) { "Bunny CDN con fallback a URL publica de Supabase Storage (sin clave)" } else { "URL publica de Supabase Storage (sin clave)" }
        $lineasResumen.Add("FOTOS (bucket: $Bucket · lista: storage.objects · descarga: $origenFotos):")
        $lineasResumen.Add("  - Listadas:    $($resFotos.Listados)")
        $lineasResumen.Add("  - Descargadas: $($resFotos.Descargados)")
        $lineasResumen.Add("  - Fallidas:    $($resFotos.Fallidos.Count)")
        $lineasResumen.Add("  - Subtotal:    $(Format-Bytes -Bytes $resFotos.Bytes)")
        if ($resFotos.Fallidos.Count -gt 0) {
            $lineasResumen.Add("  - Lista de fallidas:")
            foreach ($fail in $resFotos.Fallidos) {
                $lineasResumen.Add("      * $fail")
            }
        }
        $lineasResumen.Add("")
    }

    $lineasResumen.Add("INTEGRIDAD Y TOTAL:")
    $lineasResumen.Add("  - Archivos verificados en SHA256SUMS.txt: $($resSha.TotalArchivos)")
    $lineasResumen.Add("  - Tamano total respaldado:                $(Format-Bytes -Bytes $bytesTotal)")
    $lineasResumen.Add("  - Manifiesto:                             $($resSha.Ruta)")
    $lineasResumen.Add("")
    $lineasResumen.Add("LIMPIEZA DE COPIAS > $RetencionSemanas SEMANAS (en $DestinoBase):")
    if ($eliminadas.Count -eq 0) {
        $lineasResumen.Add("  - Ninguna copia antigua eliminada.")
    } else {
        $lineasResumen.Add("  - Eliminadas ($($eliminadas.Count)): $($eliminadas -join ', ')")
    }

    $resumenPath = Join-Path $carpetaRespaldo "RESUMEN.txt"
    Set-Content -Path $resumenPath -Value $lineasResumen -Encoding UTF8

    Write-Host ""
    Write-Host "=====================================================" -ForegroundColor Green
    foreach ($l in $lineasResumen) {
        Write-Host $l
    }
    Write-Host "=====================================================" -ForegroundColor Green

    if (($null -ne $resFotos) -and ($resFotos.Fallidos.Count -gt 0)) {
        Write-Warning "El respaldo termino con $($resFotos.Fallidos.Count) foto(s) fallida(s). Revisa la lista en RESUMEN.txt."
    }
} finally {
    # Limpiar secretos de memoria y variables de entorno
    $dbUrlPlain = $null
    Clear-PgEnv
}

#endregion
