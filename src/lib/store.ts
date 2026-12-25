/**
 * @file store.ts
 * @description Gestión de estado global con Zustand para la plataforma DIZI.
 * Controla la carga y persistencia local de tiendas, catálogo de productos, categorías,
 * estado de suscripciones, impersonación de super-admin y carrito de compras.
 * Sincroniza de forma reactiva y optimista con Supabase (PostgreSQL, Storage y RPC).
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  Category,
  PlanId,
  Product,
  Store,
  Invite,
  SubscriptionStatus,
} from "./types";
import { supabase, uploadBase64ToStorage } from "./supabase";
import { createCard900FromBase64, createThumbnailFromBase64, IMAGE_PRESETS, type CardImageExt } from "./image-utils";
import { toast } from "sonner";
import { hexLuminance } from "./utils";
import { getUserRole } from "./auth";
import { SURVEY_VERSION, type SurveyResponseRecord } from "./survey";
import { diffProduct, toDbPatch, ProductConflictError } from "./product-sync";
import { resolveProfileTags } from "./profile-tags";
import { claimTrialRewards } from "./trial-rewards";
import { checkClockSkew, getClockSkewState } from "./clock-skew";
import { ImageUploadError, classifySaveError, isAuthOrJwtError } from "./save-errors";

/**
 * Invalida el cache público almacenado en `localStorage` y `sessionStorage` para una tienda.
 * Se invoca inmediatamente tras modificar la configuración de la tienda, productos o categorías
 * para que los visitantes vean los cambios al instante sin esperar la expiración natural.
 *
 * @param slug Identificador único (slug) de la tienda.
 */
export function isMissingOriginColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code || "").toUpperCase();
  const msg = (error.message || "").toLowerCase();
  if (code === "PGRST204" || code === "42703") {
    return (
      msg.includes("signup_source") ||
      msg.includes("signup_utm") ||
      msg.includes("signup_city") ||
      msg.includes("column")
    );
  }
  return msg.includes("signup_source") || msg.includes("signup_utm") || msg.includes("signup_city");
}

export function invalidateStorePublicCache(slug?: string | null) {
  if (typeof window === "undefined" || !slug) return;
  try {
    localStorage.removeItem(`dizi_store_cache_${slug}`);
    sessionStorage.removeItem(`dizi_store_cache_${slug}`);
    localStorage.removeItem(`dizi_bio_cache_${slug}`);
    sessionStorage.removeItem(`dizi_bio_cache_${slug}`);
  } catch (e) {
    console.warn("[invalidateStorePublicCache]", e);
  }
}

/**
 * RF-63.6: Devuelve las rutas en Storage (original, _thumb, _c900) asociadas a la imagen principal de un producto.
 */
export function getProductStoragePathsToDelete(
  imageUrl?: string | null,
  cardImageExt?: CardImageExt | null,
): string[] {
  if (!imageUrl || !imageUrl.includes("/public/images/")) return [];
  const parts = imageUrl.split("/public/images/");
  if (parts.length <= 1) return [];
  const imagePath = decodeURIComponent(parts[1].split("?")[0]);
  if (!imagePath) return [];

  const paths = new Set<string>([imagePath]);
  if (imagePath.endsWith(".webp") && !imagePath.endsWith("_thumb.webp")) {
    paths.add(imagePath.replace(/\.webp$/, "_thumb.webp"));
  }
  if (/\.(webp|jpe?g|png)$/i.test(imagePath) && !/_c900\.(webp|jpe?g|png)$/i.test(imagePath)) {
    paths.add(imagePath.replace(/\.(webp|jpe?g|png)$/i, "_c900.webp"));
    if (cardImageExt && cardImageExt !== "webp") {
      paths.add(imagePath.replace(/\.(webp|jpe?g|png)$/i, `_c900.${cardImageExt}`));
    }
  }
  return Array.from(paths);
}

/**
 * Secuencia por tienda y por campo para descartar respuestas viejas de `updateStore`
 * solo en las claves sobreescritas por un guardado más nuevo (F60).
 */
let globalStoreUpdateSeq = 0;
const storeFieldUpdateSeq = new Map<string, Map<string, number>>();

/**
 * Transforma un registro crudo de la tabla `stores` de PostgreSQL (snake_case)
 * al modelo tipado `Store` en TypeScript (camelCase).
 *
 * Incluye sanitización de reglas de negocio:
 * 1. Detección y normalización de modo oscuro según luminancia del color de fondo (`bg_color`).
 * 2. Limpieza de colores de texto o tarjetas incongruentes (ej: texto oscuro en fondo negro).
 * 3. Normalización de cadenas de banners múltiples separadas por `|||`.
 * 4. Mapeo y ordenamiento cronológico y por `sortOrder` de productos.
 *
 * @param row Fila devuelta por la consulta de Supabase.
 * @returns Objeto `Store` normalizado y sanitizado.
 */
export const mapStoreFromDB = (row: any): Store => {
  const isDarkVal = row.is_dark ?? (row.bg_color ? hexLuminance(row.bg_color) < 0.35 : false);

  // Sanitizar colores desalineados guardados anteriormente en la BD
  let cleanTextColor = row.text_color ?? null;
  if (cleanTextColor) {
    const lumText = hexLuminance(cleanTextColor);
    if (isDarkVal && lumText < 0.45) {
      cleanTextColor = null; // Limpiar texto oscuro guardado por error en modo oscuro
    } else if (!isDarkVal && lumText > 0.65) {
      cleanTextColor = null; // Limpiar texto claro guardado por error en modo claro
    }
  }

  let cleanCardBg = row.card_bg ?? null;
  if (cleanCardBg) {
    const lumCard = hexLuminance(cleanCardBg);
    if (isDarkVal && lumCard > 0.65) {
      cleanCardBg = null; // Limpiar tarjeta clara guardada en modo oscuro
    } else if (!isDarkVal && lumCard < 0.35) {
      cleanCardBg = null; // Limpiar tarjeta oscura guardada en modo claro
    }
  }

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    phone: row.phone || "",
    countryCode: row.country_code || "51",
    countryIso: row.country_iso || "PE",
    logo: row.logo,
    plan: row.plan as PlanId,
    model: row.model,
    brandColor: row.brand_color,
    bgColor: row.bg_color,
    textColor: cleanTextColor,
    banners: Array.isArray(row.banners) && row.banners.length > 0
      ? row.banners
      : typeof row.banner_image === "string" && row.banner_image.includes("|||")
        ? row.banner_image.split("|||").map((b: string) => b.trim()).filter(Boolean)
        : row.banner_image
          ? [row.banner_image]
          : [],
    bannerImage: typeof row.banner_image === "string" && row.banner_image.includes("|||")
      ? row.banner_image
      : Array.isArray(row.banners) && row.banners.length > 0
        ? row.banners.join("|||")
        : row.banner_image,
    bannerTitle: row.banner_title,
    bannerStyle: row.banner_style ?? "direct",
    niche: row.niche ?? "general",
    catalogTypography: row.catalog_typography ?? "sans",
    cardStyle: row.card_style ?? "standard",
    cardBg: cleanCardBg,
    accentColor: row.accent_color ?? null,
    borderRadius: row.border_radius ?? null,
    imgShape: row.img_shape ?? null,
    photoFormat: row.photo_format ?? null,
    isDark: isDarkVal,
    ownerId: row.owner_id,
    active: row.active ?? true,
    isPublished: row.is_published,
    createdAt: row.created_at,
    whatsappClicks: row.whatsapp_clicks || 0,
    views: row.views || 0,
    egressBytes: Number(row.egress_bytes || 0),
    priceFilterEnabled: row.price_filter_enabled ?? false,
    libroReclamacionesActivo: row.libro_reclamaciones_activo ?? false,
    empresaRuc: row.empresa_ruc ?? undefined,
    empresaRazonSocial: row.empresa_razon_social ?? undefined,
    empresaDireccion: row.empresa_direccion ?? undefined,
    planExpiresAt: row.plan_expires_at ?? undefined,
    subscriptionStatus: (row.subscription_status ?? "trial") as SubscriptionStatus,
    cancelledAt: row.cancelled_at ?? undefined,
    cancelReason: row.cancel_reason ?? undefined,
    planDurationMonths: row.plan_duration_months ?? undefined,
    customPrice:
      row.custom_price !== null && row.custom_price !== undefined
        ? Number(row.custom_price)
        : undefined,
    bioDescription: row.bio_description ?? undefined,
    locationLat: row.location_lat ? Number(row.location_lat) : undefined,
    locationLng: row.location_lng ? Number(row.location_lng) : undefined,
    locationAddress: row.location_address ?? undefined,
    profileTags: resolveProfileTags(row.profile_tags),
    showMap: row.show_map ?? true,
    showDiziBranding: row.show_dizi_branding ?? (row.plan === "semilla" ? true : false),
    estiloAnterior: Boolean(row.estilo_anterior),
    autoContrast: Boolean(row.auto_contrast),
    esInterna: Boolean(row.es_interna),
    referredBy: row.referred_by ?? null,
    referralRewarded: row.referral_rewarded ?? false,
    quickLinks: row.quick_links ?? [],
    bioLinksEnabled: row.bio_links_enabled ?? false,
    bioLogo: row.bio_logo ?? undefined,
    bioBanner: row.bio_banner ?? undefined,
    bioTheme: row.bio_theme ?? "default",
    bioTypography: row.bio_typography ?? "sans",
    bioShowCatalogButton: row.bio_show_catalog_button ?? null,
    bioButtonStyle:
      row.bio_button_style === "rounded-full" ? "pill-solid" : (row.bio_button_style ?? "pill-solid"),
    bioButtonColor: row.bio_button_color ?? undefined,
    bioButtonTextColor: row.bio_button_text_color ?? undefined,
    bioBgImage: row.bio_bg_image ?? undefined,
    bioBgColor: row.bio_bg_color ?? undefined,
    bannerTagline: row.banner_tagline,
    bannerBottomTag: row.banner_bottom_tag,
    promoBarEnabled: row.promo_bar_enabled ?? false,
    promoBarText: row.promo_bar_text ?? "",
    promoBarActionType: row.promo_bar_action_type ?? "none",
    promoBarActionValue: row.promo_bar_action_value ?? "",
    promoBarBgColor: row.promo_bar_bg_color ?? null,
    promoBarTextColor: row.promo_bar_text_color ?? null,
    promoBarIsMarquee: row.promo_bar_is_marquee ?? false,
    onboardingCompleted: row.onboarding_completed ?? false,
    termsAcceptedAt: row.terms_accepted_at ?? null,
    requestedPlan: row.requested_plan ?? null,
    signupSource: row.signup_source ?? null,
    signupUtm: row.signup_utm ?? null,
    signupCity: row.signup_city ?? null,
    showFeatured: row.show_featured ?? true,
    showDiscountPct: row.show_discount_pct ?? false,
    wholesaleEnabled: row.wholesale_enabled ?? false,
    orderLinkEnabled: row.order_link_enabled ?? false,
    mainSellerName: row.main_seller_name ?? undefined,
    mainSellerActive: row.main_seller_active !== undefined ? Boolean(row.main_seller_active) : true,
    sellers: Array.isArray(row.sellers)
      ? row.sellers.map((s: any) => ({
          id: s.id,
          name: s.name,
          phone: s.phone,
          countryIso: s.country_iso ?? s.countryIso ?? "PE",
          active: s.active ?? true,
        }))
      : [],
    categories: (row.categories || []).map((c: any) => ({ id: c.id, name: c.name })),
    products: (row.products || [])
      .map((p: any) => ({
        id: p.id,
        name: p.name,
        price: p.price !== null && p.price !== undefined ? Number(p.price) : null,
        categoryId: p.category_id,
        image: p.image,
        cardImageExt: p.card_image_ext === "webp" || p.card_image_ext === "jpg" ? p.card_image_ext : null,
        description: p.description,
        isOnSale: p.is_on_sale,
        originalPrice:
          p.original_price !== null && p.original_price !== undefined
            ? Number(p.original_price)
            : null,
        visible: p.visible,
        isSample: p.is_sample,
        sortOrder: p.sort_order !== null && p.sort_order !== undefined ? Number(p.sort_order) : 0,
        tags: Array.isArray(p.tags) ? p.tags : [],
        variations: Array.isArray(p.variations) ? p.variations : [],
        wholesaleTiers: Array.isArray(p.wholesale_tiers) ? p.wholesale_tiers : [],
        createdAt: p.created_at,
        version: p.version !== null && p.version !== undefined ? Number(p.version) : 1,
        updatedAt: p.updated_at,
      }))
      .sort((a: any, b: any) => {
        if ((a.sortOrder ?? 0) !== (b.sortOrder ?? 0)) {
          return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
        }
        const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        const valA = isNaN(dateA) ? 0 : dateA;
        const valB = isNaN(dateB) ? 0 : dateB;
        return valB - valA; // newest first
      }),
  };
};

/**
 * Definición del estado y las acciones del store principal `useApp`.
 */
interface AppState {
  /** Lista de tiendas accesibles para el usuario actual */
  stores: Store[];
  /** ID de la tienda seleccionada actualmente en el panel de administración */
  currentStoreId: string | null;
  /** Identificador de sesión en modo impersonación por el super-admin */
  impersonatedBy: string | null;
  /** Mensaje de error en la última sincronización con Supabase (si ocurrió) */
  fetchError: string | null;
  /** Error de sesión vencida o reloj desfasado para aviso fijo en el panel (RF-64.1 / RF-64.2 / RF-64.6) */
  sessionError: "clock_skew" | "session_expired" | null;
  /** Limpia el aviso de sesión vencida */
  clearSessionError: () => void;
  /** Timestamp de la última sincronización exitosa para control de caché */
  lastFetched: number | null;
  /** Indica si hay una revalidación de datos en segundo plano activa (SWR, RF-44.1 / RF-44.2) */
  isValidating?: boolean;

  /** Carga las tiendas del usuario desde Supabase con caché y revalidación (SWR) */
  fetchData: (force?: boolean) => Promise<void>;
  /** Obtiene la versión más reciente de un producto directamente de la base de datos (RF-44.3) */
  fetchProductFresh: (storeId: string, productId: string) => Promise<Product | null>;
  /** Fuerza la sincronización inmediata de debounces pendientes antes de recargar o revalidar (Riesgo 2) */
  flushPendingDebounces: (storeId?: string) => Promise<void>;
  /** Cambia la tienda activa en el panel */
  setCurrentStore: (id: string | null) => void;
  /** Actualiza la configuración de una tienda, subiendo imágenes a Supabase Storage si son base64 */
  updateStore: (id: string, patch: Partial<Store>) => Promise<void>;
  /** Registra una nueva tienda llamando al RPC `initialize_store` */
  addStore: (store: Store) => void;
  /** Crea un nuevo token de invitación de plan en la tabla `invites` */
  addInvite: (invite: Omit<Invite, "createdAt">) => Promise<void>;
  /** Canjea una invitación llamando al RPC `activate_subscription_with_invite` */
  markInviteUsed: (token: string, storeId?: string) => Promise<void>;
  /** Cancela la suscripción de una tienda, conservando el plan y venciendo la vigencia */
  cancelSubscription: (storeId: string, reason?: string) => Promise<void>;
  /** Extiende la vigencia del plan de una tienda en N meses adicionales */
  extendSubscription: (storeId: string, monthsToAdd: number) => Promise<void>;
  /** Inserta o actualiza un producto con diffing y versión optimista */
  upsertProduct: (storeId: string, product: Product, baseProduct?: Product) => Promise<Product | void>;
  /** Elimina un producto y limpia sus imágenes en Supabase Storage */
  deleteProduct: (storeId: string, productId: string) => void;
  /** Alterna la visibilidad pública de un producto */
  toggleProductVisible: (storeId: string, productId: string, expectedVersion?: number) => Promise<void>;
  /** Intercambia el orden visual de dos productos con debounce de sincronización */
  swapProductsOrder: (storeId: string, index1: number, index2: number) => Promise<void>;
  /** Inserta o renombra una categoría de la tienda */
  upsertCategory: (storeId: string, cat: Category) => Promise<Category | void>;
  /** Elimina una categoría de la tienda */
  deleteCategory: (storeId: string, catId: string) => void;
  /** Mueve todos los productos de una categoría a otra y luego elimina la categoría origen */
  moveProductsAndDeleteCategory: (storeId: string, fromCatId: string, toCatId: string) => Promise<boolean>;
  /** Modifica el plan de una tienda mediante el RPC `activate_subscription` */
  setPlan: (
    storeId: string,
    plan: PlanId,
    durationMonths?: number,
    customPrice?: number,
    keepExpiration?: boolean,
    manualExpiration?: string,
  ) => Promise<void>;
  /** Concede un periodo de prueba gratuito a una tienda */
  setTrialPlan: (storeId: string, plan: PlanId, durationDays?: number) => Promise<void>;
  /** Extiende inmediatamente la fecha de vencimiento de la prueba Pro al otorgar logros (F55) */
  applyGrantedTrialDays: (storeId: string, daysAdded: number) => void;
  /** Alterna el estado activo/desactivado de la tienda */
  toggleStoreActive: (storeId: string) => void;
  /** Inicia la sesión en modo suplantación (impersonation) para soporte técnico */
  startImpersonation: (storeId: string) => void;
  /** Finaliza el modo suplantación y restaura la vista regular */
  stopImpersonation: () => void;
  /** Incrementa el contador de clics hacia WhatsApp de la tienda */
  incWhatsappClicks: (storeId: string) => void;
  /** Incrementa el contador de visitas recibidas en el catálogo */
  incViews: (storeId: string) => void;
  /** Elimina definitivamente una tienda y sus datos en cascada */
  deleteStore: (storeId: string) => Promise<void>;
  /** Envía las respuestas de la encuesta de calidad (F43) */
  submitSurvey: (
    storeId: string,
    version: string,
    answers: Record<string, any>
  ) => Promise<SurveyResponseRecord>;
  /** Obtiene la respuesta de encuesta guardada para la tienda actual y versión */
  getMySurveyResponse: (
    storeId: string,
    version?: string
  ) => Promise<SurveyResponseRecord | null>;
  /** Lista todas las respuestas de encuestas con datos de tienda para super admin */
  listSurveyResponses: () => Promise<SurveyResponseRecord[]>;
  /** Aplica el beneficio de 15 días desde el panel super admin */
  applySurveyReward: (responseId: string) => Promise<SurveyResponseRecord>;
  /** Rechaza un beneficio desde el panel super admin */
  rejectSurveyReward: (responseId: string) => Promise<SurveyResponseRecord>;
}

let productDebounceTimer: any = null;
const pendingProductIds = new Map<string, string>(); // Map<productId, storeId>

const uid = () => Math.random().toString(36).slice(2, 10);

// Limpia claves de versiones anteriores del store para liberar localStorage
if (typeof window !== "undefined") {
  ["dizi-catalogos-v1"].forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {}
  });
}

/**
 * Extrae la ruta relativa de un archivo en Supabase Storage (bucket 'images'),
 * validando que pertenezca estrictamente al subdirectorio del comercio (`${storeId}/`).
 */
export function extractStoragePath(url: string | null | undefined, storeId: string): string | null {
  if (!url || typeof url !== "string") return null;
  if (!url.includes("/public/images/")) return null;
  const parts = url.split("/public/images/");
  if (parts.length < 2) return null;
  const cleanPath = decodeURIComponent(parts[1].split("?")[0]);
  if (!cleanPath.startsWith(`${storeId}/`)) return null;
  return cleanPath;
}

/**
 * Obtiene el conjunto de todas las rutas de Supabase Storage que permanecen activamente
 * referenciadas por cualquiera de los campos de imagen de la tienda tras aplicar el parche.
 * Protege contra el borrado accidental de fotos compartidas (ej. cuando `bioLogo` se sincroniza
 * con `store.logo`, o `bioBanner` con `store.bannerImage`).
 */
export function getActiveReferencedPaths(store: Record<string, any>, storeId: string): Set<string> {
  const referenced = new Set<string>();
  const add = (val: any) => {
    if (!val) return;
    if (typeof val === "string") {
      const p = extractStoragePath(val, storeId);
      if (p) referenced.add(p);
    }
  };

  // 1. logo
  add(store.logo);

  // 2. bioLogo / bio_logo
  add(store.bioLogo);
  add(store.bio_logo);

  // 3. bioBanner / bio_banner
  add(store.bioBanner);
  add(store.bio_banner);

  // 4. bioBgImage / bio_bg_image
  add(store.bioBgImage);
  add(store.bio_bg_image);

  // 5. bannerImage / banner_image (partes separadas por '|||')
  const bannerImgStr = store.bannerImage || store.banner_image;
  if (typeof bannerImgStr === "string") {
    bannerImgStr.split("|||");
    bannerImgStr.split("|||").forEach((part: string) => add(part.trim()));
  }

  // 6. banners (array)
  if (Array.isArray(store.banners)) {
    store.banners.forEach((b: any) => add(b));
  }

  // 7. products & product variations
  if (Array.isArray(store.products)) {
    store.products.forEach((pr: any) => {
      add(pr.image);
      if (pr.image) {
        getProductStoragePathsToDelete(pr.image, pr.cardImageExt).forEach((derived) => {
          if (derived.startsWith(`${storeId}/`)) referenced.add(derived);
        });
      }
      if (Array.isArray(pr.variations)) {
        pr.variations.forEach((v: any) => add(v.image));
      }
    });
  }

  return referenced;
}

/**
 * Filtra la lista de archivos candidatos a eliminar, descartando aquellos que continúen
 * siendo referenciados en cualquier campo de la tienda tras la actualización.
 */
export function filterSafeFilesToDelete(
  filesToDelete: string[],
  storeAfterPatch: Record<string, any>,
  storeId: string
): string[] {
  const activePaths = getActiveReferencedPaths(storeAfterPatch, storeId);
  return Array.from(new Set(filesToDelete)).filter((filePath) => !activePaths.has(filePath));
}

async function tryRefreshSessionOnce(): Promise<boolean> {
  try {
    const auth = supabase?.auth as any;
    if (!auth || typeof auth.refreshSession !== "function") return false;
    const { data, error } = await auth.refreshSession();
    return !error && Boolean(data?.session);
  } catch {
    return false;
  }
}

async function runWithSessionRetry<T>(
  fn: () => Promise<T>,
  onSessionExpired: (kind: "clock_skew" | "session_expired") => void,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isAuthOrJwtError(err)) throw err;
    const refreshed = await tryRefreshSessionOnce();
    if (refreshed) {
      try {
        return await fn();
      } catch (retryErr) {
        if (isAuthOrJwtError(retryErr)) {
          await checkClockSkew();
          onSessionExpired(getClockSkewState().hasSkew ? "clock_skew" : "session_expired");
        }
        throw retryErr;
      }
    }
    await checkClockSkew();
    onSessionExpired(getClockSkewState().hasSkew ? "clock_skew" : "session_expired");
    throw err;
  }
}

async function uploadStoreImageField(params: {
  storeId: string;
  incomingValue: string | null | undefined;
  currentValue: string | null | undefined;
  buildPath: (index: number, timestamp: number) => string;
  filesToDelete: string[];
  multiPart?: boolean;
  onSessionExpired: (kind: "clock_skew" | "session_expired") => void;
}): Promise<string | null | undefined> {
  const { storeId, incomingValue, currentValue, buildPath, filesToDelete, multiPart, onSessionExpired } = params;

  if (incomingValue === undefined) return undefined;

  if (incomingValue === null) {
    if (typeof currentValue === "string") {
      const parts = multiPart ? currentValue.split("|||").map((b) => b.trim()).filter(Boolean) : [currentValue];
      for (const part of parts) {
        const oldPath = extractStoragePath(part, storeId);
        if (oldPath) filesToDelete.push(oldPath);
      }
    }
    return null;
  }

  const parts = multiPart ? incomingValue.split("|||") : [incomingValue];
  const hasBase64 = parts.some((p) => p.startsWith("data:"));
  if (!hasBase64) return incomingValue;

  await checkClockSkew();

  const uploadedParts = await Promise.all(
    parts.map(async (part, index) => {
      if (!part.startsWith("data:")) return part;
      const timestamp = Date.now();
      return runWithSessionRetry(
        () => uploadBase64ToStorage(part, buildPath(index, timestamp)),
        onSessionExpired,
      );
    }),
  );

  const finalValue = multiPart ? uploadedParts.filter(Boolean).join("|||") : uploadedParts[0];

  if (typeof currentValue === "string") {
    const oldParts = multiPart ? currentValue.split("|||").map((b) => b.trim()).filter(Boolean) : [currentValue];
    const newPathSet = new Set(
      (multiPart ? uploadedParts : [finalValue])
        .map((u) => extractStoragePath(u, storeId))
        .filter((p): p is string => Boolean(p)),
    );
    for (const oldPart of oldParts) {
      const oldPath = extractStoragePath(oldPart, storeId);
      if (oldPath && !newPathSet.has(oldPath)) {
        filesToDelete.push(oldPath);
      }
    }
  }

  return finalValue;
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      stores: [],
      currentStoreId: null,
      impersonatedBy: null,
      fetchError: null,
      sessionError: null,
      clearSessionError: () => set({ sessionError: null }),
      lastFetched: null,
      isValidating: false,

      flushPendingDebounces: async (storeId?: string) => {
        if (productDebounceTimer) {
          clearTimeout(productDebounceTimer);
          productDebounceTimer = null;
        }
        const entries = Array.from(pendingProductIds.entries()).filter(
          ([_, sId]) => !storeId || sId === storeId
        );
        if (entries.length === 0) return;
        for (const [pId] of entries) {
          pendingProductIds.delete(pId);
        }
        const storesState = get().stores;
        await Promise.all(
          entries.map(async ([productId, sId]) => {
            const currentStore = storesState.find((st) => st.id === sId);
            const p = currentStore?.products.find((pr) => pr.id === productId);
            if (!p) return;
            const { data, error } = await supabase
              .from("products")
              .update({ sort_order: p.sortOrder })
              .eq("id", p.id)
              .eq("store_id", sId)
              .select("version, updated_at");
            if (!error && data && data.length > 0) {
              p.version = data[0].version;
              p.updatedAt = data[0].updated_at;
            }
          })
        );
      },

      fetchProductFresh: async (storeId: string, productId: string) => {
        const { data, error } = await supabase
          .from("products")
          .select("*")
          .eq("id", productId)
          .eq("store_id", storeId)
          .maybeSingle();

        if (error || !data) {
          console.error("[fetchProductFresh] Error al obtener producto fresco:", error);
          return null;
        }

        const freshProd: Product = {
          id: data.id,
          name: data.name,
          price: data.price !== null && data.price !== undefined ? Number(data.price) : null,
          categoryId: data.category_id,
          image: data.image,
          cardImageExt: data.card_image_ext === "webp" || data.card_image_ext === "jpg" ? data.card_image_ext : null,
          description: data.description,
          isOnSale: data.is_on_sale,
          originalPrice:
            data.original_price !== null && data.original_price !== undefined
              ? Number(data.original_price)
              : null,
          visible: data.visible,
          isSample: data.is_sample,
          sortOrder:
            data.sort_order !== null && data.sort_order !== undefined
              ? Number(data.sort_order)
              : 0,
          tags: Array.isArray(data.tags) ? data.tags : [],
          variations: Array.isArray(data.variations) ? data.variations : [],
          wholesaleTiers: Array.isArray(data.wholesale_tiers) ? data.wholesale_tiers : [],
          createdAt: data.created_at,
          version: data.version !== null && data.version !== undefined ? Number(data.version) : 1,
          updatedAt: data.updated_at,
        };

        set((state) => ({
          stores: state.stores.map((s) => {
            if (s.id !== storeId) return s;
            const exists = s.products.some((p) => p.id === productId);
            return {
              ...s,
              products: exists
                ? s.products.map((p) => (p.id === productId ? freshProd : p))
                : [...s.products, freshProd],
            };
          }),
        }));

        return freshProd;
      },

      fetchData: async (force = false) => {
        const state = get();

        // En Stale-While-Revalidate: si no es forzado y se consultó hace menos de 5 min, no bloquea
        if (
          !force &&
          state.stores.length > 0 &&
          state.lastFetched &&
          Date.now() - state.lastFetched < 5 * 60 * 1000
        ) {
          console.log("[fetchData] Usando datos de tiendas desde el cache local.");
          return;
        }

        // Antes de revalidar, descargar debounces pendientes (Riesgo 2)
        await get().flushPendingDebounces();

        set({ isValidating: true, fetchError: null });
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const user = sessionData?.session?.user;
          const role = user ? getUserRole(user) : null;

          const runStoresQuery = async () => {
            let query = supabase
              .from("stores")
              .select(
                "*, categories!categories_store_id_fkey(*), products!products_store_id_fkey(*)",
              );

            // Si el usuario es un comerciante (no super_admin), solo cargar sus tiendas
            if (user && role !== "super_admin") {
              query = query.eq("owner_id", user.id);
            }

            const { data, error } = await query;
            if (error) throw error;
            return data;
          };

          const data = await runWithSessionRetry(runStoresQuery, (kind) =>
            set({ sessionError: kind }),
          );

          if (data) {
            const dbStores = data.map((row) => mapStoreFromDB(row));
            const currentId = get().currentStoreId;
            const isValidCurrent = dbStores.some((s) => s.id === currentId);
            const nextCurrentId = isValidCurrent ? currentId : (dbStores[0]?.id || null);

            set({
              stores: dbStores,
              currentStoreId: nextCurrentId,
              fetchError: null,
              sessionError: null,
              lastFetched: Date.now(),
              isValidating: false,
            });
          } else {
            set({ isValidating: false, sessionError: null });
          }
        } catch (err: any) {
          console.error("[fetchData] Supabase error:", err);
          const classified = classifySaveError(err, { context: "load" });
          set({
            fetchError: classified.message,
            isValidating: false,
          });
        }
      },

      setCurrentStore: (id) => set({ currentStoreId: id }),

      updateStore: async (id, patch) => {
        const seq = ++globalStoreUpdateSeq;
        let fieldSeqMap = storeFieldUpdateSeq.get(id);
        if (!fieldSeqMap) {
          fieldSeqMap = new Map<string, number>();
          storeFieldUpdateSeq.set(id, fieldSeqMap);
        }
        for (const key of Object.keys(patch)) {
          if ((patch as Record<string, unknown>)[key] !== undefined) {
            fieldSeqMap.set(key, seq);
          }
        }

        const updatedPatch = { ...patch };
        const currentStore = get().stores.find((st) => st.id === id);
        const filesToDelete: string[] = [];
        const onSessionExpired = (kind: "clock_skew" | "session_expired") =>
          set({ sessionError: kind });

        const storeImageFields: Array<{
          key: "logo" | "bannerImage" | "bioLogo" | "bioBanner" | "bioBgImage";
          currentValue: string | null | undefined;
          multiPart?: boolean;
          buildPath: (index: number, timestamp: number) => string;
        }> = [
          {
            key: "logo",
            currentValue: currentStore?.logo,
            buildPath: (_i, ts) => `${id}/logo_${ts}.webp`,
          },
          {
            key: "bannerImage",
            currentValue: currentStore?.bannerImage || (currentStore as any)?.banner_image,
            multiPart: true,
            buildPath: (i, ts) => `${id}/banners/banner_${i}_${Math.random().toString(36).slice(2, 6)}_${ts}.webp`,
          },
          {
            key: "bioLogo",
            currentValue: currentStore?.bioLogo,
            buildPath: (_i, ts) => `${id}/bio_logo_${ts}.webp`,
          },
          {
            key: "bioBanner",
            currentValue: currentStore?.bioBanner,
            buildPath: (_i, ts) => `${id}/bio_banner_${ts}.webp`,
          },
          {
            key: "bioBgImage",
            currentValue: currentStore?.bioBgImage,
            buildPath: (_i, ts) => `${id}/bio_bg_${ts}.webp`,
          },
        ];

        for (const field of storeImageFields) {
          const incoming = (patch as Record<string, any>)[field.key];
          if (incoming === undefined) continue;
          const uploaded = await uploadStoreImageField({
            storeId: id,
            incomingValue: incoming,
            currentValue: field.currentValue,
            buildPath: field.buildPath,
            filesToDelete,
            multiPart: field.multiPart,
            onSessionExpired,
          });
          (updatedPatch as Record<string, any>)[field.key] = uploaded;
        }

        const dbPatch: any = {};
        if (updatedPatch.slug !== undefined) dbPatch.slug = updatedPatch.slug;
        if (updatedPatch.name !== undefined) dbPatch.name = updatedPatch.name;
        if (updatedPatch.phone !== undefined) dbPatch.phone = updatedPatch.phone;
        if (updatedPatch.countryCode !== undefined) dbPatch.country_code = updatedPatch.countryCode;
        if (updatedPatch.countryIso !== undefined) dbPatch.country_iso = updatedPatch.countryIso;
        if (updatedPatch.logo !== undefined) dbPatch.logo = updatedPatch.logo;
        if (updatedPatch.model !== undefined) dbPatch.model = updatedPatch.model;
        if (updatedPatch.niche !== undefined) dbPatch.niche = updatedPatch.niche;
        if (updatedPatch.brandColor !== undefined) dbPatch.brand_color = updatedPatch.brandColor;
        if ((updatedPatch as any).bgColor !== undefined)
          dbPatch.bg_color = (updatedPatch as any).bgColor;
        if (updatedPatch.textColor !== undefined) dbPatch.text_color = updatedPatch.textColor;
        if ((updatedPatch as any).bannerImage !== undefined) {
          const img = (updatedPatch as any).bannerImage;
          dbPatch.banner_image = img;
          dbPatch.banners = img
            ? img.split("|||").map((b: string) => b.trim()).filter(Boolean)
            : [];
        }
        if ((updatedPatch as any).bannerTitle !== undefined)
          dbPatch.banner_title = (updatedPatch as any).bannerTitle;
        if (updatedPatch.bannerStyle !== undefined) dbPatch.banner_style = updatedPatch.bannerStyle;
        if (updatedPatch.catalogTypography !== undefined)
          dbPatch.catalog_typography = updatedPatch.catalogTypography;
        if (updatedPatch.cardStyle !== undefined) dbPatch.card_style = updatedPatch.cardStyle;
        if (updatedPatch.active !== undefined) dbPatch.active = updatedPatch.active;
        if (updatedPatch.isPublished !== undefined) dbPatch.is_published = updatedPatch.isPublished;
        if (updatedPatch.priceFilterEnabled !== undefined)
          dbPatch.price_filter_enabled = updatedPatch.priceFilterEnabled;
        if (updatedPatch.libroReclamacionesActivo !== undefined)
          dbPatch.libro_reclamaciones_activo = updatedPatch.libroReclamacionesActivo;
        if (updatedPatch.empresaRuc !== undefined) dbPatch.empresa_ruc = updatedPatch.empresaRuc;
        if (updatedPatch.empresaRazonSocial !== undefined)
          dbPatch.empresa_razon_social = updatedPatch.empresaRazonSocial;
        if (updatedPatch.empresaDireccion !== undefined)
          dbPatch.empresa_direccion = updatedPatch.empresaDireccion;
        if (updatedPatch.planExpiresAt !== undefined)
          dbPatch.plan_expires_at = updatedPatch.planExpiresAt;
        if (updatedPatch.subscriptionStatus !== undefined)
          dbPatch.subscription_status = updatedPatch.subscriptionStatus;
        if (updatedPatch.cancelledAt !== undefined) dbPatch.cancelled_at = updatedPatch.cancelledAt;
        if (updatedPatch.cancelReason !== undefined)
          dbPatch.cancel_reason = updatedPatch.cancelReason;
        if (updatedPatch.planDurationMonths !== undefined)
          dbPatch.plan_duration_months = updatedPatch.planDurationMonths;
        if (updatedPatch.customPrice !== undefined) dbPatch.custom_price = updatedPatch.customPrice;
        if (updatedPatch.bioDescription !== undefined)
          dbPatch.bio_description = updatedPatch.bioDescription;
        if (updatedPatch.locationLat !== undefined) dbPatch.location_lat = updatedPatch.locationLat;
        if (updatedPatch.locationLng !== undefined) dbPatch.location_lng = updatedPatch.locationLng;
        if (updatedPatch.locationAddress !== undefined)
          dbPatch.location_address = updatedPatch.locationAddress;
        if (updatedPatch.showMap !== undefined) dbPatch.show_map = updatedPatch.showMap;
        if (updatedPatch.showDiziBranding !== undefined)
          dbPatch.show_dizi_branding = updatedPatch.showDiziBranding;
        if (updatedPatch.estiloAnterior !== undefined)
          dbPatch.estilo_anterior = Boolean(updatedPatch.estiloAnterior);
        if (updatedPatch.autoContrast !== undefined)
          dbPatch.auto_contrast = Boolean(updatedPatch.autoContrast);
        if (updatedPatch.esInterna !== undefined)
          dbPatch.es_interna = Boolean(updatedPatch.esInterna);
        if (updatedPatch.quickLinks !== undefined) dbPatch.quick_links = updatedPatch.quickLinks;
        if (updatedPatch.bioLinksEnabled !== undefined)
          dbPatch.bio_links_enabled = updatedPatch.bioLinksEnabled;
        if (updatedPatch.bioLogo !== undefined) dbPatch.bio_logo = updatedPatch.bioLogo;
        if (updatedPatch.bioBanner !== undefined) dbPatch.bio_banner = updatedPatch.bioBanner;
        if (updatedPatch.bioTheme !== undefined) dbPatch.bio_theme = updatedPatch.bioTheme;
        if (updatedPatch.bioTypography !== undefined)
          dbPatch.bio_typography = updatedPatch.bioTypography;
        if (updatedPatch.bioShowCatalogButton !== undefined)
          dbPatch.bio_show_catalog_button = updatedPatch.bioShowCatalogButton;
        if (updatedPatch.bioButtonStyle !== undefined)
          dbPatch.bio_button_style = updatedPatch.bioButtonStyle;
        if (updatedPatch.bioButtonColor !== undefined)
          dbPatch.bio_button_color = updatedPatch.bioButtonColor;
        if (updatedPatch.bioButtonTextColor !== undefined)
          dbPatch.bio_button_text_color = updatedPatch.bioButtonTextColor;
        if (updatedPatch.bioBgImage !== undefined) dbPatch.bio_bg_image = updatedPatch.bioBgImage;
        if (updatedPatch.bioBgColor !== undefined) dbPatch.bio_bg_color = updatedPatch.bioBgColor;
        if (updatedPatch.bannerTagline !== undefined)
          dbPatch.banner_tagline = updatedPatch.bannerTagline;
        if (updatedPatch.bannerBottomTag !== undefined)
          dbPatch.banner_bottom_tag = updatedPatch.bannerBottomTag;
        if (updatedPatch.referredBy !== undefined) dbPatch.referred_by = updatedPatch.referredBy;
        if (updatedPatch.referralRewarded !== undefined)
          dbPatch.referral_rewarded = updatedPatch.referralRewarded;
        if (updatedPatch.onboardingCompleted !== undefined)
          dbPatch.onboarding_completed = updatedPatch.onboardingCompleted;
        if (updatedPatch.promoBarEnabled !== undefined)
          dbPatch.promo_bar_enabled = updatedPatch.promoBarEnabled;
        if (updatedPatch.promoBarText !== undefined)
          dbPatch.promo_bar_text = updatedPatch.promoBarText;
        if (updatedPatch.promoBarActionType !== undefined)
          dbPatch.promo_bar_action_type = updatedPatch.promoBarActionType;
        if (updatedPatch.promoBarActionValue !== undefined)
          dbPatch.promo_bar_action_value = updatedPatch.promoBarActionValue;
        if (updatedPatch.promoBarBgColor !== undefined)
          dbPatch.promo_bar_bg_color = updatedPatch.promoBarBgColor;
        if (updatedPatch.promoBarTextColor !== undefined)
          dbPatch.promo_bar_text_color = updatedPatch.promoBarTextColor;
        if (updatedPatch.promoBarIsMarquee !== undefined)
          dbPatch.promo_bar_is_marquee = updatedPatch.promoBarIsMarquee;
        if (updatedPatch.cardBg !== undefined) dbPatch.card_bg = updatedPatch.cardBg;
        if (updatedPatch.accentColor !== undefined) dbPatch.accent_color = updatedPatch.accentColor;
        if (updatedPatch.borderRadius !== undefined) dbPatch.border_radius = updatedPatch.borderRadius;
        if (updatedPatch.imgShape !== undefined) dbPatch.img_shape = updatedPatch.imgShape;
        if (updatedPatch.photoFormat !== undefined) dbPatch.photo_format = updatedPatch.photoFormat;
        if (updatedPatch.profileTags !== undefined) {
          dbPatch.profile_tags = resolveProfileTags(updatedPatch.profileTags);
        }
        if (updatedPatch.isDark !== undefined) dbPatch.is_dark = updatedPatch.isDark;
        if (updatedPatch.showFeatured !== undefined)
          dbPatch.show_featured = updatedPatch.showFeatured;
        if (updatedPatch.showDiscountPct !== undefined)
          dbPatch.show_discount_pct = updatedPatch.showDiscountPct;
        if (updatedPatch.wholesaleEnabled !== undefined)
          dbPatch.wholesale_enabled = updatedPatch.wholesaleEnabled;
        if (updatedPatch.orderLinkEnabled !== undefined)
          dbPatch.order_link_enabled = Boolean(updatedPatch.orderLinkEnabled);
        if (updatedPatch.mainSellerName !== undefined)
          dbPatch.main_seller_name = updatedPatch.mainSellerName ? updatedPatch.mainSellerName.trim() : null;
        if (updatedPatch.mainSellerActive !== undefined)
          dbPatch.main_seller_active = Boolean(updatedPatch.mainSellerActive);
        if (updatedPatch.sellers !== undefined) {
          dbPatch.sellers = updatedPatch.sellers.map((s) => ({
            id: s.id,
            name: s.name,
            phone: s.phone,
            country_iso: s.countryIso || (s as any).country_iso || "PE",
            active: s.active ?? true,
          }));
        }

        try {
          if (Object.keys(dbPatch).length > 0) {
            await runWithSessionRetry(async () => {
              const { error: updateError } = await supabase
                .from("stores")
                .update(dbPatch)
                .eq("id", id);
              if (updateError) throw updateError;
            }, onSessionExpired);
          }

          // Tras guardar con éxito la URL nueva en stores, borrar archivos previos que ya no estén en uso
          if (filesToDelete.length > 0) {
            const storeAfterPatch = { ...(currentStore || {}), ...updatedPatch };
            const safeFiles = filterSafeFilesToDelete(filesToDelete, storeAfterPatch, id);
            if (safeFiles.length > 0) {
              try {
                const { error: removeErr } = await supabase.storage
                  .from("images")
                  .remove(safeFiles);
                if (removeErr) {
                  console.warn("[updateStore] Error al eliminar imágenes previas de storage:", removeErr);
                } else {
                  console.log("[updateStore] Imágenes previas eliminadas de storage:", safeFiles);
                }
              } catch (cleanErr) {
                console.warn("[updateStore] Excepción al eliminar imágenes previas de storage:", cleanErr);
              }
            } else {
              console.log("[updateStore] Archivos retenidos: siguen en uso en otros campos de la tienda.");
            }
          }

          // Descartar en memoria SOLO las claves que ya fueron tocadas por un guardado más nuevo (F60)
          const currentFieldSeqMap = storeFieldUpdateSeq.get(id);
          const safePatch: Partial<Store> = {};
          for (const [key, value] of Object.entries(updatedPatch)) {
            if (value !== undefined && (!currentFieldSeqMap || currentFieldSeqMap.get(key) === seq)) {
              (safePatch as Record<string, unknown>)[key] = value;
            }
          }
          if (Object.keys(safePatch).length > 0) {
            set((s) => ({
              stores: s.stores.map((st) => (st.id === id ? { ...st, ...safePatch } : st)),
            }));
          }

          const previousSlug = currentStore?.slug;
          const updatedStore = get().stores.find((st) => st.id === id);
          if (previousSlug) invalidateStorePublicCache(previousSlug);
          if (updatedStore?.slug && updatedStore.slug !== previousSlug) {
            invalidateStorePublicCache(updatedStore.slug);
          }
          if (updatedPatch.slug && updatedPatch.slug !== previousSlug && updatedPatch.slug !== updatedStore?.slug) {
            invalidateStorePublicCache(updatedPatch.slug);
          }

          // Evaluar logros de prueba Pro al actualizar marca (RF-55.7)
          if (updatedStore?.subscriptionStatus === "trial") {
            claimTrialRewards(id).then((res) => {
              if (res.totalDaysAdded > 0) {
                get().applyGrantedTrialDays(id, res.totalDaysAdded);
                get().fetchData(true);
              }
            }).catch(() => {});
          }
        } catch (error) {
          console.error("[updateStore] Error:", error);
          throw error;
        }
      },

      addStore: async (store) => {
        const mainCatId = store.categories[0]?.id || uid();

        try {
          const { error: rpcError } = await supabase.rpc("initialize_store", {
            p_id: store.id,
            p_slug: store.slug,
            p_name: store.name,
            p_phone: store.phone,
            p_country_code: store.countryCode,
            p_plan: store.plan,
            p_owner_id: store.ownerId,
            p_model: store.model,
            p_niche: store.niche,
            p_category_id: mainCatId,
            p_country_iso: store.countryIso || "PE",
          });

          if (rpcError) {
            console.error("[addStore] initialize_store RPC error:", rpcError);
            throw new Error(rpcError.message || "Error al inicializar la tienda en el servidor.");
          }
        } catch (e) {
          console.error("[addStore] Excepción al inicializar tienda:", e);
          throw e;
        }

        // Guardar campos iniciales complementarios tras la inicialización RPC exitosa
        const initialUpdates: any = {};
        if (store.brandColor) initialUpdates.brand_color = store.brandColor;
        if (store.bgColor) initialUpdates.bg_color = store.bgColor;
        if (store.textColor) initialUpdates.text_color = store.textColor;
        if (store.cardBg) initialUpdates.card_bg = store.cardBg;
        if (store.accentColor) initialUpdates.accent_color = store.accentColor;
        if (store.catalogTypography) initialUpdates.catalog_typography = store.catalogTypography;
        if (store.cardStyle) initialUpdates.card_style = store.cardStyle;
        if (store.borderRadius) initialUpdates.border_radius = store.borderRadius;
        if (store.imgShape) initialUpdates.img_shape = store.imgShape;
        if (store.photoFormat !== undefined && store.photoFormat !== null) initialUpdates.photo_format = store.photoFormat;
        if (store.isDark !== undefined && store.isDark !== null) initialUpdates.is_dark = store.isDark;
        if (store.niche) initialUpdates.niche = store.niche;
        if (store.referredBy) initialUpdates.referred_by = store.referredBy;
        if (store.requestedPlan) initialUpdates.requested_plan = store.requestedPlan;
        initialUpdates.onboarding_completed = store.onboardingCompleted ?? true;
        if (store.signupSource) initialUpdates.signup_source = store.signupSource;
        if (store.signupUtm) initialUpdates.signup_utm = store.signupUtm;
        if (store.signupCity) initialUpdates.signup_city = store.signupCity;

        if (Object.keys(initialUpdates).length > 0) {
          let { error: updateError } = await supabase
            .from("stores")
            .update(initialUpdates)
            .eq("id", store.id);

          if (
            updateError &&
            (initialUpdates.signup_source !== undefined ||
              initialUpdates.signup_utm !== undefined ||
              initialUpdates.signup_city !== undefined) &&
            isMissingOriginColumnError(updateError)
          ) {
            const fallbackUpdates = { ...initialUpdates };
            delete fallbackUpdates.signup_source;
            delete fallbackUpdates.signup_utm;
            delete fallbackUpdates.signup_city;
            if (Object.keys(fallbackUpdates).length > 0) {
              const retryRes = await supabase
                .from("stores")
                .update(fallbackUpdates)
                .eq("id", store.id);
              updateError = retryRes.error;
            } else {
              updateError = null;
            }
          }

          if (updateError) {
            console.error("[addStore] Error al guardar brandColor/niche/referredBy:", updateError);
          }
        }

        // No es necesario actualizar las columnas de facturación directamente desde el cliente
        // ya que el RPC 'activate_subscription_with_invite' se encarga de configurarlas en el servidor de forma segura.

        if (store.categories.length > 1) {
          const extraCats = store.categories.slice(1);
          const { error: catError } = await supabase
            .from("categories")
            .insert(extraCats.map((c) => ({ id: c.id, store_id: store.id, name: c.name })));
          if (catError) console.error("[addStore] Extra categories error:", catError);
        }

        if (store.products.length > 0) {
          const { error: prodError } = await supabase.from("products").insert(
            store.products.map((p) => ({
              id: p.id,
              store_id: store.id,
              category_id: p.categoryId,
              name: p.name,
              price: p.price,
              original_price: p.originalPrice,
              image: p.image,
              description: p.description,
              is_on_sale: p.isOnSale,
              visible: p.visible,
              is_sample: p.isSample,
              tags: p.tags || [],
              variations: p.variations || [],
            })),
          );
          if (prodError) {
            console.error("[addStore] Product insert error:", prodError);
            throw prodError;
          }
        }

        const finalStoredStore: Store = {
          ...store,
          plan: store.plan || "semilla",
          onboardingCompleted: store.onboardingCompleted ?? true,
          requestedPlan: store.requestedPlan || undefined,
          signupSource: store.signupSource ?? null,
          signupUtm: store.signupUtm ?? null,
          signupCity: store.signupCity ?? null,
        };
        set((s) => ({ stores: [...s.stores, finalStoredStore] }));
      },

      addInvite: async ({
        token,
        plan,
        durationMonths,
        durationValue,
        durationUnit,
        customPrice,
        notes,
      }) => {
        const { error } = await supabase.from("invites").insert({
          token,
          plan,
          duration_months: durationMonths ?? 1,
          duration_value: durationValue ?? 1,
          duration_unit: durationUnit ?? "months",
          custom_price: customPrice ?? null,
          notes: notes ?? null,
        });
        if (error) {
          console.error("[addInvite] Error:", error);
          toast.error("No se pudo guardar la invitacion");
          throw error;
        }
      },

      markInviteUsed: async (token, storeId) => {
        if (storeId) {
          // Llamar al RPC seguro que valida y aplica el invite atómicamente en el servidor
          const { data: inviteData, error: rpcError } = await supabase.rpc(
            "activate_subscription_with_invite",
            {
              p_store_id: storeId,
              p_invite_token: token,
            },
          );

          if (rpcError) {
            console.error("[markInviteUsed] activate_subscription_with_invite error:", rpcError);
            throw rpcError;
          }

          const inviteArray = inviteData as any[];
          if (inviteArray && inviteArray.length > 0) {
            const invite = inviteArray[0];
            const dVal = invite.duration_value ?? 1;
            const dUnit = invite.duration_unit ?? "months";
            const isTrial = dUnit === "days" || dVal === 0;

            // Calcular fecha y estado correctos
            const expiresAt = new Date();
            if (dUnit === "days") {
              expiresAt.setDate(expiresAt.getDate() + dVal);
            } else {
              expiresAt.setMonth(expiresAt.getMonth() + dVal);
            }

            const subscriptionStatus = isTrial ? "trial" : "active";
            const planDurationMonths = dUnit === "months" ? dVal : 0;
            const customPrice =
              invite.custom_price !== null && invite.custom_price !== undefined
                ? Number(invite.custom_price)
                : undefined;

            // Actualizar estado local
            set((s) => ({
              stores: s.stores.map((st) =>
                st.id === storeId
                  ? {
                      ...st,
                      plan: invite.plan as PlanId,
                      planExpiresAt: expiresAt.toISOString(),
                      subscriptionStatus: subscriptionStatus as SubscriptionStatus,
                      planDurationMonths: planDurationMonths,
                      customPrice: customPrice,
                    }
                  : st,
              ),
            }));
          }
        }
      },

      cancelSubscription: async (storeId, reason) => {
        try {
          const { error } = await supabase.rpc("cancel_subscription", {
            p_store_id: storeId,
            p_reason: reason ?? null,
          });
          if (error) throw error;

          set((s) => ({
            stores: s.stores.map((st) =>
              st.id === storeId
                ? {
                    ...st,
                    plan: st.plan,
                    subscriptionStatus: "cancelled" as SubscriptionStatus,
                    cancelledAt: new Date().toISOString(),
                    cancelReason: reason,
                    planExpiresAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
                  }
                : st,
            ),
          }));
          toast.success("Suscripción cancelada");
        } catch (error) {
          console.error("[cancelSubscription] Error:", error);
          toast.error("Error al cancelar la suscripción");
        }
      },

      extendSubscription: async (storeId, monthsToAdd) => {
        try {
          const { error } = await supabase.rpc("extend_subscription", {
            p_store_id: storeId,
            p_months_to_add: monthsToAdd,
          });
          if (error) throw error;

          // Calcular nueva fecha localmente
          set((s) => ({
            stores: s.stores.map((st) => {
              if (st.id !== storeId) return st;
              const base =
                st.planExpiresAt && new Date(st.planExpiresAt) > new Date()
                  ? new Date(st.planExpiresAt)
                  : new Date();
              base.setMonth(base.getMonth() + monthsToAdd);
              return {
                ...st,
                planExpiresAt: base.toISOString(),
                subscriptionStatus: "active" as SubscriptionStatus,
                cancelledAt: undefined,
                cancelReason: undefined,
              };
            }),
          }));
          toast.success(`Plan extendido ${monthsToAdd} mes${monthsToAdd > 1 ? "es" : ""}`);
        } catch (error) {
          console.error("[extendSubscription] Error:", error);
          toast.error("Error al extender la suscripción");
        }
      },

      deleteStore: async (storeId) => {
        const { error } = await supabase.from("stores").delete().eq("id", storeId);
        if (error) {
          console.error("[deleteStore] Error:", error);
          throw error;
        }
        set((s) => ({
          stores: s.stores.filter((st) => st.id !== storeId),
        }));
      },

      setTrialPlan: async (storeId, plan, durationDays = 15) => {
        try {
          const expiresAt = new Date();
          expiresAt.setDate(expiresAt.getDate() + durationDays);

          const { error } = await supabase
            .from("stores")
            .update({
              plan,
              plan_expires_at: expiresAt.toISOString(),
              subscription_status: "trial",
              plan_duration_months: 0,
            })
            .eq("id", storeId);

          if (error) throw error;

          set((s) => ({
            stores: s.stores.map((st) =>
              st.id === storeId
                ? {
                    ...st,
                    plan,
                    planExpiresAt: expiresAt.toISOString(),
                    subscriptionStatus: "trial" as SubscriptionStatus,
                    planDurationMonths: 0,
                    cancelledAt: undefined,
                    cancelReason: undefined,
                  }
                : st,
            ),
          }));
          toast.success(`Prueba de ${durationDays} días activada`);
        } catch (error) {
          console.error("[setTrialPlan] Error:", error);
          toast.error("Error al activar plan de prueba");
        }
      },

      applyGrantedTrialDays: (storeId: string, daysAdded: number) => {
        if (!storeId || daysAdded <= 0) return;
        set((s) => ({
          stores: s.stores.map((st) => {
            if (st.id !== storeId) return st;
            const baseMs = st.planExpiresAt ? new Date(st.planExpiresAt).getTime() : Date.now();
            const newExpiry = new Date(baseMs + daysAdded * 24 * 60 * 60 * 1000).toISOString();
            return { ...st, planExpiresAt: newExpiry };
          }),
        }));
      },

      upsertProduct: async (storeId, product, baseProduct) => {
        const prodId = product.id || uid();
        let imageUrl = product.image;

        const st = useApp.getState().stores.find((s) => s.id === storeId);
        const existingProduct = st?.products.find((pr) => pr.id === prodId);
        const base = baseProduct || existingProduct;
        const oldImage = base?.image || existingProduct?.image;
        let cardImageExt: CardImageExt | null =
          product.cardImageExt !== undefined
            ? product.cardImageExt
            : (base?.cardImageExt ?? existingProduct?.cardImageExt ?? null);

        // Si la imagen es un base64, subirla a Supabase Storage (imagen HD 1600px + _thumb 600px + _c900 900px en paralelo)
        if (imageUrl && imageUrl.startsWith("data:")) {
          await checkClockSkew();
          const timestamp = Date.now();
          const newImagePath = `${storeId}/products/${prodId}_${timestamp}.webp`;
          const newThumbPath = `${storeId}/products/${prodId}_${timestamp}_thumb.webp`;
          const newCard900Path = `${storeId}/products/${prodId}_${timestamp}_c900.webp`;

          try {
            const rawBase64 = imageUrl;
            const uploadMainPromise = runWithSessionRetry(
              () => uploadBase64ToStorage(rawBase64, newImagePath),
              (kind) => set({ sessionError: kind }),
            );
            const thumbBase64Promise = product.thumbnail && typeof product.thumbnail === "string" && product.thumbnail.startsWith("data:")
              ? Promise.resolve(product.thumbnail)
              : createThumbnailFromBase64(rawBase64, IMAGE_PRESETS.thumb.maxDimension, IMAGE_PRESETS.thumb.quality);
            const uploadThumbPromise = thumbBase64Promise
              .then((thumbBase64) => uploadBase64ToStorage(thumbBase64, newThumbPath))
              .catch((thumbErr) => {
                console.warn("[upsertProduct] Fallback: No se pudo subir _thumb.webp, la cuadrícula usará la imagen HD", thumbErr);
                return "";
              });

            const card900Promise: Promise<{ dataUrl: string; ext: CardImageExt } | null> =
              product.cardImage && typeof product.cardImage === "string" && product.cardImage.startsWith("data:")
                ? Promise.resolve({
                    dataUrl: product.cardImage,
                    ext: product.cardImage.startsWith("data:image/jpeg") ? "jpg" : "webp",
                  })
                : createCard900FromBase64(rawBase64);

            const uploadCard900Promise: Promise<CardImageExt | null> = card900Promise
              .then(async (card900) => {
                if (!card900) return null;
                await uploadBase64ToStorage(card900.dataUrl, newCard900Path);
                return card900.ext;
              })
              .catch((cardErr) => {
                console.warn("[upsertProduct] Fallback: No se pudo subir _c900, la tarjeta usará la imagen original", cardErr);
                return null;
              });

            const [uploadedUrl, , uploadedCardExt] = await Promise.all([
              uploadMainPromise,
              uploadThumbPromise,
              uploadCard900Promise,
            ]);
            imageUrl = uploadedUrl;
            cardImageExt = uploadedCardExt;

            // Limpiar la imagen anterior del storage en segundo plano para no demorar la respuesta
            if (oldImage && oldImage.includes("/public/images/") && oldImage !== imageUrl) {
              try {
                const parts = oldImage.split("/public/images/");
                if (parts.length > 1) {
                  const oldPath = decodeURIComponent(parts[1].split("?")[0]);
                  const oldThumb = oldPath.endsWith(".webp") && !oldPath.endsWith("_thumb.webp")
                    ? oldPath.replace(/\.webp$/, "_thumb.webp")
                    : null;
                  const oldCardExt = base?.cardImageExt ?? existingProduct?.cardImageExt;
                  const oldCard900 = oldCardExt && /\.(webp|jpe?g|png)$/i.test(oldPath)
                    ? oldPath.replace(/\.(webp|jpe?g|png)$/i, `_c900.${oldCardExt}`)
                    : null;
                  const filesToDelete = [oldPath];
                  if (oldThumb) filesToDelete.push(oldThumb);
                  if (oldCard900) filesToDelete.push(oldCard900);
                  supabase.storage.from("images").remove(filesToDelete).catch(() => {});
                }
              } catch (cleanErr) {
                console.warn("[upsertProduct] No se pudo eliminar imagen previa:", cleanErr);
              }
            }
          } catch (uploadErr: any) {
            console.error("[upsertProduct] Image upload failed:", uploadErr);
            throw uploadErr instanceof ImageUploadError
              ? uploadErr
              : new ImageUploadError(uploadErr);
          }
        } else if (oldImage && imageUrl !== oldImage) {
          // Si cambió a una URL externa (ej. enlace bloqueado por CORS), limpiar marca _c900
          cardImageExt = null;
        }

        const cleanPrice =
          product.price !== undefined && product.price !== null && product.price !== 0
            ? product.price
            : null;
        const cleanOriginalPrice =
          product.originalPrice !== undefined &&
          product.originalPrice !== null &&
          product.originalPrice !== 0
            ? product.originalPrice
            : null;

        const exists = st ? st.products.some((pr) => pr.id === prodId) : false;

        let finalSortOrder = product.sortOrder;
        if (!exists && (finalSortOrder === undefined || finalSortOrder === null)) {
          const maxOrder =
            st && st.products.length > 0
              ? Math.max(...st.products.map((pr) => pr.sortOrder ?? 0))
              : 0;
          finalSortOrder = maxOrder + 1;
        }

        let finalVariations = product.variations || [];
        const oldVarFilesToDelete: string[] = [];
        if (finalVariations.length > 0) {
          if (finalVariations.some((v) => v.image && v.image.startsWith("data:"))) {
            await checkClockSkew();
          }
          finalVariations = await Promise.all(
            finalVariations.map(async (v) => {
              if (v.image && v.image.startsWith("data:")) {
                const uniqueVarId = v.id || Math.random().toString(36).slice(2, 7);
                const timestamp = Date.now();
                const varPath = `${storeId}/products/${prodId}_var_${uniqueVarId}_${timestamp}.webp`;
                const uploadedVarUrl = await runWithSessionRetry(
                  () => uploadBase64ToStorage(v.image!, varPath),
                  (kind) => set({ sessionError: kind }),
                );

                // Detectar si existía una imagen previa para esta variación para limpiarla
                const prevVar = existingProduct?.variations?.find((oldV: any) => oldV.id === v.id);
                if (prevVar?.image && prevVar.image !== uploadedVarUrl) {
                  const oldPath = extractStoragePath(prevVar.image, storeId);
                  if (oldPath) oldVarFilesToDelete.push(oldPath);
                }

                return { ...v, id: v.id || uniqueVarId, image: uploadedVarUrl };
              }
              return v;
            }),
          );

          // Limpiar imágenes de variaciones que fueron removidas de la lista
          if (Array.isArray(existingProduct?.variations)) {
            for (const oldV of existingProduct.variations) {
              const stillExists = finalVariations.some((newV) => newV.id === oldV.id);
              if (!stillExists && oldV.image) {
                const oldPath = extractStoragePath(oldV.image, storeId);
                if (oldPath) oldVarFilesToDelete.push(oldPath);
              }
            }
          }
        }

        const p: Product = {
          ...product,
          id: prodId,
          image: imageUrl,
          thumbnail: undefined,
          cardImage: undefined,
          cardImageExt,
          price: cleanPrice,
          originalPrice: cleanOriginalPrice,
          description: product.description || undefined,
          sortOrder: finalSortOrder !== undefined && finalSortOrder !== null ? finalSortOrder : 0,
          variations: finalVariations,
          createdAt: product.createdAt || new Date().toISOString(),
          version: base?.version ?? existingProduct?.version ?? product.version ?? 1,
          updatedAt: base?.updatedAt ?? existingProduct?.updatedAt ?? product.updatedAt,
        };

        try {
          const isNewRealProduct = !exists && !p.isSample;
          const hasOnlySamples = st
            ? st.products.length > 0 && st.products.every((pr) => pr.isSample)
            : false;

          if (isNewRealProduct && hasOnlySamples) {
            const { error: delErr } = await supabase
              .from("products")
              .delete()
              .eq("store_id", storeId)
              .eq("is_sample", true);
            if (delErr) {
              console.error("[upsertProduct] Error deleting sample products:", delErr);
            }
          }

          if (!exists) {
            // Inserción de producto nuevo: se inserta la fila completa
            const insertPayload: any = {
              id: p.id,
              store_id: storeId,
              category_id: p.categoryId || null,
              name: p.name,
              price: p.price,
              original_price: p.originalPrice,
              image: p.image,
              card_image_ext: p.cardImageExt ?? null,
              description: p.description || null,
              is_on_sale: p.isOnSale,
              visible: p.visible,
              is_sample: p.isSample,
              sort_order: p.sortOrder,
              tags: p.tags || [],
              variations: p.variations || [],
              wholesale_tiers: p.wholesaleTiers || [],
            };

            const fromProducts = supabase.from("products") as any;
            let insertError: any = null;
            let insertedData: any = null;

            if (typeof fromProducts.insert === "function") {
              const builder = fromProducts.insert(insertPayload);
              if (typeof builder.select === "function") {
                const res = await builder.select("version, updated_at").single();
                insertError = res.error;
                insertedData = res.data;
              } else {
                const res = await builder;
                insertError = res.error;
              }
            } else if (typeof fromProducts.upsert === "function") {
              const res = await fromProducts.upsert(insertPayload);
              insertError = res.error;
            }

            if (insertError) throw insertError;

            p.version = insertedData?.version ?? 1;
            p.updatedAt = insertedData?.updated_at;
          } else if (base || existingProduct) {
            const targetBase = base || existingProduct!;
            // Producto existente: calcular diferencia parcial contra la foto base (RF-44.4)
            const diff = diffProduct(targetBase, p);

            // Si hubo cambios, aplicar patch condicionado a la versión base (RF-44.5)
            if (Object.keys(diff).length > 0) {
              const patch = toDbPatch(diff);
              const currentVersion = targetBase.version ?? 1;

              const { data: updateData, error: updateError } = await supabase
                .from("products")
                .update(patch)
                .eq("id", p.id)
                .eq("store_id", storeId)
                .eq("version", currentVersion)
                .select("version, updated_at");

              if (updateError) throw updateError;

              // RF-44.5: Si se actualizaron 0 filas, hubo un conflicto de versión concurrente
              if (!updateData || updateData.length === 0) {
                const fresh = await get().fetchProductFresh(storeId, p.id);
                throw new ProductConflictError(
                  "Este producto se modificó desde otro dispositivo. Te mostramos la versión actual; revisa y vuelve a guardar.",
                  fresh || undefined
                );
              }

              p.version = updateData[0].version;
              p.updatedAt = updateData[0].updated_at;
            } else {
              p.version = targetBase.version ?? 1;
              p.updatedAt = targetBase.updatedAt;
            }
          }

          // Tras guardar con éxito el producto, limpiar imágenes de variaciones reemplazadas
          if (oldVarFilesToDelete.length > 0) {
            const storeAfterProductUpdate = {
              ...(st || {}),
              products: (st?.products || []).map((pr) => (pr.id === prodId ? p : pr)),
            };
            const safeVarFiles = filterSafeFilesToDelete(oldVarFilesToDelete, storeAfterProductUpdate, storeId);
            if (safeVarFiles.length > 0) {
              supabase.storage.from("images").remove(safeVarFiles).catch(() => {});
            }
          }

          set((s) => ({
            stores: s.stores.map((st) => {
              if (st.id !== storeId) return st;
              const exists = st.products.some((pr) => pr.id === p.id);
              const isNewRealProduct = !exists && !p.isSample;
              const hasOnlySamples =
                st.products.length > 0 && st.products.every((pr) => pr.isSample);
              let currentProducts = st.products;
              if (isNewRealProduct && hasOnlySamples) currentProducts = [];

              const updatedList = exists
                ? currentProducts.map((pr) => (pr.id === p.id ? p : pr))
                : [...currentProducts, p];

              return {
                ...st,
                products: updatedList.sort((a, b) => {
                  if ((a.sortOrder ?? 0) !== (b.sortOrder ?? 0)) {
                    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
                  }
                  const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                  const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                  const valA = isNaN(dateA) ? 0 : dateA;
                  const valB = isNaN(dateB) ? 0 : dateB;
                  return valB - valA;
                }),
              };
            }),
          }));

          if (st?.slug) invalidateStorePublicCache(st.slug);

          // Evaluar logros de prueba Pro al publicar productos (RF-55.7)
          if (st?.subscriptionStatus === "trial") {
            claimTrialRewards(storeId).then((res) => {
              if (res.totalDaysAdded > 0) {
                get().applyGrantedTrialDays(storeId, res.totalDaysAdded);
                get().fetchData(true);
              }
            }).catch(() => {});
          }
          return p;
        } catch (error) {
          console.error("[upsertProduct] Error:", error);
          throw error;
        }
      },

      deleteProduct: async (storeId, productId) => {
        try {
          // Obtener el producto del estado antes de eliminarlo
          const store = get().stores.find((st) => st.id === storeId);
          const product = store?.products.find((p) => p.id === productId);

          // 1. Primero eliminar la fila del producto en la base de datos
          const { error } = await supabase.from("products").delete().eq("id", productId);
          if (error) throw error;

          const storeWithoutDeletedProduct = {
            ...(store || {}),
            products: (store?.products || []).filter((p) => p.id !== productId),
          };

          // 2. Solo si la fila se borró con éxito, eliminar archivos en Storage protegidos por filterSafeFilesToDelete
          const candidateMainFiles = getProductStoragePathsToDelete(
            product?.image,
            product?.cardImageExt,
          );
          const safeMainFiles =
            candidateMainFiles.length > 0
              ? filterSafeFilesToDelete(candidateMainFiles, storeWithoutDeletedProduct, storeId)
              : [];
          if (safeMainFiles.length > 0) {
            try {
              console.log(`[deleteProduct] Eliminando imágenes del storage:`, safeMainFiles);
              const { error: removeError } = await supabase.storage
                .from("images")
                .remove(safeMainFiles);
              if (removeError) {
                console.error(
                  "[deleteProduct] Falló la eliminación de archivos en storage (producto ya eliminado):",
                  removeError,
                );
              }
            } catch (err) {
              console.error(
                "[deleteProduct] Falló la eliminación de la imagen en storage (producto ya eliminado):",
                err,
              );
            }
          }

          // Eliminar imágenes físicas de variaciones si existían (protegiendo las compartidas con otros productos)
          if (product && Array.isArray(product.variations)) {
            try {
              const varFilesToRemove: string[] = [];
              for (const v of product.variations) {
                if (v.image) {
                  const p = extractStoragePath(v.image, storeId);
                  if (p) varFilesToRemove.push(p);
                }
              }
              if (varFilesToRemove.length > 0) {
                const safeVarFiles = filterSafeFilesToDelete(
                  varFilesToRemove,
                  storeWithoutDeletedProduct,
                  storeId,
                );
                if (safeVarFiles.length > 0) {
                  supabase.storage.from("images").remove(safeVarFiles).catch(() => {});
                }
              }
            } catch (err) {
              console.warn("[deleteProduct] Falló la eliminación de imágenes de variación:", err);
            }
          }

          set((s) => ({
            stores: s.stores.map((st) =>
              st.id === storeId
                ? { ...st, products: st.products.filter((p) => p.id !== productId) }
                : st,
            ),
          }));

          if (store?.slug) invalidateStorePublicCache(store.slug);
        } catch (error) {
          console.error("[deleteProduct] Error:", error);
          toast.error("Error al eliminar producto");
        }
      },

      toggleProductVisible: async (storeId, productId, expectedVersion) => {
        const s = useApp.getState();
        const store = s.stores.find((st) => st.id === storeId);
        const product = store?.products.find((p) => p.id === productId);
        if (!product) return;

        const newVisible = !product.visible;
        const currentVersion = expectedVersion !== undefined ? expectedVersion : (product.version ?? 1);

        try {
          const { data, error } = await supabase
            .from("products")
            .update({ visible: newVisible })
            .eq("id", productId)
            .eq("store_id", storeId)
            .eq("version", currentVersion)
            .select("version, updated_at");

          if (error) throw error;

          if (!data || data.length === 0) {
            await get().fetchProductFresh(storeId, productId);
            throw new ProductConflictError(
              "Este producto se modificó desde otro dispositivo. Te mostramos la versión actual; revisa y vuelve a guardar."
            );
          }

          const nextVersion = data[0].version;
          const nextUpdatedAt = data[0].updated_at;

          set((s) => ({
            stores: s.stores.map((st) =>
              st.id === storeId
                ? {
                    ...st,
                    products: st.products.map((p) =>
                      p.id === productId
                        ? { ...p, visible: newVisible, version: nextVersion, updatedAt: nextUpdatedAt }
                        : p,
                    ),
                  }
                : st,
            ),
          }));

          if (store?.slug) invalidateStorePublicCache(store.slug);
        } catch (error: any) {
          console.error("[toggleProductVisible] Error:", error);
          if (error instanceof ProductConflictError || error?.code === "PRODUCT_VERSION_CONFLICT") {
            toast.error(error.message, { duration: 6000 });
          } else {
            toast.error("Error al cambiar visibilidad");
          }
        }
      },

      swapProductsOrder: async (storeId, index1, index2) => {
        const store = useApp.getState().stores.find((st) => st.id === storeId);
        if (!store) return;

        const updatedProducts = [...store.products];
        if (
          index1 < 0 ||
          index1 >= updatedProducts.length ||
          index2 < 0 ||
          index2 >= updatedProducts.length
        ) {
          return;
        }

        // Intercambiar de forma local
        const temp = updatedProducts[index1];
        updatedProducts[index1] = updatedProducts[index2];
        updatedProducts[index2] = temp;

        // Asignar nuevos sortOrder basados en el nuevo índice (* 10)
        const reordered = updatedProducts.map((p, idx) => ({
          ...p,
          sortOrder: idx * 10,
        }));

        // Actualizar el estado de Zustand de forma optimista
        set((s) => ({
          stores: s.stores.map((st) => (st.id === storeId ? { ...st, products: reordered } : st)),
        }));

        // Registrar los IDs de los productos modificados y sus correspondientes tiendas
        reordered.forEach((p) => {
          const original = store.products.find((op) => op.id === p.id);
          if (!original || original.sortOrder !== p.sortOrder) {
            pendingProductIds.set(p.id, storeId);
          }
        });

        // Configurar el debounce para sincronizar con Supabase en segundo plano (RF-44.7: solo sort_order)
        if (productDebounceTimer) clearTimeout(productDebounceTimer);
        productDebounceTimer = setTimeout(async () => {
          await get().flushPendingDebounces(storeId);
        }, 1000);
      },

      upsertCategory: async (storeId, cat) => {
        try {
          const payload: any = { store_id: storeId, name: cat.name };
          if (cat.id) payload.id = cat.id;

          const { data, error } = await supabase
            .from("categories")
            .upsert(payload)
            .select()
            .single();
          if (error) throw error;

          const savedCat = { id: data.id, name: data.name };

          set((s) => ({
            stores: s.stores.map((st) => {
              if (st.id !== storeId) return st;
              const exists = cat.id && st.categories.some((ca) => ca.id === cat.id);
              return {
                ...st,
                categories: exists
                  ? st.categories.map((ca) => (ca.id === cat.id ? savedCat : ca))
                  : [...st.categories, savedCat],
              };
            }),
          }));

          const st = useApp.getState().stores.find((s) => s.id === storeId);
          if (st?.slug) invalidateStorePublicCache(st.slug);
          toast.success("Categoria guardada");
          return savedCat;
        } catch (error) {
          console.error("[upsertCategory] Error:", error);
          toast.error("Error al guardar categoria");
        }
      },

      deleteCategory: async (storeId, catId) => {
        try {
          const { error } = await supabase.from("categories").delete().eq("id", catId);
          if (error) throw error;

          set((s) => ({
            stores: s.stores.map((st) =>
              st.id === storeId
                ? { ...st, categories: st.categories.filter((c) => c.id !== catId) }
                : st,
            ),
          }));

          const st = useApp.getState().stores.find((s) => s.id === storeId);
          if (st?.slug) invalidateStorePublicCache(st.slug);
          toast.success("Categoria eliminada");
        } catch (error) {
          console.error("[deleteCategory] Error:", error);
          toast.error("No se pudo eliminar la categoria");
        }
      },

      moveProductsAndDeleteCategory: async (storeId, fromCatId, toCatId) => {
        if (!fromCatId || !toCatId || fromCatId === toCatId) {
          toast.error("Selecciona una categoría destino válida");
          return false;
        }
        try {
          const { error: moveError } = await supabase
            .from("products")
            .update({ category_id: toCatId })
            .eq("store_id", storeId)
            .eq("category_id", fromCatId);
          if (moveError) throw moveError;

          const { error: delError } = await supabase
            .from("categories")
            .delete()
            .eq("id", fromCatId);
          if (delError) {
            set((s) => ({
              stores: s.stores.map((st) =>
                st.id === storeId
                  ? {
                      ...st,
                      products: st.products.map((p) =>
                        p.categoryId === fromCatId ? { ...p, categoryId: toCatId } : p,
                      ),
                    }
                  : st,
              ),
            }));
            const st = useApp.getState().stores.find((s) => s.id === storeId);
            if (st?.slug) invalidateStorePublicCache(st.slug);
            console.error("[moveProductsAndDeleteCategory] Error al eliminar categoría después de mover:", delError);
            toast.error("Los productos se movieron, pero no se pudo eliminar la categoría");
            return false;
          }

          set((s) => ({
            stores: s.stores.map((st) =>
              st.id === storeId
                ? {
                    ...st,
                    products: st.products.map((p) =>
                      p.categoryId === fromCatId ? { ...p, categoryId: toCatId } : p,
                    ),
                    categories: st.categories.filter((c) => c.id !== fromCatId),
                  }
                : st,
            ),
          }));

          const st = useApp.getState().stores.find((s) => s.id === storeId);
          if (st?.slug) invalidateStorePublicCache(st.slug);
          toast.success("Productos movidos y categoría eliminada");
          return true;
        } catch (error) {
          console.error("[moveProductsAndDeleteCategory] Error al mover productos:", error);
          toast.error("No se pudieron mover los productos. La categoría no se eliminó.");
          return false;
        }
      },

      setPlan: async (
        storeId,
        plan,
        durationMonths,
        customPrice,
        keepExpiration = false,
        manualExpiration,
      ) => {
        try {
          const months = plan === "semilla" ? null : (durationMonths ?? 1);
          const cPrice = plan === "semilla" ? null : customPrice !== undefined ? customPrice : null;

          const { error } = await supabase.rpc("activate_subscription", {
            p_store_id: storeId,
            p_plan: plan,
            p_duration_months: keepExpiration ? null : months,
            p_custom_price: cPrice,
            p_keep_expiration: keepExpiration,
            p_manual_expiration: manualExpiration || null,
          });
          if (error) throw error;

          const expiresAt =
            plan === "semilla"
              ? null
              : (() => {
                  if (keepExpiration) {
                    const currentStore = useApp.getState().stores.find((st) => st.id === storeId);
                    return currentStore?.planExpiresAt || null;
                  }
                  if (manualExpiration) {
                    return manualExpiration;
                  }
                  const d = new Date();
                  d.setMonth(d.getMonth() + (durationMonths ?? 1));
                  return d.toISOString();
                })();

          set((s) => ({
            stores: s.stores.map((st) =>
              st.id === storeId
                ? {
                    ...st,
                    plan,
                    planExpiresAt: expiresAt ?? undefined,
                    subscriptionStatus: plan === "semilla" ? "trial" : "active",
                    planDurationMonths:
                      plan === "semilla"
                        ? undefined
                        : keepExpiration
                          ? st.planDurationMonths
                          : (durationMonths ?? 1),
                    cancelledAt: undefined,
                    cancelReason: undefined,
                    customPrice:
                      plan === "semilla"
                        ? undefined
                        : (customPrice ?? undefined),
                  }
                : st,
            ),
          }));
          toast.success("Plan actualizado");
        } catch (error) {
          console.error("[setPlan] Error:", error);
          toast.error("Error al actualizar plan");
        }
      },

      toggleStoreActive: async (storeId) => {
        const s = useApp.getState();
        const store = s.stores.find((st) => st.id === storeId);
        if (!store) return;

        const newActive = !store.active;
        try {
          const { error } = await supabase
            .from("stores")
            .update({ active: newActive })
            .eq("id", storeId);
          if (error) throw error;

          set((s) => ({
            stores: s.stores.map((st) => (st.id === storeId ? { ...st, active: newActive } : st)),
          }));
          toast.success(newActive ? "Tienda activada" : "Tienda desactivada");
        } catch (error) {
          console.error("[toggleStoreActive] Error:", error);
          toast.error("Error al cambiar estado");
        }
      },

      startImpersonation: (storeId) =>
        set({ currentStoreId: storeId, impersonatedBy: "superadmin" }),

      stopImpersonation: () => set({ impersonatedBy: null }),

      incWhatsappClicks: async (storeId) => {
        set((s) => ({
          stores: s.stores.map((st) =>
            st.id === storeId ? { ...st, whatsappClicks: st.whatsappClicks + 1 } : st,
          ),
        }));

        try {
          const { error } = await supabase.rpc("increment_whatsapp_clicks", {
            store_id_param: storeId,
          });
          if (error) throw error;
        } catch (error) {
          console.error("[incWhatsappClicks] Error:", error);
        }
      },

      incViews: async (storeId) => {
        set((s) => ({
          stores: s.stores.map((st) =>
            st.id === storeId ? { ...st, views: (st.views || 0) + 1 } : st,
          ),
        }));

        try {
          const { error } = await supabase.rpc("increment_views", { store_id_param: storeId });
          if (error) throw error;
        } catch (error) {
          console.error("[incViews] Error:", error);
        }
      },

      submitSurvey: async (storeId, version, answers) => {
        const { data, error } = await supabase.rpc("submit_survey", {
          p_store_id: storeId,
          p_version: version,
          p_answers: answers,
        });
        if (error) {
          console.error("[submitSurvey] Error:", error);
          throw error;
        }
        return data as SurveyResponseRecord;
      },

      getMySurveyResponse: async (storeId, version = SURVEY_VERSION) => {
        const { data, error } = await supabase
          .from("survey_responses")
          .select("*")
          .eq("store_id", storeId)
          .eq("survey_version", version)
          .maybeSingle();
        if (error) {
          console.error("[getMySurveyResponse] Error:", error);
          return null;
        }
        return data as SurveyResponseRecord | null;
      },

      listSurveyResponses: async () => {
        const { data: responses, error: respError } = await supabase
          .from("survey_responses")
          .select("*")
          .order("created_at", { ascending: false });

        if (respError) {
          console.error("[listSurveyResponses] Error:", respError);
          throw respError;
        }
        if (!responses || responses.length === 0) return [];

        const { data: storesData } = await supabase
          .from("stores")
          .select("id, slug, name, owner_id");

        const storeMap = new Map<string, any>();
        const ownerCountMap = new Map<string, number>();

        if (storesData) {
          for (const st of storesData) {
            storeMap.set(st.id, st);
            if (st.owner_id) {
              ownerCountMap.set(st.owner_id, (ownerCountMap.get(st.owner_id) || 0) + 1);
            }
          }
        }

        return responses.map((r: any) => {
          const st = storeMap.get(r.store_id);
          const ownerId = st?.owner_id;
          return {
            ...r,
            store_slug: st?.slug || r.store_id,
            store_name: st?.name || "",
            owner_id: ownerId,
            owner_store_count: ownerId ? (ownerCountMap.get(ownerId) || 1) : 1,
          } as SurveyResponseRecord;
        });
      },

      applySurveyReward: async (responseId) => {
        const { data, error } = await supabase.rpc("apply_survey_reward", {
          p_response_id: responseId,
        });
        if (error) {
          console.error("[applySurveyReward] Error:", error);
          throw error;
        }
        await get().fetchData(true);
        return data as SurveyResponseRecord;
      },

      rejectSurveyReward: async (responseId) => {
        const { data, error } = await supabase.rpc("reject_survey_reward", {
          p_response_id: responseId,
        });
        if (error) {
          console.error("[rejectSurveyReward] Error:", error);
          throw error;
        }
        return data as SurveyResponseRecord;
      },
    }),
    {
      name: "dizi-catalogos-v2",
      version: 1,
      migrate: (persistedState: any, version: number) => {
        // RF-44.2: Descarta datos guardados de antes de F44 (versión 0 o sin versión)
        if (version < 1) {
          return {
            ...persistedState,
            stores: [],
            lastFetched: null,
          };
        }
        return persistedState;
      },
      merge: (persistedState: any, currentState: AppState) => {
        const merged = { ...currentState, ...(persistedState || {}) };
        // F61 (RF-61.5): Si el caché del panel proviene de antes de `estiloAnterior`,
        // forzar recarga inmediata desde servidor (invalidar TTL de lastFetched).
        if (
          Array.isArray(merged.stores) &&
          merged.stores.some((st: any) => typeof st?.estiloAnterior !== "boolean")
        ) {
          merged.lastFetched = null;
        }
        return merged;
      },
      partialize: partializeAppState,
    },
  ),
);

/**
 * Función de serialización para localStorage que excluye cualquier dato binario base64 (data:).
 * Previene el desbordamiento de la cuota de 5 MB de localStorage.
 */
export function partializeAppState(state: AppState) {
  return {
    stores: state.stores.map((st) => ({
      ...st,
      logo: st.logo?.startsWith("data:") ? undefined : st.logo,
      bannerImage: st.bannerImage
        ? st.bannerImage
            .split("|||")
            .map((img) => (img.startsWith("data:") ? "" : img))
            .filter(Boolean)
            .join("|||") || undefined
        : undefined,
      bioLogo: st.bioLogo?.startsWith("data:") ? undefined : st.bioLogo,
      bioBanner: st.bioBanner?.startsWith("data:") ? undefined : st.bioBanner,
      bioBgImage: st.bioBgImage?.startsWith("data:") ? undefined : st.bioBgImage,
      products: st.products.map((p) => ({
        ...p,
        image: p.image?.startsWith("data:") ? undefined : p.image,
        thumbnail: p.thumbnail?.startsWith("data:") ? undefined : p.thumbnail,
      })),
    })),
    currentStoreId: state.currentStoreId,
    impersonatedBy: state.impersonatedBy,
    lastFetched: state.lastFetched,
  };
}

// Instancia única del carrito público (separada para no arrastrar store.ts en /t/*)
export { useCart, type CartState, type CartItem } from "./cart-store";
