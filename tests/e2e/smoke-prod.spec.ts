import { test, expect, type Page, type Response } from "@playwright/test";

const SMOKE_BOT_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 DiziSmokeBot/1.0";

// 3 tiendas reales/demo con diseños distintos (verificado en f41-capturas-baseline.spec.ts y FUENTE-DE-VERDAD.md):
// 1. catalogo: diseño Grilla (grid) y >36 productos (>200 productos, ejercita paginación real)
// 2. restaurante-demo: diseño Bite (bite), demo permanente sin vencimiento
// 3. nova-setup: diseño Overlay (overlay), demo permanente sin vencimiento
const SMOKE_STORES = [
  { slug: "catalogo", design: "grid (>36 productos)", minTotalProducts: 37 },
  { slug: "restaurante-demo", design: "bite", minTotalProducts: 1 },
  { slug: "nova-setup", design: "overlay", minTotalProducts: 1 },
] as const;

// User-Agent con "bot" para que src/lib/store-events.ts:16,65-73,86 (BOT_UA_REGEX)
// no registre visitas ni eventos falsos en las métricas de las tiendas reales.
// Seguridad (repo público): trace y video en 'off' para no exponer contraseñas ni sesiones;
// solo se guardan capturas (.png) en caso de fallo.
test.use({
  userAgent: SMOKE_BOT_UA,
  video: "off",
  trace: "off",
  screenshot: "only-on-failure",
});

function isWatchedOrigin(url: string): boolean {
  return (
    url.includes("dizi.idenza.site") ||
    url.includes(".supabase.co") ||
    url.includes(".pages.dev") ||
    url.includes(".vercel.app")
  );
}

function attachNetworkAndConsoleGuards(page: Page) {
  const badResponses: string[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const recordEventCalls: string[] = [];

  page.on("response", (res: Response) => {
    const url = res.url();
    if (url.includes("/rpc/record_store_event")) {
      recordEventCalls.push(`${res.status()} ${url}`);
    }
    if (isWatchedOrigin(url) && res.status() >= 400) {
      badResponses.push(`${res.status()} ${url}`);
    }
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  return { badResponses, consoleErrors, pageErrors, recordEventCalls };
}

test.describe("Nivel 2 · Smoke Producción — Catálogo y Landing (solo lectura)", () => {
  test("Landing pública (/) carga sin errores 4xx/5xx ni de consola", async ({ page }) => {
    const { badResponses, consoleErrors, pageErrors } =
      attachNetworkAndConsoleGuards(page);

    const res = await page.goto("/", { waitUntil: "networkidle" });
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle(/Dizi|Idenza/i);
    await expect(page.locator("#root")).toBeVisible();
    await expect(page.locator("h1").first()).toBeVisible();

    expect(badResponses, `Respuestas 4xx/5xx: ${badResponses.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Errores de consola: ${consoleErrors.join("; ")}`).toEqual([]);
    expect(pageErrors, `Excepciones de página: ${pageErrors.join("; ")}`).toEqual([]);
  });

  for (const store of SMOKE_STORES) {
    test(`Catálogo /t/${store.slug} (${store.design}) carga productos sin 4xx/5xx ni registrar visitas`, async ({
      page,
    }) => {
      const { badResponses, consoleErrors, pageErrors, recordEventCalls } =
        attachNetworkAndConsoleGuards(page);

      let rpcStorePayload: {
        slug?: string;
        products?: unknown[];
        total_products_count?: number;
      } | null = null;
      let rpcStoreStatus = 0;

      page.on("response", async (res) => {
        if (res.url().includes("/rpc/get_public_store") && !res.url().includes("products")) {
          rpcStoreStatus = res.status();
          if (res.status() === 200) {
            try {
              rpcStorePayload = await res.json();
            } catch {
              // ignore non-json
            }
          }
        }
      });

      const navRes = await page.goto(`/t/${store.slug}`, {
        waitUntil: "networkidle",
      });
      expect(navRes?.status()).toBe(200);

      // Esperar a que la RPC get_public_store haya respondido y haya al menos una imagen de producto visible
      await expect
        .poll(() => rpcStoreStatus, {
          timeout: 15_000,
          message: `get_public_store no respondió 200 para /t/${store.slug}`,
        })
        .toBe(200);

      expect(rpcStorePayload?.slug).toBe(store.slug);
      const productsCount = Array.isArray(rpcStorePayload?.products)
        ? rpcStorePayload!.products.length
        : 0;
      expect(productsCount).toBeGreaterThan(0);

      const totalCount =
        typeof rpcStorePayload?.total_products_count === "number"
          ? rpcStorePayload.total_products_count
          : productsCount;
      expect(totalCount).toBeGreaterThanOrEqual(store.minTotalProducts);

      // Verificar que realmente se pintan productos en el DOM (no solo HTTP 200)
      const visibleProductImgs = page.locator("main img, article img, [role='main'] img, img");
      await expect(visibleProductImgs.first()).toBeVisible({ timeout: 15_000 });
      expect(await visibleProductImgs.count()).toBeGreaterThan(0);

      // Nunca debe mostrarse error de conexión ni pantalla vacía
      await expect(page.getByText(/Error de Conexión/i)).toHaveCount(0);

      // Confirmar que DiziSmokeBot/1.0 evitó llamar a record_store_event
      expect(
        recordEventCalls,
        `DiziSmokeBot no debió disparar record_store_event: ${recordEventCalls.join("; ")}`,
      ).toEqual([]);

      expect(badResponses, `Respuestas 4xx/5xx: ${badResponses.join("; ")}`).toEqual([]);
      expect(consoleErrors, `Errores de consola: ${consoleErrors.join("; ")}`).toEqual([]);
      expect(pageErrors, `Excepciones de página: ${pageErrors.join("; ")}`).toEqual([]);
    });
  }
});

test.describe("Nivel 2 · Smoke Producción — Panel con cuenta fija zz-smoke (solo lectura)", () => {
  const smokeEmail = process.env.SMOKE_EMAIL?.trim() || "";
  const smokePassword = process.env.SMOKE_PASSWORD || "";

  test("Panel: Inicio, Productos, Configuración y Mi Plan cargan sin Error de Conexión y sin guardar nada", async ({
    page,
  }) => {
    test.skip(
      !smokeEmail || !smokePassword,
      "SMOKE_EMAIL / SMOKE_PASSWORD no configurados en secretos: se salta el humo del panel sin fallar.",
    );

    const { badResponses, consoleErrors, pageErrors } =
      attachNetworkAndConsoleGuards(page);

    // Bloqueo estricto de escrituras contra Supabase REST y Storage:
    // - Toda escritura (POST/PATCH/PUT/DELETE) a /rest/v1/<tabla> y /storage/v1/* se aborta.
    // - /auth/v1/* queda libre para login/sesión.
    // - Para /rest/v1/rpc/* solo se permite una lista blanca explícita de RPCs que el panel
    //   puede invocar al cargar:
    //     * claim_trial_rewards (src/routes/admin.dashboard.tsx:74 -> src/lib/trial-rewards.ts:106;
    //       escribe en store_rewards / plan_expires_at de forma idempotente; aceptable en zz-smoke)
    //     * check_slug_available (src/routes/admin.configuracion.tsx:229; solo lectura)
    const ALLOWED_PANEL_LOAD_RPCS = new Set([
      "claim_trial_rewards",
      "check_slug_available",
    ]);

    const attemptedWrites: string[] = [];
    const blockWriteRoute = async (route: Parameters<Parameters<Page["route"]>[1]>[0]) => {
      const req = route.request();
      const method = req.method().toUpperCase();
      if (method !== "GET" && method !== "HEAD") {
        const urlObj = new URL(req.url());
        const rpcMatch = urlObj.pathname.match(/\/rest\/v1\/rpc\/([^/]+)$/);
        if (method === "POST" && rpcMatch && ALLOWED_PANEL_LOAD_RPCS.has(rpcMatch[1])) {
          await route.continue();
          return;
        }
        attemptedWrites.push(`${method} ${urlObj.pathname}`);
        await route.abort("blockedbyclient");
        return;
      }
      await route.continue();
    };
    await page.route("**/rest/v1/**", blockWriteRoute);
    await page.route("**/storage/v1/**", blockWriteRoute);

    const storesStatuses: number[] = [];
    page.on("response", (res) => {
      if (res.url().includes("/rest/v1/stores")) {
        storesStatuses.push(res.status());
      }
    });

    // 1. Iniciar sesión en /login
    await page.goto("/login", { waitUntil: "networkidle" });
    await page.locator('input[type="email"]').fill(smokeEmail);
    await page.locator('input[type="password"]').fill(smokePassword);
    await page.locator('button[type="submit"]').click();

    await page.waitForURL(/\/admin/, { timeout: 20_000 });
    await page.waitForLoadState("networkidle");

    // Verificar que /rest/v1/stores respondió 200 (nunca 300/PGRST201 ni 5xx)
    await expect
      .poll(() => storesStatuses.includes(200), {
        timeout: 15_000,
        message: `Respuestas /rest/v1/stores: ${storesStatuses.join(", ")}`,
      })
      .toBe(true);
    expect(storesStatuses.every((s) => s >= 200 && s < 300)).toBe(true);

    // 2. Recorrer las 4 pantallas críticas en modo solo lectura (sin guardar nada)
    const adminRoutes = [
      { path: "/admin/dashboard", label: "Inicio" },
      { path: "/admin/productos", label: "Productos" },
      { path: "/admin/configuracion", label: "Configuración" },
      { path: "/admin/plan", label: "Mi Plan" },
    ];

    for (const route of adminRoutes) {
      await page.goto(route.path, { waitUntil: "networkidle" });
      await expect(page.locator("#root")).toBeVisible();
      await expect(
        page.getByText(/Error de Conexión/i),
        `Se detectó "Error de Conexión" en ${route.label} (${route.path})`,
      ).toHaveCount(0);
    }

    expect(
      attemptedWrites,
      `El humo del panel intentó escribir en rest/v1 o storage/v1: ${attemptedWrites.join("; ")}`,
    ).toEqual([]);
    expect(badResponses, `Respuestas 4xx/5xx: ${badResponses.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Errores de consola: ${consoleErrors.join("; ")}`).toEqual([]);
    expect(pageErrors, `Excepciones de página: ${pageErrors.join("; ")}`).toEqual([]);
  });
});
