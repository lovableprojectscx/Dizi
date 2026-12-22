import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import QRCode from "qrcode";
import sharp from "sharp";
import jsQR from "jsqr";
import { buildStoreUrl, withUtmSource } from "../category-link";
import { CelebrationSlide } from "@/components/register/CelebrationSlide";

async function decodeQrPngBuffer(pngBuffer: Buffer): Promise<string | null> {
  const { data, info } = await sharp(pngBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const result = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  return result?.data ?? null;
}

describe("F66 PR 3 — QR decodificable y enlaces WhatsApp en registro", () => {
  it("QR del catálogo con ?utm_source=qr se decodifica correctamente", async () => {
    const catalogQrUrl = withUtmSource(
      buildStoreUrl("sabor-criollo", { origin: "https://dizi.idenza.site" }),
      "qr",
    );
    const pngBuffer = await QRCode.toBuffer(catalogQrUrl, {
      width: 400,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    });

    const decoded = await decodeQrPngBuffer(pngBuffer);
    expect(decoded).toBe("https://dizi.idenza.site/t/sabor-criollo?utm_source=qr");
  });

  it("QR largo de producto (?p=<uuid>&utm_source=qr) sigue escaneando con el tamaño usado en assets.ts", async () => {
    const productUrl = buildStoreUrl("tienda-prueba-larga-f66", {
      p: "a1b2c3d4-e5f6-4789-abcd-0123456789ef",
      origin: "https://dizi.idenza.site",
    });
    const longProductQrUrl = withUtmSource(productUrl, "qr");

    const pngBuffer = await QRCode.toBuffer(longProductQrUrl, {
      width: 300,
      margin: 1,
      color: { dark: "#0F172A", light: "#FFFFFF" },
    });

    const decoded = await decodeQrPngBuffer(pngBuffer);
    expect(decoded).toBe(
      "https://dizi.idenza.site/t/tienda-prueba-larga-f66?p=a1b2c3d4-e5f6-4789-abcd-0123456789ef&utm_source=qr",
    );
  });

  it("CelebrationSlide ya no incluye enlace wa.me ni utm_source=whatsapp (RF-73.16/73.17a); withUtmSource etiqueta el compartido de 'Mira cómo va quedando'", () => {
    const html = renderToStaticMarkup(
      React.createElement(CelebrationSlide, {
        storeName: "Miel Andina",
        slug: "miel-andina",
        requestedPlan: null,
        isPreviewTestMode: false,
        onGoToFirstProduct: () => {},
      }),
    );

    expect(html).toContain("dizi.idenza.site/t/miel-andina");
    expect(html).not.toContain("https://wa.me/?text=");
    expect(html).not.toContain("utm_source=whatsapp");
    expect(html).not.toContain("utm_source%3Dwhatsapp");

    // El link que comparte "Mira cómo va quedando" sí usa withUtmSource(..., "whatsapp")
    const shareUrl = withUtmSource("https://dizi.idenza.site/t/miel-andina", "whatsapp");
    expect(shareUrl).toBe("https://dizi.idenza.site/t/miel-andina?utm_source=whatsapp");
  });
});
