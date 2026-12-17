import { test, expect } from "@playwright/test";

const BASE = process.env.PW_BASE_URL || "http://127.0.0.1:8788";

test.describe("F71 Fase 1 · Cloudflare Pages local (wrangler pages dev)", () => {
  test("E1: SPA fallback en /admin, /register y /t/x/y recargados devuelve 200 y #root (nunca 404)", async ({
    page,
  }) => {
    for (const route of ["/admin", "/register", "/t/x/y", "/bio/x"]) {
      const res = await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
      expect(res?.status(), `Ruta ${route} no debe devolver 404`).toBe(200);
      expect(res?.headers()["content-type"]).toContain("text/html");
      await expect(page.locator("#root")).toBeVisible();
    }
  });

  test("E2: /api/time devuelve { now } numérico con no-store y cabeceras de seguridad", async ({
    request,
  }) => {
    const res = await request.get(`${BASE}/api/time`);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toBe(
      "no-store, no-cache, must-revalidate, proxy-revalidate",
    );
    expect(res.headers()["x-frame-options"]).toBe("DENY");
    expect(res.headers()["content-security-policy-report-only"]).toContain("default-src 'self'");
    const body = (await res.json()) as { now: number };
    expect(typeof body.now).toBe("number");
    expect(body.now).toBeGreaterThan(1_700_000_000_000);
  });

  test("E3: /sw.js devuelve max-age=0, must-revalidate y cabeceras de seguridad", async ({
    request,
  }) => {
    const res = await request.get(`${BASE}/sw.js`);
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toBe("public, max-age=0, must-revalidate");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  });

  test("E4: Vista previa WhatsApp y Facebook en /t/:slug, /t/:slug/:categoria y /bio/:slug", async ({
    request,
  }) => {
    const uas = [
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "WhatsApp/2.23.20.0 A",
    ];
    for (const route of ["/t/catalogo", "/t/catalogo/ofertas", "/bio/catalogo"]) {
      for (const ua of uas) {
        const res = await request.get(`${BASE}${route}`, {
          headers: { "User-Agent": ua },
        });
        expect(res.status()).toBe(200);
        expect(res.headers()["cache-control"]).toBe(
          "public, max-age=0, s-maxage=60, stale-while-revalidate=600",
        );
        expect(res.headers()["x-frame-options"]).toBe("DENY");
        const html = await res.text();
        expect(html).toMatch(/<meta property="og:image" content="https:\/\/[^"]+"/i);
      }
    }
  });
});
