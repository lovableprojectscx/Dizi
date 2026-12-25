import { describe, expect, it } from "vitest";
import { buildLogoPalettes, extractLogoColorsFromPixels } from "../logo-colors";
import { isAllowedLogoSource, readLogoImageColors } from "../logo-image-reader";
import { contraste, hexARgb } from "../pdf-catalogo/color";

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

function maxChannel(hex: string): number {
  const [r, g, b] = hexARgb(hex);
  return Math.max(r, g, b);
}

describe("F77 Parte 1 — Motor de extracción de colores (logo-colors.ts)", () => {
  it("Smart: azul (#0771f3) sobre degradado casi negro (#031032) devuelve azul vivo y nunca casi negro", () => {
    const w = 100;
    const h = 100;
    // Fondo degradado muy oscuro (#031032 a #0a1c42)
    const buf = createCanvasBuffer(w, h, [3, 16, 50, 255]);
    paintRect(buf, w, h, 0, 50, 100, 100, [10, 28, 66, 255]);
    // Isotipo azul vivo #0771f3 (12% del área)
    paintRect(buf, w, h, 25, 25, 60, 60, [7, 113, 243, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors.length).toBeGreaterThanOrEqual(1);
    expect(colorDist(res.colors[0].hex, "#0771f3")).toBeLessThan(20);
    for (const c of res.colors) {
      expect(maxChannel(c.hex)).toBeGreaterThanOrEqual(60);
    }
  });

  it("Celulares Liquidación: morado (#9431f5) sobre degradado casi negro (#140631) devuelve morado vivo", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [20, 6, 49, 255]);
    paintRect(buf, w, h, 20, 20, 55, 55, [148, 49, 245, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(colorDist(res.colors[0].hex, "#9431f5")).toBeLessThan(20);
    for (const c of res.colors) {
      expect(maxChannel(c.hex)).toBeGreaterThanOrEqual(60);
    }
  });

  it("Capítulo Uno: vino (#740f1c) sobre fondo crema (#f0e5d6) devuelve solo el vino y nunca el fondo crema", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [240, 229, 214, 255]); // #f0e5d6 crema
    paintRect(buf, w, h, 30, 30, 65, 65, [116, 15, 28, 255]); // #740f1c vino

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors).toHaveLength(1);
    expect(colorDist(res.colors[0].hex, "#740f1c")).toBeLessThan(20);
    expect(colorDist(res.colors[0].hex, "#f0e5d6")).toBeGreaterThan(150);
  });

  it("E1 Giosathi: dorado (#d9a817) sobre negro devuelve dorado exacto", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [12, 12, 12, 255]);
    paintRect(buf, w, h, 30, 30, 60, 60, [217, 168, 23, 255]); // #d9a817

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors[0].hex).toBe("#d9a817");
  });

  it("Annaisha: rosado (#d877a4) sobre blanco devuelve rosado", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [255, 255, 255, 255]);
    paintRect(buf, w, h, 25, 25, 65, 65, [216, 119, 164, 255]); // #d877a4

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors[0].hex).toBe("#d877a4");
  });

  it("Madiora: dorado arena (#b0946f) sobre fondo crema (#f3ead6) devuelve solo el dorado arena, nunca el crema", () => {
    const w = 100;
    const h = 100;
    const buf = createCanvasBuffer(w, h, [243, 234, 214, 255]); // #f3ead6 crema
    paintRect(buf, w, h, 30, 30, 65, 65, [176, 148, 111, 255]); // #b0946f (M=176, m=111, d=65, d/M=0.37)

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors).toHaveLength(1);
    expect(res.colors[0].hex).toBe("#b0946f");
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
  });

  it("E3 Fondo transparente: ignora píxeles con alfa < 128", () => {
    const w = 80;
    const h = 80;
    // Fondo verde chillón pero completamente transparente (a = 0)
    const buf = createCanvasBuffer(w, h, [0, 255, 0, 0]);
    // Isotipo naranja Shuoko #fc6e06 opaco
    paintRect(buf, w, h, 20, 20, 60, 60, [252, 110, 6, 255]);

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.isMonochrome).toBe(false);
    expect(res.colors).toHaveLength(1);
    expect(res.colors[0].hex).toBe("#fc6e06");
  });

  it("Logo con 3 colores distintos devuelve hasta 3 colores ordenados por puntaje", () => {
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

  it("Detecta aviso photo_or_busy en imagen tipo foto multicolor sin bloquear", () => {
    const w = 64;
    const h = 64;
    const buf = new Uint8ClampedArray(w * h * 4);
    // 24 bloques de colores distintos saturados (foto muy variada)
    const palette: [number, number, number][] = [];
    for (let r = 64; r <= 240; r += 58) {
      for (let g = 32; g <= 240; g += 68) {
        for (let b = 16; b <= 240; b += 74) {
          if (Math.max(r, g, b) - Math.min(r, g, b) >= 60) {
            palette.push([r, g, b]);
          }
        }
      }
    }
    const blockCount = Math.min(25, palette.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const bx = Math.floor((x / w) * 5);
        const by = Math.floor((y / h) * 5);
        const [r, g, b] = palette[(by * 5 + bx) % blockCount];
        const idx = (y * w + x) * 4;
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = 255;
      }
    }

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.warningKind).toBe("photo_or_busy");
    expect(res.colors.length).toBeGreaterThan(0); // nunca bloquea
  });

  it("Detecta aviso qr_like en imagen tipo código QR sin bloquear", () => {
    const w = 64;
    const h = 64;
    const buf = createCanvasBuffer(w, h, [255, 255, 255, 255]);
    // Patrón de celdas alternas tipo QR en turquesa #0d7490
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cell = ((x >> 1) + (y >> 1) + ((x * y) % 3)) % 2 === 0;
        if (cell) {
          const idx = (y * w + x) * 4;
          buf[idx] = 13;
          buf[idx + 1] = 116;
          buf[idx + 2] = 144;
          buf[idx + 3] = 255;
        }
      }
    }

    const res = extractLogoColorsFromPixels(buf, w, h);
    expect(res.warningKind).toBe("qr_like");
    expect(res.colors.length).toBeGreaterThan(0); // nunca bloquea
  });

  it("Casos borde: imagen 1x1 píxel y buffer vacío nunca fallan", () => {
    const onePx = new Uint8ClampedArray([217, 168, 23, 255]);
    const res1 = extractLogoColorsFromPixels(onePx, 1, 1);
    expect(res1.isMonochrome).toBe(false);
    expect(res1.colors[0].hex).toBe("#d9a817");

    const empty = extractLogoColorsFromPixels(new Uint8ClampedArray(0), 0, 0);
    expect(empty).toEqual({ colors: [], isMonochrome: true, warningKind: "none" });
  });

  it("buildLogoPalettes: devuelve Claro, Suave y Oscuro; marca recomendada por mayor contraste (empate < 1 → Claro)", () => {
    // Dorado Giosathi (#d9a817): contraste sobre tarjeta clara ~2.0, sobre tarjeta oscura ~8.4 → recomienda Oscuro
    const giosathi = buildLogoPalettes("#d9a817", { niche: "calzado" });
    expect(giosathi.isMonochrome).toBe(false);
    expect(giosathi.options).toHaveLength(3);
    expect(giosathi.options.find((o) => o.recommended)?.id).toBe("oscuro");
    expect(giosathi.nichePalettes).toEqual([]);

    // Vino Capítulo Uno (#740f1c): contraste sobre tarjeta clara ~9.9, sobre oscura ~1.5 → recomienda Claro
    const vino = buildLogoPalettes("#740f1c", { niche: "ropa" });
    expect(vino.options.find((o) => o.recommended)?.id).toBe("claro");

    // Color medio con diferencia < 1 punto entre Claro y Oscuro → desempata hacia Claro
    const medio = buildLogoPalettes("#6d59d8", { niche: "general" });
    const claroC = contraste("#6d59d8", "#f8fafc");
    const oscuroC = contraste("#6d59d8", "#17171c");
    if (Math.abs(oscuroC - claroC) < 1) {
      expect(medio.options.find((o) => o.recommended)?.id).toBe("claro");
    }

    // Sin color: opciones en blanco y negro + 3 paletas del rubro
    const mono = buildLogoPalettes(null, { niche: "comida" });
    expect(mono.isMonochrome).toBe(true);
    expect(mono.options).toHaveLength(3);
    expect(mono.options[0].recommended).toBe(true);
    expect(mono.nichePalettes).toHaveLength(3);
  });

  it("E7 logo-image-reader: valida orígenes permitidos y ante origen inválido devuelve null sin lanzar", async () => {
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
    expect(res).toBeNull();
  });
});
