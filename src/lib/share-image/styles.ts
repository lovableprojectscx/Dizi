/**
 * @file styles.ts
 * @description Renderizador en Canvas de los 4 estilos aprobados de imágenes para estados e historias (F46).
 * Estilos: 'etiqueta' | 'editorial' | 'marco-color' | 'oferta'.
 * Formatos: 'historia' (1080×1920) | 'cuadrada' (1080×1080).
 * Sin dependencias del DOM obligatorio (soporta contextos Canvas 2D reales y mocks de Node para Vitest).
 */

import type {
  ShareImageData,
  ShareImageFormat,
  ShareImageStyle,
  BoundingBox,
  ValidationResult,
} from "./types";
import { SHARE_IMAGE_SIZES } from "./types";
import { formatPrice } from "@/lib/whatsapp";

export interface DrawOptions {
  productImage?: any;
  productImages?: any[];
  storeLogoImage?: any;
  qrImage?: any;
  collectBoxes?: boolean;
}

export interface DrawResult {
  boxes: BoundingBox[];
  validation: ValidationResult;
}

/**
 * Carga y espera las fuentes tipográficas necesarias para el renderizado del canvas.
 * Garantiza que Playfair Display (serif editorial) y Plus Jakarta Sans estén disponibles
 * antes de medir y pintar textos.
 */
export async function ensureShareImageFontsLoaded(): Promise<void> {
  if (typeof document === "undefined") return;

  if (!document.querySelector('link[href*="Playfair+Display"]')) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800;900&family=Playfair+Display:ital,wght@0,600;0,700;0,800;0,900;1,600;1,700&display=swap";
    document.head.appendChild(link);
  }

  if (document.fonts && typeof document.fonts.load === "function") {
    try {
      await Promise.all([
        document.fonts.load("700 56px 'Plus Jakarta Sans'"),
        document.fonts.load("800 96px 'Plus Jakarta Sans'"),
        document.fonts.load("600 34px 'Plus Jakarta Sans'"),
        document.fonts.load("900 120px 'Plus Jakarta Sans'"),
        document.fonts.load("700 80px 'Playfair Display'"),
        document.fonts.load("italic 700 80px 'Playfair Display'"),
        document.fonts.load("700 56px 'Playfair Display'"),
        document.fonts.load("700 46px 'Playfair Display'"),
        document.fonts.load("700 32px 'Playfair Display'"),
        document.fonts.load("900 28px 'Playfair Display'"),
        document.fonts.ready,
      ]);
    } catch {
      // Continuar con fuentes del sistema si falla la red
    }
  }
}

/**
 * Formatea un número a moneda en soles peruanos.
 */
export function formatCurrency(amount: number): string {
  return `S/ ${amount.toFixed(2)}`;
}

/**
 * Obtiene el texto representativo del precio.
 * Si el precio es <= 0 o se definió como "A consultar", devuelve "A consultar" sin "S/".
 */
export function getPriceDisplay(data: ShareImageData): string {
  if (data.isConsultPrice || !data.price || data.price <= 0) {
    return "A consultar";
  }
  return formatCurrency(data.price);
}

/**
 * Calcula color de contraste (blanco o azul pizarra) según luminancia YIQ.
 */
export function getContrastColor(hexColor: string): string {
  let hex = (hexColor || "#0F172A").replace("#", "").trim();
  if (hex.length === 3) {
    hex = hex.split("").map((c) => c + c).join("");
  }
  if (hex.length !== 6) return "#FFFFFF";
  const r = parseInt(hex.substring(0, 2), 16) || 0;
  const g = parseInt(hex.substring(2, 4), 16) || 0;
  const b = parseInt(hex.substring(4, 6), 16) || 0;
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 150 ? "#0F172A" : "#FFFFFF";
}

/**
 * Traza un rectángulo con esquinas redondeadas en el contexto Canvas.
 */
export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: number | number[]
): void {
  const r = typeof radii === "number" ? [radii, radii, radii, radii] : radii;
  const r0 = r[0] || 0;
  const r1 = r[1] || 0;
  const r2 = r[2] || 0;
  const r3 = r[3] || 0;

  ctx.beginPath();
  ctx.moveTo(x + r0, y);
  ctx.lineTo(x + w - r1, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r1);
  ctx.lineTo(x + w, y + h - r2);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r2, y + h);
  ctx.lineTo(x + r3, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r3);
  ctx.lineTo(x, y + r0);
  ctx.quadraticCurveTo(x, y, x + r0, y);
  ctx.closePath();
}

/**
 * Calcula las coordenadas de ajuste `contain` para dibujar la foto completa sin deformar.
 */
export function getContainedBox(
  imgW: number,
  imgH: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): { x: number; y: number; width: number; height: number } {
  if (!imgW || !imgH) return { x: boxX, y: boxY, width: boxW, height: boxH };
  const imgRatio = imgW / imgH;
  const boxRatio = boxW / boxH;
  let drawW: number;
  let drawH: number;

  if (imgRatio > boxRatio) {
    drawW = boxW;
    drawH = boxW / imgRatio;
  } else {
    drawH = boxH;
    drawW = boxH * imgRatio;
  }

  return {
    x: Math.round(boxX + (boxW - drawW) / 2),
    y: Math.round(boxY + (boxH - drawH) / 2),
    width: Math.round(drawW),
    height: Math.round(drawH),
  };
}

function fitLineWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const ellipsis = "…";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text.trimEnd();
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}${ellipsis}`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1).trimEnd();
  }
  return `${trimmed}${ellipsis}`;
}

/**
 * Divide un texto en múltiples líneas respetando un ancho máximo.
 * Llena todas las líneas disponibles hasta `maxLines` y agrega "…" solo si no entra.
 */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number = 2
): string[] {
  if (maxLines <= 0) return [];
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let currentLine = "";
  let i = 0;

  while (i < words.length) {
    const word = words[i];
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      currentLine = testLine;
      i++;
      continue;
    }

    if (!currentLine) {
      if (lines.length === maxLines - 1) {
        lines.push(fitLineWithEllipsis(ctx, word, maxWidth));
        return lines;
      }
      lines.push(word);
      i++;
      continue;
    }

    if (lines.length === maxLines - 1) {
      lines.push(fitLineWithEllipsis(ctx, `${currentLine}…`, maxWidth));
      return lines;
    }

    lines.push(currentLine);
    currentLine = "";
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine);
  }

  return lines;
}

/**
 * Dibuja el sello oficial "Hecho con Dizi · dizicatalogo.com" en tiendas Semilla.
 */
export function drawSemillaBadgeSafe(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  boxes?: BoundingBox[]
): void {
  if (!data.showBranding) return;

  const text = data.brandingText || "Hecho con Dizi · dizicatalogo.com";
  const dims = SHARE_IMAGE_SIZES[format];
  const H = dims.height;
  const pillH = 46;
  const maxAllowedPillY = H - 24 - pillH; // Mínimo 24 px de margen abajo del lienzo

  // Posición nominal según formato
  let nominalPillY = format === "historia" ? 1577 : format === "post-ig" ? 1280 : 1010;

  // Si hay cajas de contenido previo, asegurar al menos 24 px de aire por debajo de ellas
  if (boxes && boxes.length > 0) {
    const contentBoxes = boxes.filter(
      (b) => b.id !== "photo" && b.id !== "tag" && b.id !== "priceInTag" && b.id !== "semillaBadge"
    );
    if (contentBoxes.length > 0) {
      const maxContentBottom = Math.max(...contentBoxes.map((b) => b.y + b.height));
      nominalPillY = Math.max(nominalPillY, maxContentBottom + 24);
    }
  }

  const pillY = Math.min(nominalPillY, maxAllowedPillY);
  const py = Math.round(pillY + pillH / 2);

  ctx.save();
  ctx.font = "800 28px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  const textW = ctx.measureText(text).width;
  const pillW = Math.round(textW + 48);
  const pillX = Math.round((1080 - pillW) / 2);

  ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
  roundRect(ctx, pillX, pillY, pillW, pillH, 23);
  ctx.fill();

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.stroke();

  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 540, py);
  ctx.restore();

  if (boxes) {
    boxes.push({
      id: "semillaBadge",
      x: pillX,
      y: pillY,
      width: pillW,
      height: pillH,
    });
  }
}

/**
 * Dibuja la cabecera flotante de la tienda (Logo + Nombre a ~34px).
 */
export function drawStoreHeader(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  dark: boolean = false,
  boxes?: BoundingBox[],
  logoImg?: any
): void {
  const headerY = format === "historia" ? 265 : 44;

  ctx.save();
  ctx.font = "700 36px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  const storeName = data.storeName;
  const textW = ctx.measureText(storeName).width;
  const pillW = Math.round(textW + 88);
  const pillH = 64;
  const pillX = 60;
  const pillY = Math.round(headerY - 8);

  ctx.fillStyle = dark ? "rgba(15, 23, 42, 0.85)" : "rgba(255, 255, 255, 0.95)";
  roundRect(ctx, pillX, pillY, pillW, pillH, 32);
  ctx.fill();

  ctx.lineWidth = 1;
  ctx.strokeStyle = dark ? "rgba(255, 255, 255, 0.15)" : "rgba(15, 23, 42, 0.08)";
  ctx.stroke();

  const iconX = pillX + 16;
  const iconY = pillY + 12;
  const iconSize = 40;

  if (logoImg && typeof ctx.drawImage === "function") {
    try {
      ctx.save();
      roundRect(ctx, iconX, iconY, iconSize, iconSize, 20);
      ctx.clip();
      ctx.drawImage(logoImg, iconX, iconY, iconSize, iconSize);
      ctx.restore();
    } catch {
      drawFallbackLogo(ctx, data, iconX, iconY, iconSize);
    }
  } else {
    drawFallbackLogo(ctx, data, iconX, iconY, iconSize);
  }

  ctx.fillStyle = dark ? "#FFFFFF" : "#0F172A";
  ctx.font = "700 36px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(storeName, pillX + 68, headerY + 24);
  ctx.restore();

  if (boxes) {
    boxes.push({
      id: "header",
      x: pillX,
      y: pillY,
      width: pillW,
      height: pillH,
    });
  }
}

function drawFallbackLogo(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  x: number,
  y: number,
  size: number
): void {
  ctx.fillStyle = data.primaryColor || "#0F172A";
  roundRect(ctx, x, y, size, size, 18);
  ctx.fill();

  ctx.fillStyle = getContrastColor(data.primaryColor || "#0F172A");
  ctx.font = "700 20px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const initial = (data.storeName || "D").charAt(0).toUpperCase();
  ctx.fillText(initial, x + size / 2, y + size / 2);
}

/**
 * Dibuja una etiqueta promocional corta opcional (ej. "PROMO NAVIDAD") sin colisionar con la cabecera.
 */
function drawPromoBadge(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  boxes: BoundingBox[],
  opts: {
    inverted?: boolean;
    y?: number;
    fallbackInPhoto?: { x: number; y: number };
    forceCorner?: { x: number; y: number };
  } = {}
): void {
  const rawBadge = (data.promoBadgeText || "").trim();
  if (!rawBadge) return;
  const label = rawBadge.slice(0, 24).toUpperCase();

  ctx.save();
  ctx.font = "800 24px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  const textW = ctx.measureText(label).width;
  const badgeW = Math.min(440, Math.round(textW + 40));
  const badgeH = 48;

  let badgeX = 1080 - 48 - badgeW;
  let badgeY = opts.y ?? (format === "historia" ? 261 : 40);

  if (opts.forceCorner) {
    badgeX = opts.forceCorner.x;
    badgeY = opts.forceCorner.y;
  } else {
    const headerBox = boxes.find((b) => b.id === "header");
    if (headerBox && headerBox.x + headerBox.width + 16 > badgeX && opts.fallbackInPhoto) {
      badgeX = opts.fallbackInPhoto.x;
      badgeY = opts.fallbackInPhoto.y;
    }
  }

  const fillColor = opts.inverted ? "#FEF3C7" : data.primaryColor || "#B91C1C";
  const textColor = opts.inverted ? "#7F1D1D" : getContrastColor(fillColor);

  ctx.fillStyle = fillColor;
  roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 24);
  ctx.fill();

  ctx.lineWidth = 2;
  ctx.strokeStyle = opts.inverted ? "rgba(255, 255, 255, 0.85)" : "rgba(255, 255, 255, 0.35)";
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, badgeX + badgeW / 2, badgeY + badgeH / 2, badgeW - 24);
  ctx.restore();

  boxes.push({
    id: "promoBadge",
    x: badgeX,
    y: badgeY,
    width: badgeW,
    height: badgeH,
  });
}

/**
 * Dibuja un acento decorativo sutil cuando la campaña es Navidad (no invade cajas de texto).
 */
function drawSeasonalAccent(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  darkBg: boolean = false
): void {
  if (data.seasonId !== "navidad") return;
  const dims = SHARE_IMAGE_SIZES[format];
  const W = dims.width;
  const H = dims.height;

  ctx.save();
  const dotColor = darkBg ? "rgba(254, 243, 199, 0.35)" : "rgba(185, 28, 28, 0.14)";
  const goldColor = darkBg ? "rgba(250, 204, 21, 0.38)" : "rgba(22, 101, 52, 0.16)";

  const stars = [
    { x: 48, y: format === "historia" ? 190 : 20, r: 6, color: goldColor },
    { x: W - 64, y: format === "historia" ? 210 : 24, r: 5, color: dotColor },
    { x: W - 96, y: format === "historia" ? 185 : 18, r: 4, color: goldColor },
    { x: 54, y: H - 36, r: 5, color: dotColor },
    { x: W - 54, y: H - 36, r: 5, color: goldColor },
  ];

  for (const s of stars) {
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 1. Estilo Etiqueta (`etiqueta`)
 * Foto a sangre o en vitrina y precio dentro de una etiqueta colgante dinámica.
 */
export function drawStyleEtiqueta(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  options: DrawOptions = {}
): BoundingBox[] {
  const boxes: BoundingBox[] = [];
  const W = 1080;
  const dims = SHARE_IMAGE_SIZES[format];
  const H = dims.height;
  const isStory = format === "historia";
  const isPostIg = format === "post-ig";
  const isConsult = Boolean(data.isConsultPrice || !data.price || data.price <= 0);

  // Fondo cálido sutil de vitrina
  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(0, 0, W, H);

  // Espacio inferior para sello en Semilla
  const brandingShift = data.showBranding ? (isStory ? 20 : isPostIg ? 30 : 60) : 0;

  // Escenario de la foto
  const stageX = isStory ? 40 : 36;
  const stageY = isStory ? 335 : 96;
  const stageW = isStory ? 1000 : 1008;
  const stageH = (isStory ? 940 : (isPostIg ? 920 : 710)) - brandingShift;

  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, stageX, stageY, stageW, stageH, 36);
  ctx.fill();

  const imgW = options.productImage?.naturalWidth || options.productImage?.width || 1000;
  const imgH = options.productImage?.naturalHeight || options.productImage?.height || 1000;
  const photoBox = getContainedBox(imgW, imgH, stageX + 12, stageY + 12, stageW - 24, stageH - 24);

  if (options.productImage && typeof ctx.drawImage === "function") {
    try {
      ctx.drawImage(options.productImage, photoBox.x, photoBox.y, photoBox.width, photoBox.height);
    } catch {
      // Dibujo en Vitest o fallback
    }
  }

  boxes.push({
    id: "photo",
    x: photoBox.x,
    y: photoBox.y,
    width: photoBox.width,
    height: photoBox.height,
  });

  // Cabecera de la tienda
  drawStoreHeader(ctx, data, format, false, boxes, options.storeLogoImage);
  drawSeasonalAccent(ctx, data, format, false);
  drawPromoBadge(ctx, data, format, boxes, {
    y: isStory ? 261 : 40,
    fallbackInPhoto: { x: stageX + 20, y: stageY + 20 },
  });

  // Etiqueta de precio colgante calculada dinámicamente
  ctx.save();
  const priceStr = getPriceDisplay(data);
  const priceFontPx = isConsult ? (isStory ? 76 : isPostIg ? 72 : 68) : (isStory ? 96 : isPostIg ? 90 : 88);
  ctx.font = `800 ${priceFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  const measuredPrice = ctx.measureText(priceStr).width;

  ctx.font = "700 32px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  const saleStr = !isConsult && data.isOnSale && data.discountPct ? `-${data.discountPct}% DCTO` : "";
  const measuredSale = saleStr ? ctx.measureText(saleStr).width : 0;

  const ojalSpace = 64;
  const rightPadding = 32;
  const maxContentW = Math.max(measuredPrice, measuredSale);
  const tagW = Math.max(300, Math.ceil(maxContentW + ojalSpace + rightPadding));
  const hasSale = !isConsult && Boolean(data.isOnSale);
  const tagH = hasSale ? (isStory ? 180 : 160) : (isStory ? 140 : 120);
  const tagX = Math.max(48, W - tagW - 48);
  // En cuadrada, post-ig e historia, la etiqueta se ubica en la esquina inferior del escenario para no tapar el producto
  const tagY = stageY + stageH - tagH - (isStory ? 20 : 12);

  // Cordón
  ctx.strokeStyle = "#94A3B8";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tagX + 32, tagY + tagH / 2);
  ctx.quadraticCurveTo(tagX + 16, tagY - 24, tagX - 10, tagY - 12);
  ctx.stroke();

  // Cuerpo de la etiqueta
  ctx.fillStyle = data.primaryColor || "#0F172A";
  roundRect(ctx, tagX, tagY, tagW, tagH, 24);
  ctx.fill();

  // Ojal
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(tagX + 32, tagY + tagH / 2, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#CBD5E1";
  ctx.stroke();

  const textColor = getContrastColor(data.primaryColor || "#0F172A");
  ctx.fillStyle = textColor;
  ctx.textAlign = "right";

  if (hasSale) {
    ctx.font = "700 28px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
    ctx.fillText(saleStr, tagX + tagW - rightPadding, tagY + (isStory ? 44 : 38));

    ctx.font = `800 ${isStory ? 88 : 80}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
    ctx.fillText(priceStr, tagX + tagW - rightPadding, tagY + (isStory ? 138 : 124));
  } else {
    ctx.font = `800 ${priceFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
    ctx.fillText(priceStr, tagX + tagW - rightPadding, tagY + (isStory ? (isConsult ? 92 : 102) : (isConsult ? 82 : 90)));
  }
  ctx.restore();

  boxes.push({
    id: "tag",
    x: tagX,
    y: tagY,
    width: tagW,
    height: tagH,
  });

  boxes.push({
    id: "priceInTag",
    x: tagX + tagW - rightPadding - maxContentW,
    y: tagY + 10,
    width: maxContentW,
    height: tagH - 20,
  });

  // Pie de producto y QR
  const footerY = (isStory ? 1300 : (isPostIg ? 1040 : 820)) - brandingShift;
  const footerH = isStory ? 260 : (isPostIg ? 240 : 216);
  const qrSize = 144;
  const qrX = W - qrSize - 60;
  const qrY = footerY + (isStory ? 20 : 14);

  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, 40, footerY, 1000, footerH, 28);
  ctx.fill();

  // QR
  drawQrBlock(ctx, qrX, qrY, qrSize, options.qrImage);
  boxes.push({ id: "qr", x: qrX, y: qrY, width: qrSize, height: qrSize });

  // Textos del footer
  ctx.fillStyle = "#0F172A";
  const titleFontPx = isStory ? 56 : (isPostIg ? 50 : 46);
  const titleLineHeight = isStory ? 64 : (isPostIg ? 56 : 50);
  const titleMaxW = qrX - 100;
  const titleStartY = footerY + (isStory ? 24 : 18);
  ctx.font = `700 ${titleFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const titleLines = wrapText(ctx, data.productName, titleMaxW, 2);
  const drawnLines = titleLines.length > 0 ? titleLines : [data.productName];
  drawnLines.forEach((line, idx) => {
    ctx.fillText(line, 76, titleStartY + idx * titleLineHeight);
  });
  const titleTotalH = drawnLines.length * titleLineHeight;

  boxes.push({
    id: "title",
    x: 76,
    y: titleStartY,
    width: titleMaxW,
    height: titleTotalH,
  });

  if (!isConsult && data.isOnSale && data.originalPrice) {
    ctx.font = "600 34px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#94A3B8";
    const origStr = `Antes ${formatCurrency(data.originalPrice)}`;
    const origY = titleStartY + titleTotalH + (isStory ? 10 : 8);
    ctx.fillText(origStr, 76, origY);

    const origW = ctx.measureText(origStr).width;
    ctx.strokeStyle = "#DC2626";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(76, origY + 19);
    ctx.lineTo(76 + origW, origY + 19);
    ctx.stroke();

    boxes.push({
      id: "origPrice",
      x: 76,
      y: origY,
      width: origW,
      height: 38,
    });
  }

  // Sello Semilla en zona segura
  drawSemillaBadgeSafe(ctx, data, format, boxes);

  return boxes;
}

/**
 * 2. Estilo Editorial (`editorial`)
 * Fondo de marca sofisticado con tipografía amplia y marco blanco elegante.
 */
export function drawStyleEditorial(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  options: DrawOptions = {}
): BoundingBox[] {
  const boxes: BoundingBox[] = [];
  const W = 1080;
  const dims = SHARE_IMAGE_SIZES[format];
  const H = dims.height;
  const isStory = format === "historia";
  const isPostIg = format === "post-ig";
  const isConsult = Boolean(data.isConsultPrice || !data.price || data.price <= 0);

  // Fondo marfil editorial elegante
  ctx.fillStyle = "#FAF8F5";
  ctx.fillRect(0, 0, W, H);

  // Fina línea de marco editorial
  ctx.strokeStyle = "rgba(15, 23, 42, 0.12)";
  ctx.lineWidth = 1.5;
  if (typeof ctx.strokeRect === "function") {
    ctx.strokeRect(28, 28, W - 56, H - 56);
  }

  // Cabecera aislada (Y = 268 en Historia, Y = 44 en Post-IG y Cuadrada)
  const headerY = isStory ? 268 : 44;
  ctx.save();
  ctx.fillStyle = "#0F172A";
  ctx.font = "900 28px 'Playfair Display', Georgia, serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(data.storeName.toUpperCase(), 48, headerY);
  ctx.restore();

  boxes.push({ id: "header", x: 48, y: headerY - 18, width: 400, height: 36 });
  drawSeasonalAccent(ctx, data, format, false);

  // Foto inmersiva
  const photoTop = headerY + 36;
  const photoBottom = isStory ? (data.showBranding ? 1200 : 1230) : (isPostIg ? 890 : 660);
  const photoH = photoBottom - photoTop;
  const photoW = W - 96;

  drawPromoBadge(ctx, data, format, boxes, {
    y: isStory ? 250 : 24,
    fallbackInPhoto: { x: 64, y: photoTop + 16 },
  });

  const imgW = options.productImage?.naturalWidth || options.productImage?.width || 1000;
  const imgH = options.productImage?.naturalHeight || options.productImage?.height || 1000;
  const photoBox = getContainedBox(imgW, imgH, 48, photoTop, photoW, photoH);

  // Sombra arquitectónica editorial en color de marca
  ctx.fillStyle = data.primaryColor || "#0F172A";
  ctx.fillRect(photoBox.x + 12, photoBox.y + 12, photoBox.width, photoBox.height);

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(photoBox.x, photoBox.y, photoBox.width, photoBox.height);

  if (options.productImage && typeof ctx.drawImage === "function") {
    try {
      ctx.drawImage(options.productImage, photoBox.x, photoBox.y, photoBox.width, photoBox.height);
    } catch {
      // Vitest fallback
    }
  }

  boxes.push({
    id: "photo",
    x: photoBox.x,
    y: photoBox.y,
    width: photoBox.width,
    height: photoBox.height,
  });

  drawPromoBadge(ctx, data, format, boxes, {
    forceCorner: { x: 62, y: photoTop + photoH - 48 - 18 },
  });

  // Línea divisoria
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(48, photoBottom + 16, W - 96, 2);

  // Pie editorial distribuido verticalmente
  const qrSize = 144;
  const qrX = W - 48 - qrSize;
  const qrY = photoBottom + 32;

  drawQrBlock(ctx, qrX, qrY, qrSize, options.qrImage);
  boxes.push({ id: "qr", x: qrX, y: qrY, width: qrSize, height: qrSize });

  // Nombre del producto en elegante serif Playfair Display
  const textMaxW = qrX - 48 - 32;
  const titleFontPx = isStory ? 56 : (isPostIg ? 50 : 46);
  const titleLineHeight = isStory ? 62 : (isPostIg ? 56 : 52);
  ctx.fillStyle = "#0F172A";
  ctx.font = `700 ${titleFontPx}px 'Playfair Display', Georgia, serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lines = wrapText(ctx, data.productName, textMaxW, 2);
  const titleStartY = photoBottom + 24;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 48, titleStartY + idx * titleLineHeight);
  });
  const titleTotalH = lines.length * titleLineHeight;

  boxes.push({
    id: "title",
    x: 48,
    y: titleStartY,
    width: textMaxW,
    height: titleTotalH,
  });

  // Precio anterior tachado si hay oferta (solo si no es A consultar)
  if (!isConsult && data.isOnSale && data.originalPrice) {
    ctx.fillStyle = "#1E293B"; // Slate 800: alto contraste sobre marfil #FAF8F5 (>12:1)
    ctx.font = "700 32px 'Playfair Display', Georgia, serif";
    ctx.textBaseline = "top";
    const origText = `Antes ${formatCurrency(data.originalPrice)}`;
    const origY = (isStory ? 1400 : (isPostIg ? 1038 : 798)) - (isStory && data.showBranding ? 30 : 0);
    ctx.fillText(origText, 48, origY);
    const ow = ctx.measureText(origText).width;
    ctx.strokeStyle = "#DC2626";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(48, origY + 16);
    ctx.lineTo(48 + ow, origY + 16);
    ctx.stroke();

    boxes.push({ id: "origPrice", x: 48, y: origY, width: ow, height: 34 });
  }

  // Precio final display en Playfair Display Italic
  const priceStr = getPriceDisplay(data);
  const priceFontPx = isConsult ? (isStory ? 84 : 76) : (isStory ? 104 : (isPostIg ? 100 : 96));
  const priceY = (isStory ? 1565 : (isPostIg ? 1220 : 965)) - (isStory && data.showBranding ? 30 : 0);
  ctx.fillStyle = data.primaryColor || "#0F172A";
  ctx.font = `italic 700 ${priceFontPx}px 'Playfair Display', Georgia, serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(priceStr, 48, priceY);

  const pw = ctx.measureText(priceStr).width;
  boxes.push({
    id: "price",
    x: 48,
    y: priceY - priceFontPx,
    width: pw,
    height: priceFontPx,
  });

  // Sello Semilla en zona segura
  drawSemillaBadgeSafe(ctx, data, format, boxes);

  return boxes;
}

/**
 * 3. Estilo Marco de color (`marco-color`)
 * Identidad vibrante con marco periférico y cabecera en franja dedicada.
 */
export function drawStyleMarcoColor(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  options: DrawOptions = {}
): BoundingBox[] {
  const boxes: BoundingBox[] = [];
  const W = 1080;
  const dims = SHARE_IMAGE_SIZES[format];
  const H = dims.height;
  const isStory = format === "historia";
  const isPostIg = format === "post-ig";
  const isConsult = Boolean(data.isConsultPrice || !data.price || data.price <= 0);

  // Fondo del marco de color
  ctx.fillStyle = data.primaryColor || "#0F172A";
  ctx.fillRect(0, 0, W, H);

  // Cabecera en franja aislada (Y = 265 en Historia, Y = 44 en Post-IG y Cuadrada)
  drawStoreHeader(ctx, data, format, true, boxes, options.storeLogoImage);
  drawSeasonalAccent(ctx, data, format, true);
  drawPromoBadge(ctx, data, format, boxes, {
    inverted: true,
    y: isStory ? 261 : 40,
    fallbackInPhoto: { x: (isStory ? 36 : 24) + 20, y: (isStory ? 353 : 96) + 20 },
  });

  // Marco y contenedor blanco para la foto (producto protagonista con mínimo espacio en blanco)
  const frameThick = isStory ? 36 : 24;
  const innerX = frameThick;
  const innerW = W - frameThick * 2;
  const stageY = isStory ? 353 : 96;
  const bottomBlockH = isStory ? 320 : (isPostIg ? 260 : 230);
  const bottomBlockY = isStory
    ? (data.showBranding ? 1220 : 1255)
    : (H - bottomBlockH - frameThick - (data.showBranding ? 72 : 12));
  const photoStageH = bottomBlockY - stageY - 10;

  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, innerX, stageY, innerW, photoStageH, isStory ? 32 : 24);
  ctx.fill();

  const imgW = options.productImage?.naturalWidth || options.productImage?.width || 1000;
  const imgH = options.productImage?.naturalHeight || options.productImage?.height || 1000;
  const photoBox = getContainedBox(imgW, imgH, innerX + 12, stageY + 12, innerW - 24, photoStageH - 24);

  if (options.productImage && typeof ctx.drawImage === "function") {
    try {
      ctx.drawImage(options.productImage, photoBox.x, photoBox.y, photoBox.width, photoBox.height);
    } catch {
      // Vitest fallback
    }
  }

  boxes.push({
    id: "photo",
    x: photoBox.x,
    y: photoBox.y,
    width: photoBox.width,
    height: photoBox.height,
  });

  // Bloque inferior sólido en alto contraste
  ctx.fillStyle = "#0F172A";
  roundRect(ctx, innerX, bottomBlockY, innerW, bottomBlockH, 24);
  ctx.fill();

  const qrSize = 136;
  const qrX = W - frameThick - 26 - qrSize;
  const qrY = bottomBlockY + (bottomBlockH - qrSize) / 2 - 8;

  drawQrBlock(ctx, qrX, qrY, qrSize, options.qrImage);
  boxes.push({ id: "qr", x: qrX, y: qrY, width: qrSize, height: qrSize });

  // Título
  const textW = qrX - innerX - 36;
  const titleFontPx = isStory ? 56 : (isPostIg ? 50 : 46);
  const titleLineHeight = isStory ? 64 : (isPostIg ? 56 : 52);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 ${titleFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lines = wrapText(ctx, data.productName, textW, 2);
  lines.forEach((line, idx) => {
    ctx.fillText(line, innerX + 26, bottomBlockY + 18 + idx * titleLineHeight);
  });
  const titleTotalH = lines.length * titleLineHeight;

  boxes.push({
    id: "title",
    x: innerX + 26,
    y: bottomBlockY + 18,
    width: textW,
    height: titleTotalH,
  });

  // Precio final y antes
  const priceStr = getPriceDisplay(data);
  const priceFontPx = isConsult
    ? (isStory ? 84 : 76)
    : (isStory ? 104 : (isPostIg ? 100 : (data.showBranding ? 84 : 96)));
  const priceY = bottomBlockY + bottomBlockH - 16;
  ctx.font = `800 ${priceFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = "#FACC15"; // Acento amarillo brillante sobre bloque oscuro
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(priceStr, innerX + 26, priceY);

  const pw = ctx.measureText(priceStr).width;
  boxes.push({
    id: "price",
    x: innerX + 26,
    y: priceY - priceFontPx,
    width: pw,
    height: priceFontPx,
  });

  if (!isConsult && data.isOnSale && data.originalPrice) {
    const origStr = `Antes ${formatCurrency(data.originalPrice)}`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.font = "800 24px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
    const origX = innerX + 26 + pw + 20;
    const origY = priceY - 14;
    ctx.fillText(origStr, origX, origY);

    const ow = ctx.measureText(origStr).width;
    ctx.strokeStyle = "#EF4444";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(origX, origY - 10);
    ctx.lineTo(origX + ow, origY - 10);
    ctx.stroke();

    boxes.push({ id: "origPrice", x: origX, y: origY - 24, width: ow, height: 24 });
  }

  // Sello Semilla en zona segura
  drawSemillaBadgeSafe(ctx, data, format, boxes);

  return boxes;
}

/**
 * 4. Estilo Oferta (`oferta`)
 * Impacto comercial de liquidación con flujo secuencial descendente libre de colisiones.
 */
export function drawStyleOferta(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  options: DrawOptions = {}
): BoundingBox[] {
  const boxes: BoundingBox[] = [];
  const W = 1080;
  const dims = SHARE_IMAGE_SIZES[format];
  const H = dims.height;
  const isStory = format === "historia";
  const isPostIg = format === "post-ig";
  const isConsult = Boolean(data.isConsultPrice || !data.price || data.price <= 0);

  // Fondo gris suave comercial
  ctx.fillStyle = "#F1F5F9";
  ctx.fillRect(0, 0, W, H);

  // Gran cabecera de oferta en color de la tienda
  const bannerH = isStory ? 350 : 200;
  ctx.fillStyle = data.primaryColor || "#0F172A";
  ctx.fillRect(0, 0, W, bannerH);

  // Cabecera aislada (Y = 265 en Historia, Y = 34 en Post-IG y Cuadrada)
  const headerY = isStory ? 265 : 34;
  drawStoreHeader(ctx, data, format, true, boxes, options.storeLogoImage);
  drawSeasonalAccent(ctx, data, format, true);

  // Badge "-X% DCTO" (solo si no es A consultar y tiene oferta)
  if (!isConsult && data.isOnSale && data.discountPct) {
    const badgeW = 240;
    const badgeH = 60;
    const badgeX = W - badgeW - 44;
    const badgeY = headerY - 6;

    ctx.fillStyle = "#0F172A";
    roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 30);
    ctx.fill();

    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 32px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`-${data.discountPct}% DCTO`, badgeX + badgeW / 2, badgeY + badgeH / 2);

    boxes.push({
      id: "saleBadge",
      x: badgeX,
      y: badgeY,
      width: badgeW,
      height: badgeH,
    });
  }

  // Tarjeta inferior de precios y llamado a la acción
  const footerCardH = isStory ? 320 : (isPostIg ? 260 : 280);
  const footerCardY = isStory
    ? (data.showBranding ? 1220 : 1250)
    : (H - footerCardH - (data.showBranding ? 96 : 20));
  const photoTop = isStory ? headerY + 74 : 100;
  const photoH = footerCardY - photoTop - 14;
  const photoW = W - 88;

  // Vitrina blanca del producto
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, 44, photoTop, photoW, photoH, 24);
  ctx.fill();

  const imgW = options.productImage?.naturalWidth || options.productImage?.width || 1000;
  const imgH = options.productImage?.naturalHeight || options.productImage?.height || 1000;
  const photoBox = getContainedBox(imgW, imgH, 64, photoTop + 18, photoW - 40, photoH - 36);

  if (options.productImage && typeof ctx.drawImage === "function") {
    try {
      ctx.drawImage(options.productImage, photoBox.x, photoBox.y, photoBox.width, photoBox.height);
    } catch {
      // Vitest fallback
    }
  }

  boxes.push({
    id: "photo",
    x: photoBox.x,
    y: photoBox.y,
    width: photoBox.width,
    height: photoBox.height,
  });

  drawPromoBadge(ctx, data, format, boxes, {
    forceCorner: { x: 62, y: photoTop + photoH - 48 - 18 },
  });

  // Cucarda flotante "AHORRAS S/ ..." (solo si no es A consultar)
  if (!isConsult && data.isOnSale && data.originalPrice && data.originalPrice > data.price) {
    const saved = data.originalPrice - data.price;
    const saveText = `AHORRAS ${formatCurrency(saved)}`;
    ctx.font = "800 24px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
    const saveW = ctx.measureText(saveText).width + 36;
    const saveH = 48;
    const saveX = 44 + photoW - saveW - 18;
    const saveY = photoTop + photoH - saveH - 18;

    ctx.fillStyle = "#16A34A";
    roundRect(ctx, saveX, saveY, saveW, saveH, 24);
    ctx.fill();

    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(saveText, saveX + saveW / 2, saveY + saveH / 2);

    boxes.push({
      id: "saveBadge",
      x: saveX,
      y: saveY,
      width: saveW,
      height: saveH,
    });
  }

  // Tarjeta inferior de precios
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, 44, footerCardY, photoW, footerCardH, 24);
  ctx.fill();

  const qrSize = 140;
  const qrX = 44 + photoW - qrSize - 24;
  const qrY = footerCardY + (footerCardH - qrSize) / 2 - 8;

  drawQrBlock(ctx, qrX, qrY, qrSize, options.qrImage);
  boxes.push({ id: "qr", x: qrX, y: qrY, width: qrSize, height: qrSize });

  // Flujo secuencial: Nombre -> Antes S/ ... -> Precio final
  const textMaxW = qrX - 44 - 36;
  const titleFontPx = isStory ? 52 : 44;
  const titleLineHeight = isStory ? 58 : 50;
  ctx.fillStyle = "#0F172A";
  ctx.font = `700 ${titleFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lines = wrapText(ctx, data.productName, textMaxW, 2);
  const titleY = footerCardY + 22;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 68, titleY + idx * titleLineHeight);
  });
  const titleTotalH = lines.length * titleLineHeight;

  boxes.push({
    id: "title",
    x: 68,
    y: titleY,
    width: textMaxW,
    height: titleTotalH,
  });

  let currentY = titleY + titleTotalH + 8;

  if (!isConsult && data.isOnSale && data.originalPrice) {
    ctx.font = "700 28px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#DC2626";
    const origStr = `Antes ${formatCurrency(data.originalPrice)}`;
    ctx.fillText(origStr, 68, currentY);

    const origW = ctx.measureText(origStr).width;
    ctx.strokeStyle = "#DC2626";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(68, currentY + 14);
    ctx.lineTo(68 + origW, currentY + 14);
    ctx.stroke();

    boxes.push({
      id: "origPrice",
      x: 68,
      y: currentY,
      width: origW,
      height: 28,
    });

    currentY += 36;
  }

  // Precio display final
  const priceStr = getPriceDisplay(data);
  const priceFontPx = isConsult ? (isStory ? 76 : 68) : (isStory ? 96 : 84);
  ctx.font = `800 ${priceFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = "#0F172A";
  ctx.fillText(priceStr, 68, currentY);

  const priceW = ctx.measureText(priceStr).width;
  boxes.push({
    id: "price",
    x: 68,
    y: currentY,
    width: priceW,
    height: priceFontPx,
  });

  // Sello Semilla en zona segura
  drawSemillaBadgeSafe(ctx, data, format, boxes);

  return boxes;
}

/**
 * Dibuja el bloque del código QR con texto auxiliar "Escanea y pide".
 */
function drawQrBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  qrImg?: any
): void {
  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, x - 8, y - 8, size + 16, size + 16, 16);
  ctx.fill();

  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.08)";
  ctx.stroke();

  if (qrImg && typeof ctx.drawImage === "function") {
    try {
      ctx.drawImage(qrImg, x, y, size, size);
    } catch {
      drawMockQrPattern(ctx, x, y, size);
    }
  } else {
    drawMockQrPattern(ctx, x, y, size);
  }

  ctx.fillStyle = "#64748B";
  ctx.font = "700 18px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("Escanea y pide", x + size / 2, y + size + 12);
  ctx.restore();
}

function drawMockQrPattern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  ctx.fillStyle = "#0F172A";
  const blockSize = Math.round(size / 6);
  ctx.fillRect(x, y, blockSize * 2, blockSize * 2);
  ctx.fillRect(x + size - blockSize * 2, y, blockSize * 2, blockSize * 2);
  ctx.fillRect(x, y + size - blockSize * 2, blockSize * 2, blockSize * 2);
}

/**
 * Dibuja una imagen recortada con proporción 'cover' dentro de un rectángulo con bordes redondeados.
 */
function drawCoverPhoto(
  ctx: CanvasRenderingContext2D,
  img: any,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number = 24
): void {
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();

  if (img && typeof ctx.drawImage === "function") {
    try {
      const imgW = (img.width && img.width > 0) ? img.width : w;
      const imgH = (img.height && img.height > 0) ? img.height : h;
      const scale = Math.max(w / imgW, h / imgH);
      const sw = w / scale;
      const sh = h / scale;
      const sx = Math.max(0, (imgW - sw) / 2);
      const sy = Math.max(0, (imgH - sh) / 2);
      ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
    } catch {
      ctx.fillStyle = "#E2E8F0";
      ctx.fillRect(x, y, w, h);
    }
  } else {
    ctx.fillStyle = "#E2E8F0";
    ctx.fillRect(x, y, w, h);
  }

  ctx.restore();

  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.08)";
  roundRect(ctx, x, y, w, h, radius);
  ctx.stroke();
  ctx.restore();
}

/**
 * Estilo 'catalogo': "¡Ya tenemos nuestro catálogo! 🎉" (RF-55.12).
 * Collage armónico de 1 a 4 productos, cabecera de tienda, titular destacado,
 * tarjeta de llamada a la acción con QR + enlace corto, y sello Semilla seguro al pie si aplica.
 */
export function drawStyleCatalogo(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  options: DrawOptions = {}
): BoundingBox[] {
  const boxes: BoundingBox[] = [];
  const dims = SHARE_IMAGE_SIZES[format];
  const W = dims.width;
  const H = dims.height;

  // 1. Fondo suave con gradiente cálido de marca
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, "#FAF7F2");
  bgGrad.addColorStop(1, "#F1ECE4");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Cabecera de tienda (Logo + Nombre)
  drawStoreHeader(ctx, data, format, false, boxes, options.storeLogoImage);

  // 3. Titular destacado
  const titleText = "¡Ya tenemos nuestro catálogo! 🎉";
  ctx.save();
  ctx.fillStyle = "#1E1B4B";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (format === "historia") {
    // En Historia vertical (1080×1920) titular prominente a >= 72px en 2 líneas
    const titleFontSize = 74;
    ctx.font = `800 ${titleFontSize}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
    ctx.fillText("¡Ya tenemos nuestro", 540, 405);
    ctx.fillText("catálogo! 🎉", 540, 490);
    ctx.restore();

    boxes.push({
      id: "title",
      x: 60,
      y: 360,
      width: 960,
      height: 160,
    });
  } else {
    let titleY = 130;
    let titleH = 50;
    let titleFontSize = 44;

    if (format === "post-ig") {
      titleY = 145;
      titleH = 54;
      titleFontSize = 46;
    }

    ctx.font = `800 ${titleFontSize}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
    ctx.fillText(titleText, 540, titleY);
    ctx.restore();

    boxes.push({
      id: "title",
      x: 60,
      y: Math.round(titleY - titleH / 2),
      width: 960,
      height: titleH,
    });
  }

  // 4. Collage de 1 a 4 fotos de productos
  const rawPhotos: any[] = [];
  if (Array.isArray(options.productImages) && options.productImages.length > 0) {
    rawPhotos.push(...options.productImages.filter(Boolean));
  } else if (options.productImage) {
    rawPhotos.push(options.productImage);
  }
  const photoCount = Math.min(4, Math.max(1, rawPhotos.length));
  const photos = rawPhotos.slice(0, 4);

  const collageX = 60;
  let collageY = 560;
  const collageW = 960;
  let collageH = 865;

  if (format === "cuadrada") {
    collageY = 175;
    collageH = 550;
  } else if (format === "post-ig") {
    collageY = 190;
    collageH = 760;
  }

  const gap = 16;
  const rad = 24;

  if (photoCount === 4) {
    // 2x2 grid
    const cellW = Math.round((collageW - gap) / 2);
    const cellH = Math.round((collageH - gap) / 2);
    const coords = [
      { x: collageX, y: collageY },
      { x: collageX + cellW + gap, y: collageY },
      { x: collageX, y: collageY + cellH + gap },
      { x: collageX + cellW + gap, y: collageY + cellH + gap },
    ];
    coords.forEach((coord, i) => {
      drawCoverPhoto(ctx, photos[i], coord.x, coord.y, cellW, cellH, rad);
      boxes.push({ id: "photo", x: coord.x, y: coord.y, width: cellW, height: cellH });
    });
  } else if (photoCount === 3) {
    // 1 foto hero arriba + 2 abajo
    const topH = Math.round((collageH - gap) * 0.54);
    const botH = Math.round((collageH - gap) * 0.46);
    const botW = Math.round((collageW - gap) / 2);

    drawCoverPhoto(ctx, photos[0], collageX, collageY, collageW, topH, rad);
    boxes.push({ id: "photo", x: collageX, y: collageY, width: collageW, height: topH });

    drawCoverPhoto(ctx, photos[1], collageX, collageY + topH + gap, botW, botH, rad);
    boxes.push({ id: "photo", x: collageX, y: collageY + topH + gap, width: botW, height: botH });

    drawCoverPhoto(ctx, photos[2], collageX + botW + gap, collageY + topH + gap, botW, botH, rad);
    boxes.push({ id: "photo", x: collageX + botW + gap, y: collageY + topH + gap, width: botW, height: botH });
  } else if (photoCount === 2) {
    // 2 columnas verticales lado a lado
    const cellW = Math.round((collageW - gap) / 2);
    drawCoverPhoto(ctx, photos[0], collageX, collageY, cellW, collageH, rad);
    boxes.push({ id: "photo", x: collageX, y: collageY, width: cellW, height: collageH });

    drawCoverPhoto(ctx, photos[1], collageX + cellW + gap, collageY, cellW, collageH, rad);
    boxes.push({ id: "photo", x: collageX + cellW + gap, y: collageY, width: cellW, height: collageH });
  } else {
    // 1 foto centrada
    drawCoverPhoto(ctx, photos[0], collageX, collageY, collageW, collageH, rad);
    boxes.push({ id: "photo", x: collageX, y: collageY, width: collageW, height: collageH });
  }

  // 5. Tarjeta CTA inferior con QR y link corto
  let ctaY = 1450;
  let ctaH = 260;
  let qrSize = 200;

  if (format === "cuadrada") {
    ctaY = collageY + collageH + 20;
    ctaH = 210;
    qrSize = 150;
  } else if (format === "post-ig") {
    ctaY = collageY + collageH + 22;
    ctaH = 215;
    qrSize = 155;
  }

  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, collageX, ctaY, collageW, ctaH, 24);
  ctx.fill();

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(49, 46, 129, 0.12)";
  ctx.stroke();

  // QR a la derecha dentro de la tarjeta
  const qrX = collageX + collageW - qrSize - 28;
  const qrY = Math.round(ctaY + (ctaH - qrSize) / 2);

  if (options.qrImage && typeof ctx.drawImage === "function") {
    try {
      ctx.drawImage(options.qrImage, qrX, qrY, qrSize, qrSize);
    } catch {
      drawMockQrPattern(ctx, qrX, qrY, qrSize);
    }
  } else {
    drawMockQrPattern(ctx, qrX, qrY, qrSize);
  }

  // Textos a la izquierda dentro de la tarjeta
  const textLeftX = collageX + 36;
  const textMaxW = qrX - textLeftX - 20;

  const titleSize = format === "historia" ? 48 : 38;
  const linkSize = format === "historia" ? 42 : 32;
  const subSize = format === "historia" ? 28 : 22;

  ctx.fillStyle = "#1E1B4B";
  ctx.font = `800 ${titleSize}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Míralo aquí 👇", textLeftX, ctaY + (format === "historia" ? 60 : 50));

  const rawUrl = data.catalogProductUrl || `https://dizi.la/t/${data.storeSlug}`;
  const cleanUrl = rawUrl.split("?")[0].replace(/^https?:\/\//, "");
  ctx.fillStyle = "#312E81";
  ctx.font = `800 ${linkSize}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.fillText(cleanUrl, textLeftX, ctaY + (format === "historia" ? 132 : 108), textMaxW);

  ctx.fillStyle = "#64748B";
  ctx.font = `600 ${subSize}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.fillText("Pide directo por WhatsApp", textLeftX, ctaY + (format === "historia" ? 200 : 162));
  ctx.restore();

  boxes.push({
    id: "ctaCard",
    x: collageX,
    y: ctaY,
    width: collageW,
    height: ctaH,
  });

  // 6. Sello Semilla seguro
  drawSemillaBadgeSafe(ctx, data, format, boxes);

  return boxes;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawChristmasOrnament(
  ctx: CanvasRenderingContext2D,
  cx: number,
  stringLen: number,
  radius: number,
  baseColor: string,
  highlightColor: string
): void {
  const cy = stringLen + radius + 6;
  ctx.save();

  // Hilo fino dorado desde el borde superior
  ctx.strokeStyle = "#F5D77A";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, stringLen);
  ctx.stroke();

  // Casquillo dorado
  const capW = Math.round(radius * 0.44);
  const capH = Math.round(radius * 0.28);
  ctx.fillStyle = "#D4AF37";
  roundRect(ctx, cx - capW / 2, stringLen - 2, capW, capH + 4, 4);
  ctx.fill();

  // Esfera con degradado o color base
  if (typeof ctx.createRadialGradient === "function") {
    const grad = ctx.createRadialGradient(
      cx - radius * 0.3,
      cy - radius * 0.3,
      radius * 0.1,
      cx,
      cy,
      radius
    );
    grad.addColorStop(0, highlightColor);
    grad.addColorStop(0.65, baseColor);
    grad.addColorStop(1, baseColor);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = baseColor;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Borde sutil y brillo especular
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(245, 215, 122, 0.65)";
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
  ctx.beginPath();
  ctx.arc(cx - radius * 0.32, cy - radius * 0.32, Math.max(4, radius * 0.22), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawGiftIconPlaceholder(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number
): void {
  const half = size / 2;
  const boxX = cx - half;
  const boxY = cy - half + size * 0.08;
  const boxW = size;
  const boxH = size * 0.84;
  const lidH = boxH * 0.24;
  const ribbonW = Math.max(16, Math.round(size * 0.14));

  ctx.save();

  // Cuerpo de la caja en rojo profundo
  ctx.fillStyle = "#9B111E";
  roundRect(ctx, boxX + 8, boxY + lidH, boxW - 16, boxH - lidH, 16);
  ctx.fill();

  // Tapa de la caja ligeramente más ancha
  ctx.fillStyle = "#B91C1C";
  roundRect(ctx, boxX, boxY, boxW, lidH + 6, 12);
  ctx.fill();

  // Cinta dorada vertical y horizontal
  ctx.fillStyle = "#D4AF37";
  ctx.fillRect(cx - ribbonW / 2, boxY, ribbonW, boxH);
  ctx.fillRect(boxX + 8, boxY + lidH + (boxH - lidH) * 0.42, boxW - 16, ribbonW);

  // Lazo superior en dorado claro
  ctx.strokeStyle = "#F5D77A";
  ctx.lineWidth = Math.max(8, Math.round(size * 0.065));
  ctx.beginPath();
  ctx.ellipse(cx - size * 0.16, boxY - size * 0.05, size * 0.15, size * 0.09, -0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx + size * 0.16, boxY - size * 0.05, size * 0.15, size * 0.09, 0.35, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

export const NAVIDAD_MIN_RATIO = 9 / 16;
export const NAVIDAD_MAX_RATIO = 4 / 3;

export interface NavidadCardBounds {
  width: number;
  height: number;
  clamped: boolean;
  targetRatio: number;
}

/**
 * Calcula el tamaño máximo de la tarjeta respetando la proporción de la foto
 * (acotada entre 9:16 y 4:3 para evitar recortar el producto).
 */
export function computeNavidadCardSize(
  imgWidth: number,
  imgHeight: number,
  maxWidth: number,
  maxHeight: number
): NavidadCardBounds {
  if (imgWidth <= 0 || imgHeight <= 0) {
    return {
      width: Math.round(maxWidth),
      height: Math.round(maxHeight),
      clamped: false,
      targetRatio: maxWidth / Math.max(1, maxHeight),
    };
  }

  const rawRatio = imgWidth / imgHeight;
  const clamped = rawRatio < NAVIDAD_MIN_RATIO || rawRatio > NAVIDAD_MAX_RATIO;
  const targetRatio = Math.min(NAVIDAD_MAX_RATIO, Math.max(NAVIDAD_MIN_RATIO, rawRatio));

  let width = Math.round(maxWidth);
  let height = Math.round(width / targetRatio);
  if (height > maxHeight) {
    height = Math.round(maxHeight);
    width = Math.round(height * targetRatio);
  }

  return { width, height, clamped, targetRatio };
}

/**
 * 5. Estilo Navidad (`navidad`) — F67 Parte 3C (rediseño tipo anuncio).
 * Nunca recorta el producto: la tarjeta toma la proporción de la foto (límites 9:16 y 4:3;
 * fuera de ese rango se dibuja completa en contain sobre la misma foto difuminada y oscura).
 * El espacio vertical sobrante se reparte centrando cinta + tarjeta + nombre, con pie a 56 px.
 */
export function drawStyleNavidad(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  format: ShareImageFormat,
  options: DrawOptions = {}
): BoundingBox[] {
  const boxes: BoundingBox[] = [];
  const W = 1080;
  const dims = SHARE_IMAGE_SIZES[format];
  const H = dims.height;
  const isStory = format === "historia";
  const isPostIg = format === "post-ig";
  const isSquare = format === "cuadrada";
  const isConsult = Boolean(data.isConsultPrice || !data.price || data.price <= 0);
  const sideMargin = 60;

  // 1. Fondo rojo profundo (#9B111E -> #6E0B14)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, "#9B111E");
  bgGrad.addColorStop(1, "#6E0B14");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Nieve sutil (opacidad 20-60%) y estrellitas doradas en el fondo
  const snowPoints: Array<[number, number, number, number]> = [
    [0.05, 0.07, 5, 0.45], [0.14, 0.13, 3, 0.30], [0.22, 0.05, 6, 0.50], [0.35, 0.09, 4, 0.25],
    [0.50, 0.05, 5, 0.35], [0.65, 0.08, 4, 0.40], [0.78, 0.04, 6, 0.55], [0.91, 0.11, 4, 0.30],
    [0.03, 0.26, 5, 0.40], [0.97, 0.28, 6, 0.50], [0.03, 0.48, 5, 0.35], [0.97, 0.50, 4, 0.30],
    [0.04, 0.70, 6, 0.55], [0.96, 0.68, 6, 0.45], [0.04, 0.84, 4, 0.30], [0.96, 0.82, 5, 0.40],
    [0.14, 0.96, 5, 0.35], [0.86, 0.96, 6, 0.40], [0.08, 0.92, 4, 0.25], [0.91, 0.93, 5, 0.45],
  ];

  ctx.save();
  for (const [rx, ry, r, alpha] of snowPoints) {
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(Math.round(rx * W), Math.round(ry * H), r, 0, Math.PI * 2);
    ctx.fill();
  }

  const starPoints: Array<[number, number, number, number]> = [
    [0.18, 0.08, 12, 0.75],
    [0.82, 0.07, 11, 0.70],
    [0.03, 0.36, 9, 0.55],
    [0.97, 0.37, 11, 0.65],
    [0.03, 0.76, 10, 0.60],
    [0.97, 0.74, 10, 0.55],
  ];
  for (const [rx, ry, r, alpha] of starPoints) {
    ctx.fillStyle = `rgba(245, 215, 122, ${alpha})`;
    drawFourPointStar(ctx, Math.round(rx * W), Math.round(ry * H), r, r * 0.38);
  }
  ctx.restore();

  // 3. Presupuesto vertical dinámico: nunca recortar foto, centrar cinta + tarjeta + nombre
  const bottomMargin = data.showBranding ? (isStory ? 140 : 100) : 56;
  const footerH = isStory ? 168 : isPostIg ? 152 : 128;
  const footerY = H - bottomMargin - footerH;

  const blockTopMin = isStory ? 204 : isPostIg ? 114 : 98;
  const ribbonH = isStory ? 88 : isPostIg ? 76 : 68;
  const ribbonHalf = Math.round(ribbonH / 2);

  const baseTitleFontPx = isStory ? 52 : isPostIg ? 44 : 38;
  const titleMaxW = W - sideMargin * 2;
  const baseGapCardToTitle = isStory ? 38 : isPostIg ? 34 : 28;
  const minGapToFooter = isStory ? 28 : isPostIg ? 24 : 20;

  ctx.save();
  ctx.font = `700 ${baseTitleFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  const prelimLines = wrapText(ctx, data.productName, titleMaxW, isSquare ? 1 : 2);
  ctx.restore();
  const prelimLineCount = prelimLines.length > 0 ? prelimLines.length : 1;
  const prelimTitleH = prelimLineCount * Math.round(baseTitleFontPx * 1.16);

  const maxCardW = W - sideMargin * 2;
  const maxCardH = Math.max(
    360,
    footerY - blockTopMin - ribbonHalf - baseGapCardToTitle - prelimTitleH - minGapToFooter
  );

  const hasPhoto = Boolean(options.productImage && typeof ctx.drawImage === "function");
  const imgW = hasPhoto
    ? options.productImage?.naturalWidth || options.productImage?.width || 1000
    : 0;
  const imgH = hasPhoto
    ? options.productImage?.naturalHeight || options.productImage?.height || 1000
    : 0;

  const cardSize = computeNavidadCardSize(imgW, imgH, maxCardW, maxCardH);
  const cardW = cardSize.width;
  const cardH = cardSize.height;
  const cardX = Math.round((W - cardW) / 2);

  // Espacio sobrante en vertical -> ampliar título y etiqueta de precio cuando hay aire
  const spareY = Math.max(0, maxCardH - cardH);
  const boostRatio = spareY > 90 ? Math.min(1, (spareY - 90) / 360) : 0;

  const titleFontPx = baseTitleFontPx + Math.round(boostRatio * (isStory ? 16 : isPostIg ? 10 : 8));
  const titleLineHeight = Math.round(titleFontPx * 1.16);
  const titleMaxLines = isSquare && spareY < 100 ? 1 : 2;
  const gapCardToTitle = baseGapCardToTitle + Math.round(boostRatio * 14);

  ctx.save();
  ctx.font = `700 ${titleFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  const titleLines = wrapText(ctx, data.productName, titleMaxW, titleMaxLines);
  ctx.restore();
  const drawnLines = titleLines.length > 0 ? titleLines : [data.productName];
  const titleTotalH = drawnLines.length * titleLineHeight;

  const heroBlockH = ribbonHalf + cardH + gapCardToTitle + titleTotalH;
  const availableSpaceH = Math.max(heroBlockH, footerY - blockTopMin - minGapToFooter);
  const heroBlockTop = Math.round(blockTopMin + Math.max(0, (availableSpaceH - heroBlockH) / 2));

  const ribbonW = Math.min(
    isStory ? 700 : isPostIg ? 640 : 600,
    Math.max(isSquare ? 420 : 460, cardW - 60)
  );
  const ribbonX = Math.round((W - ribbonW) / 2);
  const cardY = heroBlockTop + ribbonHalf;
  const ribbonY = heroBlockTop;

  // 4. Esferas navideñas arriba, sin chocar con la cinta ni con la tarjeta
  if (isStory) {
    drawChristmasOrnament(ctx, 115, 102, 34, "#D4AF37", "#F5D77A");
    drawChristmasOrnament(ctx, 235, 62, 28, "#0F5132", "#198754");
    drawChristmasOrnament(ctx, 845, 66, 28, "#E2E8F0", "#FFFFFF");
    drawChristmasOrnament(ctx, 965, 106, 34, "#D4AF37", "#F5D77A");
  } else if (isPostIg) {
    drawChristmasOrnament(ctx, 96, 36, 26, "#D4AF37", "#F5D77A");
    drawChristmasOrnament(ctx, 204, 18, 20, "#0F5132", "#198754");
    drawChristmasOrnament(ctx, 876, 18, 20, "#E2E8F0", "#FFFFFF");
    drawChristmasOrnament(ctx, 984, 36, 26, "#D4AF37", "#F5D77A");
  } else {
    drawChristmasOrnament(ctx, 92, 28, 24, "#D4AF37", "#F5D77A");
    drawChristmasOrnament(ctx, 196, 14, 19, "#0F5132", "#198754");
    drawChristmasOrnament(ctx, 884, 14, 19, "#E2E8F0", "#FFFFFF");
    drawChristmasOrnament(ctx, 988, 28, 24, "#D4AF37", "#F5D77A");
  }

  // 5. Tarjeta con esquinas redondeadas (40 px), foto completa (sin recortar), borde dorado 6 px y sombra
  const cardRadius = 40;
  ctx.save();
  ctx.fillStyle = "rgba(20, 2, 5, 0.34)";
  roundRect(ctx, cardX + 4, cardY + 12, cardW, cardH, cardRadius);
  ctx.fill();
  ctx.restore();

  let drewPhoto = false;
  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
  ctx.clip();

  if (hasPhoto && imgW > 0 && imgH > 0) {
    try {
      if (cardSize.clamped) {
        // Fuera de 9:16..4:3: fondo difuminado y un poco oscuro con la misma foto en cover
        const bleed = 48;
        const coverScale = Math.max((cardW + bleed * 2) / imgW, (cardH + bleed * 2) / imgH);
        const bgW = imgW * coverScale;
        const bgH = imgH * coverScale;
        const bgX = cardX + (cardW - bgW) / 2;
        const bgY = cardY + (cardH - bgH) / 2;

        ctx.save();
        if ("filter" in ctx) {
          (ctx as CanvasRenderingContext2D & { filter: string }).filter = "blur(28px) brightness(0.76)";
        }
        ctx.drawImage(options.productImage, bgX, bgY, bgW, bgH);
        if ("filter" in ctx) {
          (ctx as CanvasRenderingContext2D & { filter: string }).filter = "none";
        }
        ctx.restore();

        // Capa oscura suave encima del blur para máximo contraste con la foto en contain
        ctx.fillStyle = "rgba(18, 4, 8, 0.24)";
        ctx.fillRect(cardX, cardY, cardW, cardH);

        const containBox = getContainedBox(imgW, imgH, cardX, cardY, cardW, cardH);
        ctx.drawImage(
          options.productImage,
          containBox.x,
          containBox.y,
          containBox.width,
          containBox.height
        );
      } else {
        // Proporción exacta de la foto: llena 100% la tarjeta sin recorte; blanco detrás por si es PNG transparente
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(cardX, cardY, cardW, cardH);
        ctx.drawImage(options.productImage, cardX, cardY, cardW, cardH);
      }
      drewPhoto = true;
    } catch {
      drewPhoto = false;
    }
  }

  if (!drewPhoto) {
    ctx.fillStyle = "#FFF8E7";
    ctx.fillRect(cardX, cardY, cardW, cardH);
  }
  ctx.restore();

  if (!drewPhoto) {
    const giftSize = Math.round(Math.min(cardW, cardH) * 0.44);
    drawGiftIconPlaceholder(ctx, cardX + cardW / 2, cardY + cardH / 2 + giftSize * 0.04, giftSize);
  }

  // Borde dorado de 6 px
  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, cardRadius);
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#D4AF37";
  ctx.stroke();
  ctx.restore();

  boxes.push({
    id: "photo",
    x: cardX,
    y: cardY,
    width: cardW,
    height: cardH,
  });

  // 6. Cinta dorada "🎄 Especial de Navidad" montada sobre el borde superior de la tarjeta
  ctx.save();
  ctx.fillStyle = "rgba(20, 2, 5, 0.36)";
  roundRect(ctx, ribbonX + 3, ribbonY + 8, ribbonW, ribbonH, Math.round(ribbonH / 2));
  ctx.fill();

  const ribbonGrad = ctx.createLinearGradient(ribbonX, ribbonY, ribbonX + ribbonW, ribbonY + ribbonH);
  ribbonGrad.addColorStop(0, "#D4AF37");
  ribbonGrad.addColorStop(0.5, "#F5D77A");
  ribbonGrad.addColorStop(1, "#D4AF37");
  ctx.fillStyle = ribbonGrad;
  roundRect(ctx, ribbonX, ribbonY, ribbonW, ribbonH, Math.round(ribbonH / 2));
  ctx.fill();

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
  ctx.stroke();

  const baseRibbonFont = isStory ? 40 : isPostIg ? 35 : 31;
  const ribbonFont = Math.min(baseRibbonFont, Math.round(ribbonW * 0.062));
  ctx.fillStyle = "#4A040A";
  ctx.font = `800 ${ribbonFont}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("🎄 Especial de Navidad", W / 2, ribbonY + ribbonH / 2 + 1, ribbonW - 36);
  ctx.restore();

  boxes.push({
    id: "ribbon",
    x: ribbonX,
    y: ribbonY,
    width: ribbonW,
    height: ribbonH,
  });

  // 7. Precio como etiqueta dorada (#F5D77A, texto #6E0B14) sobre esquina inferior derecha de la foto
  const priceStr = isConsult ? "A consultar" : formatPrice(data.price);
  const hasSale = !isConsult && Boolean(data.isOnSale && data.originalPrice);
  const origStr = hasSale && data.originalPrice ? `Antes ${formatPrice(data.originalPrice)}` : "";

  const priceBoost = cardW >= 620 ? Math.round(boostRatio * (isStory ? 16 : isPostIg ? 10 : 6)) : 0;
  const tagPriceFontPx =
    (isConsult
      ? isStory
        ? 52
        : isPostIg
          ? 46
          : 42
      : isStory
        ? 64
        : isPostIg
          ? 56
          : 50) + priceBoost;
  const tagOrigFontPx = (isStory ? 28 : isPostIg ? 25 : 22) + Math.round(priceBoost * 0.4);
  const tagPadX = (isStory ? 34 : isPostIg ? 30 : 26) + Math.round(priceBoost * 0.5);
  const tagPadY = (isStory ? 20 : isPostIg ? 18 : 15) + Math.round(priceBoost * 0.3);
  const tagGapOrigToPrice = hasSale ? 8 : 0;

  ctx.save();
  ctx.font = `800 ${tagPriceFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  const priceTextW = ctx.measureText(priceStr).width;
  let origTextW = 0;
  if (origStr) {
    ctx.font = `600 ${tagOrigFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
    origTextW = ctx.measureText(origStr).width;
  }

  const maxTagW = Math.min(maxCardW * 0.72, Math.max(cardW * 0.85, 310));
  const tagW = Math.min(maxTagW, Math.round(Math.max(priceTextW, origTextW) + tagPadX * 2));
  const tagH = tagPadY * 2 + (hasSale ? tagOrigFontPx + tagGapOrigToPrice : 0) + tagPriceFontPx;
  const tagOverhangX = cardW < 520 ? 18 : 8;
  const tagX = Math.min(W - sideMargin + 12 - tagW, cardX + cardW - tagW + tagOverhangX);
  const tagY = cardY + cardH - tagH + 12;
  const tagRadius = 22;

  // Etiqueta opcional corta (esquina inferior izquierda, evitando colisión si tarjeta es angosta)
  const promoCornerY = cardW - tagW < 260 ? cardY + ribbonHalf + 16 : cardY + cardH - 72;
  drawPromoBadge(ctx, data, format, boxes, {
    inverted: true,
    forceCorner: { x: cardX + 22, y: promoCornerY },
  });

  ctx.fillStyle = "rgba(20, 2, 5, 0.36)";
  roundRect(ctx, tagX + 3, tagY + 8, tagW, tagH, tagRadius);
  ctx.fill();

  ctx.fillStyle = "#F5D77A";
  roundRect(ctx, tagX, tagY, tagW, tagH, tagRadius);
  ctx.fill();

  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.stroke();

  let tagContentY = tagY + tagPadY;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  if (hasSale && origStr) {
    ctx.font = `600 ${tagOrigFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = "rgba(110, 11, 20, 0.78)";
    ctx.fillText(origStr, tagX + tagW / 2, tagContentY, tagW - tagPadX * 2);

    const strikeW = Math.min(origTextW, tagW - tagPadX * 2);
    const strikeY = tagContentY + Math.round(tagOrigFontPx * 0.52);
    ctx.strokeStyle = "#6E0B14";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(tagX + tagW / 2 - strikeW / 2, strikeY);
    ctx.lineTo(tagX + tagW / 2 + strikeW / 2, strikeY);
    ctx.stroke();

    tagContentY += tagOrigFontPx + tagGapOrigToPrice;
  }

  ctx.fillStyle = "#6E0B14";
  ctx.font = `800 ${tagPriceFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.fillText(priceStr, tagX + tagW / 2, tagContentY, tagW - tagPadX * 2);
  ctx.restore();

  boxes.push({
    id: "price",
    x: tagX,
    y: tagY,
    width: tagW,
    height: tagH,
  });

  // 8. Nombre del producto debajo de la tarjeta, blanco y centrado
  const titleStartY = cardY + cardH + gapCardToTitle;
  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 ${titleFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  drawnLines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, titleStartY + idx * titleLineHeight);
  });
  ctx.restore();

  boxes.push({
    id: "title",
    x: sideMargin,
    y: titleStartY,
    width: titleMaxW,
    height: titleTotalH,
  });

  // 9. Pie blanco (tienda + QR) pegado abajo con margen de 56 px (sin branding Semilla)
  const footerX = sideMargin;
  const footerW = W - sideMargin * 2;
  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, footerX, footerY, footerW, footerH, 24);
  ctx.fill();

  ctx.lineWidth = 2;
  ctx.strokeStyle = "#D4AF37";
  ctx.stroke();

  const qrSize = isStory ? 114 : isPostIg ? 102 : 86;
  const qrLabelFontPx = isSquare ? 14 : 16;
  const qrBlockH = qrSize + 4 + qrLabelFontPx;
  const qrX = footerX + footerW - qrSize - (isSquare ? 22 : 26);
  const qrY = Math.round(footerY + (footerH - qrBlockH) / 2);

  if (options.qrImage && typeof ctx.drawImage === "function") {
    try {
      ctx.drawImage(options.qrImage, qrX, qrY, qrSize, qrSize);
    } catch {
      drawMockQrPattern(ctx, qrX, qrY, qrSize);
    }
  } else {
    drawMockQrPattern(ctx, qrX, qrY, qrSize);
  }

  ctx.fillStyle = "#64748B";
  ctx.font = `700 ${qrLabelFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("Escanea y pide", qrX + qrSize / 2, qrY + qrSize + 4);

  // Izquierda del pie: si hay logo -> logo + nombre; si no hay logo -> solo el nombre
  const leftPad = footerX + (isSquare ? 22 : 26);
  const logoSize = isStory ? 68 : isPostIg ? 58 : 50;
  let textStartX = leftPad;

  if (options.storeLogoImage && typeof ctx.drawImage === "function") {
    const logoY = Math.round(footerY + (footerH - logoSize) / 2);
    try {
      ctx.save();
      roundRect(ctx, leftPad, logoY, logoSize, logoSize, 14);
      ctx.clip();
      ctx.drawImage(options.storeLogoImage, leftPad, logoY, logoSize, logoSize);
      ctx.restore();
      textStartX = leftPad + logoSize + 18;
    } catch {
      textStartX = leftPad;
    }
  }

  const maxNameW = qrX - textStartX - 20;
  const storeFontPx = isStory ? 38 : isPostIg ? 34 : 30;
  const rawUrl = data.catalogProductUrl || `https://dizi.idenza.site/t/${data.storeSlug}`;
  const cleanUrl = rawUrl.split("?")[0].replace(/^https?:\/\//, "");

  ctx.fillStyle = "#1E1B4B";
  ctx.font = `800 ${storeFontPx}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(data.storeName, textStartX, footerY + footerH * 0.39, maxNameW);

  ctx.fillStyle = "#64748B";
  ctx.font = `600 ${isStory ? 24 : isPostIg ? 21 : 19}px 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
  ctx.fillText(cleanUrl, textStartX, footerY + footerH * 0.67, maxNameW);
  ctx.restore();

  boxes.push({
    id: "header",
    x: footerX,
    y: footerY,
    width: qrX - footerX - 16,
    height: footerH,
  });

  boxes.push({
    id: "qr",
    x: qrX,
    y: qrY,
    width: qrSize,
    height: qrSize,
  });

  // 10. Sello Semilla en zona segura (si corresponde al plan)
  drawSemillaBadgeSafe(ctx, data, format, boxes);

  return boxes;
}

/**
 * Renderizador central para cualquiera de los estilos aprobados.
 */
export function drawShareImage(
  ctx: CanvasRenderingContext2D,
  data: ShareImageData,
  style: ShareImageStyle,
  format: ShareImageFormat,
  options: DrawOptions = {}
): DrawResult {
  const dims = SHARE_IMAGE_SIZES[format];
  if (ctx.canvas) {
    ctx.canvas.width = dims.width;
    ctx.canvas.height = dims.height;
  }

  let boxes: BoundingBox[] = [];

  switch (style) {
    case "etiqueta":
      boxes = drawStyleEtiqueta(ctx, data, format, options);
      break;
    case "editorial":
      boxes = drawStyleEditorial(ctx, data, format, options);
      break;
    case "marco-color":
      boxes = drawStyleMarcoColor(ctx, data, format, options);
      break;
    case "oferta":
      boxes = drawStyleOferta(ctx, data, format, options);
      break;
    case "catalogo":
      boxes = drawStyleCatalogo(ctx, data, format, options);
      break;
    case "navidad":
      boxes = drawStyleNavidad(ctx, data, format, options);
      break;
    default:
      boxes = drawStyleEtiqueta(ctx, data, format, options);
  }

  const validation = validateShareImageBoxes(boxes, format);

  return { boxes, validation };
}

/**
 * Validador geométrico de cajas delimitadoras (AABB) y zonas seguras.
 */
export function validateShareImageBoxes(
  boxes: BoundingBox[],
  format: ShareImageFormat
): ValidationResult {
  const collisions: string[] = [];
  const safeZoneViolations: string[] = [];
  const tagViolations: string[] = [];

  // Lista de elementos críticos que no deben colisionar entre sí
  const criticalBoxes = boxes.filter(
    (b) => b.id !== "photo" && b.id !== "tag" && b.id !== "priceInTag"
  );

  for (let i = 0; i < criticalBoxes.length; i++) {
    for (let j = i + 1; j < criticalBoxes.length; j++) {
      const b1 = criticalBoxes[i];
      const b2 = criticalBoxes[j];

      // Verificar si colisionan mediante AABB
      const collides =
        b1.x < b2.x + b2.width &&
        b1.x + b1.width > b2.x &&
        b1.y < b2.y + b2.height &&
        b1.y + b1.height > b2.y;

      if (collides) {
        collisions.push(`Colisión entre '${b1.id}' y '${b2.id}'`);
      }
    }
  }

  // Verificación de contención estricta en el estilo Etiqueta
  const tagBox = boxes.find((b) => b.id === "tag");
  const priceInTag = boxes.find((b) => b.id === "priceInTag");
  if (tagBox && priceInTag) {
    const isContained =
      priceInTag.x >= tagBox.x - 2 &&
      priceInTag.x + priceInTag.width <= tagBox.x + tagBox.width + 2 &&
      priceInTag.y >= tagBox.y - 2 &&
      priceInTag.y + priceInTag.height <= tagBox.y + tagBox.height + 2;

    if (!isContained) {
      tagViolations.push("El precio o 'S/' sobresale de la etiqueta");
    }
  }

  // Verificación de solapamiento: la etiqueta no debe tapar más del 15% del área de la foto
  const photoBox = boxes.find((b) => b.id === "photo");
  if (tagBox && photoBox) {
    const xOverlap = Math.max(
      0,
      Math.min(tagBox.x + tagBox.width, photoBox.x + photoBox.width) -
        Math.max(tagBox.x, photoBox.x)
    );
    const yOverlap = Math.max(
      0,
      Math.min(tagBox.y + tagBox.height, photoBox.y + photoBox.height) -
        Math.max(tagBox.y, photoBox.y)
    );
    const overlapArea = xOverlap * yOverlap;
    const photoArea = photoBox.width * photoBox.height;
    const overlapRatio = photoArea > 0 ? overlapArea / photoArea : 0;
    if (overlapRatio > 0.15) {
      tagViolations.push(
        `La etiqueta tapa el ${(overlapRatio * 100).toFixed(1)}% de la foto (máximo permitido: 15%)`
      );
    }
  }

  // Verificación de zonas seguras en formato Historia (0..250px y 1625..1920px)
  if (format === "historia") {
    for (const b of boxes) {
      if (b.id === "header") {
        if (b.y < 250) {
          safeZoneViolations.push(`Cabecera invade zona segura superior: y=${b.y} < 250`);
        }
      }
      if (b.id === "semillaBadge") {
        const isFullBottom = boxes.some((box) => box.id === "ctaCard" || box.id === "ribbon");
        const maxBottom = isFullBottom ? 1850 : 1630;
        if (b.y + b.height > maxBottom) {
          safeZoneViolations.push(`Sello Semilla invade zona segura inferior: y=${b.y + b.height} > ${maxBottom}`);
        }
        if (!isFullBottom && b.y < 1550) {
          safeZoneViolations.push(`Sello Semilla muy arriba: y=${b.y} < 1550`);
        }
      }
    }
  }

  const ok =
    collisions.length === 0 &&
    safeZoneViolations.length === 0 &&
    tagViolations.length === 0;

  return { ok, collisions, safeZoneViolations, tagViolations };
}
