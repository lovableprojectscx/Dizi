/**
 * @file PublicCatalog.tsx
 * @description Componente maestro de la experiencia pública de compra en DIZI.
 * Soporta dos modos operativos:
 * 1. `mode="catalog"`: Catálogo digital completo con buscador, selector de categorías,
 *    filtro de precios, tarjetas de producto con diferentes layouts (minimalista, portada,
 *    editorial, etc.), modal de producto con selector de variantes, carrito de compras flotante
 *    y generador automático del pedido para WhatsApp.
 * 2. `mode="bio"`: Página Link-in-Bio con botones sociales interactivos, mapa Leaflet
 *    de ubicación física y vitrina de productos destacados.
 */

import { resolveRenderModel, getDesignSpec } from "@/lib/design-catalog";
import { PausedStorePage } from "./PausedStorePage";
import { getPhotoAspect, PhotoAspect } from "@/lib/photo-format";
import {
  invokePublicRpcWithRetry,
  publicRpc,
  publicSelectProducts,
  isLoggedInStoreOwner,
} from "@/lib/public-supabase";
import { normalizeSearchTerm, recordStoreEvent } from "@/lib/store-events";
import { parsePriceInput, shouldShowPricePreview } from "@/lib/price-input";
import { loadFontOnDemand } from "@/lib/fonts";
import {
  computePriceBounds,
  formatPriceRangeLabel,
  hasUsablePriceBounds,
  isPriceRangeActive,
  matchesPriceRange,
  normalizePriceRange,
  shouldFallbackToLegacyProductsRpc,
} from "@/lib/price-filter";
import React, { useMemo, useState, useEffect, useCallback, useRef } from "react";
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  MessageCircle,
  Flame,
  Trash2,
  X,
  ClipboardList,
  Loader2,
  CheckCircle2,
  MapPin,
  Globe,
  Youtube,
  Phone,
  Music,
  Twitter,
  Star,
  Sparkles,
  Instagram,
  Facebook,
  Linkedin,
  SlidersHorizontal,
  Info,
  ChevronDown,
  CupSoda,
  Pizza,
  IceCream,
  Cake,
  Flower,
  Gift,
  Heart,
  Sprout,
  Leaf,
  LayoutGrid,
  Utensils,
  Tag,
  ChevronLeft,
  ChevronRight,
  BadgeCheck,
  AlertTriangle,
  Shirt,
  Gem,
  Smartphone,
  Laptop,
  Headphones,
  Gamepad,
  Home,
  Lightbulb,
  Sofa,
  Dumbbell,
  Scissors,
  Camera,
  Coffee,
  Beer,
  Croissant,
  ZoomIn,
  Share2,
  Copy,
} from "lucide-react";

const mapRpcProduct = (p: any): Product => ({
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
});

const Tiktok = ({ className }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
  </svg>
);
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart-store";
import { validateCartLines, isCartLineAvailable } from "@/lib/cart-validation";
import { buildWaUrl, formatPrice, buildSellerMessage } from "@/lib/whatsapp";
import { toast } from "sonner";
import type { Store, Product, ProductVariation } from "@/lib/types";
import {
  getEffectiveProductLimit,
  getEffectiveModel,
  isSubscriptionExpired,
  getEffectivePlan,
  PLANS,
  planAllowsPromoBar,
  getMaxAllowedBanners,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { Link } from "@tanstack/react-router";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  getCardImageFallbackCandidates,
  getCardImageUrl,
  getOptimizedImageUrl,
  getOriginalImageUrl,
  handleImageError,
  toCdnUrl,
} from "@/lib/image-utils";
import { PortadaEstandar } from "./PortadaEstandar";
import { ProfileHeader } from "./ProfileHeader";
import { BrandCover } from "./BrandCover";
import { getQuickLinkBranding, normalizeQuickLinkHref } from "./quick-link-branding";
import { ContactStripe } from "./ContactStripe";
import { ShortCatalogHorizontalCard } from "./ShortCatalogHorizontalCard";
import { shouldShowBrandCover, shouldShowGridAd, shouldShowContactStripe, getShortStoreName } from "@/lib/brand-cover";
import {
  isShortCatalogEnabled,
  getShortCatalogProductCount,
  getShortCatalogLayout,
  getShortCatalogReadablePalette,
  productHasRealImage,
  resolveShortGridMode,
} from "@/lib/short-catalog";
import {
  isStoreAutoContrastEnabled,
  resolveAutoContrastPalette,
} from "@/lib/auto-contrast";
import { cleanDescription } from "@/lib/products";
import { lazyWithRetry } from "@/lib/lazy-retry";
const CatalogFilterDrawer = lazyWithRetry(() => import("./CatalogFilterDrawer"));
const ImageZoomModal = lazyWithRetry(() =>
  import("./ImageZoomModal").then((m) => ({ default: m.ImageZoomModal }))
);
const SellerPicker = lazyWithRetry(() =>
  import("./SellerPicker").then((m) => ({ default: m.SellerPicker }))
);
import { resolveActiveSellers, type SellerOption } from "@/lib/sellers";
import {
  isOrderLinkActiveForStore,
  buildOrderUrl,
  appendOrderLinkToMessage,
  buildCreateOrderItemsPayload,
  createPublicOrder,
  OrderValidationError,
} from "@/lib/order-link";
import {
  cleanCategoryName,
  findCategoryByParam,
  getCategorySlug,
  buildStoreUrl,
} from "@/lib/category-link";
import { getCategoriesWithVisibleProducts, shouldShowCategoryBar } from "@/lib/category-utils";
import { getOfferBadgeText, getDiscount } from "@/lib/discount";
import { WholesaleHint } from "./WholesaleHint";
import { WholesaleTable } from "./WholesaleTable";
import { WholesaleProgress } from "./WholesaleProgress";
import { isStoreWholesaleEnabled, isWholesaleEligible, getUnitPrice } from "@/lib/wholesale";
import {
  resolveEffectiveBloomBannerStyle,
  resolveFeaturedGridProducts,
  shouldRemoveMainTopPadding,
} from "@/lib/catalog-layout-helpers";
import {
  computeInitialViewCursor,
  computeMaxPagesForView,
  mergeProductsInDbOrder,
} from "@/lib/catalog-pagination";

const EMPTY_CART: any[] = [];
const NO_IMAGE_PLACEHOLDER = "/images/sin-foto.svg";
const CATALOG_LIST_RPC_RETRY = {
  maxRetries: 1,
  delays: [1000],
  timeoutMs: 15000,
};

function InfiniteScrollSentinel({
  hasMore,
  onLoadMore,
  onRetry,
  currentCount,
  totalCount,
  isLoading,
  hasError,
}: {
  hasMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  currentCount: number;
  totalCount: number;
  isLoading: boolean;
  hasError: boolean;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const isAutoAllowed = currentCount < 24;

  useEffect(() => {
    if (!hasMore || !isAutoAllowed || hasError || isLoading) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          onLoadMore();
        }
      },
      { rootMargin: "50px" }
    );

    const el = sentinelRef.current;
    if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isAutoAllowed, hasError, isLoading, onLoadMore]);

  if (!hasMore) return null;

  if (hasError) {
    return (
      <div
        role="alert"
        data-testid="catalog-load-more-error"
        className="col-span-full w-full py-8 flex flex-col items-center justify-center gap-3 select-none text-center px-4"
      >
        <button
          type="button"
          onClick={onRetry}
          disabled={isLoading}
          data-testid="catalog-load-more-retry"
          className="flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-foreground bg-muted/80 hover:bg-muted border border-border transition-all px-5 py-3 min-h-[44px] rounded-full shadow-xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <span>No se pudieron cargar más productos. Toca para reintentar.</span>
        </button>
      </div>
    );
  }

  if (!isAutoAllowed) {
    return (
      <div className="col-span-full w-full py-8 flex flex-col items-center justify-center gap-2 select-none">
        <button
          type="button"
          onClick={onLoadMore}
          disabled={isLoading}
          data-testid="catalog-load-more-btn"
          className="flex items-center gap-2 text-sm font-bold text-primary-foreground bg-primary hover:bg-primary/90 transition-all px-6 py-3 rounded-full shadow-md hover:scale-105 active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:scale-100"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Cargando…</span>
            </>
          ) : (
            <span>Ver más productos ({currentCount} de {totalCount})</span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      ref={sentinelRef}
      className="col-span-full w-full py-8 flex flex-col items-center justify-center gap-2 select-none"
    >
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground bg-background/90 backdrop-blur px-4 py-2 rounded-full border shadow-sm">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>Cargando productos ({currentCount} de {totalCount})...</span>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────
   Model → CSS variables + structural config
───────────────────────────────────────────────────────── */
type ModelConfig = {
  vars: React.CSSProperties;
  isDark: boolean;
  imgRounded: string;
  cardRounded: string;
  cardShadow: string;
  cardBorder: boolean;
  headerStyle: "clean" | "bold" | "minimal";
  layout:
    | "grid"
    | "overlay"
    | "editorial"
    | "hero"
    | "magazine"
    | "tiles"
    | "spotlight"
    | "diagonal"
    | "arch"
    | "banner_grid"
    | "bite"
    | "bloom"
    | "nature"
    | "lookbook"
    | "vitrina";
};

const MODEL_CONFIGS: Record<string, ModelConfig> = {
  /* ── Plan Semilla ──────────────────────────────────── */
  minimalista: {
    vars: {
      "--background": "#ffffff",
      "--card": "#f8fafc",
      "--primary": "#4f46e5",
      "--border": "#e2e8f0",
    } as any,
    isDark: false,
    imgRounded: "0.75rem",
    cardRounded: "1rem",
    cardShadow: "hover:shadow-md",
    cardBorder: true,
    headerStyle: "clean",
    layout: "grid",
  },
  clasico: {
    vars: {
      "--background": "#fdfaf5",
      "--card": "#fef9ef",
      "--primary": "#92400e",
      "--border": "#fde68a",
    } as any,
    isDark: false,
    imgRounded: "0.25rem",
    cardRounded: "0.375rem",
    cardShadow: "hover:shadow-sm",
    cardBorder: true,
    headerStyle: "clean",
    layout: "grid",
  },
  /* ── Plan Emprendedor ──────────────────────────────── */
  nature_mint: {
    vars: {
      "--background": "#f0fefb",
      "--card": "#ffffff",
      "--primary": "#0d9488",
      "--border": "#99f6e4",
    } as any,
    isDark: false,
    imgRounded: "1.25rem",
    cardRounded: "1.5rem",
    cardShadow: "hover:shadow-lg hover:shadow-teal-200/60",
    cardBorder: true,
    headerStyle: "clean",
    layout: "grid",
  },
  vibrante: {
    vars: {
      "--background": "#fff7ed",
      "--card": "#ffffff",
      "--primary": "#ea580c",
      "--border": "#ffedd5",
    } as any,
    isDark: false,
    imgRounded: "1rem",
    cardRounded: "1.25rem",
    cardShadow: "hover:shadow-xl hover:shadow-orange-300/40",
    cardBorder: false,
    headerStyle: "bold",
    layout: "overlay",
  },
  eco: {
    vars: {
      "--background": "#f0fdf4",
      "--card": "#ffffff",
      "--primary": "#16a34a",
      "--border": "#bbf7d0",
    } as any,
    isDark: false,
    imgRounded: "9999px",
    cardRounded: "1.5rem",
    cardShadow: "hover:shadow-lg hover:shadow-green-200/60",
    cardBorder: true,
    headerStyle: "clean",
    layout: "hero",
  },
  /* ── Plan Pro ──────────────────────────────────────── */
  nocturno: {
    vars: {
      "--background": "#0f172a",
      "--card": "#1e293b",
      "--primary": "#818cf8",
      "--border": "#334155",
    } as any,
    isDark: true,
    imgRounded: "0.875rem",
    cardRounded: "1rem",
    cardShadow: "hover:shadow-2xl hover:shadow-indigo-900/60",
    cardBorder: false,
    headerStyle: "bold",
    layout: "overlay",
  },
  boutique: {
    vars: {
      "--background": "#faf9f7",
      "--card": "#f5efe8",
      "--primary": "#9333ea",
      "--border": "#ede9fe",
    } as any,
    isDark: false,
    imgRounded: "0.75rem",
    cardRounded: "1rem",
    cardShadow: "hover:shadow-xl hover:shadow-purple-200/50",
    cardBorder: false,
    headerStyle: "minimal",
    layout: "spotlight",
  },
  corporativo: {
    vars: {
      "--background": "#eff6ff",
      "--card": "#ffffff",
      "--primary": "#1d4ed8",
      "--border": "#bfdbfe",
    } as any,
    isDark: false,
    imgRounded: "0.375rem",
    cardRounded: "0.5rem",
    cardShadow: "hover:shadow-md",
    cardBorder: true,
    headerStyle: "clean",
    layout: "editorial",
  },
  aurora: {
    vars: {
      "--background": "#0d0d1a",
      "--card": "#1a1040",
      "--primary": "#a855f7",
      "--border": "#2d1b6e",
    } as any,
    isDark: true,
    imgRounded: "1.25rem",
    cardRounded: "1.5rem",
    cardShadow: "hover:shadow-2xl hover:shadow-purple-700/50",
    cardBorder: false,
    headerStyle: "bold",
    layout: "tiles",
  },
  /* ── Plan Ilimitado ────────────────────────────────── */
  luxury: {
    vars: {
      "--background": "#09090b",
      "--card": "#18181b",
      "--primary": "#ca8a04",
      "--border": "#3f3010",
    } as any,
    isDark: true,
    imgRounded: "0px",
    cardRounded: "0px",
    cardShadow: "hover:shadow-2xl hover:shadow-yellow-900/40",
    cardBorder: true,
    headerStyle: "minimal",
    layout: "editorial",
  },
  dark_fashion: {
    vars: {
      "--background": "#111111",
      "--card": "#1c1c1c",
      "--primary": "#f5f5f5",
      "--border": "#2a2a2a",
    } as any,
    isDark: true,
    imgRounded: "0px",
    cardRounded: "0px",
    cardShadow: "hover:shadow-2xl",
    cardBorder: false,
    headerStyle: "minimal",
    layout: "magazine",
  },
  slash: {
    vars: {
      "--background": "#0d1117",
      "--card": "#1c2128",
      "--primary": "#faec45",
      "--border": "#21262d",
    } as any,
    isDark: true,
    imgRounded: "0px",
    cardRounded: "0px",
    cardShadow: "",
    cardBorder: false,
    headerStyle: "bold",
    layout: "diagonal",
  },
  arch_studio: {
    vars: {
      "--background": "#faf9f6",
      "--card": "#f4f2ed",
      "--primary": "#9c6b4e",
      "--border": "#e8e0d5",
    } as any,
    isDark: false,
    imgRounded: "999px",
    cardRounded: "1rem",
    cardShadow: "hover:shadow-lg hover:shadow-stone-200/80",
    cardBorder: true,
    headerStyle: "minimal",
    layout: "arch",
  },
  /* ── Plan Ilimitado: Portada ───────────────────────── */
  portada: {
    vars: {
      "--background": "#ffffff",
      "--card": "#f8fafc",
      "--primary": "#FF823A",
      "--border": "#ffe4d5",
    } as any,
    isDark: false,
    imgRounded: "0.875rem",
    cardRounded: "1rem",
    cardShadow: "hover:shadow-md",
    cardBorder: false,
    headerStyle: "clean",
    layout: "banner_grid",
  },
  /* ── Nuevos modelos Elite ──────────────────────────── */
  elite: {
    vars: {
      "--background": "#ffffff",
      "--card": "#ffffff",
      "--primary": "#1e1e1e",
      "--border": "#e5e7eb",
    } as any,
    isDark: false,
    imgRounded: "0px",
    cardRounded: "0px",
    cardShadow: "hover:shadow-xl",
    cardBorder: true,
    headerStyle: "minimal",
    layout: "grid",
  },
  bite: {
    vars: {
      "--background": "#09090b",
      "--card": "#18181b",
      "--primary": "#ea580c",
      "--border": "#27272a",
    } as any,
    isDark: true,
    imgRounded: "1rem",
    cardRounded: "1rem",
    cardShadow: "hover:shadow-2xl hover:shadow-orange-950/20",
    cardBorder: true,
    headerStyle: "bold",
    layout: "bite",
  },
  bloom: {
    vars: {
      "--background": "#fffaf8",
      "--card": "#ffffff",
      "--primary": "#be185d",
      "--border": "#ffe4e6",
    } as any,
    isDark: false,
    imgRounded: "2rem",
    cardRounded: "2rem",
    cardShadow: "hover:shadow-xl hover:shadow-rose-100/50",
    cardBorder: true,
    headerStyle: "minimal",
    layout: "bloom",
  },
  nature: {
    vars: {
      "--background": "#f4f6f0",
      "--card": "#ffffff",
      "--primary": "#4b5c43",
      "--border": "#e3e7dc",
    } as any,
    isDark: false,
    imgRounded: "2rem",
    cardRounded: "2rem",
    cardShadow: "hover:shadow-xl hover:shadow-stone-200/50",
    cardBorder: true,
    headerStyle: "minimal",
    layout: "nature",
  },
  lookbook: {
    vars: {
      "--background": "#fbfaf7",
      "--card": "#ffffff",
      "--primary": "#8b7365",
      "--border": "#e8e5de",
    } as any,
    isDark: false,
    imgRounded: "0px",
    cardRounded: "0px",
    cardShadow: "none",
    cardBorder: false,
    headerStyle: "minimal",
    layout: "lookbook",
  },
  vitrina: {
    vars: {
      "--background": "#ffffff",
      "--card": "#ffffff",
      "--primary": "#0f172a",
      "--border": "#f1f5f9",
    } as any,
    isDark: false,
    imgRounded: "0px",
    cardRounded: "0px",
    cardShadow: "none",
    cardBorder: false,
    headerStyle: "clean",
    layout: "vitrina",
  },
  perfil: {
    vars: {
      "--background": "#ffffff",
      "--card": "#f8fafc",
      "--primary": "#0f172a",
      "--border": "#e2e8f0",
    } as any,
    isDark: false,
    imgRounded: "0.75rem",
    cardRounded: "1rem",
    cardShadow: "hover:shadow-md",
    cardBorder: true,
    headerStyle: "clean",
    layout: "grid",
  },

  sunset_glow: {
    vars: {
      "--background": "#1a0a2e",
      "--card": "#2d1040",
      "--primary": "#fb923c",
      "--border": "#7c2d8e",
    } as any,
    isDark: true,
    imgRounded: "1.25rem",
    cardRounded: "1.5rem",
    cardShadow: "hover:shadow-2xl hover:shadow-orange-700/40",
    cardBorder: false,
    headerStyle: "bold",
    layout: "overlay",
  },
  forest_deep: {
    vars: {
      "--background": "#0d1f0f",
      "--card": "#1a2e1c",
      "--primary": "#4ade80",
      "--border": "#166534",
    } as any,
    isDark: true,
    imgRounded: "0.875rem",
    cardRounded: "1rem",
    cardShadow: "hover:shadow-2xl hover:shadow-green-900/60",
    cardBorder: false,
    headerStyle: "clean",
    layout: "grid",
  },
};

/**
 * Modelos con fondo bloqueado — su diseño visual depende del fondo original
 * y no debe ser sobrescrito por el color personalizado del usuario.
 */
const BG_LOCKED_MODELS = new Set([
  "nocturno",
  "aurora",
  "luxury",
  "dark_fashion",
  "slash",
  "sunset_glow",
]);


const parseCategoryName = (name: string, icon?: string) => {
  if (!name) return { label: "", iconKey: icon || "" };
  if (name.includes("|")) {
    const [label, iconKey] = name.split("|");
    return {
      label: label ? label.trim() : "",
      iconKey: icon ? icon.trim() : (iconKey ? iconKey.trim() : ""),
    };
  }
  return {
    label: name.trim(),
    iconKey: icon ? icon.trim() : "",
  };
};

const ICON_EMOJIS: Record<string, string> = {
  burger: "🍔",
  fries: "🍟",
  drink: "🥤",
  combo: "🍱",
  dessert: "🍰",
  pizza: "🍕",
  icecream: "🍪",
};

const getCleanCategoryName = (rawName: string) => {
  if (!rawName) return "";
  const { label, iconKey } = parseCategoryName(rawName);
  const emoji = ICON_EMOJIS[iconKey] || "";
  return emoji ? `${emoji} ${label}` : label;
};

function CategoryIcon({
  iconKey,
  className,
  style,
}: {
  iconKey: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const sizeClass = className || "h-4 w-4";
  const getIcon = () => {
    switch (iconKey) {
      case "burger":
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={sizeClass}
          >
            <path d="M3 11c0-3.3 2.7-6 6-6h6c3.3 0 6 2.7 6 6" />
            <path d="M2 13h20" />
            <path d="M4 17h16" />
            <path d="M3 17c0 2.2 1.8 4 4 4h10c2.2 0 4-1.8 4-4" />
          </svg>
        );
      case "fries":
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={sizeClass}
          >
            <path d="M5 11l1.5 9h11l1.5-9" />
            <path d="M8 11V4M12 11V3M16 11V5M10 11V6M14 11V6" />
          </svg>
        );
      case "combo":
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={sizeClass}
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M3 12h18" />
            <path d="M12 12v9" />
          </svg>
        );
      case "drink":
        return <CupSoda className={sizeClass} />;
      case "pizza":
        return <Pizza className={sizeClass} />;
      case "icecream":
        return <IceCream className={sizeClass} />;
      case "dessert":
        return <Cake className={sizeClass} />;
      case "flower":
        return <Flower className={sizeClass} />;
      case "gift":
        return <Gift className={sizeClass} />;
      case "heart":
        return <Heart className={sizeClass} />;
      case "sprout":
        return <Sprout className={sizeClass} />;
      case "leaf":
        return <Leaf className={sizeClass} />;
      case "shirt":
        return <Shirt className={sizeClass} />;
      case "gem":
        return <Gem className={sizeClass} />;
      case "smartphone":
        return <Smartphone className={sizeClass} />;
      case "laptop":
        return <Laptop className={sizeClass} />;
      case "headphones":
        return <Headphones className={sizeClass} />;
      case "gamepad":
        return <Gamepad className={sizeClass} />;
      case "home":
        return <Home className={sizeClass} />;
      case "lightbulb":
        return <Lightbulb className={sizeClass} />;
      case "sofa":
        return <Sofa className={sizeClass} />;
      case "dumbbell":
        return <Dumbbell className={sizeClass} />;
      case "scissors":
        return <Scissors className={sizeClass} />;
      case "camera":
        return <Camera className={sizeClass} />;
      case "coffee":
        return <Coffee className={sizeClass} />;
      case "beer":
        return <Beer className={sizeClass} />;
      case "croissant":
        return <Croissant className={sizeClass} />;
      case "sparkles":
        return <Sparkles className={sizeClass} />;
      case "bouquet":
        return (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={sizeClass}
          >
            <path d="M12 2a3 3 0 0 0-3 3c0 2 3 5 3 5s3-3 3-5a3 3 0 0 0-3-3z" />
            <path d="M8 6a3 3 0 0 0-3 3c0 2 3 5 3 5s3-3 3-5a3 3 0 0 0-3-3z" />
            <path d="M16 6a3 3 0 0 0-3 3c0 2 3 5 3 5s3-3 3-5a3 3 0 0 0-3-3z" />
            <path d="M12 10v12M9 14l6 6M15 14l-6 6" />
          </svg>
        );
      default:
        return <Tag className={sizeClass} />;
    }
  };
  return (
    <span style={style} className="inline-flex shrink-0">
      {getIcon()}
    </span>
  );
}

const DEFAULT_CONFIG: ModelConfig = MODEL_CONFIGS.minimalista;
const BANNER_MODELS = new Set([
  "elite",
  "portada",
  "luxury",
  "boutique",
  "nocturno",
  "dark_fashion",
  "aurora",
  "slash",
  "sunset_glow",
]);

const getNicheTaglines = (niche?: string) => {
  const n = (niche || "").toLowerCase();
  if (n === "hamburgueseria") {
    return {
      tagline: "Hamburguesas Gourmet & Craft",
      bottomTag: "Sabor Real & Artesanal",
      buttonText: "Ver Menú",
      productTagline: "Artesanal & Delicioso",
      productTag: "Gourmet",
      featuredTitle: "Los más Vendidos",
    };
  }
  if (n === "cafeteria" || n === "cafe") {
    return {
      tagline: "Café de Especialidad & Repostería",
      bottomTag: "Tostado Local & Calidad",
      buttonText: "Ver Menú",
      productTagline: "Fresco & Artesanal",
      productTag: "Especial",
      featuredTitle: "Recomendados",
    };
  }
  if (n === "floreria" || n === "boutique_botanica") {
    return {
      tagline: "Catálogo Eco-friendly & Botánico",
      bottomTag: "Sostenible & Local",
      buttonText: "Ver Colección",
      productTagline: "Orgánico & Sostenible",
      productTag: "Orgánico",
      featuredTitle: "Destacados Naturales",
    };
  }
  if (n === "jugueteria" || n === "juguetes" || n === "peluches" || n === "infantil") {
    return {
      tagline: "Peluches Súper Suaves & Premium",
      bottomTag: "Regala Ternura & Felicidad",
      buttonText: "Ver Catálogo",
      productTagline: "Suave & Antialérgico",
      productTag: "Premium",
      featuredTitle: "Destacados Wambo",
    };
  }
  if (n === "boutique" || n === "moda" || n === "ropa") {
    return {
      tagline: "Moda & Tendencia Exclusiva",
      bottomTag: "Diseño & Calidad de Autor",
      buttonText: "Ver Colección",
      productTagline: "Diseño Exclusivo",
      productTag: "Tendencia",
      featuredTitle: "Los más Buscados",
    };
  }
  if (n === "pasteleria" || n === "panaderia" || n === "dulces") {
    return {
      tagline: "Pastelería & Postres Artesanales",
      bottomTag: "Horneado con Amor Diariamente",
      buttonText: "Ver Menú",
      productTagline: "Horneado Hoy",
      productTag: "Delicia",
      featuredTitle: "Especiales de la Casa",
    };
  }
  if (n === "restaurante" || n === "gastronomia" || n === "comida") {
    return {
      tagline: "Experiencia Culinaria & Tradición",
      bottomTag: "Ingredientes Frescos & Selectos",
      buttonText: "Ver Carta",
      productTagline: "Fresco & Selecto",
      productTag: "Premium",
      featuredTitle: "Recomendaciones del Chef",
    };
  }
  if (n === "estetica" || n === "belleza" || n === "salon" || n === "spa") {
    return {
      tagline: "Estética, Cuidado & Belleza",
      bottomTag: "Tu Experiencia de Bienestar",
      buttonText: "Ver Servicios",
      productTagline: "Cuidado Profesional",
      productTag: "Bienestar",
      featuredTitle: "Servicios Destacados",
    };
  }
  return {
    tagline: "Catálogo Exclusivo",
    bottomTag: "Calidad & Detalle",
    buttonText: "Explorar",
    productTagline: "Garantía & Calidad",
    productTag: "Exclusivo",
    featuredTitle: "Destacados",
  };
};

const getNicheCategoryTitle = (niche?: string) => {
  const n = (niche || "").toLowerCase();
  if (n === "hamburgueseria" || n === "restaurante" || n === "gastronomia" || n === "comida") {
    return "Nuestras Categorías";
  }
  if (n === "cafeteria" || n === "cafe" || n === "pasteleria" || n === "panaderia") {
    return "Menú & Especialidades";
  }
  if (n === "floreria" || n === "boutique_botanica") {
    return "Colecciones Botánicas";
  }
  if (n === "jugueteria" || n === "juguetes" || n === "peluches" || n === "infantil") {
    return "Nuestras Colecciones";
  }
  return "Categorías";
};

const isInAppBrowser = () => {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent || navigator.vendor || (window as any).opera || "";
  const isInstagram = ua.indexOf("Instagram") > -1;
  const isFB = ua.indexOf("FBAN") > -1 || ua.indexOf("FBAV") > -1;
  const isTikTok = ua.indexOf("TikTok") > -1 || ua.indexOf("musical_ly") > -1;
  return isInstagram || isFB || isTikTok;
};

interface DiziNativeAdCardProps {
  layout?: "grid" | "lookbook" | "editorial" | "bloom" | "nature" | "bite" | "vitrina";
  primaryColor?: string;
  slug?: string;
  cardRounded?: string;
  imgRounded?: string;
  cardShadow?: string;
  cardBorder?: boolean;
  photoAspect?: PhotoAspect | null;
}

function DiziNativeAdCard({
  layout = "grid",
  primaryColor = "#1f2937",
  slug = "",
  cardRounded = "0.75rem",
  imgRounded = "0.5rem",
  cardShadow = "shadow-sm",
  cardBorder = true,
  photoAspect,
}: DiziNativeAdCardProps) {
  const adLink = `https://dizi.idenza.site/register?ref=${slug}`;

  if (layout === "lookbook") {
    return (
      <div
        style={{ borderColor: "var(--border)", backgroundColor: "var(--card)" }}
        className="w-full border-t border-b py-12 px-6 sm:px-12 flex flex-col items-center justify-center text-center space-y-6 select-none animate-in fade-in duration-500"
      >
        <div className="h-16 w-16 rounded-full overflow-hidden border border-zinc-200 dark:border-zinc-800 shrink-0 shadow-sm animate-pulse bg-white p-2">
          <img
            src="/images/icono-96.webp"
            alt="Dizi"
            width="64"
            height="64"
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain"
          />
        </div>
        <div className="space-y-2 max-w-lg">
          <h3 className="text-xl sm:text-2xl font-serif font-light tracking-wide leading-tight text-zinc-900 dark:text-zinc-100">
            ¿Quieres un catálogo digital tan elegante como este?
          </h3>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 font-sans leading-relaxed">
            Crea tu propia tienda digital autoadministrable en{" "}
            <strong className="text-zinc-700 dark:text-zinc-300">Dizi</strong> en minutos y
            automatiza tus ventas por WhatsApp de forma profesional.
          </p>
        </div>
        <a
          href={adLink}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            backgroundColor: primaryColor,
            boxShadow: `0 4px 12px ${primaryColor}20`,
          }}
          className="px-6 py-2.5 text-[10px] tracking-[0.2em] uppercase font-bold text-white transition hover:opacity-95 active:scale-98"
        >
          Crear mi catálogo gratis
        </a>
      </div>
    );
  }

  if (layout === "editorial") {
    return (
      <div
        style={{ borderColor: "var(--border)" }}
        className="flex gap-4 py-6 border-b border-dashed items-center select-none animate-in fade-in duration-300"
      >
        <div className="h-10 w-10 rounded-full overflow-hidden border border-zinc-200 dark:border-zinc-800 shrink-0 shadow-xs bg-white p-1.5">
          <img
            src="/images/icono-96.webp"
            alt="Dizi"
            width="40"
            height="40"
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain"
          />
        </div>
        <div className="flex-1 text-left min-w-0">
          <h4 className="font-semibold text-xs leading-snug text-zinc-900 dark:text-zinc-100 truncate">
            Crea tu tienda con el diseño premium de DIZI
          </h4>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
            Muestra tus productos en una experiencia fluida y atractiva.
          </p>
        </div>
        <a
          href={adLink}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: primaryColor,
            borderColor: primaryColor,
          }}
          className="border text-[9px] tracking-wider uppercase font-bold px-3 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition shrink-0"
        >
          Crear gratis
        </a>
      </div>
    );
  }

  const borderStyle = cardBorder ? "border border-zinc-200 dark:border-zinc-800" : "";
  const extraPadding =
    layout === "bloom" || layout === "nature" || layout === "bite" ? "p-4" : "p-3";

  return (
    <div
      style={{
        borderRadius: cardRounded,
        backgroundColor: "var(--card)",
      }}
      className={`overflow-hidden flex flex-col justify-between select-none transition-all duration-300 border bg-card hover:shadow-md animate-in fade-in duration-300 text-left ${borderStyle} ${cardShadow}`}
    >
      <div className={`flex flex-col flex-1 ${extraPadding} space-y-3.5`}>
        {/* Banner header inside ad card - rendering WebP image */}
        <div
          className="relative overflow-hidden bg-muted flex items-center justify-center text-center border border-zinc-200/50 dark:border-zinc-800/50"
          style={{
            borderRadius: imgRounded,
            aspectRatio: photoAspect ? photoAspect.ratio : layout === "grid" ? "4/3" : "1/1",
            backgroundColor: photoAspect?.contain ? "var(--card)" : undefined,
          }}
        >
          <img
            src="/images/dizi_ad_brand_3d.webp"
            alt="Dizi Catálogos"
            className={cn(
              "absolute inset-0 h-full w-full",
              photoAspect?.contain ? "object-contain p-2" : "object-cover"
            )}
            loading="lazy"
            decoding="async"
          />
          <span
            style={{
              backgroundColor: `${primaryColor}20`,
              color: primaryColor,
              backdropFilter: "blur(4px)",
            }}
            className="absolute top-2 right-2 text-[8px] font-extrabold px-1.5 py-0.5 rounded-full z-10 shadow-xs"
          >
            Patrocinado
          </span>
        </div>

        {/* Info */}
        <div className="space-y-1 text-left flex-1">
          <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 font-sans line-clamp-1">
            Vende más con DIZI gratis
          </h4>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 font-sans leading-normal line-clamp-2">
            Crea tu propio catálogo virtual profesional con pedidos automáticos a WhatsApp en 2
            minutos.
          </p>
        </div>
      </div>

      {/* Button footer */}
      <div
        className={`px-3 pb-3.5 pt-0 ${layout === "bloom" || layout === "nature" || layout === "bite" ? "px-4 pb-4" : ""}`}
      >
        <a
          href={adLink}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            backgroundColor: primaryColor,
          }}
          className="w-full h-8.5 rounded-xl font-bold text-[10px] text-white transition hover:opacity-95 active:scale-98 flex items-center justify-center gap-1 uppercase tracking-wider font-sans shadow-sm"
        >
          Crear mi catálogo
        </a>
      </div>
    </div>
  );
}

export function PublicCatalog({
  store,
  mode,
  isMockup = false,
  initialCategory,
}: {
  store: Store;
  mode: "catalog" | "bio";
  isMockup?: boolean;
  initialCategory?: string;
}) {
  const effectivePlan = getEffectivePlan(store);
  const isMobile = useIsMobile();
  const isMobileCart = isMockup || isMobile;
  const [query, setQuery] = useState("");
  const [priceRange, setPriceRange] = useState<[number, number] | null>(null);
  const [activeCat, setActiveCat] = useState<string>(() => {
    if (typeof window !== "undefined" && mode === "catalog") {
      let rawCat: string | null = null;
      if (initialCategory) {
        try {
          rawCat = decodeURIComponent(initialCategory);
        } catch {
          rawCat = initialCategory;
        }
      } else {
        const match = window.location.pathname.match(/^\/t\/[^/]+\/([^/]+)\/?$/i);
        if (match && match[1]) {
          try {
            rawCat = decodeURIComponent(match[1]);
          } catch {
            rawCat = match[1];
          }
        }
      }
      if (!rawCat) {
        const urlParams = new URLSearchParams(window.location.search);
        rawCat = urlParams.get("c") || urlParams.get("categoria");
      }

      if (rawCat && store.categories) {
        const found = findCategoryByParam(store.categories, rawCat);
        if (found) return found.id;
      }
    }
    return "all";
  });
  const isFirstCatRender = useRef(true);
  const [cartOpen, setCartOpen] = useState(false);
  const [isLookbookCatOpen, setIsLookbookCatOpen] = useState(false);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [selectedVariation, setSelectedVariation] = useState<ProductVariation | null | undefined>(undefined);
  const [optionsHighlighted, setOptionsHighlighted] = useState(false);
  const optionsSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedVariation(undefined);
    setOptionsHighlighted(false);
  }, [viewingProduct?.id]);
  const [zoomImage, setZoomImage] = useState<{ src: string; title?: string } | null>(null);
  const [libroOpen, setLibroOpen] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [hasOpenedFilter, setHasOpenedFilter] = useState(false);

  // Mantener CatalogFilterDrawer montado tras la primera apertura para preservar la animación de cierre
  useEffect(() => {
    if (isFilterOpen && !hasOpenedFilter) {
      setHasOpenedFilter(true);
    }
  }, [isFilterOpen, hasOpenedFilter]);

  // Precargar chunks de filtros/modales en segundo plano (~2s después de montar) para apertura instantánea
  useEffect(() => {
    if (typeof window === "undefined") return;
    let idleId: number | null = null;
    const runPrefetch = () => {
      void CatalogFilterDrawer.preload();
      void ImageZoomModal.preload();
      void SellerPicker.preload();
    };
    const timerId = window.setTimeout(() => {
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === "function") {
        idleId = win.requestIdleCallback(runPrefetch, { timeout: 1500 });
      } else {
        runPrefetch();
      }
    }, 2000);
    return () => {
      window.clearTimeout(timerId);
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
    };
  }, []);
  const [showInAppHelpModal, setShowInAppHelpModal] = useState(false);
  const [pendingOrderMsg, setPendingOrderMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [successOrderUrl, setSuccessOrderUrl] = useState("");
  const [successOrderDetailUrl, setSuccessOrderDetailUrl] = useState("");
  const [isSendingOrder, setIsSendingOrder] = useState(false);
  const [promoBarClosed, setPromoBarClosed] = useState(false);
  const promoBarRef = useRef<HTMLDivElement | null>(null);
  const [promoBarHeight, setPromoBarHeight] = useState(0);
  const isPromoBarVisible = Boolean(
    store.promoBarEnabled && store.promoBarText && !promoBarClosed && planAllowsPromoBar(store),
  );

  useEffect(() => {
    if (!isPromoBarVisible) {
      setPromoBarHeight(0);
      return;
    }
    const el = promoBarRef.current;
    if (!el) return;
    const updateHeight = () => {
      setPromoBarHeight(Math.ceil(el.getBoundingClientRect().height));
    };
    updateHeight();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isPromoBarVisible, store.promoBarText, store.promoBarIsMarquee]);
  const [showInAppBanner, setShowInAppBanner] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      const dismissed = sessionStorage.getItem("dismissed_inapp_banner");
      return isInAppBrowser() && dismissed !== "true";
    } catch (e) {
      return isInAppBrowser();
    }
  });

  /* ── Varios Vendedores (F39) ── */
  const [sellerPickerOpen, setSellerPickerOpen] = useState(false);
  const [sellerPickerAction, setSellerPickerAction] = useState<{
    msg: string;
    isCheckout?: boolean;
  } | null>(null);
  const [pendingOrderSeller, setPendingOrderSeller] = useState<SellerOption | null>(null);
  const [isContactStripeVisible, setIsContactStripeVisible] = useState(false);

  const activeSellers: SellerOption[] = useMemo(
    () => resolveActiveSellers(store),
    [store.name, store.mainSellerName, store.mainSellerActive, store.phone, store.countryIso, store.sellers],
  );

  const hasMultipleSellers = activeSellers.length > 1;

  const completeCheckoutWithSeller = async (
    seller: SellerOption | null,
    greetingMsgWithoutSignature: string,
  ) => {
    const targetPhone = seller?.phone || store.phone;
    const shouldCreateOrderLink = isOrderLinkActiveForStore(store) && !isMockup;

    if (!shouldCreateOrderLink) {
      setSuccessOrderDetailUrl("");
      const finalMsg = appendDiziSignature(greetingMsgWithoutSignature);
      if (isInAppBrowser()) {
        setPendingOrderMsg(finalMsg);
        setPendingOrderSeller(seller);
        setCartOpen(false);
        setViewingProduct(null);
        setShowInAppHelpModal(true);
      } else {
        const waUrl = buildWaUrl(targetPhone, finalMsg);
        setSuccessOrderUrl(waUrl);
        window.open(waUrl, "_blank");
        cartClear(store.id);
        setCartOpen(false);
        setViewingProduct(null);
        setShowSuccessModal(true);
      }
      return;
    }

    if (isSendingOrder) return;
    const itemsPayload = buildCreateOrderItemsPayload(availableCartLines);
    if (itemsPayload.length === 0) {
      toast.error("Los productos de tu carrito ya no están disponibles");
      return;
    }

    setIsSendingOrder(true);
    // Pre-abrir pestaña de forma síncrona durante el clic para evitar bloqueo de popups en móvil
    const preOpenedWin = !isInAppBrowser() ? window.open("", "_blank") : null;

    try {
      const created = await createPublicOrder({
        storeId: store.id,
        items: itemsPayload,
        sellerName: seller?.name || store.mainSellerName || store.name,
        sellerPhone: targetPhone,
      });

      const orderDetailUrl = created?.code ? buildOrderUrl(created.code) : "";
      setSuccessOrderDetailUrl(orderDetailUrl);

      const msgWithLink = orderDetailUrl
        ? appendOrderLinkToMessage(greetingMsgWithoutSignature, orderDetailUrl)
        : greetingMsgWithoutSignature;
      const finalMsg = appendDiziSignature(msgWithLink);

      if (isInAppBrowser()) {
        setPendingOrderMsg(finalMsg);
        setPendingOrderSeller(seller);
        setCartOpen(false);
        setViewingProduct(null);
        setShowInAppHelpModal(true);
      } else {
        const waUrl = buildWaUrl(targetPhone, finalMsg);
        setSuccessOrderUrl(waUrl);
        if (preOpenedWin) {
          preOpenedWin.location.href = waUrl;
        } else {
          window.open(waUrl, "_blank");
        }
        cartClear(store.id);
        setCartOpen(false);
        setViewingProduct(null);
        setShowSuccessModal(true);
      }
    } catch (err) {
      if (preOpenedWin && !preOpenedWin.closed) {
        preOpenedWin.close();
      }
      if (err instanceof OrderValidationError) {
        toast.error(err.message);
        return;
      }
      throw err;
    } finally {
      setIsSendingOrder(false);
    }
  };

  const executeSellerAction = (
    seller: SellerOption,
    action: { msg: string; isCheckout?: boolean },
  ) => {
    const targetPhone = seller.phone || store.phone;
    const finalMsg = buildSellerMessage(seller.name, action.msg);

    if (action.isCheckout) {
      void completeCheckoutWithSeller(seller, finalMsg);
    } else {
      if (isInAppBrowser()) {
        setPendingOrderMsg(finalMsg);
        setPendingOrderSeller(seller);
        setShowInAppHelpModal(true);
      } else {
        window.open(buildWaUrl(targetPhone, finalMsg), "_blank");
      }
    }
  };

  const openWhatsAppAction = (msg: string, isCheckout?: boolean) => {
    if (hasMultipleSellers) {
      setSellerPickerAction({ msg, isCheckout });
      setSellerPickerOpen(true);
    } else {
      const single = activeSellers.length === 1 ? activeSellers[0] : null;
      const isSingleExtra = single && !single.isMain;
      const targetPhone = (isSingleExtra && single.phone) ? single.phone : store.phone;

      if (isCheckout) {
        void completeCheckoutWithSeller(single, msg);
      } else {
        const finalMsg = msg;
        if (isInAppBrowser()) {
          setPendingOrderMsg(finalMsg);
          setPendingOrderSeller(single);
          setShowInAppHelpModal(true);
        } else {
          window.open(buildWaUrl(targetPhone, finalMsg), "_blank");
        }
      }
    }
  };

  const fallbackCopy = (text: string) => {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.top = "0";
    textArea.style.left = "0";
    textArea.style.position = "fixed";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      const successful = document.execCommand("copy");
      if (successful) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (err) {
      console.error("Fallback copy failed", err);
    }
    document.body.removeChild(textArea);
  };

  const [currentBannerIndex, setCurrentBannerIndex] = useState(0);

  const activeBanners = useMemo(() => {
    const raw = store.bannerImage || "";
    if (!raw) return [];
    const all = raw.includes("|||") ? raw.split("|||") : [raw];

    // Enforce limits: Semilla = 0, Emprendedor = 1, Pro = 3, Ilimitado = 5
    const maxBanners = getMaxAllowedBanners(store);
    return all.slice(0, maxBanners);
  }, [store.bannerImage, store.plan, store.planExpiresAt]);

  const bannersCount = activeBanners.length;

  useEffect(() => {
    if (bannersCount <= 1) return;
    const interval = setInterval(() => {
      setCurrentBannerIndex((prev) => (prev + 1) % bannersCount);
    }, 5000);
    return () => clearInterval(interval);
  }, [bannersCount]);

  const [allProducts, setAllProducts] = useState<Product[]>(store.products || []);
  const initialStoreProductsRef = useRef<Product[]>(store.products || []);
  const viewCursorRef = useRef<Map<string, number>>(new Map());
  const [exhaustedViewKeys, setExhaustedViewKeys] = useState<Record<string, boolean>>({});
  const [paginationTick, setPaginationTick] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const totalProductsCount = store.totalProductsCount ?? (store.products?.length || 0);

  useEffect(() => {
    const initialBatch = store.products || [];
    initialStoreProductsRef.current = initialBatch;
    viewCursorRef.current = new Map();
    setExhaustedViewKeys({});
    setPaginationTick((t) => t + 1);
    setAllProducts(initialBatch);
  }, [store.products]);

  const productsWithImages = allProducts;

  // RF-65.7: Si llega una versión fresca del catálogo mientras la ficha está abierta,
  // actualizar la ficha con el producto vigente. Si no está en los primeros 36, no cerrar de inmediato:
  // consultar por id y solo cerrar si se confirma que ya no está visible.
  useEffect(() => {
    if (!viewingProduct) return;
    const fresh = productsWithImages.find((p) => p.id === viewingProduct.id);
    if (fresh) {
      if (fresh !== viewingProduct) {
        setViewingProduct(fresh);
        if (
          selectedVariation &&
          !fresh.variations?.some((v) => v.id === selectedVariation.id)
        ) {
          setSelectedVariation(undefined);
        }
      }
      return;
    }

    let cancelled = false;
    void publicSelectProducts<any[]>({
      select:
        "id,name,price,category_id,image,card_image_ext,description,is_on_sale,original_price,visible,is_sample,sort_order,variations,wholesale_tiers,created_at",
      id: `eq.${viewingProduct.id}`,
      store_id: `eq.${store.id}`,
      visible: "eq.true",
      limit: "1",
    }).then(({ data: rows, error }) => {
      if (cancelled || error || !Array.isArray(rows)) return;
      const row = rows[0] ?? null;
      if (!row || row.is_sample) {
        setViewingProduct(null);
        toast.error("Este producto ya no está disponible");
        return;
      }
      const mapped: Product = {
        id: row.id,
        name: row.name,
        price: Number(row.price),
        categoryId: row.category_id,
        image: row.image || "",
        cardImageExt: row.card_image_ext ?? null,
        description: row.description,
        isOnSale: row.is_on_sale,
        originalPrice: row.original_price ? Number(row.original_price) : undefined,
        visible: row.visible,
        isSample: row.is_sample,
        sortOrder:
          row.sort_order !== null && row.sort_order !== undefined ? Number(row.sort_order) : 0,
        variations: Array.isArray(row.variations) ? row.variations : [],
        wholesaleTiers: Array.isArray(row.wholesale_tiers) ? row.wholesale_tiers : [],
        createdAt: row.created_at,
      };
      setViewingProduct(mapped);
      if (selectedVariation && !mapped.variations?.some((v) => v.id === selectedVariation.id)) {
        setSelectedVariation(undefined);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [productsWithImages]);

  const cart = useCart((s) => s.carts[store.id] ?? EMPTY_CART);
  const cartAdd = useCart((s) => s.add);
  const cartSet = useCart((s) => s.setQty);
  const cartRemove = useCart((s) => s.remove);
  const cartClear = useCart((s) => s.clear);
  const incClicks = useCallback(
    (storeId: string, productId?: string | null) => {
      recordStoreEvent({
        storeId,
        eventType: "whatsapp_click",
        productId: productId ?? null,
        entry: mode === "bio" ? "bio" : "catalogo",
        isMockup,
        isOwner: isLoggedInStoreOwner(storeId),
      });
    },
    [isMockup, mode],
  );

  // F66 PR 1 / PR 1b: registrar bio_view en /bio/<slug> y store_view solo en /t/<slug>
  useEffect(() => {
    if (!store?.id) return;
    recordStoreEvent({
      storeId: store.id,
      eventType: mode === "bio" ? "bio_view" : "store_view",
      entry: mode === "bio" ? "bio" : "catalogo",
      isMockup,
      isOwner: isLoggedInStoreOwner(store.id),
    });
  }, [store?.id, mode, isMockup]);

  // F66: registrar vista de producto (product_view) al abrir el detalle en cualquier diseño
  useEffect(() => {
    if (!store?.id || !viewingProduct?.id) return;
    recordStoreEvent({
      storeId: store.id,
      eventType: "product_view",
      productId: viewingProduct.id,
      entry: mode === "bio" ? "bio" : "catalogo",
      isMockup,
      isOwner: isLoggedInStoreOwner(store.id),
    });
  }, [store?.id, viewingProduct?.id, mode, isMockup]);

  /* ── Subscription state ─────────────────────────── */
  const effectiveProductLimit = getEffectiveProductLimit(store);
  const isExpired = isSubscriptionExpired(store);

  /* ── Theme setup ─────────────────────────────────── */
  const effectiveModel = isMockup ? (store.model || "grid") : getEffectiveModel(store);
  const spec = getDesignSpec(effectiveModel, store.niche);
  const rawModelId = resolveRenderModel(effectiveModel);
  const modelId = rawModelId === "portada" ? "elite" : rawModelId;
  const cfg = MODEL_CONFIGS[modelId] ?? DEFAULT_CONFIG;
  const photoAspect = getPhotoAspect(store, effectiveModel);
  const showDesktopSidebar = mode === "catalog" && !isMockup;
  const showsBrandCover = shouldShowBrandCover(store);
  const isProfileDesign = spec.id === "perfil" || modelId === "perfil";
  const profileHeaderRef = useRef<HTMLDivElement | null>(null);
  const [profileHeaderOutOfView, setProfileHeaderOutOfView] = useState(false);

  const isPremiumModel =
    modelId === "bloom" ||
    modelId === "bloom_general" ||
    modelId === "bloom_floral" ||
    modelId === "nature" ||
    modelId === "bite" ||
    modelId === "lookbook";

  // Precedencia: la elección explícita del cliente siempre prevalece sobre el valor por defecto de la plantilla
  const mapTypographyClass = (typ?: string | null) => {
    switch (typ) {
      case "serif":
        return "typography-serif";
      case "rounded":
        return "typography-rounded";
      case "modern":
        return "typography-modern";
      case "sans":
        return "typography-sans";
      default:
        return null;
    }
  };

  const isTiendaEstiloAnterior = Boolean(store.estiloAnterior ?? (store as any).estilo_anterior);

  const defaultTypographyClass =
    isPremiumModel && (store.niche === "floreria" || modelId === "nature")
      ? "typography-serif"
      : "typography-sans";

  const resolvedTypography = isTiendaEstiloAnterior
    ? (store.catalogTypography ?? (isPremiumModel && (store.niche === "floreria" || modelId === "nature") ? "serif" : "sans"))
    : (spec.estiloFijo
      ? spec.estiloFijo.tipografia
      : (store.catalogTypography ?? (isPremiumModel && (store.niche === "floreria" || modelId === "nature") ? "serif" : "sans")));

  const finalTypographyClass =
    mapTypographyClass(resolvedTypography) ?? (isTiendaEstiloAnterior ? defaultTypographyClass : "typography-sans");

  const isSerif = finalTypographyClass === "typography-serif";

  // Carga bajo demanda de tipografías especiales (Paso 2 - FASE 3B)
  useEffect(() => {
    if (mode === "bio") {
      loadFontOnDemand(store.bioTypography);
    } else {
      if (finalTypographyClass === "typography-serif" || cfg.layout === "editorial") {
        loadFontOnDemand("serif");
      }
      if (finalTypographyClass === "typography-rounded") {
        loadFontOnDemand("rounded");
      } else if (finalTypographyClass === "typography-modern") {
        loadFontOnDemand("modern");
      }
    }
  }, [mode, store.bioTypography, finalTypographyClass, cfg.layout]);

  if (typeof document !== "undefined") {
    if (mode === "bio") {
      loadFontOnDemand(store.bioTypography);
    } else {
      if (finalTypographyClass === "typography-serif" || cfg.layout === "editorial") {
        loadFontOnDemand("serif");
      }
      if (finalTypographyClass === "typography-rounded") {
        loadFontOnDemand("rounded");
      } else if (finalTypographyClass === "typography-modern") {
        loadFontOnDemand("modern");
      }
    }
  }

  const defaultCardStyle = isPremiumModel && store.niche === "floreria" ? "curved" : "standard";
  const cStyle = isTiendaEstiloAnterior
    ? (store.cardStyle || defaultCardStyle)
    : (spec.estiloFijo ? spec.estiloFijo.tarjeta : (store.cardStyle || defaultCardStyle));

  const isCurvedStyle = cStyle === "curved";
  const isFloristBloom = isCurvedStyle;

  const featuredCardStyle: React.CSSProperties = isFloristBloom
    ? {
        borderColor: "color-mix(in srgb, var(--primary) 15%, transparent)",
        backgroundColor: "color-mix(in srgb, var(--card) 75%, transparent)",
      }
    : {};

  const featuredImgStyle: React.CSSProperties = isFloristBloom
    ? {
        backgroundColor: "color-mix(in srgb, var(--primary) 5%, transparent)",
        borderColor: "color-mix(in srgb, var(--primary) 10%, transparent)",
      }
    : {};

  const gridCardStyle: React.CSSProperties = isFloristBloom
    ? {
        borderColor: "color-mix(in srgb, var(--primary) 12%, transparent)",
        backgroundColor: "color-mix(in srgb, var(--card) 70%, transparent)",
      }
    : {};

  const gridImgStyle: React.CSSProperties = isFloristBloom
    ? {
        backgroundColor: "color-mix(in srgb, var(--primary) 5%, transparent)",
        borderColor: "color-mix(in srgb, var(--primary) 8%, transparent)",
      }
    : {};

  const featuredCardClass = isCurvedStyle
    ? "w-[220px] sm:w-[280px] lg:w-[300px] shrink-0 snap-start p-3.5 transition-all duration-500 hover:scale-[1.03] hover:-translate-y-1 flex flex-col justify-between cursor-pointer group relative rounded-[2.5rem_1rem_2.5rem_1rem] border hover:bg-[var(--card)] shadow-md hover:shadow-xl"
    : cStyle === "flat"
      ? "w-[220px] sm:w-[280px] lg:w-[300px] shrink-0 snap-start p-3.5 transition-all duration-500 hover:scale-[1.03] hover:-translate-y-1 flex flex-col justify-between cursor-pointer group relative rounded-2xl border border-[var(--border)] bg-[var(--card)] hover:opacity-95 shadow-none hover:shadow-none"
      : cStyle === "shadow"
        ? "w-[220px] sm:w-[280px] lg:w-[300px] shrink-0 snap-start p-3.5 transition-all duration-500 hover:scale-[1.03] hover:-translate-y-1 flex flex-col justify-between cursor-pointer group relative rounded-2xl border-none bg-[var(--card)] shadow-xl shadow-black/25 hover:shadow-2xl"
        : "w-[220px] sm:w-[280px] lg:w-[300px] shrink-0 snap-start p-3.5 transition-all duration-500 hover:scale-[1.03] hover:-translate-y-1 flex flex-col justify-between cursor-pointer group relative rounded-2xl border border-[var(--border)] bg-[var(--card)] hover:opacity-95 shadow-sm hover:shadow-md";

  const bloomAspectClass =
    photoAspect?.ratio === "3/4"
      ? "aspect-[3/4]"
      : photoAspect?.ratio === "4/3"
        ? "aspect-[4/3]"
        : "aspect-square";

  const featuredImgClass = cn(
    "relative w-full overflow-hidden",
    bloomAspectClass,
    isCurvedStyle
      ? "rounded-t-[7rem] rounded-b-[1.5rem] border"
      : cStyle === "shadow"
        ? "rounded-xl bg-muted border-none"
        : "rounded-xl bg-muted border border-[var(--border)]",
  );

  const gridCardClass =
    isCurvedStyle
      ? "overflow-hidden flex flex-col justify-between cursor-pointer transition-all duration-300 group border rounded-[2.5rem_0.5rem_2.5rem_0.5rem] bg-[var(--card)] hover:scale-[1.02] shadow-md hover:shadow-xl"
      : cStyle === "flat"
        ? "overflow-hidden flex flex-col justify-between cursor-pointer transition-all duration-300 group border border-[var(--border)] rounded-2xl bg-[var(--card)] hover:scale-[1.02] shadow-none hover:shadow-none"
        : cStyle === "shadow"
          ? "overflow-hidden flex flex-col justify-between cursor-pointer transition-all duration-300 group border-none rounded-2xl bg-[var(--card)] hover:scale-[1.02] shadow-xl shadow-black/25 hover:shadow-2xl"
          : "overflow-hidden flex flex-col justify-between cursor-pointer transition-all duration-300 group border border-[var(--border)] rounded-2xl bg-[var(--card)] hover:scale-[1.02] shadow-sm hover:shadow-md";

  const gridImgClass = cn(
    "relative overflow-hidden m-2",
    bloomAspectClass,
    isCurvedStyle
      ? "rounded-[2rem_0.5rem_2rem_0.5rem] border"
      : cStyle === "shadow"
        ? "bg-muted rounded-xl border-none"
        : "bg-muted rounded-xl border border-[var(--border)]",
  );

  // Calculate luminance of a hex color (0 = black, 1 = white)
  const hexLuminance = (hex: string): number => {
    const h = hex.replace("#", "");
    if (h.length < 6) return 1;
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  };

  // HSP color model formula for perceived brightness to determine text color on a solid background
  const getContrastColor = (hex: string): string => {
    const h = hex.replace("#", "");
    if (h.length < 6) return "#ffffff";
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const brightness = Math.sqrt(0.299 * r * r + 0.587 * g * g + 0.114 * b * b);
    return brightness > 165 ? "#000000" : "#ffffff";
  };

  const primaryColor = store.brandColor || (cfg.vars as any)["--primary"] || "#4f46e5";
  const primaryTextColor = getContrastColor(primaryColor);

  // If user set a custom bgColor or explicit isDark, apply it
  const rawBg = (store as any).bgColor as string | undefined;
  const customBg = rawBg || undefined;
  const explicitIsDark = typeof (store as any).isDark === "boolean" ? (store as any).isDark : undefined;
  const effectiveIsDark = explicitIsDark !== undefined
    ? explicitIsDark
    : customBg
      ? hexLuminance(customBg) < 0.35
      : cfg.isDark;

  // Blend hex color with white — pure JS, no color-mix (max browser compat)
  const blendWithWhite = (hex: string, amount: number): string => {
    const h = hex.replace("#", "");
    if (h.length < 6) return hex;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const blend = (c: number) =>
      Math.round(c + (255 - c) * amount)
        .toString(16)
        .padStart(2, "0");
    return `#${blend(r)}${blend(g)}${blend(b)}`;
  };

  // Derive card background from custom bg — slightly lighter for contrast or explicit cardBg
  const explicitCardBg = (store as any).cardBg || undefined;
  let effectiveCardBg = explicitCardBg || (customBg ? blendWithWhite(customBg, effectiveIsDark ? 0.12 : 0.08) : undefined);
  if (explicitCardBg) {
    const cardLum = hexLuminance(explicitCardBg);
    if (effectiveIsDark && cardLum > 0.65) {
      effectiveCardBg = "#1c1917"; // Fuerza fondo de tarjeta oscuro en modo oscuro si tenian un blanco pegado
    } else if (!effectiveIsDark && cardLum < 0.35) {
      effectiveCardBg = "#ffffff"; // Fuerza fondo de tarjeta claro en modo claro si tenian un negro pegado
    }
  }

  // RULE 1: Dark Mode MANDATES light text (#f4f4f5). Light Mode MANDATES dark text (#18181b).
  // Previously saved colors from old sessions must not cause unreadable text.
  const rawTextColor = store.textColor || undefined;
  let effectiveTextColor: string;
  if (effectiveIsDark) {
    if (rawTextColor && hexLuminance(rawTextColor) >= 0.45) {
      effectiveTextColor = rawTextColor; // El usuario eligio a proposito un color de texto claro
    } else {
      effectiveTextColor = "#f4f4f5"; // Texto claro por defecto para modo oscuro
    }
  } else {
    if (rawTextColor && hexLuminance(rawTextColor) <= 0.65) {
      effectiveTextColor = rawTextColor; // El usuario eligio a proposito un color de texto oscuro
    } else {
      effectiveTextColor = "#18181b"; // Texto oscuro por defecto para modo claro
    }
  }

  // Gradient backgrounds for locked models that have a special identity
  const MODEL_GRADIENTS: Record<string, string> = {
    aurora: "radial-gradient(ellipse at 20% 50%, #2d1b6e 0%, #0d0d1a 50%, #1a0830 100%)",
    nocturno: "linear-gradient(160deg, #0f172a 0%, #1e1b4b 50%, #0f172a 100%)",
    sunset_glow: "radial-gradient(ellipse at 80% 20%, #7c2d8e 0%, #1a0a2e 45%, #0f0520 100%)",
    luxury: "linear-gradient(180deg, #09090b 0%, #18101a 50%, #09090b 100%)",
    dark_fashion: "linear-gradient(180deg, #111111 0%, #1a1a1a 100%)",
    slash: "linear-gradient(150deg, #0d1117 0%, #1c1728 50%, #0d1117 100%)",
  };
  const modelGradient = customBg ? undefined : MODEL_GRADIENTS[modelId];

  // F77 (Parte 1): Contraste automático solo cuando la tienda tiene `auto_contrast === true`.
  // Si cumple F77 y también `isShortCatalogEnabled`, manda F77.
  const autoContrastEnabled = isStoreAutoContrastEnabled(store);
  // F73-B (RF-73.8 / C9): Contraste legible contra el fondo compuesto real, solo si la tienda está habilitada.
  const shortPaletteEnabled = !autoContrastEnabled && isShortCatalogEnabled(store);
  const resolvedPageBg = customBg || (effectiveIsDark ? "#0c0a09" : "#ffffff");
  const resolvedCardBg = effectiveCardBg || (effectiveIsDark ? "#1c1917" : "#ffffff");
  const autoContrastPalette = autoContrastEnabled
    ? resolveAutoContrastPalette({
        brandColor: primaryColor,
        pageBg: resolvedPageBg,
        cardBg: resolvedCardBg,
        textColor: effectiveTextColor,
        mutedColor: effectiveIsDark ? "#a1a1aa" : "#52525b",
        isDark: effectiveIsDark,
      })
    : null;
  const shortPalette = shortPaletteEnabled
    ? getShortCatalogReadablePalette({
        brandColor:
          store.brandColor ||
          (cfg.vars as Record<string, string | undefined> | undefined)?.["--primary"],
        pageBg: resolvedPageBg,
        cardBg: resolvedCardBg,
        textColor: effectiveTextColor,
        mutedColor: effectiveIsDark ? "#a1a1aa" : "#71717a",
        isDark: effectiveIsDark,
      })
    : null;

  // Apply brand color and background color overrides
  // All foreground vars recalculated from effectiveIsDark so any model+bg combo stays readable
  const themeVars: React.CSSProperties = {
    ...cfg.vars,
    "--foreground": autoContrastPalette
      ? autoContrastPalette.textColor
      : shortPalette
        ? shortPalette.readableText
        : effectiveTextColor,
    "--card-foreground": autoContrastPalette
      ? autoContrastPalette.textColor
      : shortPalette
        ? shortPalette.readableText
        : effectiveTextColor,
    "--foreground-muted": autoContrastPalette
      ? autoContrastPalette.mutedColor
      : effectiveIsDark
        ? "#a1a1aa"
        : "#52525b",
    "--muted-foreground": autoContrastPalette
      ? autoContrastPalette.mutedColor
      : shortPalette
        ? shortPalette.readableMuted
        : effectiveIsDark
          ? "#a1a1aa"
          : "#71717a",
    "--muted": effectiveIsDark ? "#1e293b" : "#f1f5f9",
    "--secondary": effectiveIsDark ? "#1e2535" : "#f8fafc",
    "--border": (store as any).accentColor || (effectiveIsDark ? "#334155" : "#e2e8f0"),
    ...(autoContrastPalette
      ? { "--primary": autoContrastPalette.primary }
      : store.brandColor
        ? { "--primary": store.brandColor }
        : {}),
    "--primary-foreground": autoContrastPalette
      ? autoContrastPalette.primaryForeground
      : primaryTextColor,
    ...(autoContrastPalette
      ? {
          "--primary-ink": autoContrastPalette.primaryInk,
          "--f77-on-primary": autoContrastPalette.primaryForeground,
          "--price-color": autoContrastPalette.priceColor,
          "--wa-outline-color": autoContrastPalette.waOutlineColor,
        }
      : shortPalette
        ? {
            "--price-color": shortPalette.readablePrice,
            "--wa-outline-color": shortPalette.readableBrandOutline,
          }
        : {}),
    ...(customBg ? { "--background": customBg } : { "--background": effectiveIsDark ? "#0c0a09" : "#ffffff" }),
    ...(effectiveCardBg ? { "--card": effectiveCardBg } : { "--card": effectiveIsDark ? "#1c1917" : "#ffffff" }),
    ...((store as any).borderRadius ? { "--radius": (store as any).borderRadius } : {}),
    // Gradient for locked models — sets the actual background-image CSS property
    ...(modelGradient ? { backgroundImage: modelGradient } : { backgroundImage: "none" }),
  } as unknown as React.CSSProperties;

  /* ── Bio-Link Customizations (Theme & Buttons) ── */
  const isBioMode = mode === "bio";
  const bioTheme = store.bioTheme || "default";
  const bioTypography = store.bioTypography || "sans";

  let bioThemeVars: React.CSSProperties = { ...themeVars };
  let finalIsDark = effectiveIsDark;

  if (isBioMode && bioTheme !== "default") {
    let background = "#09090b";
    let isDark = true;
    let cardBg = "rgba(255,255,255,0.06)";
    let borderCol = "rgba(255,255,255,0.1)";

    if (bioTheme === "dark") {
      background = "#09090b";
      isDark = true;
      cardBg = "#18181b";
      borderCol = "#27272a";
    } else if (bioTheme === "sunset") {
      background = "linear-gradient(135deg, #1e1b4b 0%, #311042 50%, #4c1d95 100%)";
      isDark = true;
      cardBg = "rgba(255, 255, 255, 0.05)";
      borderCol = "rgba(255, 255, 255, 0.1)";
    } else if (bioTheme === "forest") {
      background = "linear-gradient(135deg, #022c22 0%, #064e3b 50%, #022c22 100%)";
      isDark = true;
      cardBg = "rgba(255, 255, 255, 0.05)";
      borderCol = "rgba(255, 255, 255, 0.1)";
    } else if (bioTheme === "neon") {
      background = "radial-gradient(circle at center, #0c001c 0%, #020005 100%)";
      isDark = true;
      cardBg = "rgba(255, 0, 128, 0.05)";
      borderCol = "rgba(0, 255, 240, 0.2)";
    } else if (bioTheme === "glass") {
      background = "linear-gradient(135deg, #0f172a 0%, #1e1b4b 30%, #311042 70%, #0f172a 100%)";
      isDark = true;
      cardBg = "rgba(255, 255, 255, 0.08)";
      borderCol = "rgba(255, 255, 255, 0.15)";
    } else if (bioTheme === "pastel") {
      background = "linear-gradient(135deg, #fef08a 0%, #fbcfe8 50%, #c084fc 100%)";
      isDark = false;
      cardBg = "rgba(255, 255, 255, 0.4)";
      borderCol = "rgba(255, 255, 255, 0.6)";
    } else if (bioTheme === "ocean") {
      background = "linear-gradient(135deg, #083344 0%, #0f172a 50%, #0c4a6e 100%)";
      isDark = true;
      cardBg = "rgba(255, 255, 255, 0.05)";
      borderCol = "rgba(255, 255, 255, 0.1)";
    } else if (bioTheme === "custom") {
      const isCustomImage = !!store.bioBgImage && effectivePlan !== "semilla";
      if (isCustomImage) {
        background = `url(${toCdnUrl(store.bioBgImage)})`;
        isDark = true;
        cardBg = "rgba(255, 255, 255, 0.08)";
        borderCol = "rgba(255, 255, 255, 0.15)";
      } else {
        const customColor = store.bioBgColor || "#0f172a";
        background = customColor;
        // Check color brightness
        const hex = customColor.replace("#", "");
        const rgb = parseInt(hex, 16);
        const r = (rgb >> 16) & 0xff;
        const g = (rgb >> 8) & 0xff;
        const b = (rgb >> 0) & 0xff;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        isDark = luma < 128;
        cardBg = isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(15, 23, 42, 0.05)";
        borderCol = isDark ? "rgba(255, 255, 255, 0.1)" : "rgba(15, 23, 42, 0.1)";
      }
    }

    finalIsDark = isDark;
    bioThemeVars = {
      ...cfg.vars,
      "--background":
        background.includes("gradient") || background.startsWith("url(") ? "#0f172a" : background,
      "--foreground": isDark ? "#f8fafc" : "#0f172a",
      "--foreground-muted": isDark ? "#cbd5e1" : "#475569",
      "--muted-foreground": isDark ? "#94a3b8" : "#64748b",
      "--muted": isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)",
      "--secondary": isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.02)",
      "--border": borderCol,
      "--card": cardBg,
      ...(store.brandColor ? { "--primary": store.brandColor } : {}),
      "--primary-foreground": primaryTextColor,
      ...(background.includes("gradient") || background.startsWith("url(")
        ? {
            backgroundImage: background,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
          }
        : { backgroundImage: "none" }),
    } as any;
  }

  const getButtonStyle = (styleId: string) => {
    const activeStyle = effectivePlan === "semilla" ? "pill-solid" : styleId || "pill-solid";
    const parts = activeStyle.split("-");
    const shape = parts[0] || "pill";
    const type = parts[1] || "solid";

    let radiusClass = "rounded-full";
    if (shape === "rounded") radiusClass = "rounded-lg";
    if (shape === "sharp") radiusClass = "rounded-none";

    return { shape, type, radiusClass };
  };

  const renderBioButton = (
    href: string,
    label: string,
    defaultBg: string,
    defaultBorder: string,
    defaultText: string,
    platform:
      | "whatsapp"
      | "location"
      | "instagram"
      | "facebook"
      | "tiktok"
      | "linkedin"
      | "youtube"
      | "spotify"
      | "pinterest"
      | "twitter"
      | "custom",
    customIcon?: React.ReactNode,
    onClick?: (e: React.MouseEvent) => void,
    overrideBg?: string,
    overrideText?: string,
    thumbnailUrl?: string,
    iconName?: string,
  ) => {
    const buttonStyleId = store.bioButtonStyle || "pill-solid";
    const { shape, type, radiusClass } = getButtonStyle(buttonStyleId);

    const customBg = overrideBg || store.bioButtonColor;
    const customText = overrideText || store.bioButtonTextColor;

    const baseBg = customBg || defaultBg;
    const baseText = customText || (customBg ? "#ffffff" : defaultText);

    let bg = baseBg;
    let borderColor = customBg ? baseBg : defaultBorder;
    let color = baseText;
    let extraClasses = "";

    if (type === "solid") {
      bg = baseBg;
      borderColor = customBg ? baseBg : defaultBorder;
      color = baseText;
    } else if (type === "outline") {
      bg = "transparent";
      borderColor = baseBg;
      color = customText || baseBg;
    } else if (type === "glass") {
      bg = finalIsDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.06)";
      borderColor = finalIsDark ? "rgba(255, 255, 255, 0.15)" : "rgba(15, 23, 42, 0.12)";
      color = customText || (finalIsDark ? "#ffffff" : "#0f172a");
      extraClasses = "backdrop-blur-md";
    }

    const hoverGlow = baseBg.startsWith("linear") ? "#dc2743" : baseBg;
    const isCustomColor = !!(customBg || customText);
    const isMonochrome = type === "outline" || type === "glass" || isCustomColor;

    const getMonochromeIcon = () => {
      const iconClass = "h-5 w-5";
      if (platform === "whatsapp") return <WhatsAppIcon className={iconClass} />;
      if (platform === "location") return <MapPin className={iconClass} />;
      if (platform === "instagram") return <Instagram className={iconClass} />;
      if (platform === "facebook") return <Facebook className={iconClass} />;
      if (platform === "linkedin") return <Linkedin className={iconClass} />;
      if (platform === "youtube") return <Youtube className={iconClass} />;
      if (platform === "spotify") return <Music className={iconClass} />;
      if (platform === "twitter") return <Twitter className={iconClass} />;
      if (platform === "tiktok") return <Tiktok className={iconClass} />;
      return <Star className={iconClass} />;
    };

    const getCustomLucideIcon = (name: string) => {
      const iconClass = "h-5 w-5";
      if (name === "globe") return <Globe className={iconClass} />;
      if (name === "phone") return <Phone className={iconClass} />;
      if (name === "map-pin") return <MapPin className={iconClass} />;
      if (name === "instagram") return <Instagram className={iconClass} />;
      if (name === "facebook") return <Facebook className={iconClass} />;
      if (name === "linkedin") return <Linkedin className={iconClass} />;
      if (name === "youtube") return <Youtube className={iconClass} />;
      if (name === "music" || name === "spotify") return <Music className={iconClass} />;
      if (name === "twitter") return <Twitter className={iconClass} />;
      if (name === "tiktok") return <Tiktok className={iconClass} />;
      return <Star className={iconClass} />;
    };

    return (
      <a
        href={href}
        onClick={onClick}
        target={href.startsWith("#") ? undefined : "_blank"}
        rel={href.startsWith("#") ? undefined : "noopener noreferrer"}
        className={cn(
          "relative w-full p-1.5 pr-6 font-extrabold uppercase text-xs tracking-widest transition-all duration-300 flex items-center shadow-md hover:scale-[1.02] active:scale-[0.98] border select-none group overflow-hidden hover:shadow-[0_0_20px_var(--hover-glow)]",
          radiusClass,
          extraClasses,
        )}
        style={
          {
            background: bg,
            borderColor: borderColor,
            color: color,
            "--hover-glow": hoverGlow,
          } as React.CSSProperties
        }
      >
        <div className="absolute inset-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-premium-shimmer pointer-events-none" />

        <div
          className={cn(
            "h-9 w-9 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-300 overflow-hidden",
            isMonochrome && !thumbnailUrl
              ? "bg-transparent"
              : "bg-white rounded-full shadow-inner border border-zinc-100 text-zinc-800",
          )}
        >
          {thumbnailUrl ? (
            <img src={getOptimizedImageUrl(thumbnailUrl, 100)} alt={label} className="h-full w-full object-cover" />
          ) : iconName && iconName !== "" ? (
            getCustomLucideIcon(iconName)
          ) : isMonochrome ? (
            getMonochromeIcon()
          ) : (
            customIcon
          )}
        </div>
        <span className="flex-1 text-center pr-3">{label}</span>
      </a>
    );
  };

  /* ── Price range bounds ─────────────────────────────────────── */
  const priceBounds = useMemo(
    () => computePriceBounds(productsWithImages, store.priceBounds),
    [productsWithImages, store.priceBounds],
  );
  const priceMin = priceBounds.min;
  const priceMax = priceBounds.max;

  const hasPriceFilter = Boolean(store.priceFilterEnabled) && hasUsablePriceBounds(priceBounds);
  const activePriceFilter = useMemo(
    () => (hasPriceFilter && isPriceRangeActive(priceRange, priceBounds) ? priceRange : null),
    [hasPriceFilter, priceRange, priceBounds],
  );

  /* ── Derived data ────────────────────────────────── */
  const hasNoProductsAtAll = useMemo(() => {
    return productsWithImages.filter((p) => p.visible && !p.isSample).length === 0;
  }, [productsWithImages]);

  const visibleCategories = useMemo(() => {
    return getCategoriesWithVisibleProducts(store.categories || [], productsWithImages);
  }, [store.categories, productsWithImages]);
  const showCategoryBar = visibleCategories.length >= 2;

  const hasVisibleSaleProducts = useMemo(() => {
    return productsWithImages.some((p) => p.visible && !p.isSample && p.isOnSale);
  }, [productsWithImages]);

  const rawFiltered = useMemo(() => {
    const products = productsWithImages;

    // Los productos sample son solo para previsualización interna del admin.
    // Nunca se muestran en el catálogo público.
    const visibleProducts = products
      .filter((p) => p.visible && !p.isSample)
      .slice(0, effectiveProductLimit === Infinity ? undefined : effectiveProductLimit);

    return visibleProducts
      .filter((p) => {
        if (activeCat === "all") return true;
        if (activeCat === "sale") return p.isOnSale;
        return p.categoryId === activeCat;
      })
      .filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
      .filter((p) => matchesPriceRange(p, activePriceFilter, priceBounds));
  }, [
    productsWithImages,
    activeCat,
    query,
    activePriceFilter,
    priceBounds,
    effectiveProductLimit,
  ]);

  const shortCatalogEnabledInit = isShortCatalogEnabled(store);
  const shortCatalogCountInit = getShortCatalogProductCount(store);
  const INITIAL_VISIBLE_LIMIT =
    shortCatalogEnabledInit && shortCatalogCountInit >= 1 && shortCatalogCountInit <= 5 ? 5 : 4;
  const INITIAL_FEATURED_LIMIT = 3;
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_LIMIT);
  const [featuredRenderLimit, setFeaturedRenderLimit] = useState(INITIAL_FEATURED_LIMIT);
  const [isCategoryFetching, setIsCategoryFetching] = useState(false);
  const [isPriceFetching, setIsPriceFetching] = useState(false);
  const [isServerSearching, setIsServerSearching] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [categoryFetchError, setCategoryFetchError] = useState(false);
  const [searchFetchError, setSearchFetchError] = useState(false);
  const [priceFetchError, setPriceFetchError] = useState(false);
  const [categoryRetryNonce, setCategoryRetryNonce] = useState(0);
  const [searchRetryNonce, setSearchRetryNonce] = useState(0);
  const [priceRetryNonce, setPriceRetryNonce] = useState(0);
  const loadMoreInFlightRef = useRef<string | null>(null);
  const hasActiveHeroBanner = activeBanners.length > 0;
  const isInitialFilterMountRef = useRef(true);

  // Reiniciar el límite visible al cambiar cualquier filtro, búsqueda o categoría (sin sobrescribir el primer render)
  useEffect(() => {
    if (isInitialFilterMountRef.current) {
      isInitialFilterMountRef.current = false;
      return;
    }
    setVisibleLimit(INITIAL_VISIBLE_LIMIT);
    setFeaturedRenderLimit(INITIAL_FEATURED_LIMIT);
  }, [activeCat, query, activePriceFilter]);

  const filtered = useMemo(() => {
    return rawFiltered.slice(0, visibleLimit);
  }, [rawFiltered, visibleLimit]);

  const isNarrowing = activeCat !== "all" || query.trim() !== "" || activePriceFilter !== null;

  // F73-B: Puerta única, conteo (C1) y composición de catálogo corto (1–5 productos).
  // Para tiendas existentes (antes del corte y fuera de lista aprobada) todo queda apagado (0 píxeles distintos).
  const shortCatalogEnabled = isShortCatalogEnabled(store);
  const shortCatalogCount = getShortCatalogProductCount(store);
  const hasGridAdInShort = shouldShowGridAd(shortCatalogCount, effectivePlan, isMockup);
  const firstProductHasImage = productHasRealImage(
    allProducts.find((p) => p.visible !== false && !(p as any).isSample && !(p as any).is_sample) ??
      allProducts[0],
  );
  const shortLayout = getShortCatalogLayout({
    enabled: shortCatalogEnabled,
    designId: spec.id,
    totalProductsCount: shortCatalogCount,
    isNarrowing,
    hasGridAd: hasGridAdInShort,
    hasFirstImage: firstProductHasImage,
    hasBanner: hasActiveHeroBanner,
    aspectRatio: photoAspect?.ratio ?? null,
  });
  const shortContactStripeActive =
    shortLayout.isShortActive &&
    mode === "catalog" &&
    !isNarrowing &&
    shouldShowContactStripe(filtered.length);
  const shortSingleCardClass =
    shortLayout.mode === "single-full"
      ? isMockup
        ? "col-span-2 w-full"
        : "col-span-full w-full max-w-[420px] mx-auto"
      : "";
  const shortLastFullCardClass =
    shortLayout.mode === "last-full"
      ? isMockup
        ? "col-span-2 w-full"
        : "col-span-2 sm:col-span-1"
      : "";
  const shortLastCenteredCardClass =
    shortLayout.mode === "last-centered"
      ? isMockup
        ? "col-span-2 w-[calc(50%-0.5rem)] justify-self-center"
        : "col-span-2 w-[calc(50%-0.5rem)] justify-self-center sm:col-span-1 sm:w-full"
      : "";
  const shortHorizontalSingleClass = isMockup
    ? "col-span-2 w-full"
    : "col-span-full w-full max-w-[420px] mx-auto";
  const shortHorizontalLastClass = isMockup ? "col-span-2" : "col-span-2 sm:hidden";
  const shortDesktopFallbackClass = isMockup ? "hidden" : "hidden sm:flex";

  const effectiveBloomBannerStyle = resolveEffectiveBloomBannerStyle({
    niche: store.niche,
    bannerStyle: store.bannerStyle,
    isTiendaEstiloAnterior,
    fixedCorteBanner: spec.estiloFijo?.corteBanner,
  });

  const removeMainTopPadding = shouldRemoveMainTopPadding({
    layout: cfg.layout,
    mode,
    isNarrowing,
    showsBrandCover,
    activeBannersCount: activeBanners.length,
    effectiveBannerStyle: effectiveBloomBannerStyle,
  });

  useEffect(() => {
    if (!isProfileDesign || isNarrowing || mode !== "catalog") {
      setProfileHeaderOutOfView(false);
      return;
    }

    const el = profileHeaderRef.current;
    if (!el) return;

    if (typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          // Mostrar la barra superior solo cuando toda la tarjeta Perfil salió del viewport hacia arriba
          setProfileHeaderOutOfView(!entry.isIntersecting && entry.boundingClientRect.top < 0);
        },
        { threshold: 0 },
      );
      observer.observe(el);
      return () => observer.disconnect();
    }

    const handleScrollFallback = () => {
      const rect = el.getBoundingClientRect();
      setProfileHeaderOutOfView(rect.bottom <= 0);
    };
    window.addEventListener("scroll", handleScrollFallback, { passive: true });
    handleScrollFallback();
    return () => window.removeEventListener("scroll", handleScrollFallback);
  }, [isProfileDesign, isNarrowing, mode]);

  const profileBarScrolled = isProfileDesign && (isNarrowing || profileHeaderOutOfView);

  const activeCategoryObj = useMemo(() => {
    return store?.categories?.find((c) => c.id === activeCat);
  }, [store?.categories, activeCat]);

  const expectedCategoryCount = activeCategoryObj?.productCount;

  const allProductsRef = useRef(allProducts);
  allProductsRef.current = allProducts;
  const allProductsLengthRef = useRef(allProducts.length);
  allProductsLengthRef.current = allProducts.length;
  const fetchedPriceKeyRef = useRef<string | null>(null);
  const prevPriceBoundsRef = useRef<{ min: number; max: number } | null>({ min: priceMin, max: priceMax });

  const activePriceMin = activePriceFilter ? activePriceFilter[0] : null;
  const activePriceMax = activePriceFilter ? activePriceFilter[1] : null;
  const viewKey = `${store.slug}|${activeCat}|${query.trim()}|${activePriceMin ?? ""}|${activePriceMax ?? ""}`;
  const viewKeyRef = useRef(viewKey);
  viewKeyRef.current = viewKey;
  const isViewExhausted = Boolean(exhaustedViewKeys[viewKey]);

  const getViewCursor = useCallback(
    (
      key: string,
      cat: string = activeCat,
      q: string = query,
      hasPrice: boolean = Boolean(activePriceFilter),
    ) => {
      const stored = viewCursorRef.current.get(key);
      if (stored !== undefined) return stored;
      return computeInitialViewCursor({
        initialStoreProducts: initialStoreProductsRef.current,
        activeCat: cat,
        query: q,
        hasPriceFilter: hasPrice,
      });
    },
    [activeCat, query, activePriceFilter],
  );

  const markViewExhausted = useCallback((key: string) => {
    setExhaustedViewKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  useEffect(() => {
    loadMoreInFlightRef.current = null;
    setIsLoadingMore(false);
    setLoadMoreError(false);
    setCategoryFetchError(false);
    setSearchFetchError(false);
    setPriceFetchError(false);
  }, [viewKey]);

  useEffect(() => {
    setPriceRange(null);
    fetchedPriceKeyRef.current = null;
    prevPriceBoundsRef.current = null;
    viewCursorRef.current = new Map();
    setExhaustedViewKeys({});
    setPaginationTick((t) => t + 1);
  }, [store.id]);

  useEffect(() => {
    const nextBounds = { min: priceMin, max: priceMax };
    const prev = prevPriceBoundsRef.current;
    prevPriceBoundsRef.current = nextBounds;
    if (!prev || (prev.min === nextBounds.min && prev.max === nextBounds.max)) return;
    setPriceRange((curr) => {
      if (!curr) return curr;
      const nextLo = nextBounds.min < prev.min && curr[0] <= prev.min ? nextBounds.min : curr[0];
      const nextHi = nextBounds.max > prev.max && curr[1] >= prev.max ? nextBounds.max : curr[1];
      if (nextLo === curr[0] && nextHi === curr[1]) return curr;
      return normalizePriceRange(nextLo, nextHi, nextBounds);
    });
  }, [priceMin, priceMax]);

  const hasMoreProducts = useMemo(() => {
    void paginationTick;
    if (mode === "bio") return false;
    if (visibleLimit < rawFiltered.length) return true;
    if (isMockup || isViewExhausted) return false;
    if (activePriceFilter) return false;

    const trimmedQuery = query.trim();
    const cursor = getViewCursor(viewKey);

    if (trimmedQuery.length >= 2) {
      if (!viewCursorRef.current.has(viewKey)) return false;
      return cursor < totalProductsCount;
    }

    if (activeCat === "all") {
      return cursor < totalProductsCount;
    }

    if (activeCat === "sale") {
      return false;
    }

    // Para una categoría específica
    if (expectedCategoryCount !== undefined) {
      return cursor < expectedCategoryCount;
    }

    return cursor < totalProductsCount;
  }, [
    paginationTick,
    mode,
    visibleLimit,
    rawFiltered.length,
    isMockup,
    isViewExhausted,
    activeCat,
    totalProductsCount,
    query,
    activePriceFilter,
    expectedCategoryCount,
    getViewCursor,
    viewKey,
  ]);

  const loadMoreProducts = useCallback(async () => {
    if (mode === "bio") return;
    // 1. Si todavía hay productos en el arreglo filtrado en memoria
    if (visibleLimit < rawFiltered.length) {
      setVisibleLimit((prev) => prev + 12);
      return;
    }

    const reqKey = viewKeyRef.current;
    // 2. Si faltan productos en la base de datos para la vista actual, solicitar el siguiente bloque
    if (loadMoreInFlightRef.current === reqKey || isMockup || !store?.slug) {
      return;
    }

    loadMoreInFlightRef.current = reqKey;
    setIsLoadingMore(true);
    setLoadMoreError(false);

    try {
      const isFilteringCat = activeCat !== "all" && activeCat !== "sale";
      const trimmedQuery = query.trim();
      const isSearching = Boolean(trimmedQuery);
      const pageLimit = 24;
      const viewTotal =
        isFilteringCat && !isSearching && expectedCategoryCount !== undefined
          ? expectedCategoryCount
          : totalProductsCount;
      const maxPages = computeMaxPagesForView(viewTotal, pageLimit);

      let cursor = getViewCursor(reqKey);
      let pagesFetched = 0;
      let reachedEnd = false;
      const knownIds = new Set(allProductsRef.current.map((p) => p.id));
      const accumulatedNew: Product[] = [];

      while (pagesFetched < maxPages) {
        pagesFetched += 1;
        const { data, error } = await invokePublicRpcWithRetry(
          "get_public_store_products",
          {
            p_store_slug: store.slug,
            p_page_offset: cursor,
            p_page_limit: pageLimit,
            p_category_id: isFilteringCat ? activeCat : null,
            p_search_query: isSearching ? trimmedQuery : null,
          },
          CATALOG_LIST_RPC_RETRY,
        );

        if (viewKeyRef.current !== reqKey) return;

        if (error) {
          setLoadMoreError(true);
          return;
        }

        const batch = Array.isArray(data) ? data : [];
        if (batch.length === 0) {
          reachedEnd = true;
          break;
        }

        cursor += batch.length;
        viewCursorRef.current.set(reqKey, cursor);

        const mappedBatch: Product[] = batch.map(mapRpcProduct);
        for (const prod of mappedBatch) {
          if (!knownIds.has(prod.id)) {
            knownIds.add(prod.id);
            accumulatedNew.push(prod);
          }
        }

        const isLastPage =
          batch.length < pageLimit ||
          (!isSearching && viewTotal > 0 && cursor >= viewTotal);

        if (isLastPage) {
          reachedEnd = true;
          break;
        }

        if (accumulatedNew.length > 0) {
          break;
        }
        // Página con puros repetidos: pedir la siguiente en la misma acción hasta encontrar nuevos o llegar al final
      }

      if (reachedEnd || (pagesFetched >= maxPages && accumulatedNew.length === 0)) {
        markViewExhausted(reqKey);
      }

      if (accumulatedNew.length > 0) {
        setAllProducts((prev) => mergeProductsInDbOrder(prev, accumulatedNew));
        setVisibleLimit((prev) => prev + 12);
      }
      setPaginationTick((t) => t + 1);
    } catch (err) {
      if (viewKeyRef.current === reqKey) {
        setLoadMoreError(true);
      }
      console.error("[loadMoreProducts] Error cargando siguiente bloque:", err);
    } finally {
      if (loadMoreInFlightRef.current === reqKey) {
        loadMoreInFlightRef.current = null;
      }
      if (viewKeyRef.current === reqKey) {
        setIsLoadingMore(false);
      }
    }
  }, [
    mode,
    visibleLimit,
    rawFiltered.length,
    isMockup,
    store?.slug,
    activeCat,
    query,
    expectedCategoryCount,
    totalProductsCount,
    getViewCursor,
    markViewExhausted,
  ]);

  const handleRetryLoadMore = useCallback(() => {
    setLoadMoreError(false);
    void loadMoreProducts();
  }, [loadMoreProducts]);

  // Carga inmediata de categoría al hacer clic en ella (si su posición de lectura aún está en 0)
  useEffect(() => {
    if (isMockup || !store?.slug || activeCat === "all" || activeCat === "sale") {
      setIsCategoryFetching(false);
      return;
    }
    if (categoryFetchError) return;

    const catViewKey = `${store.slug}|${activeCat}|||`;
    const initialCatCursor = getViewCursor(catViewKey, activeCat, "", false);
    const expectedCount = expectedCategoryCount ?? 1;

    if (initialCatCursor === 0 && !viewCursorRef.current.has(catViewKey) && expectedCount > 0) {
      let isMounted = true;
      setIsCategoryFetching(true);
      setCategoryFetchError(false);

      invokePublicRpcWithRetry(
        "get_public_store_products",
        {
          p_store_slug: store.slug,
          p_page_offset: 0,
          p_page_limit: 24,
          p_category_id: activeCat,
          p_search_query: null,
        },
        CATALOG_LIST_RPC_RETRY,
      )
        .then(({ data, error }: any) => {
          if (!isMounted) return;
          if (error) {
            setCategoryFetchError(true);
            return;
          }
          const batch = Array.isArray(data) ? data : [];
          viewCursorRef.current.set(catViewKey, batch.length);
          if (
            batch.length < 24 ||
            (expectedCategoryCount !== undefined && batch.length >= expectedCategoryCount)
          ) {
            markViewExhausted(catViewKey);
          }
          if (batch.length > 0) {
            const newBatch: Product[] = batch.map(mapRpcProduct);
            setAllProducts((prev) => mergeProductsInDbOrder(prev, newBatch));
          }
          setPaginationTick((t) => t + 1);
        })
        .catch((err: any) => {
          if (isMounted) setCategoryFetchError(true);
          console.error("[categoryFetch] Error fetching category products:", err);
        })
        .finally(() => {
          if (isMounted) setIsCategoryFetching(false);
        });

      return () => {
        isMounted = false;
        setIsCategoryFetching(false);
      };
    } else {
      setIsCategoryFetching(false);
    }
  }, [
    activeCat,
    isMockup,
    store?.slug,
    expectedCategoryCount,
    categoryRetryNonce,
    categoryFetchError,
    getViewCursor,
    markViewExhausted,
  ]);

  // Búsqueda en servidor al escribir en el buscador con debounce
  useEffect(() => {
    if (isMockup || !store?.slug || allProductsLengthRef.current >= totalProductsCount) {
      setIsServerSearching(false);
      setSearchFetchError(false);
      return;
    }

    const trimmedQuery = query.trim();
    if (trimmedQuery.length < 2) {
      setIsServerSearching(false);
      setSearchFetchError(false);
      return;
    }

    let cancelled = false;
    setIsServerSearching(true);
    setSearchFetchError(false);

    const timer = setTimeout(async () => {
      try {
        const { data, error } = await invokePublicRpcWithRetry(
          "get_public_store_products",
          {
            p_store_slug: store.slug,
            p_page_offset: 0,
            p_page_limit: 48,
            p_category_id: activeCat !== "all" && activeCat !== "sale" ? activeCat : null,
            p_search_query: trimmedQuery,
          },
          CATALOG_LIST_RPC_RETRY,
        );

        if (cancelled) return;

        if (error) {
          setSearchFetchError(true);
          return;
        }

        const batch = Array.isArray(data) ? data : [];
        const searchKey = `${store.slug}|${activeCat}|${trimmedQuery}|${activePriceMin ?? ""}|${activePriceMax ?? ""}`;
        viewCursorRef.current.set(searchKey, batch.length);
        if (batch.length < 48) {
          markViewExhausted(searchKey);
        }
        if (batch.length > 0) {
          const newBatch: Product[] = batch.map(mapRpcProduct);
          setAllProducts((prev) => mergeProductsInDbOrder(prev, newBatch));
        }
        setPaginationTick((t) => t + 1);
      } catch (err) {
        if (!cancelled) setSearchFetchError(true);
        console.error("[serverSearch] Error buscando en servidor:", err);
      } finally {
        if (!cancelled) {
          setIsServerSearching(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setIsServerSearching(false);
    };
  }, [query, activeCat, isMockup, store?.slug, totalProductsCount, searchRetryNonce]);

  // F66 PR 1b: registrar búsqueda normalizada con debounce (~1,2 s) y zero_results
  // RF-78.1: si la búsqueda en servidor falló, NO se registra como zeroResults.
  const rawFilteredCountRef = useRef(rawFiltered.length);
  rawFilteredCountRef.current = rawFiltered.length;

  useEffect(() => {
    if (mode !== "catalog" || isMockup || !store?.id || isServerSearching || searchFetchError) return;
    const normalized = normalizeSearchTerm(query);
    if (!normalized) return;

    const timer = setTimeout(() => {
      recordStoreEvent({
        storeId: store.id,
        eventType: "search",
        entry: "catalogo",
        term: normalized,
        zeroResults: rawFilteredCountRef.current === 0,
        isMockup,
        isOwner: isLoggedInStoreOwner(store.id),
      });
    }, 1200);

    return () => clearTimeout(timer);
  }, [query, mode, isMockup, store?.id, isServerSearching, searchFetchError]);

  // Consulta en servidor por rango de precios para catálogos grandes (>36 productos)
  useEffect(() => {
    if (
      mode === "bio" ||
      isMockup ||
      !store.slug ||
      activePriceMin === null ||
      activePriceMax === null ||
      allProductsLengthRef.current >= totalProductsCount
    ) {
      if (activePriceMin === null || activePriceMax === null) fetchedPriceKeyRef.current = null;
      setIsPriceFetching(false);
      setPriceFetchError(false);
      return;
    }

    const reqKey = `${store.slug}|${activeCat}|${query.trim()}|${activePriceMin}|${activePriceMax}`;
    if (fetchedPriceKeyRef.current === reqKey) {
      setIsPriceFetching(false);
      return;
    }

    let cancelled = false;
    setIsPriceFetching(true);
    setPriceFetchError(false);

    const timer = setTimeout(async () => {
      try {
        const isFilteringCat = activeCat !== "all" && activeCat !== "sale";
        const isSearching = query.trim().length >= 2;
        const maxPlanLimit = effectiveProductLimit === Infinity ? 1000 : effectiveProductLimit;
        const serverLimit = Math.min(Math.max(totalProductsCount, 48), maxPlanLimit);

        const { data, error } = await invokePublicRpcWithRetry(
          "get_public_store_products",
          {
            p_store_slug: store.slug,
            p_page_offset: 0,
            p_page_limit: serverLimit,
            p_category_id: isFilteringCat ? activeCat : null,
            p_search_query: isSearching ? query.trim() : null,
            p_min_price: activePriceMin,
            p_max_price: activePriceMax,
          },
          CATALOG_LIST_RPC_RETRY,
        );

        if (cancelled) return;

        if (!error && Array.isArray(data)) {
          fetchedPriceKeyRef.current = reqKey;
          if (data.length > 0) {
            const newBatch: Product[] = data.map(mapRpcProduct);
            setAllProducts((prev) => mergeProductsInDbOrder(prev, newBatch));
          }
          return;
        }

        // Compatibilidad previa a aplicar migración SQL: paginar firma legacy de 5 args en lotes
        if (error && shouldFallbackToLegacyProductsRpc(error)) {
          let offset = allProductsLengthRef.current;
          const batchSize = 48;
          const collected: Product[] = [];
          const maxOffset = Math.min(totalProductsCount, maxPlanLimit);
          let legacyFailed = false;

          while (offset < maxOffset && !cancelled) {
            const { data: legacyData, error: legacyError } = await invokePublicRpcWithRetry(
              "get_public_store_products",
              {
                p_store_slug: store.slug,
                p_page_offset: offset,
                p_page_limit: batchSize,
                p_category_id: null,
                p_search_query: null,
              },
              CATALOG_LIST_RPC_RETRY,
            );
            if (legacyError) {
              legacyFailed = true;
              break;
            }
            if (!Array.isArray(legacyData) || legacyData.length === 0) break;
            collected.push(...legacyData.map(mapRpcProduct));
            offset += legacyData.length;
            if (legacyData.length < batchSize) break;
          }

          if (!cancelled) {
            if (legacyFailed) {
              setPriceFetchError(true);
            } else {
              fetchedPriceKeyRef.current = reqKey;
            }
            if (collected.length > 0) {
              setAllProducts((prev) => mergeProductsInDbOrder(prev, collected));
            }
          }
          return;
        }

        if (error) {
          setPriceFetchError(true);
        }
      } catch (err) {
        if (!cancelled) setPriceFetchError(true);
        console.error("[priceFilterFetch] Error consultando rango de precios:", err);
      } finally {
        if (!cancelled) setIsPriceFetching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setIsPriceFetching(false);
    };
  }, [
    mode,
    isMockup,
    store.slug,
    activePriceMin,
    activePriceMax,
    activeCat,
    query,
    totalProductsCount,
    effectiveProductLimit,
    priceRetryNonce,
  ]);

  const activeFilterError = categoryFetchError || searchFetchError || priceFetchError;
  const handleRetryActiveFilterFetch = useCallback(() => {
    if (categoryFetchError) {
      setCategoryFetchError(false);
      setCategoryRetryNonce((n) => n + 1);
    }
    if (searchFetchError) {
      setSearchFetchError(false);
      setSearchRetryNonce((n) => n + 1);
    }
    if (priceFetchError) {
      setPriceFetchError(false);
      fetchedPriceKeyRef.current = null;
      setPriceRetryNonce((n) => n + 1);
    }
  }, [categoryFetchError, searchFetchError, priceFetchError]);

  // Hidratación de productos del carrito fuera de los primeros 36 (sin mezclarlos en la grilla del catálogo)
  const [extraCartProducts, setExtraCartProducts] = useState<Record<string, Product>>({});
  const [confirmedUnavailableProductIds, setConfirmedUnavailableProductIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [unverifiedProductIds, setUnverifiedProductIds] = useState<Set<string>>(() => new Set());
  const [isHydratingCart, setIsHydratingCart] = useState(false);
  const [cartVerifyError, setCartVerifyError] = useState(false);

  useEffect(() => {
    setExtraCartProducts({});
    setConfirmedUnavailableProductIds(new Set());
    setUnverifiedProductIds(new Set());
    setIsHydratingCart(false);
    setCartVerifyError(false);
  }, [store.id]);

  const missingCartProductIds = useMemo(() => {
    if (isMockup || cart.length === 0) return [];
    const loadedIds = new Set(productsWithImages.map((p) => p.id));
    const missing = new Set<string>();
    for (const c of cart) {
      if (
        !loadedIds.has(c.productId) &&
        !extraCartProducts[c.productId] &&
        !confirmedUnavailableProductIds.has(c.productId) &&
        !unverifiedProductIds.has(c.productId)
      ) {
        missing.add(c.productId);
      }
    }
    return Array.from(missing);
  }, [
    isMockup,
    cart,
    productsWithImages,
    extraCartProducts,
    confirmedUnavailableProductIds,
    unverifiedProductIds,
  ]);

  const missingCartIdsKey = missingCartProductIds.join(",");

  useEffect(() => {
    if (isMockup || !missingCartIdsKey) {
      setIsHydratingCart(false);
      return;
    }
    const idsToFetch = missingCartIdsKey.split(",").filter(Boolean);
    if (idsToFetch.length === 0) return;

    let cancelled = false;
    setIsHydratingCart(true);
    setCartVerifyError(false);

    void publicSelectProducts<any[]>({
      select:
        "id,name,price,category_id,image,card_image_ext,description,is_on_sale,original_price,visible,is_sample,sort_order,variations,wholesale_tiers,created_at",
      id: `in.(${idsToFetch.join(",")})`,
      store_id: `eq.${store.id}`,
      visible: "eq.true",
    })
      .then(({ data: rows, error }) => {
        if (cancelled) return;
        if (error || !Array.isArray(rows)) {
          setCartVerifyError(true);
          setUnverifiedProductIds((prev) => {
            const next = new Set(prev);
            for (const id of idsToFetch) next.add(id);
            return next;
          });
          return;
        }

        const foundMap: Record<string, Product> = {};
        for (const row of rows) {
          if (!row?.id || row.is_sample) continue;
          foundMap[row.id] = {
            id: row.id,
            name: row.name,
            price: row.price !== null && row.price !== undefined ? Number(row.price) : null,
            categoryId: row.category_id,
            image: row.image || "",
            cardImageExt: row.card_image_ext ?? null,
            description: row.description,
            isOnSale: row.is_on_sale,
            originalPrice: row.original_price ? Number(row.original_price) : undefined,
            visible: row.visible,
            isSample: row.is_sample,
            sortOrder:
              row.sort_order !== null && row.sort_order !== undefined
                ? Number(row.sort_order)
                : 0,
            variations: Array.isArray(row.variations) ? row.variations : [],
            wholesaleTiers: Array.isArray(row.wholesale_tiers) ? row.wholesale_tiers : [],
            createdAt: row.created_at,
          };
        }

        if (Object.keys(foundMap).length > 0) {
          setExtraCartProducts((prev) => ({ ...prev, ...foundMap }));
        }

        const unavailable = idsToFetch.filter((id) => !foundMap[id]);
        if (unavailable.length > 0) {
          setConfirmedUnavailableProductIds((prev) => {
            const next = new Set(prev);
            for (const id of unavailable) next.add(id);
            return next;
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setCartVerifyError(true);
        setUnverifiedProductIds((prev) => {
          const next = new Set(prev);
          for (const id of idsToFetch) next.add(id);
          return next;
        });
      })
      .finally(() => {
        if (!cancelled) setIsHydratingCart(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isMockup, missingCartIdsKey, store.id]);

  const isCartLoading = isHydratingCart || missingCartProductIds.length > 0;

  const productsForCart = useMemo(() => {
    const extras = Object.values(extraCartProducts);
    if (extras.length === 0) return productsWithImages;
    const loadedIds = new Set(productsWithImages.map((p) => p.id));
    const uniqueExtras = extras.filter((p) => !loadedIds.has(p.id));
    return uniqueExtras.length > 0 ? [...productsWithImages, ...uniqueExtras] : productsWithImages;
  }, [productsWithImages, extraCartProducts]);

  // Cantidad total acumulada por producto (las variaciones suman juntas para el precio mayorista, RF-42.6)
  const cartLines = useMemo(
    () =>
      validateCartLines(cart, productsForCart, store, {
        confirmedUnavailableIds: confirmedUnavailableProductIds,
        unverifiedIds: unverifiedProductIds,
      }),
    [cart, productsForCart, store, confirmedUnavailableProductIds, unverifiedProductIds],
  );

  const availableCartLines = useMemo(
    () => cartLines.filter(isCartLineAvailable),
    [cartLines],
  );

  // El número del ícono del carrito cuenta solo las líneas disponibles
  const cartCount = availableCartLines.reduce((a, l) => a + l.qty, 0);
  const hasCartItems = cartCount > 0 || cartLines.length > 0 || isCartLoading;

  const total = availableCartLines.reduce((a, l) => a + (l.effectivePrice || 0) * l.qty, 0);
  const regularTotal = availableCartLines.reduce((a, l) => a + (l.basePrice || 0) * l.qty, 0);
  const totalSavings = Math.max(0, regularTotal - total);

  const appendDiziSignature = (text: string) => {
    const showBranding = effectivePlan === "semilla" ? true : (store.showDiziBranding ?? false);
    if (!showBranding) return text;
    if (effectivePlan === "semilla") {
      return `${text}\n\n_Catálogo creado gratis con Dizi: dizi.idenza.site_`;
    }
    return `${text}\n\n_Catálogo creado con Dizi: dizi.idenza.site?ref=${store.slug}_`;
  };

  /* ── Actions ─────────────────────────────────────── */
  const handleAddToCart = (product: Product, e?: React.MouseEvent): boolean => {
    if (e) {
      e.stopPropagation();
    }
    // Si el producto tiene variaciones, abrir el modal para que el cliente seleccione su opción
    if (product.variations && product.variations.length > 0) {
      setViewingProduct(product);
      return false;
    }
    cartAdd(store.id, product.id, null, { name: product.name, image: product.image });
    recordStoreEvent({
      storeId: store.id,
      eventType: "add_to_cart",
      productId: product.id,
      isMockup,
      isOwner: isLoggedInStoreOwner(store.id),
    });
    return true;
  };

  const sendOrder = () => {
    if (availableCartLines.length === 0) {
      toast.error("Los productos de tu carrito ya no están disponibles");
      return;
    }
    const hasQuoteItems = availableCartLines.some((l) => !l.effectivePrice);
    const lines = availableCartLines
      .map((l) => {
        const itemPrice = l.effectivePrice ? l.effectivePrice * l.qty : null;
        const varSuffix = l.variationName ? ` (Opción: ${l.variationName})` : "";
        if (l.isWholesaleApplied && l.effectivePrice) {
          return `• ${l.product.name}${varSuffix} x${l.qty} — ${formatPrice(itemPrice)} (${l.qty} u. × ${formatPrice(l.effectivePrice)} precio por mayor)`;
        }
        return `• ${l.product.name}${varSuffix} x${l.qty} — ${formatPrice(itemPrice)}`;
      })
      .join("\n");
    const savingsMsg = totalSavings > 0 ? `\nAhorro por mayor: -${formatPrice(totalSavings)}` : "";
    const totalMsg =
      total > 0
        ? `${formatPrice(total)}${hasQuoteItems ? " + artículos a cotizar" : ""}`
        : "A consultar";
    incClicks(store.id);
    recordStoreEvent({
      storeId: store.id,
      eventType: "order_sent",
      entry: mode === "bio" ? "bio" : "catalogo",
      items: cartCount,
      value: total,
      isMockup,
      isOwner: isLoggedInStoreOwner(store.id),
    });

    const single = activeSellers.length === 1 ? activeSellers[0] : null;
    const isSingleExtra = single && !single.isMain;

    if (hasMultipleSellers) {
      const orderBody = `quiero hacer este pedido:\n\n${lines}${savingsMsg}\n\nTotal: ${totalMsg}`;
      openWhatsAppAction(orderBody, true);
    } else if (isSingleExtra) {
      const orderBody = `quiero hacer este pedido:\n\n${lines}${savingsMsg}\n\nTotal: ${totalMsg}`;
      const msg = buildSellerMessage(single.name, orderBody);
      openWhatsAppAction(msg, true);
    } else {
      const msg = `Hola ${store.name}, quiero hacer este pedido:\n\n${lines}${savingsMsg}\n\nTotal: ${totalMsg}`;
      openWhatsAppAction(msg, true);
    }
  };

  const consultProduct = (name: string, id?: string) => {
    incClicks(store.id, id);
    const single = activeSellers.length === 1 ? activeSellers[0] : null;
    const isSingleExtra = single && !single.isMain;

    let msg: string;
    if (hasMultipleSellers) {
      msg = `me interesa el producto: ${name}`;
    } else if (isSingleExtra) {
      msg = buildSellerMessage(single.name, `me interesa el producto: ${name}`);
    } else {
      msg = `Hola, me interesa el producto: ${name}`;
    }
    const signedMsg = appendDiziSignature(msg);

    setCartOpen(false);
    setViewingProduct(null);

    openWhatsAppAction(signedMsg, false);
  };

  const scrollToLocation = () => {
    const el = document.getElementById("location-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  const supportClick = () => {
    incClicks(store.id);
    const single = activeSellers.length === 1 ? activeSellers[0] : null;
    const isSingleExtra = single && !single.isMain;

    if (hasMultipleSellers) {
      const signedMsg = appendDiziSignature("tengo una consulta.");
      openWhatsAppAction(signedMsg, false);
    } else if (isSingleExtra) {
      const msg = buildSellerMessage(single.name, "tengo una consulta.");
      const signedMsg = appendDiziSignature(msg);
      openWhatsAppAction(signedMsg, false);
    } else {
      const msg = `Hola ${store.name}, tengo una consulta.`;
      const signedMsg = appendDiziSignature(msg);
      openWhatsAppAction(signedMsg, false);
    }
  };

  /* Compartir Enlace Directo del Producto (Web Share API + Copiar al Portapapeles) */
  const shareProduct = async (product: Product, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : undefined;
    const productUrl = buildStoreUrl(store.slug, { p: product.id, origin });
    const shareData = {
      title: `${product.name} — ${store.name}`,
      text: `Mira ${product.name} en ${store.name}: ${formatPrice(product.price)}`,
      url: productUrl,
    };

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(shareData);
        toast.success("¡Enlace compartido!");
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          navigator.clipboard.writeText(productUrl);
          toast.success("¡Enlace del producto copiado!");
        }
      }
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(productUrl);
      toast.success("¡Enlace del producto copiado al portapapeles!");
    } else {
      fallbackCopy(productUrl);
      toast.success("¡Enlace copiado!");
    }
  };

  /* Compartir Enlace Directo de la Categoría Activa */
  const handleShareCategory = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (activeCat === "all") return;

    let catName = "";
    let catSlug = "";

    if (activeCat === "sale") {
      catName = "Ofertas";
      catSlug = "ofertas";
    } else {
      const catObj = store.categories?.find((c) => c.id === activeCat);
      if (!catObj) return;
      catName = cleanCategoryName(catObj.name);
      catSlug = getCategorySlug(store.categories || [], catObj);
    }

    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : undefined;
    const categoryUrl = buildStoreUrl(store.slug, { c: catSlug, origin });
    const shareData = {
      title: `${catName} — ${store.name}`,
      text: `Mira ${catName} en ${store.name}`,
      url: categoryUrl,
    };

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(shareData);
        toast.success("¡Enlace compartido!");
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          navigator.clipboard.writeText(categoryUrl);
          toast.success("¡Enlace de la categoría copiado!");
        }
      }
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(categoryUrl);
      toast.success("¡Enlace de la categoría copiado al portapapeles!");
    } else {
      fallbackCopy(categoryUrl);
      toast.success("¡Enlace copiado!");
    }
  };

  /* Sincronización de categoría inicial al montar desde URL (/t/:slug/:cat o ?c=) */
  useEffect(() => {
    if (typeof window === "undefined" || mode !== "catalog" || isMockup) return;

    let rawCat: string | null = null;
    let isFromRoutePath = false;

    if (initialCategory) {
      try {
        rawCat = decodeURIComponent(initialCategory);
      } catch {
        rawCat = initialCategory;
      }
      isFromRoutePath = true;
    } else {
      const match = window.location.pathname.match(/^\/t\/[^/]+\/([^/]+)\/?$/i);
      if (match && match[1]) {
        try {
          rawCat = decodeURIComponent(match[1]);
        } catch {
          rawCat = match[1];
        }
        isFromRoutePath = true;
      }
    }

    if (!rawCat) {
      const urlParams = new URLSearchParams(window.location.search);
      rawCat = urlParams.get("c") || urlParams.get("categoria");
    }

    if (!rawCat) return;

    const found = findCategoryByParam(store.categories || [], rawCat);
    if (found) {
      setActiveCat(found.id);
      setTimeout(() => {
        const el = document.getElementById("catalogo");
        if (el) {
          el.scrollIntoView({ behavior: "smooth" });
        }
      }, 150);

      // Si vino por query param (?c=), normalizar la barra de direcciones al formato de ruta /t/:slug/<cat>
      if (!isFromRoutePath) {
        const catSlug =
          found.id === "sale" ? "ofertas" : getCategorySlug(store.categories || [], found);
        const url = new URL(window.location.href);
        url.searchParams.delete("c");
        url.searchParams.delete("categoria");
        const cleanSlug = store.slug.replace(/^\/?t\//, "").replace(/^\//, "").replace(/\/$/, "");
        url.pathname = `/t/${cleanSlug}/${encodeURIComponent(catSlug)}`;
        window.history.replaceState(null, "", url.pathname + url.search);
      }
    } else {
      // Categoría inexistente: catálogo completo, aviso discreto y replaceState a /t/:slug conservando ?p=, ref, utm_*
      setActiveCat("all");
      setTimeout(() => {
        toast("Esa categoría ya no está disponible", { icon: "ℹ️" });
      }, 300);
      const url = new URL(window.location.href);
      url.searchParams.delete("c");
      url.searchParams.delete("categoria");
      const cleanSlug = store.slug.replace(/^\/?t\//, "").replace(/^\//, "").replace(/\/$/, "");
      url.pathname = `/t/${cleanSlug}`;
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }, [initialCategory, mode, isMockup, store.categories, store.slug]);

  /* Sincronización de URL al cambiar de categoría (history.replaceState) */
  useEffect(() => {
    if (isFirstCatRender.current) {
      isFirstCatRender.current = false;
      return;
    }
    if (mode !== "catalog" || isMockup || typeof window === "undefined") return;

    const url = new URL(window.location.href);
    url.searchParams.delete("c");
    url.searchParams.delete("categoria");
    const cleanSlug = store.slug.replace(/^\/?t\//, "").replace(/^\//, "").replace(/\/$/, "");

    if (activeCat === "all") {
      url.pathname = `/t/${cleanSlug}`;
    } else if (activeCat === "sale") {
      url.pathname = `/t/${cleanSlug}/ofertas`;
    } else {
      const catObj = store.categories?.find((c) => c.id === activeCat);
      if (catObj) {
        const slug = getCategorySlug(store.categories || [], catObj);
        url.pathname = `/t/${cleanSlug}/${encodeURIComponent(slug)}`;
      }
    }
    window.history.replaceState(null, "", url.pathname + url.search);
  }, [activeCat, mode, isMockup, store.categories, store.slug]);

  /* Desplazamiento al elegir categoría o link directo (Fase 4C) */
  const prevCatScrollRef = useRef(activeCat);
  useEffect(() => {
    if (activeCat !== "all" && activeCat !== prevCatScrollRef.current) {
      prevCatScrollRef.current = activeCat;
      const timer = setTimeout(() => {
        const el = document.getElementById("catalogo");
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 60);
      return () => clearTimeout(timer);
    }
    prevCatScrollRef.current = activeCat;
  }, [activeCat]);

  useEffect(() => {
    if (
      initialCategory ||
      (typeof window !== "undefined" &&
        window.location.pathname.match(/^\/t\/[^/]+\/[^/]+\/?$/i))
    ) {
      const timer = setTimeout(() => {
        const el = document.getElementById("catalogo");
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [initialCategory]);

  /* Barra de resultados unificada (Fase 4C - F37) */
  const renderResultsBar = () => {
    // Si no está filtrando o si no hay resultados coincidentes, no mostrar la barra
    if (!isNarrowing || rawFiltered.length === 0) return null;

    const totalCatCount =
      activePriceFilter || query.trim()
        ? rawFiltered.length
        : activeCat === "sale"
          ? productsWithImages.filter((p) => p.isOnSale).length
          : (activeCategoryObj?.productCount ?? rawFiltered.length);

    const catName =
      activeCat === "sale"
        ? "Ofertas"
        : cleanCategoryName(
            activeCategoryObj?.name ||
              store.categories?.find((c) => c.id === activeCat)?.name ||
              "",
          );

    const handleClearCategory = (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      setActiveCat("all");
    };

    const handleClearQuery = (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      setQuery("");
    };

    const handleClearPrice = (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      setPriceRange(null);
    };

    return (
      <div
        data-testid="results-bar"
        className="mb-4 flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60 animate-in fade-in duration-200"
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* Categoría activa */}
          {activeCat !== "all" && (
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground flex items-center gap-1.5">
                {activeCat === "sale" ? (
                  <>
                    <Flame className="h-4 w-4 sm:h-5 sm:w-5 text-red-500" />
                    Ofertas
                  </>
                ) : (
                  catName
                )}
              </h2>
              <span className="text-xs text-muted-foreground font-medium">
                ({totalCatCount} {totalCatCount === 1 ? "producto" : "productos"})
              </span>
              <button
                type="button"
                onClick={handleClearCategory}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-muted hover:bg-muted/80 text-foreground transition-all cursor-pointer"
                title="Quitar filtro de categoría"
              >
                <X className="h-3.5 w-3.5" />
                <span>Ver todo</span>
              </button>
            </div>
          )}

          {/* Separador si hay categoría y además búsqueda o precio */}
          {activeCat !== "all" && (query.trim() || activePriceFilter) && (
            <span className="text-muted-foreground/40 hidden sm:inline">·</span>
          )}

          {/* Búsqueda activa */}
          {query.trim() && (
            <div className="inline-flex items-center gap-1.5 bg-muted/80 px-2.5 py-1 rounded-full text-xs font-medium text-foreground">
              <span>
                {rawFiltered.length} {rawFiltered.length === 1 ? "resultado" : "resultados"} para &laquo;{query.trim()}&raquo;
              </span>
              <button
                type="button"
                onClick={handleClearQuery}
                className="text-muted-foreground hover:text-foreground p-0.5 rounded-full hover:bg-muted transition-all cursor-pointer"
                title="Borrar búsqueda"
                aria-label="Borrar búsqueda"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* B3: Aviso y acción directa cuando se busca dentro de una categoría */}
          {activeCat !== "all" && query.trim() && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <span>Buscando en {catName} ·</span>
              <button
                type="button"
                onClick={handleClearCategory}
                data-testid="search-all-store-btn"
                className="font-semibold text-primary underline underline-offset-2 hover:opacity-80 cursor-pointer"
              >
                Buscar en toda la tienda
              </button>
            </span>
          )}

          {/* Filtro de precio activo */}
          {activePriceFilter && (
            <div className="inline-flex items-center gap-1.5 bg-muted/80 px-2.5 py-1 rounded-full text-xs font-medium text-foreground">
              <span>{formatPriceRangeLabel(activePriceFilter)}</span>
              <button
                type="button"
                onClick={handleClearPrice}
                className="text-muted-foreground hover:text-foreground p-0.5 rounded-full hover:bg-muted transition-all cursor-pointer"
                title="Quitar filtro de precio"
                aria-label="Quitar filtro de precio"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Botón compartir categoría (solo si hay categoría activa) */}
        {activeCat !== "all" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleShareCategory}
            className="h-8 gap-1.5 rounded-full text-xs font-semibold px-3 shadow-xs hover:bg-primary hover:text-primary-foreground transition-all cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Compartir esta categoría</span>
          </Button>
        )}
      </div>
    );
  };

  /* Vista Sin Resultados (Fase 4C - F37) */
  const renderNoResults = () => {
    const searchTerm = query.trim();
    const single = activeSellers.length === 1 ? activeSellers[0] : null;
    const isSingleExtra = single && !single.isMain;
    const targetPhone = (isSingleExtra && single.phone) ? single.phone : store.phone;
    const waBaseMsg = searchTerm
      ? `busco: ${searchTerm}`
      : `me gustaría consultar sobre los productos de ${store.name}`;
    const waMsg = isSingleExtra
      ? buildSellerMessage(single.name, waBaseMsg)
      : (searchTerm ? `Hola, busco: ${searchTerm}` : `Hola, me gustaría consultar sobre los productos de ${store.name}`);
    const waUrl = targetPhone ? buildWaUrl(targetPhone, waMsg) : null;

    const noResultsCatName =
      activeCat === "sale"
        ? "Ofertas"
        : activeCat !== "all"
          ? cleanCategoryName(
              activeCategoryObj?.name ||
                store.categories?.find((c) => c.id === activeCat)?.name ||
                "",
            )
          : "";

    const handleClearAll = () => {
      setQuery("");
      setActiveCat("all");
      setPriceRange(null);
    };

    return (
      <div
        data-testid="no-results-view"
        className="py-16 px-4 text-center flex flex-col items-center justify-center gap-3 animate-in fade-in duration-200"
      >
        <div className="p-3 rounded-full bg-muted/50 text-muted-foreground mb-1">
          <Search className="h-6 w-6" />
        </div>
        {activeFilterError ? (
          <div
            role="alert"
            data-testid="catalog-filter-fetch-error"
            className="flex flex-col items-center justify-center gap-3"
          >
            <p className="text-sm sm:text-base font-bold text-foreground max-w-md">
              No se pudieron cargar más productos. Toca para reintentar.
            </p>
            <Button
              type="button"
              onClick={handleRetryActiveFilterFetch}
              data-testid="catalog-filter-fetch-retry"
              className="rounded-full px-6 py-2.5 min-h-[44px] text-xs font-bold cursor-pointer"
            >
              Reintentar
            </Button>
          </div>
        ) : (
        <>
        <p className="text-base sm:text-lg font-bold text-foreground max-w-md">
          {searchTerm ? (
            activeCat !== "all" && noResultsCatName ? (
              <>No encontramos &ldquo;{searchTerm}&rdquo; en {noResultsCatName}</>
            ) : (
              <>No encontramos &ldquo;{searchTerm}&rdquo;</>
            )
          ) : (
            <>No encontramos productos con los filtros seleccionados</>
          )}
        </p>
        <p className="text-xs sm:text-sm text-muted-foreground max-w-sm">
          Prueba con otras palabras o escríbenos directamente para ayudarte a conseguirlo.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {searchTerm && activeCat !== "all" && (
            <Button
              type="button"
              onClick={() => setActiveCat("all")}
              data-testid="search-all-store-btn"
              className="rounded-full px-5 py-2 text-xs font-bold cursor-pointer"
            >
              Buscar en toda la tienda
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={handleClearAll}
            className="rounded-full px-5 py-2 text-xs font-semibold cursor-pointer"
          >
            Ver todo
          </Button>
          {waUrl && (
            <a
              href={waUrl}
              target={hasMultipleSellers ? undefined : "_blank"}
              rel={hasMultipleSellers ? undefined : "noopener noreferrer"}
              onClick={(e) => {
                if (hasMultipleSellers) {
                  e.preventDefault();
                  incClicks(store.id);
                  openWhatsAppAction(waBaseMsg, false);
                } else {
                  incClicks(store.id);
                }
              }}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#25D366] hover:bg-[#1fb855] text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
            >
              <WhatsAppIcon className="h-4 w-4" />
              <span>Pregúntanos por WhatsApp</span>
            </a>
          )}
        </div>
        </>
        )}
      </div>
    );
  };

  // RF-78.4: Carga compartida de un producto por ID (usada por deep-link ?p= y por el cintillo)
  const openProductById = useCallback(
    async (targetProductId: string, isCancelledCheck?: () => boolean) => {
      if (!targetProductId) return;

      const localFound =
        allProductsRef.current.find(
          (prod) => prod.id === targetProductId && prod.visible !== false && !prod.isSample,
        ) ||
        store.products?.find(
          (prod) => prod.id === targetProductId && prod.visible !== false && !prod.isSample,
        );

      if (localFound) {
        setViewingProduct(localFound);
        return;
      }

      if (isMockup) {
        toast("Ese producto ya no está disponible", { icon: "ℹ️" });
        return;
      }

      try {
        const { data: rows, error } = await publicSelectProducts<any[]>({
          select:
            "id,name,price,category_id,image,card_image_ext,description,is_on_sale,original_price,visible,is_sample,sort_order,variations,wholesale_tiers,created_at",
          id: `eq.${targetProductId}`,
          store_id: `eq.${store.id}`,
          visible: "eq.true",
          limit: "1",
        });
        const data = Array.isArray(rows) ? rows[0] ?? null : rows;

        if (isCancelledCheck?.()) return;

        if (error || !data || data.is_sample || data.visible === false) {
          toast("Ese producto ya no está disponible", { icon: "ℹ️" });
          return;
        }

        const mappedProduct: Product = {
          id: data.id,
          name: data.name,
          price: Number(data.price),
          categoryId: data.category_id,
          image: data.image || "",
          description: data.description,
          isOnSale: data.is_on_sale,
          originalPrice: data.original_price ? Number(data.original_price) : undefined,
          visible: data.visible,
          isSample: data.is_sample,
          sortOrder: data.sort_order !== null && data.sort_order !== undefined ? Number(data.sort_order) : 0,
          variations: Array.isArray(data.variations) ? data.variations : [],
          wholesaleTiers: Array.isArray(data.wholesale_tiers) ? data.wholesale_tiers : [],
          createdAt: data.created_at,
        };

        setAllProducts((prev) => mergeProductsInDbOrder(prev, [mappedProduct]));
        setViewingProduct(mappedProduct);
      } catch {
        if (!isCancelledCheck?.()) {
          toast("Ese producto ya no está disponible", { icon: "ℹ️" });
        }
      }
    },
    [isMockup, store.id, store.products],
  );

  /* Auto-abrir producto específico si la URL contiene ?p=ID o ?producto=ID (con carga bajo demanda si está >36) */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.search);
    const targetProductId = urlParams.get("p") || urlParams.get("producto");
    if (!targetProductId) return;

    let isCancelled = false;
    void openProductById(targetProductId, () => isCancelled);

    return () => {
      isCancelled = true;
    };
  }, [openProductById]);

  /* ── Render ──────────────────────────────────────── */
  if (store.paused) {
    return <PausedStorePage store={store} />;
  }

  return (
    <div
      className={cn(
        "min-h-screen w-full overflow-x-hidden supports-[overflow:clip]:overflow-x-clip transition-colors duration-300 bg-background text-foreground",
        finalTypographyClass,
        finalIsDark ? "dark" : "",
        autoContrastEnabled && "f77-auto-contrast",
        modelId === "glam" && "theme-glam",
        modelId === "bloom" && "theme-bloom",
        modelId === "vibe" && "theme-vibe",
      )}
      style={{
        backgroundColor: "var(--background)",
        color: "var(--foreground)",
        ["--promo-bar-h" as string]: `${promoBarHeight}px`,
        ...(isBioMode && bioTheme !== "default" ? bioThemeVars : themeVars),
      }}
      translate="no"
    >
      <style>{`
        .font-serif-glam {
          font-family: 'Playfair Display', Georgia, serif !important;
        }

        .theme-glam {
          font-family: 'Playfair Display', Georgia, serif;
        }
        .theme-bloom {
          font-family: 'Quicksand', sans-serif;
        }
        .theme-vibe {
          font-family: 'Outfit', sans-serif;
        }

        @keyframes premiumShimmer {
          0% { transform: translateX(-150%) skewX(-15deg); }
          35% { transform: translateX(150%) skewX(-15deg); }
          100% { transform: translateX(150%) skewX(-15deg); }
        }
        .animate-premium-shimmer {
          animation: premiumShimmer 4s infinite ease-in-out;
        }
        .scrollbar-none {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        .scrollbar-none::-webkit-scrollbar {
          display: none;
        }
        @keyframes marquee {
          0% { transform: translate3d(0, 0, 0); }
          100% { transform: translate3d(-100%, 0, 0); }
        }
        .animate-marquee {
          animation: marquee 25s linear infinite;
        }
        .f77-auto-contrast .text-primary {
          color: var(--primary-ink) !important;
        }
        .f77-auto-contrast .text-\\[var\\(--primary\\)\\] {
          color: var(--primary-ink) !important;
        }
        .f77-auto-contrast .text-red-500 {
          color: ${finalIsDark ? "#fca5a5" : "#b91c1c"} !important;
        }
      `}</style>
      {/* Cintillo de Anuncios Promocional */}
      {isPromoBarVisible && (() => {
        const hasPromoBarAction = Boolean(
          store.promoBarActionType &&
            store.promoBarActionType !== "none" &&
            (store.promoBarActionType === "cart" || Boolean(store.promoBarActionValue?.trim())),
        );
        return (
        <div
          ref={promoBarRef}
          data-testid="promo-bar"
          className="sticky top-0 z-50 w-full flex items-center justify-between px-4 py-2 border-b backdrop-blur-md transition-all duration-300 shadow-sm"
          style={{
            backgroundColor: store.promoBarBgColor || "var(--primary)",
            color:
              store.promoBarTextColor ||
              (autoContrastEnabled && !store.promoBarBgColor
                ? "var(--primary-foreground)"
                : "#ffffff"),
            borderColor: "rgba(0,0,0,0.08)",
          }}
        >
          {/* Contenido / Botón */}
          <div
            data-testid="promo-bar-content"
            data-clickable={hasPromoBarAction ? "true" : "false"}
            className={cn(
              "flex-1 flex items-center justify-center gap-3 text-xs font-bold font-sans overflow-hidden",
              hasPromoBarAction && "cursor-pointer select-none"
            )}
            onClick={() => {
              if (!hasPromoBarAction) return;

              if (store.promoBarActionType === "product" && store.promoBarActionValue) {
                void openProductById(store.promoBarActionValue);
              } else if (store.promoBarActionType === "category" && store.promoBarActionValue) {
                const targetCat = store.promoBarActionValue;
                const catExists =
                  targetCat === "all" ||
                  targetCat === "sale" ||
                  Boolean(store.categories?.some((c) => c.id === targetCat));
                if (!catExists) {
                  toast("Esa categoría ya no está disponible", { icon: "ℹ️" });
                  return;
                }
                setActiveCat(targetCat);
                // Scroll suave a productos
                document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" });
              } else if (store.promoBarActionType === "url" && store.promoBarActionValue) {
                window.open(store.promoBarActionValue, "_blank", "noopener,noreferrer");
              } else if (store.promoBarActionType === "coupon" && store.promoBarActionValue) {
                try {
                  navigator.clipboard.writeText(store.promoBarActionValue);
                  toast.success(`¡Cupón "${store.promoBarActionValue}" copiado!`);
                } catch (e) {
                  fallbackCopy(store.promoBarActionValue);
                }
              } else if (store.promoBarActionType === "cart") {
                setCartOpen(true);
              }
            }}
          >
            {store.promoBarIsMarquee ? (
              <div className="w-full overflow-hidden whitespace-nowrap flex select-none">
                <div className="flex shrink-0 items-center justify-around min-w-full animate-marquee gap-4 pr-4">
                  <span>{store.promoBarText}</span>
                  <span className="opacity-35 select-none">✦</span>
                  <span>{store.promoBarText}</span>
                  <span className="opacity-35 select-none">✦</span>
                </div>
                <div className="flex shrink-0 items-center justify-around min-w-full animate-marquee gap-4 pr-4" aria-hidden="true">
                  <span>{store.promoBarText}</span>
                  <span className="opacity-35 select-none">✦</span>
                  <span>{store.promoBarText}</span>
                  <span className="opacity-35 select-none">✦</span>
                </div>
              </div>
            ) : (
              <span className="text-center truncate">{store.promoBarText}</span>
            )}

            {hasPromoBarAction && (
              <span className="shrink-0 text-[9px] bg-white/20 hover:bg-white/30 px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-0.5 select-none transition">
                {store.promoBarActionType === "coupon" ? "Copiar" : "Ver"}
                <ChevronRight className="h-3 w-3" />
              </span>
            )}
          </div>

          {/* Botón de cerrar */}
          <button
            onClick={() => {
              setPromoBarClosed(true);
            }}
            className="p-1 rounded-full hover:bg-black/10 active:bg-black/20 transition shrink-0 ml-3"
            aria-label="Cerrar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        );
      })()}

      {/* Preview banner */}
      {!store.isPublished && (
        <div className="bg-primary/20 border-b border-primary/30 text-primary px-4 py-1.5 text-center text-[10px] font-bold uppercase tracking-widest">
          Modo Previsualización — Solo tú puedes ver esto
        </div>
      )}

      {/* Aviso al comerciante si su suscripción venció (solo visible en modo previsualización) */}
      {isExpired && !store.isPublished && (
        <div className="bg-amber-600 text-white px-4 py-2 text-center text-xs font-semibold">
          Tu plan ha vencido. Tu catálogo conserva tu diseño y muestra hasta {PLANS["semilla"].productLimit} productos.{" "}
          <a href="/admin/plan" className="underline hover:no-underline font-bold">
            Renueva tu plan aquí
          </a>
          .
        </div>
      )}

      {/* Banner público: plan vencido, productos limitados */}
      {isExpired && (
        <div className="bg-muted border-b px-4 py-1.5 text-center text-[10px] text-muted-foreground uppercase tracking-widest">
          Catálogo en modo limitado — mostrando {PLANS["semilla"].productLimit} productos
        </div>
      )}

      {/* Banner: In-App Browser Warning (TikTok/Instagram) */}
      {showInAppBanner && (
        <div className="bg-amber-600 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-3 shadow-md border-b border-amber-700 select-none animate-in slide-in-from-top duration-300 relative z-[99]">
          <div className="flex items-center gap-2 text-left">
            <AlertTriangle className="h-4 w-4 text-white shrink-0" />
            <span>
              <strong>¿Estás en TikTok o Instagram?</strong> Si la redirección a WhatsApp falla,
              toca los <strong>3 puntos (...)</strong> arriba a la derecha y elige{" "}
              <strong>"Abrir en el navegador"</strong>.
            </span>
          </div>
          <button
            onClick={() => {
              setShowInAppBanner(false);
              try {
                sessionStorage.setItem("dismissed_inapp_banner", "true");
              } catch (e) {}
            }}
            className="text-white hover:text-amber-200 transition font-bold text-sm p-1 rounded-md hover:bg-amber-700/50 shrink-0"
            title="Cerrar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── Header ───────────────────────────────────── */}
      {mode === "catalog" && (
        <header
          data-testid="catalog-header"
          style={{
            top: isPromoBarVisible ? "var(--promo-bar-h, 0px)" : "0px",
          }}
          className={cn(
            "z-30 transition-all duration-300",
            isProfileDesign
              ? cn(
                  "fixed top-0 inset-x-0",
                  profileBarScrolled
                    ? "bg-background/90 backdrop-blur-md border-b border-border shadow-sm translate-y-0 opacity-100 pointer-events-auto"
                    : "pointer-events-none border-transparent bg-transparent -translate-y-full opacity-0",
                )
              : "sticky top-0 bg-background/90 backdrop-blur-md border-b border-border",
          )}
        >
          <div className="mx-auto max-w-5xl px-4 py-3 flex items-center justify-between gap-3">
            <div
              data-testid="catalog-header-brand"
              className={cn(
                "flex items-center gap-2.5 min-w-0 transition-opacity duration-300",
                isProfileDesign && !profileBarScrolled ? "opacity-0 pointer-events-none" : "opacity-100",
              )}
            >
              {store.logo ? (
                <img
                  src={getOptimizedImageUrl(store.logo, 200)}
                  alt={store.name}
                  className={cn(
                    "h-8 w-8 object-cover shrink-0",
                    autoContrastEnabled && finalIsDark && "bg-white p-0.5 rounded-lg",
                  )}
                  style={{
                    borderRadius: autoContrastEnabled && finalIsDark ? "0.5rem" : cfg.imgRounded,
                  }}
                />
              ) : (
                <div
                  className="h-8 w-8 bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0"
                  style={{ borderRadius: cfg.imgRounded }}
                >
                  <span className="text-primary font-black text-xs uppercase">
                    {store.name.charAt(0)}
                  </span>
                </div>
              )}
              {/* R4: Si muestra portada de marca y tiene logo, no repetir el nombre en el header.
                  Si no tiene logo, mostrar el nombre corto. Si no muestra portada de marca, mostrar store.name.
                  Usa line-clamp-1 con elipsis en vez de truncate para no cortar palabras con comillas. */}
              {(!showsBrandCover || !store.logo) && (
                <span
                  className={cn(
                    "text-sm line-clamp-1 break-words",
                    cfg.headerStyle === "bold"
                      ? "font-black tracking-tight"
                      : cfg.headerStyle === "minimal"
                        ? "font-light tracking-widest uppercase text-xs"
                        : "font-bold",
                  )}
                >
                  {showsBrandCover ? getShortStoreName(store.name) : store.name}
                </span>
              )}
            </div>

            <div
              data-testid="catalog-header-actions"
              className={cn(
                "flex items-center gap-2 transition-opacity duration-300",
                isProfileDesign && !profileBarScrolled ? "opacity-0 pointer-events-none" : "opacity-100",
              )}
            >
              {isProfileDesign ? (
                <>
                  <button
                    onClick={supportClick}
                    data-testid="catalog-header-whatsapp"
                    className={cn(
                      "shrink-0 h-8 px-3.5 rounded-full bg-primary text-primary-foreground",
                      "text-xs font-bold hover:opacity-90 active:scale-95 transition-all duration-200",
                      "flex items-center gap-1.5 shadow-sm",
                    )}
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5" />
                    <span>WhatsApp</span>
                  </button>
                  {store.bioLinksEnabled && (
                    <Link
                      to="/bio/$slug"
                      params={{ slug: store.slug }}
                      data-testid="catalog-header-info"
                      className={cn(
                        "shrink-0 h-8 px-3 rounded-full border border-border bg-card text-foreground",
                        "text-xs font-semibold hover:bg-muted active:scale-95 transition-all duration-200",
                        "flex items-center gap-1 shadow-xs",
                      )}
                    >
                      <Info className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>Info</span>
                    </Link>
                  )}
                </>
              ) : store.bioLinksEnabled ? (
                <Link
                  to="/bio/$slug"
                  params={{ slug: store.slug }}
                  className={cn(
                    "shrink-0 h-8 px-4 rounded-full bg-primary text-primary-foreground",
                    "text-xs font-bold hover:opacity-90 active:scale-95 transition-all duration-200",
                    "flex items-center gap-1.5 shadow-sm",
                  )}
                >
                  <Info className="h-3.5 w-3.5" />
                  <span>Info</span>
                </Link>
              ) : (
                <button
                  onClick={supportClick}
                  className={cn(
                    "shrink-0 h-8 px-4 rounded-full bg-primary text-primary-foreground",
                    "text-xs font-bold hover:opacity-90 active:scale-95 transition-all duration-200",
                    "flex items-center gap-1.5 shadow-sm",
                  )}
                >
                  <WhatsAppIcon className="h-3.5 w-3.5" />
                  <span>Contacto</span>
                </button>
              )}
            </div>
          </div>

          {/* Search + Filtros button: modelos SIN hero banner y SIN diseño perfil (incluye Bloom B5) */}
          {!BANNER_MODELS.has(modelId) &&
            modelId !== "bite" &&
            modelId !== "lookbook" &&
            !isProfileDesign &&
            mode === "catalog" &&
            (!shortLayout.hideSearch || showCategoryBar || hasPriceFilter) && (
              <div className="mx-auto max-w-5xl px-4 pb-3 space-y-2">
                {/* Search row + Filtros button */}
                <div className="flex gap-2">
                  {!shortLayout.hideSearch && (
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={
                        cfg.layout === "bloom"
                          ? store.niche === "floreria"
                            ? "¿Buscas algún arreglo floral?"
                            : "¿Qué buscas hoy?"
                          : "¿Qué estás buscando hoy?"
                      }
                      style={{
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                        color: "var(--foreground)",
                      }}
                      className="w-full rounded-full border pl-10 pr-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring transition placeholder:text-muted-foreground"
                    />
                  </div>
                  )}
                  {(showCategoryBar || hasPriceFilter) && (
                    <button
                      onClick={() => setIsFilterOpen(true)}
                      style={{
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                        color: "var(--foreground)",
                      }}
                      className={cn(
                        "relative shrink-0 min-h-[44px] items-center gap-2 px-4 py-2.5 rounded-full border text-sm font-semibold transition hover:opacity-90",
                        isMockup ? "flex" : "flex md:hidden",
                      )}
                    >
                      <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                      <span>Filtros</span>
                      {(() => {
                        const cnt = (activeCat !== "all" ? 1 : 0) + (activePriceFilter ? 1 : 0);
                        return cnt > 0 ? (
                          <span className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-black flex items-center justify-center">
                            {cnt}
                          </span>
                        ) : null;
                      })()}
                    </button>
                  )}
                </div>

                {/* Active filter tags */}
                {(activeCat !== "all" || activePriceFilter) && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeCat !== "all" && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                        {activeCat === "sale" ? (
                          <>
                            <Flame className="h-3 w-3 text-red-500" /> Ofertas
                          </>
                        ) : (
                          parseCategoryName(
                            store.categories.find((c) => c.id === activeCat)?.name ?? activeCat,
                          ).label
                        )}
                        <button
                          onClick={() => setActiveCat("all")}
                          className="ml-1 hover:opacity-60 transition"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                    
                    {activePriceFilter && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                        {formatPriceRangeLabel(activePriceFilter)}
                        <button
                          onClick={() => setPriceRange(null)}
                          className="ml-1 hover:opacity-60 transition"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
        </header>
      )}

      {/* ── Bio-Link Header View ── */}
      {mode === "bio" && (
        <section className="w-full animate-in fade-in slide-in-from-top-4 duration-500">
          {/* Banner Panorámico */}
          <div className="relative w-full h-[35vw] max-h-[220px] bg-muted overflow-hidden">
            {store.bioBanner || activeBanners[0] ? (
              <img
                src={getOptimizedImageUrl(store.bioBanner || activeBanners[0], 1200)}
                alt={store.name}
                className="w-full h-full object-cover animate-in fade-in duration-550"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center"
                style={{
                  background: `linear-gradient(135deg, var(--primary) 0%, var(--background) 100%)`,
                  opacity: 0.15,
                }}
              />
            )}
            <div className="absolute inset-0 bg-black/10" />
          </div>

          {/* Perfil & Links */}
          <div
            className={cn(
              "relative max-w-xl mx-auto px-4 text-center pb-4 flex flex-col items-center",
              bioTypography === "serif" ? "-mt-16 space-y-5" : "-mt-10 space-y-4",
            )}
          >
            {/* Logo Solapado */}
            <div className="inline-block relative">
              {store.bioLogo || store.logo ? (
                <img
                  src={getOptimizedImageUrl(store.bioLogo || store.logo || undefined, 300)}
                  alt={store.name}
                  className={cn(
                    "rounded-full object-cover border shadow-lg animate-in fade-in duration-300 bg-white",
                    bioTypography === "serif"
                      ? "h-32 w-32 p-1 border-gray-100"
                      : "h-20 w-20 border-4",
                  )}
                  style={bioTypography === "serif" ? {} : { borderColor: "var(--background)" }}
                />
              ) : (
                <div
                  className={cn(
                    "rounded-full flex items-center justify-center shadow-lg border text-xl font-black uppercase text-primary bg-white",
                    bioTypography === "serif" ? "h-32 w-32 border-gray-100" : "h-20 w-20 border-4",
                  )}
                  style={
                    bioTypography === "serif"
                      ? {}
                      : {
                          borderColor: "var(--background)",
                          backgroundColor: "var(--secondary)",
                        }
                  }
                >
                  {store.name.charAt(0)}
                </div>
              )}
            </div>

            {/* Nombre y Descripción */}
            {bioTypography === "serif" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-center gap-2">
                  <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight text-foreground">
                    {store.name}
                  </h1>
                  <BadgeCheck className="w-5 h-5 text-gray-400 shrink-0" />
                </div>
                {store.bioDescription && (
                  <p className="text-[11px] uppercase tracking-[0.2em] text-gray-500 font-medium max-w-sm mx-auto leading-relaxed">
                    {store.bioDescription}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <h1 className="text-2xl font-black tracking-tight uppercase text-foreground">
                  {store.name}
                </h1>
                {store.bioDescription && (
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                    {store.bioDescription}
                  </p>
                )}
                <div className="flex items-center justify-center gap-1 mt-1 text-[10px] font-bold text-muted-foreground/80 bg-muted/40 rounded-full w-max mx-auto px-2 py-0.5 border border-muted/50">
                  <CheckCircle2 className="h-3 w-3 text-emerald-500 fill-emerald-500/20" />
                  <span>Verified</span>
                </div>
              </div>
            )}

            {/* Enlaces Rápidos (Quick Links - Estilo Branded Oficial / Charcoal) */}
            <div className="flex flex-col gap-2.5 pt-4 max-w-md mx-auto w-full px-2">
              {/* 1. PEDIR POR WHATSAPP */}
              {store.phone &&
                (() => {
                  const single = activeSellers.length === 1 ? activeSellers[0] : null;
                  const isSingleExtra = single && !single.isMain;
                  const bioPhone = (isSingleExtra && single.phone) ? single.phone : store.phone;
                  const bioMsg = isSingleExtra
                    ? buildSellerMessage(single.name, "me gustaría consultar sobre los productos.")
                    : "Hola, me gustaría consultar sobre los productos.";
                  return renderBioButton(
                    buildWaUrl(bioPhone, bioMsg),
                    "Pedir por WhatsApp",
                    "#25D366",
                    "#128C7E",
                    "#ffffff",
                    "whatsapp",
                    <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none">
                      <path
                        fill="#25D366"
                        d="M12.004 2C6.48 2 2 6.48 2 12.004c0 1.767.46 3.427 1.267 4.887L2 22l5.227-1.373A9.972 9.972 0 0 0 12.004 22c5.524 0 10.004-4.48 10.004-10.004C22.008 6.48 17.528 2 12.004 2z"
                      />
                      <path
                        fill="#FFF"
                        d="M12.004 3.15c-4.88 0-8.854 3.974-8.854 8.854 0 1.56.406 3.084 1.18 4.417L3.75 20.25l4.004-1.05a8.814 8.814 0 0 0 4.25 1.084c4.88 0 8.854-3.974 8.854-8.854S16.884 3.15 12.004 3.15zm4.846 11.233c-.23.633-1.34 1.167-1.854 1.25-.47.083-1.077.15-3.083-.683-2.56-1.06-4.226-3.67-4.353-3.84-.127-.17-.99-1.32-.99-2.52 0-1.2.62-1.78.84-2.02.22-.24.47-.3.63-.3.16 0 .32 0 .46.01.15.01.35-.06.55.42.2.49.69 1.68.75 1.8.06.12.1.26.02.42-.08.16-.12.26-.24.4-.12.14-.25.32-.36.43-.12.13-.25.27-.1.53.15.26.66 1.09 1.41 1.76.97.87 1.79 1.14 2.05 1.27.26.13.41.11.56-.06.15-.17.65-.76.82-1.02.17-.26.34-.22.57-.13.23.09 1.47.69 1.72.82.25.13.42.19.48.3.06.11.06.63-.17 1.26z"
                      />
                    </svg>,
                    hasMultipleSellers
                      ? (e) => {
                          e.preventDefault();
                          incClicks(store.id);
                          openWhatsAppAction("me gustaría consultar sobre los productos.", false);
                        }
                      : () => incClicks(store.id),
                  );
                })()}

              {/* 2. NUESTRA UBICACIÓN (Si tiene coordenadas) */}
              {store.showMap !== false &&
                store.locationLat &&
                store.locationLng &&
                renderBioButton(
                  "#",
                  "Nuestra Ubicación",
                  "#ea4335",
                  "#d93025",
                  "#ffffff",
                  "location",
                  <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="12" fill="#ea4335" />
                    <path
                      fill="#FFF"
                      d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"
                      transform="scale(0.7) translate(5, 4)"
                    />
                  </svg>,
                  scrollToLocation,
                )}

              {/* 3. Enlaces rápidos del usuario (Redes sociales oficiales + personalizados) */}
              {(() => {
                let customLinkCount = 0;
                const isSemilla = effectivePlan === "semilla";

                return (
                  store.quickLinks &&
                  store.quickLinks.map((link, idx) => {
                    const labelText = link.label || (link as any).title || "";
                    const linkUrl = link.url || "";
                    const labelLower = labelText.toLowerCase();
                    const isOfficialSocial = [
                      "instagram",
                      "facebook",
                      "tiktok",
                      "linkedin",
                    ].includes(labelLower);

                    if (!isOfficialSocial) {
                      customLinkCount++;
                      if (isSemilla && customLinkCount > 5) {
                        return null;
                      }
                    }

                    const branding = getQuickLinkBranding(labelText, linkUrl);
                    const href = normalizeQuickLinkHref(linkUrl);
                    const platform = branding.platform;

                    const defaultBg =
                      platform === "custom" ? "#1f2937" : branding.baseColor || "#1f2937";
                    const defaultBorder =
                      branding.borderColor === "transparent" ? defaultBg : branding.borderColor;

                    // Force default/brand colors for Semilla stores
                    const finalBgColor = isSemilla ? undefined : link.bgColor;
                    const finalTextColor = isSemilla ? undefined : link.textColor;

                    return (
                      <div key={idx} className="w-full">
                        {renderBioButton(
                          href,
                          labelText,
                          branding.bg,
                          defaultBorder,
                          "#ffffff",
                          platform,
                          branding.coloredIcon,
                          undefined,
                          finalBgColor,
                          finalTextColor,
                          link.thumbnailUrl,
                          link.iconName,
                        )}
                      </div>
                    );
                  })
                );
              })()}

              {/* 1.5. VER CATÁLOGO — configurable desde Link en Bio; null = comportamiento histórico (solo serif) */}
              {(store.bioShowCatalogButton ?? bioTypography === "serif") &&
                renderBioButton(
                  "#catalogo",
                  "Ver Catálogo",
                  "#111111",
                  "#111111",
                  "#ffffff",
                  "custom",
                  <LayoutGrid className="h-5 w-5" />,
                  (e) => {
                    e.preventDefault();
                    document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" });
                  },
                  "transparent",
                  "var(--foreground)",
                )}
            </div>
          </div>
        </section>
      )}

      {/* ── Encabezado Perfil (F50 v2 / F50.1) Diseño 9 ── */}
      {!isNarrowing && mode === "catalog" && isProfileDesign && (
        <div ref={profileHeaderRef}>
          <ProfileHeader
            store={store}
            activeBanners={activeBanners}
            supportClick={supportClick}
            isMockup={isMockup}
          />
        </div>
      )}

      {/* ── Portada de Marca (RF-45.1) cuando no hay portada con foto visible ── */}
      {!isNarrowing && !isProfileDesign && mode === "catalog" && shouldShowBrandCover(store) && spec.familia === "estandar" && (
        <div className="w-full max-w-7xl mx-auto px-2 sm:px-4">
          <BrandCover
            store={store}
            model={spec.id}
            isDark={effectiveIsDark}
            size={shortLayout.useLargeBrandCover ? "large" : "default"}
          />
        </div>
      )}

      {/* ── Portada Estándar (diseños estándar con portada activa) ── */}
      {!isNarrowing && !isProfileDesign && !shouldShowBrandCover(store) && spec.portada === "carrusel" && spec.familia === "estandar" && mode === "catalog" && (
        <PortadaEstandar
          activeBanners={activeBanners}
          bannerTitle={store.bannerTitle}
          bannerTagline={store.bannerTagline}
          bannerBottomTag={store.bannerBottomTag}
          isNarrowing={isNarrowing}
        />
      )}

      {/* ── Filtros post-banner: modelos con hero o con diseño perfil ──────────── */}
      {(BANNER_MODELS.has(modelId) || isProfileDesign) &&
        mode === "catalog" &&
        (!shortLayout.hideSearch || showCategoryBar || hasPriceFilter) && (
        <div
          className="sticky z-20 bg-background/95 backdrop-blur-md border-b shadow-sm"
          style={{
            top: isPromoBarVisible ? "calc(57px + var(--promo-bar-h, 0px))" : "57px",
          }}
        >
          <div className="mx-auto max-w-5xl px-4 py-3 space-y-2">
            {/* Search row + Filtros button */}
            <div className="flex gap-2">
              {!shortLayout.hideSearch && (
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="¿Qué estás buscando hoy?"
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                    color: "var(--foreground)",
                  }}
                  className="w-full rounded-full border pl-10 pr-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring transition placeholder:text-muted-foreground"
                />
              </div>
              )}
              {(showCategoryBar || hasPriceFilter) && (
                <button
                  onClick={() => setIsFilterOpen(true)}
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                    color: "var(--foreground)",
                  }}
                  className={cn(
                    "relative shrink-0 min-h-[44px] items-center gap-2 px-4 py-2.5 rounded-full border text-sm font-semibold transition hover:opacity-90",
                    isMockup ? "flex" : "flex md:hidden"
                  )}
                >
                  <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                  <span>Filtros</span>
                  {(() => {
                    const cnt = (activeCat !== "all" ? 1 : 0) + (activePriceFilter ? 1 : 0);
                    return cnt > 0 ? (
                      <span className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-black flex items-center justify-center">
                        {cnt}
                      </span>
                    ) : null;
                  })()}
                </button>
              )}
            </div>
            {/* Active filter tags */}
            {(activeCat !== "all" || activePriceFilter) && (
              <div className="flex flex-wrap gap-1.5">
                {activeCat !== "all" && (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                    {activeCat === "sale" ? (
                      <>
                        <Flame className="h-3 w-3 text-red-500" /> Ofertas
                      </>
                    ) : (
                      parseCategoryName(
                        store.categories.find((c) => c.id === activeCat)?.name ?? activeCat,
                      ).label
                    )}
                    <button
                      onClick={() => setActiveCat("all")}
                      className="ml-1 hover:opacity-60 transition"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
                {activePriceFilter && (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                    {formatPriceRangeLabel(activePriceFilter)}
                    <button
                      onClick={() => setPriceRange(null)}
                      className="ml-1 hover:opacity-60 transition"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Product Area ──────────────────────────────── */}
      <main
        className={cn(
          "mx-auto px-4 pb-32",
          removeMainTopPadding ? "pt-0" : "pt-6",
          mode === "catalog" ? "max-w-7xl" : "max-w-5xl",
        )}
      >
        {/* ── SECCIÓN PRINCIPAL: FILTROS + GRILLA DE PRODUCTOS ── */}
        <div
          className={cn(
            "w-full",
            showDesktopSidebar ? "flex flex-col md:flex-row gap-8 items-start" : "flex flex-col gap-4",
          )}
        >
          {/* SIDEBAR DE FILTROS (Desktop - solo en diseño de grilla tradicional) */}
          {showDesktopSidebar && (showCategoryBar || hasPriceFilter) && (
            <aside
              style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
              className="hidden md:block w-[240px] shrink-0 space-y-6 self-start sticky top-[120px] p-5 border rounded-2xl"
            >
              {/* Categorías */}
              {showCategoryBar && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground text-left">
                  Categorías
                </h3>
                <div className="flex flex-col gap-1">
                  <button
                    onClick={() => setActiveCat("all")}
                    className={cn(
                      "text-left px-3 py-2 text-xs font-bold transition rounded-lg w-full flex items-center justify-between",
                      activeCat === "all"
                        ? "bg-primary text-primary-foreground font-black"
                        : "hover:bg-muted text-foreground",
                    )}
                  >
                    <span>Todos</span>
                    <span className="text-[10px] opacity-75">({totalProductsCount || productsWithImages.length})</span>
                  </button>

                  {productsWithImages.some((p) => p.isOnSale) && (
                    <button
                      onClick={() => setActiveCat("sale")}
                      className={cn(
                        "text-left px-3 py-2 text-xs font-bold transition rounded-lg w-full flex items-center justify-between",
                        activeCat === "sale"
                          ? "bg-primary text-primary-foreground font-black"
                          : "hover:bg-muted text-foreground",
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <Flame className="h-3.5 w-3.5 text-red-500" />
                        Ofertas
                      </span>
                      <span className="text-[10px] opacity-75">
                        ({productsWithImages.filter((p) => p.isOnSale).length})
                      </span>
                    </button>
                  )}

                  {visibleCategories.map((c) => {
                    const { label } = parseCategoryName(c.name, c.icon);
                    const count = c.productCount !== undefined ? c.productCount : productsWithImages.filter((p) => p.categoryId === c.id).length;
                    return (
                      <button
                        key={c.id}
                        onClick={() => setActiveCat(c.id)}
                        className={cn(
                          "text-left px-3 py-2 text-xs font-bold transition rounded-lg w-full flex items-center justify-between",
                          activeCat === c.id
                            ? "bg-primary text-primary-foreground font-black"
                            : "hover:bg-muted text-foreground",
                        )}
                      >
                        <span className="truncate pr-1">{label}</span>
                        <span className="text-[10px] opacity-75 shrink-0">({count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              )}

              {/* Precio */}
              {hasPriceFilter && (
                <div
                  className="pt-4 border-t space-y-3"
                  style={{ borderColor: "var(--border)" }}
                >
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground text-left">
                    Rango de precio
                  </h3>
                  <PriceRangeSlider
                    min={priceMin}
                    max={priceMax}
                    value={activePriceFilter ?? [priceMin, priceMax]}
                    onChange={(next) =>
                      setPriceRange(next ? normalizePriceRange(next[0], next[1], priceBounds) : null)
                    }
                    onReset={() => setPriceRange(null)}
                  />
                </div>
              )}

              {/* Limpiar Filtros */}
              {(activeCat !== "all" || activePriceFilter) && (
                <button
                  onClick={() => {
                    setActiveCat("all");
                    setPriceRange(null);
                  }}
                  className="w-full min-h-[44px] text-center py-2 border border-border hover:bg-muted text-xs font-bold rounded-lg transition"
                  style={{ color: "var(--muted-foreground)" }}
                >
                  Limpiar filtros
                </button>
              )}
            </aside>
          )}

          {/* AREA PRINCIPAL */}
          <div
            className={cn("w-full", mode === "catalog" && "flex-1 min-w-0")}
            data-short-contact={shortContactStripeActive ? "true" : undefined}
          >
            {shortContactStripeActive && (
              <style>{`
                [data-short-contact="true"] .pb-28 { padding-bottom: 0 !important; }
                [data-short-contact="true"] .sm\\:pb-16 { padding-bottom: 0 !important; }
              `}</style>
            )}
            {mode === "bio" ? (
              <div id="catalogo" className="pt-2 mb-6 scroll-mt-20">
                {bioTypography === "serif" ? (
                  <h2 className="font-serif-editorial text-xl font-normal text-center text-foreground flex items-center justify-center gap-4">
                    <span className="h-[1px] w-12 bg-foreground/10"></span>
                    Nuestra Colección
                    <span className="h-[1px] w-12 bg-foreground/10"></span>
                  </h2>
                ) : (
                  <h2 className="text-xs font-black uppercase tracking-wider text-center text-muted-foreground flex items-center justify-center gap-2">
                    <span className="h-px w-8 bg-muted-foreground/30"></span>
                    <ShoppingBag className="h-3.5 w-3.5 opacity-60" />
                    CATALOGO ONLINE
                    <span className="h-px w-8 bg-muted-foreground/30"></span>
                  </h2>
                )}
              </div>
            ) : (
              <div id="catalogo" className="scroll-mt-24">
                {cfg.layout !== "bite" &&
                  cfg.layout !== "bloom" &&
                  cfg.layout !== "nature" &&
                  cfg.layout !== "lookbook" &&
                  renderResultsBar()}
              </div>
            )}
            {hasNoProductsAtAll ? (
              <div className="py-20 px-4 text-center flex flex-col items-center justify-center gap-3">
                <p className="text-muted-foreground text-sm font-medium">
                  Esta tienda está preparando su catálogo
                </p>
                {store.phone &&
                  (() => {
                    const single = activeSellers.length === 1 ? activeSellers[0] : null;
                    const isSingleExtra = single && !single.isMain;
                    const targetPhone = (isSingleExtra && single.phone) ? single.phone : store.phone;
                    const emptyMsg = isSingleExtra
                      ? buildSellerMessage(single.name, `me gustaría consultar sobre los productos de ${store.name}.`)
                      : `Hola, me gustaría consultar sobre los productos de ${store.name}.`;
                    return (
                      <a
                        href={buildWaUrl(targetPhone, emptyMsg)}
                        target={hasMultipleSellers ? undefined : "_blank"}
                        rel={hasMultipleSellers ? undefined : "noopener noreferrer"}
                        onClick={(e) => {
                          if (hasMultipleSellers) {
                            e.preventDefault();
                            incClicks(store.id);
                            openWhatsAppAction(`me gustaría consultar sobre los productos de ${store.name}.`, false);
                          } else {
                            incClicks(store.id);
                          }
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#25D366] hover:bg-[#1fb855] text-white text-xs font-bold transition-all shadow"
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                        Contactar por WhatsApp
                      </a>
                    );
                  })()}
              </div>
            ) : filtered.length === 0 &&
              cfg.layout !== "bite" &&
              cfg.layout !== "bloom" &&
              cfg.layout !== "nature" &&
              cfg.layout !== "lookbook" ? (
              isCategoryFetching || isPriceFetching || isLoadingMore || isServerSearching ? (
                <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-primary opacity-80" />
                  <p className="text-xs text-muted-foreground font-medium">
                    Cargando productos...
                  </p>
                </div>
              ) : (
                renderNoResults()
              )
            ) : mode === "bio" ? (
              <div className="w-full">
                {showCategoryBar && (
                <div className="max-w-md mx-auto mb-6 px-1">
                  {/* Horizontal Category Scroll */}
                  <div className="flex gap-2 overflow-x-auto scrollbar-none py-1">
                    <button
                      onClick={() => setActiveCat("all")}
                      className={cn(
                        "px-4 py-2 text-xs uppercase tracking-wider transition border whitespace-nowrap font-medium",
                        bioTypography === "serif" ? "rounded-none" : "rounded-full",
                        activeCat === "all"
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-secondary text-muted-foreground border-border hover:border-primary",
                      )}
                    >
                      Todos
                    </button>

                    {productsWithImages.some((p) => p.isOnSale) && (
                      <button
                        onClick={() => setActiveCat("sale")}
                        className={cn(
                          "px-4 py-2 text-xs uppercase tracking-wider transition border whitespace-nowrap font-medium flex items-center gap-1",
                          bioTypography === "serif" ? "rounded-none" : "rounded-full",
                          activeCat === "sale"
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-secondary text-muted-foreground border-border hover:border-primary",
                        )}
                      >
                        <Flame className="h-3 w-3 text-red-500" />
                        Ofertas
                      </button>
                    )}

                    {visibleCategories.map((c) => {
                      const { label } = parseCategoryName(c.name, c.icon);
                      const active = activeCat === c.id;
                      return (
                        <button
                          key={c.id}
                          onClick={() => setActiveCat(c.id)}
                          className={cn(
                            "px-4 py-2 text-xs uppercase tracking-wider transition border whitespace-nowrap font-medium",
                            bioTypography === "serif" ? "rounded-none" : "rounded-full",
                            active
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-secondary text-muted-foreground border-border hover:border-primary",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}

                {filtered.length === 0 ? (
                  <div className="py-20 text-center text-muted-foreground text-sm">
                    No encontramos productos.
                  </div>
                ) : (
                  /* ── BIO-LINK grid: Clean 2-column mobile style grid, max width 600px (max-w-md) */
                  <div className="grid grid-cols-2 gap-3 sm:gap-4 max-w-md mx-auto pb-28 sm:pb-16">
                    {(() => {
                      const bioProducts = filtered.slice(0, 5);
                      const showAd = shouldShowGridAd(filtered.length, effectivePlan, isMockup);
                      return (
                        <>
                          {bioProducts.map((p, index) => {
                            const isLastNoAd =
                              index === bioProducts.length - 1 && bioProducts.length === 4;
                            return (
                              <React.Fragment key={p.id}>
                                <article
                                  className={cn(
                                    "product-card-contain overflow-hidden flex flex-col cursor-pointer transition-all duration-200 group border bg-card shadow-sm hover:shadow-md",
                                    cfg.cardShadow,
                                    bioTypography === "serif" && "border-gray-100 hover:border-black/20"
                                  )}
                                  style={{ borderRadius: cfg.cardRounded || "0.75rem" }}
                                  onClick={() => setViewingProduct(p)}
                                >
                                  {/* Imagen cuadrada */}
                                  <div
                                    className="relative overflow-hidden bg-muted"
                                    style={{ aspectRatio: "1/1" }}
                                  >
                                    <img
                                      src={getOptimizedImageUrl(
                                        getCardImageUrl(p.image, p.cardImageExt) ||
                                        NO_IMAGE_PLACEHOLDER,
                                        400
                                      )}
                                      alt={p.name}
                                      className="absolute inset-0 h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                                      loading={index < 2 ? "eager" : "lazy"}
                                      fetchPriority={!hasActiveHeroBanner && index === 0 ? "high" : "auto"}
                                      decoding="async"
                                      style={{
                                        borderRadius: `${cfg.imgRounded || "0.5rem"} ${cfg.imgRounded || "0.5rem"} 0 0`,
                                      }}
                                      onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                                    />
                                    {p.isOnSale && (
                                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 bg-red-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow">
                                        <Flame className="h-2.5 w-2.5" /> {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)}
                                      </span>
                                    )}
                                    {/* Zoom Lupa Indicator Button */}
                                    {p.image && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setZoomImage({ src: p.image, title: p.name });
                                        }}
                                        className="absolute top-2 right-2 z-20 h-7 w-7 flex items-center justify-center rounded-full bg-black/65 backdrop-blur-md text-white hover:bg-black/85 transition-all shadow-md border border-white/20 active:scale-95 cursor-pointer"
                                        title="Ampliar flyer / foto en HD"
                                        aria-label="Ampliar flyer o foto"
                                      >
                                        <ZoomIn className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                  {/* Info */}
                                  <div className="p-2.5 flex flex-col gap-1 flex-1">
                                    <h3
                                      className={cn(
                                        "line-clamp-2 leading-snug flex-1 text-left",
                                        bioTypography === "serif"
                                          ? "font-serif-editorial text-[13px] font-normal text-foreground"
                                          : bioTypography === "rounded"
                                            ? "font-sans-bloom text-xs font-medium"
                                            : bioTypography === "modern"
                                              ? "font-sans-vibe text-xs font-medium"
                                              : "text-xs font-semibold",
                                      )}
                                    >
                                      {p.name}
                                    </h3>
                                    <div className="flex items-center justify-between mt-1">
                                      <div>
                                        <div className="flex items-baseline gap-1">
                                          <span
                                            className={cn(
                                              "text-sm font-black text-primary",
                                              bioTypography === "serif" &&
                                                "font-serif-editorial font-bold",
                                            )}
                                          >
                                            {formatPrice(p.price)}
                                          </span>
                                          {p.isOnSale &&
                                            p.originalPrice &&
                                            p.price &&
                                            p.originalPrice > p.price && (
                                              <span className="text-[10px] text-muted-foreground line-through ml-1">
                                                {formatPrice(p.originalPrice)}
                                              </span>
                                            )}
                                        </div>
                                        <WholesaleHint product={p} store={store} className="mt-0.5" />
                                      </div>
                                      <button
                                        onClick={(e) => handleAddToCart(p, e)}
                                        className={cn(
                                          "h-7 w-7 rounded-full flex items-center justify-center bg-primary hover:opacity-90 transition shrink-0",
                                          autoContrastEnabled ? "text-primary-foreground" : "text-white",
                                        )}
                                      >
                                        <Plus className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </article>
                                {showAd && isLastNoAd && (
                                  <DiziNativeAdCard
                                    layout="grid"
                                    primaryColor={primaryColor}
                                    slug={store.slug}
                                    cardRounded={cfg.cardRounded || "0.75rem"}
                                    cardShadow={cfg.cardShadow}
                                  />
                                )}
                              </React.Fragment>
                            );
                          })}
                          {showAd && bioProducts.length > 4 && (
                            <DiziNativeAdCard
                              layout="grid"
                              primaryColor={primaryColor}
                              slug={store.slug}
                              cardRounded={cfg.cardRounded || "0.75rem"}
                              cardShadow={cfg.cardShadow}
                            />
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            ) : cfg.layout === "overlay" ? (
              /* ── OVERLAY layout: portrait 3:4 cards with gradient text (ZARA / Instagram Shopping style) */
              <div
                className={cn(
                  "grid gap-2 pb-28 sm:pb-16",
                  isMockup
                    ? "grid-cols-2"
                    : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2",
                )}
              >
                {filtered.map((p, index) => (
                  <article
                    key={p.id}
                    className={cn(
                      "relative overflow-hidden cursor-pointer group",
                      shortSingleCardClass,
                      index === filtered.length - 1 && shortLastFullCardClass,
                    )}
                    style={{
                      borderRadius: cfg.cardRounded,
                      aspectRatio: photoAspect?.ratio || "3/4",
                      backgroundColor: "var(--card)",
                    }}
                    onClick={() => setViewingProduct(p)}
                  >
                    <img
                      src={getOptimizedImageUrl(
                        getCardImageUrl(p.image, p.cardImageExt) ||
                        NO_IMAGE_PLACEHOLDER,
                        400
                      )}
                      alt={p.name}
                      className={cn(
                        "absolute inset-0 h-full w-full group-hover:scale-110 transition-transform duration-700",
                        photoAspect?.contain ? "object-contain p-2" : "object-cover"
                      )}
                      loading={index < 2 ? "eager" : "lazy"}
                      fetchPriority={!hasActiveHeroBanner && index === 0 ? "high" : "auto"}
                      decoding="async"
                      onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                    />
                    {/* Gradient overlay suave */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent" />
                    {p.isOnSale && (
                      <span className="absolute top-2 left-2 bg-red-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full">
                        {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct).toUpperCase()}
                      </span>
                    )}
                    {/* Text on image */}
                    <div className="absolute bottom-0 left-0 right-0 p-3">
                      <p className="text-white text-xs font-semibold line-clamp-1 mb-1">{p.name}</p>
                      <div className="flex items-end justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0">
                            <span className="text-white font-black text-sm whitespace-nowrap">
                              {formatPrice(p.price)}
                            </span>
                            {p.isOnSale &&
                              p.originalPrice &&
                              p.price &&
                              p.originalPrice > p.price && (
                                <span className="text-white/70 text-[10px] line-through whitespace-nowrap">
                                  {formatPrice(p.originalPrice)}
                                </span>
                              )}
                          </div>
                          <WholesaleHint product={p} store={store} variant="overlay" className="mt-0.5" />
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              consultProduct(p.name);
                            }}
                            className="h-7 w-7 rounded-full bg-white/20 backdrop-blur text-white flex items-center justify-center hover:bg-white/40 transition"
                          >
                            <WhatsAppIcon className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={(e) => handleAddToCart(p, e)}
                            className="h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 transition"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : cfg.layout === "lookbook" ? (
              /* ── LOOKBOOK EDITORIAL layout (Dionelle / Showcase style) ── */
              <div className="space-y-16 sm:space-y-24 select-none pb-28 sm:pb-16">
                {/* 1. Editorial Cover Section */}
                {!isNarrowing && mode === "catalog" && (
                  <header
                    className="relative w-full h-[65vh] min-h-[450px] flex items-center justify-center overflow-hidden border-b animate-in fade-in duration-700"
                    style={{ borderBottomColor: "var(--border)", backgroundColor: "var(--card)" }}
                  >
                    {activeBanners.length > 0 && (
                      <div className="absolute inset-0 w-full h-full">
                        <img
                          key={currentBannerIndex}
                          src={getOptimizedImageUrl(activeBanners[currentBannerIndex] || activeBanners[0], 1200)}
                          alt={store.name}
                          className="w-full h-full object-cover transition-opacity duration-700 animate-in fade-in"
                          fetchPriority="high"
                          loading="eager"
                        />
                        <div className="absolute inset-0 bg-black/45 backdrop-blur-[1px]" />
                        {activeBanners.length > 1 && (
                          <div className="absolute bottom-4 right-4 z-20 flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/20">
                            {activeBanners.map((_, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setCurrentBannerIndex(idx)}
                                className={cn(
                                  "h-1.5 rounded-full transition-all duration-300 cursor-pointer",
                                  idx === currentBannerIndex
                                    ? "w-5 bg-white"
                                    : "w-1.5 bg-white/40 hover:bg-white/70",
                                )}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div
                      style={{
                        backgroundColor: "rgba(0, 0, 0, 0.65)",
                        borderColor: "rgba(255, 255, 255, 0.15)",
                      }}
                      className="relative z-10 text-center px-6 py-8 md:px-10 md:py-10 border max-w-lg mx-4 md:mx-auto shadow-2xl space-y-5"
                    >
                      {store.logo && (
                        <img
                          src={getOptimizedImageUrl(store.logo, 200)}
                          alt="Logo"
                          className="w-12 h-12 md:w-16 md:h-16 object-cover rounded-full border border-white/20 mx-auto mb-1 shadow-md"
                        />
                      )}

                      {store.bannerTagline && (
                        <span
                          style={{ color: autoContrastEnabled ? "#ffffff" : "var(--primary)" }}
                          className="block text-[9px] sm:text-[10px] font-black tracking-[0.3em] uppercase font-sans"
                        >
                          {store.bannerTagline}
                        </span>
                      )}

                      <h1 className="text-3xl md:text-4.5xl lg:text-5xl font-serif font-light tracking-wide leading-tight uppercase text-white max-w-md mx-auto">
                        {store.bannerTitle || store.name}
                      </h1>

                      {store.bannerBottomTag && (
                        <p className="text-xs sm:text-sm font-serif italic leading-relaxed text-white/80 max-w-sm mx-auto">
                          {store.bannerBottomTag}
                        </p>
                      )}

                      <div className="flex flex-col sm:flex-row gap-3 justify-center items-center pt-2">
                        {filtered.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              document
                                .getElementById("product-0")
                                ?.scrollIntoView({ behavior: "smooth" });
                            }}
                            style={
                              {
                                borderColor: autoContrastEnabled ? "#ffffff" : "var(--primary)",
                                color: autoContrastEnabled ? "#ffffff" : "var(--primary)",
                                "--hover-bg": "var(--primary)",
                              } as React.CSSProperties
                            }
                            className="w-full sm:w-auto border text-[9px] font-bold uppercase tracking-[0.2em] px-6 py-2.5 hover:bg-[var(--hover-bg)] hover:text-white transition duration-300 active:scale-98 cursor-pointer whitespace-nowrap"
                          >
                            Ver Colección
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={supportClick}
                          className="w-full sm:w-auto border border-white text-white text-[9px] font-bold uppercase tracking-[0.2em] px-6 py-2.5 hover:bg-white hover:text-black transition duration-300 active:scale-98 cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                          Contacto
                        </button>
                      </div>
                    </div>
                  </header>
                )}

                {/* 1.5. Minimal Lookbook Search Input & Categories */}
                {mode === "catalog" && (
                  <div className="max-w-md mx-auto px-4 w-full relative pt-4 space-y-4">
                    <div className="relative">
                      <Search
                        style={{ color: "var(--primary-ink, var(--primary))" }}
                        className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 opacity-65"
                      />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Buscar en la colección..."
                        style={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          color: "var(--foreground)",
                          paddingLeft: "2.75rem",
                        }}
                        className="w-full border pr-4 py-2.5 text-xs tracking-widest uppercase outline-none focus:border-[var(--primary)] transition-colors shadow-2xs font-sans placeholder:opacity-60"
                      />
                    </div>

                    {/* Dropdown Category Selector */}
                    {showCategoryBar && (
                      <div className="relative">
                        <button
                          onClick={() => setIsLookbookCatOpen(!isLookbookCatOpen)}
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--foreground)",
                          }}
                          className="w-full border px-4 py-2.5 text-[10px] tracking-[0.2em] uppercase flex items-center justify-between font-bold font-sans cursor-pointer focus:outline-none transition-colors"
                        >
                          <span>
                            Categoría:{" "}
                            {activeCat === "all"
                              ? "Todos"
                              : parseCategoryName(
                                  store.categories.find((c) => c.id === activeCat)?.name ?? "",
                                ).label}
                          </span>
                          <ChevronDown
                            className={cn(
                              "h-3.5 w-3.5 transition-transform duration-300 opacity-70",
                              isLookbookCatOpen && "rotate-180",
                            )}
                          />
                        </button>

                        {isLookbookCatOpen && (
                          <>
                            {/* Overlay to close the dropdown when clicking outside */}
                            <div
                              className="fixed inset-0 z-40"
                              onClick={() => setIsLookbookCatOpen(false)}
                            />

                            <div
                              style={{
                                backgroundColor: "var(--card)",
                                borderColor: "var(--border)",
                              }}
                              className="absolute left-0 right-0 mt-1 border shadow-md z-50 py-1 max-h-60 overflow-y-auto"
                            >
                              <button
                                onClick={() => {
                                  setActiveCat("all");
                                  setIsLookbookCatOpen(false);
                                }}
                                style={
                                  {
                                    color:
                                      activeCat === "all" ? "var(--primary-ink, var(--primary))" : "var(--foreground)",
                                    backgroundColor:
                                      activeCat === "all"
                                        ? "color-mix(in srgb, var(--primary) 8%, transparent)"
                                        : "transparent",
                                    "--hover-bg":
                                      "color-mix(in srgb, var(--primary) 10%, transparent)",
                                  } as React.CSSProperties
                                }
                                className="w-full text-left px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] cursor-pointer hover:bg-[var(--hover-bg)] transition-colors"
                              >
                                Todos
                              </button>
                              {visibleCategories.map((c) => {
                                const { label } = parseCategoryName(c.name, c.icon);
                                const active = activeCat === c.id;
                                return (
                                  <button
                                    key={c.id}
                                    onClick={() => {
                                      setActiveCat(c.id);
                                      setIsLookbookCatOpen(false);
                                    }}
                                    style={
                                      {
                                        color: active ? "var(--primary-ink, var(--primary))" : "var(--foreground)",
                                        backgroundColor: active
                                          ? "color-mix(in srgb, var(--primary) 8%, transparent)"
                                          : "transparent",
                                        "--hover-bg":
                                          "color-mix(in srgb, var(--primary) 10%, transparent)",
                                      } as React.CSSProperties
                                    }
                                    className="w-full text-left px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] cursor-pointer hover:bg-[var(--hover-bg)] transition-colors"
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {renderResultsBar()}
                {filtered.length === 0 ? (
                  isCategoryFetching || isPriceFetching || isLoadingMore || isServerSearching ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
                      <Loader2 className="w-8 h-8 animate-spin text-primary opacity-80" />
                      <p className="text-xs text-muted-foreground font-medium">
                        Cargando productos...
                      </p>
                    </div>
                  ) : (
                    renderNoResults()
                  )
                ) : (
                  /* 2. Product List */
                  <div className="space-y-20 sm:space-y-28">
                    {filtered.map((p, index) => {
                    const indexStr = `Nº ${(index + 1).toString().padStart(2, "0")}`;
                    const cartItem = cart.find((item) => item.productId === p.id);
                    const qty = cartItem ? cartItem.qty : 0;
                    const showAd = shouldShowGridAd(filtered.length, effectivePlan, isMockup);
                    const isAdPos = index === 4;
                    const isLastNoAd = index === filtered.length - 1 && filtered.length === 4;
                    return (
                      <React.Fragment key={p.id}>
                        <article
                          key={p.id}
                          id={`product-${index}`}
                          style={{ borderBottomColor: "var(--border)" }}
                          className={cn(
                            "flex flex-col gap-6 md:gap-16 py-10 md:py-16 border-b last:border-b-0 scroll-mt-24 items-stretch",
                            index % 2 === 0 ? "md:flex-row" : "md:flex-row-reverse",
                          )}
                          onClick={() => setViewingProduct(p)}
                        >
                          {/* 1. Large Fashion Aspect Ratio Image */}
                          <div
                            style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
                            className="relative w-full md:w-[45%] lg:w-[40%] aspect-[4/5] sm:aspect-[3/4] md:aspect-[3/4] overflow-hidden border shadow-xs shrink-0"
                          >
                            <img
                              src={getOptimizedImageUrl(
                                getOriginalImageUrl(p.image) ||
                                NO_IMAGE_PLACEHOLDER,
                                400
                              )}
                              alt={p.name}
                              className="w-full h-full object-cover transition-transform duration-700 hover:scale-[1.03]"
                              loading={index < 2 ? "eager" : "lazy"}
                              fetchPriority={!hasActiveHeroBanner && index === 0 ? "high" : "auto"}
                              decoding="async"
                              onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                            />
                            {p.isOnSale && (
                              <span
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--foreground)",
                                }}
                                className="absolute top-4 left-4 text-[9px] font-bold tracking-[0.2em] uppercase border px-3 py-1 shadow-xs"
                              >
                                {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)}
                              </span>
                            )}
                          </div>

                          {/* 2. Detailed Metadata Card */}
                          <div className="space-y-6 text-left flex-1 flex flex-col justify-between py-2">
                            <div className="space-y-4">
                              <div className="flex items-baseline justify-between">
                                {showCategoryBar && (
                                  <span
                                    style={{ color: "var(--primary-ink, var(--primary))" }}
                                    className="text-[9px] sm:text-[10px] font-black tracking-[0.2em] uppercase font-sans"
                                  >
                                    {parseCategoryName(
                                      store.categories.find((c) => c.id === p.categoryId)?.name || "",
                                    ).label || "Colección"}
                                  </span>
                                )}
                                {/* Giant light serif index number */}
                                <span
                                  style={{ color: "var(--foreground)", opacity: 0.35 }}
                                  className={cn(
                                    "font-serif text-3xl sm:text-4xl font-light tracking-widest leading-none select-none",
                                    !showCategoryBar && "ml-auto",
                                  )}
                                >
                                  {indexStr}
                                </span>
                              </div>

                              <div className="space-y-2">
                                <h3
                                  style={{ color: "var(--foreground)" }}
                                  className="text-2xl sm:text-3xl font-serif font-light tracking-wide leading-tight"
                                >
                                  {p.name}
                                </h3>
                                {(() => {
                                  const cleanedDesc = cleanDescription(p.description);
                                  if (!cleanedDesc) return null;
                                  const parts = cleanedDesc.split(".");
                                  const firstSentence = parts[0] ? `${parts[0]}.` : "";
                                  const rest = parts.slice(1).join(".").trim();
                                  return (
                                    <>
                                      {firstSentence && (
                                        <p
                                          style={{ color: "var(--foreground-muted)" }}
                                          className="text-xs sm:text-sm font-serif italic leading-relaxed"
                                        >
                                          {firstSentence}
                                        </p>
                                      )}
                                      {rest && (
                                        <p
                                          style={{ color: "var(--foreground-muted)", opacity: 0.85 }}
                                          className="text-xs sm:text-sm leading-relaxed font-sans pt-1"
                                        >
                                          {rest}
                                        </p>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                            </div>

                            {/* 3. Pricing & Call to Action Row */}
                            <div
                              style={{ borderTopColor: "var(--border)" }}
                              className="pt-6 flex flex-wrap gap-4 items-center justify-between border-t mt-auto"
                            >
                              <div className="flex flex-col">
                                <span
                                  style={{ color: "var(--muted-foreground)" }}
                                  className="text-[8px] font-bold tracking-widest uppercase font-sans"
                                >
                                  Precio
                                </span>
                                <div className="flex items-baseline gap-2">
                                  <span
                                    style={{ color: "var(--foreground)" }}
                                    className="text-xl sm:text-2xl font-serif font-normal"
                                  >
                                    {formatPrice(p.price)}
                                  </span>
                                  {p.isOnSale &&
                                    p.originalPrice &&
                                    p.price &&
                                    p.originalPrice > p.price && (
                                      <span
                                        style={{ color: "var(--muted-foreground)" }}
                                        className="text-xs line-through"
                                      >
                                        {formatPrice(p.originalPrice)}
                                      </span>
                                    )}
                                </div>
                                <WholesaleHint product={p} store={store} className="mt-1" />
                              </div>

                              {/* Dionelle-styled Counter & Checkout Block */}
                              <div
                                style={{
                                  borderColor: "var(--border)",
                                  backgroundColor: "var(--card)",
                                }}
                                className="flex items-center border h-11 shrink-0 select-none"
                              >
                                {qty > 0 ? (
                                  <>
                                    <div
                                      style={{ borderRightColor: "var(--border)" }}
                                      className="flex items-center h-full px-2 border-r"
                                    >
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (qty === 1) {
                                            cartRemove(store.id, p.id);
                                          } else {
                                            cartSet(store.id, p.id, qty - 1);
                                          }
                                        }}
                                        className="w-8 h-8 flex items-center justify-center text-[var(--foreground-muted)] hover:text-[var(--foreground)] active:scale-90 transition"
                                      >
                                        <Minus className="h-3 w-3" />
                                      </button>
                                      <span className="w-8 text-center text-xs font-bold text-[var(--foreground)]">
                                        {qty}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          cartSet(store.id, p.id, qty + 1);
                                        }}
                                        className="w-8 h-8 flex items-center justify-center text-[var(--foreground-muted)] hover:text-[var(--foreground)] active:scale-90 transition"
                                      >
                                        <Plus className="h-3 w-3" />
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setCartOpen(true);
                                      }}
                                      style={
                                        {
                                          color: autoContrastEnabled ? "var(--price-color, var(--primary))" : "var(--primary)",
                                          "--hover-bg":
                                            "color-mix(in srgb, var(--primary) 10%, transparent)",
                                        } as React.CSSProperties
                                      }
                                      className="h-full px-5 text-[10px] font-bold uppercase tracking-widest hover:bg-[var(--hover-bg)] transition active:scale-98"
                                    >
                                      Ver Carrito
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      if (handleAddToCart(p, e)) setCartOpen(true);
                                    }}
                                    style={
                                      {
                                        color: autoContrastEnabled ? "var(--price-color, var(--primary))" : "var(--primary)",
                                        "--hover-bg":
                                          "color-mix(in srgb, var(--primary) 10%, transparent)",
                                      } as React.CSSProperties
                                    }
                                    className="h-full px-6 hover:bg-[var(--hover-bg)] transition text-[10px] font-bold uppercase tracking-widest flex items-center justify-center"
                                  >
                                    Añadir al Carrito
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </article>
                        {showAd && (isAdPos || isLastNoAd) && (
                          <DiziNativeAdCard
                            layout="lookbook"
                            primaryColor={primaryColor}
                            slug={store.slug}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
                )}
              </div>
            ) : cfg.layout === "editorial" ? (
              /* ── EDITORIAL layout: horizontal list (Net-a-Porter / luxury fashion style) */
              <div className="space-y-3 pb-28 sm:pb-16">
                {filtered.map((p, idx) => (
                  <React.Fragment key={p.id}>
                    <article
                      className="flex flex-row items-start gap-4 p-3.5 sm:p-4 border rounded-2xl cursor-pointer transition-all duration-300 group hover:shadow-md select-none text-left"
                      style={{
                        borderRadius: cfg.cardRounded,
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                        color: "var(--card-foreground)",
                      }}
                      onClick={() => setViewingProduct(p)}
                    >
                    <div
                      className="relative shrink-0 overflow-hidden bg-muted aspect-square w-24 sm:w-28 rounded-xl border border-border/40"
                    >
                      <img
                        src={getOptimizedImageUrl(
                          getCardImageUrl(p.image, p.cardImageExt) ||
                          NO_IMAGE_PLACEHOLDER,
                          200
                        )}
                        alt={p.name}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading={idx < 2 ? "eager" : "lazy"}
                        fetchPriority={!hasActiveHeroBanner && idx === 0 ? "high" : "auto"}
                        decoding="async"
                        onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                      />
                      {p.isOnSale && (
                        <span className="absolute top-1.5 left-1.5 bg-red-500 text-white text-[8px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                          {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-between h-full py-0.5">
                      <div className="space-y-1">
                        <span style={{ color: "var(--muted-foreground)" }} className="text-[9px] font-bold uppercase tracking-widest font-sans block">
                          Editorial Selection
                        </span>
                        <h3
                          style={{ color: "var(--card-foreground)" }}
                          className="font-serif-editorial text-sm sm:text-base font-normal leading-snug group-hover:text-[var(--primary)] transition-colors line-clamp-1"
                        >
                          {p.name}
                        </h3>
                        {cleanDescription(p.description) && (
                          <p style={{ color: "var(--muted-foreground)" }} className="text-xs line-clamp-2 leading-relaxed">
                            {cleanDescription(p.description)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-border/40 gap-2">
                        <div className="flex flex-col text-left">
                          <span
                          className="font-extrabold text-sm text-[var(--primary)]"
                          style={autoContrastEnabled ? { color: "var(--price-color, var(--primary))" } : undefined}
                        >
                          {formatPrice(p.price)}
                        </span>
                          {p.isOnSale &&
                            p.originalPrice &&
                            p.price &&
                            p.originalPrice > p.price && (
                              <span style={{ color: "var(--muted-foreground)" }} className="text-[10px] line-through -mt-0.5">
                                {formatPrice(p.originalPrice)}
                              </span>
                            )}
                          <WholesaleHint product={p} store={store} className="mt-0.5" />
                        </div>
                        <div className="flex gap-1.5 items-center shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              consultProduct(p.name);
                            }}
                            style={{
                              backgroundColor: "var(--card)",
                              borderColor: "var(--border)",
                              color: "var(--primary-ink, var(--primary))",
                            }}
                            className="h-7.5 w-7.5 rounded-full border hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] transition-all duration-300 flex items-center justify-center shrink-0 active:scale-95 shadow-xs"
                            title="Consultar por WhatsApp"
                          >
                            <WhatsAppIcon className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              if (handleAddToCart(p, e)) setCartOpen(true);
                            }}
                            className="h-7.5 px-3 rounded-full text-[var(--primary-foreground)] bg-[var(--primary)] hover:opacity-90 transition-all duration-300 flex items-center justify-center gap-1 text-[9px] font-bold tracking-wider uppercase active:scale-95 shadow-xs shrink-0"
                          >
                            <Plus className="h-3 w-3" />
                            Añadir
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                  {shouldShowGridAd(filtered.length, effectivePlan, isMockup) && (idx === 4 || (filtered.length === 4 && idx === 3)) && (
                    <DiziNativeAdCard
                      layout="editorial"
                      primaryColor={primaryColor}
                      slug={store.slug}
                      cardRounded={cfg.cardRounded}
                      cardShadow={cfg.cardShadow}
                    />
                  )}
                </React.Fragment>
              ))}
            </div>
            ) : cfg.layout === "hero" ? (
              /* ── HERO layout: first product is 2-col featured, rest are small grid */
              <div className="space-y-3 pb-28 sm:pb-16">
                {!isNarrowing && filtered.length > 0 && (
                  <article
                    className={cn(
                      "relative overflow-hidden cursor-pointer group col-span-2",
                      cfg.cardBorder ? "border" : "",
                      cfg.cardShadow,
                    )}
                    style={{
                      borderRadius: cfg.cardRounded,
                      backgroundColor: "var(--card)",
                      borderColor: "var(--border)",
                      aspectRatio: "16/7",
                    }}
                    onClick={() => setViewingProduct(filtered[0])}
                  >
                    <img
                      src={getOptimizedImageUrl(
                        filtered[0].image ||
                        NO_IMAGE_PLACEHOLDER,
                        800
                      )}
                      alt={filtered[0].name}
                      className="absolute inset-0 h-full w-full object-cover group-hover:scale-105 transition-transform duration-700"
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      onError={(e) => handleImageError(e, [filtered[0].image, NO_IMAGE_PLACEHOLDER])}
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-black/10 to-transparent" />
                    {filtered[0].isOnSale && (
                      <span className="absolute top-4 left-4 bg-red-500 text-white text-xs font-bold px-3 py-1 rounded-full">
                        {getOfferBadgeText(filtered[0].price, filtered[0].originalPrice, store.showDiscountPct).toUpperCase()}
                      </span>
                    )}
                    <div className="absolute bottom-0 left-0 right-0 p-5">
                      <p className="text-white/60 text-xs uppercase tracking-widest mb-1">
                        Destacado
                      </p>
                      <h3 className="text-white font-black text-xl mb-2">{filtered[0].name}</h3>
                      <div className="flex items-center gap-4">
                        <span className="text-white font-black text-2xl">
                          {formatPrice(filtered[0].price)}
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              consultProduct(filtered[0].name);
                            }}
                            className="bg-white/20 backdrop-blur text-white text-xs px-3 py-2 font-bold hover:bg-white/30 transition flex items-center gap-1"
                            style={{ borderRadius: cfg.cardRounded }}
                          >
                            <WhatsAppIcon className="h-3.5 w-3.5" /> Consultar
                          </button>
                          <button
                            onClick={(e) => handleAddToCart(filtered[0], e)}
                            className="bg-primary text-primary-foreground text-xs px-4 py-2 font-bold hover:opacity-90 transition flex items-center gap-1"
                            style={{ borderRadius: cfg.cardRounded }}
                          >
                            <Plus className="h-3.5 w-3.5" /> Añadir
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                )}
                <div
                  className={cn(
                    "grid gap-3",
                    isMockup
                      ? "grid-cols-2"
                      : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4",
                  )}
                >
                  {(!isNarrowing ? filtered.slice(1) : filtered).map((p, idx) => (
                    <article
                      key={p.id}
                      className={cn(
                        "overflow-hidden flex flex-col cursor-pointer transition-all duration-200 group",
                        cfg.cardBorder ? "border" : "",
                        cfg.cardShadow,
                      )}
                      style={{
                        borderRadius: cfg.cardRounded,
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                      }}
                      onClick={() => setViewingProduct(p)}
                    >
                      <div
                        className="relative overflow-hidden bg-muted"
                        style={{ aspectRatio: "1/1" }}
                      >
                        <img
                          src={getOptimizedImageUrl(
                            getCardImageUrl(p.image, p.cardImageExt) ||
                            NO_IMAGE_PLACEHOLDER,
                            400
                          )}
                          alt={p.name}
                          className="absolute inset-0 h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading={idx < 2 ? "eager" : "lazy"}
                          fetchPriority={idx < 1 ? "high" : "auto"}
                          decoding="async"
                          style={{ borderRadius: cfg.imgRounded }}
                          onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                        />
                        {p.isOnSale && (
                          <span className="absolute top-1.5 left-1.5 bg-red-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full">
                            {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="p-2.5 flex flex-col flex-1 gap-1.5" style={{ color: "var(--card-foreground)" }}>
                        <h3 style={{ color: "var(--card-foreground)" }} className="text-xs font-semibold line-clamp-2 flex-1">{p.name}</h3>
                        <div className="flex flex-col gap-0.5">
                          <span
                            className="text-sm font-black text-primary"
                            style={autoContrastEnabled ? { color: "var(--price-color, var(--primary))" } : undefined}
                          >
                            {formatPrice(p.price)}
                          </span>
                          <WholesaleHint product={p} store={store} className="self-start" />
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              consultProduct(p.name);
                            }}
                            className="flex-1 text-[10px] border py-1.5 hover:bg-accent transition flex items-center justify-center gap-0.5"
                            style={{
                              borderRadius: cfg.cardRounded,
                              borderColor: "var(--border)",
                              color: "var(--foreground)",
                            }}
                          >
                            <WhatsAppIcon className="h-3 w-3" /> Consultar
                          </button>
                          <button
                            onClick={(e) => handleAddToCart(p, e)}
                            className="bg-primary text-primary-foreground w-7 h-7 flex items-center justify-center hover:opacity-90 transition shrink-0"
                            style={{ borderRadius: cfg.cardRounded }}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : cfg.layout === "magazine" ? (
              /* ── MAGAZINE layout: fashion editorial alternating full/half width rows */
              <div className="space-y-1 pb-28 sm:pb-16">
                {filtered.map((p, i) => {
                  const isFeature = i % 3 === 0; // every 3rd card is a full-width feature
                  if (isFeature) {
                    return (
                      <article
                        key={p.id}
                        className="relative overflow-hidden cursor-pointer group w-full"
                        style={{ aspectRatio: "21/9" }}
                        onClick={() => setViewingProduct(p)}
                      >
                        <img
                          src={getOptimizedImageUrl(
                            p.image ||
                              NO_IMAGE_PLACEHOLDER,
                            1200
                          )}
                          alt={p.name}
                          className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => handleImageError(e, [p.image, NO_IMAGE_PLACEHOLDER])}
                        />
                        <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.82)_0%,rgba(0,0,0,0.62)_28%,rgba(0,0,0,0.18)_48%,transparent_65%)]" />
                        {p.isOnSale && (
                          <span className="absolute top-4 left-4 text-[10px] font-bold tracking-[0.2em] uppercase border border-white/60 text-white px-3 py-1">
                            {store.showDiscountPct && getDiscount(p.price, p.originalPrice)
                              ? `-${getDiscount(p.price, p.originalPrice)?.pct}%`
                              : "SALE"}
                          </span>
                        )}
                        <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6 flex items-end justify-between gap-2 sm:gap-4">
                          <div className="min-w-0 flex-1">
                            <p className="text-white/85 text-[10px] uppercase tracking-[0.3em] mb-2">
                              Editorial
                            </p>
                            <h3 className="text-white font-light text-lg sm:text-2xl tracking-wider sm:tracking-widest uppercase mb-1 break-words">
                              {p.name}
                            </h3>
                            <div className="flex flex-col">
                              <span className="text-white font-black text-xl tracking-wider">
                                {formatPrice(p.price)}
                              </span>
                              <WholesaleHint product={p} store={store} variant="overlay" className="mt-1 self-start" />
                            </div>
                          </div>
                          <div className="flex gap-1.5 sm:gap-2 shrink-0">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                consultProduct(p.name);
                              }}
                              className="border border-white/40 text-white text-[10px] tracking-widest uppercase px-3 sm:px-4 py-2 hover:bg-white/10 transition backdrop-blur-sm"
                            >
                              CONSULTAR
                            </button>
                            <button
                              onClick={(e) => handleAddToCart(p, e)}
                              aria-label="Agregar al carrito"
                              style={{
                                backgroundColor: "var(--primary)",
                                color: "var(--primary-foreground)",
                              }}
                              className="text-[10px] tracking-widest uppercase px-3 sm:px-4 py-2 font-bold hover:opacity-90 transition"
                            >
                              <Plus className="h-3 w-3 inline" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  }
                  // Non-feature: rendered in pairs below
                  return null;
                })}
                {/* Render non-feature items in 2-col rows */}
                {(() => {
                  const nonFeatures = filtered.filter((_, i) => i % 3 !== 0);
                  const pairs: (typeof filtered)[] = [];
                  for (let i = 0; i < nonFeatures.length; i += 2)
                    pairs.push(nonFeatures.slice(i, i + 2));
                  return pairs.map((pair, pi) => (
                    <div key={pi} className="grid grid-cols-2 gap-1">
                      {pair.map((p, pidx) => (
                        <article
                          key={p.id}
                          className="relative overflow-hidden cursor-pointer group"
                          style={{ aspectRatio: "3/4" }}
                          onClick={() => setViewingProduct(p)}
                        >
                          <img
                            src={getOptimizedImageUrl(
                              getCardImageUrl(p.image, p.cardImageExt) ||
                                NO_IMAGE_PLACEHOLDER,
                              400,
                            )}
                            alt={p.name}
                            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                            loading={pi === 0 ? "eager" : "lazy"}
                            fetchPriority={pi === 0 && pidx === 0 ? "high" : "auto"}
                            decoding="async"
                            onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                          />
                          <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.82)_0%,rgba(0,0,0,0.62)_28%,rgba(0,0,0,0.18)_48%,transparent_65%)]" />
                          {p.isOnSale && (
                            <span className="absolute top-3 left-3 text-[9px] font-bold tracking-widest uppercase border border-white/50 text-white px-2 py-0.5">
                              {store.showDiscountPct && getDiscount(p.price, p.originalPrice)
                                ? `-${getDiscount(p.price, p.originalPrice)?.pct}%`
                                : "SALE"}
                            </span>
                          )}
                          <div className="absolute bottom-0 left-0 right-0 p-4">
                            <h3 className="text-white font-light text-sm tracking-widest uppercase line-clamp-1 mb-1">
                              {p.name}
                            </h3>
                            <div className="flex items-center justify-between">
                              <div className="flex flex-col">
                                <span className="text-white font-bold text-sm">
                                  {formatPrice(p.price)}
                                </span>
                                <WholesaleHint product={p} store={store} variant="overlay" className="mt-0.5 self-start" />
                              </div>
                              <div className="flex gap-1">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    consultProduct(p.name);
                                  }}
                                  className="h-7 w-7 border border-white/40 text-white flex items-center justify-center hover:bg-white/10 transition backdrop-blur-sm"
                                >
                                  <WhatsAppIcon className="h-3 w-3" />
                                </button>
                                <button
                                  onClick={(e) => handleAddToCart(p, e)}
                                  style={{
                                    backgroundColor: "var(--primary)",
                                    color: "var(--primary-foreground)",
                                  }}
                                  className="h-7 w-7 flex items-center justify-center hover:opacity-90 transition"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  ));
                })()}
                {shouldShowGridAd(filtered.length, effectivePlan, isMockup) && (
                  <DiziNativeAdCard
                    layout="editorial"
                    primaryColor={primaryColor}
                    slug={store.slug}
                    cardRounded={cfg.cardRounded}
                    cardShadow={cfg.cardShadow}
                  />
                )}
              </div>
            ) : cfg.layout === "tiles" ? (
              /* ── TILES layout: alternating wide (full) + square pair — inspired by Apple editorial */
              <div className="grid grid-cols-2 gap-2 pb-28 sm:pb-16">
                {filtered.map((p, i) => {
                  const isWide = i % 3 === 0;
                  const fallback =
                    NO_IMAGE_PLACEHOLDER;
                  return (
                    <React.Fragment key={p.id}>
                      <article
                        className={cn(
                          "relative overflow-hidden cursor-pointer group",
                          isWide ? "col-span-2" : "",
                          cfg.cardShadow,
                        )}
                        style={{
                          aspectRatio: isWide ? "16/7" : "1/1",
                          borderRadius: cfg.cardRounded,
                          backgroundColor: "var(--card)",
                        }}
                        onClick={() => setViewingProduct(p)}
                      >
                      <img
                        src={getOptimizedImageUrl((isWide ? getOriginalImageUrl(p.image) : getCardImageUrl(p.image, p.cardImageExt)) || fallback, isWide ? 800 : 400)}
                        alt={p.name}
                        className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                        loading={i < 2 ? "eager" : "lazy"}
                        fetchPriority={!hasActiveHeroBanner && i === 0 ? "high" : "auto"}
                        decoding="async"
                        onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                      />
                      {/* Gradient overlay suave */}
                      <div
                        className={`absolute inset-0 ${isWide ? "bg-gradient-to-r from-black/45 via-black/10 to-transparent" : "bg-gradient-to-t from-black/50 via-black/10 to-transparent"}`}
                      />
                      {p.isOnSale && (
                        <span className="absolute top-3 left-3 text-[10px] font-black bg-red-500 text-white px-2 py-0.5 rounded-full">
                          {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct).toUpperCase()}
                        </span>
                      )}
                      {isWide ? (
                        <div className="absolute bottom-0 left-0 p-5 right-0 flex items-end justify-between">
                          <div>
                            <h3
                              className={cn(
                                "text-white leading-tight mb-1",
                                cfg.headerStyle === "minimal"
                                  ? "text-2xl font-light tracking-widest uppercase"
                                  : "text-2xl font-black",
                              )}
                            >
                              {p.name}
                            </h3>
                            <div className="flex flex-col">
                              <span className="text-white/80 font-black text-xl">
                                {formatPrice(p.price)}
                              </span>
                              <WholesaleHint product={p} store={store} variant="overlay" className="mt-0.5 self-start" />
                            </div>
                          </div>
                          <div className="flex gap-2 shrink-0">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                consultProduct(p.name);
                              }}
                              className="h-10 px-4 text-xs font-bold border border-white/50 text-white backdrop-blur-sm hover:bg-white/10 transition"
                              style={{ borderRadius: cfg.cardRounded }}
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5 inline mr-1" />
                              Consultar
                            </button>
                            <button
                              onClick={(e) => handleAddToCart(p, e)}
                              className="h-10 px-4 text-xs font-bold hover:opacity-90 transition"
                              style={{
                                backgroundColor: "var(--primary)",
                                color: "var(--primary-foreground)",
                                borderRadius: cfg.cardRounded,
                              }}
                            >
                              <Plus className="h-3.5 w-3.5 inline" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="absolute bottom-0 left-0 right-0 p-3">
                          <h3 className="text-white text-xs font-bold line-clamp-1 mb-0.5">
                            {p.name}
                          </h3>
                          <div className="flex items-center justify-between">
                            <div className="flex flex-col">
                              <span className="text-white font-black text-sm">
                                {formatPrice(p.price)}
                              </span>
                              <WholesaleHint product={p} store={store} variant="overlay" className="mt-0.5 self-start" />
                            </div>
                            <div className="flex gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  consultProduct(p.name);
                                }}
                                className="h-7 w-7 border border-white/40 text-white flex items-center justify-center hover:bg-white/10 transition backdrop-blur-sm"
                                style={{ borderRadius: cfg.cardRounded }}
                              >
                                <WhatsAppIcon className="h-3 w-3" />
                              </button>
                              <button
                                onClick={(e) => handleAddToCart(p, e)}
                                className="h-7 w-7 flex items-center justify-center hover:opacity-90 transition"
                                style={{
                                  backgroundColor: "var(--primary)",
                                  color: "var(--primary-foreground)",
                                  borderRadius: cfg.cardRounded,
                                }}
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </article>
                    {shouldShowGridAd(filtered.length, effectivePlan, isMockup) && (i === 4 || (filtered.length === 4 && i === 3)) && (
                      <DiziNativeAdCard
                        layout="grid"
                        primaryColor={primaryColor}
                        slug={store.slug}
                        cardRounded={cfg.cardRounded}
                        cardShadow={cfg.cardShadow}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
            ) : cfg.layout === "spotlight" ? (
              /* ── SPOTLIGHT layout: 1 large featured + 2 stacked small — inspired by Farfetch / Mytheresa */
              <div className="space-y-3 pb-28 sm:pb-16">
                {(() => {
                  const fallback =
                    NO_IMAGE_PLACEHOLDER;
                  const groups: (typeof filtered)[] = [];
                  for (let i = 0; i < filtered.length; i += 3)
                    groups.push(filtered.slice(i, i + 3));
                  return groups.map((group, gi) => (
                    <div
                      key={gi}
                      className={cn(
                        "grid grid-cols-2 gap-2",
                        gi % 2 !== 0 ? "[&>*:first-child]:order-last" : "",
                      )}
                    >
                      {/* Large card */}
                      {group[0] && (
                        <article
                          className={cn(
                            "relative overflow-hidden cursor-pointer group",
                            cfg.cardShadow,
                          )}
                          style={{ borderRadius: cfg.cardRounded, aspectRatio: "2/3" }}
                          onClick={() => setViewingProduct(group[0])}
                        >
                          <img
                            src={getOptimizedImageUrl(getCardImageUrl(group[0].image, group[0].cardImageExt) || fallback, 500)}
                            alt={group[0].name}
                            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                            loading={gi === 0 ? "eager" : "lazy"}
                            fetchPriority={gi === 0 ? "high" : "auto"}
                            decoding="async"
                            onError={(e) => handleImageError(e, getCardImageFallbackCandidates(group[0].image))}
                          />
                          <div
                            className="absolute inset-0"
                            style={{
                              background:
                                "linear-gradient(to top, rgba(0,0,0,0.8) 30%, rgba(0,0,0,0.1) 70%)",
                            }}
                          />
                          {group[0].isOnSale && (
                            <span
                              className="absolute top-3 left-3 text-[9px] font-black bg-red-500 text-white px-2 py-0.5"
                              style={{ borderRadius: cfg.cardRounded }}
                            >
                              {getOfferBadgeText(group[0].price, group[0].originalPrice, store.showDiscountPct).toUpperCase()}
                            </span>
                          )}
                          <div className="absolute bottom-0 left-0 right-0 p-4">
                            <p className="text-white/50 text-[9px] uppercase tracking-[0.25em] mb-1">
                              Destacado
                            </p>
                            <h3
                              className={cn(
                                "text-white leading-tight mb-2 line-clamp-2",
                                cfg.headerStyle === "minimal"
                                  ? "text-sm font-light tracking-widest uppercase"
                                  : "text-sm font-black",
                              )}
                            >
                              {group[0].name}
                            </h3>
                            <div className="flex items-center justify-between">
                              <span
                                className="font-black text-base"
                                style={{ color: "var(--primary-ink, var(--primary))" }}
                              >
                                {formatPrice(group[0].price)}
                              </span>
                              <div className="flex gap-1">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    consultProduct(group[0].name);
                                  }}
                                  className="h-7 w-7 border border-white/30 text-white flex items-center justify-center hover:bg-white/10 backdrop-blur-sm"
                                  style={{ borderRadius: cfg.cardRounded }}
                                >
                                  <WhatsAppIcon className="h-3 w-3" />
                                </button>
                                <button
                                  onClick={(e) => handleAddToCart(group[0], e)}
                                  className="h-7 w-7 flex items-center justify-center hover:opacity-90"
                                  style={{
                                    backgroundColor: "var(--primary)",
                                    color: "var(--primary-foreground)",
                                    borderRadius: cfg.cardRounded,
                                  }}
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      )}
                      {/* 2 stacked small cards */}
                      <div className="flex flex-col gap-2">
                        {group.slice(1).map((p, pidx) => (
                          <article
                            key={p.id}
                            className={cn(
                              "relative overflow-hidden cursor-pointer group flex-1",
                              cfg.cardShadow,
                            )}
                            style={{ borderRadius: cfg.cardRounded, minHeight: "100px" }}
                            onClick={() => setViewingProduct(p)}
                          >
                            <img
                              src={getOptimizedImageUrl(getCardImageUrl(p.image, p.cardImageExt) || fallback, 300)}
                              alt={p.name}
                              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-600"
                              loading={gi === 0 ? "eager" : "lazy"}
                              fetchPriority={gi === 0 && pidx === 0 ? "high" : "auto"}
                              decoding="async"
                              onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                            />
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  "linear-gradient(to top, rgba(0,0,0,0.75) 40%, transparent)",
                              }}
                            />
                            {p.isOnSale && (
                              <span className="absolute top-2 left-2 text-[8px] font-black bg-red-500 text-white px-1.5 py-0.5 rounded-full">
                                SALE
                              </span>
                            )}
                            <div className="absolute bottom-0 left-0 right-0 p-3">
                              <h3 className="text-white text-xs font-bold line-clamp-1 mb-1">
                                {p.name}
                              </h3>
                              <div className="flex items-center justify-between">
                                <div className="flex flex-col">
                                  <span
                                    className="text-xs font-black"
                                    style={{ color: "var(--primary-ink, var(--primary))" }}
                                  >
                                    {formatPrice(p.price)}
                                  </span>
                                  <WholesaleHint product={p} store={store} className="mt-0.5" />
                                </div>
                                <button
                                  onClick={(e) => handleAddToCart(p, e)}
                                  className="h-6 w-6 flex items-center justify-center hover:opacity-90"
                                  style={{
                                    backgroundColor: "var(--primary)",
                                    color: autoContrastEnabled ? "var(--f77-on-primary)" : undefined,
                                    borderRadius: cfg.cardRounded,
                                  }}
                                >
                                  <Plus className={cn("h-3 w-3", !autoContrastEnabled && "text-white")} />
                                </button>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            ) : cfg.layout === "diagonal" ? (
              /* ── DIAGONAL layout: slanted clip-path cuts — Nike / streetwear editorial */
              <div
                className={cn(
                  "grid gap-0 pb-28 sm:pb-16",
                  isMockup ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2",
                )}
              >
                {filtered.map((p, i) => {
                  const fallback =
                    NO_IMAGE_PLACEHOLDER;
                  const slantRight = "polygon(0 0, 100% 0, 100% 88%, 0 100%)";
                  const slantLeft = "polygon(0 0, 100% 0, 100% 100%, 0 88%)";
                  return (
                    <React.Fragment key={p.id}>
                      <article
                        className="relative cursor-pointer group overflow-hidden"
                        style={{ backgroundColor: "var(--card)" }}
                        onClick={() => setViewingProduct(p)}
                      >
                      {/* Slanted image */}
                      <div
                        className="relative overflow-hidden"
                        style={{
                          aspectRatio: photoAspect?.ratio || "4/3",
                          clipPath: i % 2 === 0 ? slantRight : slantLeft,
                        }}
                      >
                        <img
                          src={getOptimizedImageUrl(getOriginalImageUrl(p.image) || fallback, 400)}
                          alt={p.name}
                          className={cn(
                            "w-full h-full group-hover:scale-105 transition-transform duration-700",
                            photoAspect?.contain ? "object-contain p-2" : "object-cover"
                          )}
                          loading={i < 2 ? "eager" : "lazy"}
                          fetchPriority={!hasActiveHeroBanner && i === 0 ? "high" : "auto"}
                          decoding="async"
                          onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                        />
                        {p.isOnSale && (
                          <span
                            className="absolute top-4 left-4 text-[10px] font-black tracking-widest uppercase px-3 py-1"
                            style={{ backgroundColor: "var(--primary)", color: "var(--primary-foreground)" }}
                          >
                            {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct).toUpperCase()}
                          </span>
                        )}
                      </div>
                      {/* Text — flows into the clipped gap */}
                      <div className="px-5 pt-0 pb-5 -mt-4 relative z-10">
                        {/* Category label */}
                        {showCategoryBar && (
                          <p
                            className="text-[9px] uppercase tracking-[0.3em] font-bold mb-1"
                            style={{ color: "var(--primary-ink, var(--primary))" }}
                          >
                            {
                              parseCategoryName(
                                store.categories.find((c) => c.id === p.categoryId)?.name || "",
                              ).label
                            }
                          </p>
                        )}
                        <h3
                          className="font-black text-base uppercase tracking-widest line-clamp-1 mb-3"
                          style={{ color: "var(--foreground)" }}
                        >
                          {p.name}
                        </h3>
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="flex items-baseline gap-2">
                              <span
                                className="font-black text-xl"
                                style={{ color: "var(--price-color, var(--primary))" }}
                              >
                                {formatPrice(p.price)}
                              </span>
                              {p.isOnSale &&
                                p.originalPrice &&
                                p.price &&
                                p.originalPrice > p.price && (
                                  <span className="text-xs line-through opacity-40">
                                    {formatPrice(p.originalPrice)}
                                  </span>
                                )}
                            </div>
                            <WholesaleHint product={p} store={store} className="mt-1" />
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                consultProduct(p.name);
                              }}
                              className="h-9 px-3 text-xs font-black uppercase tracking-widest border transition hover:opacity-70"
                              style={{ borderColor: "var(--wa-outline-color, var(--primary))", color: "var(--wa-outline-color, var(--primary))" }}
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={(e) => handleAddToCart(p, e)}
                              className="h-9 px-4 text-xs font-black uppercase tracking-widest transition hover:opacity-80"
                              style={{
                                backgroundColor: "var(--primary)",
                                color: "var(--primary-foreground)",
                              }}
                            >
                              <Plus className="h-3.5 w-3.5 inline" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                    {shouldShowGridAd(filtered.length, effectivePlan, isMockup) && (i === 4 || (filtered.length === 4 && i === 3)) && (
                      <DiziNativeAdCard
                        layout="editorial"
                        primaryColor={primaryColor}
                        slug={store.slug}
                        cardRounded={cfg.cardRounded}
                        cardShadow={cfg.cardShadow}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
            ) : cfg.layout === "arch" ? (
              /* ── ARCH layout: arched portrait frames — luxury cosmetics / Byredo / AESOP style */
              <div
                className={cn(
                  "grid gap-4 px-2 pb-28 sm:pb-16",
                  isMockup ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3",
                )}
              >
                {filtered.map((p, idx) => {
                  const fallback =
                    NO_IMAGE_PLACEHOLDER;
                  const isShortSingleHoriz = shortLayout.mode === "single-horizontal" && idx === 0;
                  if (isShortSingleHoriz) {
                    return (
                      <ShortCatalogHorizontalCard
                        key={p.id}
                        product={p}
                        store={store}
                        variant="arch"
                        photoAspect={photoAspect}
                        fallbackRatio="3/4"
                        formatPrice={formatPrice}
                        onOpen={() => setViewingProduct(p)}
                        onConsult={() => consultProduct(p.name)}
                        cardRounded={cfg.cardRounded}
                        cardBorder={cfg.cardBorder}
                        cardShadow={cfg.cardShadow}
                        className={shortHorizontalSingleClass}
                        isNoImageSingle
                      />
                    );
                  }
                  return (
                    <React.Fragment key={p.id}>
                      <article
                        className={cn(
                          "flex flex-col items-center cursor-pointer group",
                          shortSingleCardClass,
                          idx === filtered.length - 1 && shortLastCenteredCardClass,
                        )}
                        onClick={() => setViewingProduct(p)}
                      >
                      {/* Arched image frame */}
                      <div
                        className="relative overflow-hidden w-full group-hover:scale-[1.02] transition-transform duration-500"
                        style={{
                          aspectRatio: photoAspect?.ratio || "3/4",
                          borderRadius: "999px 999px 1rem 1rem", // arch top
                          border: cfg.cardBorder ? `1px solid var(--border)` : "none",
                          backgroundColor: "var(--card)",
                        }}
                      >
                        <img
                          src={getOptimizedImageUrl(getCardImageUrl(p.image, p.cardImageExt) || fallback, 400)}
                          alt={p.name}
                          className={cn(
                            "absolute inset-0 w-full h-full group-hover:scale-105 transition-transform duration-700",
                            photoAspect?.contain ? "object-contain p-2" : "object-cover"
                          )}
                          style={{ borderRadius: "999px 999px 0.75rem 0.75rem" }}
                          loading={idx < 2 ? "eager" : "lazy"}
                          fetchPriority={!hasActiveHeroBanner && idx === 0 ? "high" : "auto"}
                          decoding="async"
                          onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                        />
                        {/* Subtle vignette */}
                        <div
                          className="absolute inset-0"
                          style={{
                            background:
                              "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.2) 100%)",
                          }}
                        />
                        {p.isOnSale && (
                          <span
                            className="absolute top-4 left-1/2 -translate-x-1/2 text-[9px] font-bold tracking-widest uppercase border text-white px-2 py-0.5 backdrop-blur-sm"
                            style={{ borderColor: "white", borderRadius: "999px" }}
                          >
                            {store.showDiscountPct && getDiscount(p.price, p.originalPrice)
                              ? `-${getDiscount(p.price, p.originalPrice)?.pct}%`
                              : "SALE"}
                          </span>
                        )}
                      </div>

                      {/* Caption below arch */}
                      <div className="w-full text-center pt-3 px-1 space-y-1">
                        <h3
                          className="text-xs font-light uppercase tracking-[0.2em] line-clamp-2"
                          style={{ color: "var(--foreground)" }}
                        >
                          {p.name}
                        </h3>
                        <div className="flex flex-col items-center gap-0.5">
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black" style={{ color: "var(--price-color, var(--primary))" }}>
                              {formatPrice(p.price)}
                            </span>
                            {p.isOnSale && p.originalPrice && p.price && p.originalPrice > p.price && (
                              <span style={{ color: "var(--muted-foreground)" }} className="text-[10px] line-through">
                                {formatPrice(p.originalPrice)}
                              </span>
                            )}
                            {store.showDiscountPct && getDiscount(p.price, p.originalPrice) && (
                              <span className="text-[10px] font-bold" style={{ color: "var(--price-color, var(--primary))" }}>
                                -{getDiscount(p.price, p.originalPrice)?.pct}%
                              </span>
                            )}
                          </div>
                          <WholesaleHint product={p} store={store} className="mt-0.5" />
                        </div>
                        <div className="flex justify-center pt-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              consultProduct(p.name);
                            }}
                            className="flex-1 py-1.5 text-[10px] uppercase tracking-widest border transition hover:opacity-70 font-medium"
                            style={{
                              borderColor: "var(--border)",
                              color: "var(--foreground)",
                              borderRadius: "999px",
                            }}
                          >
                            Consultar
                          </button>
                        </div>
                      </div>
                    </article>
                    {shouldShowGridAd(filtered.length, effectivePlan, isMockup) && (idx === 4 || (filtered.length === 4 && idx === 3)) && (
                      <DiziNativeAdCard
                        layout="bloom"
                        primaryColor={primaryColor}
                        slug={store.slug}
                        cardRounded={cfg.cardRounded}
                        cardShadow={cfg.cardShadow}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
            ) : cfg.layout === "bite" ? (
              /* ── BITE PREMIUM RESTAURANT LAYOUT ── */
              <div className="space-y-8 select-none pb-28 sm:pb-16">
                {/* 1. Cover Banner Carousel */}
                {!isNarrowing && (() => {
                  if (shouldShowBrandCover(store)) {
                    return (
                      <div className="w-full">
                        <BrandCover
                          store={store}
                          model="bite"
                          isDark={effectiveIsDark}
                          size={shortLayout.useLargeBrandCover ? "large" : "default"}
                        />
                      </div>
                    );
                  }
                  const banners = activeBanners;
                  return (
                    <div
                      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
                      className="relative w-full aspect-[21/9] sm:aspect-[21/7] rounded-3xl overflow-hidden border shadow-2xl group/banner z-10"
                    >
                      {banners.length > 0 ? (
                        <>
                          {/* Slides */}
                          <div className="w-full h-full relative">
                            {banners.map((slide, idx) => (
                              <div
                                key={idx}
                                style={{ backgroundColor: "var(--card)" }}
                                className={cn(
                                  "absolute inset-0 w-full h-full transition-all duration-1000 ease-in-out transform",
                                  idx === currentBannerIndex
                                    ? "opacity-100 scale-100 z-10"
                                    : "opacity-0 scale-105 z-0 pointer-events-none",
                                )}
                              >
                                <img
                                  src={getOptimizedImageUrl(slide, 1200)}
                                  alt={`${store.bannerTitle || store.name} ${idx + 1}`}
                                  loading={idx === 0 ? "eager" : "lazy"}
                                  fetchPriority={idx === 0 ? "high" : "auto"}
                                  decoding="async"
                                  className="w-full h-full object-cover relative z-10"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent z-20" />
                              </div>
                            ))}
                          </div>

                          {/* Manual controls (Arrows) */}
                          {banners.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCurrentBannerIndex(
                                    (prev) => (prev - 1 + banners.length) % banners.length,
                                  );
                                }}
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--foreground)",
                                }}
                                className="absolute left-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full backdrop-blur-md border flex items-center justify-center transition-all shadow-md opacity-0 group-hover/banner:opacity-100 active:scale-90 z-20 cursor-pointer"
                              >
                                <ChevronLeft className="h-5 w-5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCurrentBannerIndex((prev) => (prev + 1) % banners.length);
                                }}
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--foreground)",
                                }}
                                className="absolute right-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full backdrop-blur-md border flex items-center justify-center transition-all shadow-md opacity-0 group-hover/banner:opacity-100 active:scale-90 z-20 cursor-pointer"
                              >
                                <ChevronRight className="h-5 w-5" />
                              </button>
                            </>
                          )}

                          {/* Indicator dots */}
                          {banners.length > 1 && (
                            <div
                              style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
                              className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 z-20 backdrop-blur-xs border px-2.5 py-1.5 rounded-full"
                            >
                              {banners.map((_, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCurrentBannerIndex(idx);
                                  }}
                                  className={cn(
                                    "h-1.5 rounded-full transition-all duration-300",
                                    idx === currentBannerIndex
                                      ? "w-4 bg-[var(--primary)]"
                                      : "w-1.5 opacity-40 hover:opacity-80 bg-[var(--foreground)]",
                                  )}
                                />
                              ))}
                            </div>
                          )}
                        </>
                      ) : null}
                    </div>
                  );
                })()}

                {/* 2. Spotlight Carousel (Featured Products) */}
                {!isNarrowing && (() => {
                  if (!spec.destacados || store.showFeatured === false) return null;
                  if (shortLayout.hideCarouselAll) return null;
                  if (activeCat !== "all" || query.trim() !== "") return null;
                  let isSaleOnly = false;
                  let isFallback = false;
                  let featuredProducts = productsWithImages.filter(
                    (p) => p.description?.includes("#destacado") || p.name?.includes("#destacado"),
                  );
                  if (featuredProducts.length === 0) {
                    featuredProducts = productsWithImages.filter((p) => p.isOnSale);
                    isSaleOnly = featuredProducts.length > 0;
                  }
                  if (featuredProducts.length === 0 && !shortLayout.hideCarouselFallback) {
                    featuredProducts = productsWithImages.slice(0, 4);
                    isFallback = true;
                  }
                  if (featuredProducts.length === 0) return null;

                  const headerText = isSaleOnly
                    ? "Ofertas Especiales"
                    : isFallback
                      ? "Te Recomendamos"
                      : "Destacados de la Casa";

                  return (
                    <div data-carousel className="space-y-4">
                      <div
                        className="flex items-center justify-between border-l-2 pl-3 transition-colors duration-300"
                        style={{ borderColor: "var(--primary)" }}
                      >
                        <h3 style={{ color: "var(--foreground)" }} className="text-sm sm:text-base font-black tracking-widest flex items-center gap-2 uppercase">
                          {/* Premium 4-point diamond SVG */}
                          <svg
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            className="h-4 w-4 text-[var(--primary)] animate-pulse"
                            style={{ filter: "drop-shadow(0 0 4px var(--primary))" }}
                          >
                            <path d="M12 2L15 9L22 12L15 15L12 22L9 15L2 12L9 9Z" />
                          </svg>
                          {headerText}
                        </h3>
                        {featuredProducts.length > 1 && (
                          <>
                            <span style={{ color: "var(--muted-foreground)" }} className="text-[9px] font-black uppercase tracking-widest animate-pulse md:hidden">
                              Desliza →
                            </span>
                            <div className="hidden md:flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label="Anterior"
                                onClick={(e) => {
                                  const s = (
                                    e.currentTarget.closest("[data-carousel]") as HTMLElement | null
                                  )?.querySelector("[data-carousel-scroll]") as HTMLElement | null;
                                  s?.scrollBy({ left: -320, behavior: "smooth" });
                                }}
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--foreground)",
                                }}
                                className="h-8 w-8 rounded-full border hover:border-[var(--primary)] flex items-center justify-center transition active:scale-95"
                              >
                                <ChevronLeft className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                aria-label="Siguiente"
                                onClick={(e) => {
                                  if (featuredRenderLimit < featuredProducts.length) {
                                    setFeaturedRenderLimit((prev) => Math.min(featuredProducts.length, prev + 4));
                                  }
                                  const s = (
                                    e.currentTarget.closest("[data-carousel]") as HTMLElement | null
                                  )?.querySelector("[data-carousel-scroll]") as HTMLElement | null;
                                  s?.scrollBy({ left: 320, behavior: "smooth" });
                                }}
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--foreground)",
                                }}
                                className="h-8 w-8 rounded-full border hover:border-[var(--primary)] flex items-center justify-center transition active:scale-95"
                              >
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {/* TWO-DIV PATTERN to prevent shadow and scale clipping */}
                      <div
                        data-carousel-scroll
                        className="overflow-x-auto scrollbar-none -mx-4 py-4 sm:-mx-4 sm:py-4"
                        onScroll={(e) => {
                          const el = e.currentTarget;
                          if (
                            featuredRenderLimit < featuredProducts.length &&
                            el.scrollLeft + el.clientWidth >= el.scrollWidth - 260
                          ) {
                            setFeaturedRenderLimit((prev) => Math.min(featuredProducts.length, prev + 4));
                          }
                        }}
                      >
                        <div className="flex gap-4 px-4 snap-x snap-mandatory w-max min-w-full">
                          {featuredProducts.slice(0, featuredRenderLimit).map((p, idx) => (
                            <div
                              key={p.id}
                              onClick={() => setViewingProduct(p)}
                              style={{
                                backgroundColor: "var(--card)",
                                borderColor: "var(--border)",
                                color: "var(--card-foreground)",
                              }}
                              className="w-[220px] sm:w-[280px] lg:w-[300px] shrink-0 snap-start rounded-3xl border p-3 transition-all duration-300 hover:scale-[1.02] shadow-xl flex flex-col justify-between cursor-pointer group"
                            >
                              <div className="space-y-3">
                                {/* Image */}
                                <div
                                  style={{
                                    backgroundColor: "var(--muted)",
                                    borderColor: "var(--border)",
                                    aspectRatio: photoAspect?.ratio || "1/1",
                                  }}
                                  className={cn(
                                    "relative w-full rounded-2xl overflow-hidden border",
                                    !photoAspect && "aspect-square"
                                  )}
                                >
                                  <img
                                    src={getOptimizedImageUrl(
                                      getCardImageUrl(p.image, p.cardImageExt) ||
                                        NO_IMAGE_PLACEHOLDER,
                                      500,
                                    )}
                                    alt={p.name}
                                    className={cn(
                                      "w-full h-full group-hover:scale-105 transition-transform duration-500",
                                      photoAspect?.contain ? "object-contain p-2" : "object-cover"
                                    )}
                                    loading={idx < 2 ? "eager" : "lazy"}
                                    fetchPriority={!hasActiveHeroBanner && idx === 0 ? "high" : "auto"}
                                    decoding="async"
                                    onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                                  />
                                  <div className="absolute top-2 left-2 bg-[var(--primary)] text-[var(--primary-foreground)] text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shadow-lg">
                                    Destacado
                                  </div>
                                </div>
                                {/* Info */}
                                <div className="space-y-1 text-left px-1">
                                  <h4 style={{ color: "var(--card-foreground)" }} className="font-extrabold text-sm sm:text-base group-hover:text-[var(--primary)] transition-colors line-clamp-2 leading-snug min-h-[2.5rem]">
                                    {p.name}
                                  </h4>
                                  <p style={{ color: "var(--muted-foreground)" }} className="text-xs line-clamp-2 leading-4 min-h-8">
                                    {cleanDescription(p.description)}
                                  </p>
                                </div>
                              </div>
                              {/* Buy section */}
                              <div style={{ borderColor: "var(--border)" }} className="flex items-center justify-between pt-3 mt-3 border-t px-1">
                                <div>
                                  <span
                                    className="text-base font-black text-[var(--primary)]"
                                    style={autoContrastEnabled ? { color: "var(--price-color, var(--primary))" } : undefined}
                                  >
                                    {formatPrice(p.price)}
                                  </span>
                                  {p.isOnSale &&
                                    p.originalPrice &&
                                    p.price &&
                                    p.originalPrice > p.price && (
                                      <span style={{ color: "var(--muted-foreground)" }} className="text-xs line-through block -mt-1">
                                        {formatPrice(p.originalPrice)}
                                        {store.showDiscountPct && getDiscount(p.price, p.originalPrice) && (
                                          <span className="ml-1 text-[11px] font-bold text-[var(--primary)] no-underline inline-block">
                                            -{getDiscount(p.price, p.originalPrice)?.pct}%
                                          </span>
                                        )}
                                      </span>
                                    )}
                                  <WholesaleHint product={p} store={store} className="mt-1" />
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    if (handleAddToCart(p, e)) setCartOpen(true);
                                  }}
                                  style={{
                                    backgroundColor: "var(--card)",
                                    borderColor: "var(--primary-ink, var(--primary))",
                                    color: "var(--primary-ink, var(--primary))",
                                  }}
                                  className="border hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] transition-all duration-300 font-extrabold text-[9px] sm:text-[10px] tracking-wider sm:tracking-widest uppercase rounded-full px-3 py-2 sm:px-5 sm:py-2.5 shadow-xs hover:shadow-[0_0_15px_var(--primary)]/40 flex items-center gap-1"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Añadir
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 3. Navigation and Search Block (Search + Categories) */}
                <div className="space-y-6">
                  {/* Search Bar at full width */}
                  {mode === "catalog" && !shortLayout.hideSearch && (
                    <div className="relative w-full">
                      <Search style={{ color: "var(--muted-foreground)" }} className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4" />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="¿Qué estás buscando hoy?"
                        style={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          color: "var(--foreground)",
                        }}
                        className="w-full rounded-full pl-10 pr-4 py-2.5 text-sm outline-none transition border placeholder:text-muted-foreground focus:ring-[var(--primary)] focus:border-[var(--primary)]"
                      />
                    </div>
                  )}

                  {/* Inline Horizontal Category Selector */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      {showCategoryBar && (
                        <h3 style={{ color: "var(--muted-foreground)" }} className="text-xs font-bold uppercase tracking-widest text-left">
                          Categorías
                        </h3>
                      )}
                      {mode === "catalog" && hasPriceFilter && (
                        <button
                          type="button"
                          onClick={() => setIsFilterOpen(true)}
                          style={{
                            backgroundColor: "var(--card)",
                            borderColor: "var(--border)",
                            color: "var(--foreground)",
                          }}
                          className={cn(
                            "relative shrink-0 min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-bold transition hover:border-[var(--primary)]",
                            isMockup ? "flex" : "flex md:hidden",
                          )}
                        >
                          <SlidersHorizontal className="h-4 w-4" style={{ color: "var(--primary-ink, var(--primary))" }} />
                          <span>Filtros</span>
                          {(() => {
                            const cnt = (activeCat !== "all" ? 1 : 0) + (activePriceFilter ? 1 : 0);
                            return cnt > 0 ? (
                              <span className="h-4 w-4 rounded-full bg-primary text-primary-foreground text-[9px] font-black flex items-center justify-center">
                                {cnt}
                              </span>
                            ) : null;
                          })()}
                        </button>
                      )}
                    </div>

                    {/* TWO-DIV PATTERN to prevent vertical clipping on scale and shadow */}
                    {(showCategoryBar || hasVisibleSaleProducts) && (
                    <div className="overflow-x-auto scrollbar-none -mx-4 py-3 sm:-mx-4 sm:py-3">
                      <div className="flex gap-2.5 px-4 w-max min-w-full">
                        <button
                          onClick={() => setActiveCat("all")}
                          style={{
                            backgroundColor: activeCat === "all" ? "var(--primary)" : "var(--card)",
                            borderColor: activeCat === "all" ? "var(--primary)" : "var(--border)",
                            color: activeCat === "all" ? "var(--primary-foreground)" : "var(--muted-foreground)",
                          }}
                          className={cn(
                            "flex items-center gap-2.5 px-4 py-2.5 rounded-2xl border transition-all duration-300 shrink-0 text-xs font-extrabold uppercase tracking-wider backdrop-blur-sm",
                            activeCat === "all" && "shadow-lg scale-105",
                          )}
                        >
                          <LayoutGrid
                            className="h-4 w-4 shrink-0"
                            style={{ color: activeCat === "all" ? "var(--primary-foreground)" : "var(--primary-ink, var(--primary))" }}
                          />
                          <span>Ver Todo</span>
                        </button>

                        {/* Ofertas */}
                        {hasVisibleSaleProducts && (
                          <button
                            onClick={() => setActiveCat("sale")}
                            style={{
                              backgroundColor: activeCat === "sale" ? "var(--primary)" : "var(--card)",
                              borderColor: activeCat === "sale" ? "var(--primary)" : "var(--border)",
                              color: activeCat === "sale" ? "var(--primary-foreground)" : "var(--muted-foreground)",
                            }}
                            className={cn(
                              "flex items-center gap-2.5 px-4 py-2.5 rounded-2xl border transition-all duration-300 shrink-0 text-xs font-extrabold uppercase tracking-wider backdrop-blur-sm",
                              activeCat === "sale" && "shadow-lg scale-105",
                            )}
                          >
                            <Flame className="h-4 w-4 shrink-0 text-red-500" />
                            <span>Ofertas</span>
                          </button>
                        )}

                        {showCategoryBar && visibleCategories.map((c) => {
                          const { label, iconKey } = parseCategoryName(c.name, c.icon);
                          const active = activeCat === c.id;
                          return (
                            <button
                              key={c.id}
                              onClick={() => setActiveCat(c.id)}
                              style={{
                                backgroundColor: active ? "var(--primary)" : "var(--card)",
                                borderColor: active ? "var(--primary)" : "var(--border)",
                                color: active ? "var(--primary-foreground)" : "var(--muted-foreground)",
                              }}
                              className={cn(
                                "flex items-center gap-2.5 px-4 py-2.5 rounded-2xl border transition-all duration-300 shrink-0 text-xs font-extrabold uppercase tracking-wider backdrop-blur-sm",
                                active && "shadow-lg scale-105",
                              )}
                            >
                              {iconKey ? (
                                <CategoryIcon
                                  iconKey={iconKey}
                                  className="h-4 w-4 shrink-0"
                                  style={{ color: active ? "var(--primary-foreground)" : "var(--primary-ink, var(--primary))" }}
                                />
                              ) : (
                                <Tag
                                  className="h-4 w-4 shrink-0"
                                  style={{ color: active ? "var(--primary-foreground)" : "var(--primary-ink, var(--primary))" }}
                                />
                              )}
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    )}
                  </div>
                </div>

                {/* 4. Product Grid */}
                <div className="space-y-4">
                  {renderResultsBar()}
                  {!isNarrowing && (
                    <h3 style={{ color: "var(--muted-foreground)" }} className="text-xs font-bold uppercase tracking-widest text-left">
                      {activeCat === "all"
                        ? "Nuestros Productos"
                        : parseCategoryName(
                            store.categories.find((c) => c.id === activeCat)?.name ?? "",
                          ).label}
                    </h3>
                  )}
                  {(() => {
                    const gridProducts = resolveFeaturedGridProducts(filtered, {
                      activeCat,
                      isNarrowing,
                      hideCarouselAll: shortLayout.hideCarouselAll,
                      showCarousel: store.showFeatured !== false,
                    });
                    const gridShortMode = resolveShortGridMode({
                      isShortActive: shortLayout.isShortActive,
                      designId: spec.id,
                      gridCount: gridProducts.length,
                      isNarrowing,
                      hasGridAd: shouldShowGridAd(gridProducts.length, effectivePlan, isMockup),
                      hasFirstImage: productHasRealImage(gridProducts[0]),
                    });
                    const gridSingleClass =
                      gridShortMode === "single-full"
                        ? isMockup
                          ? "col-span-2 w-full"
                          : "col-span-full w-full max-w-[420px] mx-auto"
                        : "";

                    if (gridProducts.length === 0) {
                      if (isCategoryFetching || isPriceFetching || isLoadingMore || isServerSearching) {
                        return (
                          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
                            <Loader2 className="w-8 h-8 animate-spin text-primary opacity-80" />
                            <p className="text-xs text-muted-foreground font-medium">
                              Cargando productos...
                            </p>
                          </div>
                        );
                      }
                      return renderNoResults();
                    }

                    return (
                      <div
                        className={cn(
                          "grid gap-4",
                          isMockup
                            ? "grid-cols-2"
                            : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4",
                        )}
                      >
                        {gridProducts.map((p, index) => {
                          const showAd = shouldShowGridAd(gridProducts.length, effectivePlan, isMockup);
                          const isAdPos = index === 4;
                          const isLastNoAd =
                            index === gridProducts.length - 1 && gridProducts.length === 4;
                          const isShortSingleHoriz =
                            gridShortMode === "single-horizontal" && index === 0;
                          const isShortLastHoriz =
                            gridShortMode === "last-horizontal" &&
                            index === gridProducts.length - 1;
                          if (isShortSingleHoriz) {
                            return (
                              <ShortCatalogHorizontalCard
                                key={p.id}
                                product={p}
                                store={store}
                                variant="bite"
                                photoAspect={photoAspect}
                                fallbackRatio="1/1"
                                formatPrice={formatPrice}
                                onOpen={() => setViewingProduct(p)}
                                onConsult={() => consultProduct(p.name)}
                                onAddToCart={(e) => {
                                  if (handleAddToCart(p, e)) setCartOpen(true);
                                }}
                                cardRounded="1.5rem"
                                cardBorder
                                cardShadow="shadow-lg"
                                className={shortHorizontalSingleClass}
                                isNoImageSingle
                              />
                            );
                          }

                          return (
                            <React.Fragment key={p.id}>
                              {isShortLastHoriz && (
                                <ShortCatalogHorizontalCard
                                  product={p}
                                  store={store}
                                  variant="bite"
                                  photoAspect={photoAspect}
                                  fallbackRatio="1/1"
                                  formatPrice={formatPrice}
                                  onOpen={() => setViewingProduct(p)}
                                  onConsult={() => consultProduct(p.name)}
                                  onAddToCart={(e) => {
                                    if (handleAddToCart(p, e)) setCartOpen(true);
                                  }}
                                  cardRounded="1.5rem"
                                  cardBorder
                                  cardShadow="shadow-lg"
                                  className={shortHorizontalLastClass}
                                />
                              )}
                              {isShortLastHoriz && isMockup ? null : (
                              <article
                                key={p.id}
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--card-foreground)",
                                }}
                                className={cn(
                                  "product-card-contain overflow-hidden flex flex-col justify-between cursor-pointer transition-all duration-300 group border rounded-3xl hover:scale-[1.02] shadow-lg text-left",
                                  gridSingleClass,
                                  isShortLastHoriz && shortDesktopFallbackClass,
                                )}
                                onClick={() => setViewingProduct(p)}
                              >
                                <div>
                                  {/* 1:1 image */}
                                  <div
                                    style={{
                                      backgroundColor: "var(--muted)",
                                      borderColor: "var(--border)",
                                      aspectRatio: photoAspect?.ratio || "1/1",
                                    }}
                                    className={cn(
                                      "relative overflow-hidden rounded-2xl m-2 border",
                                      !photoAspect && "aspect-square"
                                    )}
                                  >
                                    <img
                                      src={getOptimizedImageUrl(
                                        getCardImageUrl(p.image, p.cardImageExt) ||
                                          NO_IMAGE_PLACEHOLDER,
                                        400,
                                      )}
                                      alt={p.name}
                                      className={cn(
                                        "absolute inset-0 h-full w-full group-hover:scale-105 transition-transform duration-500",
                                        photoAspect?.contain ? "object-contain p-2" : "object-cover"
                                      )}
                                      loading={index < 2 ? "eager" : "lazy"}
                                      fetchPriority={!hasActiveHeroBanner && index === 0 ? "high" : "auto"}
                                      decoding="async"
                                      onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                                    />
                                    {p.isOnSale && (
                                      <span className="absolute top-2 left-2 bg-red-600 text-white text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shadow-lg z-10">
                                        {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)}
                                      </span>
                                    )}
                                    
                                  </div>
                                  {/* Info */}
                                  <div className="p-3 pt-1 space-y-1 text-left">
                                    <h4 style={{ color: "var(--card-foreground)" }} className="font-extrabold text-sm group-hover:text-[var(--primary)] transition-colors line-clamp-2 leading-5 min-h-10">
                                      {p.name}
                                    </h4>
                                    {cleanDescription(p.description) && (
                                      <p style={{ color: "var(--muted-foreground)" }} className="text-[11px] line-clamp-2 leading-4 min-h-8">
                                        {cleanDescription(p.description)}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {/* Price & Action */}
                                <div className="px-3.5 pb-4 pt-0 flex items-center justify-between mt-auto">
                                  <div className="flex flex-col text-left">
                                    <span
                                      className={cn(
                                        "text-sm font-black text-[var(--primary)]",
                                        shortCatalogEnabled && "whitespace-nowrap",
                                      )}
                                      style={{ color: "var(--price-color, var(--primary))" }}
                                    >
                                      {formatPrice(p.price)}
                                    </span>
                                    {p.isOnSale &&
                                      p.originalPrice &&
                                      p.price &&
                                      p.originalPrice > p.price && (
                                        <span style={{ color: "var(--muted-foreground)" }} className="text-[10px] line-through -mt-1">
                                          {formatPrice(p.originalPrice)}
                                        </span>
                                      )}
                                    <WholesaleHint product={p} store={store} className="mt-0.5" />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      if (handleAddToCart(p, e)) setCartOpen(true);
                                    }}
                                    style={{
                                      backgroundColor: "var(--card)",
                                      borderColor: "var(--wa-outline-color, var(--primary))",
                                      color: "var(--wa-outline-color, var(--primary))",
                                    }}
                                    className="h-8 px-3 rounded-xl border hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] transition-all duration-300 flex items-center justify-center gap-1 text-[10px] font-black tracking-wider uppercase shadow-xs hover:shadow-[0_0_12px_var(--primary)]/30 active:scale-95 font-sans"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                    Añadir
                                  </button>
                                </div>
                              </article>
                              )}
                              {showAd && (isAdPos || isLastNoAd) && (
                                <DiziNativeAdCard
                                  layout="bite"
                                  primaryColor={primaryColor}
                                  slug={store.slug}
                                  cardRounded={cfg.cardRounded}
                                  imgRounded={cfg.imgRounded}
                                  cardShadow={cfg.cardShadow}
                                  cardBorder={cfg.cardBorder}
                                  photoAspect={photoAspect}
                                />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : cfg.layout === "nature" ? (
              (() => {
                const nicheTags = getNicheTaglines(store.niche);
                return (
                  /* ── NATURE PREMIUM BOTANICAL LAYOUT ── */
                  <div className={cn("space-y-8 select-none relative pb-28 sm:pb-16", finalTypographyClass)}>
                    {/* Elegant botanical watermarks in background */}
                    <div
                      className="absolute top-[8%] -left-8 w-24 h-24 opacity-[0.06] pointer-events-none select-none z-0"
                      style={{ color: "var(--primary-ink, var(--primary))" }}
                    >
                      <svg
                        viewBox="0 0 100 100"
                        fill="currentColor"
                        className="w-full h-full rotate-[15deg]"
                      >
                        <path d="M50 0C52 20 70 38 100 50C70 62 52 80 50 100C48 80 30 62 0 50C30 38 48 20 50 0Z" />
                      </svg>
                    </div>
                    <div
                      className="absolute top-[48%] -right-12 w-32 h-32 opacity-[0.06] pointer-events-none select-none z-0"
                      style={{ color: "var(--primary-ink, var(--primary))" }}
                    >
                      <svg
                        viewBox="0 0 100 100"
                        fill="currentColor"
                        className="w-full h-full -rotate-45"
                      >
                        <path d="M50 0C52 20 70 38 100 50C70 62 52 80 50 100C48 80 30 62 0 50C30 38 48 20 50 0Z" />
                      </svg>
                    </div>

                    {/* 1. Fluid Nature Banner */}
                    {!isNarrowing && (() => {
                      if (shouldShowBrandCover(store)) {
                        return (
                          <div className="relative w-full z-10">
                            <BrandCover
                            store={store}
                            model="nature"
                            isDark={effectiveIsDark}
                            size={shortLayout.useLargeBrandCover ? "large" : "default"}
                          />
                          </div>
                        );
                      }
                      const banners = activeBanners;
                      return (
                        <div className="relative w-full z-10">
                          {/* Image container: taller and curves in dynamically */}
                          <div
                            style={{
                              borderColor: "var(--border)",
                              background:
                                "linear-gradient(135deg, color-mix(in srgb, var(--primary) 8%, var(--card)) 0%, color-mix(in srgb, var(--primary) 2%, var(--card)) 100%)",
                            }}
                            className="relative w-full aspect-[16/7] sm:aspect-[21/7] max-h-[360px] overflow-hidden rounded-[2.5rem_2.5rem_3.5rem_3.5rem] border shadow-md"
                          >
                            {banners.length > 0 ? (
                              <>
                                {/* Slides */}
                                <div className="w-full h-full relative">
                                  {banners.map((slide, idx) => (
                                    <div
                                      key={idx}
                                      style={{ backgroundColor: "var(--background)" }}
                                      className={cn(
                                        "absolute inset-0 w-full h-full transition-all duration-1000 ease-in-out transform",
                                        idx === currentBannerIndex
                                          ? "opacity-100 scale-100 z-10"
                                          : "opacity-0 scale-105 z-0 pointer-events-none",
                                      )}
                                    >
                                      <img
                                        src={getOptimizedImageUrl(slide, 1200)}
                                        alt={`${store.bannerTitle || store.name} ${idx + 1}`}
                                  loading={idx === 0 ? "eager" : "lazy"}
                                  fetchPriority={idx === 0 ? "high" : "auto"}
                                  decoding="async"
                                  className="w-full h-full object-cover relative z-10"
                                />
                                      <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent z-20" />
                                    </div>
                                  ))}
                                </div>

                                {/* Arrows */}
                                {banners.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setCurrentBannerIndex(
                                          (prev) => (prev - 1 + banners.length) % banners.length,
                                        );
                                      }}
                                      style={{ color: "var(--primary-ink, var(--primary))" }}
                                      className="absolute left-4 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-white/80 flex items-center justify-center hover:bg-white transition-all shadow-md z-20 cursor-pointer"
                                    >
                                      <ChevronLeft className="h-5 w-5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setCurrentBannerIndex(
                                          (prev) => (prev + 1) % banners.length,
                                        );
                                      }}
                                      style={{ color: "var(--primary-ink, var(--primary))" }}
                                      className="absolute right-4 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-white/80 flex items-center justify-center hover:bg-white transition-all shadow-md z-20 cursor-pointer"
                                    >
                                      <ChevronRight className="h-5 w-5" />
                                    </button>
                                  </>
                                )}

                                {/* Indicator dots */}
                                {banners.length > 1 && (
                                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 z-20 bg-stone-900/30 backdrop-blur-xs px-2.5 py-1.5 rounded-full">
                                    {banners.map((_, idx) => (
                                      <button
                                        key={idx}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setCurrentBannerIndex(idx);
                                        }}
                                        className={cn(
                                          "h-1.5 rounded-full transition-all duration-300",
                                          idx === currentBannerIndex
                                            ? "w-4 bg-white"
                                            : "w-1.5 bg-white/50 hover:bg-white/80",
                                        )}
                                      />
                                    ))}
                                  </div>
                                )}
                              </>
                            ) : (
                              /* Elegant nature placeholder banner */
                              <div className="w-full h-full relative">
                                {/* Elegant background colors with organic circles */}
                                <div
                                  style={{
                                    background:
                                      "linear-gradient(135deg, color-mix(in srgb, var(--primary) 8%, var(--background)) 0%, var(--background) 100%)",
                                  }}
                                  className="absolute inset-0 opacity-80"
                                />
                                <div
                                  style={{ color: "var(--primary)", opacity: 0.1 }}
                                  className="absolute right-2 bottom-0 top-0 w-1/2 pointer-events-none flex items-center justify-center"
                                >
                                  <svg
                                    viewBox="0 0 100 100"
                                    fill="currentColor"
                                    className="w-40 h-40"
                                  >
                                    <path d="M50 0C55 25 80 45 100 50C80 55 55 80 50 100C45 80 20 55 0 50C20 45 45 25 50 0Z" />
                                  </svg>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Overlapping editorial card details */}
                          {(() => {
                            if (shouldShowBrandCover(store)) return null;
                            if (isTiendaEstiloAnterior) {
                              const finalTagline = store.bannerTagline || nicheTags.tagline;
                              const finalBottomTag = store.bannerBottomTag || nicheTags.bottomTag;
                              const finalTitle = store.bannerTitle || "Abraza la pureza de la naturaleza";

                              return (
                                <div
                                  style={{
                                    backgroundColor:
                                      "color-mix(in srgb, var(--card) 95%, transparent)",
                                    borderColor: "var(--border)",
                                  }}
                                  className="relative -mt-14 mx-4 z-20 backdrop-blur-md border rounded-[2rem] p-5 sm:p-6 shadow-md text-left flex flex-col justify-between"
                                >
                                  <div className="space-y-1.5">
                                    <span
                                      style={{ color: "var(--muted-foreground)" }}
                                      className="text-[9px] sm:text-[10px] font-bold tracking-widest uppercase font-sans"
                                    >
                                      {finalTagline}
                                    </span>
                                    <h2
                                      style={{ color: "var(--foreground)" }}
                                      className="text-xl sm:text-2xl font-serif font-normal leading-snug"
                                    >
                                      {finalTitle}
                                    </h2>
                                    {store.bioDescription && (
                                      <p style={{ color: "var(--muted-foreground)" }} className="text-xs line-clamp-2 leading-relaxed">
                                        {store.bioDescription}
                                      </p>
                                    )}
                                  </div>
                                  <div className="pt-3 flex gap-2 items-center justify-between">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        document
                                          .getElementById("nature-coleccion")
                                          ?.scrollIntoView({ behavior: "smooth" });
                                      }}
                                      style={{
                                        backgroundColor: "var(--primary)",
                                        color: "var(--primary-foreground)",
                                      }}
                                      className="inline-block text-[9px] font-bold uppercase tracking-widest px-4 py-2 rounded-full shadow-sm hover:scale-[1.02] active:scale-[0.98] transition font-sans cursor-pointer"
                                    >
                                      {nicheTags.buttonText}
                                    </button>
                                    {/* Decorative small organic element */}
                                    <span style={{ color: "var(--muted-foreground)" }} className="text-xs italic flex items-center gap-1.5 font-serif">
                                      <Leaf
                                        style={{
                                          color:
                                            "color-mix(in srgb, var(--primary) 60%, transparent)",
                                        }}
                                        className="h-3.5 w-3.5"
                                      />{" "}
                                      {finalBottomTag}
                                    </span>
                                  </div>
                                </div>
                              );
                            }

                            // Reglas N3a para tiendas nuevas / otras
                            const showNatureTagline = spec.textosPortada.includes("subtitulo") && Boolean(store.bannerTagline);
                            const showNatureTitle = spec.textosPortada.includes("titulo") && Boolean(store.bannerTitle || store.name);
                            const showNatureDesc = Boolean(store.bioDescription);
                            const hasNatureCardContent = showNatureTagline || showNatureTitle || showNatureDesc;

                            if (!hasNatureCardContent) return null;

                            return (
                              <div
                                style={{
                                  backgroundColor:
                                    "color-mix(in srgb, var(--card) 95%, transparent)",
                                  borderColor: "var(--border)",
                                }}
                                className="relative -mt-14 mx-4 z-20 backdrop-blur-md border rounded-[2rem] p-5 sm:p-6 shadow-md text-left flex flex-col justify-between"
                              >
                                <div className="space-y-1.5">
                                  {showNatureTagline && (
                                    <span
                                      style={{ color: "var(--muted-foreground)" }}
                                      className="text-[9px] sm:text-[10px] font-bold tracking-widest uppercase font-sans"
                                    >
                                      {store.bannerTagline}
                                    </span>
                                  )}
                                  {showNatureTitle && (
                                    <h2
                                      style={{ color: "var(--foreground)" }}
                                      className="text-xl sm:text-2xl font-serif font-normal leading-snug"
                                    >
                                      {store.bannerTitle || store.name}
                                    </h2>
                                  )}
                                  {showNatureDesc && (
                                    <p style={{ color: "var(--muted-foreground)" }} className="text-xs line-clamp-2 leading-relaxed">
                                      {store.bioDescription}
                                    </p>
                                  )}
                                </div>
                                <div className="pt-3 flex gap-2 items-center justify-between">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      document
                                        .getElementById("nature-coleccion")
                                        ?.scrollIntoView({ behavior: "smooth" });
                                    }}
                                    style={{
                                      backgroundColor: "var(--primary)",
                                      color: "var(--primary-foreground)",
                                    }}
                                    className="inline-block text-[9px] font-bold uppercase tracking-widest px-4 py-2 rounded-full shadow-sm hover:scale-[1.02] active:scale-[0.98] transition font-sans cursor-pointer"
                                  >
                                    Ver Catálogo
                                  </button>
                                  {/* Decorative small organic element */}
                                  {spec.textosPortada.includes("etiqueta") && store.bannerBottomTag && (
                                    <span style={{ color: "var(--muted-foreground)" }} className="text-xs italic flex items-center gap-1.5 font-serif">
                                      <Leaf
                                        style={{
                                          color:
                                            "color-mix(in srgb, var(--primary) 60%, transparent)",
                                        }}
                                        className="h-3.5 w-3.5"
                                      />{" "}
                                      {store.bannerBottomTag}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })()}

                    {/* 2. Spotlight Carousel (Featured Products) */}
                    {!isNarrowing && (() => {
                      if (!spec.destacados || store.showFeatured === false) return null;
                      if (shortLayout.hideCarouselAll) return null;
                      if (activeCat !== "all" || query.trim() !== "") return null;

                      let isFallback = false;
                      let isSaleOnly = false;
                      let featuredProducts = productsWithImages.filter(
                        (p) =>
                          p.description?.includes("#destacado") || p.name?.includes("#destacado"),
                      );
                      if (featuredProducts.length === 0) {
                        featuredProducts = productsWithImages.filter((p) => p.isOnSale);
                        isSaleOnly = featuredProducts.length > 0;
                        isFallback = true;
                      }
                      if (featuredProducts.length === 0 && !shortLayout.hideCarouselFallback) {
                        featuredProducts = productsWithImages.slice(0, 4);
                        isFallback = true;
                      }
                      if (featuredProducts.length === 0) return null;

                      return (
                        <div data-carousel className="space-y-4 relative z-10">
                          <div
                            style={{ borderColor: "var(--primary)" }}
                            className="flex items-center justify-between border-l-2 pl-3 transition-colors duration-300"
                          >
                            <h3
                              style={{ color: "var(--foreground)" }}
                              className="text-sm font-serif font-normal tracking-wider flex items-center gap-2 uppercase"
                            >
                              <Flower
                                style={{ color: "var(--primary-ink, var(--primary))" }}
                                className="h-4 w-4 animate-pulse"
                              />
                              {isSaleOnly
                                ? store.niche === "floreria"
                                  ? "Ofertas Ecológicas"
                                  : "Ofertas Especiales"
                                : isFallback
                                  ? "Recomendaciones"
                                  : (isTiendaEstiloAnterior ? nicheTags.featuredTitle : "Productos Destacados")}
                            </h3>
                            {featuredProducts.length > 1 && (
                              <>
                                <span style={{ color: "var(--muted-foreground)" }} className="text-[9px] font-bold uppercase tracking-widest animate-pulse font-sans md:hidden">
                                  Desliza →
                                </span>
                                <div className="hidden md:flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-label="Anterior"
                                    onClick={(e) => {
                                      const s = (
                                        e.currentTarget.closest(
                                          "[data-carousel]",
                                        ) as HTMLElement | null
                                      )?.querySelector(
                                        "[data-carousel-scroll]",
                                      ) as HTMLElement | null;
                                      s?.scrollBy({ left: -320, behavior: "smooth" });
                                    }}
                                    style={{
                                      backgroundColor: "var(--card)",
                                      borderColor: "var(--border)",
                                      color: "var(--foreground)",
                                    }}
                                    className="h-8 w-8 rounded-full border hover:text-[var(--primary)] hover:border-[var(--primary)] flex items-center justify-center transition shadow-xs active:scale-95"
                                  >
                                    <ChevronLeft className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label="Siguiente"
                                    onClick={(e) => {
                                      const s = (
                                        e.currentTarget.closest(
                                          "[data-carousel]",
                                        ) as HTMLElement | null
                                      )?.querySelector(
                                        "[data-carousel-scroll]",
                                      ) as HTMLElement | null;
                                      s?.scrollBy({ left: 320, behavior: "smooth" });
                                    }}
                                    style={{
                                      backgroundColor: "var(--card)",
                                      borderColor: "var(--border)",
                                      color: "var(--foreground)",
                                    }}
                                    className="h-8 w-8 rounded-full border hover:text-[var(--primary)] hover:border-[var(--primary)] flex items-center justify-center transition shadow-xs active:scale-95"
                                  >
                                    <ChevronRight className="h-4 w-4" />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>

                          {/* Horizontal Scroll of Featured Products */}
                          <div
                            data-carousel-scroll
                            className="overflow-x-auto scrollbar-none -mx-4 py-4 sm:-mx-4 sm:py-4"
                            onScroll={(e) => {
                              const el = e.currentTarget;
                              if (
                                featuredRenderLimit < featuredProducts.length &&
                                el.scrollLeft + el.clientWidth >= el.scrollWidth - 260
                              ) {
                                setFeaturedRenderLimit((prev) => Math.min(featuredProducts.length, prev + 4));
                              }
                            }}
                          >
                            <div className="flex gap-5 px-4 snap-x snap-mandatory w-max min-w-full">
                              {featuredProducts.slice(0, featuredRenderLimit).map((p, idx) => (
                                <div
                                  key={p.id}
                                  onClick={() => setViewingProduct(p)}
                                  style={{
                                    borderColor: "var(--border)",
                                    backgroundColor: "var(--card)",
                                  }}
                                  className="w-[210px] sm:w-[260px] lg:w-[290px] shrink-0 snap-start p-3 transition-all duration-300 hover:scale-[1.02] hover:-translate-y-0.5 flex flex-col justify-between cursor-pointer group relative rounded-[2.5rem] border hover:shadow-lg hover:shadow-stone-200/50 shadow-sm"
                                >
                                  <div className="space-y-3">
                                    {/* Curved nature image card */}
                                    <div
                                      style={{
                                        backgroundColor: "var(--muted)",
                                        borderColor:
                                          "color-mix(in srgb, var(--border) 40%, transparent)",
                                        aspectRatio: photoAspect?.ratio || "1/1",
                                      }}
                                      className={cn(
                                        "relative w-full overflow-hidden rounded-[2rem] border",
                                        !photoAspect && "aspect-square"
                                      )}
                                    >
                                      <img
                                        src={getOptimizedImageUrl(
                                          getCardImageUrl(p.image, p.cardImageExt) ||
                                          NO_IMAGE_PLACEHOLDER,
                                          400
                                        )}
                                        alt={p.name}
                                        className={cn(
                                          "w-full h-full group-hover:scale-105 transition-transform duration-700",
                                          photoAspect?.contain ? "object-contain p-2" : "object-cover"
                                        )}
                                        loading={idx < 2 ? "eager" : "lazy"}
                                        fetchPriority={!hasActiveHeroBanner && idx === 0 ? "high" : "auto"}
                                        decoding="async"
                                        onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                                      />
                                      <div
                                        style={{
                                          backgroundColor: "var(--primary)",
                                          color: "var(--primary-foreground)",
                                        }}
                                        className="absolute bottom-3 left-3 z-10 text-[9px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full shadow-md font-sans"
                                      >
                                        {p.isOnSale
                                          ? (store.showDiscountPct && getDiscount(p.price, p.originalPrice)
                                              ? `-${getDiscount(p.price, p.originalPrice)?.pct}%`
                                              : "Eco-Oferta")
                                          : isFallback
                                            ? "Eco-Sugerencia"
                                            : "Destacado"}
                                      </div>
                                    </div>
                                    {/* Info */}
                                    <div className="space-y-1 text-left px-1">
                                      {(() => {
                                        if (isTiendaEstiloAnterior) {
                                          return (
                                            <span
                                              style={{ color: "var(--muted-foreground)" }}
                                              className="text-[9px] font-bold uppercase tracking-wider font-sans block"
                                            >
                                              {nicheTags.productTagline}
                                            </span>
                                          );
                                        }
                                        const rawCatName = showCategoryBar
                                          ? store.categories?.find((c) => c.id === p.categoryId)?.name
                                          : null;
                                        const catName = rawCatName ? parseCategoryName(rawCatName).label : null;
                                        return catName ? (
                                          <span
                                            style={{ color: "var(--muted-foreground)" }}
                                            className="text-[9px] font-bold uppercase tracking-wider font-sans block truncate"
                                          >
                                            {catName}
                                          </span>
                                        ) : null;
                                      })()}
                                      <h4
                                        style={{ color: "var(--foreground)" }}
                                        className="font-serif font-normal text-sm group-hover:text-[var(--primary)] transition-colors line-clamp-2 leading-snug min-h-[2.5rem]"
                                      >
                                        {p.name}
                                      </h4>
                                      <p className="text-[11px] text-[var(--muted-foreground)] line-clamp-2 leading-4 min-h-8 font-sans">
                                        {cleanDescription(p.description)}
                                      </p>
                                    </div>
                                  </div>
                                  {/* Buy section */}
                                  <div
                                    style={{ borderColor: "var(--border)" }}
                                    className="flex items-center justify-between pt-3 mt-3 border-t px-1 gap-1"
                                  >
                                    <div className="text-left min-w-0">
                                      <span
                                        className="text-sm font-semibold font-sans text-[var(--primary)] whitespace-nowrap truncate block"
                                        style={autoContrastEnabled ? { color: "var(--price-color, var(--primary))" } : undefined}
                                      >
                                        {formatPrice(p.price)}
                                      </span>
                                      {p.isOnSale &&
                                        p.originalPrice &&
                                        p.price &&
                                        p.originalPrice > p.price && (
                                          <span className="text-[10px] text-stone-400 line-through block -mt-1 font-sans whitespace-nowrap truncate">
                                            {formatPrice(p.originalPrice)}
                                          </span>
                                        )}
                                      <WholesaleHint product={p} store={store} className="mt-0.5" />
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {/* Consult button */}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          consultProduct(p.name);
                                        }}
                                        className={cn(
                                          "h-7 w-7 rounded-full border transition-all duration-300 flex items-center justify-center shrink-0 active:scale-95 shadow-sm",
                                          autoContrastEnabled
                                            ? "hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)]"
                                            : "border-stone-200 bg-stone-50 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)]",
                                        )}
                                        style={
                                          autoContrastEnabled
                                            ? {
                                                backgroundColor: "var(--card)",
                                                borderColor: "var(--border)",
                                                color: "var(--primary-ink)",
                                              }
                                            : undefined
                                        }
                                        title="Consultar por WhatsApp"
                                      >
                                        <WhatsAppIcon className="h-3.5 w-3.5" />
                                      </button>
                                      {/* Add button */}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          if (handleAddToCart(p, e)) setCartOpen(true);
                                        }}
                                        className="h-7 px-3 rounded-full text-[var(--primary-foreground)] bg-[var(--primary)] hover:opacity-90 transition-all duration-300 flex items-center justify-center gap-0.5 text-[9px] font-bold uppercase tracking-wider active:scale-95 shadow-sm font-sans shrink-0"
                                      >
                                        <Plus className="h-3 w-3" />
                                        Añadir
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 3. Categories */}
                    <div
                      id="nature-coleccion"
                      className="space-y-6 font-sans relative z-10 scroll-mt-24"
                    >
                      {/* Category selector (Minimalist Editorial) */}
                      {(showCategoryBar || hasVisibleSaleProducts) && (
                      <div
                        style={{
                          borderColor: "color-mix(in srgb, var(--border) 50%, transparent)",
                        }}
                        className="space-y-3 border-b pb-2"
                      >
                        {showCategoryBar && (
                          <h3
                            style={{ color: "var(--muted-foreground)" }}
                            className="text-[10px] font-black uppercase tracking-[0.2em] text-left"
                          >
                            {getNicheCategoryTitle(store.niche)}
                          </h3>
                        )}

                        <div className="overflow-x-auto scrollbar-none -mx-4 pt-1 sm:-mx-4">
                          <div className="flex gap-4 px-4 w-max min-w-full">
                            <button
                              onClick={() => setActiveCat("all")}
                              style={{ color: activeCat === "all" ? "var(--primary-ink, var(--primary))" : "var(--muted-foreground)" }}
                              className={cn(
                                "flex items-center gap-1.5 px-1 py-2 transition-all duration-300 shrink-0 text-xs font-bold uppercase tracking-wider relative pb-2.5 select-none",
                                activeCat === "all" && "font-extrabold",
                              )}
                            >
                              <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                              <span>Ver Todo</span>
                              {activeCat === "all" && (
                                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--primary)] rounded-full animate-in fade-in zoom-in duration-300" />
                              )}
                            </button>

                            {hasVisibleSaleProducts && (
                              <button
                                onClick={() => setActiveCat("sale")}
                                style={{ color: activeCat === "sale" ? "var(--primary-ink, var(--primary))" : "var(--muted-foreground)" }}
                                className={cn(
                                  "flex items-center gap-1.5 px-1 py-2 transition-all duration-300 shrink-0 text-xs font-bold uppercase tracking-wider relative pb-2.5 select-none",
                                  activeCat === "sale" && "font-extrabold",
                                )}
                              >
                                <Flame className="h-3.5 w-3.5 shrink-0 text-red-500" />
                                <span>Eco-Ofertas</span>
                                {activeCat === "sale" && (
                                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--primary)] rounded-full animate-in fade-in zoom-in duration-300" />
                                )}
                              </button>
                            )}

                            {showCategoryBar && visibleCategories.map((c) => {
                              const { label, iconKey } = parseCategoryName(c.name, c.icon);
                              const active = activeCat === c.id;
                              return (
                                <button
                                  key={c.id}
                                  onClick={() => setActiveCat(c.id)}
                                  className={cn(
                                    "flex items-center gap-1.5 px-1 py-2 transition-all duration-300 shrink-0 text-xs font-bold uppercase tracking-wider relative pb-2.5 select-none",
                                    active
                                      ? "text-[var(--primary)] font-extrabold"
                                      : autoContrastEnabled
                                        ? "hover:opacity-80"
                                        : "text-stone-400 hover:text-stone-700",
                                  )}
                                  style={
                                    autoContrastEnabled
                                      ? { color: active ? "var(--primary-ink)" : "var(--muted-foreground)" }
                                      : undefined
                                  }
                                >
                                  {iconKey ? (
                                    <CategoryIcon
                                      iconKey={iconKey}
                                      className="h-3.5 w-3.5 shrink-0"
                                    />
                                  ) : (
                                    <Utensils className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span>{label}</span>
                                  {active && (
                                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--primary)] rounded-full animate-in fade-in zoom-in duration-300" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                      )}
                    </div>

                    {/* 4. Product Grid */}
                    <div className="space-y-4 relative z-10">
                      {renderResultsBar()}
                      {!isNarrowing && (
                        <h3
                          style={{ color: "var(--muted-foreground)" }}
                          className="text-xs font-bold uppercase tracking-widest text-left"
                        >
                          {activeCat === "all"
                            ? "Nuestros Productos"
                            : parseCategoryName(
                                store.categories.find((c) => c.id === activeCat)?.name ?? "",
                              ).label}
                        </h3>
                      )}
                      {(() => {
                        const gridProducts = resolveFeaturedGridProducts(filtered, {
                          activeCat,
                          isNarrowing,
                          hideCarouselAll: shortLayout.hideCarouselAll,
                          showCarousel: store.showFeatured !== false,
                        });
                        const gridShortMode = resolveShortGridMode({
                          isShortActive: shortLayout.isShortActive,
                          designId: spec.id,
                          gridCount: gridProducts.length,
                          isNarrowing,
                          hasGridAd: shouldShowGridAd(gridProducts.length, effectivePlan, isMockup),
                          hasFirstImage: productHasRealImage(gridProducts[0]),
                        });
                        const gridSingleClass =
                          gridShortMode === "single-full"
                            ? isMockup
                              ? "col-span-2 w-full"
                              : "col-span-full w-full max-w-[420px] mx-auto"
                            : "";

                        if (gridProducts.length === 0) {
                          if (isCategoryFetching || isPriceFetching || isLoadingMore || isServerSearching) {
                            return (
                              <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
                                <Loader2 className="w-8 h-8 animate-spin text-primary opacity-80" />
                                <p className="text-xs text-stone-400 font-medium">
                                  Cargando productos botánicos...
                                </p>
                              </div>
                            );
                          }
                          return renderNoResults();
                        }

                        return (
                          <div
                            className={cn(
                              "grid gap-4",
                              isMockup
                                ? "grid-cols-2"
                                : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4",
                            )}
                          >
                            {gridProducts.map((p, idx) => {
                              const isEven = idx % 2 === 0;
                              const showAd = shouldShowGridAd(gridProducts.length, effectivePlan, isMockup);
                              const isAdPos = idx === 4;
                              const isLastNoAd =
                                idx === gridProducts.length - 1 && gridProducts.length === 4;
                              const isShortSingleHoriz =
                                gridShortMode === "single-horizontal" && idx === 0;
                              const isShortLastHoriz =
                                gridShortMode === "last-horizontal" &&
                                idx === gridProducts.length - 1;
                              if (isShortSingleHoriz) {
                                return (
                                  <ShortCatalogHorizontalCard
                                    key={p.id}
                                    product={p}
                                    store={store}
                                    variant="nature"
                                    photoAspect={photoAspect}
                                    fallbackRatio="1/1"
                                    formatPrice={formatPrice}
                                    onOpen={() => setViewingProduct(p)}
                                    onConsult={() => consultProduct(p.name)}
                                    onAddToCart={(e) => {
                                      if (handleAddToCart(p, e)) setCartOpen(true);
                                    }}
                                    cardBorder
                                    cardShadow="shadow-xs"
                                    className={shortHorizontalSingleClass}
                                    isNoImageSingle
                                  />
                                );
                              }

                              return (
                                <React.Fragment key={p.id}>
                                  {isShortLastHoriz && (
                                    <ShortCatalogHorizontalCard
                                      product={p}
                                      store={store}
                                      variant="nature"
                                      photoAspect={photoAspect}
                                      fallbackRatio="1/1"
                                      formatPrice={formatPrice}
                                      onOpen={() => setViewingProduct(p)}
                                      onConsult={() => consultProduct(p.name)}
                                      onAddToCart={(e) => {
                                        if (handleAddToCart(p, e)) setCartOpen(true);
                                      }}
                                      cardBorder
                                      cardShadow="shadow-xs"
                                      className={shortHorizontalLastClass}
                                    />
                                  )}
                                  {isShortLastHoriz && isMockup ? null : (
                                  <article
                                    key={p.id}
                                    style={{
                                      borderColor: "var(--border)",
                                      boxShadow:
                                        "0 8px 24px -8px color-mix(in srgb, var(--primary) 8%, transparent)",
                                    }}
                                    className={cn(
                                      "product-card-contain overflow-hidden flex flex-col justify-between cursor-pointer transition-all duration-500 group border bg-[var(--card)] hover:shadow-lg shadow-xs select-none text-left",
                                      gridSingleClass,
                                      isShortLastHoriz && shortDesktopFallbackClass,
                                      isEven
                                        ? "rounded-[3rem_1rem_3rem_1rem] hover:rotate-1"
                                        : "rounded-[1rem_3rem_1rem_3rem] hover:-rotate-1",
                                    )}
                                    onClick={() => setViewingProduct(p)}
                                  >
                                    <div>
                                      {/* framed image with margins - leaf shapes alternating */}
                                      <div
                                        style={{
                                          backgroundColor: "var(--muted)",
                                          borderColor:
                                            "color-mix(in srgb, var(--border) 30%, transparent)",
                                          aspectRatio: photoAspect?.ratio || "1/1",
                                        }}
                                        className={cn(
                                          "relative overflow-hidden m-2.5 border transition-all duration-500",
                                          !photoAspect && "aspect-square",
                                          isEven
                                            ? "rounded-[2.5rem_0.75rem_2.5rem_0.75rem] group-hover:rounded-[2.25rem_1rem_2.25rem_1rem]"
                                            : "rounded-[0.75rem_2.5rem_0.75rem_2.5rem] group-hover:rounded-[1rem_2.25rem_1rem_2.25rem]",
                                        )}
                                      >
                                        <img
                                          src={getOptimizedImageUrl(
                                            getCardImageUrl(p.image, p.cardImageExt) ||
                                            NO_IMAGE_PLACEHOLDER,
                                            400
                                          )}
                                          alt={p.name}
                                          className={cn(
                                            "absolute inset-0 h-full w-full group-hover:scale-105 transition-transform duration-700",
                                            photoAspect?.contain ? "object-contain p-2" : "object-cover"
                                          )}
                                          loading={idx < 2 ? "eager" : "lazy"}
                                          fetchPriority={!hasActiveHeroBanner && idx === 0 ? "high" : "auto"}
                                          decoding="async"
                                          onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                                        />
                                        {p.isOnSale && (
                                          <span
                                            style={{
                                              backgroundColor: "var(--primary)",
                                              color: "var(--primary-foreground)",
                                            }}
                                            className="absolute top-3 right-3 text-[8px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full shadow-md z-10 font-sans"
                                          >
                                            {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)}
                                          </span>
                                        )}
                                      </div>
                                      {/* Info */}
                                      <div className="p-3.5 pt-1 space-y-1 text-left">
                                        {(() => {
                                          if (isTiendaEstiloAnterior) {
                                            return (
                                              <span
                                                style={{ color: "var(--muted-foreground)" }}
                                                className="text-[8px] font-black uppercase tracking-widest block font-sans"
                                              >
                                                {nicheTags.productTag}
                                              </span>
                                            );
                                          }
                                          const rawCatName = showCategoryBar
                                            ? store.categories?.find((c) => c.id === p.categoryId)?.name
                                            : null;
                                          const catName = rawCatName ? parseCategoryName(rawCatName).label : null;
                                          return catName ? (
                                            <span
                                              style={{ color: "var(--muted-foreground)" }}
                                              className="text-[8px] font-black uppercase tracking-widest block font-sans truncate"
                                            >
                                              {catName}
                                            </span>
                                          ) : null;
                                        })()}
                                        <h4
                                          style={{ color: "var(--foreground)" }}
                                          className="font-serif font-normal text-sm group-hover:text-[var(--primary)] transition-colors line-clamp-1"
                                        >
                                          {p.name}
                                        </h4>
                                        {cleanDescription(p.description) && (
                                          <p style={{ color: "var(--muted-foreground)" }} className="text-[11px] line-clamp-2 h-7 leading-normal font-sans">
                                            {cleanDescription(p.description)}
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    {/* Price & Actions */}
                                    <div className="px-3.5 pb-4 pt-0 mt-auto">
                                      {/* Price row */}
                                      <div className="flex flex-col text-left px-0.5 mb-2">
                                        <span
                                          className="text-sm font-semibold text-[var(--primary)] font-sans"
                                          style={{ color: "var(--price-color, var(--primary))" }}
                                        >
                                          {formatPrice(p.price)}
                                        </span>
                                        {p.isOnSale &&
                                          p.originalPrice &&
                                          p.price &&
                                          p.originalPrice > p.price && (
                                            <span
                                              style={{ color: "var(--muted-foreground)" }}
                                              className="text-[10px] line-through -mt-1 font-sans"
                                            >
                                              {formatPrice(p.originalPrice)}
                                            </span>
                                          )}
                                        <WholesaleHint product={p} store={store} className="mt-0.5" />
                                      </div>
                                      {/* Buttons row */}
                                      <div className="flex items-center gap-1.5">
                                        {/* Consult */}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            consultProduct(p.name);
                                          }}
                                          className={cn(
                                            "h-7.5 w-7.5 rounded-full border transition-all duration-300 flex items-center justify-center shrink-0 active:scale-95 shadow-sm",
                                            autoContrastEnabled
                                              ? "hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)]"
                                              : "border-stone-200 bg-stone-50 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)]",
                                          )}
                                          style={
                                            autoContrastEnabled
                                              ? {
                                                  backgroundColor: "var(--card)",
                                                  borderColor: "var(--border)",
                                                  color: "var(--primary-ink)",
                                                }
                                              : shortCatalogEnabled
                                                ? { color: "var(--wa-outline-color, var(--primary))" }
                                                : undefined
                                          }
                                          title="Consultar por WhatsApp"
                                        >
                                          <WhatsAppIcon className="h-3.5 w-3.5" />
                                        </button>
                                        {/* Add */}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            if (handleAddToCart(p, e)) setCartOpen(true);
                                          }}
                                          className="flex-1 h-7.5 px-3 rounded-full text-[var(--primary-foreground)] bg-[var(--primary)] hover:opacity-90 transition-all duration-300 flex items-center justify-center gap-0.5 text-[9px] font-bold tracking-wider uppercase active:scale-95 shadow-sm font-sans"
                                        >
                                          <Plus className="h-3 w-3" />
                                          Añadir
                                        </button>
                                      </div>
                                    </div>
                                  </article>
                                  )}
                                  {showAd && (isAdPos || isLastNoAd) && (
                                    <DiziNativeAdCard
                                      layout="nature"
                                      primaryColor={primaryColor}
                                      slug={store.slug}
                                      cardRounded={cfg.cardRounded}
                                      imgRounded={cfg.imgRounded}
                                      cardShadow={cfg.cardShadow}
                                      cardBorder={cfg.cardBorder}
                                    />
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })()
            ) : cfg.layout === "bloom" ? (
              /* ── BLOOM PREMIUM FLORIST LAYOUT ── */
              <div className={cn("space-y-8 select-none relative pb-28 sm:pb-16", finalTypographyClass)}>
                {store.niche === "floreria" && (
                  <>
                    {/* Elegant floating leafy watermarks in background */}
                    <div
                      className="absolute top-[12%] -left-12 w-28 h-28 opacity-[0.04] pointer-events-none select-none z-0 hidden md:block"
                      style={{ color: "var(--primary-ink, var(--primary))" }}
                    >
                      <svg
                        viewBox="0 0 100 100"
                        fill="currentColor"
                        className="w-full h-full rotate-45"
                      >
                        <path d="M50 0C52 20 70 38 100 50C70 62 52 80 50 100C48 80 30 62 0 50C30 38 48 20 50 0Z" />
                      </svg>
                    </div>
                    <div
                      className="absolute top-[52%] -right-16 w-36 h-36 opacity-[0.04] pointer-events-none select-none z-0 hidden md:block"
                      style={{ color: "var(--primary-ink, var(--primary))" }}
                    >
                      <svg
                        viewBox="0 0 100 100"
                        fill="currentColor"
                        className="w-full h-full -rotate-12"
                      >
                        <path d="M50 0C52 20 70 38 100 50C70 62 52 80 50 100C48 80 30 62 0 50C30 38 48 20 50 0Z" />
                      </svg>
                    </div>
                  </>
                )}

                {/* 1. Cover Banner Carousel */}
                {!isNarrowing && (() => {
                  if (shouldShowBrandCover(store)) {
                    return (
                      <div className="w-full">
                        <BrandCover
                          store={store}
                          model="bloom"
                          isDark={effectiveIsDark}
                          size={shortLayout.useLargeBrandCover ? "large" : "default"}
                        />
                      </div>
                    );
                  }
                  const banners = activeBanners;
                  const bStyle = resolveEffectiveBloomBannerStyle({
                    niche: store.niche,
                    bannerStyle: store.bannerStyle,
                    isTiendaEstiloAnterior,
                    fixedCorteBanner: spec.estiloFijo?.corteBanner,
                  });
                  const showBloomTitle = spec.textosPortada.includes("titulo") && Boolean(store.bannerTitle);
                  const showBloomTagline = spec.textosPortada.includes("subtitulo") && Boolean(store.bannerTagline);
                  const showBloomBottomTag = spec.textosPortada.includes("etiqueta") && Boolean(store.bannerBottomTag);
                  const hasBloomTexts = !isTiendaEstiloAnterior && (showBloomTitle || showBloomTagline || showBloomBottomTag);

                  return (
                    <div
                      className={cn(
                        "relative w-full aspect-[21/9] sm:aspect-[21/7] overflow-hidden group/banner z-10",
                        bStyle === "direct"
                          ? "rounded-none -mx-4 w-[calc(100%+2rem)] border-none shadow-none p-0"
                          : bStyle === "curved"
                            ? "rounded-[3.5rem_1.5rem_3.5rem_1.5rem] bg-[var(--card)] border border-[var(--border)] shadow-md p-1"
                            : "rounded-3xl bg-[var(--card)] border border-[var(--border)] shadow-md p-1",
                      )}
                    >
                      <div
                        className={cn(
                          "w-full h-full rounded-[inherit] overflow-hidden relative",
                          "bg-[var(--card)]",
                        )}
                      >
                        {banners.length > 0 ? (
                          <>
                            {/* Slides */}
                            <div className="w-full h-full relative">
                              {banners.map((slide, idx) => (
                                <div
                                  key={idx}
                                  style={{ backgroundColor: "var(--card)" }}
                                  className={cn(
                                    "absolute inset-0 w-full h-full transition-all duration-1000 ease-in-out transform",
                                    idx === currentBannerIndex
                                      ? "opacity-100 scale-100 z-10"
                                      : "opacity-0 scale-105 z-0 pointer-events-none",
                                  )}
                                >
                                  <img
                                    src={getOptimizedImageUrl(slide, 1200)}
                                    alt={`${store.bannerTitle || store.name} ${idx + 1}`}
                                  loading={idx === 0 ? "eager" : "lazy"}
                                  fetchPriority={idx === 0 ? "high" : "auto"}
                                  decoding="async"
                                  className="w-full h-full object-cover relative z-10"
                                />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent z-20" />
                                </div>
                              ))}
                            </div>

                            {/* Textos de portada Bloom (Paso 2 N3a) */}
                            {hasBloomTexts && (
                              <div className="absolute inset-0 z-20 flex flex-col justify-end p-5 sm:p-7 pointer-events-none bg-gradient-to-t from-black/75 via-black/25 to-transparent">
                                {showBloomTagline && (
                                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-white/90 drop-shadow mb-1 font-sans">
                                    {store.bannerTagline}
                                  </span>
                                )}
                                {showBloomTitle && (
                                  <h2
                                    className={cn(
                                      "text-xl sm:text-3xl font-medium tracking-tight text-white drop-shadow-md",
                                      isSerif ? "font-serif" : "font-sans font-bold"
                                    )}
                                  >
                                    {store.bannerTitle}
                                  </h2>
                                )}
                                {showBloomBottomTag && (
                                  <p className="text-xs sm:text-sm text-white/85 drop-shadow mt-1 italic font-serif">
                                    {store.bannerBottomTag}
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Manual controls (Arrows) */}
                            {banners.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCurrentBannerIndex(
                                      (prev) => (prev - 1 + banners.length) % banners.length,
                                    );
                                  }}
                                  style={{
                                    backgroundColor: "var(--card)",
                                    borderColor: "var(--border)",
                                    color: "var(--card-foreground)",
                                  }}
                                  className="absolute left-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full backdrop-blur-md border flex items-center justify-center transition-all shadow-md opacity-0 group-hover/banner:opacity-100 active:scale-90 z-20 cursor-pointer"
                                >
                                  <ChevronLeft className="h-5 w-5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCurrentBannerIndex((prev) => (prev + 1) % banners.length);
                                  }}
                                  style={{
                                    backgroundColor: "var(--card)",
                                    borderColor: "var(--border)",
                                    color: "var(--card-foreground)",
                                  }}
                                  className="absolute right-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full backdrop-blur-md border flex items-center justify-center transition-all shadow-md opacity-0 group-hover/banner:opacity-100 active:scale-90 z-20 cursor-pointer"
                                >
                                  <ChevronRight className="h-5 w-5" />
                                </button>
                              </>
                            )}

                            {/* Indicator dots */}
                            {banners.length > 1 && (
                              <div
                                style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
                                className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 z-20 backdrop-blur-xs border px-2.5 py-1.5 rounded-full"
                              >
                                {banners.map((_, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCurrentBannerIndex(idx);
                                    }}
                                    className={cn(
                                      "h-1.5 rounded-full transition-all duration-300",
                                      idx === currentBannerIndex
                                        ? "w-4 bg-[var(--primary)]"
                                        : "w-1.5 opacity-40 hover:opacity-80 bg-[var(--foreground)]",
                                    )}
                                  />
                                ))}
                              </div>
                            )}
                          </>
                        ) : null}
                      </div>
                    </div>
                  );
                })()}

                {/* 2. Spotlight Carousel (Featured Products) */}
                {!isNarrowing && (() => {
                  if (!spec.destacados || store.showFeatured === false) return null;
                  if (shortLayout.hideCarouselAll) return null;
                  if (activeCat !== "all" || query.trim() !== "") return null;

                  let isFallback = false;
                  let isSaleOnly = false;
                  let featuredProducts = productsWithImages.filter(
                    (p) => p.description?.includes("#destacado") || p.name?.includes("#destacado"),
                  );
                  if (featuredProducts.length === 0) {
                    featuredProducts = productsWithImages.filter((p) => p.isOnSale);
                    isSaleOnly = featuredProducts.length > 0;
                    isFallback = true;
                  }
                  if (featuredProducts.length === 0 && !shortLayout.hideCarouselFallback) {
                    featuredProducts = productsWithImages.slice(0, 4);
                    isFallback = true;
                  }
                  if (featuredProducts.length === 0) return null;

                  return (
                    <div data-carousel className="space-y-4 relative z-10">
                      <div
                        className={cn(
                          "flex items-center justify-between border-l-2 pl-3 transition-colors duration-300",
                          "",
                        )}
                      >
                        <h3
                          style={{ color: "var(--foreground)" }}
                          className={cn(
                            "text-sm sm:text-base font-medium tracking-wider flex items-center gap-2 uppercase",
                            isSerif ? "font-serif" : "font-sans font-bold",
                          )}
                        >
                          {store.niche === "floreria" ? (
                            <>
                              <Flower
                                className="h-4 w-4 animate-pulse"
                                style={{ color: "var(--primary-ink, var(--primary))" }}
                              />
                              {isSaleOnly
                                ? "Ofertas Especiales"
                                : isFallback
                                  ? "Recomendados para ti"
                                  : "Arreglos Destacados"}
                            </>
                          ) : (
                            <>
                              <Star className="h-4 w-4 text-[var(--primary)] animate-pulse" />
                              {isSaleOnly
                                ? "Ofertas Especiales"
                                : isFallback
                                  ? "Recomendados"
                                  : "Productos Destacados"}
                            </>
                          )}
                        </h3>
                        {featuredProducts.length > 1 && (
                          <>
                            <span style={{ color: "var(--muted-foreground)" }} className="text-[9px] font-bold uppercase tracking-widest animate-pulse font-sans md:hidden">
                              Desliza →
                            </span>
                            <div className="hidden md:flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label="Anterior"
                                onClick={(e) => {
                                  const s = (
                                    e.currentTarget.closest(
                                      "[data-carousel]",
                                    ) as HTMLElement | null
                                  )?.querySelector(
                                    "[data-carousel-scroll]",
                                  ) as HTMLElement | null;
                                  s?.scrollBy({ left: -320, behavior: "smooth" });
                                }}
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--foreground)",
                                }}
                                className="h-8 w-8 rounded-full border hover:border-[var(--primary)] flex items-center justify-center transition shadow-xs active:scale-95"
                              >
                                <ChevronLeft className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                aria-label="Siguiente"
                                onClick={(e) => {
                                  const s = (
                                    e.currentTarget.closest(
                                      "[data-carousel]",
                                    ) as HTMLElement | null
                                  )?.querySelector(
                                    "[data-carousel-scroll]",
                                  ) as HTMLElement | null;
                                  s?.scrollBy({ left: 320, behavior: "smooth" });
                                }}
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--foreground)",
                                }}
                                className="h-8 w-8 rounded-full border hover:border-[var(--primary)] flex items-center justify-center transition shadow-xs active:scale-95"
                              >
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {/* TWO-DIV PATTERN to prevent shadow and scale clipping */}
                      <div
                        data-carousel-scroll
                        className="overflow-x-auto scrollbar-none -mx-4 py-4 sm:-mx-4 sm:py-4"
                        onScroll={(e) => {
                          const el = e.currentTarget;
                          if (
                            featuredRenderLimit < featuredProducts.length &&
                            el.scrollLeft + el.clientWidth >= el.scrollWidth - 260
                          ) {
                            setFeaturedRenderLimit((prev) => Math.min(featuredProducts.length, prev + 4));
                          }
                        }}
                      >
                        <div className="flex gap-5 px-4 snap-x snap-mandatory w-max min-w-full">
                          {featuredProducts.slice(0, featuredRenderLimit).map((p, idx) => (
                            <div
                              key={p.id}
                              onClick={() => setViewingProduct(p)}
                              style={{
                                backgroundColor: "var(--card)",
                                borderColor: "var(--border)",
                                color: "var(--card-foreground)",
                              }}
                              className={cn(featuredCardClass)}
                            >
                              <div className="space-y-3">
                                {/* Curved image like flower petal / Standard rounded image */}
                                <div
                                  className={cn(featuredImgClass)}
                                  style={{
                                    backgroundColor: photoAspect?.contain ? "var(--card)" : undefined,
                                  }}
                                >
                                  <img
                                    src={getOptimizedImageUrl(
                                      getCardImageUrl(p.image, p.cardImageExt) ||
                                      NO_IMAGE_PLACEHOLDER,
                                      400
                                    )}
                                    alt={p.name}
                                    className={cn(
                                      "w-full h-full transition-transform duration-700",
                                      photoAspect?.contain
                                        ? "object-contain p-2"
                                        : "object-cover group-hover:scale-105 group-hover:rotate-1"
                                    )}
                                    loading={idx < 2 ? "eager" : "lazy"}
                                    fetchPriority={!hasActiveHeroBanner && idx === 0 ? "high" : "auto"}
                                    decoding="async"
                                    onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                                  />
                                  {/* Floating Badge inside image container */}
                                  <div
                                    style={{
                                      backgroundColor: "var(--primary)",
                                      color: "var(--primary-foreground)",
                                    }}
                                    className="absolute bottom-3 left-3 z-10 text-[9px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full shadow-md font-sans"
                                  >
                                    {p.isOnSale
                                      ? getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)
                                      : isFallback
                                        ? "Recomendado"
                                        : "Destacado"}
                                  </div>
                                </div>
                                {/* Info */}
                                <div className="space-y-1 text-left px-1">
                                  <h4
                                    style={{ color: "var(--card-foreground)" }}
                                    className={cn(
                                      "font-semibold text-sm sm:text-base transition-colors line-clamp-2 leading-snug min-h-[2.5rem]",
                                      isSerif ? "font-serif" : "font-sans",
                                      "group-hover:text-[var(--primary)]",
                                    )}
                                  >
                                    {p.name}
                                  </h4>
                                  {(() => {
                                    const cleanDesc = cleanDescription(p.description);
                                    return (
                                      <>
                                        <p
                                          style={{ color: "var(--muted-foreground)" }}
                                          className="text-xs line-clamp-2 leading-5 min-h-10 font-sans"
                                        >
                                          {cleanDesc}
                                        </p>
                                        {cleanDesc.length > 60 && (
                                          <span
                                            className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wider font-sans opacity-80 group-hover:opacity-100 transition-opacity"
                                            style={{ color: "var(--primary-ink, var(--primary))" }}
                                          >
                                            Ver más
                                            <ChevronRight className="h-3 w-3" />
                                          </span>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>
                              </div>
                              {/* Buy section — price full width, never truncated (F72-A1) */}
                              <div
                                style={{ borderColor: "var(--border)" }}
                                className="pt-3 mt-3 border-t px-1"
                              >
                                <div className="flex flex-col text-left mb-2">
                                  <span
                                    style={{ color: autoContrastEnabled ? "var(--price-color, var(--primary))" : "var(--primary)" }}
                                    className="text-base font-semibold font-sans whitespace-nowrap block"
                                  >
                                    {formatPrice(p.price)}
                                  </span>
                                  {p.isOnSale &&
                                    p.originalPrice &&
                                    p.price &&
                                    p.originalPrice > p.price && (
                                      <span style={{ color: "var(--muted-foreground)" }} className="text-xs line-through block -mt-0.5 font-sans whitespace-nowrap">
                                        {formatPrice(p.originalPrice)}
                                      </span>
                                    )}
                                  <WholesaleHint product={p} store={store} className="mt-0.5" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {/* Consult button (Adapts to Brand Color) */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      consultProduct(p.name);
                                    }}
                                    style={{
                                      borderColor:
                                        store.niche === "floreria"
                                          ? undefined
                                          : autoContrastEnabled
                                            ? "var(--wa-outline-color, var(--primary))"
                                            : "var(--primary)",
                                      backgroundColor:
                                        store.niche === "floreria" ? undefined : "transparent",
                                      color:
                                        store.niche === "floreria"
                                          ? undefined
                                          : autoContrastEnabled
                                            ? "var(--wa-outline-color, var(--primary))"
                                            : "var(--primary)",
                                    }}
                                    className={cn(
                                      "h-8 w-8 rounded-full transition-all duration-300 flex items-center justify-center shrink-0 shadow-xs active:scale-95 border",
                                      store.niche === "floreria"
                                        ? "border-rose-100 bg-rose-50 text-rose-600 hover:bg-rose-500 hover:text-white"
                                        : "hover:bg-[var(--primary)] hover:text-white",
                                    )}
                                    title="Consultar por WhatsApp"
                                  >
                                    <WhatsAppIcon className="h-4 w-4" />
                                  </button>
                                  {/* Add to Cart button */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (handleAddToCart(p, e)) setCartOpen(true);
                                    }}
                                    style={{
                                      backgroundColor: "var(--primary)",
                                      ...(autoContrastEnabled
                                        ? { color: "var(--primary-foreground)" }
                                        : {}),
                                    }}
                                    className={cn(
                                      "flex-1 h-8 px-2.5 sm:px-4 rounded-full hover:opacity-90 transition-all duration-300 flex items-center justify-center gap-0.5 sm:gap-1 text-[9px] sm:text-[10px] font-bold tracking-wider uppercase shadow-sm active:scale-95 font-sans",
                                      !autoContrastEnabled && "text-white",
                                    )}
                                  >
                                    <Plus className="h-3 w-3" />
                                    Añadir
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 3. Navigation and Search Block (Categories; buscador movido al header sticky en B5) */}
                <div className="space-y-6 font-sans relative z-10">
                  {/* Inline Horizontal Category Selector — solo móvil: en desktop el sidebar ya cumple esta función */}
                  <div className="space-y-3">
                    {showCategoryBar && (
                    <>
                    <h3
                      style={{
                        color: store.textColor ? store.textColor : undefined,
                        opacity: store.textColor ? 0.7 : undefined,
                      }}
                      className="text-xs font-bold uppercase tracking-widest text-muted-foreground text-left md:hidden"
                    >
                      Categorías
                    </h3>

                    {/* TWO-DIV PATTERN to prevent vertical clipping on scale and shadow */}
                    <div className="overflow-x-auto scrollbar-none -mx-4 py-3 sm:-mx-4 sm:py-3 md:hidden">
                      <div className="flex md:flex-wrap gap-2.5 px-4 w-max md:w-full min-w-full md:min-w-0 md:justify-center">
                        <button
                          onClick={() => setActiveCat("all")}
                          style={{
                            borderColor: activeCat === "all" ? "var(--primary)" : "var(--border)",
                            backgroundColor: activeCat === "all" ? "var(--primary)" : "var(--card)",
                            color:
                              activeCat === "all"
                                ? "var(--primary-foreground)"
                                : "var(--foreground)",
                          }}
                          className={cn(
                            "flex items-center gap-2.5 px-4 py-2.5 rounded-2xl border transition-all duration-300 shrink-0 text-xs font-bold uppercase tracking-wider backdrop-blur-sm",
                            activeCat === "all"
                              ? "shadow-sm scale-105 font-extrabold"
                              : "hover:bg-primary/5",
                          )}
                        >
                          <LayoutGrid
                            className="h-4 w-4 shrink-0"
                            style={{
                              color:
                                activeCat === "all"
                                  ? "var(--primary-foreground)"
                                  : "var(--primary-ink, var(--primary))",
                            }}
                          />
                          <span>Ver Todo</span>
                        </button>

                        {/* Ofertas */}
                        {store.products.some((p) => p.isOnSale) && (
                          <button
                            onClick={() => setActiveCat("sale")}
                            style={{
                              borderColor:
                                activeCat === "sale" ? "var(--primary)" : "var(--border)",
                              backgroundColor:
                                activeCat === "sale" ? "var(--primary)" : "var(--card)",
                              color:
                                activeCat === "sale"
                                  ? "var(--primary-foreground)"
                                  : "var(--foreground)",
                            }}
                            className={cn(
                              "flex items-center gap-2.5 px-4 py-2.5 rounded-2xl border transition-all duration-300 shrink-0 text-xs font-bold uppercase tracking-wider backdrop-blur-sm",
                              activeCat === "sale"
                                ? "shadow-sm scale-105 font-extrabold"
                                : "hover:bg-primary/5",
                            )}
                          >
                            <Flame
                              className="h-4 w-4 shrink-0"
                              style={{
                                color:
                                  activeCat === "sale" ? "var(--primary-foreground)" : "#ef4444",
                              }}
                            />
                            <span>Ofertas</span>
                          </button>
                        )}

                        {visibleCategories.map((c) => {
                          const { label, iconKey } = parseCategoryName(c.name, c.icon);
                          const active = activeCat === c.id;
                          return (
                            <button
                              key={c.id}
                              onClick={() => setActiveCat(c.id)}
                              style={{
                                borderColor: active ? "var(--primary)" : "var(--border)",
                                backgroundColor: active ? "var(--primary)" : "var(--card)",
                                color: active ? "var(--primary-foreground)" : "var(--foreground)",
                              }}
                              className={cn(
                                "flex items-center gap-2.5 px-4 py-2.5 rounded-2xl border transition-all duration-300 shrink-0 text-xs font-bold uppercase tracking-wider backdrop-blur-sm",
                                active
                                  ? "shadow-sm scale-105 font-extrabold"
                                  : "hover:bg-primary/5",
                              )}
                            >
                              {iconKey ? (
                                <CategoryIcon
                                  iconKey={iconKey}
                                  className="h-4 w-4 shrink-0"
                                  style={{
                                    color: active ? "var(--primary-foreground)" : "var(--primary-ink, var(--primary))",
                                  }}
                                />
                              ) : (
                                <Tag
                                  className="h-4 w-4 shrink-0"
                                  style={{
                                    color: active ? "var(--primary-foreground)" : "var(--primary-ink, var(--primary))",
                                  }}
                                />
                              )}
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    </>
                    )}

                    {/* Active filter tags */}
                    {(activeCat !== "all" || activePriceFilter) && (
                      <div className="flex flex-wrap gap-1.5 justify-center">
                        {activeCat !== "all" && (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] uppercase font-bold tracking-wider bg-primary/10 text-primary border border-primary/20">
                            Cat:{" "}
                            {activeCat === "sale"
                              ? "Ofertas"
                              : parseCategoryName(
                                  store.categories.find((c) => c.id === activeCat)?.name ?? "",
                                ).label}
                            <button
                              onClick={() => setActiveCat("all")}
                              className="ml-1 hover:opacity-60 transition"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        )}
                        {activePriceFilter && (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] uppercase font-bold tracking-wider bg-primary/10 text-primary border border-primary/20">
                            {formatPriceRangeLabel(activePriceFilter)}
                            <button
                              onClick={() => setPriceRange(null)}
                              className="ml-1 hover:opacity-60 transition"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Product Grid */}
                <div className="space-y-4 relative z-10">
                  {renderResultsBar()}
                  {!isNarrowing && (
                    <h3
                      style={{ color: "var(--muted-foreground)" }}
                      className="text-xs font-bold uppercase tracking-widest text-left"
                    >
                      {activeCat === "all"
                        ? "Nuestros Productos"
                        : parseCategoryName(
                            store.categories.find((c) => c.id === activeCat)?.name ?? "",
                          ).label}
                    </h3>
                  )}
                  {(() => {
                    const gridProducts = resolveFeaturedGridProducts(filtered, {
                      activeCat,
                      isNarrowing,
                      hideCarouselAll: shortLayout.hideCarouselAll,
                      showCarousel: store.showFeatured !== false,
                    });
                    const gridShortMode = resolveShortGridMode({
                      isShortActive: shortLayout.isShortActive,
                      designId: spec.id,
                      gridCount: gridProducts.length,
                      isNarrowing,
                      hasGridAd: shouldShowGridAd(gridProducts.length, effectivePlan, isMockup),
                      hasFirstImage: productHasRealImage(gridProducts[0]),
                    });
                    const gridSingleClass =
                      gridShortMode === "single-full"
                        ? isMockup
                          ? "col-span-2 w-full"
                          : "col-span-full w-full max-w-[420px] mx-auto"
                        : "";

                    if (gridProducts.length === 0) {
                      if (isCategoryFetching || isPriceFetching || isLoadingMore || isServerSearching) {
                        return (
                          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
                            <Loader2 className="w-8 h-8 animate-spin text-primary opacity-80" />
                            <p className="text-xs text-muted-foreground font-medium">
                              Cargando productos...
                            </p>
                          </div>
                        );
                      }
                      return renderNoResults();
                    }

                    return (
                      <div
                        className={cn(
                          "grid gap-4",
                          isMockup
                            ? "grid-cols-2"
                            : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4",
                        )}
                      >
                        {gridProducts.map((p, index) => {
                          const showAd = shouldShowGridAd(gridProducts.length, effectivePlan, isMockup);
                          const isAdPos = index === 4;
                          const isLastNoAd =
                            index === gridProducts.length - 1 && gridProducts.length === 4;
                          const isShortSingleHoriz =
                            gridShortMode === "single-horizontal" && index === 0;
                          const isShortLastHoriz =
                            gridShortMode === "last-horizontal" &&
                            index === gridProducts.length - 1;
                          if (isShortSingleHoriz) {
                            return (
                              <ShortCatalogHorizontalCard
                                key={p.id}
                                product={p}
                                store={store}
                                variant="bloom"
                                photoAspect={photoAspect}
                                fallbackRatio="1/1"
                                formatPrice={formatPrice}
                                onOpen={() => setViewingProduct(p)}
                                onConsult={() => consultProduct(p.name)}
                                onAddToCart={(e) => {
                                  if (handleAddToCart(p, e)) setCartOpen(true);
                                }}
                                cardRounded={cfg.cardRounded}
                                cardBorder={cfg.cardBorder}
                                cardShadow={cfg.cardShadow}
                                className={shortHorizontalSingleClass}
                                isNoImageSingle
                              />
                            );
                          }

                          return (
                            <React.Fragment key={p.id}>
                              {isShortLastHoriz && (
                                <ShortCatalogHorizontalCard
                                  product={p}
                                  store={store}
                                  variant="bloom"
                                  photoAspect={photoAspect}
                                  fallbackRatio="1/1"
                                  formatPrice={formatPrice}
                                  onOpen={() => setViewingProduct(p)}
                                  onConsult={() => consultProduct(p.name)}
                                  onAddToCart={(e) => {
                                    if (handleAddToCart(p, e)) setCartOpen(true);
                                  }}
                                  cardRounded={cfg.cardRounded}
                                  cardBorder={cfg.cardBorder}
                                  cardShadow={cfg.cardShadow}
                                  className={shortHorizontalLastClass}
                                />
                              )}
                              {isShortLastHoriz && isMockup ? null : (
                              <article
                                key={p.id}
                                style={{
                                  backgroundColor: "var(--card)",
                                  borderColor: "var(--border)",
                                  color: "var(--card-foreground)",
                                }}
                                className={cn(
                                  "product-card-contain",
                                  gridCardClass,
                                  gridSingleClass,
                                  isShortLastHoriz && shortDesktopFallbackClass,
                                )}
                                onClick={() => setViewingProduct(p)}
                              >
                                <div>
                                  {/* Asymmetric or standard image wrapper */}
                                  <div
                                    className={cn(gridImgClass)}
                                    style={{
                                      backgroundColor: photoAspect?.contain ? "var(--card)" : undefined,
                                    }}
                                  >
                                    <img
                                      src={getOptimizedImageUrl(
                                        getCardImageUrl(p.image, p.cardImageExt) ||
                                        NO_IMAGE_PLACEHOLDER,
                                        400
                                      )}
                                      alt={p.name}
                                      className={cn(
                                        "absolute inset-0 h-full w-full transition-transform duration-500",
                                        photoAspect?.contain
                                          ? "object-contain p-2"
                                          : "object-cover group-hover:scale-105"
                                      )}
                                      loading={index < 2 ? "eager" : "lazy"}
                                      fetchPriority={!hasActiveHeroBanner && index === 0 ? "high" : "auto"}
                                      decoding="async"
                                      onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                                    />
                                    {p.isOnSale && (
                                      <span
                                        style={{
                                          backgroundColor: "var(--primary)",
                                          color: "var(--primary-foreground)",
                                        }}
                                        className="absolute top-2.5 right-2.5 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shadow z-10"
                                      >
                                        {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)}
                                      </span>
                                    )}
                                  </div>
                                  {/* Info */}
                                  <div className="p-3 pt-1 space-y-1 text-left">
                                    <h4
                                      style={{ color: "var(--card-foreground)" }}
                                      className={cn(
                                        "font-semibold text-sm transition-colors line-clamp-2 leading-5 min-h-10",
                                        isSerif ? "font-serif" : "font-sans",
                                        "group-hover:text-[var(--primary)]",
                                      )}
                                    >
                                      {p.name}
                                    </h4>
                                    {cleanDescription(p.description) && (
                                      <p
                                        style={{ color: "var(--muted-foreground)" }}
                                        className="text-[11px] line-clamp-2 leading-4 min-h-8 font-sans"
                                      >
                                        {cleanDescription(p.description)}
                                      </p>
                                    )}
                                    {cleanDescription(p.description).length > 50 && (
                                      <span
                                        className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wider font-sans opacity-80 group-hover:opacity-100 transition-opacity"
                                        style={{ color: "var(--primary-ink, var(--primary))" }}
                                      >
                                        Ver más
                                        <ChevronRight className="h-3 w-3" />
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Price & Action */}
                                <div className="px-3 pb-3.5 pt-0 mt-auto">
                                  {/* Price — always full width, never truncated */}
                                  <div className="flex flex-col text-left px-0.5 mb-2">
                                    <span
                                      className="text-sm font-semibold font-sans"
                                      style={{ color: "var(--price-color, var(--primary))" }}
                                    >
                                      {formatPrice(p.price)}
                                    </span>
                                    {p.isOnSale &&
                                      p.originalPrice &&
                                      p.price &&
                                      p.originalPrice > p.price && (
                                        <span style={{ color: "var(--muted-foreground)" }} className="text-[10px] line-through -mt-0.5 font-sans">
                                          {formatPrice(p.originalPrice)}
                                        </span>
                                      )}
                                    <WholesaleHint product={p} store={store} className="mt-0.5" />
                                  </div>
                                  {/* Buttons row */}
                                  <div className="flex items-center gap-1.5">
                                    {/* Consult button */}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        consultProduct(p.name);
                                      }}
                                      style={{
                                        borderColor:
                                          store.niche === "floreria" ? undefined : "var(--wa-outline-color, var(--primary))",
                                        backgroundColor:
                                          store.niche === "floreria" ? undefined : "transparent",
                                        color:
                                          store.niche === "floreria" ? undefined : "var(--wa-outline-color, var(--primary))",
                                      }}
                                      className={cn(
                                        "h-8 w-8 rounded-full transition-all duration-300 flex items-center justify-center shrink-0 shadow-xs active:scale-95 border",
                                        store.niche === "floreria"
                                          ? "border-rose-100 bg-rose-50 text-rose-600 hover:bg-rose-500 hover:text-white"
                                          : "hover:bg-[var(--primary)] hover:text-white",
                                      )}
                                      title="Consultar por WhatsApp"
                                    >
                                      <WhatsAppIcon className="h-4 w-4" />
                                    </button>
                                    {/* Add to Cart button */}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (handleAddToCart(p, e)) setCartOpen(true);
                                      }}
                                      style={{
                                        backgroundColor: "var(--primary)",
                                        ...(autoContrastEnabled || shortCatalogEnabled ? { color: "var(--primary-foreground)" } : {}),
                                      }}
                                      className={cn(
                                        "flex-1 h-8 px-2.5 rounded-full hover:opacity-90 transition-all duration-300 flex items-center justify-center gap-1 text-[10px] font-bold tracking-wider uppercase shadow-xs active:scale-95 font-sans",
                                        !(autoContrastEnabled || shortCatalogEnabled) && "text-white",
                                      )}
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      Añadir
                                    </button>
                                  </div>
                                </div>
                              </article>
                              )}
                              {showAd && (isAdPos || isLastNoAd) && (
                                <DiziNativeAdCard
                                  layout="bloom"
                                  primaryColor={primaryColor}
                                  slug={store.slug}
                                  cardRounded={cfg.cardRounded}
                                  imgRounded={cfg.imgRounded}
                                  cardShadow={cfg.cardShadow}
                                  cardBorder={cfg.cardBorder}
                                  photoAspect={photoAspect}
                                />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : cfg.layout === "banner_grid" ? (
              /* ── BANNER GRID layout: portada con imagen ajustable + grid 2 columnas estilo app */
              <div className="space-y-4 pb-28 sm:pb-16">
                {/* Banner de portada */}
                {!isNarrowing && (() => {
                  const bStyle = store.bannerStyle || "framed";
                  const borderVal =
                    bStyle === "direct"
                      ? "0px"
                      : bStyle === "curved"
                        ? "3.5rem 1.5rem 3.5rem 1.5rem"
                        : "1.5rem"; // 24px rounded
                  const bannerUrl = activeBanners[currentBannerIndex] || activeBanners[0];
                  return activeBanners.length > 0 ? (
                    <div
                      className={cn(
                        "relative w-full overflow-hidden bg-zinc-950 group",
                        bStyle === "direct" ? "-mx-4 w-[calc(100%+2rem)]" : "",
                      )}
                      style={{ borderRadius: borderVal, aspectRatio: "16/7" }}
                    >
                      {/* Blurred background */}
                      <img
                        key={currentBannerIndex}
                        src={getOptimizedImageUrl(bannerUrl, 1200)}
                        alt={store.name}
                        className="absolute inset-0 w-full h-full object-cover transition-opacity duration-500 animate-in fade-in"
                        loading="eager"
                        fetchPriority="high"
                        decoding="async"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent z-10" />
                      <div className="absolute bottom-0 left-0 right-0 p-4 z-10 flex items-end justify-between gap-4">
                        <div>
                          <p className="text-white font-black text-xl leading-tight drop-shadow-lg">
                            {(store as any).bannerTitle || `Catálogo ${store.name}`}
                          </p>
                          <p className="text-white/70 text-xs mt-0.5">
                            Toca un producto para más info
                          </p>
                        </div>

                        {/* Banner Dots / Indicators */}
                        {activeBanners.length > 1 && (
                          <div className="flex items-center gap-1.5 shrink-0 bg-black/40 backdrop-blur-md px-2 py-1 rounded-full border border-white/20">
                            {activeBanners.map((_, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setCurrentBannerIndex(idx)}
                                aria-label={`Ver banner ${idx + 1}`}
                                className={cn(
                                  "h-1.5 rounded-full transition-all duration-300 cursor-pointer",
                                  idx === currentBannerIndex
                                    ? "w-5 bg-white"
                                    : "w-1.5 bg-white/40 hover:bg-white/70",
                                )}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* Placeholder banner si no hay imagen */
                    <div
                      className={cn(
                        "w-full flex flex-col items-center justify-center gap-2 py-8 px-4 text-center",
                        bStyle === "direct" ? "-mx-4 w-[calc(100%+2rem)]" : "",
                      )}
                      style={{
                        borderRadius: borderVal,
                        background: `linear-gradient(135deg, var(--primary) 0%, color-mix(in srgb, var(--primary) 60%, #fff) 100%)`,
                      }}
                    >
                      <p className="text-white font-black text-2xl leading-tight">
                        {(store as any).bannerTitle || `Catálogo ${store.name}`}
                      </p>
                      <p className="text-white/80 text-sm">Bienvenido · Toca cualquier producto</p>
                    </div>
                  );
                })()}

                {/* Grid de productos 2 columnas estilo app */}
                <div className="grid grid-cols-2 gap-3">
                  {filtered.map((p, index) => (
                    <article
                      key={p.id}
                      className={cn(
                        "overflow-hidden flex flex-col cursor-pointer transition-all duration-200 group",
                        cfg.cardShadow,
                      )}
                      style={{ borderRadius: cfg.cardRounded, backgroundColor: "var(--card)" }}
                      onClick={() => setViewingProduct(p)}
                    >
                      {/* Imagen cuadrada */}
                      <div
                        className="relative overflow-hidden bg-muted"
                        style={{ aspectRatio: "1/1" }}
                      >
                        <img
                          src={getOptimizedImageUrl(
                            getCardImageUrl(p.image, p.cardImageExt) ||
                            NO_IMAGE_PLACEHOLDER,
                            400
                          )}
                          alt={p.name}
                          className="absolute inset-0 h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading={index < 2 ? "eager" : "lazy"}
                          fetchPriority={!hasActiveHeroBanner && index === 0 ? "high" : "auto"}
                          decoding="async"
                          style={{ borderRadius: `${cfg.imgRounded} ${cfg.imgRounded} 0 0` }}
                          onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                        />
                        {p.isOnSale && (
                          <span className="absolute top-2 left-2 bg-red-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full">
                            {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct).toUpperCase()}
                          </span>
                        )}
                      </div>
                      {/* Info */}
                      <div className="p-2.5 flex flex-col gap-1 flex-1">
                        <h3 className="text-xs font-semibold line-clamp-2 leading-snug flex-1">
                          {p.name}
                        </h3>
                        <div className="flex items-center justify-between mt-1">
                          <div>
                            <span
                              className="text-sm font-black text-primary"
                              style={autoContrastEnabled ? { color: "var(--price-color, var(--primary))" } : undefined}
                            >
                              {formatPrice(p.price)}
                            </span>
                            {p.isOnSale &&
                              p.originalPrice &&
                              p.price &&
                              p.originalPrice > p.price && (
                                <span className="text-[10px] text-muted-foreground line-through ml-1">
                                  {formatPrice(p.originalPrice)}
                                </span>
                              )}
                            <WholesaleHint product={p} store={store} className="mt-0.5" />
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAddToCart(p, e);
                            }}
                            style={{
                              backgroundColor: "var(--primary)",
                              color: "var(--primary-foreground)",
                            }}
                            className="h-7 w-7 rounded-full flex items-center justify-center hover:opacity-90 transition shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : cfg.layout === "vitrina" ? (
              /* ── VITRINA layout: minimalista tipo GAP para moda y ropa (RF-41.7) */
              <div
                className={cn(
                  "grid gap-2.5 sm:gap-3 pb-28 sm:pb-16",
                  isMockup
                    ? "grid-cols-2"
                    : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
                )}
              >
                {filtered.map((p, index) => {
                  const showAd = shouldShowGridAd(filtered.length, effectivePlan, isMockup);
                  const isAdPos = index === 4;
                  const isLastNoAd = index === filtered.length - 1 && filtered.length === 4;
                  const isShortSingleHoriz = shortLayout.mode === "single-horizontal" && index === 0;
                  const isShortLastHoriz =
                    shortLayout.mode === "last-horizontal" && index === filtered.length - 1;
                  if (isShortSingleHoriz) {
                    return (
                      <ShortCatalogHorizontalCard
                        key={p.id}
                        product={p}
                        store={store}
                        variant="vitrina"
                        photoAspect={photoAspect}
                        fallbackRatio="3/4"
                        formatPrice={formatPrice}
                        onOpen={() => setViewingProduct(p)}
                        onConsult={() => consultProduct(p.name)}
                        onAddToCart={(e) => handleAddToCart(p, e)}
                        cardRounded="0px"
                        cardBorder={false}
                        className={shortHorizontalSingleClass}
                        isNoImageSingle
                      />
                    );
                  }

                  return (
                    <React.Fragment key={p.id}>
                      {isShortLastHoriz && (
                        <ShortCatalogHorizontalCard
                          product={p}
                          store={store}
                          variant="vitrina"
                          photoAspect={photoAspect}
                          fallbackRatio="3/4"
                          formatPrice={formatPrice}
                          onOpen={() => setViewingProduct(p)}
                          onConsult={() => consultProduct(p.name)}
                          onAddToCart={(e) => handleAddToCart(p, e)}
                          cardRounded="0px"
                          cardBorder={false}
                          className={shortHorizontalLastClass}
                        />
                      )}
                      {isShortLastHoriz && isMockup ? null : (
                      <article
                        key={p.id}
                        className={cn(
                          "overflow-hidden flex flex-col cursor-pointer transition-all duration-200 group text-left bg-[var(--card)]",
                          shortSingleCardClass,
                          isShortLastHoriz && shortDesktopFallbackClass,
                        )}
                        onClick={() => setViewingProduct(p)}
                      >
                        {/* Foto de producto con proporción según formato */}
                        <div
                          className="relative overflow-hidden bg-muted w-full"
                          style={{
                            borderRadius: "0px",
                            aspectRatio: photoAspect?.ratio || "3/4",
                          }}
                        >
                          <img
                            src={getOptimizedImageUrl(
                              getCardImageUrl(p.image, p.cardImageExt) || NO_IMAGE_PLACEHOLDER,
                              400,
                            )}
                            alt={p.name}
                            className={cn(
                              "absolute inset-0 h-full w-full group-hover:scale-105 transition-transform duration-500",
                              photoAspect?.contain ? "object-contain p-2" : "object-cover",
                            )}
                            loading={index < 2 ? "eager" : "lazy"}
                            fetchPriority={!hasActiveHeroBanner && index === 0 ? "high" : "auto"}
                            decoding="async"
                            onError={(e) =>
                              handleImageError(e, getCardImageFallbackCandidates(p.image))
                            }
                          />

                          {/* Etiqueta de oferta -X% (F40) o badge si aplica */}
                          {p.isOnSale && (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                              {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)}
                            </span>
                          )}

                          {/* Carrito como ícono pequeño flotante sobre la foto (abajo a la derecha) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAddToCart(p, e);
                            }}
                            style={{
                              backgroundColor: "var(--primary)",
                              color: "var(--primary-foreground, #ffffff)",
                            }}
                            aria-label={`Agregar ${p.name} al carrito`}
                            className="absolute bottom-2.5 right-2.5 h-8 w-8 rounded-full flex items-center justify-center shadow-md hover:scale-110 active:scale-95 transition-all duration-200 z-10 opacity-90 group-hover:opacity-100"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>

                        {/* Debajo: solo nombre (peso normal font-normal) y precio, sin descripción */}
                        <div className="pt-2 pb-1 px-0.5 flex flex-col gap-0.5">
                          <h3 className="text-xs sm:text-sm font-normal text-[var(--foreground)] leading-snug line-clamp-1">
                            {p.name}
                          </h3>

                          {/* Precios: precio tachado y precio en rojo si está en oferta */}
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span
                              className={cn(
                                "text-xs sm:text-sm font-semibold tracking-tight",
                                p.isOnSale ? "text-red-600" : "text-[var(--foreground)]",
                              )}
                              style={
                                autoContrastEnabled
                                  ? { color: "var(--price-color, var(--foreground))" }
                                  : undefined
                              }
                            >
                              {formatPrice(p.price)}
                            </span>
                            {p.isOnSale && p.originalPrice && (
                              <span className="text-[10px] sm:text-xs text-muted-foreground line-through">
                                {formatPrice(p.originalPrice)}
                              </span>
                            )}
                          </div>

                          {/* Wholesale hint si la tienda y producto tienen precios por mayor */}
                          <WholesaleHint product={p} store={store} className="mt-0.5" />
                        </div>
                      </article>
                      )}

                      {/* Publicidad de Dizi en Semilla */}
                      {showAd && (isAdPos || isLastNoAd) && (
                        <DiziNativeAdCard
                          layout="grid"
                          primaryColor={primaryColor}
                          slug={store.slug}
                          cardRounded="0px"
                          imgRounded="0px"
                          cardShadow="none"
                          cardBorder={false}
                          photoAspect={{ ratio: "3/4" }}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            ) : (
              /* ── GRID layout: standard responsive grid */
              <div
                className={cn(
                  "grid gap-3 pb-28 sm:pb-16",
                  isMockup
                    ? "grid-cols-2"
                    : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4",
                )}
              >
                {filtered.map((p, index) => {
                  const showAd = shouldShowGridAd(filtered.length, effectivePlan, isMockup);
                  const isAdPos = index === 4;
                  const isLastNoAd = index === filtered.length - 1 && filtered.length === 4;
                  const isShortSingleHoriz = shortLayout.mode === "single-horizontal" && index === 0;
                  const isShortLastHoriz =
                    shortLayout.mode === "last-horizontal" && index === filtered.length - 1;
                  if (isShortSingleHoriz) {
                    return (
                      <ShortCatalogHorizontalCard
                        key={p.id}
                        product={p}
                        store={store}
                        variant={isProfileDesign ? "perfil" : "grid"}
                        photoAspect={photoAspect}
                        fallbackRatio="4/3"
                        formatPrice={formatPrice}
                        onOpen={() => setViewingProduct(p)}
                        onConsult={() => consultProduct(p.name)}
                        onAddToCart={(e) => handleAddToCart(p, e)}
                        cardRounded={cfg.cardRounded}
                        cardBorder={cfg.cardBorder}
                        cardShadow={cfg.cardShadow}
                        className={shortHorizontalSingleClass}
                        isNoImageSingle
                      />
                    );
                  }

                  return (
                    <React.Fragment key={p.id}>
                      {isShortLastHoriz && (
                        <ShortCatalogHorizontalCard
                          product={p}
                          store={store}
                          variant={isProfileDesign ? "perfil" : "grid"}
                          photoAspect={photoAspect}
                          fallbackRatio="4/3"
                          formatPrice={formatPrice}
                          onOpen={() => setViewingProduct(p)}
                          onConsult={() => consultProduct(p.name)}
                          onAddToCart={(e) => handleAddToCart(p, e)}
                          cardRounded={cfg.cardRounded}
                          cardBorder={cfg.cardBorder}
                          cardShadow={cfg.cardShadow}
                          className={shortHorizontalLastClass}
                        />
                      )}
                      {isShortLastHoriz && isMockup ? null : (
                      <article
                        key={p.id}
                        className={cn(
                          "overflow-hidden flex flex-col cursor-pointer transition-all duration-200 group text-left",
                          cfg.cardBorder ? "border" : "",
                          cfg.cardShadow,
                          shortSingleCardClass,
                          isShortLastHoriz && shortDesktopFallbackClass,
                        )}
                        style={{
                          borderRadius: cfg.cardRounded,
                          backgroundColor: "var(--card)",
                          borderColor: cfg.cardBorder ? "var(--border)" : "transparent",
                        }}
                        onClick={() => setViewingProduct(p)}
                      >
                        <div
                          className="relative overflow-hidden bg-muted"
                          style={{
                            aspectRatio: photoAspect?.ratio || "4/3",
                            backgroundColor: photoAspect?.contain ? "var(--card)" : undefined,
                          }}
                        >
                          <img
                            src={getOptimizedImageUrl(
                              getCardImageUrl(p.image, p.cardImageExt) ||
                              NO_IMAGE_PLACEHOLDER,
                              400
                            )}
                            alt={p.name}
                            className={cn(
                              "absolute inset-0 h-full w-full transition-transform duration-500",
                              photoAspect?.contain
                                ? "object-contain p-2"
                                : "object-cover group-hover:scale-105"
                            )}
                            loading={index < 2 ? "eager" : "lazy"}
                            fetchPriority={!hasActiveHeroBanner && index === 0 ? "high" : "auto"}
                            decoding="async"
                            style={{ borderRadius: cfg.imgRounded }}
                            onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
                          />
                          {p.isOnSale && (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow">
                              <Flame className="h-2.5 w-2.5" /> {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)}
                            </span>
                          )}
                        </div>
                        <div className="p-3 flex flex-col flex-1 gap-2">
                          <h3 className="text-sm font-semibold leading-snug line-clamp-2 flex-1">
                            {p.name}
                          </h3>
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-baseline gap-1.5">
                              <span
                                className="text-base font-black text-primary"
                                style={autoContrastEnabled || shortCatalogEnabled ? { color: "var(--price-color, var(--primary))" } : undefined}
                              >
                                {formatPrice(p.price)}
                              </span>
                              {p.isOnSale &&
                                p.originalPrice &&
                                p.price &&
                                p.originalPrice > p.price && (
                                  <span className="text-[11px] text-muted-foreground line-through">
                                    {formatPrice(p.originalPrice)}
                                  </span>
                                )}
                            </div>
                            <WholesaleHint product={p} store={store} className="mt-0.5" />
                          </div>
                          <div className="flex gap-2 pt-1">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                consultProduct(p.name);
                              }}
                              className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-medium py-2 hover:bg-accent transition border border-border bg-background"
                              style={{ borderRadius: cfg.cardRounded }}
                            >
                              <WhatsAppIcon className="h-3.5 w-3.5" /> Consultar
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddToCart(p, e);
                              }}
                              className="inline-flex items-center justify-center bg-primary text-primary-foreground w-9 h-9 hover:bg-primary/90 transition shrink-0"
                              style={{ borderRadius: cfg.cardRounded }}
                              aria-label="Agregar al carrito"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </article>
                      )}
                      {showAd && (isAdPos || isLastNoAd) && (
                        <DiziNativeAdCard
                          layout="grid"
                          primaryColor={primaryColor}
                          slug={store.slug}
                          cardRounded={cfg.cardRounded}
                          imgRounded={cfg.imgRounded}
                          cardShadow={cfg.cardShadow}
                          cardBorder={cfg.cardBorder}
                          photoAspect={photoAspect}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}

            {/* RF-45.6: Franja de contacto debajo de la grilla cuando hay 1 a 3 productos */}
            {mode === "catalog" && shouldShowContactStripe(filtered.length) && (
              <ContactStripe
                phone={store.phone}
                countryCode={store.countryCode}
                storeName={store.name}
                brandColor={store.brandColor}
                isDark={effectiveIsDark}
                autoContrast={autoContrastEnabled}
                pageBg={resolvedPageBg}
                className={
                  shortContactStripeActive
                    ? isMockup
                      ? "mt-5 mb-28"
                      : "mt-5 mb-28 sm:mt-6 sm:mb-16"
                    : undefined
                }
                onVisibilityChange={setIsContactStripeVisible}
              />
            )}

            {/* Aviso con reintento cuando ya hay resultados en memoria pero falló búsqueda/categoría/precio */}
            {mode !== "bio" && filtered.length > 0 && activeFilterError && (
              <div
                role="alert"
                data-testid="catalog-filter-fetch-error-inline"
                className="col-span-full w-full py-6 flex flex-col items-center justify-center gap-3 select-none text-center px-4"
              >
                <button
                  type="button"
                  onClick={handleRetryActiveFilterFetch}
                  data-testid="catalog-filter-fetch-retry-inline"
                  className="flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-foreground bg-muted/80 hover:bg-muted border border-border transition-all px-5 py-3 min-h-[44px] rounded-full shadow-xs cursor-pointer"
                >
                  <span>No se pudieron cargar más productos. Toca para reintentar.</span>
                </button>
              </div>
            )}

            {/* Sentinel de Carga Progresiva (Infinite Scroll) - Exclusivo del catálogo general */}
            {mode !== "bio" && (
              <InfiniteScrollSentinel
                hasMore={hasMoreProducts}
                onLoadMore={loadMoreProducts}
                onRetry={handleRetryLoadMore}
                currentCount={filtered.length}
                totalCount={Math.max(rawFiltered.length, totalProductsCount)}
                isLoading={isLoadingMore}
                hasError={loadMoreError}
              />
            )}

            {mode === "bio" && (
              <div className="mt-8 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
                {(() => {
                  const buttonStyleId = store.bioButtonStyle || "pill-solid";
                  const { shape, type, radiusClass } = getButtonStyle(buttonStyleId);

                  const customBg = store.bioButtonColor || store.brandColor || "#1f2937";
                  const customText = store.bioButtonTextColor || "#ffffff";

                  let bg = customBg;
                  let borderColor = customBg;
                  let color = customText;
                  let extraClasses = "";

                  if (type === "solid") {
                    bg = customBg;
                    borderColor = customBg;
                    color = customText;
                  } else if (type === "outline") {
                    bg = "transparent";
                    borderColor = customBg;
                    color = store.bioButtonTextColor || customBg;
                  } else if (type === "glass") {
                    bg = finalIsDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.06)";
                    borderColor = finalIsDark
                      ? "rgba(255, 255, 255, 0.15)"
                      : "rgba(15, 23, 42, 0.12)";
                    color = store.bioButtonTextColor || (finalIsDark ? "#ffffff" : "#0f172a");
                    extraClasses = "backdrop-blur-md";
                  }

                  const hoverGlow = customBg.startsWith("linear") ? "#dc2743" : customBg;
                  const isCustomColor = !!(store.bioButtonColor || store.bioButtonTextColor);
                  const isMonochrome = type === "outline" || type === "glass" || isCustomColor;

                  return (
                    <Link
                      to="/t/$slug/{-$categoria}"
                      params={{ slug: store.slug, categoria: undefined }}
                      className={cn(
                        "relative w-full max-w-md mx-auto p-1.5 pr-6 font-extrabold uppercase text-xs tracking-widest transition-all duration-300 flex items-center shadow-md hover:scale-[1.02] active:scale-[0.98] border select-none group overflow-hidden hover:shadow-[0_0_20px_var(--hover-glow)] cursor-pointer",
                        radiusClass,
                        extraClasses,
                        bioTypography === "serif"
                          ? "font-serif-editorial font-bold"
                          : bioTypography === "rounded"
                            ? "font-sans-bloom"
                            : bioTypography === "modern"
                              ? "font-sans-vibe"
                              : "",
                      )}
                      style={
                        {
                          background: bg,
                          borderColor: borderColor,
                          color: color,
                          "--hover-glow": hoverGlow,
                        } as React.CSSProperties
                      }
                    >
                      <div className="absolute inset-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-premium-shimmer pointer-events-none" />

                      <div
                        className={cn(
                          "h-9 w-9 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-300",
                          isMonochrome ? "bg-transparent" : "bg-white rounded-full shadow-inner",
                        )}
                      >
                        <ShoppingBag
                          className={cn("h-5 w-5", isMonochrome ? "" : "text-primary")}
                        />
                      </div>
                      <span className="flex-1 text-center pr-3">Ver Catálogo Completo</span>
                    </Link>
                  );
                })()}

                {/* Módulo de Ubicación Geográfica */}
                {store.showMap !== false && store.locationLat && store.locationLng && (
                  <div
                    id="location-section"
                    className="pt-8 border-t space-y-4 scroll-mt-6"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <h3 className="text-xs font-black uppercase tracking-widest text-center text-muted-foreground flex items-center justify-center gap-2">
                      <span className="h-px w-8 bg-muted-foreground/30"></span>
                      <MapPin className="h-3.5 w-3.5 opacity-60" />
                      Nuestra Ubicación
                      <span className="h-px w-8 bg-muted-foreground/30"></span>
                    </h3>

                    <div className="max-w-md mx-auto space-y-4">
                      <div
                        className="rounded-2xl overflow-hidden border shadow-sm h-[200px] w-full relative group transition-all duration-300 hover:shadow-lg"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <iframe
                          title="Ubicación"
                          src={`https://www.openstreetmap.org/export/embed.html?bbox=${store.locationLng - 0.003}%2C${store.locationLat - 0.0015}%2C${store.locationLng + 0.003}%2C${store.locationLat + 0.0015}&layer=mapnik&marker=${store.locationLat}%2C${store.locationLng}`}
                          className="w-full h-full border-none filter grayscale-[25%] contrast-[105%] brightness-[97%] transition-all"
                        />
                      </div>

                      {store.locationAddress && (
                        <div className="space-y-2 text-center">
                          <a
                            href={`https://maps.google.com/?q=${store.locationLat},${store.locationLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex py-2.5 px-4 rounded-xl border items-center justify-center gap-2 text-xs font-black uppercase tracking-wider transition-all hover:scale-[1.01] hover:bg-muted/40 shadow-sm bg-card text-foreground"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            Ver en Google Maps
                          </a>
                          <p className="text-[11px] text-muted-foreground font-semibold px-4 leading-relaxed">
                            {store.locationAddress}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* ── Footer libro de reclamaciones ────────────── */}
      {store.libroReclamacionesActivo && (
        <div className="py-6 text-center border-t" style={{ borderColor: "var(--border)" }}>
          <button
            onClick={() => setLibroOpen(true)}
            className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors underline underline-offset-4"
            style={{ color: "var(--muted-foreground)" }}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Libro de Reclamaciones
          </button>
        </div>
      )}

      {/* ── Footer Branding Dizi ─────────────────────── */}
      {(() => {
        const showBranding = effectivePlan === "semilla" ? true : (store.showDiziBranding ?? false);
        if (!showBranding) return null;

        const isSemilla = effectivePlan === "semilla";
        const refUrl = isSemilla
          ? "https://dizi.idenza.site"
          : `https://dizi.idenza.site?ref=${store.slug}`;

        return (
          <div
            className={cn(
              "py-6 text-center flex flex-col items-center justify-center gap-1",
              !store.libroReclamacionesActivo && "border-t",
            )}
            style={!store.libroReclamacionesActivo ? { borderColor: "var(--border)" } : undefined}
          >
            <a
              href={refUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-all group"
            >
              {isSemilla ? (
                <>
                  <span className="opacity-80 group-hover:opacity-100 transition-opacity">
                    Crea tu catálogo gratis con
                  </span>
                  <span className="text-primary font-black tracking-tight group-hover:scale-105 transition-transform duration-300">
                    Dizi
                  </span>
                </>
              ) : (
                <>
                  <span className="opacity-60 group-hover:opacity-100 transition-opacity">
                    Creado con
                  </span>
                  <span className="text-primary/80 group-hover:text-primary font-bold tracking-tight">
                    Dizi
                  </span>
                </>
              )}
            </a>
          </div>
        );
      })()}

      {/* ── Modal Libro de Reclamaciones ─────────────── */}
      {libroOpen && (
        <LibroReclamacionesModal
          store={store}
          onClose={() => setLibroOpen(false)}
          themeVars={themeVars}
          cfg={cfg}
        />
      )}

      {/* ── FAB ──────────────────────────────────────── */}
      {(!isMockup || hasCartItems) && (
        <button
          onClick={() => {
            if (isMockup) {
              if (hasCartItems) {
                setCartOpen(true);
              }
              return;
            }
            if (hasCartItems) {
              setCartOpen(true);
            } else {
              supportClick();
            }
          }}
          className={cn(
            "z-40 h-14 w-14 bg-primary text-primary-foreground shadow-2xl flex items-center justify-center hover:scale-105 active:scale-95 transition-all duration-300 ease-in-out",
            isMockup ? "absolute bottom-6 right-4" : "fixed bottom-8 right-4",
            isContactStripeVisible
              ? "opacity-0 pointer-events-none scale-90 translate-y-3"
              : "opacity-100 pointer-events-auto scale-100 translate-y-0",
          )}
          style={{
            borderRadius: cfg.imgRounded === "9999px" ? "9999px" : "1rem",
            backgroundColor: "var(--primary)",
            color: "var(--primary-foreground)",
            boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.3)",
          }}
          aria-label={hasCartItems ? "Ver carrito" : "Soporte WhatsApp"}
        >
          {hasCartItems ? (
            <>
              <ShoppingBag className="h-6 w-6" />
              {cartCount > 0 && (
                <span
                  data-testid="cart-badge-count"
                  className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center border-2"
                  style={{ borderColor: "var(--primary)" }}
                >
                  {cartCount}
                </span>
              )}
            </>
          ) : (
            <MessageCircle className="h-6 w-6 opacity-70" />
          )}
        </button>
      )}

      {/* ── Cart Sheet ───────────────────────────────── */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent
          side={isMobileCart ? "bottom" : "right"}
          className={cn(
            finalIsDark ? "dark" : "",
            autoContrastEnabled && "f77-auto-contrast",
            "p-0 flex flex-col border-0",
            isMobileCart
              ? "h-[85vh] rounded-t-3xl"
              : "h-full w-full sm:max-w-md md:max-w-[420px] rounded-none border-l shadow-2xl",
          )}
          style={
            {
              backgroundColor: "var(--background)",
              color: "var(--foreground)",
              borderColor: "var(--border)",
              ...themeVars,
            } as React.CSSProperties
          }
        >
          <SheetTitle className="sr-only">Pedido</SheetTitle>
          <SheetDescription className="sr-only">
            Resumen de productos seleccionados en tu carrito de compras.
          </SheetDescription>
          {/* Header */}
          <div
            className="flex items-center gap-3 px-5 pt-5 pb-3 shrink-0 pr-12"
            style={{ borderBottom: `1px solid var(--border)` }}
          >
            <ShoppingBag className="h-5 w-5 shrink-0" style={{ color: "var(--primary-ink, var(--primary))" }} />
            <span
              className={cn(
                "flex-1 font-bold",
                cfg.headerStyle === "minimal" ? "text-sm uppercase tracking-[0.2em]" : "text-base",
              )}
              style={{ color: "var(--foreground)" }}
            >
              Tu pedido
            </span>
          </div>

          {/* Items */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
            {cartVerifyError && (
              <div
                data-testid="cart-verify-error"
                className="flex items-center justify-between gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2.5 rounded-xl"
              >
                <span>No pudimos verificar tu pedido. Revisa tu conexión.</span>
                <button
                  type="button"
                  onClick={() => {
                    setCartVerifyError(false);
                    setUnverifiedProductIds(new Set());
                  }}
                  className="shrink-0 font-bold underline underline-offset-2 text-amber-900 hover:opacity-80"
                >
                  Reintentar
                </button>
              </div>
            )}
            {isCartLoading && (
              <div
                data-testid="cart-loading"
                className="py-10 flex items-center justify-center gap-2 text-sm"
                style={{ color: "var(--muted-foreground)" }}
              >
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Cargando tu pedido...</span>
              </div>
            )}
            {!isCartLoading && cartLines.length === 0 && (
              <div
                className="py-16 text-center text-sm"
                style={{ color: "var(--muted-foreground)" }}
              >
                Tu carrito está vacío.
              </div>
            )}
            {cartLines.map((l) => {
              const itemImg = l.variationImage || getCardImageUrl(l.product.image, l.product.cardImageExt) || l.product.image;
              const lineKey = l.variationId ? `${l.productId}_${l.variationId}` : l.productId;
              const isUnavailable =
                l.status === "variante_no_disponible" || l.status === "producto_no_disponible";
              return (
                <div
                  key={lineKey}
                  data-testid={isUnavailable ? "cart-line-unavailable" : "cart-line"}
                  className={cn("p-3 space-y-2.5 transition-colors", isUnavailable && "opacity-60")}
                  style={{
                    backgroundColor: "var(--card)",
                    border: `1px solid var(--border)`,
                    borderRadius: cfg.cardRounded,
                  }}
                >
                  {/* Fila 1: Foto (64px) + Info (nombre hasta 2 líneas, opción, precio unitario) + Papelera (>=36px) */}
                  <div className="flex items-start gap-3">
                    <img
                      src={getOptimizedImageUrl(itemImg, 200)}
                      alt={l.product.name}
                      className="h-16 w-16 object-cover shrink-0"
                      style={{ borderRadius: cfg.imgRounded === "9999px" ? "9999px" : "0.5rem" }}
                      onError={(e) => handleImageError(e, [itemImg, l.product.image, NO_IMAGE_PLACEHOLDER])}
                    />
                    <div className="flex-1 min-w-0 pr-1">
                      <p
                        className={cn(
                          "text-sm font-bold line-clamp-2 leading-snug",
                          cfg.headerStyle === "minimal" ? "tracking-wide uppercase text-xs" : "",
                        )}
                        style={{ color: "var(--foreground)" }}
                        title={l.product.name}
                      >
                        {l.product.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        {l.variationName && (
                          <span className="inline-flex items-center text-[10px] font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded-md max-w-full truncate">
                            Opción: {l.variationName}
                          </span>
                        )}
                        {isUnavailable && (
                          <span className="inline-flex items-center text-[10px] font-bold text-destructive bg-destructive/10 px-1.5 py-0.5 rounded-md">
                            Ya no disponible
                          </span>
                        )}
                      </div>
                      {!isUnavailable && (
                        <div className="flex items-baseline gap-1.5 mt-1">
                          <span className="text-xs font-semibold" style={{ color: "var(--primary-ink, var(--primary))" }}>
                            {formatPrice(l.effectivePrice)} <span className="text-[10px] font-normal text-muted-foreground">c/u</span>
                          </span>
                          {l.isWholesaleApplied && l.basePrice && (
                            <span className="text-[10px] line-through text-muted-foreground">
                              {formatPrice(l.basePrice)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={() => cartRemove(store.id, l.productId, l.variationId)}
                      className="h-9 w-9 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition hover:bg-muted/30 active:scale-95 shrink-0"
                      style={{ color: "var(--muted-foreground)" }}
                      aria-label={`Eliminar ${l.product.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Fila 2: Quitar (si no disponible) o Botones de cantidad + Subtotal */}
                  {isUnavailable ? (
                    <div className="flex items-center justify-end pt-0.5">
                      <button
                        type="button"
                        onClick={() => cartRemove(store.id, l.productId, l.variationId)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-destructive/30 text-destructive hover:bg-destructive/10 transition"
                      >
                        Quitar
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between pt-0.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => cartSet(store.id, l.productId, l.qty - 1, l.variationId)}
                            className="h-9 w-9 min-h-[36px] min-w-[36px] flex items-center justify-center transition hover:opacity-80 active:scale-95"
                            style={{
                              border: `1px solid var(--border)`,
                              color: "var(--foreground)",
                              borderRadius: cfg.cardRounded,
                            }}
                            aria-label="Disminuir cantidad"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span
                            className="w-7 text-center text-sm font-black"
                            style={{ color: "var(--foreground)" }}
                          >
                            {l.qty}
                          </span>
                          <button
                            onClick={() => cartSet(store.id, l.productId, l.qty + 1, l.variationId)}
                            className="h-9 w-9 min-h-[36px] min-w-[36px] flex items-center justify-center transition hover:opacity-80 active:scale-95"
                            style={{
                              border: `1px solid var(--border)`,
                              color: "var(--foreground)",
                              borderRadius: cfg.cardRounded,
                            }}
                            aria-label="Aumentar cantidad"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="text-right">
                          <span className="text-[10px] text-muted-foreground block leading-none mb-0.5">Subtotal</span>
                          <span className="text-sm font-black" style={{ color: "var(--foreground)" }}>
                            {formatPrice(l.effectivePrice != null ? l.effectivePrice * l.qty : null)}
                          </span>
                        </div>
                      </div>

                      {/* Fila 3: Aviso de precio por mayor a todo el ancho de la tarjeta */}
                      {isWholesaleEligible(l.product, store) && (
                        <div className="w-full pt-0.5">
                          <WholesaleProgress
                            product={l.product}
                            totalProductQty={l.totalProductQty}
                            store={store}
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div
            className="shrink-0 px-5 py-4 space-y-3"
            style={{ borderTop: `1px solid var(--border)`, backgroundColor: "var(--card)" }}
          >
            {totalSavings > 0 && (
              <div
                className="space-y-1.5 pb-2 text-xs border-b"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Subtotal regular</span>
                  <span className="line-through">{formatPrice(regularTotal)}</span>
                </div>
                <div className="flex items-center justify-between font-bold text-emerald-600 dark:text-emerald-400">
                  <span className="flex items-center gap-1.5">
                    <span>Ahorro por mayor</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-emerald-500/15 border border-emerald-500/25">
                      Aplicado
                    </span>
                  </span>
                  <span>-{formatPrice(totalSavings)}</span>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span
                className={cn(
                  "text-sm",
                  cfg.headerStyle === "minimal" ? "uppercase tracking-widest text-xs" : "",
                )}
                style={{ color: "var(--muted-foreground)" }}
              >
                Total
              </span>
              <span className="text-xl font-black" style={{ color: "var(--primary-ink, var(--primary))" }}>
                {formatPrice(total)}
              </span>
            </div>
            <button
              className="w-full h-12 font-bold transition hover:opacity-90 flex items-center justify-center gap-2 text-sm"
              style={{
                backgroundColor: "var(--primary)",
                color: "var(--primary-foreground)",
                borderRadius: cfg.cardRounded,
                ...(cfg.headerStyle === "minimal"
                  ? {
                      letterSpacing: "0.15em",
                      textTransform: "uppercase" as const,
                      fontSize: "11px",
                    }
                  : {}),
              }}
              onClick={sendOrder}
              disabled={cartLines.length === 0 || isSendingOrder || isCartLoading}
            >
              <WhatsAppIcon className="h-4 w-4" />
              {isCartLoading
                ? "Cargando tu pedido..."
                : isSendingOrder
                  ? "Generando link de pedido..."
                  : "Enviar pedido por WhatsApp"}
            </button>
            {isInAppBrowser() && (
              <div
                className="text-[10px] text-amber-700 bg-amber-50/80 border border-amber-200 p-2.5 rounded-xl text-left leading-normal flex items-start gap-1.5 shadow-xs"
                style={{
                  borderRadius: cfg.cardRounded,
                }}
              >
                <span className="text-xs shrink-0">⚠️</span>
                <div>
                  <strong>¿La redirección falla?</strong> Toca los <strong>3 puntos (...)</strong>{" "}
                  arriba a la derecha y elige <strong>"Abrir en el navegador"</strong> para poder
                  enviar tu pedido.
                </div>
              </div>
            )}
            {cartLines.length > 0 && (
              <button
                onClick={() => cartClear(store.id)}
                className="w-full text-xs flex items-center justify-center gap-1 transition hover:opacity-60"
                style={{ color: "var(--muted-foreground)" }}
              >
                <Trash2 className="h-3 w-3" /> Vaciar carrito
              </button>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Filter Drawer (diferido con lazyWithRetry; queda montado tras abrir para animación de cierre) ── */}
      {(hasOpenedFilter || isFilterOpen) && (
        <React.Suspense fallback={null}>
          <CatalogFilterDrawer
            open={isFilterOpen}
            onOpenChange={setIsFilterOpen}
            themeVars={themeVars}
            cardRounded={cfg.cardRounded}
            headerStyle={cfg.headerStyle}
            categories={visibleCategories}
            showCategoryFilter={showCategoryBar}
            activeCat={activeCat}
            setActiveCat={setActiveCat}
            parseCategoryName={parseCategoryName}
            hasPriceFilter={hasPriceFilter}
            hasActivePriceFilter={!!activePriceFilter}
            onResetPriceFilter={() => setPriceRange(null)}
            priceFilterSlot={
              hasPriceFilter ? (
                <PriceRangeSlider
                  min={priceMin}
                  max={priceMax}
                  value={activePriceFilter ?? [priceMin, priceMax]}
                  onChange={(next) =>
                    setPriceRange(next ? normalizePriceRange(next[0], next[1], priceBounds) : null)
                  }
                  onReset={() => setPriceRange(null)}
                />
              ) : null
            }
            drawerCount={
              !isNarrowing && totalProductsCount > rawFiltered.length
                ? totalProductsCount
                : activeCat !== "all" &&
                    activeCat !== "sale" &&
                    !query.trim() &&
                    !activePriceFilter &&
                    expectedCategoryCount !== undefined
                  ? expectedCategoryCount
                  : rawFiltered.length
            }
          />
        </React.Suspense>
      )}

      {/* ── Product Detail Sheet ─────────────────────── */}
      <Sheet
        open={!!viewingProduct}
        onOpenChange={(v) => {
          if (!v) {
            setViewingProduct(null);
            setSelectedVariation(undefined);
            setOptionsHighlighted(false);
          }
        }}
      >
        <SheetContent
          side="bottom"
          className={cn(
            finalIsDark ? "dark" : "",
            autoContrastEnabled && "f77-auto-contrast",
            "h-[92vh] rounded-t-3xl p-0 overflow-hidden flex flex-col border-0 md:top-1/2 md:left-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:bottom-auto md:right-auto md:h-[70vh] md:max-w-3xl md:w-full md:rounded-3xl md:border md:shadow-2xl",
          )}
          style={
            {
              backgroundColor: "var(--background)",
              color: "var(--foreground)",
              ...themeVars,
            } as React.CSSProperties
          }
        >
          <SheetTitle className="sr-only">
            {viewingProduct ? viewingProduct.name : "Detalle de Producto"}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {viewingProduct && viewingProduct.description
              ? cleanDescription(viewingProduct.description)
              : "Detalle del producto seleccionado."}
          </SheetDescription>
          {viewingProduct && (() => {
            const displayedImage = selectedVariation?.image || viewingProduct.image;
            const displayedPrice =
              selectedVariation?.price !== null && selectedVariation?.price !== undefined
                ? selectedVariation.price
                : viewingProduct.price;

            return (
            <div className="flex flex-col h-full md:flex-row md:overflow-hidden">
              {/* Image — adaptable height on mobile (R5), full height on desktop (R2) */}
              <div
                className="relative shrink-0 bg-background overflow-hidden w-full h-[32vh] max-h-[36vh] min-h-[160px] md:h-full md:max-h-none md:w-1/2"
                style={{
                  backgroundColor: "var(--background)",
                }}
              >
                {/* Close button (aspita) - Hidden on desktop since sheet renders one in top-right */}
                <button
                  onClick={() => {
                    setViewingProduct(null);
                    setSelectedVariation(undefined);
                    setOptionsHighlighted(false);
                  }}
                  className="absolute top-4 right-4 z-50 h-10 w-10 flex items-center justify-center bg-black/20 backdrop-blur-md text-white hover:bg-black/40 transition-all shadow-md cursor-pointer md:hidden"
                  style={{ borderRadius: cfg.cardRounded }}
                  title="Cerrar vista"
                >
                  <X className="h-6 w-6" />
                </button>

                {/* Blurred background backdrop to fill the container nicely without cropping the main product */}
                <img
                  src={getOptimizedImageUrl(
                    getCardImageUrl(displayedImage, viewingProduct?.cardImageExt) ||
                    NO_IMAGE_PLACEHOLDER,
                    400
                  )}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover blur-2xl opacity-90 select-none pointer-events-none scale-110"
                  aria-hidden="true"
                  onError={(e) => handleImageError(e, getCardImageFallbackCandidates(displayedImage))}
                />

                <img
                  src={getOptimizedImageUrl(
                    displayedImage ||
                    NO_IMAGE_PLACEHOLDER,
                    800
                  )}
                  alt={viewingProduct.name}
                  className="relative z-10 h-full w-full object-contain cursor-pointer transition-all duration-300"
                  onClick={() => {
                    const imgUrl = displayedImage;
                    if (imgUrl) setZoomImage({ src: imgUrl, title: selectedVariation ? `${viewingProduct.name} (${selectedVariation.name})` : viewingProduct.name });
                  }}
                  decoding="async"
                  onError={(e) => handleImageError(e, [displayedImage, NO_IMAGE_PLACEHOLDER])}
                />

                {/* Floating Zoom Indicator Button (Lupa) */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const imgUrl = displayedImage;
                    if (imgUrl) setZoomImage({ src: imgUrl, title: selectedVariation ? `${viewingProduct.name} (${selectedVariation.name})` : viewingProduct.name });
                  }}
                  className="absolute bottom-3 right-3 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/75 backdrop-blur-md text-white text-xs font-semibold hover:bg-black/90 transition-all shadow-xl border border-white/20 active:scale-95 cursor-pointer"
                  title="Ampliar flyer / foto en HD"
                >
                  <ZoomIn className="h-4 w-4 text-white animate-pulse" />
                  <span>Toca para ampliar</span>
                </button>

                {/* Dark overlay for dark themes */}
                {effectiveIsDark && (
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent pointer-events-none" />
                )}

                {/* Hardware-accelerated brightness reduction overlay instead of expensive CSS filter */}
                {effectiveIsDark && (cfg.layout === "overlay" || cfg.layout === "magazine") && (
                  <div className="absolute inset-0 bg-black/15 pointer-events-none" />
                )}

                {/* Sale badge — style adapts to model */}
                {viewingProduct.isOnSale &&
                  (cfg.layout === "magazine" ? (
                    <span className="absolute top-4 left-4 z-20 text-[10px] font-bold tracking-[0.2em] uppercase border border-white/60 text-white px-3 py-1 backdrop-blur">
                      {getOfferBadgeText(displayedPrice, viewingProduct.originalPrice, store.showDiscountPct).toUpperCase()}
                    </span>
                  ) : cfg.layout === "overlay" ? (
                    <span className="absolute top-3 left-3 z-20 bg-red-500 text-white text-[10px] font-bold px-2 py-1 rounded-full">
                      {getOfferBadgeText(displayedPrice, viewingProduct.originalPrice, store.showDiscountPct).toUpperCase()}
                    </span>
                  ) : (
                    <span className="absolute top-3 left-3 z-20 inline-flex items-center gap-1 bg-red-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow">
                      <Flame className="h-3 w-3" /> {getOfferBadgeText(displayedPrice, viewingProduct.originalPrice, store.showDiscountPct)}
                    </span>
                  ))}

              </div>

              {/* Right Column: Content + Actions (R1, R2) */}
              <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden md:w-1/2 md:!h-full">
                <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 sm:space-y-4">
                  {/* Title & Price - Always rendered together in content section */}
                  <div className="space-y-1">
                    <h3
                      className={cn(
                        "font-extrabold text-xl leading-tight",
                        cfg.headerStyle === "minimal"
                          ? "font-light tracking-widest uppercase text-lg"
                          : "",
                      )}
                      style={{ color: "var(--foreground)" }}
                    >
                      {viewingProduct.name}
                    </h3>
                    <div className="flex items-baseline gap-2 pt-0.5 flex-wrap">
                      <span
                        className={cn(
                          "font-black text-2xl",
                          cfg.headerStyle === "minimal" ? "font-light tracking-wider" : "",
                        )}
                        style={{ color: "var(--primary-ink, var(--primary))" }}
                      >
                        {formatPrice(displayedPrice)}
                      </span>
                      {viewingProduct.isOnSale &&
                        viewingProduct.originalPrice &&
                        displayedPrice &&
                        viewingProduct.originalPrice > displayedPrice && (
                          <>
                            <span className="text-sm line-through text-muted-foreground font-normal">
                              {formatPrice(viewingProduct.originalPrice)}
                            </span>
                            {store.showDiscountPct && (() => {
                              const d = getDiscount(displayedPrice, viewingProduct.originalPrice);
                              if (!d) return null;
                              return (
                                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded-md">
                                  Ahorras {formatPrice(d.saved)}
                                </span>
                              );
                            })()}
                          </>
                        )}
                    </div>
                  </div>

                  {/* Tabla de precios por mayor (RF-42.4) */}
                  <WholesaleTable product={viewingProduct} store={store} />

                  {/* ── Variaciones / Opciones del Producto ── */}
                  {viewingProduct.variations && viewingProduct.variations.length > 0 && (
                    <div
                      ref={optionsSectionRef}
                      className={cn(
                        "space-y-2 pt-1 border-t border-zinc-100 dark:border-zinc-800 rounded-xl transition-all",
                        optionsHighlighted && "ring-2 ring-primary ring-offset-2 p-2 bg-primary/5 animate-pulse"
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={cn(
                            "text-xs font-bold uppercase tracking-widest",
                            cfg.headerStyle === "minimal"
                              ? "tracking-[0.3em]"
                              : "",
                          )}
                          style={{ color: "var(--primary-ink, var(--primary))" }}
                        >
                          Opciones Disponibles
                        </p>
                        {optionsHighlighted && (
                          <span
                            role="alert"
                            data-testid="choose-option-alert"
                            className="text-xs font-semibold text-primary"
                          >
                            Elige una opción para agregar
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {/* Opción Base / Principal */}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVariation(null);
                            setOptionsHighlighted(false);
                          }}
                          className={cn(
                            "flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-all cursor-pointer select-none",
                            selectedVariation === null
                              ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary font-bold"
                              : "border-zinc-200 dark:border-zinc-800 text-muted-foreground hover:border-zinc-400 bg-zinc-50/50 dark:bg-zinc-900/30 font-medium",
                          )}
                        >
                          {viewingProduct.image && (
                            <img
                              src={getCardImageUrl(viewingProduct.image, viewingProduct.cardImageExt) || viewingProduct.image}
                              alt={viewingProduct.name}
                              className="w-5 h-5 rounded-md object-cover border border-zinc-200 dark:border-zinc-700"
                            />
                          )}
                          <span>Principal</span>
                        </button>

                        {/* Opciones adicionales */}
                        {viewingProduct.variations.map((v) => {
                          const isSelected = selectedVariation?.id === v.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setSelectedVariation(v);
                                setOptionsHighlighted(false);
                              }}
                              className={cn(
                                "flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-all cursor-pointer select-none",
                                isSelected
                                  ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary font-bold"
                                  : "border-zinc-200 dark:border-zinc-800 text-muted-foreground hover:border-zinc-400 bg-zinc-50/50 dark:bg-zinc-900/30 font-medium",
                              )}
                            >
                              {v.image && (
                                <img
                                  src={toCdnUrl(v.image)}
                                  alt={v.name}
                                  className="w-5 h-5 rounded-md object-cover border border-zinc-200 dark:border-zinc-700"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).style.display = "none";
                                  }}
                                />
                              )}
                              <span>{v.name}</span>
                              {v.price !== null &&
                                v.price !== undefined &&
                                v.price !== viewingProduct.price && (
                                  <span className="text-[10px] opacity-80 font-normal">
                                    ({formatPrice(v.price)})
                                  </span>
                                )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Description */}
                  {cleanDescription(viewingProduct.description) && (
                    <div>
                      <p
                        className={cn(
                          "text-xs font-bold mb-1",
                          cfg.headerStyle === "minimal"
                            ? "tracking-[0.3em] uppercase"
                            : "tracking-widest uppercase",
                        )}
                        style={{ color: "var(--primary-ink, var(--primary))" }}
                      >
                        Descripción
                      </p>
                      <p
                        className="text-sm leading-relaxed whitespace-pre-line"
                        style={{
                          color: "var(--foreground)",
                          opacity: effectiveIsDark ? 0.85 : 0.75,
                        }}
                      >
                        {cleanDescription(viewingProduct.description)}
                      </p>
                    </div>
                  )}

                  {/* Category */}
                  {showCategoryBar && (
                  <div>
                    <p
                      className="text-xs font-bold uppercase tracking-widest mb-1"
                      style={{ color: "var(--primary-ink, var(--primary))" }}
                    >
                      Categoría
                    </p>
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold"
                      style={{
                        backgroundColor: "var(--primary)" + "25",
                        color: "var(--primary-ink, var(--primary))",
                        borderRadius: cfg.cardRounded,
                        border: `1px solid var(--primary-ink, var(--primary))`,
                        borderColor: "var(--primary)" + "50",
                      }}
                    >
                      {(() => {
                        const cat = store.categories.find(
                          (c) => c.id === viewingProduct.categoryId,
                        );
                        if (!cat) return "";
                        const { label, iconKey } = parseCategoryName(cat.name);
                        return (
                          <>
                            {spec.iconosCategoria &&
                              iconKey && (
                                <CategoryIcon iconKey={iconKey} className="h-3.5 w-3.5 shrink-0" />
                              )}
                            <span>{label}</span>
                          </>
                        );
                      })()}
                    </span>
                  </div>
                  )}

                  
                </div>

                {/* Action footer — fixed at bottom (R1, R2, R3) */}
                <div
                  className="border-t px-4 sm:px-5 py-3 sm:py-4 flex gap-2 sm:gap-3 shrink-0 z-10"
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                    paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))",
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => shareProduct(viewingProduct, e)}
                    className="h-12 w-12 shrink-0 flex items-center justify-center border transition hover:opacity-80 cursor-pointer shadow-xs"
                    style={{
                      borderRadius: cfg.cardRounded,
                      borderColor: "var(--border)",
                      color: "var(--foreground)",
                      backgroundColor: "var(--card)",
                    }}
                    title="Compartir enlace de este producto"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                  <button
                    className="flex-1 h-12 gap-1.5 sm:gap-2 font-semibold text-xs sm:text-sm flex items-center justify-center border transition hover:opacity-80 cursor-pointer"
                    style={{
                      borderRadius: cfg.cardRounded,
                      borderColor: "var(--primary-ink, var(--primary))",
                      color: "var(--primary-ink, var(--primary))",
                      backgroundColor: "transparent",
                      ...(cfg.headerStyle === "minimal"
                        ? { letterSpacing: "0.15em", textTransform: "uppercase", fontSize: "11px" }
                        : {}),
                    }}
                    onClick={() => {
                      const varSuffix = selectedVariation ? ` (Opción: ${selectedVariation.name})` : "";
                      consultProduct(`${viewingProduct.name}${varSuffix}`, viewingProduct.id);
                      setViewingProduct(null);
                      setSelectedVariation(undefined);
                      setOptionsHighlighted(false);
                    }}
                  >
                    <WhatsAppIcon className="h-4 w-4" />
                    Consultar
                  </button>
                  <button
                    className="flex-1 h-12 gap-2 font-bold text-sm flex items-center justify-center whitespace-nowrap transition hover:opacity-90 shadow-lg"
                    style={{
                      borderRadius: cfg.cardRounded,
                      backgroundColor: "var(--primary)",
                      color: "var(--primary-foreground)",
                      ...(cfg.headerStyle === "minimal"
                        ? {
                            letterSpacing: "0.15em",
                            textTransform: "uppercase" as const,
                            fontSize: "11px",
                          }
                        : {}),
                    }}
                    onClick={() => {
                      if (viewingProduct.variations && viewingProduct.variations.length > 0 && selectedVariation === undefined) {
                        optionsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                        setOptionsHighlighted(true);
                        toast("Elige una opción para agregar", { position: "top-center" });
                        setTimeout(() => setOptionsHighlighted(false), 2000);
                        return;
                      }
                      cartAdd(store.id, viewingProduct.id, selectedVariation || undefined, {
                        name: viewingProduct.name,
                        image: viewingProduct.image,
                      });
                      recordStoreEvent({
                        storeId: store.id,
                        eventType: "add_to_cart",
                        productId: viewingProduct.id,
                        isMockup,
                        isOwner: isLoggedInStoreOwner(store.id),
                      });
                      setViewingProduct(null);
                      setSelectedVariation(undefined);
                      setOptionsHighlighted(false);
                      setCartOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4 shrink-0" />
                    <span>Añadir<span className="hidden min-[400px]:inline btn-cart-text-rest"> al carrito</span></span>
                  </button>
                </div>
              </div>
            </div>
            );
          })()}
        </SheetContent>
      </Sheet>


      {/* ── In-App Browser Help Modal (TikTok/Instagram) ── */}
      {showInAppHelpModal && (
        <div
          onClick={() => setShowInAppHelpModal(false)}
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--border)",
              color: "var(--foreground)",
            }}
            className="border rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5 relative animate-in zoom-in-95 duration-200"
          >
            {/* Close button */}
            <button
              onClick={() => setShowInAppHelpModal(false)}
              style={{
                backgroundColor: "color-mix(in srgb, var(--foreground) 8%, transparent)",
                color: "var(--foreground)",
              }}
              className="absolute top-4 right-4 h-8 w-8 rounded-full flex items-center justify-center transition hover:opacity-80 cursor-pointer z-10"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Icon & Title */}
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
                <Info className="h-5 w-5 text-amber-600 dark:text-amber-500" />
              </div>
              <div>
                <h3 style={{ color: "var(--card-foreground)" }} className="font-extrabold text-base">
                  Envío bloqueado por TikTok/Instagram
                </h3>
                <p style={{ color: "var(--muted-foreground)" }} className="text-xs">
                  Sigue estos sencillos pasos para completar tu pedido:
                </p>
              </div>
            </div>

            {/* Visual Guide Steps */}
            <div
              style={{
                backgroundColor: "color-mix(in srgb, var(--foreground) 4%, transparent)",
                borderColor: "var(--border)",
                color: "var(--foreground)",
              }}
              className="border rounded-2xl p-4 space-y-3.5 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold shrink-0 mt-0.5">
                  1
                </span>
                <div>
                  Toca los <strong>tres puntos (...)</strong> en la esquina superior derecha de tu
                  pantalla.
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold shrink-0 mt-0.5">
                  2
                </span>
                <div>
                  Selecciona la opción <strong>"Abrir en el navegador"</strong> (o{" "}
                  <em>"Open in browser"</em>).
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px] font-bold shrink-0 mt-0.5">
                  3
                </span>
                <div>
                  ¡Listo! Tu catálogo se abrirá en Chrome/Safari y podrás presionar{" "}
                  <strong>"Enviar pedido por WhatsApp"</strong> sin bloqueos.
                </div>
              </div>
            </div>

            {/* Copiar pedido banner */}
            <div className="space-y-2">
              <p style={{ color: "var(--muted-foreground)" }} className="text-[10px] font-bold uppercase tracking-wider text-center">
                O copia el texto del pedido y envíalo manualmente:
              </p>
              <button
                onClick={() => {
                  if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard
                      .writeText(pendingOrderMsg)
                      .then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      })
                      .catch(() => {
                        fallbackCopy(pendingOrderMsg);
                      });
                  } else {
                    fallbackCopy(pendingOrderMsg);
                  }
                }}
                style={{
                  backgroundColor: copied ? "color-mix(in srgb, #16a34a 12%, transparent)" : "var(--card)",
                  borderColor: copied ? "#16a34a" : "var(--border)",
                  color: copied ? "#16a34a" : "var(--foreground)",
                }}
                className="w-full h-11 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 border transition cursor-pointer"
              >
                {copied ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
                    ¡Mensaje Copiado al Portapapeles!
                  </>
                ) : (
                  <>
                    <ClipboardList className="h-4 w-4 opacity-70" />
                    Copiar texto del pedido
                  </>
                )}
              </button>
            </div>

            {/* Footer Buttons */}
            <div className="flex gap-2.5 pt-2">
              <button
                onClick={() => setShowInAppHelpModal(false)}
                style={{
                  borderColor: "var(--border)",
                  color: "var(--foreground)",
                }}
                className="flex-1 h-12 rounded-2xl border text-xs font-bold transition hover:bg-accent cursor-pointer"
              >
                Cerrar
              </button>
              <button
                onClick={() => {
                  const targetPhone = pendingOrderSeller?.phone || store.phone;
                  const waUrl = buildWaUrl(targetPhone, pendingOrderMsg);
                  setSuccessOrderUrl(waUrl);
                  window.open(waUrl, "_blank");
                  setShowInAppHelpModal(false);
                  cartClear(store.id);
                  setCartOpen(false);
                  setViewingProduct(null);
                  setShowSuccessModal(true);
                }}
                style={{
                  backgroundColor: "var(--primary)",
                  color: "var(--primary-foreground)",
                }}
                className="flex-[1.5] h-12 rounded-2xl font-bold text-xs transition hover:opacity-90 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <WhatsAppIcon className="h-4 w-4" />
                {pendingOrderSeller?.name ? `Escribir a ${pendingOrderSeller.name}` : "Intentar continuar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Success and Viral Loop Modal ── */}
      {showSuccessModal && (
        <div
          onClick={() => setShowSuccessModal(false)}
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--border)",
              color: "var(--foreground)",
            }}
            className="border rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5 relative animate-in zoom-in-95 duration-200"
          >
            {/* Close button */}
            <button
              onClick={() => setShowSuccessModal(false)}
              style={{
                backgroundColor: "color-mix(in srgb, var(--foreground) 8%, transparent)",
                color: "var(--foreground)",
              }}
              className="absolute top-4 right-4 h-8 w-8 rounded-full flex items-center justify-center transition hover:opacity-80 cursor-pointer z-10"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Icon & Title */}
            <div className="flex flex-col items-center text-center space-y-3 pt-2">
              <div className="relative flex items-center justify-center">
                <span className="animate-ping absolute inline-flex h-12 w-12 rounded-full bg-green-400 opacity-20"></span>
                <span className="animate-pulse absolute inline-flex h-16 w-16 rounded-full bg-green-400 opacity-10"></span>
                <div className="h-14 w-14 rounded-full bg-green-100 dark:bg-green-950/30 flex items-center justify-center shrink-0 border border-green-200/30 dark:border-green-900/30">
                  <CheckCircle2 className="h-7 w-7 text-green-600 dark:text-green-400" />
                </div>
              </div>
              <div className="space-y-1">
                <h3 style={{ color: "var(--card-foreground)" }} className="font-extrabold text-lg">
                  ¡Pedido enviado a WhatsApp!
                </h3>
                <p style={{ color: "var(--muted-foreground)" }} className="text-xs px-2 leading-relaxed">
                  Recuerda presionar el botón de{" "}
                  <strong style={{ color: "var(--foreground)" }}>"Enviar"</strong> en el chat
                  de WhatsApp que se acaba de abrir para completar tu pedido.
                </p>
              </div>
            </div>

            {/* Recovery block */}
            <div className="space-y-2">
              <button
                onClick={() => {
                  if (successOrderUrl) {
                    window.open(successOrderUrl, "_blank");
                  }
                }}
                className="w-full h-11 rounded-2xl bg-[#25D366] hover:bg-[#20ba5a] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm shadow-[#25D366]/20 transition cursor-pointer"
              >
                <WhatsAppIcon className="h-4 w-4" />
                ¿No se abrió WhatsApp? Volver a intentar
              </button>
              {successOrderDetailUrl && (
                <a
                  href={successOrderDetailUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-10 rounded-2xl border font-bold text-xs flex items-center justify-center gap-2 transition hover:bg-accent"
                  style={{ borderColor: "var(--border)", color: "var(--foreground)" }}
                >
                  <ClipboardList className="h-4 w-4 opacity-80" />
                  Ver link de pedido detallado
                </a>
              )}
            </div>

            {/* Tarjeta del Loop Viral (Creación de Tiendas) - Solo para tiendas Semilla */}
            {effectivePlan === "semilla" && (
              <div
                style={{
                  borderColor: `${primaryColor}20`,
                  backgroundColor: `${primaryColor}06`,
                }}
                className="border rounded-2xl p-5 space-y-3.5 flex flex-col items-center text-center animate-in fade-in duration-300"
              >
                <div
                  style={{ backgroundColor: `${primaryColor}15` }}
                  className="h-9 w-9 rounded-full flex items-center justify-center shrink-0"
                >
                  <Sparkles style={{ color: primaryColor }} className="h-4 w-4" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-extrabold text-xs text-zinc-800 dark:text-zinc-200">
                    ¿Quieres vender con un catálogo como este?
                  </h4>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-normal px-2">
                    Crea tu propia tienda gratis en{" "}
                    <strong className="text-zinc-700 dark:text-zinc-300">Dizi</strong> en 2 minutos
                    y automatiza tus pedidos por WhatsApp.
                  </p>
                </div>
                <button
                  onClick={() => {
                    const refUrl = `https://dizi.idenza.site/register?ref=${store.slug}`;
                    window.open(refUrl, "_blank");
                  }}
                  style={{
                    backgroundColor: primaryColor,
                    boxShadow: `0 4px 12px ${primaryColor}25`,
                  }}
                  className="w-full h-10 rounded-xl font-bold text-xs text-white transition hover:opacity-95 active:scale-98 flex items-center justify-center cursor-pointer"
                >
                  Crear mi catálogo gratis
                </button>
              </div>
            )}

            {/* Close footer button */}
            <div className="pt-1">
              <button
                onClick={() => setShowSuccessModal(false)}
                className="w-full h-11 rounded-2xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-bold transition text-zinc-700 dark:text-zinc-300 flex items-center justify-center cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── High-Res Interactive Image Zoom Modal (diferido) ─────────── */}
      {zoomImage && (
        <React.Suspense fallback={null}>
          <ImageZoomModal
            isOpen={!!zoomImage}
            onClose={() => setZoomImage(null)}
            src={zoomImage.src}
            title={zoomImage.title}
          />
        </React.Suspense>
      )}

      {/* ── Selector de Vendedores (F39, diferido) ────────────────────── */}
      {sellerPickerOpen && (
        <React.Suspense fallback={null}>
          <SellerPicker
            open={sellerPickerOpen}
            onClose={() => {
              setSellerPickerOpen(false);
              setSellerPickerAction(null);
            }}
            sellers={activeSellers}
            onSelectSeller={(seller) => {
              setSellerPickerOpen(false);
              if (sellerPickerAction) {
                executeSellerAction(seller, sellerPickerAction);
                setSellerPickerAction(null);
              }
            }}
          />
        </React.Suspense>
      )}
    </div>
  );
}

/* ── LibroReclamacionesModal ─────────────────────────────────────────────
   Conforme a:
   · Ley N° 29571 — Código de Protección y Defensa del Consumidor
   · DS N° 011-2011-PCM y DS N° 006-2014-PCM (Reglamento LR)
   · DS N° 101-2022-PCM (Anexo I actualizado, plazo 15 días hábiles)
   · Ley N° 31435 y Ley N° 32495 (plataformas digitales, nov. 2025)
   · Resolución SPC-INDECOPI N° 0272-2024
──────────────────────────────────────────────────────────────────────── */
interface TicketData {
  id: string;
  numeroCorrelativo: number;
  fecha: string;
  // Sección A
  empresaNombre: string;
  empresaRuc: string;
  empresaDireccion: string;
  empresaUrl: string;
  // Sección B
  consumidorNombre: string;
  consumidorTipoDoc: string;
  consumidorNumDoc: string;
  consumidorDomicilio: string;
  consumidorTelefono: string;
  consumidorEmail: string;
  esMenorEdad: boolean;
  tutorNombre: string;
  tutorNumDoc: string;
  // Sección C
  bienDescripcion: string;
  bienMonto: string;
  // Sección D
  tipo: "queja" | "reclamo";
  descripcion: string;
  pedidoConsumidor: string;
}

/* Helper: campo de input con label */
function LRField({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && (
        <p className="text-[11px] text-red-500 flex items-center gap-1">
          <span>⚠</span> {error}
        </p>
      )}
    </div>
  );
}

const INPUT_STYLE: React.CSSProperties = {
  width: "100%",
  borderRadius: "0.625rem",
  padding: "0.6rem 0.75rem",
  fontSize: "0.875rem",
  outline: "none",
  border: "1px solid var(--border)",
  backgroundColor: "var(--card)",
  color: "var(--foreground)",
};

function LRInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} style={INPUT_STYLE} />;
}
function LRTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} style={{ ...INPUT_STYLE, resize: "vertical", minHeight: "80px" }} />;
}

function LibroReclamacionesModal({
  store,
  onClose,
  themeVars,
  cfg,
}: {
  store: Store;
  onClose: () => void;
  themeVars: React.CSSProperties;
  cfg: ModelConfig;
}) {
  // Sección B
  const [nombre, setNombre] = useState("");
  const [tipoDoc, setTipoDoc] = useState<"DNI" | "CE" | "Pasaporte" | "RUC">("DNI");
  const [numDoc, setNumDoc] = useState("");
  const [domicilio, setDomicilio] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [esMenor, setEsMenor] = useState(false);
  const [tutorNombre, setTutorNombre] = useState("");
  const [tutorDoc, setTutorDoc] = useState("");
  // Sección C
  const [bienDesc, setBienDesc] = useState("");
  const [bienMonto, setBienMonto] = useState("");
  // Sección D
  const [tipo, setTipo] = useState<"queja" | "reclamo">("reclamo");
  const [descripcion, setDescripcion] = useState("");
  const [pedido, setPedido] = useState("");
  // Control
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [sending, setSending] = useState(false);
  const [ticket, setTicket] = useState<TicketData | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const año = new Date().getFullYear();
  const numFormatted = ticket
    ? `N° ${String(ticket.numeroCorrelativo).padStart(4, "0")}-${año}`
    : "";

  // ── Validaciones de seguridad ────────────────────────────────
  const val = {
    // Nombre: mínimo 2 palabras, solo letras/espacios/tildes, sin repetición absurda
    nombre: (v: string) => {
      const t = v.trim();
      if (t.length < 5) return "Ingresa tu nombre completo";
      if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s'-]+$/.test(t)) return "Solo letras, sin números ni símbolos";
      if (t.split(/\s+/).filter(Boolean).length < 2) return "Escribe nombre y apellido";
      if (/(.)\1{3,}/.test(t.replace(/\s/g, ""))) return "Nombre no válido";
      return "";
    },
    // Documento según tipo
    numDoc: (v: string, tipo: string) => {
      const t = v.trim();
      if (!t) return "Campo requerido";
      if (tipo === "DNI") {
        if (!/^\d{8}$/.test(t)) return "El DNI debe tener exactamente 8 dígitos";
        if (/^(\d)\1{7}$/.test(t)) return "DNI no válido";
      }
      if (tipo === "CE") {
        if (!/^\d{9,12}$/.test(t)) return "El CE debe tener 9 a 12 dígitos";
      }
      if (tipo === "RUC") {
        if (!/^\d{11}$/.test(t)) return "El RUC debe tener exactamente 11 dígitos";
        if (!/^(10|15|16|17|20)/.test(t))
          return "RUC no válido (debe iniciar con 10, 15, 16, 17 o 20)";
      }
      if (tipo === "Pasaporte") {
        if (!/^[a-zA-Z0-9]{6,12}$/.test(t)) return "Pasaporte: 6 a 12 caracteres alfanuméricos";
      }
      return "";
    },
    // Teléfono peruano opcional (9 dígitos si se llena)
    telefono: (v: string) => {
      const t = v.trim();
      if (!t) return "";
      if (!/^\d{7,12}$/.test(t)) return "Teléfono: 7 a 12 dígitos";
      if (/^(\d)\1{6,}$/.test(t)) return "Teléfono no válido";
      return "";
    },
    // Email básico si se llena
    email: (v: string) => {
      const t = v.trim();
      if (!t) return "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t)) return "Correo electrónico no válido";
      return "";
    },
    // Texto libre: mínimo chars, sin spam de caracteres
    texto: (v: string, min = 20, label = "campo") => {
      const t = v.trim();
      if (t.length < min) return `Mínimo ${min} caracteres para ${label}`;
      if (/(.)\1{4,}/.test(t)) return "Texto no válido (caracteres repetidos)";
      // Detectar palabras repetidas más de 3 veces seguidas
      if (/(\b\w+\b)(\s+\1){3,}/i.test(t)) return "Por favor describe con más detalle";
      return "";
    },
  };

  const errNombre = val.nombre(nombre);
  const errNumDoc = val.numDoc(numDoc, tipoDoc);
  const errTelefono = val.telefono(telefono);
  const errEmail = val.email(email);
  const errTutorNombre = esMenor ? val.nombre(tutorNombre) : "";
  const errTutorDoc = esMenor ? val.numDoc(tutorDoc, "DNI") : "";
  const errDescripcion = val.texto(descripcion, 20, "la descripción");
  const errPedido = val.texto(pedido, 10, "el pedido");

  const canStep1 =
    !errNombre &&
    !errNumDoc &&
    !errTelefono &&
    !errEmail &&
    nombre.trim() &&
    numDoc.trim() &&
    (!esMenor || (!errTutorNombre && !errTutorDoc && tutorNombre.trim() && tutorDoc.trim()));
  const parsedBienMonto = parsePriceInput(bienMonto);
  const canStep2 = !errDescripcion && !errPedido && descripcion.trim() && pedido.trim() && parsedBienMonto.ok;

  const handleSubmit = async () => {
    if (!canStep2) return;
    setErrorMsg("");
    setSending(true);
    try {
      const { data, error: rpcError } = await publicRpc("insert_reclamacion", {
        p_tenant_id: store.id,
        p_consumidor_nombre: nombre.trim(),
        p_consumidor_tipo_doc: tipoDoc,
        p_consumidor_num_doc: numDoc.trim(),
        p_consumidor_domicilio: domicilio.trim() || null,
        p_consumidor_telefono: telefono.trim() || null,
        p_consumidor_email: email.trim() || null,
        p_es_menor_edad: esMenor,
        p_tutor_nombre: tutorNombre.trim() || null,
        p_tutor_num_doc: tutorDoc.trim() || null,
        p_bien_descripcion: bienDesc.trim() || null,
        p_bien_monto: (() => {
          const parsed = parsePriceInput(bienMonto);
          if (!parsed.ok) return null;
          return parsed.value;
        })(),
        p_tipo: tipo,
        p_descripcion: descripcion.trim(),
        p_pedido_consumidor: pedido.trim(),
      });
      if (rpcError) throw rpcError;
      const row = Array.isArray(data) ? data[0] : data;
      setTicket({
        id: row.id,
        numeroCorrelativo: row.numero_correlativo,
        fecha: row.fecha,
        empresaNombre: row.empresa_nombre ?? store.name,
        empresaRuc: row.empresa_ruc ?? "",
        empresaDireccion: row.empresa_direccion ?? "",
        empresaUrl: row.empresa_url ?? "",
        consumidorNombre: nombre.trim(),
        consumidorTipoDoc: tipoDoc,
        consumidorNumDoc: numDoc.trim(),
        consumidorDomicilio: domicilio.trim(),
        consumidorTelefono: telefono.trim(),
        consumidorEmail: email.trim(),
        esMenorEdad: esMenor,
        tutorNombre: tutorNombre.trim(),
        tutorNumDoc: tutorDoc.trim(),
        bienDescripcion: bienDesc.trim(),
        bienMonto: bienMonto,
        tipo,
        descripcion: descripcion.trim(),
        pedidoConsumidor: pedido.trim(),
      });
    } catch (err) {
      console.error("[LibroReclamaciones]", err);
      setErrorMsg("Error al registrar. Por favor intenta nuevamente o recarga la página.");
    } finally {
      setSending(false);
    }
  };

  const handlePrint = async () => {
    if (!ticket) return;
    const num = `N° ${String(ticket.numeroCorrelativo).padStart(4, "0")}-${new Date().getFullYear()}`;
    const fecha = new Date(ticket.fecha).toLocaleString("es-PE", {
      dateStyle: "long",
      timeStyle: "short",
    });

    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

    const W = 210;
    const margin = 14;
    const contentW = W - margin * 2;
    let y = 0;

    // ── Cabecera azul ──────────────────────────────────────────
    doc.setFillColor(30, 58, 95);
    doc.rect(0, 0, W, 42, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold");
    doc.text(
      `HOJA DE RECLAMACIÓN · ${ticket.tipo === "reclamo" ? "RECLAMO" : "QUEJA"}`,
      W / 2,
      10,
      { align: "center" },
    );

    doc.setFontSize(26);
    doc.setFont("helvetica", "bold");
    doc.text(num, W / 2, 24, { align: "center" });

    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text(fecha, W / 2, 34, { align: "center" });

    y = 52;

    // Helper: sección con título gris y línea
    const section = (title: string) => {
      doc.setFontSize(7);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(100, 116, 139);
      doc.text(title, margin, y);
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 1.5, margin + contentW, y + 1.5);
      y += 6;
    };

    // Helper: línea de texto normal
    const line = (text: string, bold = false, indent = 0) => {
      doc.setFontSize(9);
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(text, contentW - indent);
      doc.text(lines, margin + indent, y);
      y += lines.length * 5;
    };

    // Helper: separador fino
    const hr = () => {
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y, margin + contentW, y);
      y += 5;
    };

    // ── Sección A ──────────────────────────────────────────────
    section("A. DATOS DEL PROVEEDOR");
    line(ticket.empresaNombre, true);
    if (ticket.empresaRuc) line(`RUC: ${ticket.empresaRuc}`);
    if (ticket.empresaDireccion) line(ticket.empresaDireccion);
    if (ticket.empresaUrl) line(ticket.empresaUrl);
    y += 3;
    hr();

    // ── Sección B ──────────────────────────────────────────────
    section("B. DATOS DEL CONSUMIDOR");
    line(ticket.consumidorNombre, true);
    line(`${ticket.consumidorTipoDoc}: ${ticket.consumidorNumDoc}`);
    if (ticket.consumidorDomicilio) line(ticket.consumidorDomicilio);
    if (ticket.consumidorTelefono) line(`Tel: ${ticket.consumidorTelefono}`);
    if (ticket.consumidorEmail) line(`Email: ${ticket.consumidorEmail}`);
    if (ticket.esMenorEdad) {
      line(`Tutor: ${ticket.tutorNombre}  —  Doc: ${ticket.tutorNumDoc}`);
    }
    y += 3;
    hr();

    // ── Sección C ──────────────────────────────────────────────
    if (ticket.bienDescripcion || ticket.bienMonto) {
      section("C. BIEN O SERVICIO");
      if (ticket.bienDescripcion) line(ticket.bienDescripcion);
      if (ticket.bienMonto) {
        const parsed = parsePriceInput(ticket.bienMonto);
        if (parsed.ok && parsed.value !== null) {
          line(`Monto: ${formatPrice(parsed.value)}`, true);
        }
      }
      y += 3;
      hr();
    }

    // ── Sección D ──────────────────────────────────────────────
    section(`D. DETALLE — ${ticket.tipo.toUpperCase()}`);
    line(ticket.descripcion);
    if (ticket.pedidoConsumidor) {
      y += 2;
      line("Pedido del consumidor:", true);
      line(ticket.pedidoConsumidor, false, 3);
    }
    y += 5;

    // ── Caja legal ─────────────────────────────────────────────
    const legalLines = [
      `Plazo de respuesta: El proveedor tiene un plazo máximo de 15 días hábiles improrrogables para dar respuesta a su ${ticket.tipo}, conforme a la Ley N° 31435 y el DS N° 101-2022-PCM.`,
      `Código único: ${num}. Este documento es constancia oficial al amparo de la Ley N° 29571 — Código de Protección y Defensa del Consumidor.`,
      `Si el proveedor no responde en el plazo legal, puede presentar denuncia ante INDECOPI (consumidor.gob.pe) citando el número de hoja.`,
      `Conserve este documento. El proveedor debe conservarlo por un mínimo de 2 años (Art. 9° DS N° 011-2011-PCM).`,
    ];

    // Calcular altura del bloque legal
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    let legalH = 8;
    legalLines.forEach((l) => {
      legalH += doc.splitTextToSize(l, contentW - 8).length * 4.5;
    });

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentW, legalH, 3, 3, "FD");
    y += 5;

    legalLines.forEach((l) => {
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      const wrapped = doc.splitTextToSize(l, contentW - 8);
      doc.text(wrapped, margin + 4, y);
      y += wrapped.length * 4.5 + 2;
    });

    // ── Guardar ────────────────────────────────────────────────
    doc.save(`Reclamacion_${num.replace(/[°\s/]/g, "_")}.pdf`);
  };

  const sBase: React.CSSProperties = {
    ...themeVars,
    backgroundColor: "var(--background)",
    color: "var(--foreground)",
  } as React.CSSProperties;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        style={{ backgroundColor: "rgba(0,0,0,0.65)", backdropFilter: "blur(4px)" }}
      >
        <div
          className={cn(
            "w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl overflow-hidden flex flex-col",
            Boolean((themeVars as any)?.["--primary-ink"]) && "f77-auto-contrast",
          )}
          style={{ ...sBase, maxHeight: "95vh" }}
        >
          {/* ── HEADER ── */}
          <div
            className="flex items-center justify-between px-5 py-4 shrink-0"
            style={{ borderBottom: "1px solid var(--border)" }}
          >
            <div className="flex items-center gap-2.5">
              <ClipboardList className="h-5 w-5" style={{ color: "var(--primary-ink, var(--primary))" }} />
              <div>
                <p className="font-black text-sm leading-none">Libro de Reclamaciones</p>
                <p className="text-[10px] mt-0.5" style={{ color: "var(--muted-foreground)" }}>
                  Ley N° 29571 · DS N° 101-2022-PCM
                </p>
              </div>
            </div>
            {!ticket && (
              <button
                onClick={onClose}
                className="h-8 w-8 rounded-full flex items-center justify-center transition hover:opacity-60"
                style={{ color: "var(--muted-foreground)" }}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* ── BODY ── */}
          <div className="overflow-y-auto flex-1 px-5 py-5 space-y-5">
            {/* ════════ TICKET FINAL ════════ */}
            {ticket && (
              <div className="space-y-4">
                <div className="text-center space-y-1">
                  <CheckCircle2 className="h-10 w-10 mx-auto text-emerald-500" />
                  <p className="font-black text-lg">Registrado correctamente</p>
                  <p className="text-xs" style={{ color: "var(--muted-foreground)" }}>
                    Guarda o imprime esta constancia — es tu comprobante legal.
                  </p>
                </div>

                {/* Ticket imprimible */}
                <div
                  id="lr-ticket"
                  className="rounded-2xl border-2 overflow-hidden"
                  style={{ borderColor: "var(--border)" }}
                >
                  {/* Cabecera del ticket */}
                  <div
                    className="p-4 text-center"
                    style={{
                      backgroundColor: "var(--primary)",
                      color: "var(--f77-on-primary, #ffffff)",
                    }}
                  >
                    <p className="text-[10px] font-bold uppercase tracking-widest opacity-80">
                      Hoja de Reclamación · {ticket.tipo === "reclamo" ? "RECLAMO" : "QUEJA"}
                    </p>
                    <p className="lr-num text-3xl font-black tracking-tight mt-1">{numFormatted}</p>
                    <p className="text-[11px] opacity-75 mt-1">
                      {new Date(ticket.fecha).toLocaleString("es-PE", {
                        dateStyle: "long",
                        timeStyle: "short",
                      })}
                    </p>
                  </div>

                  <div className="p-4 space-y-3 text-sm" style={{ backgroundColor: "var(--card)" }}>
                    {/* Sección A: Proveedor */}
                    <div>
                      <p
                        className="text-[10px] font-black uppercase tracking-wider mb-1"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        A. Datos del Proveedor
                      </p>
                      <p className="font-bold">{ticket.empresaNombre}</p>
                      {ticket.empresaRuc && <p className="text-xs">RUC: {ticket.empresaRuc}</p>}
                      {ticket.empresaDireccion && (
                        <p className="text-xs">{ticket.empresaDireccion}</p>
                      )}
                      {ticket.empresaUrl && <p className="text-xs">{ticket.empresaUrl}</p>}
                    </div>

                    <div className="border-t" style={{ borderColor: "var(--border)" }} />

                    {/* Sección B: Consumidor */}
                    <div>
                      <p
                        className="text-[10px] font-black uppercase tracking-wider mb-1"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        B. Datos del Consumidor
                      </p>
                      <p className="font-bold">{ticket.consumidorNombre}</p>
                      <p className="text-xs">
                        {ticket.consumidorTipoDoc}: {ticket.consumidorNumDoc}
                      </p>
                      {ticket.consumidorDomicilio && (
                        <p className="text-xs">{ticket.consumidorDomicilio}</p>
                      )}
                      {ticket.consumidorTelefono && (
                        <p className="text-xs">Tel: {ticket.consumidorTelefono}</p>
                      )}
                      {ticket.consumidorEmail && (
                        <p className="text-xs">Email: {ticket.consumidorEmail}</p>
                      )}
                      {ticket.esMenorEdad && (
                        <p className="text-xs">
                          Tutor: {ticket.tutorNombre} — Doc: {ticket.tutorNumDoc}
                        </p>
                      )}
                    </div>

                    {/* Sección C: Bien/Servicio */}
                    {(ticket.bienDescripcion || ticket.bienMonto) && (
                      <>
                        <div className="border-t" style={{ borderColor: "var(--border)" }} />
                        <div>
                          <p
                            className="text-[10px] font-black uppercase tracking-wider mb-1"
                            style={{ color: "var(--muted-foreground)" }}
                          >
                            C. Bien o Servicio
                          </p>
                          {ticket.bienDescripcion && (
                            <p className="text-xs">{ticket.bienDescripcion}</p>
                          )}
                          {ticket.bienMonto && (() => {
                            const parsed = parsePriceInput(ticket.bienMonto);
                            if (!parsed.ok || parsed.value === null) return null;
                            return (
                              <p className="text-xs font-semibold">
                                Monto: {formatPrice(parsed.value)}
                              </p>
                            );
                          })()}
                        </div>
                      </>
                    )}

                    <div className="border-t" style={{ borderColor: "var(--border)" }} />

                    {/* Sección D: Reclamo */}
                    <div>
                      <p
                        className="text-[10px] font-black uppercase tracking-wider mb-1"
                        style={{ color: "var(--muted-foreground)" }}
                      >
                        D. Detalle — <span className="capitalize">{ticket.tipo}</span>
                      </p>
                      <p className="text-xs leading-relaxed">{ticket.descripcion}</p>
                      {ticket.pedidoConsumidor && (
                        <>
                          <p
                            className="text-[10px] font-bold mt-2"
                            style={{ color: "var(--muted-foreground)" }}
                          >
                            Pedido del consumidor:
                          </p>
                          <p className="text-xs leading-relaxed">{ticket.pedidoConsumidor}</p>
                        </>
                      )}
                    </div>

                    <div className="border-t" style={{ borderColor: "var(--border)" }} />

                    {/* Texto legal obligatorio */}
                    <div
                      className="rounded-xl p-3 text-[10px] leading-relaxed space-y-1"
                      style={{ backgroundColor: "var(--muted)", color: "var(--muted-foreground)" }}
                    >
                      <p>
                        <strong>Plazo de respuesta:</strong> El proveedor tiene un plazo máximo de{" "}
                        <strong>15 días hábiles improrrogables</strong> para dar respuesta a su{" "}
                        {ticket.tipo}, conforme a la Ley N° 31435 y el DS N° 101-2022-PCM.
                      </p>
                      <p>
                        <strong>Código único:</strong> {numFormatted}. Este documento es constancia
                        oficial de la presentación de su {ticket.tipo} al amparo de la Ley N° 29571
                        — Código de Protección y Defensa del Consumidor.
                      </p>
                      <p>
                        Si el proveedor no responde dentro del plazo legal, puede presentar una
                        denuncia ante <strong>INDECOPI</strong> (consumidor.gob.pe) citando el
                        número de hoja indicado.
                      </p>
                      <p>
                        <strong>Conserve este documento.</strong> El proveedor está obligado a
                        conservar esta hoja por un mínimo de 2 años (Art. 9° DS N° 011-2011-PCM).
                      </p>
                    </div>
                  </div>
                </div>

                {/* Acciones post-ticket */}
                <button
                  onClick={handlePrint}
                  className="w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition hover:opacity-90 active:scale-95"
                  style={{ backgroundColor: "var(--primary)", color: "var(--f77-on-primary, #fff)" }}
                >
                  ⬇️ Descargar PDF
                </button>
                <p className="text-[10px] text-center" style={{ color: "var(--muted-foreground)" }}>
                  El PDF se descarga directamente — sin diálogos de impresión.
                </p>
                <button
                  onClick={onClose}
                  className="w-full py-2.5 rounded-xl text-sm font-medium transition hover:opacity-60"
                  style={{ color: "var(--muted-foreground)" }}
                >
                  Cerrar
                </button>
              </div>
            )}

            {/* ════════ FORMULARIO — PASO 1 de 2 ════════ */}
            {!ticket && step === 1 && (
              <div className="space-y-4">
                {/* Datos empresa */}
                <div className="rounded-xl p-3 text-xs" style={{ backgroundColor: "var(--muted)" }}>
                  <p className="font-black text-sm" style={{ color: "var(--foreground)" }}>
                    {(store as any).empresaRazonSocial || store.name}
                  </p>
                  {(store as any).empresaRuc && (
                    <p style={{ color: "var(--muted-foreground)" }}>
                      RUC: {(store as any).empresaRuc}
                    </p>
                  )}
                  {(store as any).empresaDireccion && (
                    <p style={{ color: "var(--muted-foreground)" }}>
                      {(store as any).empresaDireccion}
                    </p>
                  )}
                </div>

                {/* Marco legal */}
                <div
                  className="rounded-xl border px-3 py-2.5 text-[10px] leading-relaxed"
                  style={{ borderColor: "var(--border)", color: "var(--muted-foreground)" }}
                >
                  Conforme a la <strong>Ley N° 29571</strong> (Código de Protección y Defensa del
                  Consumidor) y el <strong>DS N° 101-2022-PCM</strong>, tienes derecho a presentar
                  una queja o reclamo. Recibirás un número correlativo único como constancia legal.{" "}
                  El proveedor tiene <strong>15 días hábiles</strong> para responderte.
                </div>

                <p
                  className="text-xs font-black uppercase tracking-wider"
                  style={{ color: "var(--muted-foreground)" }}
                >
                  Sección B — Datos del Consumidor
                </p>

                <LRField
                  label="Nombre completo"
                  required
                  error={nombre.trim().length > 2 ? errNombre : ""}
                >
                  <LRInput
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Nombre y apellido completos"
                    style={{
                      ...INPUT_STYLE,
                      borderColor: nombre.trim().length > 2 && errNombre ? "#ef4444" : undefined,
                    }}
                  />
                </LRField>

                <div className="grid grid-cols-2 gap-3">
                  <LRField label="Tipo de documento" required>
                    <select
                      value={tipoDoc}
                      onChange={(e) => {
                        setTipoDoc(e.target.value as any);
                        setNumDoc("");
                      }}
                      style={INPUT_STYLE}
                    >
                      <option value="DNI">DNI</option>
                      <option value="CE">Carné de Extranjería</option>
                      <option value="Pasaporte">Pasaporte</option>
                      <option value="RUC">RUC</option>
                    </select>
                  </LRField>
                  <LRField
                    label="Número de documento"
                    required
                    error={numDoc.trim().length > 2 ? errNumDoc : ""}
                  >
                    <LRInput
                      value={numDoc}
                      onChange={(e) => {
                        const v =
                          tipoDoc === "Pasaporte"
                            ? e.target.value.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)
                            : e.target.value
                                .replace(/\D/g, "")
                                .slice(0, tipoDoc === "RUC" ? 11 : tipoDoc === "DNI" ? 8 : 12);
                        setNumDoc(v);
                      }}
                      placeholder={
                        tipoDoc === "DNI"
                          ? "12345678"
                          : tipoDoc === "RUC"
                            ? "20123456789"
                            : tipoDoc === "CE"
                              ? "123456789"
                              : "AB123456"
                      }
                      inputMode={tipoDoc === "Pasaporte" ? "text" : "numeric"}
                      maxLength={tipoDoc === "DNI" ? 8 : tipoDoc === "RUC" ? 11 : 12}
                      style={{
                        ...INPUT_STYLE,
                        borderColor: numDoc.trim().length > 2 && errNumDoc ? "#ef4444" : undefined,
                      }}
                    />
                  </LRField>
                </div>

                <LRField label="Domicilio / Dirección">
                  <LRInput
                    value={domicilio}
                    onChange={(e) => setDomicilio(e.target.value)}
                    placeholder="Av. o calle, ciudad (opcional)"
                  />
                </LRField>

                <div className="grid grid-cols-2 gap-3">
                  <LRField
                    label="Teléfono de contacto"
                    error={telefono.trim().length > 2 ? errTelefono : ""}
                  >
                    <LRInput
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value.replace(/\D/g, "").slice(0, 12))}
                      placeholder="987654321"
                      inputMode="numeric"
                      style={{
                        ...INPUT_STYLE,
                        borderColor:
                          telefono.trim().length > 2 && errTelefono ? "#ef4444" : undefined,
                      }}
                    />
                  </LRField>
                  <LRField
                    label="Correo electrónico"
                    error={email.trim().length > 4 ? errEmail : ""}
                  >
                    <LRInput
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      type="email"
                      style={{
                        ...INPUT_STYLE,
                        borderColor: email.trim().length > 4 && errEmail ? "#ef4444" : undefined,
                      }}
                    />
                  </LRField>
                </div>

                {/* Menor de edad */}
                <label className="flex items-center gap-2.5 cursor-pointer text-sm select-none">
                  <input
                    type="checkbox"
                    checked={esMenor}
                    onChange={(e) => setEsMenor(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  Soy menor de edad (se requieren datos del tutor)
                </label>

                {esMenor && (
                  <div
                    className="grid grid-cols-2 gap-3 pl-1 border-l-2"
                    style={{ borderColor: "var(--primary)" }}
                  >
                    <LRField
                      label="Nombre del tutor"
                      required
                      error={tutorNombre.trim().length > 2 ? errTutorNombre : ""}
                    >
                      <LRInput
                        value={tutorNombre}
                        onChange={(e) => setTutorNombre(e.target.value)}
                        placeholder="Nombre del padre/madre/tutor"
                        style={{
                          ...INPUT_STYLE,
                          borderColor:
                            tutorNombre.trim().length > 2 && errTutorNombre ? "#ef4444" : undefined,
                        }}
                      />
                    </LRField>
                    <LRField
                      label="N° doc. tutor"
                      required
                      error={tutorDoc.trim().length > 2 ? errTutorDoc : ""}
                    >
                      <LRInput
                        value={tutorDoc}
                        onChange={(e) => setTutorDoc(e.target.value.replace(/\D/g, "").slice(0, 8))}
                        placeholder="DNI del tutor"
                        inputMode="numeric"
                        maxLength={8}
                        style={{
                          ...INPUT_STYLE,
                          borderColor:
                            tutorDoc.trim().length > 2 && errTutorDoc ? "#ef4444" : undefined,
                        }}
                      />
                    </LRField>
                  </div>
                )}

                <div
                  className="rounded-xl p-3 text-[10px]"
                  style={{ backgroundColor: "var(--muted)", color: "var(--muted-foreground)" }}
                >
                  Los campos con <span className="text-red-500 font-bold">*</span> son obligatorios
                  conforme al Anexo I del DS N° 101-2022-PCM. Los datos opcionales facilitan la
                  respuesta del proveedor.
                </div>

                <button
                  onClick={() => setStep(2)}
                  disabled={!canStep1}
                  className="w-full py-3 rounded-xl font-bold text-sm transition disabled:opacity-40"
                  style={{ backgroundColor: "var(--primary)", color: "var(--f77-on-primary, white)" }}
                >
                  Continuar →
                </button>
              </div>
            )}

            {/* ════════ FORMULARIO — PASO 2 de 2 ════════ */}
            {!ticket && step === 2 && (
              <div className="space-y-4">
                <button
                  onClick={() => setStep(1)}
                  className="flex items-center gap-1.5 text-xs font-semibold transition hover:opacity-60"
                  style={{ color: "var(--muted-foreground)" }}
                >
                  ← Volver
                </button>

                <p
                  className="text-xs font-black uppercase tracking-wider"
                  style={{ color: "var(--muted-foreground)" }}
                >
                  Sección C — Bien o Servicio
                </p>

                <LRField label="Descripción del producto o servicio">
                  <LRInput
                    value={bienDesc}
                    onChange={(e) => setBienDesc(e.target.value)}
                    placeholder="Ej: Zapatillas talla 42, color negro"
                  />
                </LRField>

                <LRField label="Monto pagado (S/)">
                  <LRInput
                    value={bienMonto}
                    onChange={(e) => setBienMonto(e.target.value)}
                    placeholder="0.00"
                    inputMode="decimal"
                  />
                  {(() => {
                    if (!bienMonto.trim()) return null;
                    const parsed = parsePriceInput(bienMonto);
                    if (!parsed.ok) {
                      return (
                        <p role="alert" className="text-xs font-medium text-red-600 mt-1">
                          {parsed.error}
                        </p>
                      );
                    }
                    if (shouldShowPricePreview(bienMonto) && parsed.value !== null) {
                      return (
                        <p className="text-xs font-medium opacity-80 mt-1">
                          Se verá {formatPrice(parsed.value)}
                        </p>
                      );
                    }
                    return null;
                  })()}
                </LRField>

                <div className="border-t" style={{ borderColor: "var(--border)" }} />

                <p
                  className="text-xs font-black uppercase tracking-wider"
                  style={{ color: "var(--muted-foreground)" }}
                >
                  Sección D — Detalle del {tipo === "reclamo" ? "Reclamo" : "Queja"}
                </p>

                {/* Tipo */}
                <LRField label="Tipo de registro" required>
                  <div className="grid grid-cols-2 gap-2">
                    {(["reclamo", "queja"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTipo(t)}
                        className="rounded-xl px-3 py-3 text-left text-sm transition border"
                        style={{
                          borderColor: tipo === t ? "var(--primary)" : "var(--border)",
                          backgroundColor: tipo === t ? "var(--primary)" : "var(--card)",
                          color: tipo === t ? "var(--f77-on-primary, white)" : "var(--foreground)",
                        }}
                      >
                        <p className="font-black capitalize">{t}</p>
                        <p className="text-[10px] opacity-80 mt-0.5 leading-tight">
                          {t === "reclamo"
                            ? "Disconformidad con producto o servicio recibido"
                            : "Malestar en la atención o trato recibido"}
                        </p>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] mt-1" style={{ color: "var(--muted-foreground)" }}>
                    Art. 3° DS N° 011-2011-PCM: el <em>reclamo</em> es disconformidad con el
                    bien/servicio; la <em>queja</em> es malestar en la atención, sin disconformidad
                    con el bien/servicio. Ninguno constituye denuncia administrativa.
                  </p>
                </LRField>

                <LRField
                  label="Descripción detallada"
                  required
                  error={descripcion.trim().length > 5 ? errDescripcion : ""}
                >
                  <LRTextarea
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                    placeholder="Describe con el mayor detalle posible lo ocurrido: qué pasó, cuándo, cómo..."
                    rows={4}
                    style={{
                      ...INPUT_STYLE,
                      resize: "vertical",
                      minHeight: "80px",
                      borderColor:
                        descripcion.trim().length > 5 && errDescripcion ? "#ef4444" : undefined,
                    }}
                  />
                  <p className="text-[10px]" style={{ color: "var(--muted-foreground)" }}>
                    {descripcion.trim().length}/20 caracteres mínimo
                  </p>
                </LRField>

                <LRField
                  label="¿Qué solicitas al proveedor?"
                  required
                  error={pedido.trim().length > 5 ? errPedido : ""}
                >
                  <LRTextarea
                    value={pedido}
                    onChange={(e) => setPedido(e.target.value)}
                    placeholder="Ej: Cambio del producto, devolución del dinero, disculpas formales..."
                    rows={3}
                    style={{
                      ...INPUT_STYLE,
                      resize: "vertical",
                      minHeight: "80px",
                      borderColor: pedido.trim().length > 5 && errPedido ? "#ef4444" : undefined,
                    }}
                  />
                  <p className="text-[10px]" style={{ color: "var(--muted-foreground)" }}>
                    {pedido.trim().length}/10 caracteres mínimo
                  </p>
                </LRField>

                {errorMsg && <p className="text-xs text-red-500 font-medium">{errorMsg}</p>}

                <div
                  className="rounded-xl p-3 text-[10px] leading-relaxed"
                  style={{ backgroundColor: "var(--muted)", color: "var(--muted-foreground)" }}
                >
                  Al enviar, declaras que la información es verídica. Tus datos serán usados
                  exclusivamente para gestionar tu {tipo}. El proveedor tiene{" "}
                  <strong>15 días hábiles</strong> para responderte (Ley N° 31435). Si no recibes
                  respuesta, puedes acudir a <strong>INDECOPI</strong> (consumidor.gob.pe).
                </div>

                <button
                  onClick={handleSubmit}
                  disabled={sending || !canStep2}
                  className="w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-40"
                  style={{ backgroundColor: "var(--primary)", color: "var(--f77-on-primary, white)" }}
                >
                  {sending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Registrando...
                    </>
                  ) : (
                    `Registrar ${tipo}`
                  )}
                </button>
              </div>
            )}
          </div>

          {/* ── STEPS INDICATOR ── */}
          {!ticket && (
            <div
              className="px-5 py-3 flex items-center justify-center gap-2 shrink-0"
              style={{ borderTop: "1px solid var(--border)" }}
            >
              {[1, 2].map((s) => (
                <div
                  key={s}
                  className="h-1.5 rounded-full transition-all duration-300"
                  style={{
                    width: step === s ? "2rem" : "0.75rem",
                    backgroundColor: step >= s ? "var(--primary)" : "var(--border)",
                  }}
                />
              ))}
              <span className="text-[10px] ml-2" style={{ color: "var(--muted-foreground)" }}>
                Paso {step} de 2
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ── Chip component ─────────────────────────────────────── */
function Chip({
  active,
  onClick,
  children,
  cfg,
}: {
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  cfg: ModelConfig;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "px-4 py-1.5 text-xs font-semibold border whitespace-nowrap transition",
        active
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-background text-foreground border-border hover:bg-accent",
      )}
      style={{ borderRadius: cfg.cardRounded }}
    >
      {children}
    </button>
  );
}

/* ── PriceRangeSlider ────────────────────────────────────────────
   Slider dual Min–Max accesible (>=44px touch target) para rango de precio
──────────────────────────────────────────────────────────────── */
function PriceRangeSlider({
  min,
  max,
  value,
  onChange,
  onReset,
}: {
  min: number;
  max: number;
  value: [number, number];
  onChange: (v: [number, number] | null) => void;
  onReset: () => void;
}) {
  const [rawLo, rawHi] = value;
  const lo = Math.max(min, Math.min(max, Math.floor(rawLo)));
  const hi = Math.min(max, Math.max(lo, Math.ceil(rawHi)));
  const span = max - min || 1;
  const loPercent = ((lo - min) / span) * 100;
  const hiPercent = ((hi - min) / span) * 100;
  const isFiltered = lo > min || hi < max;

  const handleLo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextLo = Math.min(Math.max(Number(e.target.value), min), hi);
    onChange(normalizePriceRange(nextLo, hi, { min, max }));
  };

  const handleHi = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextHi = Math.max(Math.min(Number(e.target.value), max), lo);
    onChange(normalizePriceRange(lo, nextHi, { min, max }));
  };

  const mutedStyle: React.CSSProperties = { color: "var(--muted-foreground)" };
  const fgStyle: React.CSSProperties = { color: "var(--foreground)" };

  return (
    <div className="space-y-1.5" data-testid="price-range-slider">
      <div style={fgStyle} className="flex items-center justify-between gap-2 text-xs font-medium min-h-[32px]">
        <span className="font-bold tabular-nums">
          S/ {lo.toLocaleString()} – S/ {hi.toLocaleString()}
        </span>
        {isFiltered && (
          <button
            type="button"
            onClick={onReset}
            data-testid="price-slider-reset"
            className="min-h-[44px] px-2 -my-2 inline-flex items-center text-[11px] font-semibold underline opacity-75 hover:opacity-100 transition cursor-pointer"
          >
            Limpiar
          </button>
        )}
      </div>

      {/* Track dual (altura táctil >= 44px para RNF-03) */}
      <div className="relative h-11 flex items-center select-none">
        {/* Rail */}
        <div
          style={{ backgroundColor: "color-mix(in srgb, var(--foreground) 15%, transparent)" }}
          className="absolute inset-x-0 h-1.5 rounded-full pointer-events-none"
        />
        {/* Rango activo entre ambos extremos */}
        <div
          className="absolute h-1.5 rounded-full bg-primary pointer-events-none"
          style={{ left: `${loPercent}%`, width: `${Math.max(0, hiPercent - loPercent)}%` }}
        />
        {/* Pulgar Min */}
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={lo}
          onChange={handleLo}
          aria-label="Precio mínimo"
          data-testid="price-slider-min"
          className="price-dual-range absolute inset-0 w-full h-11 m-0 appearance-none bg-transparent pointer-events-none"
          style={{ zIndex: lo > max - span * 0.1 ? 6 : 4 }}
        />
        {/* Pulgar Max */}
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={hi}
          onChange={handleHi}
          aria-label="Precio máximo"
          data-testid="price-slider-max"
          className="price-dual-range absolute inset-0 w-full h-11 m-0 appearance-none bg-transparent pointer-events-none"
          style={{ zIndex: 5 }}
        />
      </div>

      <div style={mutedStyle} className="flex justify-between text-[10px] tabular-nums">
        <span>Desde S/ {min.toLocaleString()}</span>
        <span>Hasta S/ {max.toLocaleString()}</span>
      </div>

      <style>{`
        input[type="range"].price-dual-range {
          -webkit-appearance: none;
          appearance: none;
        }
        input[type="range"].price-dual-range::-webkit-slider-runnable-track {
          background: transparent;
          height: 6px;
        }
        input[type="range"].price-dual-range::-moz-range-track {
          background: transparent;
          height: 6px;
        }
        input[type="range"].price-dual-range::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          pointer-events: auto;
          width: 22px;
          height: 22px;
          border-radius: 9999px;
          background: var(--primary, #4f46e5);
          border: 2px solid var(--background, #ffffff);
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
          cursor: grab;
          margin-top: -8px;
          transition: transform 0.12s ease;
        }
        input[type="range"].price-dual-range::-webkit-slider-thumb:active {
          cursor: grabbing;
          transform: scale(1.12);
        }
        input[type="range"].price-dual-range::-moz-range-thumb {
          pointer-events: auto;
          width: 22px;
          height: 22px;
          border-radius: 9999px;
          background: var(--primary, #4f46e5);
          border: 2px solid var(--background, #ffffff);
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
          cursor: grab;
        }
      `}</style>
    </div>
  );
}
