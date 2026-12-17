import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import vercelSeoHandler from "../../../api/seo";
import vercelTimeHandler from "../../../api/time";
import vercelScrapeFbHandler from "../../../api/scrape-fb";
import { handleCloudflareSeo } from "../../../functions/_lib/seo";
import { onRequestGet as cfTimeGet } from "../../../functions/api/time";
import { onRequestGet as cfScrapeFbGet } from "../../../functions/api/scrape-fb";
import { arrayBufferToBase64 } from "../../../functions/_lib/scrape-fb-core";
import { SECURITY_HEADERS } from "../../../functions/_lib/security-headers";

const BASE_HTML = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf-8");

function createMockSupabaseFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes("/rest/v1/stores") && url.includes("flores-sol")) {
      return new Response(
        JSON.stringify([
          {
            id: "store_123",
            name: "Flores del Sol",
            logo: "https://cdn.example.com/logo.webp",
            banner_image: "https://cdn.example.com/banner.webp",
            bio_logo: "https://cdn.example.com/bio-logo.webp",
            bio_banner: "https://cdn.example.com/bio-banner.webp",
            bio_description: "Arreglos florales frescos en Lima.",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url.includes("/rest/v1/stores") && url.includes("no-existe-404")) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes("/rest/v1/categories") && url.includes("store_id=eq.store_123")) {
      return new Response(
        JSON.stringify([
          { id: "cat_1", name: "Ramos & Rosas|flower" },
          { id: "cat_2", name: "Regalos|gift" },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (url.includes("/rest/v1/products") && url.includes("category_id=eq.cat_1")) {
      return new Response(
        JSON.stringify([{ image: "https://cdn.example.com/ramo-estrella.webp" }]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

async function runVercelSeo(query: Record<string, string>) {
  let statusCode = 200;
  let body = "";
  const headers: Record<string, string> = {};

  const req = { query, headers: { host: "dizi.idenza.site" } };
  const res = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    status(code: number) {
      statusCode = code;
      return {
        send(text: string) {
          body = text;
        },
      };
    },
    end(text?: string) {
      if (text) body = text;
    },
    redirect() {},
  };

  await vercelSeoHandler(req, res);
  return { statusCode, headers, body };
}

function createCfEnv(baseHtml: string) {
  return {
    ASSETS: {
      fetch: async () =>
        new Response(baseHtml, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
    },
    VITE_SUPABASE_URL: "https://zkqzdwxjthjdjchimmds.supabase.co",
    VITE_SUPABASE_ANON_KEY: "test-anon-key",
  };
}

describe("F71 Fase 1 — Paridad Vercel vs Cloudflare Pages", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("E1: SEO tienda (/t/flores-sol) devuelve EXACTAMENTE el mismo HTML y Cache-Control en Vercel y Cloudflare", async () => {
    const mockFetch = createMockSupabaseFetch();
    vi.stubGlobal("fetch", mockFetch);

    // En local, api/seo.ts lee dist/index.html si existe o index.html
    const distPath = path.join(process.cwd(), "dist", "index.html");
    const expectedBaseHtml = fs.existsSync(distPath) ? fs.readFileSync(distPath, "utf-8") : BASE_HTML;

    const vercelRes = await runVercelSeo({ slug: "flores-sol", type: "catalog" });
    const cfRes = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/flores-sol"),
        env: createCfEnv(expectedBaseHtml),
      },
      { slug: "flores-sol", type: "catalog" },
      mockFetch as unknown as typeof fetch,
    );
    const cfHtml = await cfRes.text();

    expect(vercelRes.statusCode).toBe(200);
    expect(cfRes.status).toBe(200);
    expect(cfHtml).toBe(vercelRes.body);
    expect(cfHtml).toContain("Flores del Sol · Catálogo Digital");
    expect(cfHtml).toContain('property="og:image" content="https://cdn.example.com/banner.webp"');
    expect(cfRes.headers.get("cache-control")).toBe(vercelRes.headers["cache-control"]);
    expect(cfRes.headers.get("x-frame-options")).toBe("DENY");
  });

  it("E2: SEO categoría (/t/flores-sol/ramos-rosas) devuelve EXACTAMENTE el mismo HTML en Vercel y Cloudflare", async () => {
    const mockFetch = createMockSupabaseFetch();
    vi.stubGlobal("fetch", mockFetch);

    const distPath = path.join(process.cwd(), "dist", "index.html");
    const expectedBaseHtml = fs.existsSync(distPath) ? fs.readFileSync(distPath, "utf-8") : BASE_HTML;

    const vercelRes = await runVercelSeo({
      slug: "flores-sol",
      type: "catalog",
      c: "ramos-rosas",
    });
    const cfRes = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/flores-sol/ramos-rosas"),
        env: createCfEnv(expectedBaseHtml),
      },
      { slug: "flores-sol", type: "catalog", categoria: "ramos-rosas" },
      mockFetch as unknown as typeof fetch,
    );
    const cfHtml = await cfRes.text();

    expect(cfHtml).toBe(vercelRes.body);
    expect(cfHtml).toContain("Ramos &amp; Rosas — Flores del Sol");
    expect(cfHtml).toContain('property="og:image" content="https://cdn.example.com/ramo-estrella.webp"');
  });

  it("E3: SEO bio (/bio/flores-sol) devuelve EXACTAMENTE el mismo HTML en Vercel y Cloudflare", async () => {
    const mockFetch = createMockSupabaseFetch();
    vi.stubGlobal("fetch", mockFetch);

    const distPath = path.join(process.cwd(), "dist", "index.html");
    const expectedBaseHtml = fs.existsSync(distPath) ? fs.readFileSync(distPath, "utf-8") : BASE_HTML;

    const vercelRes = await runVercelSeo({ slug: "flores-sol", type: "bio" });
    const cfRes = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/bio/flores-sol"),
        env: createCfEnv(expectedBaseHtml),
      },
      { slug: "flores-sol", type: "bio" },
      mockFetch as unknown as typeof fetch,
    );
    const cfHtml = await cfRes.text();

    expect(cfHtml).toBe(vercelRes.body);
    expect(cfHtml).toContain("Flores del Sol · Enlaces &amp; Contacto");
    expect(cfHtml).toContain('property="og:image" content="https://cdn.example.com/bio-banner.webp"');
  });

  it("E4: SEO tienda inexistente (/t/no-existe-404) devuelve EXACTAMENTE el mismo HTML de fallback", async () => {
    const mockFetch = createMockSupabaseFetch();
    vi.stubGlobal("fetch", mockFetch);

    const distPath = path.join(process.cwd(), "dist", "index.html");
    const expectedBaseHtml = fs.existsSync(distPath) ? fs.readFileSync(distPath, "utf-8") : BASE_HTML;

    const vercelRes = await runVercelSeo({ slug: "no-existe-404", type: "catalog" });
    const cfRes = await handleCloudflareSeo(
      {
        request: new Request("https://dizi.idenza.site/t/no-existe-404"),
        env: createCfEnv(expectedBaseHtml),
      },
      { slug: "no-existe-404", type: "catalog" },
      mockFetch as unknown as typeof fetch,
    );
    const cfHtml = await cfRes.text();

    expect(cfHtml).toBe(vercelRes.body);
    expect(cfHtml).toContain("Dizi · Catálogos Digitales");
    expect(cfHtml).toContain('property="og:image" content="https://dizi.idenza.site/images/og-image.png"');
  });

  it("E5: /api/time en Cloudflare y Vercel devuelven { now } numérico y no-store", async () => {
    const cfRes = cfTimeGet();
    expect(cfRes.status).toBe(200);
    expect(cfRes.headers.get("cache-control")).toBe(
      "no-store, no-cache, must-revalidate, proxy-revalidate",
    );
    expect(cfRes.headers.get("pragma")).toBe("no-cache");
    expect(cfRes.headers.get("expires")).toBe("0");
    const cfJson = (await cfRes.json()) as { now: number };
    expect(typeof cfJson.now).toBe("number");
    expect(cfJson.now).toBeGreaterThan(1_700_000_000_000);

    const vercelHeaders: Record<string, string> = {};
    let vercelBody: any = null;
    vercelTimeHandler(
      {},
      {
        setHeader: (k: string, v: string) => {
          vercelHeaders[k.toLowerCase()] = v;
        },
        status: () => ({
          json: (data: any) => {
            vercelBody = data;
          },
        }),
      },
    );
    expect(vercelHeaders["cache-control"]).toBe(cfRes.headers.get("cache-control"));
    expect(typeof vercelBody.now).toBe("number");
  });

  it("E6: /api/scrape-fb convierte imagen a base64 sin Buffer y coincide exactamente con Vercel", async () => {
    const sampleBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 255]);
    expect(arrayBufferToBase64(sampleBytes.buffer)).toBe(Buffer.from(sampleBytes).toString("base64"));

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("facebook.com/mitienda")) {
        return new Response(
          '<html><head><meta property="og:title" content="Mi Tienda &amp; Más | Facebook" /><meta property="og:image" content="https://scontent.fbcdn.net/foto.png?a=1&amp;b=2" /></head></html>',
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      if (url.includes("scontent.fbcdn.net/foto.png?a=1&b=2")) {
        return new Response(sampleBytes, {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      }
      return new Response("Not found", { status: 404 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const cfRes = await cfScrapeFbGet({
      request: new Request("https://dizi.idenza.site/api/scrape-fb?url=https://facebook.com/mitienda"),
    });
    const cfJson = await cfRes.json();

    let vercelStatus = 0;
    let vercelJson: any = null;
    await vercelScrapeFbHandler(
      { method: "GET", query: { url: "https://facebook.com/mitienda" } },
      {
        setHeader: () => {},
        status: (code: number) => {
          vercelStatus = code;
          return {
            json: (data: any) => {
              vercelJson = data;
            },
          };
        },
      },
    );

    expect(cfRes.status).toBe(200);
    expect(vercelStatus).toBe(200);
    expect(cfJson).toEqual(vercelJson);
    expect(cfJson).toEqual({
      name: "Mi Tienda & Más",
      logo: `data:image/png;base64,${Buffer.from(sampleBytes).toString("base64")}`,
    });
  });

  it("E7: public/_headers incluye las 7 cabeceras de seguridad, caché de vercel.json y /sw.js must-revalidate", () => {
    const headersFile = fs.readFileSync(path.join(process.cwd(), "public", "_headers"), "utf-8");
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      expect(headersFile).toContain(`${key}: ${value}`);
    }
    expect(headersFile).toContain("/assets/*\n  Cache-Control: public, max-age=31536000, immutable");
    expect(headersFile).toContain(
      "/images/*\n  Cache-Control: public, max-age=604800, stale-while-revalidate=86400",
    );
    expect(headersFile).toContain(
      "/flags/*\n  Cache-Control: public, max-age=604800, stale-while-revalidate=86400",
    );
    expect(headersFile).toContain("/sw.js\n  Cache-Control: public, max-age=0, must-revalidate");
  });
});
