/**
 * @file f75-p1-motor.spec.ts
 * @description Pruebas Playwright (movil-android) del motor F75 Parte 1 sobre una página de prueba
 * que NO entra al build de producción (`/__test-f75-pdf__` servida vía page.route).
 * Cubre: E12, E14, E15, E20, E23, E25, E27, E28, E40 y E41 + comparación 2 motores (pdfjs-dist vs pdfium)
 * + comparación portada lienzo-canvas vs PDF pág. 1 + prueba negativa (color 8 cifras y texto encimado).
 */

import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  auditarPdf,
  compararImagenesPng,
  crearLaminaContacto,
  renderizarPdfConPdfium,
} from "./helpers/pdf-audit";

const DEMOS_DIR = path.resolve(process.cwd(), "public/images/demos");
const EXPORT_DIR = process.env.F75_EXPORT_DIR || "";

function listarFotosDemo(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(webp|jpg|jpeg|png)$/i.test(e.name)) out.push(full);
    }
  };
  walk(DEMOS_DIR);
  return out.sort();
}

const DEMO_PHOTOS = listarFotosDemo();

const TEST_PAGE_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>F75 Motor Test Harness</title>
</head>
<body>
  <canvas id="preview-canvas"></canvas>
  <script type="module">
    import * as motor from "/src/lib/pdf-catalogo/index.ts";
    import * as pdfjsLib from "/node_modules/pdfjs-dist/build/pdf.mjs";
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/node_modules/pdfjs-dist/build/pdf.worker.mjs";

    window.__f75 = motor;
    window.__f75Cache = new Map();

    window.__generarPdf = async (store, opciones = {}, opts = {}) => {
      const cache = opts.usarCacheCompartida ? window.__f75Cache : new Map();
      const t0 = performance.now();
      const res = await motor.crearCatalogoPdf(store, opciones, {
        fotos: cache,
        fecha: new Date("2026-12-23T12:00:00Z"),
      });
      const elapsedMs = Math.round(performance.now() - t0);
      const buf = new Uint8Array(await res.blob.arrayBuffer());
      // Convertir a base64 por chunks para pasar a Node sin límite de stack
      let bin = "";
      const chunk = 0x8000;
      for (let i = 0; i < buf.length; i += chunk) {
        bin += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
      }
      return {
        b64: btoa(bin),
        nombre: res.nombre,
        paginas: res.paginas,
        fotosFallidas: res.fotosFallidas,
        sizeBytes: res.blob.size,
        elapsedMs,
        heapMB: performance.memory
          ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1)
          : -1,
      };
    };

    window.__dibujarPortadaCanvas = async (store, opciones = {}) => {
      const canvas = document.getElementById("preview-canvas");
      const t0 = performance.now();
      await motor.dibujarPortadaEnCanvas(store, opciones, canvas, {
        fecha: new Date("2026-12-23T12:00:00Z"),
        escala: 2,
      });
      const elapsedMs = Math.round(performance.now() - t0);
      return {
        dataUrl: canvas.toDataURL("image/png"),
        elapsedMs,
      };
    };

    window.__renderizarConPdfJs = async (b64Pdf, paginas = [1], scale = 2) => {
      const bin = atob(b64Pdf);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const doc = await pdfjsLib.getDocument({ data: bytes }).promise;
      const out = [];
      for (const p of paginas) {
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext("2d");
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        out.push(canvas.toDataURL("image/png"));
        canvas.width = 0;
        canvas.height = 0;
      }
      if (typeof doc.destroy === "function") await doc.destroy();
      return out;
    };

    window.__f75Ready = true;
  </script>
</body>
</html>`;

async function montarHarness(
  page: Page,
  handlersExtra?: (page: Page) => Promise<void>,
): Promise<void> {
  await page.route("**/__test-f75-pdf__", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: TEST_PAGE_HTML,
    });
  });

  // Servir fotos locales para cualquier URL de prueba bajo /__f75-img__/
  await page.route("**/__f75-img__/**", async (route) => {
    const url = new URL(route.request().url());
    const idxParam = Number(url.searchParams.get("i") || "0");
    const file = DEMO_PHOTOS[Math.abs(idxParam) % DEMO_PHOTOS.length];
    await route.fulfill({
      status: 200,
      contentType: "image/webp",
      headers: { "access-control-allow-origin": "*" },
      body: fs.readFileSync(file),
    });
  });

  if (handlersExtra) {
    await handlersExtra(page);
  }

  await page.goto("/__test-f75-pdf__", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => (window as unknown as { __f75Ready?: boolean }).__f75Ready === true, {
    timeout: 20_000,
  });
}

function crearTiendaBase(overrides: Record<string, unknown> = {}) {
  return {
    id: "s-test-f75",
    slug: "bloom-test",
    name: "Bloom Regalos",
    phone: "51999111222",
    countryCode: "51",
    countryIso: "PE",
    logo: "http://localhost:5173/__f75-img__/logo.webp?i=1",
    plan: "pro",
    subscriptionStatus: "active",
    planExpiresAt: "2027-12-31T00:00:00.000Z",
    model: "grid",
    brandColor: "#d81b45",
    niche: "regalos",
    bannerTagline: "Regalos y detalles que emocionan",
    showFeatured: true,
    showDiscountPct: true,
    wholesaleEnabled: true,
    showDiziBranding: true,
    mainSellerActive: true,
    mainSellerName: "Andrea",
    sellers: [],
    categories: [{ id: "c1", name: "Para regalar" }],
    products: [
      {
        id: "p1",
        name: "Box de cumpleaños sorpresa",
        price: 89,
        categoryId: "c1",
        image: "http://localhost:5173/__f75-img__/p1.webp?i=0",
        cardImageExt: "webp",
        description: "Incluye tarjeta con tu dedicatoria y lazo dorado.",
        isOnSale: false,
        originalPrice: null,
        visible: true,
        isSample: false,
        sortOrder: 1,
        tags: [],
        variations: [],
        wholesaleTiers: [
          { min_qty: 3, price: 82 },
          { min_qty: 12, price: 75 },
        ],
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

function exportarCasoSiAplica(nombre: string, pdfBytes: Uint8Array, pngs: Buffer[], cols = 5) {
  if (!EXPORT_DIR) return Promise.resolve();
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  fs.writeFileSync(path.join(EXPORT_DIR, `${nombre}.pdf`), pdfBytes);
  return crearLaminaContacto(pngs, Math.min(cols, pngs.length)).then((lamina) => {
    fs.writeFileSync(path.join(EXPORT_DIR, `${nombre}.png`), lamina);
  });
}

test.describe("F75 Parte 1 · Motor PDF y estilo Vitrina (Playwright)", () => {
  test("E12, E14, E15, E20, E23, E41 · PDF real auditado con 2 motores (pdfjs-dist vs pdfium) + portada canvas vs PDF", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await montarHarness(page);

    const store = crearTiendaBase({
      name: "Ño Ñañitas 🌸 del Perú Tienda Oficial", // 36+ chars con tildes, eñes y emoji
      products: [
        {
          id: "p1",
          name: 'Paño añejo ¿sí? & "Café" #1',
          price: 89,
          categoryId: "c1",
          image: "http://localhost:5173/__f75-img__/p1.webp?i=2",
          cardImageExt: "webp",
          description: "Algodón suave con detalles hechos a mano.",
          isOnSale: true,
          originalPrice: 120,
          visible: true,
          isSample: false,
          sortOrder: 1,
          tags: [],
          variations: [],
          wholesaleTiers: [
            { min_qty: 3, price: 82 },
            { min_qty: 12, price: 75 },
          ],
          createdAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "p2",
          name: "Vestido midi elegante de lino natural con cinturón tejido a mano edición oro", // 76 letras
          price: 1200,
          categoryId: "c1",
          image: "http://localhost:5173/__f75-img__/p2.webp?i=3",
          cardImageExt: "webp",
          description: "Edición limitada.",
          isOnSale: true,
          originalPrice: 1500,
          visible: true,
          isSample: false,
          sortOrder: 2,
          tags: [],
          variations: [],
          wholesaleTiers: [],
          createdAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "p3",
          name: "Mini torta de chocolate",
          price: null,
          categoryId: "c1",
          image: "http://localhost:5173/__f75-img__/p3.webp?i=4",
          cardImageExt: "webp",
          description: "",
          isOnSale: true,
          originalPrice: null, // oferta sin precio original
          visible: true,
          isSample: false,
          sortOrder: 3,
          tags: [],
          variations: [],
          wholesaleTiers: [],
          createdAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "p4",
          name: "Arreglo de rosas rojas",
          price: 49.9,
          categoryId: "c1",
          image: "http://localhost:5173/__f75-img__/p4.webp?i=5",
          cardImageExt: "webp",
          description: "Rosas frescas.",
          isOnSale: false,
          originalPrice: null,
          visible: true,
          isSample: false,
          sortOrder: 4,
          tags: [],
          variations: [],
          wholesaleTiers: [],
          createdAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "p5",
          name: "Supercalifragilisticoespialido", // 30 letras sin espacios (E15, en página grande baja de tamaño y no se corta)
          price: 65,
          categoryId: "c1",
          image: "http://localhost:5173/__f75-img__/p5.webp?i=6",
          cardImageExt: "webp",
          description: "Para 6 personas.",
          isOnSale: false,
          originalPrice: null,
          visible: true,
          isSample: false,
          sortOrder: 5,
          tags: [],
          variations: [],
          wholesaleTiers: [],
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
    });

    const res = await page.evaluate((st) => (window as any).__generarPdf(st), store);
    expect(res.fotosFallidas).toEqual([]);
    expect(res.nombre).toBe("catalogo-bloom-test-2026-12.pdf");

    const pdfBytes = Uint8Array.from(Buffer.from(res.b64, "base64"));
    const reporte = await auditarPdf(pdfBytes);

    // E12: tildes, eñes, ¿¡ y precios sin .00
    expect(reporte.textoCompleto).toContain("Paño añejo ¿sí?");
    expect(reporte.textoCompleto).toContain("Ño Ñañitas del Perú");
    expect(reporte.textoCompleto).toContain("S/ 1,200");
    expect(reporte.textoCompleto).toContain("S/ 49.90");
    expect(reporte.textoCompleto).toContain("A consultar");
    expect(reporte.textoCompleto).toContain("Oferta");
    expect(reporte.textoCompleto).toContain("-25%");

    // E15: palabra de 30 letras completa sin cortarse
    expect(reporte.textoCompleto).toContain("Supercalifragilisticoespialido");

    // E20: enlace WhatsApp con &, #, comillas y eñes
    const waLinks = reporte.enlaces.filter((e) => e.url?.startsWith("https://wa.me/51999111222"));
    expect(waLinks.length).toBeGreaterThanOrEqual(5);
    const linkP1 = waLinks.find((e) =>
      decodeURIComponent(e.url || "").includes('Paño añejo ¿sí? & "Café" #1'),
    );
    expect(linkP1).toBeDefined();

    // E23: QR leído con jsQR
    expect(reporte.qrUrl).toBe("https://dizi.idenza.site/t/bloom-test");

    // E41 + E14: sin 8-hex, sin NaN/undefined, sin texto fuera de página ni solapes
    expect(reporte.colores8Cifras).toEqual([]);
    expect(reporte.streamsConNan).toBe(0);
    expect(reporte.streamsConUndefined).toBe(0);
    expect(reporte.textosFueraDePagina).toEqual([]);
    expect(reporte.solapesTexto).toEqual([]);

    // Comparación 2 motores: PDFium vs PDF.js (todas las páginas)
    const pagNums = Array.from({ length: reporte.paginas }, (_, i) => i + 1);
    const [pngsPdfium, dataUrlsPdfJs] = await Promise.all([
      renderizarPdfConPdfium(pdfBytes, { paginas: pagNums, scale: 2 }),
      page.evaluate(
        ([b64, ps]) => (window as any).__renderizarConPdfJs(b64, ps, 2),
        [res.b64, pagNums],
      ) as Promise<string[]>,
    ]);

    for (let i = 0; i < pagNums.length; i++) {
      const pngPdfJs = Buffer.from(dataUrlsPdfJs[i].split(",")[1], "base64");
      const diff = await compararImagenesPng(pngsPdfium[i], pngPdfJs);
      expect(diff.maePct).toBeLessThan(4.0);
    }

    // Comparación portada LienzoCanvas (Opción B) vs página 1 del PDF
    const prev = await page.evaluate((st) => (window as any).__dibujarPortadaCanvas(st), store);
    const pngCanvas = Buffer.from(prev.dataUrl.split(",")[1], "base64");
    const diffPortada = await compararImagenesPng(pngsPdfium[0], pngCanvas);
    console.log(
      `[F75 Portada Canvas vs PDF] canvasMs=${prev.elapsedMs}ms maePct=${diffPortada.maePct}% diffPixelsPct=${diffPortada.diffPixelsPct}%`,
    );
    expect(diffPortada.maePct).toBeLessThan(6.0);

    if (EXPORT_DIR) {
      fs.mkdirSync(EXPORT_DIR, { recursive: true });
      fs.writeFileSync(path.join(EXPORT_DIR, "portada-pdf-p1.png"), pngsPdfium[0]);
      fs.writeFileSync(path.join(EXPORT_DIR, "portada-canvas.png"), pngCanvas);
    }
  });

  test("E25 y E28 · Formatos square/portrait/contain sin estirar y producto sin _c900 usa original", async ({
    page,
  }) => {
    const urlsPedidas: string[] = [];
    await montarHarness(page, async (p) => {
      await p.route("**/storage/v1/object/public/images/**", async (route) => {
        urlsPedidas.push(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "image/webp",
          headers: { "access-control-allow-origin": "*" },
          body: fs.readFileSync(DEMO_PHOTOS[0]),
        });
      });
    });

    for (const formato of ["square", "portrait", "contain", null] as const) {
      const store = crearTiendaBase({
        photoFormat: formato,
        products: [
          {
            id: "p-sin-c900",
            name: `Producto formato ${formato ?? "auto"}`,
            price: 75,
            categoryId: "c1",
            image:
              "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_demo/products/foto1.webp",
            cardImageExt: null, // sin _c900 (E28)
            description: "Prueba de formato",
            isOnSale: false,
            originalPrice: null,
            visible: true,
            isSample: false,
            sortOrder: 1,
            tags: [],
            variations: [],
            wholesaleTiers: [],
            createdAt: "2026-12-01T10:00:00.000Z",
          },
        ],
      });
      const res = await page.evaluate((st) => (window as any).__generarPdf(st), store);
      expect(res.fotosFallidas).toEqual([]);
      const pdfBytes = Uint8Array.from(Buffer.from(res.b64, "base64"));
      const rep = await auditarPdf(pdfBytes, { verificarQr: false });
      expect(rep.colores8Cifras).toEqual([]);
      expect(rep.solapesTexto).toEqual([]);
    }

    // E28: ninguna petición debió pedir _c900 porque cardImageExt es null
    expect(urlsPedidas.length).toBeGreaterThan(0);
    expect(urlsPedidas.some((u) => u.includes("_c900"))).toBe(false);
  });

  test("E27 · Respaldo CDN → Supabase, conteo exacto de 3 fotos fallidas y Reintentar pide solo esas 3", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const fallosActivos = new Set(["fail1", "fail2", "fail3"]);
    const peticionesPorId: Record<string, number> = {};

    await montarHarness(page, async (p) => {
      // Simular que CDN falla siempre y cae a Supabase
      await p.route("**/*.b-cdn.net/**", async (route) => {
        await route.abort("failed");
      });
      await p.route("**/storage/v1/object/public/images/**", async (route) => {
        const url = route.request().url();
        const match = url.match(/products\/([^._/]+)/);
        const id = match ? match[1] : "otro";
        peticionesPorId[id] = (peticionesPorId[id] || 0) + 1;
        if (fallosActivos.has(id)) {
          await route.fulfill({ status: 500, body: "error simulado" });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "image/webp",
          headers: { "access-control-allow-origin": "*" },
          body: fs.readFileSync(DEMO_PHOTOS[1]),
        });
      });
    });

    const prods = ["ok1", "ok2", "fail1", "fail2", "fail3"].map((id, idx) => ({
      id,
      name: `Producto ${id}`,
      price: 50 + idx,
      categoryId: "c1",
      image: `https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_demo/products/${id}.webp`,
      cardImageExt: "webp",
      description: "",
      isOnSale: false,
      originalPrice: null,
      visible: true,
      isSample: false,
      sortOrder: idx + 1,
      tags: [],
      variations: [],
      wholesaleTiers: [],
      createdAt: "2026-12-01T10:00:00.000Z",
    }));

    const store = crearTiendaBase({ logo: null, products: prods });

    // 1er intento: fallan exactamente 3 fotos (fail1, fail2, fail3)
    const r1 = await page.evaluate(
      (st) => (window as any).__generarPdf(st, {}, { usarCacheCompartida: true }),
      store,
    );
    expect(r1.fotosFallidas).toHaveLength(3);
    expect(r1.fotosFallidas.map((f: { id: string }) => f.id).sort()).toEqual(["fail1", "fail2", "fail3"]);

    const countOk1Antes = peticionesPorId["ok1"] || 0;
    const countOk2Antes = peticionesPorId["ok2"] || 0;

    // 2do intento ("Reintentar"): ahora se recuperan las 3 fallidas -> NO debe volver a pedir ok1 ni ok2
    fallosActivos.clear();
    const r2 = await page.evaluate(
      (st) => (window as any).__generarPdf(st, {}, { usarCacheCompartida: true }),
      store,
    );
    expect(r2.fotosFallidas).toEqual([]);
    expect(peticionesPorId["ok1"]).toBe(countOk1Antes);
    expect(peticionesPorId["ok2"]).toBe(countOk2Antes);
  });

  test("Prueba negativa §4 · El auditor detecta un color de 8 cifras y un texto encimado", async () => {
    const { jsPDF } = await import("jspdf");

    // 1. PDF roto con texto encimado (mismas coordenadas exactas)
    const docSolape = new jsPDF({ unit: "pt", format: [360, 640], compress: true });
    docSolape.setFont("helvetica", "normal");
    docSolape.setFontSize(16);
    docSolape.text("Texto Uno Encimado", 40, 100);
    docSolape.text("Texto Dos Encimado", 42, 101);
    const bytesSolape = new Uint8Array(docSolape.output("arraybuffer"));
    const repSolape = await auditarPdf(bytesSolape, { verificarQr: false });
    expect(repSolape.solapesTexto.length).toBeGreaterThan(0);

    // 2. PDF roto con color de 8 cifras en el stream
    const docHex8 = new jsPDF({ unit: "pt", format: [360, 640], compress: false });
    docHex8.setFont("helvetica", "normal");
    docHex8.setFontSize(14);
    docHex8.text("Prueba", 40, 100);
    const rawPdf = docHex8.output("arraybuffer");
    const conHex8 = Buffer.concat([
      Buffer.from(rawPdf),
      Buffer.from("\n% #ffffffcc\n", "latin1"),
    ]);
    const repHex8 = await auditarPdf(new Uint8Array(conHex8), { verificarQr: false });
    expect(repHex8.colores8Cifras).toContain("#ffffffcc");
  });

  test("E40 · Medición de rendimiento (CPU 4× + Fast 4G) con 26, 100 y 251 productos", async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await montarHarness(page);

    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 60,
      downloadThroughput: (9 * 1024 * 1024) / 8,
      uploadThroughput: (1.5 * 1024 * 1024) / 8,
    });

    for (const total of [26, 100, 251]) {
      const cats = Array.from({ length: 5 }, (_, i) => ({ id: `c${i + 1}`, name: `Categoría ${i + 1}` }));
      const prods = Array.from({ length: total }, (_, i) => ({
        id: `p-${total}-${i + 1}`,
        name: `Producto catálogo #${i + 1}`,
        price: i % 6 === 0 ? null : 45 + (i % 120),
        categoryId: `c${(i % 5) + 1}`,
        image: `http://localhost:5173/__f75-img__/p-${total}-${i}.webp?i=${i}`,
        cardImageExt: "webp",
        description: "",
        isOnSale: i % 9 === 0,
        originalPrice: i % 9 === 0 ? 180 : null,
        visible: true,
        isSample: false,
        sortOrder: i + 1,
        tags: [],
        variations: [],
        wholesaleTiers: [],
        createdAt: "2026-12-01T10:00:00.000Z",
      }));

      const store = crearTiendaBase({ categories: cats, products: prods });
      const r = await page.evaluate((st) => (window as any).__generarPdf(st), store);
      const sizeMB = +(r.sizeBytes / (1024 * 1024)).toFixed(2);
      const sec = +(r.elapsedMs / 1000).toFixed(2);
      console.log(
        `[E40] n=${total} pages=${r.paginas} sizeMB=${sizeMB} timeSec=${sec} heapMB=${r.heapMB} fallidas=${r.fotosFallidas.length}`,
      );

      expect(r.fotosFallidas).toEqual([]);
      if (total === 26) {
        expect(sizeMB).toBeLessThanOrEqual(1.5);
        expect(sec).toBeLessThanOrEqual(15);
      } else if (total === 100) {
        expect(sizeMB).toBeLessThanOrEqual(4.0);
      } else if (total === 251) {
        expect(sizeMB).toBeLessThanOrEqual(8.0);
        expect(sec).toBeLessThanOrEqual(90);
      }
    }
  });

  test("Láminas §5.6 · Genera y audita todos los casos visuales de Vitrina", async ({ page }) => {
    test.skip(!EXPORT_DIR, "Solo se ejecuta cuando F75_EXPORT_DIR está definido");
    test.setTimeout(180_000);
    await montarHarness(page);

    const makeProds = (n: number, nCats = 1, extra?: (i: number) => Record<string, unknown>) =>
      Array.from({ length: n }, (_, i) => ({
        id: `p${i + 1}`,
        name: `Producto especial ${i + 1}`,
        price: i % 5 === 4 ? null : 45 + i * 10,
        categoryId: `c${(i % nCats) + 1}`,
        image: `http://localhost:5173/__f75-img__/p${i + 1}.webp?i=${i}`,
        cardImageExt: "webp",
        description: "Detalle corto del producto.",
        isOnSale: i === 1,
        originalPrice: i === 1 ? 120 : null,
        visible: true,
        isSample: false,
        sortOrder: i + 1,
        tags: [],
        variations: [],
        wholesaleTiers: [],
        createdAt: "2026-12-01T10:00:00.000Z",
        ...(extra ? extra(i) : {}),
      }));

    const makeCats = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, name: `Categoría ${i + 1}` }));

    const casos: Array<{ nombre: string; store: Record<string, unknown>; maxPags?: number }> = [
      { nombre: "01-un-producto", store: crearTiendaBase({ products: makeProds(1) }) },
      { nombre: "02-dos-productos", store: crearTiendaBase({ products: makeProds(2) }) },
      { nombre: "03-cinco-productos", store: crearTiendaBase({ products: makeProds(5) }) },
      {
        nombre: "04-seis-en-5-cats",
        store: crearTiendaBase({ categories: makeCats(5), products: makeProds(6, 5) }),
      },
      { nombre: "05-doce-productos", store: crearTiendaBase({ products: makeProds(12) }) },
      { nombre: "06-trece-productos-e46", store: crearTiendaBase({ products: makeProds(13) }) },
      {
        nombre: "07-veintiseis-productos",
        store: crearTiendaBase({ categories: makeCats(4), products: makeProds(26, 4) }),
        maxPags: 6,
      },
      {
        nombre: "08-32-en-20-cats",
        store: crearTiendaBase({ categories: makeCats(20), products: makeProds(32, 20) }),
        maxPags: 6,
      },
      {
        nombre: "09-por-mayor-y-ofertas",
        store: crearTiendaBase({
          wholesaleEnabled: true,
          showDiscountPct: true,
          products: makeProds(5, 1, (i) => {
            if (i === 0)
              return {
                price: 89,
                wholesaleTiers: [
                  { min_qty: 3, price: 82 },
                  { min_qty: 12, price: 75 },
                ],
              };
            if (i === 1)
              return {
                price: 45,
                isOnSale: true,
                originalPrice: 60,
                wholesaleTiers: [
                  { min_qty: 3, price: 41 },
                  { min_qty: 12, price: 38 },
                ],
              };
            if (i === 2) return { price: 120, isOnSale: true, originalPrice: null };
            if (i === 4)
              return {
                price: 1200,
                isOnSale: true,
                originalPrice: 1500,
                wholesaleTiers: [
                  { min_qty: 6, price: 1058.5 },
                  { min_qty: 24, price: 1020 },
                ],
              };
            return {};
          }),
        }),
      },
      {
        nombre: "10-cierre-2-vendedores",
        store: crearTiendaBase({
          plan: "pro",
          sellers: [{ id: "s1", name: "Bruno", phone: "51999333444", countryIso: "PE", active: true }],
        }),
      },
      {
        nombre: "11-cierre-3-vendedores",
        store: crearTiendaBase({
          plan: "pro",
          sellers: [
            { id: "s1", name: "Tienda centro", phone: "51999333444", countryIso: "PE", active: true },
            {
              id: "s2",
              name: "Lucía Fernández de la Torre",
              phone: "51999555666",
              countryIso: "PE",
              active: true,
            },
          ],
        }),
      },
      {
        nombre: "12-cierre-5-vendedores",
        store: crearTiendaBase({
          plan: "ilimitado",
          sellers: [
            { id: "s1", name: "Tienda centro", phone: "51999333444", countryIso: "PE", active: true },
            { id: "s2", name: "Lucía", phone: "51999555666", countryIso: "PE", active: true },
            { id: "s3", name: "Marco", phone: "51999777888", countryIso: "PE", active: true },
            { id: "s4", name: "Rosa", phone: "51999000111", countryIso: "PE", active: true },
          ],
        }),
      },
      {
        nombre: "13-sin-fotos",
        store: crearTiendaBase({
          logo: null,
          products: makeProds(3, 1, () => ({ image: "" })),
        }),
      },
      {
        nombre: "14-nombre-76-letras",
        store: crearTiendaBase({
          name: "Tienda con Nombre Largo de 36 Letras",
          products: makeProds(2, 1, (i) => ({
            name:
              i === 0
                ? "Vestido midi elegante de lino natural con cinturón tejido a mano edición oro"
                : "Supercalifragilisticoespialido",
          })),
        }),
      },
      { nombre: "15-color-blanco", store: crearTiendaBase({ brandColor: "#ffffff" }) },
      { nombre: "16-color-negro", store: crearTiendaBase({ brandColor: "#000000" }) },
      { nombre: "17-color-amarillo-claro", store: crearTiendaBase({ brandColor: "#fef08a" }) },
      { nombre: "18-color-rojo-puro", store: crearTiendaBase({ brandColor: "#ff0000" }) },
    ];

    for (const caso of casos) {
      const r = await page.evaluate((st) => (window as any).__generarPdf(st), caso.store);
      const pdfBytes = Uint8Array.from(Buffer.from(r.b64, "base64"));
      const rep = await auditarPdf(pdfBytes);
      expect(rep.colores8Cifras, `${caso.nombre} 8-hex`).toEqual([]);
      expect(rep.streamsConNan, `${caso.nombre} NaN`).toBe(0);
      expect(rep.textosFueraDePagina, `${caso.nombre} fuera`).toEqual([]);
      expect(rep.solapesTexto, `${caso.nombre} solapes`).toEqual([]);
      expect(rep.qrUrl, `${caso.nombre} QR`).toBe("https://dizi.idenza.site/t/bloom-test");

      const paginasAExportar = caso.maxPags
        ? Array.from({ length: Math.min(caso.maxPags - 1, rep.paginas - 1) }, (_, i) => i + 1).concat([
            rep.paginas,
          ])
        : Array.from({ length: rep.paginas }, (_, i) => i + 1);
      const pngs = await renderizarPdfConPdfium(pdfBytes, { paginas: paginasAExportar, scale: 1.5 });
      await exportarCasoSiAplica(caso.nombre, pdfBytes, pngs, 5);
    }
  });
});
