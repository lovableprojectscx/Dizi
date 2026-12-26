/**
 * @file t.$slug.tsx
 * @description Ruta pública del Catálogo Digital de una tienda (/t/:slug) en TanStack Router.
 * Gestiona la carga de datos con verificación de caché inteligente (Zero-Egress),
 * configuración dinámica de meta tags para SEO / Open Graph y renderizado del catálogo interactivo.
 */

import { useState, useEffect, useRef } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Clock } from "lucide-react";
import { PublicCatalog } from "@/components/public/PublicCatalog";
import { PausedStorePage } from "@/components/public/PausedStorePage";
import { StoreErrorComponent } from "@/components/public/StoreErrorComponent";
import { invokePublicRpcWithRetry, publicSelectProducts } from "@/lib/public-supabase";
import { toCdnUrl, getThumbnailUrl } from "@/lib/image-utils";
import { findCategoryByParam, cleanCategoryName, getCategorySlug } from "@/lib/category-link";
import { resolveProfileTags } from "@/lib/profile-tags";
import { parsePriceBounds } from "@/lib/price-filter";
import type { Store } from "@/lib/types";

/**
 * Obtiene la copia en caché local de la tienda si existe.
 */
export function getLocalStoreCache(slug: string): Store | null {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      localStorage.getItem(`dizi_store_cache_${slug}`) ||
      sessionStorage.getItem(`dizi_store_cache_${slug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const cachedStore = parsed?.store || null;
    // F61 (RF-61.5): Descartar copias viejas sin `estiloAnterior` booleano para evitar
    // que tiendas con estilo anterior se pinten con estilo nuevo antes del refresco.
    if (!cachedStore || typeof cachedStore.estiloAnterior !== "boolean") {
      return null;
    }
    return cachedStore;
  } catch {
    return null;
  }
}

/**
 * Definición de la ruta de TanStack Router para `/t/$slug`.
 * Configura tiempos de retención en caché (`staleTime: 5 min`, `gcTime: 15 min`),
 * cargador de datos (`loader`), generador de metadatos SEO (`head`) y pantalla de error.
 */
export const Route = createFileRoute("/t/$slug/{-$categoria}")({
  staleTime: 5 * 60 * 1000, // 5 minutos de caché en memoria TanStack Router
  gcTime: 15 * 60 * 1000, // 15 minutos antes de recolectar basura
  loader: async ({ params }) => {
    // Si existe copia guardada en caché local, devolverla de inmediato para renderizado instantáneo
    const cachedStore = getLocalStoreCache(params.slug);
    if (cachedStore) {
      return { store: cachedStore, isFromCache: true };
    }

    // Sin copia en caché: realizar carga directa con reintentos automáticos
    const store = await fetchStoreBySlug(params.slug);
    return { store, isFromCache: false };
  },
  head: ({ params, loaderData, search }: any) => {
    const store = loaderData?.store;
    const targetProductId = (search as any)?.p || (search as any)?.producto;
    const targetCatParam = params.categoria || (search as any)?.c || (search as any)?.categoria;
    const product = store?.products?.find((p: any) => p.id === targetProductId);

    const getValidImageUrl = (url?: string | null) => {
      if (!url || typeof url !== "string" || !url.trim()) return null;
      const clean = url.trim();
      if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
      if (clean.startsWith("/")) return `https://dizi.idenza.site${clean}`;
      return `https://dizi.idenza.site/${clean}`;
    };

    let title = store ? `${store.name} · Catálogo Digital` : `Catálogo · ${params.slug}`;
    let description = store
      ? `Explora nuestro catálogo digital y realiza tus pedidos directo por WhatsApp con ${store.name}.`
      : `Catálogo digital de ${params.slug}`;
    let image =
      getValidImageUrl(store?.bannerImage) ||
      getValidImageUrl(store?.logo) ||
      "https://dizi.idenza.site/images/og-image.png";

    let canonicalUrl = `https://dizi.idenza.site/t/${params.slug}`;

    if (product) {
      title = `${product.name} — ${store?.name || params.slug}`;
      if (product.price) {
        title += ` | S/ ${product.price.toFixed(2)}`;
      }
      description =
        product.description ||
        `Mira ${product.name} en el catálogo digital de ${store?.name || params.slug}. Pedidos por WhatsApp.`;
      image = getValidImageUrl(product.image) || image;
      canonicalUrl = `https://dizi.idenza.site/t/${params.slug}?p=${encodeURIComponent(targetProductId)}`;
    } else if (targetCatParam && store?.categories) {
      const matchedCat = findCategoryByParam(store.categories, targetCatParam);
      if (matchedCat) {
        const catName = matchedCat.id === "sale" ? "Ofertas" : cleanCategoryName(matchedCat.name);
        title = `${catName} — ${store?.name || params.slug}`;
        description = `Mira ${catName} en el catálogo de ${store?.name || params.slug}. Pedidos por WhatsApp.`;
        const catSlug =
          matchedCat.id === "sale" ? "ofertas" : getCategorySlug(store.categories, matchedCat);
        canonicalUrl = `https://dizi.idenza.site/t/${params.slug}/${encodeURIComponent(catSlug)}`;

        const catProd =
          matchedCat.id === "sale"
            ? store.products?.find((p: any) => p.isOnSale && p.image)
            : store.products?.find((p: any) => p.categoryId === matchedCat.id && p.image);
        if (catProd?.image) {
          image = getValidImageUrl(catProd.image) || image;
        }
      }
    }

    const firstBanner = store?.bannerImage ? store.bannerImage.split("|||")[0].trim() : null;
    const firstProductImg = store?.products?.[0]?.image ? store.products[0].image.trim() : null;
    const preloadTarget =
      (firstBanner ? toCdnUrl(firstBanner) : null) ||
      (firstProductImg ? getThumbnailUrl(firstProductImg) : null);
    const preloadImage = preloadTarget ? getValidImageUrl(preloadTarget) : null;

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "Dizi" },
        { property: "og:url", content: canonicalUrl },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:image", content: image },
        { property: "og:image:secure_url", content: image },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: image },
        ...(store?.paused ? [{ name: "robots", content: "noindex, nofollow" }] : []),
      ],
      links: preloadImage
        ? [
            {
              rel: "preload",
              as: "image",
              href: preloadImage,
              fetchPriority: "high",
            },
          ]
        : [],
    };
  },
  component: StorePublic,
  errorComponent: StoreErrorComponent,
});

/**
 * Carga los datos de una tienda por su slug desde la base de datos de Supabase.
 *
 * El renderizado instantáneo desde caché local (`dizi_store_cache_<slug>`) lo maneja el
 * `loader` de la ruta mediante `getLocalStoreCache`, y `StorePublic` ejecuta esta función
 * en segundo plano para traer la versión fresca vía RPC `get_public_store` (con reintentos
 * y fallback puntual a `publicSelectProducts` si faltan imágenes).
 *
 * @param slug Identificador URL único de la tienda.
 * @param pageLimit Cantidad inicial de productos a cargar (por defecto 36).
 * @returns Promesa con el objeto `Store` o null si no se encuentra.
 */
async function fetchStoreBySlug(slug: string, pageLimit: number = 36): Promise<Store | null> {
  const { data, error } = await invokePublicRpcWithRetry("get_public_store", {
    store_slug: slug,
    page_limit: pageLimit,
    page_offset: 0,
  });

  if (error) {
    console.error("[fetchStoreBySlug] RPC error final:", error);
    throw new Error(error.message || `DB Error: ${error.status || error.code || "Conexión fallida"}`);
  }
  if (!data) return null;

    // Fallback: Si las imágenes de producto no llegaron por alguna incompatibilidad en RPC, cargarlas directamente
    let productsWithImages = data.products || [];
    if (
      productsWithImages.length > 0 &&
      productsWithImages.every((p: any) => p.image === undefined || p.image === "")
    ) {
      const productIds = productsWithImages.map((p: any) => p.id);
      const { data: realProducts, error: pError } = await publicSelectProducts<Array<{ id: string; image: string }>>({
        select: "id,image",
        id: `in.(${productIds.join(",")})`,
      });

      if (!pError && realProducts) {
        const imageMap = new Map(realProducts.map((p: any) => [p.id, p.image]));
        productsWithImages = productsWithImages.map((p: any) => ({
          ...p,
          image: imageMap.get(p.id) || "",
        }));
      }
    }

    const storeResult: Store = {
      id: data.id,
      slug: data.slug,
      name: data.name,
      phone: data.phone || "",
      countryCode: data.country_code || "51",
      countryIso: data.country_iso || "PE",
      logo: data.logo,
      plan: data.plan,
      model: data.model,
      brandColor: data.brand_color,
      bgColor: data.bg_color,
      cardBg: data.auto_contrast === true ? (data.card_bg ?? undefined) : undefined,
      textColor: data.text_color,
      bannerImage: data.banner_image,
      bannerTitle: data.banner_title,
      bannerStyle: data.banner_style ?? "direct",
      niche: data.niche ?? "general",
      catalogTypography: data.catalog_typography ?? "sans",
      cardStyle: data.card_style ?? "standard",
      accentColor: data.accent_color ?? null,
      borderRadius: data.border_radius ?? null,
      imgShape: data.img_shape ?? null,
      photoFormat: data.photo_format ?? null,
      photo_format: data.photo_format ?? null,
      isDark: typeof data.is_dark === "boolean" ? data.is_dark : undefined,
      ownerId: data.owner_id,
      active: data.active,
      isPublished: data.is_published,
      createdAt: data.created_at,
      whatsappClicks: data.whatsapp_clicks || 0,
      views: data.views || 0,
      priceFilterEnabled: data.price_filter_enabled ?? false,
      priceBounds: parsePriceBounds(data.price_bounds),
      libroReclamacionesActivo: data.libro_reclamaciones_activo ?? false,
      empresaRuc: data.empresa_ruc ?? undefined,
      empresaRazonSocial: data.empresa_razon_social ?? undefined,
      empresaDireccion: data.empresa_direccion ?? undefined,
      planExpiresAt: data.plan_expires_at ?? undefined,
      subscriptionStatus: data.subscription_status ?? "trial",
      cancelledAt: data.cancelled_at ?? undefined,
      cancelReason: data.cancel_reason ?? undefined,
      planDurationMonths: data.plan_duration_months ?? undefined,
      bioDescription: data.bio_description ?? undefined,
      locationLat: data.location_lat ? Number(data.location_lat) : undefined,
      locationLng: data.location_lng ? Number(data.location_lng) : undefined,
      locationAddress: data.location_address ?? undefined,
      profileTags: resolveProfileTags(data.profile_tags),
      showMap: data.show_map ?? true,
      quickLinks: data.quick_links ?? [],
      bioLinksEnabled: data.bio_links_enabled ?? false,
      bioLogo: data.bio_logo ?? undefined,
      bioBanner: data.bio_banner ?? undefined,
      bioTheme: data.bio_theme ?? "default",
      bioTypography: data.bio_typography ?? "sans",
      bioShowCatalogButton: data.bio_show_catalog_button ?? null,
      bioButtonStyle:
        data.bio_button_style === "rounded-full"
          ? "pill-solid"
          : (data.bio_button_style ?? "pill-solid"),
      bioButtonColor: data.bio_button_color ?? undefined,
      bioButtonTextColor: data.bio_button_text_color ?? undefined,
      bioBgImage: data.bio_bg_image ?? undefined,
      bioBgColor: data.bio_bg_color ?? undefined,
      bannerTagline: data.banner_tagline,
      bannerBottomTag: data.banner_bottom_tag,
      showDiziBranding: data.show_dizi_branding ?? (data.plan === "semilla" ? true : false),
      estiloAnterior: Boolean(data.estilo_anterior),
      autoContrast: Boolean(data.auto_contrast),
      promoBarEnabled: data.promo_bar_enabled ?? false,
      promoBarText: data.promo_bar_text ?? "",
      promoBarActionType: data.promo_bar_action_type ?? "none",
      promoBarActionValue: data.promo_bar_action_value ?? "",
      promoBarBgColor: data.promo_bar_bg_color ?? undefined,
      promoBarTextColor: data.promo_bar_text_color ?? undefined,
      promoBarIsMarquee: data.promo_bar_is_marquee ?? false,
      paused: Boolean(data.paused),
      showFeatured: data.show_featured ?? true,
      showDiscountPct: data.show_discount_pct ?? false,
      wholesaleEnabled: data.wholesale_enabled ?? false,
      orderLinkEnabled: data.order_link_enabled ?? false,
      mainSellerName: data.main_seller_name ?? undefined,
      mainSellerActive: data.main_seller_active !== undefined ? Boolean(data.main_seller_active) : true,
      sellers: Array.isArray(data.sellers)
        ? data.sellers.map((s: any) => ({
            id: s.id,
            name: s.name,
            phone: s.phone,
            countryIso: s.country_iso ?? s.countryIso ?? "PE",
            active: s.active ?? true,
          }))
        : [],
      totalProductsCount: data.total_products_count !== undefined ? Number(data.total_products_count) : (productsWithImages?.length || 0),
      categories: (data.categories || []).map((c: any) => ({
        id: c.id,
        name: c.name,
        productCount: c.product_count !== undefined ? Number(c.product_count) : undefined,
      })),
      products: (productsWithImages || [])
        .map((p: any) => ({
          id: p.id,
          name: p.name,
          price: Number(p.price),
          categoryId: p.category_id,
          image: p.image || "",
          cardImageExt: p.card_image_ext === "webp" || p.card_image_ext === "jpg" ? p.card_image_ext : null,
          description: p.description,
          isOnSale: p.is_on_sale,
          originalPrice: p.original_price ? Number(p.original_price) : undefined,
          visible: p.visible,
          isSample: p.is_sample,
          sortOrder: p.sort_order !== null && p.sort_order !== undefined ? Number(p.sort_order) : 0,
          variations: Array.isArray(p.variations) ? p.variations : [],
          wholesaleTiers: Array.isArray(p.wholesale_tiers) ? p.wholesale_tiers : [],
          createdAt: p.created_at,
        }))
        .sort((a: any, b: any) => {
          if ((a.sortOrder ?? 0) !== (b.sortOrder ?? 0)) {
            return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
          }
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        }),
    };

    if (typeof window !== "undefined") {
      try {
        const cachePayload = {
          store: storeResult,
          updated_at: data.updated_at || (storeResult as any).updatedAt || new Date().toISOString(),
          ts: Date.now(),
          verifiedAt: Date.now(),
        };
        localStorage.setItem(`dizi_store_cache_${slug}`, JSON.stringify(cachePayload));
        sessionStorage.setItem(`dizi_store_cache_${slug}`, JSON.stringify(cachePayload));
      } catch {}
    }

    return storeResult;
}

/**
 * Componente principal renderizado para la ruta `/t/$slug`.
 * Valida si la tienda existe y se encuentra activa antes de renderizar `PublicCatalog`.
 */
function StorePublic() {
  const { slug, categoria } = Route.useParams();
  const loaderData = Route.useLoaderData();
  const [store, setStore] = useState<Store | null>(loaderData.store);
  const [showCachedNotice, setShowCachedNotice] = useState<boolean>(false);

  // Rastrear el estado de montaje del componente para no descartar
  // peticiones en vuelo ante re-renders o StrictMode
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Rastrear el slug para que cambiar sólo de categoría no reemplace 'store'
  // ni reinicie los productos cargados bajo demanda en PublicCatalog
  const currentSlugRef = useRef<string>(slug);
  const refreshedStoreSlugsRef = useRef<Set<string>>(
    new Set(!loaderData.isFromCache ? [slug] : [])
  );

  // Sincronizar store SOLO cuando cambia de tienda (slug diferente)
  useEffect(() => {
    if (currentSlugRef.current !== slug) {
      currentSlugRef.current = slug;
      setStore(loaderData.store);
      if (!loaderData.isFromCache) {
        refreshedStoreSlugsRef.current.add(slug);
      }
    }
  }, [slug, loaderData.store, loaderData.isFromCache]);

  // Refresco en segundo plano: SOLO depende de [slug]
  // para que cambiar de categoría mientras la petición está en vuelo NO aborte la actualización
  const isFromCacheRef = useRef<boolean>(loaderData.isFromCache);
  isFromCacheRef.current = loaderData.isFromCache;

  useEffect(() => {
    if (isFromCacheRef.current && !refreshedStoreSlugsRef.current.has(slug)) {
      refreshedStoreSlugsRef.current.add(slug);
      fetchStoreBySlug(slug)
        .then((freshStore) => {
          if (!isMountedRef.current) return;
          if (freshStore) {
            setStore(freshStore);
            setShowCachedNotice(false);
          }
        })
        .catch((err) => {
          if (!isMountedRef.current) return;
          console.warn("[StorePublic] Falló refresco en segundo plano; mostrando versión guardada:", err);
          setShowCachedNotice(true);
        });
    }
  }, [slug]);

  if (!store) {
    return (
      <div className="min-h-screen flex items-center justify-center text-center px-4">
        <div>
          <h1 className="text-2xl font-semibold">Tienda no encontrada</h1>
          <p className="text-muted-foreground mt-2">
            No existe una tienda con el enlace <code>/t/{slug}</code>.
          </p>
          <Link to="/" className="mt-4 inline-block text-primary hover:underline">
            Ir al inicio
          </Link>
        </div>
      </div>
    );
  }

  if (!store.active) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 text-center">
        <div>
          <h1 className="text-2xl font-semibold">Tienda suspendida</h1>
          <p className="text-muted-foreground mt-2">
            Este catálogo no está disponible temporalmente.
          </p>
        </div>
      </div>
    );
  }

  if (store.paused) {
    return <PausedStorePage store={store} />;
  }

  return (
    <>
      {showCachedNotice && (
        <div
          data-testid="cached-version-banner"
          className="sticky top-0 z-50 bg-amber-500/10 border-b border-amber-500/20 backdrop-blur-md px-3 py-1.5 text-center text-xs text-amber-800 dark:text-amber-200 flex items-center justify-center gap-1.5 font-medium transition-all"
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Mostrando la última versión guardada</span>
        </div>
      )}
      <PublicCatalog store={store} mode="catalog" initialCategory={categoria} />
    </>
  );
}
