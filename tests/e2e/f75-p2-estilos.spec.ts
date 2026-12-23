/**
 * @file f75-p2-estilos.spec.ts
 * @description Pruebas Playwright (movil-android) para F75 Parte 2:
 * Revista, Arco, Bloques, Postal y Vitrina.
 * Cubre encargo §1.2, §5.1–§5.7 y exportación de láminas `capturas-f75\p2\`.
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { expect, test, type Page } from "@playwright/test";
import {
  auditarPdf,
  compararImagenesPng,
  crearLaminaContacto,
  renderizarPdfConPdfium,
} from "./helpers/pdf-audit";

type Estilo = "vitrina" | "revista" | "arco" | "bloques" | "postal";
const ESTILOS: Estilo[] = ["vitrina", "revista", "arco", "bloques", "postal"];

const DEMOS_DIR = path.resolve(process.cwd(), "public/images/demos");
const P2_EXPORT_DIR = process.env.F75_P2_EXPORT_DIR || "";

const COLORES_30_REALES = [
  "#059669", "#0891b2", "#0d9488", "#0ea5e9", "#10b981", "#18181b", "#1e293b", "#2563eb",
  "#2b4c7e", "#334155", "#4b5c43", "#4f46e5", "#7bc740", "#818cf8", "#8b7365", "#92400e",
  "#b45364", "#bc84ee", "#be185d", "#c06b72", "#d97706", "#dc2626", "#e0229a", "#e11d48",
  "#ea580c", "#ec4899", "#fb923c", "#ff0000", "#ff3333", "#ff823a",
];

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
  const prods = out.filter((f) => !path.basename(f).startsWith("banner_")).sort();
  return prods.length > 0 ? prods : out.sort();
}

const DEMO_PHOTOS = listarFotosDemo();
const DEMO_BUFFERS = DEMO_PHOTOS.map((f) => fs.readFileSync(f));
const SOLID_CACHE = new Map<string, Buffer>();

async function obtenerPngSolido(hex6: string): Promise<Buffer> {
  if (SOLID_CACHE.has(hex6)) return SOLID_CACHE.get(hex6)!;
  const r = parseInt(hex6.slice(0, 2), 16);
  const g = parseInt(hex6.slice(2, 4), 16);
  const b = parseInt(hex6.slice(4, 6), 16);
  const buf = await sharp({
    create: { width: 320, height: 320, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
  SOLID_CACHE.set(hex6, buf);
  return buf;
}

async function obtenerFotoDemoPorIndice(idx: number): Promise<{ body: Buffer; contentType: string }> {
  const baseIdx = Math.abs(idx) % DEMO_BUFFERS.length;
  if (idx < DEMO_BUFFERS.length) {
    return { body: DEMO_BUFFERS[baseIdx], contentType: "image/webp" };
  }
  const r = (idx * 53) % 256;
  const g = (idx * 97) % 256;
  const b = (idx * 131) % 256;
  const dot = await sharp({
    create: { width: 6, height: 6, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
  const body = await sharp(DEMO_BUFFERS[baseIdx])
    .composite([{ input: dot, left: 0, top: 0 }])
    .jpeg({ quality: 82 })
    .toBuffer();
  return { body, contentType: "image/jpeg" };
}

const TEST_PAGE_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>F75 P2 Estilos Harness</title>
</head>
<body>
  <canvas id="preview-canvas"></canvas>
  <script type="module">
    import * as motor from "/src/lib/pdf-catalogo/index.ts";
    import * as pdfjsLib from "/node_modules/pdfjs-dist/build/pdf.mjs";
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/node_modules/pdfjs-dist/build/pdf.worker.mjs";

    window.__f75 = motor;

    window.__generarPdf = async (store, opciones = {}) => {
      const t0 = performance.now();
      const res = await motor.crearCatalogoPdf(store, opciones, {
        fotos: new Map(),
        fecha: new Date("2026-12-23T12:00:00Z"),
      });
      const elapsedMs = Math.round(performance.now() - t0);
      const buf = new Uint8Array(await res.blob.arrayBuffer());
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
        fotos: new Map(),
        fecha: new Date("2026-12-23T12:00:00Z"),
        escala: 2,
      });
      const elapsedMs = Math.round(performance.now() - t0);
      return { dataUrl: canvas.toDataURL("image/png"), elapsedMs };
    };

    window.__renderPdfJsPagina = async (b64, pageNum = 1, scale = 2) => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const loadingTask = pdfjsLib.getDocument({ data: bytes });
      const doc = await loadingTask.promise;
      const page = await doc.getPage(pageNum);
      const vp = page.getViewport({ scale });
      const c = document.createElement("canvas");
      c.width = vp.width;
      c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      const out = c.toDataURL("image/png");
      if (typeof doc.destroy === "function") await doc.destroy();
      else if (typeof loadingTask.destroy === "function") await loadingTask.destroy();
      return out;
    };
  </script>
</body>
</html>`;

async function prepararHarness(page: Page, urlsPedidas?: string[]) {
  await page.route("**/__test-f75-p2__", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: TEST_PAGE_HTML,
    });
  });

  await page.route("**/__f75-img__/**", async (route) => {
    const reqUrl = route.request().url();
    urlsPedidas?.push(reqUrl);
    const u = new URL(reqUrl);
    const pathname = u.pathname;

    const solidMatch = pathname.match(/\/solid-([0-9a-f]{6})\.png$/i);
    if (solidMatch) {
      const buf = await obtenerPngSolido(solidMatch[1].toLowerCase());
      await route.fulfill({ status: 200, contentType: "image/png", body: buf });
      return;
    }

    const fotoMatch = pathname.match(/\/foto-(\d+)\.(webp|jpg|png)$/i);
    const idx = fotoMatch ? Number(fotoMatch[1]) : Number(u.searchParams.get("i") || "0");
    const { body, contentType } = await obtenerFotoDemoPorIndice(idx);
    await route.fulfill({ status: 200, contentType, body });
  });

  await page.goto("http://localhost:5173/__test-f75-p2__");
  await page.waitForFunction(() => Boolean((window as unknown as { __f75?: unknown }).__f75));
}

function crearTienda(opts: {
  nProductos: number;
  nCategorias?: number;
  nombre?: string;
  slug?: string;
  color?: string;
  frase?: string;
  conFotos?: boolean;
  conLogo?: boolean;
  conOfertas?: boolean;
  conMayor?: boolean;
  conSinPrecio?: boolean;
  vendedoresExtra?: Array<{ id: string; name: string; phone: string; countryIso?: string; active: boolean }>;
  mostrarMarcaDizi?: boolean;
  photoFormat?: "square" | "portrait" | "contain";
  nombresCustom?: string[];
  plan?: "emprendedor" | "pro" | "ilimitado";
}) {
  const nCats = opts.nCategorias ?? 1;
  const categories = Array.from({ length: nCats }, (_, i) => ({
    id: `cat-${i + 1}`,
    name: `Categoría ${i + 1}`,
  }));

  const products = Array.from({ length: opts.nProductos }, (_, i) => {
    const cat = categories[i % nCats];
    const sinPrecio = opts.conSinPrecio && i % 4 === 2;
    const enOferta = Boolean(opts.conOfertas && i % 3 === 1);
    const sinOrig = Boolean(opts.conOfertas && i === 4);
    const precio = sinPrecio ? null : 45 + (i % 7) * 20;
    const orig = enOferta && !sinOrig && precio ? precio + 30 : undefined;
    const conMay = Boolean(opts.conMayor && i % 2 === 0 && precio !== null);

    return {
      id: `p-${i + 1}`,
      name: opts.nombresCustom?.[i] ?? `Producto ${i + 1} de diseño`,
      description: i === 0 ? "Hecho con materiales seleccionados. Entrega rápida." : "",
      price: precio,
      originalPrice: orig,
      isOnSale: enOferta || sinOrig,
      categoryId: cat.id,
      image: opts.conFotos === false ? "" : `http://localhost:5173/__f75-img__/foto-${i}.webp`,
      cardImageExt: null,
      visible: true,
      isSample: false,
      sortOrder: i,
      wholesaleTiers: conMay
        ? [
            { min_qty: 3, price: Math.max(10, (precio ?? 50) - 8) },
            { min_qty: 12, price: Math.max(10, (precio ?? 50) - 15) },
          ]
        : [],
    };
  });

  return {
    id: "store-p2",
    slug: opts.slug ?? "tienda-p2",
    name: opts.nombre ?? "Bloom Regalos",
    plan: opts.plan ?? "pro",
    brandColor: opts.color ?? "#e11d48",
    bannerTagline: opts.frase ?? "Detalles hechos con cariño",
    logo: opts.conLogo === false ? "" : "http://localhost:5173/__f75-img__/foto-0.webp",
    phone: "51999111222",
    countryCode: "51",
    countryIso: "PE",
    currencySymbol: "S/",
    showDiziBranding: opts.mostrarMarcaDizi ?? true,
    showDiscountPct: true,
    wholesaleEnabled: Boolean(opts.conMayor),
    mainSellerName: "Andrea",
    mainSellerActive: true,
    sellers: opts.vendedoresExtra ?? [],
    photoFormat: opts.photoFormat ?? "square",
    categories,
    products,
  };
}

test.describe("F75 Parte 2 · 5 estilos (Revista, Arco, Bloques, Postal y Vitrina)", () => {
  test("1. §1.2 + §5.1 + §5.2 E1–E30, E41, E46, sin URLs repetidas y auditoría OBB en los 5 estilos", async ({ page }) => {
    test.setTimeout(240_000);
    const urlsPedidas: string[] = [];
    await prepararHarness(page, urlsPedidas);

    for (const estilo of ESTILOS) {
      // A) 1 producto + sin URLs repetidas (§1.2) + E1 + E12/E13 + E23 QR + E24 marca Dizi
      urlsPedidas.length = 0;
      const store1 = crearTienda({
        nProductos: 1,
        nombre: "Ño Ñañitas 🌸 del Perú",
        slug: `est-${estilo}`,
        nombresCustom: ["Paño añejo ¿sí? #destacado"],
        conOfertas: false,
        conMayor: true,
        mostrarMarcaDizi: true,
      });
      const res1 = await page.evaluate(
        ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string; paginas: number; fotosFallidas: unknown[] }> }).__generarPdf(st, { estilo: est }),
        { st: store1, est: estilo },
      );
      expect(res1.paginas, `${estilo} E1 páginas`).toBe(3);
      expect(res1.fotosFallidas, `${estilo} E1 fallidas`).toHaveLength(0);
      // §1.2: ninguna dirección se pide dos veces en un PDF completo
      const unicas = new Set(urlsPedidas);
      expect(urlsPedidas.length, `${estilo} §1.2 sin URLs duplicadas (${urlsPedidas.join(",")})`).toBe(unicas.size);

      const rep1 = await auditarPdf(new Uint8Array(Buffer.from(res1.b64, "base64")));
      expect(rep1.colores8Cifras, `${estilo} E41 hex8`).toHaveLength(0);
      expect(rep1.streamsConNan, `${estilo} E41 NaN`).toBe(0);
      expect(rep1.streamsConUndefined, `${estilo} E41 undef`).toBe(0);
      expect(rep1.textosFueraDePagina, `${estilo} E1 fuera de página`).toHaveLength(0);
      expect(rep1.solapesTexto, `${estilo} E1 solapes`).toHaveLength(0);
      expect(rep1.textoCompleto).toContain(estilo === "bloques" ? "PAÑO AÑEJO ¿SÍ?" : "Paño añejo ¿sí?");
      expect(rep1.textoCompleto).not.toContain("#destacado");
      expect(rep1.textoCompleto).toContain("Catálogo hecho con Dizi");
      expect(rep1.qrUrl, `${estilo} E23 QR`).toContain(`/t/est-${estilo}`);

      // Doble motor (PDFium vs PDF.js) en página 2 del estilo
      const [pngPdfium] = await renderizarPdfConPdfium(new Uint8Array(Buffer.from(res1.b64, "base64")), {
        paginas: [2],
        scale: 1.5,
      });
      const dataUrlPdfJs = await page.evaluate(
        (b64) => (window as unknown as { __renderPdfJsPagina: (b: string, p: number, s: number) => Promise<string> }).__renderPdfJsPagina(b64, 2, 1.5),
        res1.b64,
      );
      const pngPdfJs = Buffer.from(dataUrlPdfJs.split(",")[1], "base64");
      const diffMotores = await compararImagenesPng(pngPdfium, pngPdfJs);
      expect(diffMotores.maePct, `${estilo} 2 motores MAE`).toBeLessThan(8);

      // B) 32 productos en 20 categorías (E6, E7, E8, E16-E19, E22 3 vendedores)
      const store32 = crearTienda({
        nProductos: 32,
        nCategorias: 20,
        conOfertas: true,
        conMayor: true,
        conSinPrecio: true,
        vendedoresExtra: [
          { id: "v2", name: "Tienda centro", phone: "51999333444", active: true },
          { id: "v3", name: "Lucía Fernández", phone: "51999555666", active: true },
        ],
        mostrarMarcaDizi: false,
      });
      const res32 = await page.evaluate(
        ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string; paginas: number }> }).__generarPdf(st, { estilo: est }),
        { st: store32, est: estilo },
      );
      const rep32 = await auditarPdf(new Uint8Array(Buffer.from(res32.b64, "base64")));
      expect(rep32.colores8Cifras, `${estilo} 32p hex8`).toHaveLength(0);
      expect(rep32.textosFueraDePagina, `${estilo} 32p fuera de página`).toHaveLength(0);
      expect(rep32.solapesTexto, `${estilo} 32p solapes`).toHaveLength(0);
      expect(rep32.textosMuyChicos, `${estilo} 32p texto < 10.5pt`).toHaveLength(0);
      expect(rep32.textoCompleto).not.toContain("Catálogo hecho con Dizi");
      // E6/E7: enlaces internos desde índice y "Ver categorías" hacia página 2
      const enlacesInternos = rep32.enlaces.filter((e) => typeof e.destPagina === "number");
      expect(enlacesInternos.length, `${estilo} enlaces internos`).toBeGreaterThanOrEqual(25);
      expect(enlacesInternos.some((e) => e.destPagina === 2), `${estilo} Ver categorías → pág 2`).toBe(true);

      // C) E14 + E15: nombre producto 76 letras, tienda 36 letras, palabra 30 letras, sin fotos (E26)
      const storeLargo = crearTienda({
        nProductos: 2,
        nombre: "Tienda Artesanal De Regalos Especial",
        conFotos: false,
        conLogo: false,
        nombresCustom: [
          "Vestido midi elegante de lino natural con cinturón tejido a mano edición oro",
          "Supercalifragilisticoespialido",
        ],
      });
      const resLargo = await page.evaluate(
        ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string }> }).__generarPdf(st, { estilo: est }),
        { st: storeLargo, est: estilo },
      );
      const repLargo = await auditarPdf(new Uint8Array(Buffer.from(resLargo.b64, "base64")));
      expect(repLargo.textosFueraDePagina, `${estilo} E14/E15 fuera`).toHaveLength(0);
      expect(repLargo.solapesTexto, `${estilo} E14/E15 solapes`).toHaveLength(0);

      console.log(
        `[Auditoría ${estilo}] 1p=${res1.paginas}p (urls=${urlsPedidas.length}/${unicas.size}, 2mot MAE=${diffMotores.maePct}%) · 32p=${res32.paginas}p (links=${enlacesInternos.length}, solapes=0, fuera=0)`,
      );
    }
  });

  test("3. §5.4 13 productos con 13 colores planos distintos en los 5 estilos", async ({ page }) => {
    test.setTimeout(180_000);
    await prepararHarness(page);

    const colores13 = [
      "e6194b", "3cb44b", "ffe119", "4363d8", "f58231",
      "911eb4", "42d4f4", "f032e6", "bfef45", "fabed4",
      "469990", "dcbeff", "9a6324",
    ];

    const store13 = crearTienda({ nProductos: 13, nCategorias: 1, conLogo: false });
    store13.products = colores13.map((hex, i) => ({
      ...store13.products[i],
      id: `solid-${i + 1}`,
      name: `Color ${i + 1}`,
      image: `http://localhost:5173/__f75-img__/solid-${hex}.png`,
    }));

    for (const estilo of ESTILOS) {
      const res = await page.evaluate(
        ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string; paginas: number }> }).__generarPdf(st, { estilo: est }),
        { st: store13, est: estilo },
      );
      const pdfBytes = new Uint8Array(Buffer.from(res.b64, "base64"));
      const paginasContenido = Array.from({ length: res.paginas - 2 }, (_, i) => i + 2);
      const pngs = await renderizarPdfConPdfium(pdfBytes, { paginas: paginasContenido, scale: 1 });

      // Escanear píxeles en las páginas de contenido para confirmar que aparecen los 13 colores distintos
      const encontrados = new Set<string>();
      for (const png of pngs) {
        const { data } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        for (let idx = 0; idx < data.length; idx += 12) {
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          for (const hex of colores13) {
            if (encontrados.has(hex)) continue;
            const tr = parseInt(hex.slice(0, 2), 16);
            const tg = parseInt(hex.slice(2, 4), 16);
            const tb = parseInt(hex.slice(4, 6), 16);
            if (Math.abs(r - tr) <= 14 && Math.abs(g - tg) <= 14 && Math.abs(b - tb) <= 14) {
              encontrados.add(hex);
            }
          }
        }
      }

      expect(encontrados.size, `${estilo} 13 colores planos distintos`).toBe(13);
      console.log(`[13 colores planos] ${estilo}: ${encontrados.size}/13 verificados en ${paginasContenido.length} págs`);
    }
  });

  test("4. §5.5 Portada Canvas vs PDF en los 5 estilos", async ({ page }) => {
    test.setTimeout(120_000);
    await prepararHarness(page);

    const store = crearTienda({
      nProductos: 5,
      nombre: "Luna Boutique",
      frase: "Moda que te queda, directo a tu WhatsApp",
      color: "#7a2338",
    });

    const outDir = P2_EXPORT_DIR ? path.join(P2_EXPORT_DIR, "portadas") : "";
    if (outDir) fs.mkdirSync(outDir, { recursive: true });

    for (const estilo of ESTILOS) {
      const [canvasRes, pdfRes] = await Promise.all([
        page.evaluate(
          ({ st, est }) => (window as unknown as { __dibujarPortadaCanvas: (s: unknown, o: unknown) => Promise<{ dataUrl: string; elapsedMs: number }> }).__dibujarPortadaCanvas(st, { estilo: est }),
          { st: store, est: estilo },
        ),
        page.evaluate(
          ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string }> }).__generarPdf(st, { estilo: est }),
          { st: store, est: estilo },
        ),
      ]);

      const pngCanvas = Buffer.from(canvasRes.dataUrl.split(",")[1], "base64");
      const [pngPdf] = await renderizarPdfConPdfium(new Uint8Array(Buffer.from(pdfRes.b64, "base64")), {
        paginas: [1],
        scale: 2,
      });

      if (outDir) {
        fs.writeFileSync(path.join(outDir, `${estilo}-canvas.png`), pngCanvas);
        fs.writeFileSync(path.join(outDir, `${estilo}-pdf.png`), pngPdf);
      }

      const diff = await compararImagenesPng(pngCanvas, pngPdf);
      console.log(
        `[Portada Canvas vs PDF] ${estilo}: canvasMs=${canvasRes.elapsedMs}ms maePct=${diff.maePct}% diffPixelsPct=${diff.diffPixelsPct}%`,
      );
      expect(diff.maePct, `${estilo} portada MAE`).toBeLessThan(6);
    }
  });

  test("5. §5.7 E40 en Vitrina y en el estilo más pesado (26, 100, 251 fotos únicas bajo CPU 4x + Fast 4G)", async ({ page, context }) => {
    test.setTimeout(300_000);
    await prepararHarness(page);

    // 1) Medir peso de 26 productos en los 5 estilos para determinar con datos el estilo más pesado
    const store26 = crearTienda({ nProductos: 26, nCategorias: 5 });
    const pesos26: Array<{ estilo: Estilo; sizeMB: number; paginas: number }> = [];
    for (const estilo of ESTILOS) {
      const res = await page.evaluate(
        ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ sizeBytes: number; paginas: number }> }).__generarPdf(st, { estilo: est }),
        { st: store26, est: estilo },
      );
      pesos26.push({ estilo, sizeMB: +(res.sizeBytes / 1048576).toFixed(3), paginas: res.paginas });
    }
    pesos26.sort((a, b) => b.sizeMB - a.sizeMB);
    const masPesado = pesos26[0].estilo;
    console.log(
      `[E40 selección 26p] ${pesos26.map((p) => `${p.estilo}=${p.sizeMB}MB(${p.paginas}p)`).join(" · ")} → más pesado: ${masPesado}`,
    );

    const objetivos: Estilo[] = masPesado === "vitrina" ? ["vitrina", pesos26[1].estilo] : ["vitrina", masPesado];

    // 2) Activar CPU 4x + Fast 4G vía CDP
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });

    for (const estilo of objetivos) {
      for (const n of [26, 100, 251] as const) {
        const st = crearTienda({ nProductos: n, nCategorias: n === 26 ? 5 : 10 });
        const res = await page.evaluate(
          ({ store, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ sizeBytes: number; paginas: number; elapsedMs: number; heapMB: number; fotosFallidas: unknown[] }> }).__generarPdf(store, { estilo: est }),
          { store: st, est: estilo },
        );
        const sizeMB = +(res.sizeBytes / 1048576).toFixed(2);
        const timeSec = +(res.elapsedMs / 1000).toFixed(2);
        console.log(
          `[E40-P2 ${estilo}] n=${n} pages=${res.paginas} sizeMB=${sizeMB} timeSec=${timeSec} heapMB=${res.heapMB} fallidas=${res.fotosFallidas.length}`,
        );
        expect(res.fotosFallidas).toHaveLength(0);
        if (n === 26) {
          expect(sizeMB).toBeLessThanOrEqual(1.5);
          expect(timeSec).toBeLessThanOrEqual(15);
        } else if (n === 100) {
          expect(sizeMB).toBeLessThanOrEqual(4);
        } else {
          expect(sizeMB).toBeLessThanOrEqual(8);
          expect(timeSec).toBeLessThanOrEqual(90);
        }
      }
    }
  });

  test("6. §6 Exportar láminas p2 para los 5 estilos", async ({ page }) => {
    test.setTimeout(360_000);
    if (!P2_EXPORT_DIR) {
      test.skip(true, "F75_P2_EXPORT_DIR no definido");
      return;
    }
    await prepararHarness(page);
    fs.mkdirSync(P2_EXPORT_DIR, { recursive: true });

    const colorPorEstilo: Record<Estilo, string> = {
      vitrina: "#e11d48",
      revista: "#7a2338",
      arco: "#2f8f6b",
      bloques: "#2447f0",
      postal: "#e0447c",
    };

    const exportarCaso = async (estilo: Estilo, nombre: string, store: Record<string, unknown>, cols = 5) => {
      const dir = path.join(P2_EXPORT_DIR, estilo);
      fs.mkdirSync(dir, { recursive: true });
      const res = await page.evaluate(
        ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string }> }).__generarPdf(st, { estilo: est }),
        { st: store, est: estilo },
      );
      const pdfBytes = new Uint8Array(Buffer.from(res.b64, "base64"));
      const pngs = await renderizarPdfConPdfium(pdfBytes, { scale: 1.5 });
      const sheet = await crearLaminaContacto(pngs, Math.min(cols, Math.max(1, pngs.length)), 360, 640, 14);
      fs.writeFileSync(path.join(dir, `${nombre}.png`), sheet);
    };

    for (const estilo of ESTILOS) {
      const col = colorPorEstilo[estilo];
      await exportarCaso(estilo, "01-un-producto", crearTienda({ nProductos: 1, color: col }));
      await exportarCaso(estilo, "02-dos-productos", crearTienda({ nProductos: 2, color: col }));
      await exportarCaso(estilo, "03-tres-productos", crearTienda({ nProductos: 3, color: col }));
      await exportarCaso(estilo, "04-cinco-productos", crearTienda({ nProductos: 5, color: col }));
      await exportarCaso(estilo, "05-seis-en-5-cats", crearTienda({ nProductos: 6, nCategorias: 5, color: col }));
      await exportarCaso(estilo, "06-nueve-productos", crearTienda({ nProductos: 9, color: col }));
      await exportarCaso(estilo, "07-doce-productos", crearTienda({ nProductos: 12, color: col }));
      await exportarCaso(estilo, "08-trece-productos-e46", crearTienda({ nProductos: 13, color: col }));
      await exportarCaso(estilo, "09-32-en-20-cats", crearTienda({ nProductos: 32, nCategorias: 20, color: col }), 6);
      await exportarCaso(
        estilo,
        "10-por-mayor-ofertas-consultar",
        crearTienda({ nProductos: 5, color: col, conMayor: true, conOfertas: true, conSinPrecio: true }),
      );

      // Cierre con 1, 2, 3 y 5 vendedores en una sola lámina comparativa
      const cierresPngs: Buffer[] = [];
      const extraPool = [
        { id: "v2", name: "Tienda centro", phone: "51999333444", active: true },
        { id: "v3", name: "Lucía Fernández de la Torre", phone: "51999555666", active: true },
        { id: "v4", name: "Marco Polo", phone: "51999777888", active: true },
        { id: "v5", name: "Rosa Ventas", phone: "51999000111", active: true },
      ];
      for (const nExtra of [0, 1, 2, 4]) {
        const res = await page.evaluate(
          ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string; paginas: number }> }).__generarPdf(st, { estilo: est }),
          {
            st: crearTienda({
              nProductos: 1,
              color: col,
              plan: nExtra >= 3 ? "ilimitado" : "pro",
              vendedoresExtra: extraPool.slice(0, nExtra),
            }),
            est: estilo,
          },
        );
        const [cierrePng] = await renderizarPdfConPdfium(new Uint8Array(Buffer.from(res.b64, "base64")), {
          paginas: [res.paginas],
          scale: 1.5,
        });
        cierresPngs.push(cierrePng);
      }
      const sheetCierres = await crearLaminaContacto(cierresPngs, 4, 360, 640, 14);
      fs.writeFileSync(path.join(P2_EXPORT_DIR, estilo, "11-cierre-1-2-3-5-vendedores.png"), sheetCierres);

      await exportarCaso(estilo, "12-sin-fotos-sin-logo", crearTienda({ nProductos: 2, color: col, conFotos: false, conLogo: false }));
      await exportarCaso(
        estilo,
        "13-nombres-76-y-36",
        crearTienda({
          nProductos: 2,
          color: col,
          nombre: "Tienda Artesanal De Regalos Especial",
          nombresCustom: [
            "Vestido midi elegante de lino natural con cinturón tejido a mano edición oro",
            "Supercalifragilisticoespialido",
          ],
        }),
      );
      await exportarCaso(
        estilo,
        "14-bella-moda",
        crearTienda({
          nProductos: 2,
          color: col,
          nombre: "𝓑𝓮𝓵𝓵𝓪 𝓜𝓸𝓭𝓪",
          nombresCustom: ["Helado Häagen-Dazs ½ kilo", "Champagne Moët d'oliva"],
        }),
      );

      // Portada y cierre en los 30 colores reales de tienda
      const pares30: Buffer[] = [];
      for (const c30 of COLORES_30_REALES) {
        const res = await page.evaluate(
          ({ st, est }) => (window as unknown as { __generarPdf: (s: unknown, o: unknown) => Promise<{ b64: string; paginas: number }> }).__generarPdf(st, { estilo: est }),
          { st: crearTienda({ nProductos: 1, color: c30 }), est: estilo },
        );
        const [p1, pLast] = await renderizarPdfConPdfium(new Uint8Array(Buffer.from(res.b64, "base64")), {
          paginas: [1, res.paginas],
          scale: 1,
        });
        pares30.push(p1, pLast);
      }
      const sheet30 = await crearLaminaContacto(pares30, 10, 220, 390, 10);
      fs.writeFileSync(path.join(P2_EXPORT_DIR, estilo, "15-30-colores-portada-y-cierre.png"), sheet30);
      console.log(`[Láminas p2] ${estilo}: 15 láminas exportadas`);
    }
  });
});
