import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  STORE_SESSION_STORAGE_KEY,
  _resetStoreEventMemorySessionForTests,
  getOrCreateStoreSessionHash,
  isBotUserAgent,
  recordStoreEvent,
  shouldSkipStoreEvent,
} from "../store-events";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    _map: map,
  };
}

describe("store-events (F66 PR 1)", () => {
  beforeEach(() => {
    _resetStoreEventMemorySessionForTests();
  });

  describe("getOrCreateStoreSessionHash", () => {
    it("genera un hash válido de 16-64 caracteres alfanuméricos y lo persiste en storage", () => {
      const storage = createMemoryStorage();
      const first = getOrCreateStoreSessionHash(storage);
      const second = getOrCreateStoreSessionHash(storage);

      expect(first).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
      expect(second).toBe(first);
      expect(storage.getItem(STORE_SESSION_STORAGE_KEY)).toBe(first);
    });

    it("reemplaza un valor corrupto o demasiado corto en storage", () => {
      const storage = createMemoryStorage({ [STORE_SESSION_STORAGE_KEY]: "corto!" });
      const hash = getOrCreateStoreSessionHash(storage);

      expect(hash).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
      expect(hash).not.toBe("corto!");
    });

    it("usa fallback estable en memoria si sessionStorage lanza error", () => {
      const brokenStorage = {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("SecurityError");
        },
      };

      const first = getOrCreateStoreSessionHash(brokenStorage);
      const second = getOrCreateStoreSessionHash(brokenStorage);

      expect(first).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
      expect(second).toBe(first);
    });
  });

  describe("isBotUserAgent y shouldSkipStoreEvent", () => {
    it("detecta bots conocidos y permite navegadores reales", () => {
      expect(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
      expect(isBotUserAgent("Chrome-Lighthouse")).toBe(true);
      expect(isBotUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0")).toBe(false);
    });

    it("omite si falta storeId, es mockup, es dueño o es bot", () => {
      expect(shouldSkipStoreEvent({ storeId: "" })).toBe(true);
      expect(shouldSkipStoreEvent({ storeId: "store-1", isMockup: true })).toBe(true);
      expect(shouldSkipStoreEvent({ storeId: "store-1", isOwner: true })).toBe(true);
      expect(shouldSkipStoreEvent({ storeId: "store-1", userAgent: "Bingbot/2.0" })).toBe(true);
      expect(
        shouldSkipStoreEvent({
          storeId: "store-1",
          isMockup: false,
          isOwner: false,
          userAgent: "Mozilla/5.0 Mobile Safari",
        }),
      ).toBe(false);
    });
  });

  describe("recordStoreEvent", () => {
    it("despacha record_store_event con parámetros exactos y deduplica store_view en la misma sesión", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      const sent1 = recordStoreEvent({
        storeId: "store-abc",
        eventType: "store_view",
        userAgent: "Mozilla/5.0 Mobile",
        storage,
        rpcImpl,
      });
      const sent2 = recordStoreEvent({
        storeId: "store-abc",
        eventType: "store_view",
        userAgent: "Mozilla/5.0 Mobile",
        storage,
        rpcImpl,
      });

      expect(sent1).toBe(true);
      expect(sent2).toBe(false);
      expect(rpcImpl).toHaveBeenCalledTimes(1);
      expect(rpcImpl).toHaveBeenCalledWith("record_store_event", {
        p_store_id: "store-abc",
        p_event_type: "store_view",
        p_session_hash: storage.getItem(STORE_SESSION_STORAGE_KEY),
        p_product_id: null,
      });
    });

    it("deduplica product_view por producto pero permite productos distintos y add_to_cart repetidos", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "product_view",
          productId: "prod-1",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(true);
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "product_view",
          productId: "prod-1",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(false);
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "product_view",
          productId: "prod-2",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(true);

      // add_to_cart y whatsapp_click no se bloquean por dedup de sesión completa (el servidor deduplica en 60s)
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "add_to_cart",
          productId: "prod-1",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(true);
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "whatsapp_click",
          productId: "prod-1",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(true);

      expect(rpcImpl).toHaveBeenCalledTimes(4);
    });

    it("no envía product_view ni add_to_cart si falta productId", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "product_view",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(false);
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "add_to_cart",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(false);
      expect(rpcImpl).not.toHaveBeenCalled();
    });

    it("no envía nada si el usuario es dueño, bot o mockup", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "store_view",
          isOwner: true,
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(false);
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "store_view",
          isMockup: true,
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl,
        }),
      ).toBe(false);
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "store_view",
          userAgent: "Googlebot/2.1",
          storage,
          rpcImpl,
        }),
      ).toBe(false);
      expect(rpcImpl).not.toHaveBeenCalled();
    });

    it("falla en silencio ante 404/500, promesa rechazada o excepción síncrona", async () => {
      const storage = createMemoryStorage();
      const rpcRejected = vi.fn().mockRejectedValue(new Error("404 Not Found"));
      const rpcThrows = vi.fn(() => {
        throw new Error("Network failure");
      });

      expect(() =>
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "whatsapp_click",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl: rpcRejected,
        }),
      ).not.toThrow();

      expect(() =>
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "whatsapp_click",
          userAgent: "Mozilla/5.0",
          storage,
          rpcImpl: rpcThrows,
        }),
      ).not.toThrow();

      // Dar un tick para confirmar que no hay unhandledRejection
      await Promise.resolve();
      expect(rpcRejected).toHaveBeenCalledTimes(1);
      expect(rpcThrows).toHaveBeenCalledTimes(1);
    });
  });
});
