# F61 · Tareas
- [x] Propuesta (3 dic) y decisiones de Jack: nada cambia en catálogos existentes; el super puede cambiar "estilo anterior".
- [x] Implementación en `f61-diseno` (`cb04792`): RF-61.1 a 61.5, migración como archivo, 9 escenarios, 12 tiendas comparadas.
- [x] Revisión de Claude (3 dic): migración igual a producción; 3 riesgos abiertos (ver `diseno.md` §4).
- [x] Antigravity cierra los 3 riesgos + pruebas (`c51342c`).
- [x] Detalle diazplayplus: selectores de color inician con los colores reales del catálogo (E12).
- [x] Revisión de Claude.
- [x] 3 dic 15:25: respaldo en `_respaldos/2026-12-03_f61_funciones_antes.sql` (idéntico a producción, md5) → migración aplicada por Claude con OK de Jack (`f61_estilo_anterior`) → verificado: 4 tiendas en true, 79 en false, `get_public_store` de 7 tiendas idéntico al de antes salvo `estilo_anterior` (jhoselynperu: +6 visitas en el intervalo, resto igual).
- [x] Merge (Jack, PR #64) → verificado en vivo por Claude: onfeet y jhoselynperu con su estilo anterior y `estiloAnterior: true` en caché nueva; diazplayplus oscuro como antes.
- [ ] Actualizar REQUISITOS-FUNCIONALES (estado), FUENTE-DE-VERDAD §11, CONTEXTO-DIZI-ACTUAL (quitar el pendiente de la lista), mapa.
