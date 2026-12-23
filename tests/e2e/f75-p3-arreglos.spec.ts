/**
 * @file f75-p3-arreglos.spec.ts
 * @description Pruebas Playwright TDD (rojo → verde) para los arreglos A1 a A6 de F75 Parte 3.
 * También exporta láminas antes/después cuando `F75_P3_ARREGLOS_DIR` está definido.
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";
import { auditarPdf, crearLaminaContacto, renderizarPdfConPdfium } from "./helpers/pdf-audit";

const OUT_DIR = process.env.F75_P3_ARREGLOS_DIR || "";
const SUFFIX = process.env.F75_P3_ARREGLOS_SUFFIX || "despues";

const TEST_HTML = `<!doctype html>
<html lang="es"><head><meta charset="utf-8" /></head>
<body>
<script type="module">
  import * as motor from "/src/lib/pdf-catalogo/index.ts";
  window.__f75 = motor;
  window.__generarPdf = async (store, opciones = {}) => {
    const res = await motor.crearCatalogoPdf(store, opciones, {
      fotos: new Map(),
      fecha: new Date("2026-12-23T12:00:00Z"),
    });
    const buf = new Uint8Array(await res.blob.arrayBuffer());
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < buf.length; i += chunk) {
      bin += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
    }
    return { b64: btoa(bin), paginas: res.paginas };
  };
</script>
</body></html>`;

async function generarFotoBandaVerdeArriba(): Promise<Buffer> {
  // Foto vertical 300x500: banda verde brillante (#00e600) arriba (0..80), azul (#2244aa) abajo
  const top = await sharp({
    create: { width: 300, height: 80, channels: 3, background: { r: 0, g: 230, b: 0 } },
  })
    .png()
    .toBuffer();
  return sharp({
    create: { width: 300, height: 500, channels: 3, background: { r: 34, g: 68, b: 170 } },
  })
    .composite([{ input: top, left: 0, top: 0 }])
    .jpeg({ quality: 92 })
    .toBuffer();
}

async function generarFotoCuadradaRoja(): Promise<Buffer> {
  // Foto cuadrada roja (#d92020) para detectar franjas grises arriba/abajo en portada Revista con contain
  return sharp({
    create: { width: 400, height: 400, channels: 3, background: { r: 217, g: 32, b: 32 } },
  })
    .jpeg({ quality: 92 })
    .toBuffer();
}

async function montar(page: Page) {
  const bandaVerde = await generarFotoBandaVerdeArriba();
  const cuadradaRoja = await generarFotoCuadradaRoja();

  await page.route("**/__test-f75-a__", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: TEST_HTML });
  });
  await page.route("**/__a-img__/banda-verde-*.jpg", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/jpeg", body: bandaVerde });
  });
  await page.route("**/__a-img__/roja-*.jpg", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/jpeg", body: cuadradaRoja });
  });

  await page.goto("http://localhost:5173/__test-f75-a__");
  await page.waitForFunction(() => Boolean((window as unknown as { __f75?: unknown }).__f75));
}

function tiendaBase(overrides: Record<string, unknown> = {}) {
  return {
    id: "st-a",
    slug: "tienda-a",
    name: "Luna Boutique",
    plan: "pro",
    brandColor: "#7a2338",
    bannerTagline: "Moda que te queda",
    logo: "",
    phone: "51999111222",
    countryCode: "51",
    countryIso: "PE",
    currencySymbol: "S/",
    showDiziBranding: true,
    showDiscountPct: true,
    wholesaleEnabled: false,
    mainSellerName: "Andrea",
    mainSellerActive: true,
    sellers: [],
    photoFormat: "portrait",
    categories: [{ id: "c1", name: "Vestidos y enterizos" }],
    products: [
      {
        id: "p1",
        name: "Vestido largo",
        description: "Corte fluido.",
        price: 120,
        originalPrice: 150,
        isOnSale: true,
        categoryId: "c1",
        image: "http://localhost:5173/__a-img__/banda-verde-1.jpg",
        cardImageExt: null,
        visible: true,
        isSample: false,
        sortOrder: 0,
        wholesaleTiers: [],
      },
    ],
    ...overrides,
  };
}

async function contarPixelesVerdes(png: Buffer): Promise<number> {
  const { data } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let count = 0;
  for (let i = 0; i < data.length; i += 3) {
    if (data[i] < 60 && data[i + 1] > 170 && data[i + 2] < 60) count++;
  }
  return count;
}

async function exportarSiAplica(nombre: string, pdfBytes: Uint8Array, paginas?: number[]) {
  if (!OUT_DIR) return;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const pngs = await renderizarPdfConPdfium(pdfBytes, { paginas, scale: 1.5 });
  const sheet = await crearLaminaContacto(pngs, Math.min(4, pngs.length), 360, 640, 14);
  fs.writeFileSync(path.join(OUT_DIR, `${nombre}-${SUFFIX}.png`), sheet);
}

test.describe("F75-P3 §1 · Arreglos A1 a A6", () => {
  test("A1 · Postal y los índices respetan photoFormat portrait (no cortan la banda verde de arriba)", async ({ page }) => {
    await montar(page);
    const cats = [
      { id: "c1", name: "Cat 1" },
      { id: "c2", name: "Cat 2" },
      { id: "c3", name: "Cat 3" },
    ];
    const prods = Array.from({ length: 14 }, (_, i) => ({
      id: `p${i + 1}`,
      name: `Prod ${i + 1}`,
      description: "",
      price: 80,
      isOnSale: false,
      categoryId: cats[i % 3].id,
      image: `http://localhost:5173/__a-img__/banda-verde-${i + 1}.jpg`,
      cardImageExt: null,
      visible: true,
      isSample: false,
      sortOrder: i,
      wholesaleTiers: [],
    }));
    const store = tiendaBase({ photoFormat: "portrait", categories: cats, products: prods });
    const res = await page.evaluate(
      (st) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string; paginas: number }> }).__generarPdf(st, { estilo: "postal" }),
      store,
    );
    const pdfBytes = new Uint8Array(Buffer.from(res.b64, "base64"));
    await exportarSiAplica("A1-postal-portrait", pdfBytes, [1, 2, 3]);

    const [pPortada, pIndice, pGrid] = await renderizarPdfConPdfium(pdfBytes, {
      paginas: [1, 2, 3],
      scale: 1,
    });
    const verdesPortada = await contarPixelesVerdes(pPortada);
    const verdesIndice = await contarPixelesVerdes(pIndice);
    const verdesGrid = await contarPixelesVerdes(pGrid);
    console.log(`[A1] verdes portada=${verdesPortada} indice=${verdesIndice} grid=${verdesGrid}`);
    expect(verdesPortada, "A1 portada Postal debe mostrar la banda superior").toBeGreaterThan(200);
    expect(verdesIndice, "A1 índice debe mostrar la banda superior").toBeGreaterThan(100);
    expect(verdesGrid, "A1 cuadrícula Postal debe mostrar la banda superior").toBeGreaterThan(200);
  });

  test("A2 + A3 · Categoría larga 'VESTIDOS Y ENTERIZOS' en Revista duo no invade la foto", async ({ page }) => {
    await montar(page);
    const cats = [
      { id: "c1", name: "Abrigos largos de paño" },
      { id: "c2", name: "Vestidos y enterizos largos" },
    ];
    const prods = Array.from({ length: 3 }, (_, i) => ({
      id: `p${i + 1}`,
      name: `Prenda ${i + 1}`,
      description: "",
      price: 139,
      isOnSale: false,
      categoryId: i === 2 ? "c2" : "c1",
      image: `http://localhost:5173/__a-img__/banda-verde-${i + 1}.jpg`,
      cardImageExt: null,
      visible: true,
      isSample: false,
      sortOrder: i,
      wholesaleTiers: [],
    }));
    const store = tiendaBase({ categories: cats, products: prods });
    const res = await page.evaluate(
      (st) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string }> }).__generarPdf(st, { estilo: "revista" }),
      store,
    );
    const pdfBytes = new Uint8Array(Buffer.from(res.b64, "base64"));
    await exportarSiAplica("A2-revista-categoria", pdfBytes, [3]);

    const rep = await auditarPdf(pdfBytes);
    // En la página 3 (duo zigzag), ningún texto debe pisar una foto
    const invasionesPag3 = rep.textosSobreFotos.filter((x) => x.pagina === 3);
    console.log(`[A2+A3] invasiones pag 3 = ${invasionesPag3.length}`, invasionesPag3.map((x) => x.texto.texto));
    expect(invasionesPag3, "A2/A3 categoría no debe pisar la foto en Revista duo").toHaveLength(0);
  });

  test("A4 · Arco separa nombre con descendentes ('Luna Boutique') de frase y etiqueta de oferta de categoría", async ({ page }) => {
    await montar(page);
    const cats = [
      { id: "c1", name: "Rostro" },
      { id: "c2", name: "Cuerpo" },
    ];
    const prods = Array.from({ length: 5 }, (_, i) => ({
      id: `p${i + 1}`,
      name: `Sérum ${i + 1}`,
      description: "Con vitamina C.",
      price: 75,
      originalPrice: 95,
      isOnSale: true,
      categoryId: cats[i % 2].id,
      image: `http://localhost:5173/__a-img__/banda-verde-${i + 1}.jpg`,
      cardImageExt: null,
      visible: true,
      isSample: false,
      sortOrder: i,
      wholesaleTiers: [],
    }));
    const store = tiendaBase({
      name: "Luna Boutique",
      bannerTagline: "Moda que te queda",
      brandColor: "#2f8f6b",
      categories: cats,
      products: prods,
    });
    const res = await page.evaluate(
      (st) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string }> }).__generarPdf(st, { estilo: "arco" }),
      store,
    );
    const pdfBytes = new Uint8Array(Buffer.from(res.b64, "base64"));
    await exportarSiAplica("A4-arco-espaciado", pdfBytes, [1, 3]);

    const rep = await auditarPdf(pdfBytes);
    expect(rep.solapesTexto).toHaveLength(0);
    // Verificar separación real en portada entre baseline de "Luna Boutique" y top de "Moda que te queda"
    const p1Text = rep.textoPorPagina[0];
    expect(p1Text).toContain("Luna Boutique");
    expect(p1Text).toContain("Moda que te queda");
    // Extraer posiciones reales con pdfjs-dist vía cajas del reporte o chequeo de píxeles en A4:
    // En portada de Arco, Luna Boutique baseline está en y≈514; la frase debe tener >= 28 pt debajo (>= 542)
    // y en pág 3 el label de categoría debe quedar >= 14 pt debajo del centro del badge (-21%)
    const { data: d1, info: i1 } = await sharp(
      (await renderizarPdfConPdfium(pdfBytes, { paginas: [1], scale: 1 }))[0],
    )
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Fila y=528 (entre descendente de 'q' en ~522 y 'Moda' en 544): debe estar limpia (sin píxeles oscuros de frase)
    let oscurosEn528 = 0;
    for (let x = 80; x < 280; x++) {
      const off = (528 * i1.width + x) * 3;
      if (d1[off] < 140 && d1[off + 1] < 140 && d1[off + 2] < 140) oscurosEn528++;
    }
    console.log(`[A4] pixeles oscuros en y=528 (gap Luna Boutique / frase) = ${oscurosEn528}`);
    expect(oscurosEn528, "A4 gap entre nombre con 'q' y frase debe estar limpio").toBeLessThanOrEqual(4);
  });

  test("A5 · Postal 'S/ 14,500' tachado no sale del sticker ni se solapa", async ({ page }) => {
    await montar(page);
    const store = tiendaBase({
      brandColor: "#e0447c",
      products: [
        {
          id: "p1",
          name: "Anillo diamantes",
          description: "Oro 18k.",
          price: 11900,
          originalPrice: 14500,
          isOnSale: true,
          categoryId: "c1",
          image: "http://localhost:5173/__a-img__/banda-verde-1.jpg",
          cardImageExt: null,
          visible: true,
          isSample: false,
          sortOrder: 0,
          wholesaleTiers: [],
        },
        ...Array.from({ length: 4 }, (_, i) => ({
          id: `p${i + 2}`,
          name: `Joya ${i + 2}`,
          description: "",
          price: 11900,
          originalPrice: 14500,
          isOnSale: true,
          categoryId: "c1",
          image: `http://localhost:5173/__a-img__/banda-verde-${i + 2}.jpg`,
          cardImageExt: null,
          visible: true,
          isSample: false,
          sortOrder: i + 1,
          wholesaleTiers: [],
        })),
      ],
    });
    const res = await page.evaluate(
      (st) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string }> }).__generarPdf(st, { estilo: "postal" }),
      store,
    );
    const pdfBytes = new Uint8Array(Buffer.from(res.b64, "base64"));
    await exportarSiAplica("A5-postal-sticker", pdfBytes, [2, 3]);

    const rep = await auditarPdf(pdfBytes);
    expect(rep.textosFueraDePagina).toHaveLength(0);
    expect(rep.solapesTexto).toHaveLength(0);
    // Verificar que el ancho de "S/ 14,500" en el sticker chico (pág 3) no exceda el diámetro interior del sticker
    const [p3] = await renderizarPdfConPdfium(pdfBytes, { paginas: [3], scale: 2 });
    const { data: d3, info: i3 } = await sharp(p3).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    // En el sticker izquierdo superior (cx=50, cy=212 en 1x → 100, 424 en 2x), revisar borde izquierdo x=50..56 (fuera del sello rr=24):
    // no debe haber píxeles blancos de texto saliendo del sello rosado sobre el fondo crema claro
    let blancosEnBorde = 0;
    for (let y = 432; y <= 452; y++) {
      for (let x = 44; x <= 56; x++) {
        const off = (y * i3.width + x) * 3;
        if (d3[off] > 245 && d3[off + 1] > 245 && d3[off + 2] > 245) blancosEnBorde++;
      }
    }
    console.log(`[A5] pixeles blancos fuera del borde izquierdo del sticker = ${blancosEnBorde}`);
    expect(blancosEnBorde, "A5 texto tachado no debe sobresalir del sticker").toBe(0);
  });

  test("A6 · Portada de Revista con photoFormat contain llena toda la página sin franjas grises", async ({ page }) => {
    await montar(page);
    const store = tiendaBase({
      photoFormat: "contain",
      products: [
        {
          id: "p1",
          name: "Bolso rojo",
          description: "",
          price: 150,
          isOnSale: false,
          categoryId: "c1",
          image: "http://localhost:5173/__a-img__/roja-1.jpg",
          cardImageExt: null,
          visible: true,
          isSample: false,
          sortOrder: 0,
          wholesaleTiers: [],
        },
      ],
    });
    const res = await page.evaluate(
      (st) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string }> }).__generarPdf(st, { estilo: "revista" }),
      store,
    );
    const pdfBytes = new Uint8Array(Buffer.from(res.b64, "base64"));
    await exportarSiAplica("A6-revista-contain", pdfBytes, [1]);

    const [p1] = await renderizarPdfConPdfium(pdfBytes, { paginas: [1], scale: 1 });
    // Muestrear fila y=10 (borde superior): con foto roja oscurecida por gradiente 0.42, R > G+30.
    // Con franja gris claro (fondoSuave), R ≈ G ≈ B (gris/rosado claro, R-G < 15).
    const { data, info } = await sharp(p1).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const off = (10 * info.width + Math.floor(info.width / 2)) * 3;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    console.log(`[A6] pixel superior (y=10) RGB=(${r},${g},${b})`);
    expect(r - g, `A6 borde superior no debe ser franja gris: RGB=(${r},${g},${b})`).toBeGreaterThan(40);
  });
});
