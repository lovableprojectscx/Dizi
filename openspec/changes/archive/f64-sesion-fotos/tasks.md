# F64 · Tareas
1. Paso 0 (solo lectura) → informe → **PARADA**.
2. Revisión de Claude + decisiones de Jack (§6 de la propuesta).
3. Rama `f64-sesion-fotos` desde master.
4. Lógica pura (`save-errors.ts`, `clock-skew.ts`) + Vitest.
5. `updateStore` / `upsertProduct` sin fallback base64.
6. UI de avisos y mensajes.
7. Playwright `movil-android` con tiendas `zz-audit-*`, un test por escenario (incluido reloj atrasado con `page.clock`).
8. lint, vitest, tsc (0 nuevos), build → informe → PARADA.
9. Revisión de Claude → PR → merge de Jack → verificación en vivo → actualizar REQUISITOS-FUNCIONALES, FUENTE-DE-VERDAD y el mapa.
