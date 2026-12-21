# F70 · Tareas
1. Paso 0 de implementación (solo lectura) → informe → PARADA.
2. Revisión de Claude + OK de Jack.
3. Rama `f70-a` desde `origin/master`. Copiar paquete a `openspec/changes/f70-velocidad-panel/`.
4. Pruebas Vitest por escenario (lógica pura: tandas/ventana, dedupe de app_config, helper de miniatura).
5. Cambios de UI.
6. Playwright `movil-android` con tiendas `zz-audit-*` (escenarios 1–10, 12) + medición antes/después con la metodología del Paso 0.
7. Escenario 11: comparar `dist/` del catálogo público antes/después.
8. lint, tsc, vitest, build.
9. Informe → revisión de Claude → PR → merge de Jack → smoke verde.
10. Actualizar REQUISITOS-FUNCIONALES, FUENTE-DE-VERDAD e HISTORIAL.
11. Parte B en otro encargo.
