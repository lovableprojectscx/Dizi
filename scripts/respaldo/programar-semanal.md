# Cómo programar el respaldo semanal en Windows (domingo 23:00)

Esta guía configura el **Programador de tareas de Windows** para que **todos los domingos a las 23:00** se abra automáticamente la ventana de PowerShell con el script de respaldo listo, esperando únicamente que escribas la cadena de conexión y la clave de lectura (con entrada oculta).

> **¿Por qué te pide la contraseña en pantalla y no se guarda sola?**
> Por regla de seguridad de DIZI, **ninguna contraseña ni clave de producción se guarda en archivos, tareas programadas ni historial**. Así, aunque alguien copie un archivo de tu PC o del repo, nunca obtiene acceso a la base de producción.

---

## Opción 1 — Paso a paso con la interfaz gráfica de Windows (recomendada)

1. Presiona la tecla **Windows**, escribe **Programador de tareas** (*Task Scheduler*) y ábrelo.
2. En el panel derecho, haz clic en **Crear tarea...** *(no uses "Crear tarea básica", porque necesitamos una casilla extra en Configuración)*.
3. **Pestaña General:**
   - **Nombre:** `DIZI - Respaldo semanal`
   - **Descripción:** `Abre el script de respaldo local de DIZI todos los domingos a las 23:00.`
   - Marca **Ejecutar solo cuando el usuario haya iniciado sesión** *(imprescindible para que se vea la ventana donde pegas la contraseña)*.
   - **No** marques "Ejecutar con los privilegios más altos" (no hace falta).
4. **Pestaña Desencadenadores** (*Triggers*):
   - Haz clic en **Nuevo...**
   - Iniciar la tarea: **Según una programación**
   - Configuración: **Semanalmente**
   - Repetir cada: `1` semanas
   - Marca solo **Domingo**
   - Hora de inicio: `23:00:00`
   - Asegúrate de que **Habilitado** esté marcado y pulsa **Aceptar**.
5. **Pestaña Acciones** (*Actions*):
   - Haz clic en **Nuevo...**
   - Acción: **Iniciar un programa**
   - **Programa o script:**
     ```text
     powershell.exe
     ```
   - **Agregar argumentos (opcional):**
     ```text
     -NoExit -ExecutionPolicy Bypass -File "D:\DIZI\scripts\respaldo\respaldo-dizi.ps1"
     ```
     *(Nota: `-NoExit` mantiene la ventana abierta al terminar para que puedas leer el resumen sin que se cierre sola.)*
   - **Iniciar en (opcional):**
     ```text
     D:\DIZI
     ```
   - Pulsa **Aceptar**.
6. **Pestaña Condiciones** (*Conditions*):
   - Si usas laptop, **desmarca** *"Iniciar la tarea solo si el equipo está conectado a la corriente alterna"* si quieres que también aparezca con batería.
7. **Pestaña Configuración** (*Settings*):
   - Marca **Permitir que la tarea se ejecute a petición** (para poder probarla con clic derecho → Ejecutar).
   - Marca **Ejecutar la tarea lo antes posible después de perder un inicio programado** *(si el domingo a las 23:00 tu PC estaba apagada, se abrirá el lunes apenas la enciendas)*.
8. Pulsa **Aceptar** para guardar la tarea.

---

## Opción 2 — Crear la misma tarea con un solo comando en PowerShell

Si prefieres no hacer clic en las pestañas, abre PowerShell y pega este bloque:

```powershell
$accion = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument '-NoExit -ExecutionPolicy Bypass -File "D:\DIZI\scripts\respaldo\respaldo-dizi.ps1"' `
    -WorkingDirectory "D:\DIZI"

$disparador = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 23:00

$config = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable

Register-ScheduledTask `
    -TaskName "DIZI - Respaldo semanal" `
    -Description "Abre el script de respaldo local de DIZI todos los domingos a las 23:00." `
    -Action $accion `
    -Trigger $disparador `
    -Settings $config `
    -Force
```

---

## Cómo probar que la tarea quedó bien creada

1. Abre el **Programador de tareas** → **Biblioteca del Programador de tareas**.
2. Busca **`DIZI - Respaldo semanal`**.
3. Haz clic derecho → **Ejecutar**.
4. Debería abrirse una ventana azul de PowerShell mostrando:
   ```text
   =====================================================
     RESPALDO LOCAL DE DIZI
     Destino: D:\DIZI-Respaldos\AAAA-MM-DD_HHmm
   =====================================================

   Pega la cadena de conexion de PostgreSQL (postgresql://...).
   ```
5. Si solo estabas probando la ventana y no quieres correr el respaldo en ese momento, cierra la ventana o presiona `Ctrl + C`.

---

## Cómo pausar o borrar la tarea más adelante

- **Pausar:** clic derecho sobre `DIZI - Respaldo semanal` → **Deshabilitar**.
- **Eliminar:** clic derecho → **Eliminar**, o en PowerShell:
  ```powershell
  Unregister-ScheduledTask -TaskName "DIZI - Respaldo semanal" -Confirm:$false
  ```
