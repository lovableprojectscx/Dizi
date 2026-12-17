export function decodeHtmlEntities(str: string): string {
  if (!str) return "";
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
}

export function isFacebookHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "facebook.com" ||
    host.endsWith(".facebook.com") ||
    host === "fb.com" ||
    host.endsWith(".fb.com")
  );
}

/**
 * Convierte un ArrayBuffer a Base64 usando solo APIs Web Standard (sin Node Buffer).
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export interface ScrapeFbResult {
  status: number;
  body: { name: string; logo: string } | { error: string };
}

export async function scrapeFacebookPage(
  url: string | undefined | null,
  fetchImpl: typeof fetch = fetch,
): Promise<ScrapeFbResult> {
  if (!url) {
    return { status: 400, body: { error: "Falta la URL de la página de Facebook." } };
  }

  try {
    let cleanUrl = url.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = `https://${cleanUrl}`;
    }

    const urlObj = new URL(cleanUrl);
    if (!isFacebookHost(urlObj.hostname)) {
      return {
        status: 400,
        body: {
          error: "El enlace debe ser de una página de Facebook válida (facebook.com o fb.com).",
        },
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let fbRes: Response;
    try {
      fbRes = await fetchImpl(cleanUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_patched.php)",
          "Accept-Language": "es-ES,es;q=0.9",
        },
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!fbRes.ok) {
      return {
        status: 400,
        body: {
          error:
            "No se pudo acceder a la página de Facebook. Asegúrate de que la página sea pública.",
        },
      };
    }

    const html = await fbRes.text();

    const ogTitleMatch =
      html.match(/property="og:title"\s+content="([^"]+)"/) ||
      html.match(/content="([^"]+)"\s+property="og:title"/);
    let title = ogTitleMatch ? ogTitleMatch[1] : "";

    if (title) {
      title = decodeHtmlEntities(title);
      title = title
        .replace(/\s*\|\s*Facebook\s*/gi, "")
        .replace(/\s*-\s*Home\s*/gi, "")
        .trim();
    } else {
      title = "Mi Tienda";
    }

    const ogImageMatch =
      html.match(/property="og:image"\s+content="([^"]+)"/) ||
      html.match(/content="([^"]+)"\s+property="og:image"/) ||
      html.match(/meta\s+property="og:image"\s+content="([^"]+)"/) ||
      html.match(/meta\s+content="([^"]+)"\s+property="og:image"/);

    if (!ogImageMatch) {
      return {
        status: 404,
        body: {
          error:
            "No se pudo extraer la foto de perfil. Asegúrate de que el enlace sea correcto y la página sea pública.",
        },
      };
    }

    const imageUrl = ogImageMatch[1].replace(/&amp;/g, "&");

    const imgController = new AbortController();
    const imgTimeout = setTimeout(() => imgController.abort(), 8000);
    let imgRes: Response;
    try {
      imgRes = await fetchImpl(imageUrl, {
        signal: imgController.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
    } finally {
      clearTimeout(imgTimeout);
    }

    if (!imgRes.ok) {
      return {
        status: 400,
        body: { error: "No se pudo descargar la foto de perfil desde Facebook." },
      };
    }

    const buffer = await imgRes.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);
    const mime = imgRes.headers.get("content-type") || "image/png";
    const dataUrl = `data:${mime};base64,${base64}`;

    return {
      status: 200,
      body: { name: title, logo: dataUrl },
    };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return {
        status: 504,
        body: { error: "Tiempo de espera agotado al conectar con Facebook (timeout de 8s)." },
      };
    }
    return {
      status: 500,
      body: { error: `Error interno al procesar la página: ${err?.message || String(err)}` },
    };
  }
}
