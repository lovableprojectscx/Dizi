export interface CategoryLike {
  id: string;
  name: string;
  icon?: string;
  productCount?: number;
}

export interface SeoResolveParams {
  slug: string;
  type?: string;
  p?: string;
  producto?: string;
  c?: string;
  categoria?: string;
}

export interface SeoEnv {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  /** Tiempo máximo (ms) para llamadas de redirección/resolución a Supabase. */
  resolveTimeoutMs?: number;
}

export interface SeoMetadata {
  title: string;
  description: string;
  image: string;
  canonicalUrl: string;
}

export interface SeoResolveResult {
  meta: SeoMetadata;
  redirectSlug?: string;
}

export const DEFAULT_SUPABASE_URL = "https://zkqzdwxjthjdjchimmds.supabase.co";
export const SEO_CACHE_CONTROL = "public, max-age=0, s-maxage=60, stale-while-revalidate=600";
export const DEFAULT_SEO_RESOLVE_TIMEOUT_MS = 2500;

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      try {
        controller?.abort();
      } catch {
        // Ignorar errores al abortar
      }
      reject(new Error(`Timeout after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    const fetchPromise = fetchImpl(input, controller ? { ...init, signal: controller.signal } : init);
    return await Promise.race([fetchPromise, timeoutPromise]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

export function cleanCategoryName(rawName?: string | null): string {
  if (!rawName) return "";
  return rawName.split("|")[0].trim();
}

export function categorySlug(name?: string | null, fallbackId?: string): string {
  if (!name || typeof name !== "string") {
    return fallbackId || "";
  }
  let s = name.split("|")[0];
  s = s.replace(/\p{Extended_Pictographic}/gu, "");
  s = s.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]/gu, "");
  s = s.toLowerCase();
  s = s.replace(/&/g, " ");
  s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  s = s.replace(/[^a-z0-9]+/g, "-");
  s = s.replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  return s || fallbackId || "";
}

export function getCategorySlugMap(categories: CategoryLike[]): Map<string, string> {
  const slugMap = new Map<string, string>();
  const usedSlugs = new Set<string>();
  for (const cat of categories) {
    const rawSlug = categorySlug(cat.name, cat.id);
    if (!rawSlug || usedSlugs.has(rawSlug.toLowerCase())) {
      slugMap.set(cat.id, cat.id);
      usedSlugs.add(cat.id.toLowerCase());
    } else {
      slugMap.set(cat.id, rawSlug);
      usedSlugs.add(rawSlug.toLowerCase());
    }
  }
  return slugMap;
}

export function getCategorySlug(categories: CategoryLike[], category: CategoryLike): string {
  const map = getCategorySlugMap(categories);
  return map.get(category.id) || categorySlug(category.name, category.id) || category.id;
}

export function findCategoryByParam(
  categories: CategoryLike[],
  param?: string | null,
): CategoryLike | { id: "sale"; name: "Ofertas" } | null {
  if (!param || !param.trim()) return null;
  const p = param.trim();
  const pSlug = categorySlug(p);
  const pLower = p.toLowerCase();

  if (pLower === "ofertas" || pSlug === "ofertas") {
    return { id: "sale", name: "Ofertas" };
  }
  const slugMap = getCategorySlugMap(categories);
  const matchBySlug = categories.find((c) => {
    const catSlug = slugMap.get(c.id)?.toLowerCase();
    return (pSlug && catSlug === pSlug) || catSlug === pLower;
  });
  if (matchBySlug) return matchBySlug;
  const matchById = categories.find((c) => c.id.toLowerCase() === pLower);
  return matchById || null;
}

export function escapeHtmlAttr(str: string): string {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function cleanImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== "string" || !url.trim()) return null;

  // Filter out inline SVG data URIs because social crawlers like WhatsApp cannot render data: URIs as OG cards
  if (url.startsWith("data:")) return null;

  let first = url.includes("|||") ? url.split("|||")[0] : url;
  first = first.trim();
  if (first.startsWith("http://") || first.startsWith("https://")) return first;
  if (first.startsWith("/")) return `https://dizi.idenza.site${first}`;
  return `https://dizi.idenza.site/${first}`;
}

export async function resolveSeoResult(
  params: SeoResolveParams,
  env: SeoEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<SeoResolveResult> {
  const { slug, type, p, producto, c, categoria } = params;
  const supabaseUrl = env.supabaseUrl || DEFAULT_SUPABASE_URL;
  const supabaseAnonKey = env.supabaseAnonKey || "";
  const resolveTimeoutMs = env.resolveTimeoutMs ?? DEFAULT_SEO_RESOLVE_TIMEOUT_MS;

  const defaultTitle = "Dizi · Catálogos Digitales";
  const defaultDescription = "Crea tu catálogo digital en 2 minutos y vende por WhatsApp.";
  const defaultImage = "https://dizi.idenza.site/images/og-image.png";

  let title = defaultTitle;
  let description = defaultDescription;
  let image = defaultImage;
  let canonicalUrl = `https://dizi.idenza.site/${type === "bio" ? "bio" : "t"}/${slug}`;

  try {
    let storeRes: Response | null = null;
    const storeQueryUrl = `${supabaseUrl}/rest/v1/stores?slug=ilike.${encodeURIComponent(slug)}&active=eq.true&select=id,slug,name,logo,banner_image,bio_logo,bio_banner,bio_description`;
    const storeHeaders = {
      apikey: supabaseAnonKey,
      "Content-Type": "application/json",
    };

    try {
      storeRes = await fetchWithTimeout(
        fetchImpl,
        storeQueryUrl,
        { headers: storeHeaders },
        resolveTimeoutMs,
      );

      if (storeRes && storeRes.status >= 500) {
        console.warn(
          `[SEO Middleware] Supabase respondió 5xx (${storeRes.status}) para ${slug}. Reintentando en 800ms...`,
        );
        await new Promise((r) => setTimeout(r, 800));
        storeRes = await fetchWithTimeout(
          fetchImpl,
          storeQueryUrl,
          { headers: storeHeaders },
          resolveTimeoutMs,
        );
      }
    } catch (fetchErr) {
      console.warn(`[SEO Middleware] Error de red consultando tienda ${slug}:`, fetchErr);
    }

    if (storeRes && storeRes.ok) {
      const stores = await storeRes.json();
      const rawStore = Array.isArray(stores) && stores.length > 0 ? stores[0] : null;
      const hasWildcard = slug.includes("*") || slug.includes("%");

      let store = rawStore;
      if (rawStore && typeof rawStore.slug === "string" && rawStore.slug.length > 0) {
        if (slug.toLowerCase() !== rawStore.slug.toLowerCase()) {
          // Protege contra comodines (* o %) en ilike devolviendo una tienda cualquiera
          store = null;
        } else if (slug !== rawStore.slug) {
          // Mismo enlace con mayúsculas distintas -> 302 a la versión canónica en minúsculas
          return {
            meta: { title, description, image, canonicalUrl },
            redirectSlug: rawStore.slug,
          };
        }
      } else if (hasWildcard) {
        store = null;
      }

      if (!rawStore && !hasWildcard) {
        try {
          const resolveRes = await fetchWithTimeout(
            fetchImpl,
            `${supabaseUrl}/rest/v1/rpc/resolve_store_slug`,
            {
              method: "POST",
              headers: storeHeaders,
              body: JSON.stringify({ p_slug: slug }),
            },
            resolveTimeoutMs,
          );

          if (resolveRes && resolveRes.ok) {
            const resolved = await resolveRes.json();
            if (typeof resolved === "string") {
              const targetSlug = resolved.trim();
              if (targetSlug && targetSlug !== slug) {
                return {
                  meta: { title, description, image, canonicalUrl },
                  redirectSlug: targetSlug,
                };
              }
            }
          }
        } catch (resolveErr) {
          console.warn(`[SEO Middleware] Error resolviendo enlace anterior ${slug}:`, resolveErr);
        }
      }

      if (store) {
        const storeBanner = cleanImageUrl(store.banner_image);
        const storeLogo = cleanImageUrl(store.logo);
        const bioBanner = cleanImageUrl(store.bio_banner);
        const bioLogo = cleanImageUrl(store.bio_logo);

        const bestImage =
          type === "bio"
            ? bioBanner || storeBanner || bioLogo || storeLogo || defaultImage
            : storeBanner || bioBanner || storeLogo || bioLogo || defaultImage;

        title = `${store.name} · ${type === "bio" ? "Enlaces & Contacto" : "Catálogo Digital"}`;
        description =
          store.bio_description ||
          (type === "bio"
            ? `Encuentra nuestras redes sociales, catálogo digital y ubicación de ${store.name}.`
            : `Explora nuestro catálogo digital y realiza tus pedidos directo por WhatsApp con ${store.name}.`);
        image = bestImage;

        const targetProductId = p || producto;
        let productFound = false;

        if (targetProductId) {
          let prodRes: Response | null = null;
          try {
            prodRes = await fetchImpl(
              `${supabaseUrl}/rest/v1/products?id=eq.${encodeURIComponent(targetProductId)}&select=name,price,description,image`,
              {
                headers: {
                  apikey: supabaseAnonKey,
                  "Content-Type": "application/json",
                },
              },
            );

            if (prodRes && prodRes.status >= 500) {
              await new Promise((r) => setTimeout(r, 600));
              prodRes = await fetchImpl(
                `${supabaseUrl}/rest/v1/products?id=eq.${encodeURIComponent(targetProductId)}&select=name,price,description,image`,
                {
                  headers: {
                    apikey: supabaseAnonKey,
                    "Content-Type": "application/json",
                  },
                },
              );
            }

            if (prodRes && prodRes.ok) {
              const prods = await prodRes.json();
              const prod = prods && prods.length > 0 ? prods[0] : null;
              if (prod) {
                productFound = true;
                const prodPrice = prod.price ? ` | S/ ${Number(prod.price).toFixed(2)}` : "";
                title = `${prod.name} — ${store.name}${prodPrice}`;
                description =
                  prod.description ||
                  `Mira ${prod.name} en el catálogo digital de ${store.name}. Pedidos directo por WhatsApp.`;
                image = cleanImageUrl(prod.image) || image;
                canonicalUrl = `https://dizi.idenza.site/t/${slug}?p=${encodeURIComponent(targetProductId)}`;
              }
            }
          } catch {
            // Fallback a metadatos de la tienda si falla la consulta de producto
          }
        }

        const targetCategoryParam = c || categoria;
        if (!productFound && targetCategoryParam) {
          try {
            let catRes: Response | null = null;
            try {
              catRes = await fetchImpl(
                `${supabaseUrl}/rest/v1/categories?store_id=eq.${store.id}&select=id,name`,
                {
                  headers: {
                    apikey: supabaseAnonKey,
                    "Content-Type": "application/json",
                  },
                },
              );

              if (catRes && catRes.status >= 500) {
                await new Promise((r) => setTimeout(r, 600));
                catRes = await fetchImpl(
                  `${supabaseUrl}/rest/v1/categories?store_id=eq.${store.id}&select=id,name`,
                  {
                    headers: {
                      apikey: supabaseAnonKey,
                      "Content-Type": "application/json",
                    },
                  },
                );
              }
            } catch (catFetchErr) {
              console.warn(`[SEO Middleware] Error consultando categorías de ${slug}:`, catFetchErr);
            }

            if (catRes && catRes.ok) {
              const categories = await catRes.json();
              const matchedCat = findCategoryByParam(categories, targetCategoryParam);

              if (matchedCat) {
                const catName = matchedCat.id === "sale" ? "Ofertas" : cleanCategoryName(matchedCat.name);
                title = `${catName} — ${store.name}`;
                description = `Mira ${catName} en el catálogo de ${store.name}. Pedidos por WhatsApp.`;
                const catSlug =
                  matchedCat.id === "sale" ? "ofertas" : getCategorySlug(categories, matchedCat);
                canonicalUrl = `https://dizi.idenza.site/t/${slug}/${encodeURIComponent(catSlug)}`;

                const prodFilter =
                  matchedCat.id === "sale"
                    ? `store_id=eq.${store.id}&visible=eq.true&is_on_sale=eq.true&select=image&order=sort_order.asc.nullslast,created_at.desc&limit=1`
                    : `store_id=eq.${store.id}&category_id=eq.${matchedCat.id}&visible=eq.true&select=image&order=sort_order.asc.nullslast,created_at.desc&limit=1`;

                const catProdRes = await fetchImpl(`${supabaseUrl}/rest/v1/products?${prodFilter}`, {
                  headers: {
                    apikey: supabaseAnonKey,
                    "Content-Type": "application/json",
                  },
                });

                if (catProdRes && catProdRes.ok) {
                  const catProds = await catProdRes.json();
                  if (catProds && catProds.length > 0 && catProds[0]?.image) {
                    const firstImg = cleanImageUrl(catProds[0].image);
                    if (firstImg) {
                      image = firstImg;
                    }
                  }
                }
              }
            }
          } catch (catErr) {
            console.warn(`[SEO Middleware] Error inesperado en categoría ${targetCategoryParam}:`, catErr);
          }
        }
      }
    } else {
      const code = storeRes ? storeRes.status : "NETWORK_ERROR";
      console.error(
        `[SEO Middleware] Error final al obtener metadatos para ${slug} (status: ${code}). Usando metadatos por defecto.`,
      );
    }
  } catch (err) {
    console.error("[SEO Middleware] Error inesperado procesando metadatos:", err);
  }

  return { meta: { title, description, image, canonicalUrl } };
}

export async function resolveSeoMetadata(
  params: SeoResolveParams,
  env: SeoEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<SeoMetadata> {
  const result = await resolveSeoResult(params, env, fetchImpl);
  return result.meta;
}

export function injectSeoMetaTags(baseHtml: string, meta: SeoMetadata): string {
  const escTitle = escapeHtmlAttr(meta.title);
  const escDescription = escapeHtmlAttr(meta.description);
  const escImage = escapeHtmlAttr(meta.image);
  const escCanonical = escapeHtmlAttr(meta.canonicalUrl);

  let html = baseHtml;
  html = html.replace(/<title>.*?<\/title>/gi, `<title>${escTitle}</title>`);
  html = html.replace(
    /<meta name="description" content=".*?"\s*\/?>/gi,
    `<meta name="description" content="${escDescription}" />`,
  );
  html = html.replace(
    /<meta property="og:title" content=".*?"\s*\/?>/gi,
    `<meta property="og:title" content="${escTitle}" />`,
  );
  html = html.replace(
    /<meta property="og:description" content=".*?"\s*\/?>/gi,
    `<meta property="og:description" content="${escDescription}" />`,
  );
  html = html.replace(
    /<meta property="og:image" content=".*?"\s*\/?>/gi,
    `<meta property="og:image" content="${escImage}" />\n    <meta property="og:image:secure_url" content="${escImage}" />`,
  );
  html = html.replace(
    /<meta property="og:url" content=".*?"\s*\/?>/gi,
    `<meta property="og:url" content="${escCanonical}" />`,
  );
  html = html.replace(
    /<meta name="twitter:title" content=".*?"\s*\/?>/gi,
    `<meta name="twitter:title" content="${escTitle}" />`,
  );
  html = html.replace(
    /<meta name="twitter:description" content=".*?"\s*\/?>/gi,
    `<meta name="twitter:description" content="${escDescription}" />`,
  );
  html = html.replace(
    /<meta name="twitter:image" content=".*?"\s*\/?>/gi,
    `<meta name="twitter:image" content="${escImage}" />`,
  );
  return html;
}

export async function renderSeoHtml(
  baseHtml: string,
  params: SeoResolveParams,
  env: SeoEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const meta = await resolveSeoMetadata(params, env, fetchImpl);
  return injectSeoMetaTags(baseHtml, meta);
}
