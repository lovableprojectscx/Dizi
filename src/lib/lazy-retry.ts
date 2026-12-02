import React from "react";

export const CHUNK_RELOAD_STORAGE_KEY = "dizi:chunk-reload-attempted";

export interface RetryOptions {
  /** Clave en sessionStorage para evitar bucles de recarga. */
  storageKey?: string;
  /** Inyección para pruebas unitarias. */
  reload?: () => void;
  /** Inyección para pruebas unitarias. */
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}

function getSafeSessionStorage(
  custom?: Pick<Storage, "getItem" | "setItem"> | null,
): Pick<Storage, "getItem" | "setItem"> | null {
  if (custom !== undefined) return custom;
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function defaultReload(): void {
  if (typeof window !== "undefined" && window.location) {
    window.location.reload();
  }
}

/**
 * Ejecuta un dynamic import() con recuperación ante fallo de chunk (p. ej. nueva versión publicada):
 * 1. Intenta importar.
 * 2. Si falla, reintenta 1 vez.
 * 3. Si vuelve a fallar, recarga la página UNA sola vez (con bandera en sessionStorage).
 * 4. Si ya se recargó una vez, no vuelve a recargar y devuelve un componente nulo seguro
 *    para que el catálogo nunca se caiga.
 */
export async function importWithRetry<T extends { default: React.ComponentType<any> }>(
  importer: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const storageKey = options.storageKey ?? CHUNK_RELOAD_STORAGE_KEY;
  const reload = options.reload ?? defaultReload;
  const storage = getSafeSessionStorage(options.storage);

  try {
    return await importer();
  } catch {
    try {
      return await importer();
    } catch {
      let alreadyReloaded = false;
      try {
        alreadyReloaded = storage?.getItem(storageKey) === "1";
      } catch {
        alreadyReloaded = false;
      }

      if (!alreadyReloaded) {
        try {
          storage?.setItem(storageKey, "1");
        } catch {
          // Modo privado o storage restringido
        }
        reload();
      }

      const SafeFallback: React.ComponentType<any> = () => null;
      return { default: SafeFallback } as T;
    }
  }
}

export type PreloadableLazyComponent<T extends React.ComponentType<any>> =
  React.FC<React.ComponentProps<T>> & {
    preload: () => Promise<void>;
  };

/**
 * Envuelve React.lazy con reintento + recarga única segura y soporte de precarga síncrona:
 * una vez que `Component.preload()` termina en segundo plano, el primer render ya no suspende
 * en React.Suspense, haciendo el primer toque instantáneo (< 300 ms incluso en 3G).
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  options?: RetryOptions,
): PreloadableLazyComponent<T> {
  let loaded: T | null = null;
  const LazyComp = React.lazy(async () => {
    const mod = await importWithRetry(importer, options);
    loaded = mod.default;
    return mod;
  });

  const Wrapper: React.FC<React.ComponentProps<T>> = (props) => {
    if (loaded) {
      const Resolved = loaded;
      return React.createElement(Resolved, props);
    }
    return React.createElement(LazyComp, props);
  };

  const Preloadable = Wrapper as PreloadableLazyComponent<T>;
  Preloadable.preload = async () => {
    if (loaded) return;
    try {
      const mod = await importer();
      loaded = mod.default;
    } catch {
      // Silencioso: si falla en segundo plano, lazyWithRetry manejará el reintento al abrir.
    }
  };

  return Preloadable;
}

/**
 * Precarga un chunk en segundo plano sin propagar errores ni afectar la carga inicial.
 */
export function prefetchChunk(importer: () => Promise<unknown>): void {
  void importer().catch(() => {
    // Silencioso: si falla en segundo plano, lazyWithRetry manejará el reintento al abrir.
  });
}
