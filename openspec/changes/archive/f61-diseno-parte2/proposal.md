# F61 · Diseño parte 2: probar un diseño no cambia nada más

**Estado:** ✅ En producción (3 dic 2026, PR #64, `c920b02`). Antes: Jack aprobó las 2 decisiones (nada cambia en catálogos existentes; el super cambia "estilo anterior"). Código en rama `f61-diseno`. Ver `diseno.md` (respaldo en documentos, datos, riesgos y orden de despliegue) y `tareas.md`.
**Origen:** auditoría F60 Paso 0, punto C (`04-TECNICA/encargos/INFORME-F60-paso0.md`), P5 que quedó fuera de F60, y la lista temporal de "estilo anterior" de N3a (22 oct).

## 1. Problema (verificado en `master df498e2`)
| # | Qué pasa | Dónde | Efecto en la dueña |
|---|---|---|---|
| A | Al tocar un diseño con estilo fijo (Bite, Nature, Lookbook, Bloom Floral) se cambian la letra, el estilo de tarjeta y el de portada en la pantalla; si luego elige otro diseño, esos cambios se quedan. Los "presets" también pisan letra y tarjeta en diseños que no la dejan editar. | `DisenoUnificadoPage.tsx:621-625`, `307-320` | Solo por **probar** Bite y volver a Bloom, su catálogo cambia de letra sin que ella lo pida. |
| B | Bite y Diagonal son oscuros de fábrica, pero el panel siempre manda colores claros (`#ffffff`…). | `DisenoUnificadoPage.tsx:208-215, 261-268, 440-447, 489-496` | Al elegirlos salen con fondo blanco, no como se ven en la muestra. |
| C | Si tenía foto "Completa" y cambia a un diseño que no la admite, el panel dice "como siempre" pero guarda "Completa". | `DisenoUnificadoPage.tsx:246-248, 439, 917-1054` | Dato incoherente (no cambia lo que se ve hoy). |
| D | Interruptor de destacados encendido sin productos en oferta: no aparece nada y no se dice por qué. | `PublicCatalog.tsx:5859, 6678` | Cree que "no funciona". |
| E | 4 tiendas conservan su estilo anterior gracias a una lista escrita en el código (`TIENDAS_CON_ESTILO_ANTERIOR`: jhoselynperu, onfeet, aura-botanicals, emessentials). | `design-catalog.ts:958-966` | Para sacar o agregar una tienda hay que programar y publicar. |

Hoy usan Bite 2 tiendas y Diagonal 3 (dato 3 dic).

## 2. Regla de oro
**Ningún catálogo existente cambia al publicar F61.** Todo arreglo actúa solo cuando la dueña elige y guarda algo nuevo en el panel. Nada se reescribe en la base salvo la columna nueva de E (con los mismos 4 valores de hoy).

## 3. Requisitos
| RF | Qué | Problema |
|---|---|---|
| RF-61.1 | Elegir un diseño con estilo fijo NO modifica la letra/tarjeta/portada guardadas de la tienda: el estilo fijo se aplica al mostrar ese diseño. Si vuelve a otro diseño, ve su letra y tarjeta de siempre. Los presets solo cambian lo que ese diseño deja editar. | A |
| RF-61.2 | Al elegir Bite o Diagonal **en el panel**, si la tienda no tiene un color de fondo propio elegido por ella, se usan los colores oscuros del diseño. Las 5 tiendas que ya los usan se ven igual que hoy. | B |
| RF-61.3 | Al guardar, si el formato de foto no lo admite el diseño elegido, se guarda "como siempre" (vacío). | C |
| RF-61.4 | En Módulos, si el interruptor de destacados está encendido y la tienda tiene 0 productos en oferta, mostrar: "Marca productos en oferta para que aparezcan aquí." con enlace a Productos. | D |
| RF-61.5 | "Estilo anterior" pasa a una columna de la base (`stores.estilo_anterior boolean default false`), con los mismos 4 valores en `true`. El catálogo y el panel leen la columna, no la lista. El super la puede ver y cambiar en /super/tiendas. Se borra la lista del código. | E |

**RNF:** RNF-61.1 ningún catálogo existente cambia (captura antes/después de las 4 tiendas con estilo anterior + las 5 de Bite/Diagonal + 3 más, 0 % de diferencia); RNF-61.2 `get_public_store` sigue devolviendo lo mismo + `estilo_anterior`; RNF-61.3 celular primero.

## 4. Escenarios (cada uno es una prueba)
1. Tienda en Bloom con letra "sans": elige Bite (ve el estilo de Bite), vuelve a Bloom y guarda → letra sigue "sans".
2. Preset aplicado en un diseño con estilo fijo → no cambia letra ni tarjeta guardadas.
3. Tienda sin fondo propio elige Diagonal → vista previa oscura.
4. Tienda con fondo propio elige Diagonal → mantiene su fondo.
5. Tienda que ya usa Bite/Diagonal → catálogo idéntico antes y después (captura).
6. Foto "Completa" en Grilla, cambia a Overlay y guarda → en la base queda vacío; el catálogo se ve igual.
7. Destacados encendido y 0 ofertas → aparece el aviso; con 1 oferta → no aparece.
8. Las 4 tiendas con estilo anterior → catálogo idéntico (captura) leyendo la columna; una tienda nueva → `false`.
9. Super cambia `estilo_anterior` de una tienda zz- → su catálogo cambia de estilo; lo devuelve → vuelve.

## 5. Fuera de alcance
Campos sin control en pantalla (`imgShape`, `borderRadius`), aviso al salir con cambios sin guardar (ya hay barra de "Tienes cambios sin guardar" de F60), Grilla sin portada (N3b, espera a Adornia).

## 6. Decisiones para Jack
1. ¿OK a la regla de oro (nada cambia en catálogos existentes)?
2. ¿El super puede cambiar "estilo anterior" o solo se ve? Recomendación: que pueda cambiarlo; así ofrecer el estilo nuevo a esas 4 tiendas no necesita programar.
