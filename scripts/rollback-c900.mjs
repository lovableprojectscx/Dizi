#!/usr/bin/env node
/**
 * F59c — Reversión segura de miniaturas _c900 para una tienda indicada.
 *
 * REGLAS DE SEGURIDAD:
 * - Lee SUPABASE_SERVICE_ROLE_KEY ÚNICAMENTE de process.env (variable de sesión).
 *   NUNCA lee archivos .env ni imprime la clave en consola o logs.
 * - Exige --store=<slug> para evitar borrados accidentales masivos.
 * - Verifica con regex estricto /_c900\.(webp|jpg)$/i que SOLO se borren objetos *_c900.*,
 *   JAMÁS originales ni _thumb.
 * - Limpia products.card_image_ext = NULL en los productos de la tienda indicada.
 *
 * Uso:
 *   $env:SUPABASE_SERVICE_ROLE_KEY="..."
 *   node scripts/rollback-c900.mjs --store=zapatillas-demo --dry-run
 *   node scripts/rollback-c900.mjs --store=zapatillas-demo
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { extractStoragePathFromUrl } from "./backfill-c900.mjs";

const DEFAULT_SUPABASE_URL = "https://zkqzdwxjthjdjchimmds.supabase.co";
const SAFE_C900_REGEX = /_c900\.(webp|jpg)$/i;

export function parseRollbackArgs(argv) {
  const opts = { dryRun: false, store: null };
  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg.startsWith("--store=")) opts.store = arg.slice("--store=".length).trim() || null;
  }
  return opts;
}

export function deriveSafeC900Paths(products) {
  const paths = [];
  const seen = new Set();
  for (const p of products) {
    const ext = p.card_image_ext;
    if (ext !== "webp" && ext !== "jpg") continue;
    const origPath = extractStoragePathFromUrl(p.image);
    if (!origPath || !/\.(webp|jpe?g|png)$/i.test(origPath)) continue;
    const c900Path = origPath.replace(/\.(webp|jpe?g|png)$/i, `_c900.${ext}`);
    if (!SAFE_C900_REGEX.test(c900Path)) continue;
    if (!seen.has(c900Path)) {
      seen.add(c900Path);
      paths.push(c900Path);
    }
  }
  return paths;
}

export async function rollbackStoreProducts({
  products,
  dryRun = false,
  removeObjects,
  clearCardImageExt,
}) {
  const pathsToDelete = deriveSafeC900Paths(products);
  const productIdsToClear = products
    .filter((p) => p.card_image_ext !== null && p.card_image_ext !== undefined)
    .map((p) => p.id);

  // Doble verificación de seguridad antes de tocar Storage
  for (const p of pathsToDelete) {
    if (!SAFE_C900_REGEX.test(p)) {
      throw new Error(`Ruta bloqueada por seguridad (no termina en _c900.webp/jpg): ${p}`);
    }
  }

  if (dryRun) {
    return {
      dryRun: true,
      pathsToDeleteCount: pathsToDelete.length,
      productIdsToClearCount: productIdsToClear.length,
      pathsToDelete,
    };
  }

  // Primero limpiar marca en BD para que el catálogo deje de pedir _c900 de inmediato
  if (productIdsToClear.length > 0) {
    await clearCardImageExt(productIdsToClear);
  }

  // Luego borrar solo *_c900.* en lotes de 100
  const BATCH = 100;
  for (let i = 0; i < pathsToDelete.length; i += BATCH) {
    await removeObjects(pathsToDelete.slice(i, i + BATCH));
  }

  return {
    dryRun: false,
    deletedCount: pathsToDelete.length,
    clearedDbCount: productIdsToClear.length,
  };
}

async function main() {
  const opts = parseRollbackArgs(process.argv.slice(2));
  if (!opts.store) {
    console.error("[rollback-c900] ERROR: Debes indicar --store=<slug>.");
    process.exit(1);
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey || !serviceKey.trim()) {
    console.error(
      "[rollback-c900] ERROR: Define SUPABASE_SERVICE_ROLE_KEY en la variable de entorno de la sesión (nunca en .env)."
    );
    process.exit(1);
  }

  const supabaseUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: store, error: storeErr } = await supabase
    .from("stores")
    .select("id, slug")
    .eq("slug", opts.store)
    .single();
  if (storeErr || !store) {
    throw new Error(`No se encontró tienda con slug="${opts.store}"`);
  }

  const { data: products, error: prodErr } = await supabase
    .from("products")
    .select("id, image, card_image_ext")
    .eq("store_id", store.id)
    .not("card_image_ext", "is", null);
  if (prodErr) throw prodErr;

  const result = await rollbackStoreProducts({
    products: products || [],
    dryRun: opts.dryRun,
    removeObjects: async (batch) => {
      const { error } = await supabase.storage.from("images").remove(batch);
      if (error) throw error;
    },
    clearCardImageExt: async (ids) => {
      const { error } = await supabase
        .from("products")
        .update({ card_image_ext: null })
        .in("id", ids);
      if (error) throw error;
    },
  });

  console.log(JSON.stringify({ store: opts.store, ...result }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[rollback-c900] Error fatal:", err?.message || err);
    process.exit(1);
  });
}
