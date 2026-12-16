import { test, expect } from "@playwright/test";
import fs from "fs";
import http from "http";
import path from "path";
import seoHandler from "../../api/seo";

interface VercelHeaderEntry {
  key: string;
  value: string;
}

interface VercelHeaderRule {
  source: string;
  headers: VercelHeaderEntry[];
}

interface VercelConfig {
  headers?: VercelHeaderRule[];
  rewrites?: Array<{ source: string; destination: string }>;
}

const CACHE_7D = "public, max-age=604800, stale-while-revalidate=86400";
const CACHE_ASSETS = "public, max-age=31536000, immutable";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

function applyVercelHeaders(
  pathname: string,
  rules: VercelHeaderRule[],
  res: http.ServerResponse,
): void {
  for (const rule of rules) {
    const regex = new RegExp(`^${rule.source}$`);
    if (regex.test(pathname)) {
      for (const h of rule.headers) {
        res.setHeader(h.key, h.value);
      }
    }
  }
}

function createVercelLikeServer(distDir: string, config: VercelConfig): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const rules = config.headers ?? [];
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = url.pathname;

      // Aplicar headers declarados en vercel.json (mismo orden que Vercel)
      applyVercelHeaders(pathname, rules, res);

      // Rewrites de SEO para /t/:slug y /bio/:slug -> api/seo.ts real
      const catalogMatch = pathname.match(/^\/t\/([^/]+)(?:\/([^/]+))?\/?$/);
      const bioMatch = pathname.match(/^\/bio\/([^/]+)\/?$/);
      if (catalogMatch || bioMatch) {
        const query: Record<string, string> = Object.fromEntries(url.searchParams.entries());
        if (catalogMatch) {
          query.slug = decodeURIComponent(catalogMatch[1]);
          query.type = "catalog";
          if (catalogMatch[2]) query.c = decodeURIComponent(catalogMatch[2]);
        } else if (bioMatch) {
          query.slug = decodeURIComponent(bioMatch[1]);
          query.type = "bio";
        }

        const reqLike = Object.assign(req, { query });
        const resLike = Object.assign(res, {
          status(code: number) {
            res.statusCode = code;
            return {
              send(body: string) {
                res.end(body);
              },
            };
          },
          redirect(location: string) {
            res.writeHead(302, { Location: location });
            res.end();
          },
        });

        await seoHandler(reqLike, resLike);
        return;
      }

      // Archivos estáticos desde dist/
      const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
      const filePath = path.join(distDir, safePath === "/" ? "index.html" : safePath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        if (!res.getHeader("Content-Type") && MIME_TYPES[ext]) {
          res.setHeader("Content-Type", MIME_TYPES[ext]);
        }
        res.statusCode = 200;
        res.end(fs.readFileSync(filePath));
        return;
      }

      // Fallback SPA -> dist/index.html
      const indexPath = path.join(distDir, "index.html");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.statusCode = 200;
      res.end(fs.readFileSync(indexPath));
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test.describe("F71-cache · Cabeceras de caché, robots.txt y vista previa WhatsApp", () => {
  let localServer: http.Server | null = null;
  let targetBaseUrl = process.env.PW_BASE_URL || "";
  let firstAssetJsPath = "";

  test.beforeAll(async () => {
    if (!targetBaseUrl) {
      const distDir = path.join(process.cwd(), "dist");
      const vercelConfigPath = path.join(process.cwd(), "vercel.json");
      expect(fs.existsSync(distDir), "dist/ debe existir (correr npm run build antes)").toBe(true);
      const config = JSON.parse(fs.readFileSync(vercelConfigPath, "utf-8")) as VercelConfig;

      const assetsDir = path.join(distDir, "assets");
      const jsFile = fs.readdirSync(assetsDir).find((f) => f.endsWith(".js"));
      expect(jsFile, "Debe existir al menos un bundle .js en dist/assets").toBeTruthy();
      firstAssetJsPath = `/assets/${jsFile}`;

      const started = await createVercelLikeServer(distDir, config);
      localServer = started.server;
      targetBaseUrl = started.baseUrl;
    }
  });

  test.afterAll(async () => {
    if (localServer) {
      await new Promise<void>((resolve) => localServer!.close(() => resolve()));
    }
  });

  test("E1: /images/logo-dizi.webp y /flags/pe.svg devuelven caché de 7 días (sin immutable)", async ({
    request,
  }) => {
    const imgRes = await request.get(`${targetBaseUrl}/images/logo-dizi.webp`);
    expect(imgRes.status()).toBe(200);
    expect(imgRes.headers()["cache-control"]).toBe(CACHE_7D);
    expect(imgRes.headers()["cache-control"]).not.toContain("immutable");

    const flagRes = await request.get(`${targetBaseUrl}/flags/pe.svg`);
    expect(flagRes.status()).toBe(200);
    expect(flagRes.headers()["cache-control"]).toBe(CACHE_7D);
  });

  test("E2: /assets/*.js mantiene caché immutable de 1 año", async ({ request }) => {
    let assetPath = firstAssetJsPath;
    if (!assetPath) {
      const homeRes = await request.get(`${targetBaseUrl}/`);
      expect(homeRes.status()).toBe(200);
      const html = await homeRes.text();
      const match = html.match(/src="(\/assets\/[^"]+\.js)"/);
      expect(match, "index.html debe referenciar al menos un /assets/*.js").toBeTruthy();
      assetPath = match![1];
    }

    const assetRes = await request.get(`${targetBaseUrl}${assetPath}`);
    expect(assetRes.status()).toBe(200);
    expect(assetRes.headers()["cache-control"]).toBe(CACHE_ASSETS);
  });

  test("E3: /t/:slug devuelve cabeceras de api/seo.ts y og:image para facebookexternalhit y WhatsApp", async ({
    request,
  }) => {
    const userAgents = [
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "WhatsApp/2.23.20.0 A",
    ];

    for (const ua of userAgents) {
      const res = await request.get(`${targetBaseUrl}/t/catalogo`, {
        headers: { "User-Agent": ua },
      });
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain("text/html");
      expect(res.headers()["cache-control"]).toContain("s-maxage=60");

      const html = await res.text();
      expect(html).toMatch(/<meta property="og:image" content="https:\/\/[^"]+"/i);
      expect(html).toMatch(/<meta property="og:title" content="[^"]+"/i);
      expect(html).toMatch(/<meta property="og:url" content="https:\/\/dizi\.idenza\.site\/t\/catalogo"/i);
    }
  });

  test("E4: /robots.txt bloquea bots de IA y permite buscadores y previews sociales", async ({
    request,
  }) => {
    const res = await request.get(`${targetBaseUrl}/robots.txt`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/plain");
    expect(res.headers()["cache-control"]).toContain("max-age=86400");

    const body = await res.text();
    for (const allowedBot of ["Googlebot", "Bingbot", "facebookexternalhit", "WhatsApp", "Twitterbot"]) {
      expect(body).toContain(`User-agent: ${allowedBot}\nAllow: /`);
    }
    for (const blockedBot of ["GPTBot", "ClaudeBot", "CCBot", "Bytespider", "PerplexityBot", "Google-Extended"]) {
      expect(body).toContain(`User-agent: ${blockedBot}`);
    }
    expect(body).toContain("Disallow: /");
    expect(body).toContain("Sitemap: https://dizi.idenza.site/sitemap.xml");
  });
});
