import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import { handleCloudflareSeo } from "../../../functions/_lib/seo";
import { SECURITY_HEADERS } from "../../../functions/_lib/security-headers";
import { classifySaveError } from "../save-errors";
import { sanitizeSlugInput } from "../slug";
import { invalidateStorePublicCache } from "../store";

const BASE_HTML = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf-8");

function createCfEnv(overrides: Record<string, unknown> = {}) {
  return {
    ASSETS: {
      fetch: async () =>
        new Response(BASE_HTML, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
    },
    VITE_SUPABASE_URL: "https://zkqzdwxjthjdjchimmds.supabase.co",
    VITE_SUPABASE_ANON_KEY: "test-anon-key",
    ...overrides,
  };
}

const SAMPLE_STORE = {
  id: "s_zz_f76",
  slug: "mi-tienda-nueva",
  name: "Mi Tienda Nueva",
  logo: "https://cdn.example.com/logo.webp",
  banner_image: "https://cdn.example.com/banner.webp",
  bio_logo: "https://cdn.example.com/bio-logo.webp",
  bio_banner: "https://cdn.example.com/bio-banner.webp",
  bio_description: "Moda urbana en Lima.",
};

describe("F76 · Redirección en Cloudflare Functions y utilidades de Configuración", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Tienda existente genera UNA SOLA consulta a Supabase (sin llamar resolve_store_slug)", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain("select=id,slug,name,");
      return new Response(JSON.stringify([SAMPLE_STORE]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const res = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/mi-tienda-nueva"),
        env: createCfEnv(),
      },
      { slug: "mi-tienda-nueva", type: "catalog" },
      mockFetch as unknown as typeof fetch,
    );

    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const html = await res.text();
    expect(html).toContain("Mi Tienda Nueva · Catálogo Digital");
  });

  it("E3: Abrir /t/viejo responde 302 a /t/mi-tienda-nueva con Cache-Control: no-store y cabeceras de seguridad", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/v1/stores")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/rest/v1/rpc/resolve_store_slug")) {
        return new Response(JSON.stringify("mi-tienda-nueva"), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const res = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/viejo"),
        env: createCfEnv(),
      },
      { slug: "viejo", type: "catalog" },
      mockFetch as unknown as typeof fetch,
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://dizi.idenza.site/t/mi-tienda-nueva");
    expect(res.headers.get("cache-control")).toBe("no-store");
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      expect(res.headers.get(key)).toBe(value);
    }
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("E4: /t/viejo/categoria, /t/viejo?p=ID&origen=qr y /bio/viejo redirigen conservando ruta y parámetros", async () => {
    const makeFetch = () =>
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/rest/v1/stores")) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify("mi-tienda-nueva"), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      });

    const resCat = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/viejo/vestidos?origen=qr"),
        env: createCfEnv(),
      },
      { slug: "viejo", type: "catalog", categoria: "vestidos" },
      makeFetch() as unknown as typeof fetch,
    );
    expect(resCat.status).toBe(302);
    expect(resCat.headers.get("location")).toBe(
      "https://dizi.idenza.site/t/mi-tienda-nueva/vestidos?origen=qr",
    );

    const resProd = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/viejo?p=prod_123&utm_source=qr"),
        env: createCfEnv(),
      },
      { slug: "viejo", type: "catalog" },
      makeFetch() as unknown as typeof fetch,
    );
    expect(resProd.status).toBe(302);
    expect(resProd.headers.get("location")).toBe(
      "https://dizi.idenza.site/t/mi-tienda-nueva?p=prod_123&utm_source=qr",
    );

    const resBio = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/bio/viejo?origen=instagram"),
        env: createCfEnv(),
      },
      { slug: "viejo", type: "bio" },
      makeFetch() as unknown as typeof fetch,
    );
    expect(resBio.status).toBe(302);
    expect(resBio.headers.get("location")).toBe(
      "https://dizi.idenza.site/bio/mi-tienda-nueva?origen=instagram",
    );
  });

  it("E8: Enlace que nunca existió devuelve HTTP 200 con metadatos por defecto (sin redirigir)", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/v1/stores")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(null), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const res = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/no-existe-nunca"),
        env: createCfEnv(),
      },
      { slug: "no-existe-nunca", type: "catalog" },
      mockFetch as unknown as typeof fetch,
    );

    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Dizi · Catálogos Digitales");
    expect(html).toContain('property="og:image" content="https://dizi.idenza.site/images/og-image.png"');
  });

  it("E10: Vista previa de WhatsApp con enlace anterior sigue el 302 y obtiene nombre e imagen de la tienda", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/v1/stores") && url.includes("mi-tienda-nueva")) {
        return new Response(JSON.stringify([SAMPLE_STORE]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/rest/v1/stores")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify("mi-tienda-nueva"), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const firstRes = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/viejo"),
        env: createCfEnv(),
      },
      { slug: "viejo", type: "catalog" },
      mockFetch as unknown as typeof fetch,
    );
    expect(firstRes.status).toBe(302);
    const location = firstRes.headers.get("location")!;
    expect(location).toBe("https://dizi.idenza.site/t/mi-tienda-nueva");

    const followedRes = await handleCloudflareSeo(
      {
        request: new Request(location),
        env: createCfEnv(),
      },
      { slug: "mi-tienda-nueva", type: "catalog" },
      mockFetch as unknown as typeof fetch,
    );
    expect(followedRes.status).toBe(200);
    const html = await followedRes.text();
    expect(html).toContain("Mi Tienda Nueva · Catálogo Digital");
    expect(html).toContain('property="og:image" content="https://cdn.example.com/banner.webp"');
  });

  it("E11: Enlace actual o anterior con mayúsculas responde 302 a la versión canónica en minúsculas", async () => {
    const mockUpperCurrent = vi.fn(async () => {
      return new Response(JSON.stringify([SAMPLE_STORE]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const resCurrent = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/Mi-Tienda-Nueva?origen=whatsapp"),
        env: createCfEnv(),
      },
      { slug: "Mi-Tienda-Nueva", type: "catalog" },
      mockUpperCurrent as unknown as typeof fetch,
    );
    expect(resCurrent.status).toBe(302);
    expect(resCurrent.headers.get("location")).toBe(
      "https://dizi.idenza.site/t/mi-tienda-nueva?origen=whatsapp",
    );
    expect(resCurrent.headers.get("cache-control")).toBe("no-store");
    // Solo 1 consulta a stores; no llama a resolve_store_slug
    expect(mockUpperCurrent).toHaveBeenCalledTimes(1);

    const mockUpperOld = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/v1/stores")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify("mi-tienda-nueva"), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const resOld = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/VIEJO"),
        env: createCfEnv(),
      },
      { slug: "VIEJO", type: "catalog" },
      mockUpperOld as unknown as typeof fetch,
    );
    expect(resOld.status).toBe(302);
    expect(resOld.headers.get("location")).toBe("https://dizi.idenza.site/t/mi-tienda-nueva");
  });

  it("Comodín '*' o '%' en la dirección NO redirige ni expone una tienda cualquiera", async () => {
    const mockWildcard = vi.fn(async () => {
      // Simula PostgREST ilike devolviendo una tienda cualquiera ante '*'
      return new Response(JSON.stringify([SAMPLE_STORE]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const resStar = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/*"),
        env: createCfEnv(),
      },
      { slug: "*", type: "catalog" },
      mockWildcard as unknown as typeof fetch,
    );
    expect(resStar.status).toBe(200);
    expect(resStar.headers.get("location")).toBeNull();
    const htmlStar = await resStar.text();
    expect(htmlStar).not.toContain("Mi Tienda Nueva");
    expect(htmlStar).toContain("Dizi · Catálogos Digitales");
    expect(mockWildcard).toHaveBeenCalledTimes(1);

    const resPercent = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/%25"),
        env: createCfEnv(),
      },
      { slug: "%", type: "catalog" },
      mockWildcard as unknown as typeof fetch,
    );
    expect(resPercent.status).toBe(200);
    expect(resPercent.headers.get("location")).toBeNull();
  });

  it("Error 500 en stores o en resolve_store_slug NO redirige y se comporta como hoy (HTTP 200 fallback)", async () => {
    const mock500Stores = vi.fn(
      async (_input: RequestInfo | URL) => new Response("Server Error", { status: 500 }),
    );
    const resStores500 = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/viejo"),
        env: createCfEnv(),
      },
      { slug: "viejo", type: "catalog" },
      mock500Stores as unknown as typeof fetch,
    );
    expect(resStores500.status).toBe(200);
    expect(resStores500.headers.get("location")).toBeNull();
    // 2 intentos a stores (inicial + reintento), nunca a resolve_store_slug
    expect(mock500Stores).toHaveBeenCalledTimes(2);
    for (const call of mock500Stores.mock.calls) {
      expect(String(call[0])).not.toContain("resolve_store_slug");
    }

    const mock500Rpc = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/rest/v1/stores")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("RPC Error", { status: 500 });
    });
    const resRpc500 = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/viejo"),
        env: createCfEnv(),
      },
      { slug: "viejo", type: "catalog" },
      mock500Rpc as unknown as typeof fetch,
    );
    expect(resRpc500.status).toBe(200);
    expect(resRpc500.headers.get("location")).toBeNull();
  });

  it("Tiempo agotado (timeout) en Supabase NO redirige y responde HTTP 200 fallback", async () => {
    const mockTimeout = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    const res = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/viejo"),
        env: createCfEnv({ SEO_RESOLVE_TIMEOUT_MS: 25 }),
      },
      { slug: "viejo", type: "catalog" },
      mockTimeout as unknown as typeof fetch,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("Nunca redirige a la misma dirección si resolve_store_slug devuelve el mismo slug", async () => {
    const mockSelf = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/rest/v1/stores")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify("mismo-slug"), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const res = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/mismo-slug"),
        env: createCfEnv(),
      },
      { slug: "mismo-slug", type: "catalog" },
      mockSelf as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("Configuración: classifySaveError, sanitizeSlugInput (tildes) e invalidateStorePublicCache", () => {
    const errReserved = classifySaveError(
      { code: "23505", message: "slug_reservado" },
      { context: "store" },
    );
    expect(errReserved.kind).toBe("slug_taken");
    expect(errReserved.message).toBe("Ese enlace ya no está disponible. Prueba con otro.");

    const errRateLimit = classifySaveError(
      { code: "P0001", message: "slug_demasiados_cambios" },
      { context: "store" },
    );
    expect(errRateLimit.kind).toBe("slug_rate_limit");
    expect(errRateLimit.message).toBe("Ya cambiaste tu enlace 3 veces hoy. Intenta mañana.");

    expect(sanitizeSlugInput("Café Perú 2026!")).toBe("cafe-peru-2026");

    // Verificar limpieza de caché del enlace anterior (si existe almacenamiento en entorno jsdom/node)
    if (typeof window !== "undefined") {
      localStorage.setItem("dizi_store_cache_viejo", "{}");
      localStorage.setItem("dizi_bio_cache_viejo", "{}");
      sessionStorage.setItem("dizi_store_cache_viejo", "{}");
      sessionStorage.setItem("dizi_bio_cache_viejo", "{}");
      invalidateStorePublicCache("viejo");
      expect(localStorage.getItem("dizi_store_cache_viejo")).toBeNull();
      expect(localStorage.getItem("dizi_bio_cache_viejo")).toBeNull();
      expect(sessionStorage.getItem("dizi_store_cache_viejo")).toBeNull();
      expect(sessionStorage.getItem("dizi_bio_cache_viejo")).toBeNull();
    }
  });
});
