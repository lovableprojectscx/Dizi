# Cómo programar el respaldo semanal en Windows (domingo 23:00)

Esta guía configura el **Programador de tareas de Windows** para que **todos los domingos a las 23:00** se abra automáticamente la ventana de **Respaldo DIZI**, esperando únicamente que pegues **1 solo dato** (la cadena de conexión de PostgreSQL, con entrada oculta).

> **¿Por qué te pide la cadena en pantalla y no se guarda sola?**
> Por regla de seguridad de DIZI, **ninguna contraseña ni cadena de conexión de producción se guarda en archivos, tareas programadas ni historial**. La tarea solo abre la ventana; tú pegas la cadena.

---

## Opción 1 — Crear la tarea con un solo bloque de PowerShell (recomendada)

> **Cuándo correrlo:** después de fusionar la rama a `master` y actualizar `D:\DIZI` con `git pull --ff-only`, para que exista `D:\DIZI\scripts\respaldo\Respaldo DIZI.cmd`.

Abre **Windows PowerShell** y pega este bloque completo:

```powershell
$accion = New-ScheduledTaskAction `
    -Execute "cmd.exe" `
    -Argument '/c "D:\DIZI\scripts\respaldo\Respaldo DIZI.cmd"' `
    -WorkingDirectory "D:\DIZI"

$disparador = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 23:00

$config = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable

Register-ScheduledTask `
    -TaskName "Respaldo DIZI" `
    -Description "Abre la ventana de respaldo local de DIZI todos los domingos a las 23:00 (sin guardar contraseñas)." `
    -Action $accion `
    -Trigger $disparador `
    -Settings $config `
    -Force
```

---

## Opción 2 — Paso a paso con la interfaz gráfica de Windows

1. Presiona la tecla **Windows**, escribe **Programador de tareas** (*Task Scheduler*) y ábrelo.
2. En el panel derecho, haz clic en **Crear tarea...** *(no uses "Crear tarea básica")*.
3. **Pestaña General:**
   - **Nombre:** `Respaldo DIZI`
   - **Descripción:** `Abre la ventana de respaldo local de DIZI todos los domingos a las 23:00.`
   - Marca **Ejecutar solo cuando el usuario haya iniciado sesión** *(para que aparezca la ventana donde pegas la cadena)*.
4. **Pestaña Desencadenadores** (*Triggers*):
   - **Nuevo...** → **Según una programación** → **Semanalmente** → cada `1` semana → marca **Domingo** → hora `23:00:00` → **Habilitado** → **Aceptar**.
5. **Pestaña Acciones** (*Actions*):
   - **Nuevo...** → **Iniciar un programa**:
   - **Programa o script:** `D:\DIZI\scripts\respaldo\Respaldo DIZI.cmd`
   - **Iniciar en (opcional):** `D:\DIZI`
   - Pulsa **Aceptar**.
6. **Pestaña Condiciones** (*Conditions*):
   - Si usas laptop, **desmarca** *"Iniciar la tarea solo si el equipo está conectado a la corriente alterna"*.
7. **Pestaña Configuración** (*Settings*):
   - Marca **Permitir que la tarea se ejecute a petición**.
   - Marca **Ejecutar la tarea lo antes posible después de perder un inicio programado** *(si el domingo a las 23:00 tu PC estaba apagada, se abrirá la próxima vez que la enciendas)*.
8. Pulsa **Aceptar**.

---

## Cómo probar que la tarea quedó bien creada

1. Abre el **Programador de tareas** → **Biblioteca del Programador de tareas**.
2. Busca **`Respaldo DIZI`**, haz clic derecho → **Ejecutar**.
3. Debería abrirse la ventana **Respaldo DIZI** mostrando:
   ```text
   =====================================================
     RESPALDO LOCAL DE DIZI
     Destino: D:\DIZI-Respaldos\AAAA-MM-DD_HHmm
   =====================================================

   Pega la cadena de conexion de PostgreSQL (postgresql://...).
   Solo se pide este dato. La entrada esta oculta y NUNCA se guarda en disco ni en logs.
   ```
4. Si solo estabas probando la ventana, ciérrala o presiona `Ctrl + C`.

---

## Cómo pausar o borrar la tarea más adelante

- **Pausar:** clic derecho sobre `Respaldo DIZI` → **Deshabilitar**.
- **Eliminar:** clic derecho → **Eliminar**, o en PowerShell:
  ```powershell
  Unregister-ScheduledTask -TaskName "Respaldo DIZI" -Confirm:$false
  ```
