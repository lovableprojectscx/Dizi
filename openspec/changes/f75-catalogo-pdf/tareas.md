# F75 · Tareas
**Regla:** cada parte es una rama, un chat y un PR. Ninguna empieza sin la revisión de Claude de la anterior.

- [x] **0. Paso 0** (solo lectura) → `INFORME-F75-Paso0.md` → revisado por Claude el 23 dic: aprobado, decisiones en `diseno.md` §10 y §11.
- [x] **1. Motor** (`f75-motor`, `440e6c2`, C1 a C8 corregidas y en `master` el 23 dic, PR #107 `926b224`): copiar el paquete a `openspec/changes/f75-catalogo-pdf/`; `tipos`, `datos`, `color`, `texto`, `paginar`, `fuentes`, `fotos`, `lienzo`, `index` y el estilo **Vitrina**. Pruebas en `ENCARGO-Antigravity-F75-P1-Motor.md` §4. Sin cambiar el botón: **nada visible**. Medición con 26, 100 y 251.
- [x] **2a. Claude** (23 dic, `diseno.md` §12) dibuja en Revista, Arco, Bloques y Postal lo que falta: por mayor, ofertas, cierre con 2 a 5 vendedores, composición de 1 a 12, portada de Postal con 1 o 2 fotos, y corrige el sticker "A consultar" y el precio tachado de Bloques.
- [ ] **2. Primer punto, obligatorio antes de la ventana:** descargas compartidas en `fotos.ts`. Probado por Claude en `440e6c2`: si dos procesos esperan la misma foto y uno se cancela, el otro también termina en `AbortError`; igual si se vuelve a pedir justo después de cancelar. En la ventana pasaría al tocar "Crear PDF" mientras carga la vista previa. La descarga compartida no debe depender de la cancelación de quien la empezó: se detiene solo cuando ya nadie la espera. Además, compartir por dirección y no por clave: portada (`orig`) y tarjeta (`card`) de una foto sin `_c900` bajan dos veces el mismo archivo.
- [ ] **2. Estilos** (`f75-estilos`): Revista, Arco, Bloques y Postal, con pocos y muchos productos. Láminas comparadas con `muestras/`. Sigue sin verse.
- [ ] **3. Ventana y salida** (`f75-ventana`): `PdfCatalogoDialog`, personalizar, preferencias, compartir, fotos que faltan; el botón usa lo nuevo y se borra el código viejo. Playwright E23–E42.
- [ ] **4. Cierre:** merge de Jack, prueba real de Claude con una tienda `zz-` (con OK), y revisión con los datos de 3 tiendas de pago de distinto tamaño (solo lectura).
- [ ] **5. Documentos:** `openspec/specs/catalogo-pdf/spec.md` y su copia, `REQUISITOS-FUNCIONALES.md` (F19 y F75), `ARQUITECTURA-CDN-FOTOS.md` (fila del PDF y RF5), `FUENTE-DE-VERDAD.md`, `HISTORIAL-DE-CAMBIOS.md`, `00-INDICE-MAESTRO.md` y `PENDIENTES-DIZI.md`.
- [ ] **6. Avisar a las tiendas de pago** (texto con Jack).

## Verificación obligatoria de cada parte (salida real pegada)
`npm ci` · `npm run lint` · `npx tsc --noEmit` · `npx vitest run` completo · `npm run build` (comparar tamaños con master) · Playwright `movil-android`: lo propio, `f6*`, `f55*` y `f73*`.
**Revisión del archivo, automática y para los 5 estilos:**
1. Extraer el texto y comparar tildes, eñes y precios.
2. Leer los enlaces y comprobar destino y número.
3. Buscar colores de 8 cifras en las instrucciones de cada página.
4. Convertir cada página a imagen con dos motores distintos y compararlas. La herramienta la propone el Paso 0.
5. Leer el QR.
6. Comprobar que ningún texto sale de la página ni se encima con otro.
**Láminas miradas** a tamaño celular: 5 estilos × (1, 5, 6 en 5 categorías, 26 y 32 en 20 categorías).
Lo marcado HECHO sin salida o lámina cuenta como NO HECHO.
