import { test, expect } from "@playwright/test";

const PREVIEW_URL = (process.env.PW_VERCEL_PREVIEW_URL || "").replace(/\/+$/, "");
const PROD_URL = "https://dizi.idenza.site";

function extractMeta(html: string, property: string): string {
  const re = new RegExp(`<meta\\s+property="${property}"\\s+content="([^"]*)"`, "i");
  const m = html.match(re);
  return m ? m[1] : "";
}

test.describe("F71 Fase 1 · Paridad OG en Vista Previa de Vercel vs Producción", () => {
  test.skip(!PREVIEW_URL, "Definir PW_VERCEL_PREVIEW_URL para ejecutar contra la vista previa de Vercel.");

  const routes = [
    { label: "Catálogo /t/catalogo", path: "/t/catalogo" },
    { label: "Catálogo /t/jhoselynperu", path: "/t/jhoselynperu" },
    { label: "Categoría /t/catalogo/ofertas", path: "/t/catalogo/ofertas" },
    { label: "Bio /bio/catalogo", path: "/bio/catalogo" },
  ];

  const userAgents = [
    { name: "facebookexternalhit", ua: "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)" },
    { name: "WhatsApp", ua: "WhatsApp/2.23.20.0 A" },
  ];

  for (const r of routes) {
    for (const bot of userAgents) {
      test(`${r.label} (${bot.name}): og:title, og:image y og:description idénticos a producción`, async ({
        request,
      }) => {
        const [prevRes, prodRes] = await Promise.all([
          request.get(`${PREVIEW_URL}${r.path}`, { headers: { "User-Agent": bot.ua } }),
          request.get(`${PROD_URL}${r.path}`, { headers: { "User-Agent": bot.ua } }),
        ]);

        expect(prevRes.status(), `Preview devolvió ${prevRes.status()} en ${r.path}`).toBe(200);
        expect(prodRes.status(), `Producción devolvió ${prodRes.status()} en ${r.path}`).toBe(200);

        const [prevHtml, prodHtml] = await Promise.all([prevRes.text(), prodRes.text()]);

        const prevMeta = {
          title: extractMeta(prevHtml, "og:title"),
          image: extractMeta(prevHtml, "og:image"),
          description: extractMeta(prevHtml, "og:description"),
        };
        const prodMeta = {
          title: extractMeta(prodHtml, "og:title"),
          image: extractMeta(prodHtml, "og:image"),
          description: extractMeta(prodHtml, "og:description"),
        };

        console.log(
          `[PARITY] ${r.path} (${bot.name}) | title="${prevMeta.title}" | image="${prevMeta.image}" | desc="${prevMeta.description.slice(0, 60)}"`,
        );

        expect(prevMeta.title).toBeTruthy();
        expect(prevMeta.image).toMatch(/^https:\/\//);
        expect(prevMeta.title).toBe(prodMeta.title);
        expect(prevMeta.image).toBe(prodMeta.image);
        expect(prevMeta.description).toBe(prodMeta.description);
      });
    }
  }
});
