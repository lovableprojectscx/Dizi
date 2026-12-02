import React from "react";
import { describe, it, expect, vi } from "vitest";
import {
  CHUNK_RELOAD_STORAGE_KEY,
  importWithRetry,
  prefetchChunk,
} from "../lazy-retry";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((k: string) => map.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => {
      map.set(k, v);
    }),
  };
}

describe("F59b — lazy-retry (importWithRetry y prefetchChunk)", () => {
  it("si el primer import falla y el reintento funciona, devuelve el componente sin recargar", async () => {
    const FakeComp: React.ComponentType = () => React.createElement("div", null, "OK");
    const importer = vi
      .fn<() => Promise<{ default: React.ComponentType }>>()
      .mockRejectedValueOnce(new Error("Failed to fetch dynamically imported module"))
      .mockResolvedValueOnce({ default: FakeComp });

    const reload = vi.fn();
    const storage = createMemoryStorage();

    const mod = await importWithRetry(importer, { reload, storage });

    expect(importer).toHaveBeenCalledTimes(2);
    expect(mod.default).toBe(FakeComp);
    expect(reload).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("si falla dos veces, marca sessionStorage y recarga una sola vez sin lanzar error", async () => {
    const importer = vi
      .fn<() => Promise<{ default: React.ComponentType }>>()
      .mockRejectedValue(new Error("ChunkLoadError: version antigua"));

    const reload = vi.fn();
    const storage = createMemoryStorage();

    const mod = await importWithRetry(importer, { reload, storage });

    expect(importer).toHaveBeenCalledTimes(2);
    expect(storage.setItem).toHaveBeenCalledWith(CHUNK_RELOAD_STORAGE_KEY, "1");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(typeof mod.default).toBe("function");
    expect((mod.default as () => null)()).toBeNull();
  });

  it("si la bandera de sessionStorage ya está activa, NO recarga en bucle y devuelve fallback seguro", async () => {
    const importer = vi
      .fn<() => Promise<{ default: React.ComponentType }>>()
      .mockRejectedValue(new Error("ChunkLoadError persistente"));

    const reload = vi.fn();
    const storage = createMemoryStorage({ [CHUNK_RELOAD_STORAGE_KEY]: "1" });

    const mod = await importWithRetry(importer, { reload, storage });

    expect(importer).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(typeof mod.default).toBe("function");
    expect((mod.default as () => null)()).toBeNull();
  });

  it("prefetchChunk absorbe fallos silenciosamente sin rechazo no manejado", async () => {
    const failing = vi.fn(() => Promise.reject(new Error("offline")));
    expect(() => prefetchChunk(failing)).not.toThrow();
    await Promise.resolve();
    expect(failing).toHaveBeenCalledTimes(1);
  });
});
