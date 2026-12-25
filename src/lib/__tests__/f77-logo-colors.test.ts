import { describe, expect, it } from "vitest";
import {
  buildLogoPalettes,
  buildLogoThemePatch,
  extractLogoColorsFromPixels,
} from "../logo-colors";
import { isAllowedLogoSource, readLogoImageColors } from "../logo-image-reader";
import { hexARgb } from "../pdf-catalogo/color";

function createCanvasBuffer(
  width: number,
  height: number,
  fill: [number, number, number, number],
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    buf[i * 4] = fill[0];
    buf[i * 4 + 1] = fill[1];
    buf[i * 4 + 2] = fill[2];
    buf[i * 4 + 3] = fill[3];
  }
  return buf;
}

function paintRect(
  buf: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgba: [number, number, number, number],
) {
  for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = rgba[0];
      buf[idx + 1] = rgba[1];
      buf[idx + 2] = rgba[2];
      buf[idx + 3] = rgba[3];
    }
  }
}

function colorDist(a: string, b: string): number {
  const [r1, g1, b1] = hexARgb(a);
  const [r2, g2, b2] = hexARgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

function hexToHue(hex: string): number {
  const [r, g, b] = hexARgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  const deg = h * 60;
  return deg < 0 ? deg + 360 : deg;
}

function hueDiff(a: string, b: string): number {
  const diff = Math.abs(hexToHue(a) - hexToHue(b)) % 360;
  return diff > 180 ? 360 - diff : diff;
}

describe("F77 Parte 1 Remate 2 — Motor de extracción de colores (logo-colors.ts)", () => {
  it("Item 1: reconoce todos los pasteles y tonos oscuros exigidos con tono correcto (<= 28°)", () => {
    const requiredColors = [
      "#f8c8d8",
      "#f7c5cc",
      "#f9d5e5",
      "#d8c8f0",
      "#e6d5f5",
      "#c8f0dc",
      "#c1f0dc",
      "#1a2344",
      "#3b2417",
      "#0f3a2a",
      "#4a0f1c",
    ];

    for (const hex of requiredColors) {
      const [r, g, b] = hexARgb(hex);
      const w = 80;
      const h = 80;
      const buf = createCanvasBuffer(w, h, [255, 255, 255, 255]);
      paintRect(buf, w, h, 20, 20, 60, 60, [r, g, b, 255]);

      const res = extractLogoColorsFromPixels(buf, w, h);
      expect(res.isMonochrome, `${hex} no debe ser monocromo`).toBe(false);
      expect(res.colors.length, `${hex} debe devolver al menos 1 color`).toBeGreaterThanOrEqual(1);
      expect(hueDiff(res.colors[0].hex, hex), `${hex} debe conservar tono <= 28°`).toBeLessThanOrEqual(
        28,
      );
      expect(colorDist(res.colors[0].hex, hex)).toBeLessThan(15);
    }
  });

  it("Item 2: el color principal gana al adorno y el adorno queda segundo", () => {
    // Marino 35% + Naranja 5% → gana marino, naranja queda 2º
    {
      const w = 100;
      const h = 100;
      const buf = createCanvasBuffer(w, h, [255, 255, 255, 255]);
      // 3500 px marino (#1a365d)
      paintRect(buf, w, h, 10, 10, 80, 60, [26, 54, 93, 255]);
      // 500 px naranja (#f97316)
      paintRect(buf, w, h, 10, 70, 60, 80, [249, 115, 22, 255]);

      const res = extractLogoColorsFromPixels(buf, w, h);
      expect(res.isMonochrome).toBe(false);
      expect(res.colors.length).toBeGreaterThanOrEqual(2);
      expect(hueDiff(res.colors[0].hex, "#1a365d")).toBeLessThanOrEqual(28);
      expect(hueDiff(res.colors[1].hex, "#f97316")).toBeLessThanOrEqual(28);
    }

    // Verde 17% + Amarillo 6.6% → gana verde, amarillo queda 2º
    {
      const w = 100;
      const h = 100;
      const buf = createCanvasBuffer(w, h, [255, 255, 255, 255]);
      // 1700 px verde oscuro (#074e35)
      paintRect(buf, w, h, 10, 10, 44, 60, [7, 78, 53, 255]);
      // 660 px amarillo vivo (#fbb02a)
      paintRect(buf, w, h, 50, 10, 80, 32, [251, 176, 42, 255]);

      const res = extractLogoColorsFromPixels(buf, w, h);
      expect(res.isMonochrome).toBe(false);
      expect(res.colors.length).toBeGreaterThanOrEqual(2);
      expect(hueDiff(res.colors[0].hex, "#074e35")).toBeLessThanOrEqual(28);
      expect(hueDiff(res.colors[1].hex, "#fbb02a")).toBeLessThanOrEqual(28);
    }
  });

  it("Item 3: fondo crema/beige que toca bordes no le gana a un color vivo (Adornia), pero pastel completo sí cuenta (Milance)", () => {
    // Caso Adornia: fondo beige (#edd1b7) tocando todos los bordes + magenta (#c82d64) al centro
    {
      const w = 100;
      const h = 100;
      const buf = createCanvasBuffer(w, h, [237, 209, 183, 255]); // #edd1b7 beige en bordes
      paintRect(buf, w, h, 32, 32, 68, 68, [200, 45, 100, 255]); // #c82d64 magenta (13%)

      const res = extractLogoColorsFromPixels(buf, w, h);
      expect(res.isMonochrome).toBe(false);
      expect(res.colors).toHaveLength(1);
      expect(hueDiff(res.colors[0].hex, "#c82d64")).toBeLessThanOrEqual(28);
    }

    // Caso Milance: todo el logo es pastel amarillo (#faf8bb) con letras negras (#18181b)
    {
      const w = 100;
      const h = 100;
      const buf = createCanvasBuffer(w, h, [250, 248, 187, 255]); // #faf8bb pastel
      paintRect(buf, w, h, 20, 40, 80, 58, [24, 24, 27, 255]); // letras negras

      const res = extractLogoColorsFromPixels(buf, w, h);
      expect(res.isMonochrome).toBe(false);
      expect(res.colors).toHaveLength(1);
      expect(hueDiff(res.colors[0].hex, "#faf8bb")).toBeLessThanOrEqual(28);
    }
  });

  it("Smart: azul (#0771f3) sobre degradado casi negro (#031032) devuelve azul vivo", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [3, 16, 50, 255]);
    paintRect(buf, w, h, 0, 50, 100, 100, [10, 28, 66, 255]);
    paintRect(buf, w, h, 25, 25, 60, 60, [7, 113, 243, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors.length).toBeGreaterThanOrEqual(1);
    expect(colorDist(res.colors[0].hex, "#0771f3")).toBeLessThan(20);
  });

  it("Celulares Liquidación: morado (#9431f5) sobre degradado casi negro (#140631) devuelve morado vivo", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [20, 6, 49, 255]);
    paintRect(buf, w, h, 20, 20, 55, 55, [148, 49, 245, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(colorDist(res.colors[0].hex, "#9431f5")).toBeLessThan(20);
  });

  it("Capítulo Uno: vino (#740f1c) sobre fondo crema (#f0e5d6) devuelve solo el vino", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [240, 229, 214, 255]);
    paintRect(buf, w, h, 30, 30, 65, 65, [116, 15, 28, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors).toHaveLength(1);
    expect(colorDist(res.colors[0].hex, "#740f1c")).toBeLessThan(20);
  });

  it("E1 Giosathi: dorado (#d9a817) sobre negro devuelve dorado exacto", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [12, 12, 12, 255]);
    paintRect(buf, w, h, 30, 30, 60, 60, [217, 168, 23, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors[0].hex).toBe("#d9a817");
  });

  it("E2 Blanco y negro / grises: no inventa color (isMonochrome = true)", () => {
    const w = 80;
    const h = 80;
    const buf = createCanvasBuffer(w, h, [255, 255, 255, 255]);
    paintRect(buf, w, h, 10, 10, 40, 40, [15, 15, 15, 255]);
    paintRect(buf, w, h, 45, 45, 70, 70, [130, 130, 130, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(true);
    expect(res.colors).toEqual([]);
    expect("warningKind" in res).toBe(false);
  });

  it("E3 Fondo transparente: ignora píxeles con alfa < 128", () => {
    const w = 80;
    const h = 80;
    const buf = createCanvasBuffer(w, h, [0, 255, 0, 0]);
    paintRect(buf, w, h, 20, 20, 60, 60, [252, 110, 6, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors).toHaveLength(1);
    expect(res.colors[0].hex).toBe("#fc6e06");
  });

  it("Logo con 3+ colores distintos devuelve hasta 3 colores ordenados por puntaje", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [255, 255, 255, 255]);
    paintRect(buf, w, h, 5, 5, 45, 45, [217, 24, 24, 255]); // rojo dominante (1600 px)
    paintRect(buf, w, h, 50, 5, 80, 35, [7, 113, 243, 255]); // azul medio (900 px)
    paintRect(buf, w, h, 5, 55, 30, 80, [16, 163, 74, 255]); // verde tercero (625 px)
    paintRect(buf, w, h, 60, 60, 75, 75, [217, 168, 23, 255]); // cuarto más chico (225 px)

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors).toHaveLength(3);
    expect(colorDist(res.colors[0].hex, "#d91818")).toBeLessThan(15);
    expect(colorDist(res.colors[1].hex, "#0771f3")).toBeLessThan(15);
    expect(colorDist(res.colors[2].hex, "#10a34a")).toBeLessThan(15);
  });

  it("Casos borde: imagen 1x1 píxel y buffer vacío nunca fallan", () => {
    const onePx = new Uint8ClampedArray([217, 168, 23, 255]);
    const res1 = extractLogoColorsFromPixels(onePx, 1, 1);
    expect(res1.isMonochrome).toBe(false);
    expect(res1.colors[0].hex).toBe("#d9a817");

    const empty = extractLogoColorsFromPixels(new Uint8ClampedArray(0), 0, 0);
    expect(empty).toEqual({ colors: [], isMonochrome: true });
  });

  it("buildLogoPalettes: devuelve Claro, Suave y Oscuro sin campo recommended", () => {
    const giosathi = buildLogoPalettes("#d9a817", { niche: "calzado" });
    expect(giosathi.isMonochrome).toBe(false);
    expect(giosathi.options.map((o) => o.id)).toEqual(["claro", "suave", "oscuro"]);
    for (const opt of giosathi.options) {
      expect("recommended" in opt).toBe(false);
    }
    expect(giosathi.nichePalettes).toEqual([]);

    const mono = buildLogoPalettes(null, { niche: "comida" });
    expect(mono.isMonochrome).toBe(true);
    expect(mono.options.map((o) => o.id)).toEqual(["claro", "suave", "oscuro"]);
    expect(mono.nichePalettes).toHaveLength(3);
  });

  it("Item 8: buildLogoThemePatch devuelve siempre los 7 campos completos para claro, suave y oscuro", () => {
    const claro = buildLogoThemePatch("#d9a817", "claro");
    expect(claro).toEqual({
      brandColor: "#d9a817",
      bgColor: "#ffffff",
      cardBg: "#f8fafc",
      textColor: "#18181b",
      accentColor: "#e2e8f0",
      isDark: false,
      autoContrast: true,
    });

    const suave = buildLogoThemePatch("#d9a817", "suave");
    expect(Object.keys(suave).sort()).toEqual([
      "accentColor",
      "autoContrast",
      "bgColor",
      "brandColor",
      "cardBg",
      "isDark",
      "textColor",
    ]);
    expect(suave.brandColor).toBe("#d9a817");
    expect(suave.cardBg).toBe("#ffffff");
    expect(suave.isDark).toBe(false);
    expect(suave.autoContrast).toBe(true);

    const oscuro = buildLogoThemePatch("#d9a817", "oscuro");
    expect(oscuro).toEqual({
      brandColor: "#d9a817",
      bgColor: "#0b0b0e",
      cardBg: "#17171c",
      textColor: "#f4f4f5",
      accentColor: "#27272a",
      isDark: true,
      autoContrast: true,
    });

    // Con monocromo (null) también devuelve los 7 campos completos
    const monoOscuro = buildLogoThemePatch(null, "oscuro");
    expect(monoOscuro).toEqual({
      brandColor: "#f4f4f5",
      bgColor: "#0b0b0e",
      cardBg: "#17171c",
      textColor: "#f4f4f5",
      accentColor: "#27272a",
      isDark: true,
      autoContrast: true,
    });
  });

  it("Item 7: logo-image-reader devuelve resultado explícito (nunca null) y valida orígenes permitidos", async () => {
    expect(isAllowedLogoSource("data:image/webp;base64,UklGR")).toBe(true);
    expect(isAllowedLogoSource("https://dizifotos.b-cdn.net/s_demo/logo.webp")).toBe(true);
    expect(
      isAllowedLogoSource(
        "https://zkqzdwxjthjdjchimmds.supabase.co/storage/v1/object/public/images/s_demo/logo.webp",
      ),
    ).toBe(true);
    expect(isAllowedLogoSource("https://evil.example.com/logo.png")).toBe(false);
    expect(isAllowedLogoSource("")).toBe(false);
    expect(isAllowedLogoSource(null)).toBe(false);

    const res = await readLogoImageColors("https://evil.example.com/logo.png");
    expect(res).not.toBeNull();
    expect(res.status).toBe("error");
    if (res.status === "error") {
      expect(["invalid_source", "unsupported_env"]).toContain(res.reason);
    }
  });
});
