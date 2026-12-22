import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test.use({ serviceWorkers: "block" });

const SUPA_HOST = "zkqzdwxjthjdjchimmds.supabase.co";
const STORE_ID = "00000000-0000-4000-8000-00000000f73a";
const USER_ID = "00000000-0000-4000-8000-00000000f73b";
const CAPTURAS_DIR = process.env.F73A_CAPTURAS_DIR || "";
const DEMO_IMG_DIR = path.resolve(process.cwd(), "public/images/demos/boutique-demo");

const DEMO_FILES = [
  "prod_01_polera_crop_jogger_amarillo.webp",
  "prod_02_abrigo_celeste_largo.webp",
  "prod_03_vestido_envolvente_floral.webp",
  "prod_04_vestido_midi_rojo_floral.webp",
];

const DEMO_BUFFERS = DEMO_FILES.map((name) => fs.readFileSync(path.join(DEMO_IMG_DIR, name)));
const DEMO_PATHS = DEMO_FILES.map((name) => `/images/demos/boutique-demo/${name}`);

const DESIGNS_10 = [
  "grid",
  "vitrina",
  "arch",
  "overlay",
  "diagonal",
  "bite",
  "nature",
  "bloom_general",
  "perfil",
  "editorial",
];

const RUBROS_12 = [
  "floreria",
  "ropa",
  "calzado",
  "bisuteria",
  "belleza",
  "hogar",
  "comida",
  "pasteleria",
  "tech",
  "regalos",
  "servicios",
  "general",
];

function demoPhotoFile(idx: number) {
  return {
    name: DEMO_FILES[idx % DEMO_FILES.length],
    mimeType: "image/webp",
    buffer: DEMO_BUFFERS[idx % DEMO_BUFFERS.length],
  };
}

function makeSession() {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: USER_ID,
      email: "zz-audit-remate@testdizi.com",
      exp: 9999999999,
      app_metadata: { role: "store_owner" },
    }),
  ).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: `${header}.${payload}.mock-sig`,
    refresh_token: "mock-refresh",
    expires_in: 36000,
    expires_at: now + 36000,
    token_type: "bearer",
    user: {
      id: USER_ID,
      aud: "authenticated",
      role: "authenticated",
      email: "zz-audit-remate@testdizi.com",
      app_metadata: { role: "store_owner" },
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

async function saveShot(page: Page, name: string) {
  if (!CAPTURAS_DIR) return;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS_DIR, name) });
}

async function makeCollagePng(
  page: Page,
  tiles: Array<{ label: string; buf: Buffer }>,
  cols: number,
  outFile: string,
) {
  if (!CAPTURAS_DIR) return;
  fs.mkdirSync(CAPTURAS_DIR, { recursive: true });
  const encoded = tiles.map((t) => ({ label: t.label, dataUrl: `data:image/png;base64,${t.buf.toString("base64")}` }));
  const dataUrl = await page.evaluate(
    async ({ items, cols }) => {
      const imgs = await Promise.all(
        items.map(
          (it) =>
            new Promise<{ label: string; img: HTMLImageElement }>((resolve, reject) => {
              const img = new Image();
              img.onload = () => resolve({ label: it.label, img });
              img.onerror = reject;
              img.src = it.dataUrl;
            }),
        ),
      );
      const cellW = 360;
      const cellH = imgs[0]?.img.naturalHeight
        ? Math.round((imgs[0].img.naturalHeight / imgs[0].img.naturalWidth) * cellW)
        : 300;
      const labelH = 34;
      const pad = 12;
      const rows = Math.ceil(imgs.length / cols);
      const canvas = document.createElement("canvas");
      canvas.width = cols * (cellW + pad) + pad;
      canvas.height = rows * (cellH + labelH + pad) + pad;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      imgs.forEach(({ label, img }, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = pad + col * (cellW + pad);
        const y = pad + row * (cellH + labelH + pad);
        ctx.fillStyle = "#1e1b4b";
        ctx.fillRect(x, y, cellW, labelH);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 16px sans-serif";
        ctx.fillText(label, x + 10, y + 23);
        ctx.drawImage(img, x, y + labelH, cellW, cellH);
      });
      return canvas.toDataURL("image/png");
    },
    { items: encoded, cols },
  );
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, "");
  fs.writeFileSync(path.join(CAPTURAS_DIR, outFile), Buffer.from(b64, "base64"));
}

async function mountMocks(page: Page, options?: { existingCount?: number; model?: string }) {
  const session = makeSession();
  const existingCount = options?.existingCount ?? 0;
  const products = Array.from({ length: existingCount }, (_, idx) => ({
    id: `prod-existing-${idx + 1}`,
    store_id: STORE_ID,
    category_id: "cat-1",
    name: `Prenda ${idx + 1}`,
    price: 79 + idx * 10,
    is_on_sale: false,
    image: DEMO_PATHS[idx % DEMO_PATHS.length],
    thumbnail: DEMO_PATHS[idx % DEMO_PATHS.length],
    visible: true,
    is_sample: false,
    sort_order: idx,
    variations: [],
    wholesale_tiers: [],
    version: 1,
  }));

  const dbStore: any = {
    id: STORE_ID,
    slug: "luna-boutique-remate",
    name: "Luna Boutique",
    phone: "999888777",
    country_code: "51",
    country_iso: "PE",
    logo: null,
    plan: "pro",
    plan_expires_at: "2026-12-29T00:00:00.000Z",
    subscription_status: "trial",
    model: options?.model ?? "vitrina",
    niche: "ropa",
    brand_color: "#C2410C",
    bg_color: "#ffffff",
    text_color: "#1e293b",
    card_bg: "#f8fafc",
    accent_color: "#ffedd5",
    is_dark: false,
    catalog_typography: "sans",
    card_style: "standard",
    active: true,
    is_published: true,
    owner_id: USER_ID,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    categories: [{ id: "cat-1", store_id: STORE_ID, name: "Novedades", sort_order: 0 }],
    products,
  };

  await page.addInitScript(({ s }) => {
    localStorage.setItem("sb-zkqzdwxjthjdjchimmds-auth-token", JSON.stringify(s));
    localStorage.removeItem("dizi-catalogos-v2");
  }, { s: session });

  await page.route("**/api/time", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ now: Date.now() }) }),
  );
  // También simular proxy CDN de imágenes si el navegador intenta optimizar la URL pública
  await page.route("https://wsrv.nl/**", (r) =>
    r.fulfill({ status: 200, contentType: "image/webp", body: DEMO_BUFFERS[0] }),
  );
  await page.route("https://images.weserv.nl/**", (r) =>
    r.fulfill({ status: 200, contentType: "image/webp", body: DEMO_BUFFERS[0] }),
  );
  await page.route(`https://${SUPA_HOST}/**`, async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    if (url.includes("/auth/v1/user")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
    }
    if (url.includes("/auth/v1/token")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
    }
    // Remate #4: GET de imagen pública (Storage y CDN render) devuelve bytes reales .webp
    if (url.includes("/storage/v1/object/public/") || url.includes("/storage/v1/render/image/")) {
      return route.fulfill({
        status: 200,
        contentType: "image/webp",
        body: DEMO_BUFFERS[0],
      });
    }
    if (url.includes("/storage/v1/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ Key: "images/mock/prod_01.webp" }),
      });
    }
    if (url.includes("/rest/v1/app_config")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { key: "pausa_activa", value: "false" },
          { key: "semilla_fin", value: "2026-12-25" },
        ]),
      });
    }
    if (url.includes("/rest/v1/stores")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([dbStore]) });
    }
    if (url.includes("/rest/v1/products")) {
      if (method === "POST" || method === "PATCH") {
        const body = req.postDataJSON();
        const saved = Array.isArray(body) ? body[0] : body;
        const normalized = {
          ...saved,
          id: saved?.id || `prod-new-${dbStore.products.length + 1}`,
          store_id: STORE_ID,
          image: saved?.image || DEMO_PATHS[dbStore.products.length % DEMO_PATHS.length],
          thumbnail: saved?.thumbnail || DEMO_PATHS[dbStore.products.length % DEMO_PATHS.length],
          version: 1,
        };
        dbStore.products.push(normalized);
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify([normalized]) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dbStore.products) });
    }
    if (url.includes("/rest/v1/rpc/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
}

async function waitForRealImages(page: Page, selector: string) {
  await expect(page.locator(`${selector} img`).first()).toBeVisible({ timeout: 15000 });
  await expect
    .poll(
      async () =>
        page.evaluate((sel) => {
          const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(`${sel} img`));
          if (imgs.length === 0) return "no-imgs";
          const hasSinFoto = imgs.some((img) => {
            const src = img.currentSrc || img.getAttribute("src") || "";
            return src.includes("sin-foto.svg") || src.includes("sin-foto");
          });
          if (hasSinFoto) return "sin-foto-src";
          return imgs.every((img) => img.complete && img.naturalWidth > 0) ? "ok" : "loading";
        }, selector),
      { timeout: 15000 },
    )
    .toBe("ok");
  await page.waitForTimeout(250);
  const sinFotoCount = await page.locator(selector).getByText("Sin foto").count();
  expect(sinFotoCount).toBe(0);
}

test.describe("F73-A Remate", () => {
  test("Remate #4: capturas de 1, 3 y 4 productos recién subidos con foto real (0 'Sin foto')", async ({ page }) => {
    for (const count of [1, 3, 4]) {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.evaluate(() => window.sessionStorage.clear()).catch(() => undefined);
      await mountMocks(page, { existingCount: count - 1 });
      await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
      await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(count - 1)]);
      await page.getByTestId("first-session-name-input").fill("Polera Amarilla");
      await page.getByTestId("first-session-price-input").fill("69");
      await page.getByTestId("first-session-save-next").click();
      await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
      await waitForRealImages(page, ".f73-progress-preview");
      await saveShot(page, `remate_mira_${count}_productos_360.png`);
    }
  });

  test("Remate #2 y #7: scroll real (scrollTop > 0), Atrás con 'Salir igual' y sin bucle en /register", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await mountMocks(page, { existingCount: 5 });

    // 1. Scroll real en "Mira cómo va quedando"
    await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(0)]);
    await page.getByTestId("first-session-name-input").fill("Polera Extra");
    await page.getByTestId("first-session-price-input").fill("89");
    await page.getByTestId("first-session-save-next").click();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
    await waitForRealImages(page, ".f73-progress-preview");

    const scroller = page.getByTestId("first-session-preview-scroll");
    const scrolled = await scroller.evaluate((el) => {
      el.scrollTop = 200;
      return el.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);

    // 2. Atrás con foto pendiente -> probar "Salir igual"
    await page.getByTestId("first-session-add-more").click();
    await expect(page.getByTestId("first-session-photo-flow")).toBeVisible();
    await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(1)]);
    await page.goBack();
    await expect(page.getByTestId("first-session-exit-dialog")).toBeVisible({ timeout: 5000 });
    await page.getByTestId("first-session-exit-leave").click();
    await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 5000 });

    // 3. Sin bucle en /register con marca just_created (replace: true + removeItem)
    await page.evaluate(() => {
      window.sessionStorage.setItem(
        "dizi_f73a_just_created_store",
        JSON.stringify({ id: "00000000-0000-4000-8000-00000000f73a", slug: "luna-boutique-remate" }),
      );
    });
    await page.goto("/register", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/admin\/productos\?bienvenida=1&modo=fotos/, { timeout: 15000 });
    const remainingKey = await page.evaluate(() => window.sessionStorage.getItem("dizi_f73a_just_created_store"));
    expect(remainingKey).toBeNull();
  });

  test("Remate #5: 10 diseños (incl. perfil y editorial) con 1 producto a 360×800 en lámina compuesta", async ({ page }) => {
    test.setTimeout(90000);
    const tiles: Array<{ label: string; buf: Buffer }> = [];
    for (const model of DESIGNS_10) {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.evaluate(() => window.sessionStorage.clear()).catch(() => undefined);
      await mountMocks(page, { existingCount: 0, model });
      await page.goto("/admin/productos?bienvenida=1&modo=fotos", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("first-session-photo-flow")).toBeVisible({ timeout: 20000 });
      await page.getByTestId("first-session-file-input").setInputFiles([demoPhotoFile(0)]);
      await page.getByTestId("first-session-name-input").fill("Polera Amarilla");
      await page.getByTestId("first-session-price-input").fill("69");
      await page.getByTestId("first-session-save-next").click();
      await expect(page.getByTestId("first-session-progress")).toBeVisible({ timeout: 15000 });
      await waitForRealImages(page, ".f73-progress-preview");
      const frame = page.getByTestId("first-session-progress");
      tiles.push({ label: model, buf: await frame.screenshot() });
    }
    await makeCollagePng(page, tiles, 5, "ultimo_10_disenos_360.png");
  });

  test("Remate #1 y #6: 12 rubros en LivePreview compacto a 360 y 412 px (con fotos visibles en todos)", async ({ page }) => {
    test.setTimeout(90000);
    const RUBRO_LABELS: Array<[string, RegExp]> = [
      ["floreria", /florer[ií]a/i],
      ["ropa", /ropa y moda/i],
      ["calzado", /calzado/i],
      ["bisuteria", /accesorios/i],
      ["belleza", /belleza/i],
      ["hogar", /hogar/i],
      ["comida", /comida/i],
      ["pasteleria", /postres|pasteler/i],
      ["tech", /tecnolog|tech/i],
      ["regalos", /regalos/i],
      ["servicios", /servicios/i],
      ["general", /otro|general/i],
    ];

    for (const width of [360, 390, 412, 430]) {
      const tiles: Array<{ label: string; buf: Buffer }> = [];
      await page.setViewportSize({ width, height: 800 });
      await mountMocks(page, { existingCount: 0 });
      await page.goto("/register", { waitUntil: "domcontentloaded" });
      await page.getByLabel(/nombre de tu negocio/i).fill("Mi Tienda");
      await page.getByRole("button", { name: "Continuar" }).click();

      for (const [id, pattern] of RUBRO_LABELS) {
        const heading = page.getByRole("heading", { name: /qu[eé].*vendes/i });
        if ((await heading.count()) === 0) {
          await page.getByRole("button", { name: /atr[aá]s|volver/i }).first().click();
        }
        await page.getByRole("radio", { name: pattern }).first().click();
        const preview = page.getByTestId("live-preview-compact");
        await expect(preview).toBeVisible({ timeout: 10000 });
        await page.waitForTimeout(250);
        // Verificar que la primera foto se ve >= 60 px dentro de la caja
        const visibleImgHeight = await preview.evaluate((box) => {
          const boxRect = box.getBoundingClientRect();
          const imgs = Array.from(box.querySelectorAll<HTMLImageElement>("img"));
          let maxVis = 0;
          for (const img of imgs) {
            const r = img.getBoundingClientRect();
            const vis = Math.max(0, Math.min(r.bottom, boxRect.bottom) - Math.max(r.top, boxRect.top));
            if (vis > maxVis) maxVis = vis;
          }
          return maxVis;
        });
        expect(visibleImgHeight, `${id} @ ${width}px`).toBeGreaterThanOrEqual(60);
        if (width === 360 || width === 412) {
          tiles.push({ label: `${id} (${width}px)`, buf: await preview.screenshot() });
        }
      }
      if (width === 360 || width === 412) {
        await makeCollagePng(page, tiles, 3, `ultimo_12_rubros_${width}.png`);
      }
    }
  });
});
