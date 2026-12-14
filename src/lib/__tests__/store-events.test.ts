import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  STORE_ATTRIBUTION_STORAGE_KEY,
  STORE_SESSION_STORAGE_KEY,
  _resetStoreEventMemorySessionForTests,
  detectDeviceType,
  detectTrafficSource,
  getOrCreateSessionAttribution,
  getOrCreateStoreSessionHash,
  isBotUserAgent,
  normalizeSearchTerm,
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

describe("store-events (F66 PR 1 + PR 1b)", () => {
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

  describe("detectTrafficSource (F66 PR 1b)", () => {
    const origin = "https://dizi.idenza.site";

    it("detecta fuentes desde utm_source, fbclid, ttclid y gclid", () => {
      expect(detectTrafficSource({ search: "?utm_source=instagram", currentOrigin: origin })).toBe("instagram");
      expect(detectTrafficSource({ search: "?utm_source=IG", currentOrigin: origin })).toBe("instagram");
      expect(detectTrafficSource({ search: "?utm_source=tiktok", currentOrigin: origin })).toBe("tiktok");
      expect(detectTrafficSource({ search: "?utm_source=facebook", currentOrigin: origin })).toBe("facebook");
      expect(detectTrafficSource({ search: "?utm_source=whatsapp", currentOrigin: origin })).toBe("whatsapp");
      expect(detectTrafficSource({ search: "?utm_source=qr", currentOrigin: origin })).toBe("qr");
      expect(detectTrafficSource({ search: "?utm_source=QR", currentOrigin: origin })).toBe("qr");
      expect(detectTrafficSource({ search: "?utm_source=google", currentOrigin: origin })).toBe("google");
      expect(detectTrafficSource({ search: "?utm_source=newsletter_xyz", currentOrigin: origin })).toBe("otro");
      expect(detectTrafficSource({ search: "?fbclid=IwAR123", userAgent: "Mozilla/5.0", currentOrigin: origin })).toBe("facebook");
      expect(
        detectTrafficSource({
          search: "?fbclid=IwAR123",
          userAgent: "Mozilla/5.0 Instagram 320.0",
          currentOrigin: origin,
        }),
      ).toBe("instagram");
      expect(detectTrafficSource({ search: "?ttclid=E_C_P_123", currentOrigin: origin })).toBe("tiktok");
      expect(detectTrafficSource({ search: "?gclid=CjwKCA", currentOrigin: origin })).toBe("google");
    });

    it("detecta fuentes desde referrers reales de redes y buscadores", () => {
      expect(detectTrafficSource({ referrer: "https://l.instagram.com/", currentOrigin: origin })).toBe("instagram");
      expect(detectTrafficSource({ referrer: "https://www.tiktok.com/@tienda", currentOrigin: origin })).toBe("tiktok");
      expect(detectTrafficSource({ referrer: "https://lm.facebook.com/l.php?u=x", currentOrigin: origin })).toBe("facebook");
      expect(detectTrafficSource({ referrer: "https://web.whatsapp.com/", currentOrigin: origin })).toBe("whatsapp");
      expect(detectTrafficSource({ referrer: "https://www.google.com.pe/search?q=zapatos", currentOrigin: origin })).toBe("google");
      expect(detectTrafficSource({ referrer: "https://blog.ejemplo.com/post", currentOrigin: origin })).toBe("otro");
    });

    it("ignora referrer interno (ej. /bio/ del mismo origen) y cae a directo o WebView in-app", () => {
      expect(
        detectTrafficSource({
          search: "",
          referrer: "https://dizi.idenza.site/bio/mi-tienda",
          userAgent: "Mozilla/5.0 Chrome/125.0",
          currentOrigin: origin,
        }),
      ).toBe("directo");

      expect(
        detectTrafficSource({
          search: "",
          referrer: "",
          userAgent: "Mozilla/5.0 (Linux; Android 14) Instagram 320.0",
          currentOrigin: origin,
        }),
      ).toBe("instagram");

      expect(
        detectTrafficSource({
          search: "",
          referrer: "",
          userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 WAiOS/2.24.11",
          currentOrigin: origin,
        }),
      ).toBe("whatsapp");

      // F66 PR 3b: WebView integrado de WhatsApp en Android incluye token WA4A/<versión>
      expect(
        detectTrafficSource({
          search: "",
          referrer: "",
          userAgent:
            "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.200 Mobile Safari/537.36 WA4A/2.26.48.78",
          currentOrigin: origin,
        }),
      ).toBe("whatsapp");

      // Chrome normal en Android sin token WA4A no se clasifica como whatsapp
      const chromeAndroidSource = detectTrafficSource({
        search: "",
        referrer: "",
        userAgent:
          "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.200 Mobile Safari/537.36",
        currentOrigin: origin,
      });
      expect(chromeAndroidSource).not.toBe("whatsapp");
      expect(chromeAndroidSource).toBe("directo");

      expect(
        detectTrafficSource({
          search: "",
          referrer: "",
          userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0",
          currentOrigin: origin,
        }),
      ).toBe("directo");
    });
  });

  describe("detectDeviceType (F66 PR 1b)", () => {
    it("clasifica celular, tablet y pc correctamente", () => {
      expect(
        detectDeviceType(
          "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/125.0 Mobile Safari/537.36",
        ),
      ).toBe("celular");
      expect(
        detectDeviceType("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Mobile/15E148"),
      ).toBe("celular");
      expect(
        detectDeviceType("Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15"),
      ).toBe("tablet");
      expect(
        detectDeviceType("Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 Chrome/125.0 Safari/537.36"),
      ).toBe("tablet");
      expect(
        detectDeviceType("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0"),
      ).toBe("pc");
    });
  });

  describe("getOrCreateSessionAttribution (1 vez por sesión)", () => {
    it("fija fuente, dispositivo y entry en la primera página (/bio) y los conserva al pasar a /t", () => {
      const storage = createMemoryStorage();

      const first = getOrCreateSessionAttribution({
        entry: "bio",
        search: "?utm_source=instagram",
        referrer: "",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4) Mobile/15E148",
        currentOrigin: "https://dizi.idenza.site",
        storage,
      });

      expect(first).toEqual({ source: "instagram", device: "celular", entry: "bio" });
      expect(storage.getItem(STORE_ATTRIBUTION_STORAGE_KEY)).toBeTruthy();

      // Al navegar a /t/<slug> sin utm_source ni referrer externo, conserva la atribución original
      const second = getOrCreateSessionAttribution({
        entry: "catalogo",
        search: "",
        referrer: "https://dizi.idenza.site/bio/mi-tienda",
        userAgent: "Mozilla/5.0 (Windows NT 10.0)",
        currentOrigin: "https://dizi.idenza.site",
        storage,
      });

      expect(second).toEqual({ source: "instagram", device: "celular", entry: "bio" });
    });
  });

  describe("normalizeSearchTerm (F66 PR 1b)", () => {
    it("normaliza a minúsculas sin tildes, quita símbolos raros, recorta a 40 chars y descarta cortos", () => {
      expect(normalizeSearchTerm("  Zapatillas!! Niño-Águila #2026  ")).toBe("zapatillas nino aguila 2026");
      expect(normalizeSearchTerm("Café   Orgánico")).toBe("cafe organico");
      expect(normalizeSearchTerm("a")).toBeNull();
      expect(normalizeSearchTerm("   !!!   ")).toBeNull();
      expect(normalizeSearchTerm("")).toBeNull();

      const longTerm = normalizeSearchTerm("zapatillas deportivas urbanas impermeables tallas grandes peru");
      expect(longTerm).not.toBeNull();
      expect(longTerm!.length).toBeLessThanOrEqual(40);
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
    it("despacha record_store_event con atribución (source, device, entry) y deduplica store_view", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      const sent1 = recordStoreEvent({
        storeId: "store-abc",
        eventType: "store_view",
        entry: "catalogo",
        search: "?utm_source=instagram",
        userAgent: "Mozilla/5.0 (iPhone) Mobile",
        storage,
        rpcImpl,
      });
      const sent2 = recordStoreEvent({
        storeId: "store-abc",
        eventType: "store_view",
        entry: "catalogo",
        search: "?utm_source=instagram",
        userAgent: "Mozilla/5.0 (iPhone) Mobile",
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
        p_source: "instagram",
        p_device: "celular",
        p_entry: "catalogo",
      });
    });

    it("envía p_source='qr' cuando la visita entra con ?utm_source=qr (F66 PR 3)", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      const sent = recordStoreEvent({
        storeId: "store-qr",
        eventType: "store_view",
        entry: "catalogo",
        search: "?utm_source=qr",
        userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/125.0 Mobile",
        storage,
        rpcImpl,
      });

      expect(sent).toBe(true);
      expect(rpcImpl).toHaveBeenCalledWith("record_store_event", {
        p_store_id: "store-qr",
        p_event_type: "store_view",
        p_session_hash: storage.getItem(STORE_SESSION_STORAGE_KEY),
        p_product_id: null,
        p_source: "qr",
        p_device: "celular",
        p_entry: "catalogo",
      });
    });

    it("permite bio_view seguido de store_view en la misma sesión conservando source y entry='bio'", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "bio_view",
          entry: "bio",
          search: "?utm_source=tiktok",
          userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile",
          storage,
          rpcImpl,
        }),
      ).toBe(true);

      // Segundo bio_view en la misma sesión -> deduplicado
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "bio_view",
          entry: "bio",
          search: "",
          userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile",
          storage,
          rpcImpl,
        }),
      ).toBe(false);

      // Luego entra a /t/<slug> -> dispara store_view conservando source='tiktok' y entry='bio'
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "store_view",
          entry: "catalogo",
          search: "",
          userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile",
          storage,
          rpcImpl,
        }),
      ).toBe(true);

      expect(rpcImpl).toHaveBeenCalledTimes(2);
      expect(rpcImpl).toHaveBeenNthCalledWith(
        1,
        "record_store_event",
        expect.objectContaining({
          p_event_type: "bio_view",
          p_source: "tiktok",
          p_device: "celular",
          p_entry: "bio",
        }),
      );
      expect(rpcImpl).toHaveBeenNthCalledWith(
        2,
        "record_store_event",
        expect.objectContaining({
          p_event_type: "store_view",
          p_source: "tiktok",
          p_device: "celular",
          p_entry: "bio",
        }),
      );
    });

    it("envía search normalizado con zero_results y deduplica por término en la sesión", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "search",
          term: "  Polos Básicos!! ",
          zeroResults: true,
          userAgent: "Mozilla/5.0 (Windows NT 10.0)",
          storage,
          rpcImpl,
        }),
      ).toBe(true);

      // Mismo término ya normalizado -> deduplicado
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "search",
          term: "polos basicos",
          zeroResults: true,
          userAgent: "Mozilla/5.0 (Windows NT 10.0)",
          storage,
          rpcImpl,
        }),
      ).toBe(false);

      // Término muy corto -> omitido
      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "search",
          term: "a",
          zeroResults: false,
          userAgent: "Mozilla/5.0 (Windows NT 10.0)",
          storage,
          rpcImpl,
        }),
      ).toBe(false);

      expect(rpcImpl).toHaveBeenCalledTimes(1);
      expect(rpcImpl).toHaveBeenCalledWith(
        "record_store_event",
        expect.objectContaining({
          p_event_type: "search",
          p_term: "polos basicos",
          p_zero_results: true,
        }),
      );
    });

    it("envía order_sent con p_items y p_value validados", () => {
      const storage = createMemoryStorage();
      const rpcImpl = vi.fn().mockResolvedValue({ data: null, error: null });

      expect(
        recordStoreEvent({
          storeId: "store-abc",
          eventType: "order_sent",
          items: 3,
          value: 149.9,
          userAgent: "Mozilla/5.0 (iPhone) Mobile",
          storage,
          rpcImpl,
        }),
      ).toBe(true);

      expect(rpcImpl).toHaveBeenCalledWith(
        "record_store_event",
        expect.objectContaining({
          p_event_type: "order_sent",
          p_items: 3,
          p_value: 149.9,
        }),
      );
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

      await Promise.resolve();
      expect(rpcRejected).toHaveBeenCalledTimes(1);
      expect(rpcThrows).toHaveBeenCalledTimes(1);
    });
  });
});
