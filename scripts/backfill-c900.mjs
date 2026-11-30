#!/usr/bin/env node
/**
 * F59c — Relleno seguro e idempotente de miniaturas de tarjeta _c900.webp (lado largo 900 px, q85).
 *
 * REGLAS DE SEGURIDAD:
 * - Lee SUPABASE_SERVICE_ROLE_KEY ÚNICAMENTE de process.env (variable de sesión).
 *   NUNCA lee archivos .env ni imprime la clave en consola o logs.
 * - Solo crea archivos nuevos con `upsert: false`; JAMÁS modifica ni borra originales ni _thumb.
 * - Originales .webp <= 900 px: NO crea _c900 (la tarjeta usa la original; card_image_ext queda NULL).
 * - Originales .jpg/.png <= 900 px: crea _c900.webp sin agrandar (mismas dimensiones en WebP q85).
 * - Originales > 900 px: crea _c900.webp redimensionado a lado largo 900 px (withoutEnlargement: true, q85).
 * - Registra cada fila en un CSV FUERA del repositorio.
 *
 * Uso:
 *   $env:SUPABASE_SERVICE_ROLE_KEY="..."
 *   node scripts/backfill-c900.mjs --store=zapatillas-demo --dry-run
 *   node scripts/backfill-c900.mjs --store=zapatillas-demo --limit=20
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const DEFAULT_SUPABASE_URL = "https://zkqzdwxjthjdjchimmds.supabase.co";
const BUNNY_CDN_BASE = "https://dizifotos.b-cdn.net";
const STORAGE_PUBLIC_MARKER = "/storage/v1/object/public/images/";
const C900_MAX_DIM = 900;
const C900_QUALITY = 85;

export function parseArgs(argv) {
  const opts = {
    dryRun: false,
    store: null,
    limit: null,
    logDir: null,
  };
  for (const arg of argv) {
    if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg.startsWith("--store=")) {
      opts.store = arg.slice("--store=".length).trim() || null;
    } else if (arg.startsWith("--limit=")) {
      const n = Number(arg.slice("--limit=".length));
      if (!Number.isFinite(n) || n <= 0) {
        throw new Error(`Valor inválido para --limit: ${arg}`);
      }
      opts.limit = Math.floor(n);
    } else if (arg.startsWith("--log-dir=")) {
      opts.logDir = arg.slice("--log-dir=".length).trim() || null;
    }
  }
  return opts;
}

export function extractStoragePathFromUrl(url) {
  if (!url || typeof url !== "string") return null;
  const clean = url.split("?")[0].trim();
  const idx = clean.indexOf(STORAGE_PUBLIC_MARKER);
  if (idx === -1) return null;
  return decodeURIComponent(clean.slice(idx + STORAGE_PUBLIC_MARKER.length));
}

export function buildC900Path(origStoragePath) {
  if (!origStoragePath || origStoragePath.includes("_var_")) return null;
  if (/(_c900|_thumb)\.(webp|jpe?g|png)$/i.test(origStoragePath)) return null;
  if (!/\.(webp|jpe?g|png)$/i.test(origStoragePath)) return null;
  return origStoragePath.replace(/\.(webp|jpe?g|png)$/i, "_c900.webp");
}

function csvEscape(v) {
  const s = v === null || v === undefined ? "" : String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Procesa un producto individual de forma idempotente (exportado para pruebas unitarias).
 */
export async function processBackfillProduct({
  product,
  storeSlug,
  dryRun = false,
  fetchImage,
  uploadObject,
  markProductExt,
}) {
  const origPath = extractStoragePathFromUrl(product.image);
  const c900Path = buildC900Path(origPath);

  if (!origPath || !c900Path) {
    return {
      store_slug: storeSlug,
      product_id: product.id,
      orig_path: origPath || product.image || "",
      c900_path: "",
      orig_dim: "",
      orig_kb: "",
      c900_dim: "",
      c900_kb: "",
      status: "skipped_unmanaged",
      note: "URL externa o formato no gestionado",
    };
  }

  if (product.card_image_ext === "webp" || product.card_image_ext === "jpg") {
    return {
      store_slug: storeSlug,
      product_id: product.id,
      orig_path: origPath,
      c900_path: c900Path,
      orig_dim: "",
      orig_kb: "",
      c900_dim: "",
      c900_kb: "",
      status: "skipped_already_marked",
      note: `card_image_ext=${product.card_image_ext}`,
    };
  }

  const origBuf = await fetchImage(origPath, product.image);
  const origMeta = await sharp(origBuf).metadata();
  const origW = origMeta.width || 0;
  const origH = origMeta.height || 0;
  const origKb = (origBuf.length / 1024).toFixed(1);
  const origDim = `${origW}x${origH}`;
  const isOrigWebp = /\.webp$/i.test(origPath) || origMeta.format === "webp";

  // Regla de Jack: originales .webp <= 900 px no crean _c900; la tarjeta usa la original
  if (isOrigWebp && Math.max(origW, origH) <= C900_MAX_DIM) {
    return {
      store_slug: storeSlug,
      product_id: product.id,
      orig_path: origPath,
      c900_path: "",
      orig_dim: origDim,
      orig_kb: origKb,
      c900_dim: origDim,
      c900_kb: origKb,
      status: "skipped_webp_lt900",
      note: "Original .webp <= 900px: tarjeta usa original",
    };
  }

  // Original .jpg/.png (cualquier tamaño) o .webp > 900 px -> _c900.webp q85 sin agrandar
  const c900Buf = await sharp(origBuf)
    .resize({
      width: C900_MAX_DIM,
      height: C900_MAX_DIM,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: C900_QUALITY })
    .toBuffer();

  const c900Meta = await sharp(c900Buf).metadata();
  const c900Dim = `${c900Meta.width || 0}x${c900Meta.height || 0}`;
  const c900Kb = (c900Buf.length / 1024).toFixed(1);

  if (dryRun) {
    return {
      store_slug: storeSlug,
      product_id: product.id,
      orig_path: origPath,
      c900_path: c900Path,
      orig_dim: origDim,
      orig_kb: origKb,
      c900_dim: c900Dim,
      c900_kb: c900Kb,
      status: "dry_run",
      note: Math.max(origW, origH) <= C900_MAX_DIM ? "Convertiría a WebP sin agrandar" : "Redimensionaría a 900px WebP q85",
    };
  }

  const uploadRes = await uploadObject(c900Path, c900Buf);
  const alreadyExists =
    uploadRes?.alreadyExists === true ||
    /already exists|duplicate|409/i.test(String(uploadRes?.error?.message || ""));

  if (uploadRes?.error && !alreadyExists) {
    throw uploadRes.error;
  }

  await markProductExt(product.id, "webp");

  return {
    store_slug: storeSlug,
    product_id: product.id,
    orig_path: origPath,
    c900_path: c900Path,
    orig_dim: origDim,
    orig_kb: origKb,
    c900_dim: c900Dim,
    c900_kb: c900Kb,
    status: alreadyExists ? "already_in_storage_marked" : "created",
    note: alreadyExists ? "Objeto ya existía (upsert:false); marca actualizada" : "Subido con upsert:false y marcado",
  };
}

function resolveSafeLogDir(customLogDir) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, "..");
  const targetDir = customLogDir
    ? path.resolve(customLogDir)
    : path.resolve(repoRoot, "..", "..", "INFORMACIÓN NECESARIA", "04-TECNICA", "encargos", "capturas-f59");

  const rel = path.relative(repoRoot, targetDir);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
    throw new Error(
      `El registro CSV debe guardarse FUERA del repositorio. Ruta rechazada: ${targetDir}`
    );
  }
  fs.mkdirSync(targetDir, { recursive: true });
  return targetDir;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey || !serviceKey.trim()) {
    console.error(
      "[backfill-c900] ERROR: Define SUPABASE_SERVICE_ROLE_KEY en la variable de entorno de la sesión (nunca en .env)."
    );
    process.exit(1);
  }

  const supabaseUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
  const logDir = resolveSafeLogDir(opts.logDir);
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Obtener tiendas activas
  let storesQuery = supabase.from("stores").select("id, slug").eq("active", true);
  if (opts.store) storesQuery = storesQuery.eq("slug", opts.store);
  const { data: stores, error: storesErr } = await storesQuery;
  if (storesErr) throw storesErr;
  if (!stores || stores.length === 0) {
    console.log(`[backfill-c900] No se encontraron tiendas activas${opts.store ? ` con slug="${opts.store}"` : ""}.`);
    return;
  }

  const storeMap = new Map(stores.map((s) => [s.id, s.slug]));
  const storeIds = stores.map((s) => s.id);

  // 2. Obtener productos visibles y no-sample
  let prodQuery = supabase
    .from("products")
    .select("id, store_id, image, card_image_ext")
    .in("store_id", storeIds)
    .eq("visible", true)
    .or("is_sample.is.null,is_sample.eq.false")
    .not("image", "is", null)
    .order("created_at", { ascending: false });

  if (opts.limit) prodQuery = prodQuery.limit(opts.limit);

  const { data: products, error: prodErr } = await prodQuery;
  if (prodErr) throw prodErr;

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const csvFile = path.join(
    logDir,
    `backfill-c900-${opts.store || "all"}-${opts.dryRun ? "dryrun-" : ""}${stamp}.csv`
  );
  const headers = [
    "timestamp",
    "store_slug",
    "product_id",
    "orig_path",
    "c900_path",
    "orig_dim",
    "orig_kb",
    "c900_dim",
    "c900_kb",
    "status",
    "note",
  ];
  fs.writeFileSync(csvFile, headers.join(",") + "\n", "utf8");

  const summary = {
    total: products?.length || 0,
    created: 0,
    dry_run: 0,
    already_in_storage_marked: 0,
    skipped_already_marked: 0,
    skipped_webp_lt900: 0,
    skipped_unmanaged: 0,
    errors: 0,
  };

  const fetchImage = async (origPath, rawUrl) => {
    const cdnUrl = `${BUNNY_CDN_BASE}/${origPath}`;
    let res = await fetch(cdnUrl);
    if (!res.ok) {
      res = await fetch(rawUrl.split("?")[0]);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${origPath}`);
    return Buffer.from(await res.arrayBuffer());
  };

  const uploadObject = async (c900Path, buf) => {
    const { error } = await supabase.storage.from("images").upload(c900Path, buf, {
      contentType: "image/webp",
      upsert: false,
      cacheControl: "31536000",
    });
    return { error };
  };

  const markProductExt = async (productId, ext) => {
    const { error } = await supabase
      .from("products")
      .update({ card_image_ext: ext })
      .eq("id", productId);
    if (error) throw error;
  };

  for (const product of products || []) {
    const storeSlug = storeMap.get(product.store_id) || product.store_id;
    try {
      const row = await processBackfillProduct({
        product,
        storeSlug,
        dryRun: opts.dryRun,
        fetchImage,
        uploadObject,
        markProductExt,
      });
      summary[row.status] = (summary[row.status] || 0) + 1;
      const line = [
        new Date().toISOString(),
        row.store_slug,
        row.product_id,
        row.orig_path,
        row.c900_path,
        row.orig_dim,
        row.orig_kb,
        row.c900_dim,
        row.c900_kb,
        row.status,
        row.note,
      ]
        .map(csvEscape)
        .join(",");
      fs.appendFileSync(csvFile, line + "\n", "utf8");
    } catch (err) {
      summary.errors++;
      const line = [
        new Date().toISOString(),
        storeSlug,
        product.id,
        extractStoragePathFromUrl(product.image) || "",
        "",
        "",
        "",
        "",
        "",
        "error",
        err?.message || String(err),
      ]
        .map(csvEscape)
        .join(",");
      fs.appendFileSync(csvFile, line + "\n", "utf8");
    }
  }

  console.log(JSON.stringify({ ...summary, csvFile }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[backfill-c900] Error fatal:", err?.message || err);
    process.exit(1);
  });
}
