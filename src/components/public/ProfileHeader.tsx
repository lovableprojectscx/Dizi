import React, { useState } from "react";
import { Store } from "@/lib/types";
import { getOptimizedImageUrl } from "@/lib/image-utils";
import {
  resolveProfileTags,
  formatProfileTagLabel,
} from "@/lib/profile-tags";
import { renderProfileTagIcon } from "./profile-tag-icons";
import { getQuickLinkBranding, normalizeQuickLinkHref } from "./quick-link-branding";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { executeProfileShare } from "@/lib/category-link";
import { getAutoContrastCoverStyles, isStoreAutoContrastEnabled } from "@/lib/auto-contrast";
import { cn } from "@/lib/utils";
import {
  MapPin,
  Share2,
  ChevronLeft,
  ChevronRight,
  Info,
} from "lucide-react";

export interface ProfileHeaderProps {
  store: Store;
  activeBanners?: string[];
  supportClick: () => void;
  /** Cuando true (Live Preview simulado en panel admin), fuerza la disposición móvil sin aplicar breakpoints sm:/md:. */
  isMockup?: boolean;
  className?: string;
}

export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  store,
  activeBanners = [],
  supportClick,
  isMockup = false,
  className,
}) => {
  const [currentSlide, setCurrentSlide] = useState(0);
  const banners = activeBanners.filter((b): b is string => typeof b === "string" && b.trim().length > 0);
  const hasBanners = banners.length > 0;
  const brandColor = store.brandColor || "#4f46e5";
  const autoContrastEnabled = isStoreAutoContrastEnabled(store);
  const autoContrastCover = autoContrastEnabled
    ? getAutoContrastCoverStyles(brandColor)
    : null;
  const showDarkLogoPlate = autoContrastEnabled && Boolean(store.isDark) && Boolean(store.logo);
  const initial = (store.name || "D").trim().charAt(0).toUpperCase();

  const profileTags = resolveProfileTags(store.profileTags ?? store.profile_tags);
  const trimmedAddress = store.locationAddress?.trim() || "";
  const hasBadgesRow = profileTags.length > 0 || trimmedAddress.length > 0;

  const validQuickLinks = (store.quickLinks || []).filter(
    (link) => Boolean((link.url || "").trim()),
  );
  const showBioInfo = Boolean(store.bioLinksEnabled && store.slug);
  const bioHref = `/bio/${store.slug}`;

  const handleShare = async () => {
    await executeProfileShare(store, window.location.href);
  };

  const hasBannerTexts = Boolean(store.bannerTitle);

  return (
    <div
      className={cn(
        isMockup
          ? "w-full mx-auto px-0 mb-4 select-none"
          : "w-full max-w-7xl mx-auto px-0 sm:px-4 sm:mt-3 mb-4 select-none",
        className,
      )}
      data-testid="profile-header"
    >
      <div
        className={cn(
          "bg-card overflow-hidden border-border",
          isMockup
            ? "rounded-none border-b"
            : "rounded-none sm:rounded-3xl border-b sm:border sm:shadow-xs",
        )}
      >
        {/* 1. BANNER ANCHO ARRIBA (Estándar 3:1 en desktop con tope 360px, full-bleed 5:2 en móvil) */}
        <div
          data-testid="profile-banner-container"
          className={cn(
            "relative w-full overflow-hidden bg-muted min-h-[150px] max-h-[360px]",
            isMockup ? "aspect-[5/2]" : "aspect-[5/2] sm:aspect-[3/1]",
          )}
        >
          {hasBanners ? (
            <>
              {banners.map((b, idx) => (
                <div
                  key={idx}
                  className={cn(
                    "absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out",
                    idx === currentSlide ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"
                  )}
                >
                  <img
                    src={getOptimizedImageUrl(b, 1200)}
                    alt={`${store.name} banner ${idx + 1}`}
                    className="w-full h-full object-cover object-center"
                    loading="eager"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-black/10 to-transparent" />
                </div>
              ))}

              {/* Controles de banner múltiple */}
              {banners.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setCurrentSlide((prev) => (prev - 1 + banners.length) % banners.length)}
                    className="absolute left-2 top-1/2 -translate-y-1/2 z-20 h-7 w-7 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition"
                    aria-label="Banner anterior"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentSlide((prev) => (prev + 1) % banners.length)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 z-20 h-7 w-7 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition"
                    aria-label="Siguiente banner"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}

              {/* TEXTO DEL BANNER: Solo el título de temporada (el eslogan va una sola vez en la tarjeta) */}
              {hasBannerTexts && (
                <div
                  data-testid="profile-banner-text"
                  className={cn(
                    "absolute inset-0 z-20 flex flex-col justify-center pr-4 pb-3 text-left pointer-events-none",
                    isMockup
                      ? "px-4 pl-24"
                      : "px-4 sm:px-8 pl-24 sm:pl-36 md:pl-44 sm:pb-0",
                  )}
                >
                  <div className="max-w-xl space-y-0.5 sm:space-y-1">
                    {store.bannerTitle && (
                      <h2
                        className={cn(
                          "font-extrabold text-white tracking-tight uppercase leading-tight drop-shadow-lg line-clamp-2",
                          isMockup ? "text-base" : "text-base sm:text-2xl md:text-3xl",
                        )}
                      >
                        {store.bannerTitle}
                      </h2>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Fallback sin banner (solo color de marca) */
            <div
              data-testid="profile-banner-brand-color"
              className="w-full h-full relative flex items-center justify-end px-8 overflow-hidden"
              style={{
                background: autoContrastCover
                  ? autoContrastCover.gradient
                  : `linear-gradient(135deg, ${brandColor} 0%, color-mix(in srgb, ${brandColor} 60%, #09090b) 100%)`,
              }}
            >
              {/* Brillo geométrico sutil */}
              <div
                className="absolute -top-12 -right-12 w-48 h-48 rounded-full pointer-events-none opacity-20"
                style={{ background: "radial-gradient(circle, #ffffff 0%, transparent 70%)" }}
              />
              <div
                className="absolute -bottom-8 right-1/4 w-36 h-36 rounded-full pointer-events-none opacity-15"
                style={{ background: "radial-gradient(circle, #ffffff 0%, transparent 70%)" }}
              />
              {hasBannerTexts && (
                <div
                  data-testid="profile-banner-text"
                  className={cn(
                    "absolute inset-0 z-10 flex flex-col justify-center pr-4 pb-3 text-left pointer-events-none",
                    isMockup
                      ? "px-4 pl-24"
                      : "px-4 sm:px-8 pl-24 sm:pl-36 md:pl-44 sm:pb-0",
                  )}
                >
                  {store.bannerTitle && (
                    <h2
                      className={cn(
                        "font-extrabold tracking-tight leading-tight",
                        !autoContrastCover && "text-white",
                        isMockup ? "text-base" : "text-base sm:text-2xl",
                      )}
                      style={autoContrastCover ? { color: autoContrastCover.textColor } : undefined}
                    >
                      {store.bannerTitle}
                    </h2>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. ZONA DE PERFIL SOLAPADA (Logo cuadrado redondeado + Nombre + Acciones) */}
        <div className={cn("relative pb-5 pt-1", isMockup ? "px-4" : "px-4 sm:px-6")}>
          <div
            className={cn(
              "flex justify-between gap-3 -mt-9 mb-3",
              isMockup
                ? "flex-col"
                : "flex-col sm:flex-row sm:items-end sm:-mt-12 md:-mt-14",
            )}
          >
            {/* LOGO CUADRADO CON BORDES REDONDEADOS (Montado en el borde inferior izquierdo) */}
            <div className="relative z-20 shrink-0" data-testid="profile-logo">
              <div
                className={cn(
                  "rounded-2xl p-1 shadow-lg border-2 border-background",
                  showDarkLogoPlate ? "bg-white" : "bg-card",
                  isMockup
                    ? "w-[76px] h-[76px]"
                    : "w-[76px] h-[76px] sm:w-[92px] sm:h-[92px] md:w-[104px] md:h-[104px]",
                )}
              >
                {store.logo ? (
                  <img
                    src={getOptimizedImageUrl(store.logo, 250)}
                    alt={store.name}
                    className="w-full h-full rounded-xl object-cover"
                  />
                ) : (
                  <div
                    className={cn(
                      "w-full h-full rounded-xl flex items-center justify-center font-black text-2xl sm:text-3xl shadow-inner",
                      !autoContrastCover && "text-white",
                    )}
                    style={{
                      backgroundColor: brandColor,
                      ...(autoContrastCover ? { color: autoContrastCover.textColor } : {}),
                    }}
                  >
                    {initial}
                  </div>
                )}
              </div>
            </div>

            {/* BOTONES DE ACCIÓN (Desktop real, ocultos en simulador móvil isMockup) */}
            {!isMockup && (
              <div className="hidden sm:flex items-center gap-2 pb-1">
                <button
                  type="button"
                  onClick={supportClick}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:opacity-90 active:scale-95 transition"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  <span>Pedir por WhatsApp</span>
                </button>
                {showBioInfo && (
                  <a
                    href={bioHref}
                    data-testid="profile-info-button"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold transition"
                  >
                    <Info className="h-4 w-4 text-muted-foreground" />
                    <span>Info</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleShare}
                  className="p-2 rounded-xl border border-border bg-card hover:bg-muted text-muted-foreground transition"
                  title="Compartir catálogo"
                >
                  <Share2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* NOMBRE Y ESCLOGAN */}
          <div className="space-y-1 max-w-2xl">
            <h1
              className={cn(
                "font-extrabold text-foreground tracking-tight leading-tight",
                isMockup ? "text-xl" : "text-xl sm:text-2xl md:text-3xl",
              )}
            >
              {store.name}
            </h1>
            {store.bannerTagline && (
              <p
                className={cn(
                  "text-muted-foreground font-medium leading-relaxed",
                  isMockup ? "text-xs" : "text-xs sm:text-sm",
                )}
              >
                {store.bannerTagline}
              </p>
            )}
          </div>

          {/* 3. FILA DE ETIQUETAS (Tags comerciales + Dirección) */}
          {hasBadgesRow && (
            <div
              data-testid="profile-badges"
              className="mt-3.5 pt-3 border-t border-border/60 flex flex-wrap items-center gap-2"
            >
              {profileTags.map((tag, idx) => (
                <div
                  key={`${tag.id}-${idx}`}
                  data-testid={tag.id === "custom" ? `profile-tag-custom-${idx}` : `profile-tag-${tag.id}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted/70 text-foreground border border-border/60 shadow-2xs"
                >
                  {renderProfileTagIcon(tag)}
                  <span>{formatProfileTagLabel(tag)}</span>
                </div>
              ))}
              {trimmedAddress && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-muted/70 text-foreground border border-border/50 shadow-2xs">
                  <MapPin className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                  <span>{trimmedAddress}</span>
                </div>
              )}
            </div>
          )}

          {/* 4. FILA COMPACTA DE REDES SOCIALES (Link en Bio) */}
          {validQuickLinks.length > 0 && (
            <div
              data-testid="profile-social-links"
              className="mt-2.5 flex flex-wrap items-center gap-2"
            >
              {validQuickLinks.map((link, idx) => {
                const labelText = link.label || (link as { title?: string }).title || "";
                const branding = getQuickLinkBranding(labelText, link.url, "h-7 w-7");
                return (
                  <a
                    key={`${branding.platform}-${idx}`}
                    href={normalizeQuickLinkHref(link.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={labelText || branding.platform}
                    title={labelText || branding.platform}
                    data-testid={`profile-social-${branding.platform}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full overflow-hidden shadow-2xs hover:scale-105 active:scale-95 transition-transform"
                  >
                    {branding.coloredIcon}
                  </a>
                );
              })}
            </div>
          )}

          {/* ACCIONES MÓVIL (Full width; siempre visible cuando isMockup simula teléfono) */}
          <div className={cn("items-center gap-2 mt-3.5 pt-1", isMockup ? "flex" : "flex sm:hidden")}>
            <button
              type="button"
              onClick={supportClick}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-xs active:scale-98"
            >
              <WhatsAppIcon className="h-4 w-4" />
              <span>Pedir por WhatsApp</span>
            </button>
            {showBioInfo && (
              <a
                href={bioHref}
                data-testid="profile-info-mobile-button"
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted transition"
              >
                <Info className="h-4 w-4 text-muted-foreground" />
                <span>Info</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleShare}
              className="p-2 rounded-xl border border-border bg-card text-muted-foreground hover:bg-muted transition"
              title="Compartir catálogo"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>

        </div>

      </div>
    </div>
  );
};
