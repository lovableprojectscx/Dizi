# F60 · Panel de Diseño confiable

**Estado:** ✅ En producción (2 dic 2026, PR #60 + #61, `126ade6`). Alcance final decidido por Jack: RF-60.1, 60.2, 60.3, 60.4 y 60.6. RF-60.5 (aviso de banner oculto) **descartado**: el caso Milance era la regla del plan y Semilla termina el 25 dic; solo se cambió "N de 0" por "Imágenes cargadas (N)". Nota de proceso: el código se hizo antes que este paquete (error de Claude); el paquete se escribió el 2 dic antes del merge.
**Origen:** reporte de Jack (2 dic): "al cambiar el diseño a veces no hace caso, tengo que cambiar de pantalla" y "Milance sale sin banner".
**Evidencia:** `04-TECNICA/encargos/INFORME-F60-paso0.md` y `capturas-f60/`.

## 1. Qué problema hay (y qué NO es problema)

| # | Lo que vio Jack | ¿Es error? | Causa verificada |
|---|---|---|---|
| A | Al elegir otro diseño, a veces la selección o la vista previa no cambian hasta salir y volver | **Sí, error real** (reproducido en Playwright) | A1. El panel carga los datos guardados en el celular y **ignora** los datos frescos que llegan del servidor después (`DisenoUnificadoPage.tsx:256-291`). A2. Si se toca "Guardar" dos veces seguidas, los dos guardados se cruzan: en la base queda uno y el panel marca otro como seleccionado (`DisenoUnificadoPage.tsx:429-479`, `store.ts:876-907`). |
| B | Milance con "Portada con Banner" se veía sin su banner | **No es error.** Es la regla de planes | Su plan estaba vencido (20 nov) + 3 días de gracia → se trata como Semilla → 0 banners → se muestra la portada de marca (RF-06 en `planes-suscripciones/spec.md`, RF-45.1). Jack renovó Milance el 2 dic (Emprendedor hasta 2 ene 2027): su banner vuelve a verse. |
| B' | El panel no explica por qué no se ve el banner y muestra "Imágenes cargadas (1 de 0)" | Problema de experiencia, menor | No hay aviso. Afecta a 17 tiendas con banner guardado (16 Semilla + 1 Pro vencida, dato 2 dic). **Temporal:** Semilla termina el 25 dic y las vencidas pasan a pausa (F57). |
| C | Otros detalles del panel | Menores | Buscador con candado aunque es libre en todos los planes (Hoja de Precios); interruptores de destacados y % de descuento repetidos en dos pestañas; en celular el botón Guardar queda arriba, fuera de vista. |

## 2. Cómo funciona hoy y cómo debe funcionar

```mermaid
sequenceDiagram
  participant U as Dueña (panel)
  participant P as Panel Diseño
  participant M as Memoria del celular
  participant S as Servidor (Supabase)
  U->>P: Abre Diseño
  P->>M: Lee datos guardados en el celular
  P-->>U: Muestra diseño (puede ser viejo)
  S-->>P: Llegan datos frescos
  Note over P: HOY: los ignora hasta salir y volver (A1)
  Note over P: F60: si no hay cambios sin guardar, se actualiza solo
  U->>P: Elige diseño X y Guardar
  U->>P: Elige diseño Y y Guardar (rápido)
  P->>S: Guardar X
  P->>S: Guardar Y
  Note over P,S: HOY: gana el que llegue último (A2)
  Note over P: F60: Guardar se bloquea mientras guarda ("Guardando..."), y se ignora la respuesta vieja
```

```mermaid
flowchart TD
  A[Tienda con banner guardado] --> B{Plan efectivo}
  B -->|Emprendedor 1 / Pro 3 / Ilimitado 5| C[Se ve su banner]
  B -->|Vencido + 3 días o Semilla: 0 banners| D[Se ve portada de marca]
  D --> E{pausa_activa encendido?}
  E -->|No, hasta 24 dic| F[Panel: aviso neutral 'Tu banner está oculto con tu plan actual' + Renovar plan]
  E -->|Sí, desde 24 dic| G[Tienda en pausa: aviso de pausa de F57, sin aviso de banner]
```

## 3. Requisitos

| RF | Qué | Prioridad |
|---|---|---|
| RF-60.1 | Si no hay cambios sin guardar, el panel de Diseño se actualiza con los datos frescos del servidor sin salir de la pantalla. | Alta (A1) |
| RF-60.2 | "Guardar cambios" se bloquea mientras guarda ("Guardando...") y una respuesta vieja nunca pisa a una más nueva. **Solo en Diseño**: no cambia cómo guardan las demás pantallas del panel. | Alta (A2) |
| RF-60.3 | La vista previa se reinicia al cambiar de diseño y el catálogo público deja de mostrar la versión anterior tras guardar. | Alta (A) |
| RF-60.4 | En celular, una sola barra fija abajo con "Vista previa" y "Guardar cambios", y el texto "Tienes cambios sin guardar" cuando corresponde. Sin botones repetidos arriba. | Media (C) |
| RF-60.5 | Aviso neutral de banner oculto (textos de F57.2: sin "Semilla", sin "gratis"); no aparece si la tienda está en pausa; quita "1 de 0". **Opcional:** Jack decide si vale la pena para 3 semanas. | Baja (B') |
| RF-60.6 | Buscador sin candado ("✓ Activo") en todos los planes. Destacados y % de descuento en una sola pestaña. | Baja (C) |

**RNF:** nada cambia en cómo se ve el catálogo de ninguna tienda existente; las otras 11 pantallas que usan `updateStore` siguen igual; celular primero.

## 4. Escenarios (cada uno es una prueba)
1. Dado el panel abierto con datos viejos en el celular, cuando llegan datos frescos y no hay cambios sin guardar, entonces la pantalla muestra los frescos sin salir.
2. Dado que la dueña tocó algo sin guardar, cuando llegan datos frescos, entonces NO se pierden sus cambios.
3. Dados 5 cambios rápidos entre 3 diseños con guardado, entonces lo marcado, la vista previa y la base coinciden al final.
4. Dado un guardado en curso, cuando toca Guardar otra vez, entonces el botón está bloqueado.
5. Dados dos guardados de **campos distintos** en otra pantalla (ej. Configuración), entonces ambos quedan en pantalla (no se pierde ninguno).
6. Dada una tienda con 0 banners permitidos y banner guardado y sin pausa, entonces ve el aviso neutral; con pausa activa, no lo ve.
7. En celular hay una sola barra de Guardar.

## 5. Decisiones para Jack
1. ¿Se hace RF-60.5 (aviso de banner oculto) o se quita porque Semilla termina el 25 dic? Recomendación de Claude: **quitarlo** y dejar F60 solo en el error real (A) y los detalles de C. Menos código, menos riesgo.
2. ¿Merge del arreglo A antes que lo demás? Recomendación: sí, A y C juntos; B' fuera.
