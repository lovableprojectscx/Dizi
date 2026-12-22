import React from "react";
import { Flame, Plus } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  getCardImageFallbackCandidates,
  getCardImageUrl,
  getOptimizedImageUrl,
  handleImageError,
  NO_IMAGE_PLACEHOLDER,
} from "@/lib/image-utils";
import { getOfferBadgeText } from "@/lib/discount";
import type { PhotoAspect } from "@/lib/photo-format";
import type { Product, Store } from "@/lib/types";
import { cn } from "@/lib/utils";
import { WholesaleHint } from "./WholesaleHint";

export interface ShortCatalogHorizontalCardProps {
  product: Product;
  store: Store;
  variant: "grid" | "arch" | "vitrina" | "bloom" | "nature" | "bite" | "perfil";
  photoAspect: PhotoAspect | null;
  fallbackRatio: string;
  formatPrice: (price: number | null | undefined) => string;
  onOpen: () => void;
  onConsult: (e: React.MouseEvent) => void;
  onAddToCart?: (e: React.MouseEvent) => void;
  cardRounded?: string;
  cardBorder?: boolean;
  cardShadow?: string;
  className?: string;
  isNoImageSingle?: boolean;
}

/**
 * F73-B (RF-73.10, C6, C10): Tarjeta horizontal compartida para:
 * - El último producto cuando la tienda tiene 3 o 5 productos en celular.
 * - El caso de 1 producto sin foto (evita un "Sin foto" gigante).
 *
 * Foto: 45 % del ancho de la tarjeta, respetando siempre `getPhotoAspect` (no se toca photo-format.ts).
 * Botones: mínimo 44 px de altura (RNF-03).
 */
export const ShortCatalogHorizontalCard: React.FC<ShortCatalogHorizontalCardProps> = ({
  product: p,
  store,
  variant,
  photoAspect,
  fallbackRatio,
  formatPrice,
  onOpen,
  onConsult,
  onAddToCart,
  cardRounded = "16px",
  cardBorder = true,
  cardShadow,
  className,
  isNoImageSingle = false,
}) => {
  const isArch = variant === "arch";
  const isVitrina = variant === "vitrina";
  const isNature = variant === "nature";
  const isBite = variant === "bite";
  const isBloom = variant === "bloom";

  const imageUrl = getOptimizedImageUrl(
    getCardImageUrl(p.image, p.cardImageExt) || NO_IMAGE_PLACEHOLDER,
    400,
  );
  const ratio = photoAspect?.ratio || fallbackRatio;
  const hasDiscount = Boolean(
    p.isOnSale && p.originalPrice && p.price && p.originalPrice > p.price,
  );
  const variantCount = Array.isArray(p.variations) ? p.variations.length : 0;
  const variantSummary =
    variantCount > 0
      ? p.variations!
          .slice(0, 3)
          .map((v) => v.name)
          .filter(Boolean)
          .join(" · ") + (variantCount > 3 ? ` +${variantCount - 3}` : "")
      : "";

  const waOutlineColor = isBloom || isNature || isBite ? "var(--wa-outline-color, var(--primary))" : "var(--border)";
  const waTextColor = isBloom || isNature || isBite ? "var(--wa-outline-color, var(--primary))" : "var(--foreground)";

  return (
    <article
      data-testid="short-catalog-horizontal-card"
      onClick={onOpen}
      className={cn(
        "overflow-hidden flex flex-row items-stretch cursor-pointer transition-all duration-200 group text-left w-full",
        cardBorder && !isVitrina ? "border" : "",
        cardShadow,
        isNature && "rounded-tl-3xl rounded-br-3xl rounded-tr-xl rounded-bl-xl",
        isBite && "rounded-3xl border",
        className,
      )}
      style={{
        borderRadius: isVitrina ? "0px" : isNature || isBite ? undefined : cardRounded,
        backgroundColor: "var(--card)",
        borderColor: cardBorder && !isVitrina ? "var(--border)" : "transparent",
        color: "var(--card-foreground)",
      }}
    >
      {/* Foto a la izquierda: 45 % del ancho (C6) */}
      <div
        className={cn(
          "relative overflow-hidden bg-muted shrink-0",
          isNoImageSingle ? "w-[40%] max-w-[120px]" : "w-[45%]",
          isArch && "m-2",
        )}
        style={{
          aspectRatio: ratio,
          borderRadius: isArch ? "999px 999px 1rem 1rem" : isVitrina ? "0px" : undefined,
          backgroundColor: photoAspect?.contain ? "var(--card)" : undefined,
        }}
      >
        <img
          src={imageUrl}
          alt={p.name}
          loading="eager"
          decoding="async"
          onError={(e) => handleImageError(e, getCardImageFallbackCandidates(p.image))}
          className={cn(
            "absolute inset-0 h-full w-full transition-transform duration-500",
            photoAspect?.contain ? "object-contain p-2" : "object-cover group-hover:scale-105",
          )}
        />
        {p.isOnSale && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow">
            <Flame className="h-2.5 w-2.5" />
            {getOfferBadgeText(p.price, p.originalPrice, store.showDiscountPct)}
          </span>
        )}
      </div>

      {/* Datos a la derecha: 55 % */}
      <div className="flex-1 min-w-0 p-3 flex flex-col justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <h3
            className={cn(
              "text-sm leading-snug line-clamp-2",
              isArch
                ? "text-xs font-light uppercase tracking-[0.14em]"
                : isNature
                  ? "font-serif font-normal"
                  : "font-semibold",
            )}
            style={{ color: "var(--card-foreground)" }}
          >
            {p.name}
          </h3>

          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0">
              <span
                className={cn(
                  "text-base font-black whitespace-nowrap",
                  isVitrina && p.isOnSale && "text-red-600",
                )}
                style={
                  isVitrina
                    ? undefined
                    : { color: "var(--price-color, var(--primary))" }
                }
              >
                {formatPrice(p.price)}
              </span>
              {hasDiscount && (
                <span
                  className="text-[11px] line-through whitespace-nowrap"
                  style={{ color: "var(--muted-foreground)" }}
                >
                  {formatPrice(p.originalPrice)}
                </span>
              )}
            </div>
            <WholesaleHint product={p} store={store} className="mt-0.5" />
            {variantSummary && (
              <p
                className="text-[11px] leading-tight line-clamp-1"
                style={{ color: "var(--muted-foreground)" }}
              >
                {variantSummary}
              </p>
            )}
          </div>
        </div>

        {/* Acciones (mín. 44 px de alto, RNF-03) */}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onConsult(e);
            }}
            className={cn(
              "min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3 border transition hover:opacity-85",
              isArch ? "flex-1 rounded-full uppercase tracking-wider text-[11px]" : "flex-1",
            )}
            style={{
              borderRadius: isArch || isBloom || isNature ? "999px" : cardRounded,
              borderColor: waOutlineColor,
              color: waTextColor,
              backgroundColor: isBloom || isNature ? "transparent" : "var(--background)",
            }}
          >
            <WhatsAppIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">Consultar</span>
          </button>

          {!isArch && onAddToCart && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAddToCart(e);
              }}
              aria-label={`Agregar ${p.name} al carrito`}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center shrink-0 transition hover:opacity-90 active:scale-95"
              style={{
                borderRadius: isBloom || isNature ? "999px" : cardRounded,
                backgroundColor: "var(--primary)",
                color: "var(--primary-foreground, #ffffff)",
              }}
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
