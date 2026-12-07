import React from "react";
import {
  Globe,
  MapPin,
  Instagram,
  Facebook,
  Linkedin,
  Phone,
  Youtube,
  Music,
  Twitter,
  LayoutGrid,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { QuickLink } from "@/lib/types";
import { getBioPlatformInfo } from "@/lib/link-bio-panel-state";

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

const getPlatformColors = (platform: string) => {
  if (platform === "whatsapp") return { bg: "#25D366", border: "#128C7E" };
  if (platform === "instagram") return { bg: "#dc2743", border: "#bc1888" };
  if (platform === "facebook") return { bg: "#1877f2", border: "#1062cc" };
  if (platform === "tiktok") return { bg: "#000000", border: "#111111" };
  if (platform === "linkedin") return { bg: "#0077b5", border: "#005a8a" };
  if (platform === "location") return { bg: "#ea4335", border: "#d93025" };
  if (platform === "youtube") return { bg: "#ff0000", border: "#cc0000" };
  if (platform === "spotify") return { bg: "#1DB954", border: "#1aa34a" };
  if (platform === "pinterest") return { bg: "#BD081C", border: "#a60718" };
  if (platform === "twitter") return { bg: "#000000", border: "#222222" };
  return { bg: "#1f2937", border: "#374151" };
};

const getMockupBrandIcon = (platform: string, iconName?: string, isMonochrome?: boolean) => {
  const iconClass = "h-3.5 w-3.5";

  if (iconName) {
    if (iconName === "globe") return <Globe className={iconClass} />;
    if (iconName === "phone") return <Phone className={iconClass} />;
    if (iconName === "map-pin") return <MapPin className={iconClass} />;
    if (iconName === "instagram") return <Instagram className={iconClass} />;
    if (iconName === "facebook") return <Facebook className={iconClass} />;
    if (iconName === "linkedin") return <Linkedin className={iconClass} />;
    if (iconName === "youtube") return <Youtube className={iconClass} />;
    if (iconName === "music" || iconName === "spotify") return <Music className={iconClass} />;
    if (iconName === "twitter") return <Twitter className={iconClass} />;
    if (iconName === "tiktok") return <Tiktok className={iconClass} />;
  }

  if (isMonochrome) {
    if (platform === "whatsapp") return <Phone className={iconClass} />;
    if (platform === "location") return <MapPin className={iconClass} />;
    if (platform === "instagram") return <Instagram className={iconClass} />;
    if (platform === "facebook") return <Facebook className={iconClass} />;
    if (platform === "linkedin") return <Linkedin className={iconClass} />;
    if (platform === "youtube") return <Youtube className={iconClass} />;
    if (platform === "spotify") return <Music className={iconClass} />;
    if (platform === "twitter") return <Twitter className={iconClass} />;
    if (platform === "tiktok") return <Tiktok className={iconClass} />;
    return null;
  }

  if (platform === "whatsapp") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="12" fill="#25d366" />
        <path
          fill="#FFF"
          d="M12.004 2C6.48 2 2 6.48 2 12.004c0 1.767.46 3.427 1.267 4.887L2 22l5.227-1.373A9.972 9.972 0 0 0 12.004 22c5.524 0 10.004-4.48 10.004-10.004C22.008 6.48 17.528 2 12.004 2zm4.846 11.233c-.23.633-1.34 1.167-1.854 1.25-.47.083-1.077.15-3.083-.683-2.56-1.06-4.226-3.67-4.353-3.84-.127-.17-.99-1.32-.99-2.52 0-1.2.62-1.78.84-2.02.22-.24.47-.3.63-.3.16 0 .32 0 .46.01.15.01.35-.06.55.42.2.49.69 1.68.75 1.8.06.12.1.26.02.42-.08.16-.12.26-.24.4-.12.14-.25.32-.36.43-.12.13-.25.27-.1.53.15.26.66 1.09 1.41 1.76.97.87 1.79 1.14 2.05 1.27.26.13.41.11.56-.06.15-.17.65-.76.82-1.02.17-.26.34-.22.57-.13.23.09 1.47.69 1.72.82.25.13.42.19.48.3.06.11.06.63-.17 1.26z"
          transform="scale(0.75) translate(4, 4)"
        />
      </svg>
    );
  }
  if (platform === "location") {
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="12" fill="#ea4335" />
        <path
          fill="#FFF"
          d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"
          transform="scale(0.7) translate(5, 4)"
        />
      </svg>
    );
  }
  if (platform === "instagram") {
    return <Instagram className="h-3 w-3 text-pink-600 animate-in fade-in" />;
  }
  if (platform === "facebook") {
    return <Facebook className="h-3 w-3 text-blue-600 animate-in fade-in" />;
  }
  if (platform === "linkedin") {
    return <Linkedin className="h-3 w-3 text-[#0077b5] animate-in fade-in" />;
  }
  if (platform === "youtube") {
    return <Youtube className="h-3 w-3 text-red-600 animate-in fade-in" />;
  }
  if (platform === "spotify") {
    return <Music className="h-3 w-3 text-emerald-600 animate-in fade-in" />;
  }
  if (platform === "twitter") {
    return <Twitter className="h-3 w-3 text-black dark:text-white animate-in fade-in" />;
  }
  if (platform === "tiktok") {
    return <Tiktok className="h-3 w-3 text-black dark:text-white animate-in fade-in" />;
  }

  return null;
};

export interface BioPhonePreviewProps {
  name: string;
  logo: string;
  bioDescription: string;
  brandColor?: string;
  bannerImage?: string;
  phone: string;
  locationAddress: string;
  locationLat?: number;
  locationLng?: number;
  customLinks: QuickLink[];
  bioTheme?: string;
  bioButtonStyle?: string;
  bioButtonColor?: string;
  bioButtonTextColor?: string;
  bioBgImage?: string;
  bioBgColor?: string;
  bioTypography?: string;
  showMap?: boolean;
  showCatalogButton?: boolean;
}

/**
 * Maqueta en tiempo real de la vista móvil del Link en Bio (solo dentro del panel).
 * Muestra todos los enlaces configurados sin recorte silencioso (RF-67.2).
 */
export function BioPhonePreview({
  name,
  logo,
  bioDescription,
  brandColor,
  bannerImage,
  phone,
  locationAddress,
  locationLat,
  locationLng,
  customLinks,
  bioTheme = "default",
  bioButtonStyle = "pill-solid",
  bioButtonColor,
  bioButtonTextColor,
  bioBgImage,
  bioBgColor,
  bioTypography = "sans",
  showMap = true,
  showCatalogButton = false,
}: BioPhonePreviewProps) {
  const hasWhatsApp = Boolean(phone && phone.trim());
  const hasLocation = !!(showMap !== false && locationAddress.trim() && locationLat && locationLng);

  const allLinks = [
    ...(hasWhatsApp
      ? [
          {
            label: "WhatsApp",
            url: "",
            icon: "whatsapp",
            char: "W",
            bgColor: undefined,
            textColor: undefined,
            thumbnailUrl: undefined,
            iconName: undefined,
          },
        ]
      : []),
    ...(hasLocation
      ? [
          {
            label: "Ubicación",
            url: "",
            icon: "location",
            char: "U",
            bgColor: undefined,
            textColor: undefined,
            thumbnailUrl: undefined,
            iconName: undefined,
          },
        ]
      : []),
    ...customLinks.map((l) => {
      const { platform, char } = getBioPlatformInfo(l);
      return {
        label: l.label || "Enlace sin título",
        url: l.url,
        icon: platform,
        char,
        bgColor: l.bgColor,
        textColor: l.textColor,
        thumbnailUrl: l.thumbnailUrl,
        iconName: l.iconName,
      };
    }),
  ];

  let mockupBgStyle: React.CSSProperties = {};
  let isMockupDark = false;
  let previewTextColor = "text-foreground";
  let previewMutedColor = "text-muted-foreground";

  if (bioTheme === "default") {
    mockupBgStyle = { background: "hsl(var(--background))" };
    isMockupDark = false;
  } else if (bioTheme === "dark") {
    mockupBgStyle = { background: "#09090b" };
    isMockupDark = true;
  } else if (bioTheme === "sunset") {
    mockupBgStyle = {
      background: "linear-gradient(135deg, #1e1b4b 0%, #311042 50%, #4c1d95 100%)",
    };
    isMockupDark = true;
  } else if (bioTheme === "forest") {
    mockupBgStyle = {
      background: "linear-gradient(135deg, #022c22 0%, #064e3b 50%, #022c22 100%)",
    };
    isMockupDark = true;
  } else if (bioTheme === "neon") {
    mockupBgStyle = { background: "radial-gradient(circle at center, #0c001c 0%, #020005 100%)" };
    isMockupDark = true;
  } else if (bioTheme === "glass") {
    mockupBgStyle = {
      background: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 30%, #311042 70%, #0f172a 100%)",
    };
    isMockupDark = true;
  } else if (bioTheme === "pastel") {
    mockupBgStyle = {
      background: "linear-gradient(135deg, #fef08a 0%, #fbcfe8 50%, #c084fc 100%)",
    };
    isMockupDark = false;
  } else if (bioTheme === "ocean") {
    mockupBgStyle = {
      background: "linear-gradient(135deg, #083344 0%, #0f172a 50%, #0c4a6e 100%)",
    };
    isMockupDark = true;
  } else if (bioTheme === "custom") {
    if (bioBgImage) {
      mockupBgStyle = {
        backgroundImage: `url(${bioBgImage})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      };
      isMockupDark = true;
    } else {
      const color = bioBgColor || "#0f172a";
      mockupBgStyle = { background: color };
      const hex = color.replace("#", "");
      const rgb = parseInt(hex, 16);
      const r = (rgb >> 16) & 0xff;
      const g = (rgb >> 8) & 0xff;
      const b = (rgb >> 0) & 0xff;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      isMockupDark = luma < 128;
    }
  }

  if (bioTheme !== "default") {
    previewTextColor = isMockupDark ? "text-slate-50" : "text-slate-900";
    previewMutedColor = isMockupDark ? "text-slate-300" : "text-slate-600";
  }

  const parts = (bioButtonStyle || "pill-solid").split("-");
  const shape = parts[0] || "pill";
  const type = parts[1] || "solid";

  let radiusClass = "rounded-full";
  if (shape === "rounded") radiusClass = "rounded-[2px]";
  if (shape === "sharp") radiusClass = "rounded-none";

  return (
    <div data-testid="bio-phone-preview" className="w-full max-w-[270px] mx-auto select-none">
      <style>{`
        @keyframes premiumShimmer {
          0% { transform: translateX(-150%) skewX(-15deg); }
          35% { transform: translateX(150%) skewX(-15deg); }
          100% { transform: translateX(150%) skewX(-15deg); }
        }
        .animate-premium-shimmer {
          animation: premiumShimmer 4s infinite ease-in-out;
        }
      `}</style>
      <div className="bg-muted/15 border border-primary/5 rounded-2xl p-3 flex flex-col items-center">
        <p className="text-[10px] font-bold text-muted-foreground mb-3 uppercase tracking-wider">
          Vista previa en tiempo real
        </p>
        <div className="border-[5px] border-slate-950 rounded-[2rem] shadow-xl overflow-hidden aspect-[9/18.5] bg-card relative flex flex-col w-full max-w-[230px]">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 h-3 w-20 bg-slate-950 rounded-b-lg z-50 flex items-center justify-center">
            <div className="h-0.5 w-5 bg-slate-800 rounded-full" />
          </div>
          <div
            className={cn(
              "flex-1 overflow-y-auto scrollbar-none flex flex-col relative text-[9px] p-0 pb-6 transition-colors duration-300",
              isMockupDark ? "dark" : "",
              bioTypography === "sans" && "typography-sans",
              bioTypography === "serif" && "typography-serif",
              bioTypography === "rounded" && "typography-rounded",
              bioTypography === "modern" && "typography-modern",
            )}
            style={mockupBgStyle}
          >
            {/* Banner */}
            <div className="relative w-full h-14 bg-muted/40 overflow-hidden shrink-0">
              {bannerImage ? (
                <img src={bannerImage} alt="Portada" className="w-full h-full object-cover" />
              ) : (
                <div
                  className="w-full h-full"
                  style={{ background: brandColor ? `${brandColor}22` : "hsl(var(--muted))" }}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-transparent to-black/30" />
            </div>

            {/* Profile */}
            <div className="flex flex-col items-center -mt-5 px-2 gap-1 relative z-10">
              <div className="h-10 w-10 rounded-full border-2 border-background bg-muted overflow-hidden shadow-md shrink-0">
                {logo ? (
                  <img src={logo} alt={name} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-primary/20 text-primary font-bold text-[11px]">
                    {name.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-0.5 justify-center">
                <p
                  className={cn(
                    "text-center leading-tight truncate max-w-[140px]",
                    bioTypography === "serif"
                      ? "font-serif-editorial text-[10px] font-normal"
                      : bioTypography === "rounded"
                        ? "font-sans-bloom text-[9px] font-bold"
                        : bioTypography === "modern"
                          ? "font-sans-vibe text-[9px] font-bold"
                          : "font-black uppercase text-[8.5px] font-sans",
                    previewTextColor,
                  )}
                >
                  {name || "Tu Tienda"}
                </p>
                {bioTypography === "serif" && (
                  <span className="text-gray-400 shrink-0 mt-0.5">
                    <svg className="w-2.5 h-2.5 fill-current" viewBox="0 0 24 24">
                      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                    </svg>
                  </span>
                )}
              </div>
              {bioDescription && (
                <p
                  className={cn(
                    "text-center leading-tight line-clamp-2 max-w-[160px]",
                    bioTypography === "serif"
                      ? "font-serif-editorial text-[5.5px] uppercase tracking-[0.1em] font-medium"
                      : bioTypography === "rounded"
                        ? "font-sans-bloom text-[6.5px]"
                        : bioTypography === "modern"
                          ? "font-sans-vibe text-[6.5px]"
                          : "text-[6.5px] font-sans",
                    previewMutedColor,
                  )}
                >
                  {bioDescription}
                </p>
              )}
            </div>

            {/* Links (todos, sin recorte silencioso) */}
            <div className="px-2 pt-2 space-y-1">
              {allLinks.map((link, idx) => {
                const defaultColors = getPlatformColors(link.icon || "custom");
                const baseBg = link.bgColor || bioButtonColor || defaultColors.bg;
                const baseText = link.textColor || bioButtonTextColor || "#ffffff";

                let bg = baseBg;
                let borderCol = link.bgColor || bioButtonColor ? baseBg : defaultColors.border;
                let textCol = baseText;
                let extraClasses = "";

                if (type === "solid") {
                  bg = baseBg;
                  borderCol = link.bgColor || bioButtonColor ? baseBg : defaultColors.border;
                  textCol = baseText;
                } else if (type === "outline") {
                  bg = "transparent";
                  borderCol = baseBg;
                  textCol = link.textColor || bioButtonTextColor || baseBg;
                } else if (type === "glass") {
                  bg = isMockupDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.06)";
                  borderCol = isMockupDark ? "rgba(255, 255, 255, 0.15)" : "rgba(15, 23, 42, 0.12)";
                  textCol =
                    link.textColor || bioButtonTextColor || (isMockupDark ? "#ffffff" : "#0f172a");
                  extraClasses = "backdrop-blur-sm";
                }

                const isCustom = !!(
                  link.bgColor ||
                  link.textColor ||
                  bioButtonColor ||
                  bioButtonTextColor
                );
                const isMonochrome = type === "outline" || type === "glass" || isCustom;

                return (
                  <div
                    key={idx}
                    data-testid="bio-preview-link"
                    className={cn(
                      "relative w-full p-0.5 pr-3 font-extrabold uppercase text-[6px] tracking-wider flex items-center border overflow-hidden transition-all duration-300 hover:shadow-[0_0_10px_var(--hover-glow)] group",
                      radiusClass,
                      extraClasses,
                      bioTypography === "serif"
                        ? "font-serif-editorial"
                        : bioTypography === "rounded"
                          ? "font-sans-bloom"
                          : bioTypography === "modern"
                            ? "font-sans-vibe"
                            : "font-sans",
                    )}
                    style={
                      {
                        background: bg,
                        borderColor: borderCol,
                        color: textCol,
                        "--hover-glow": baseBg.startsWith("linear") ? "#dc2743" : baseBg,
                      } as React.CSSProperties
                    }
                  >
                    <div className="absolute inset-0 w-[200%] h-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-premium-shimmer pointer-events-none" />

                    <div
                      className={cn(
                        "h-5 w-5 flex items-center justify-center shrink-0 mr-1.5 transition-transform duration-300 group-hover:scale-110 overflow-hidden",
                        isMonochrome && !link.thumbnailUrl
                          ? "bg-transparent text-current"
                          : "bg-white rounded-full shadow-inner border border-zinc-100",
                      )}
                    >
                      {link.thumbnailUrl ? (
                        <img
                          src={link.thumbnailUrl}
                          alt={link.label}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        getMockupBrandIcon(link.icon || "custom", link.iconName, isMonochrome) || (
                          <span
                            className={cn(
                              "text-[5px] font-black",
                              !isMonochrome ? "text-gray-800" : "",
                            )}
                          >
                            {link.char}
                          </span>
                        )
                      )}
                    </div>
                    <span className="truncate flex-1 text-center pr-1.5">{link.label}</span>
                  </div>
                );
              })}

              {showCatalogButton && (
                <div
                  className={cn(
                    "relative w-full py-1 font-extrabold uppercase text-[6px] tracking-wider flex items-center justify-center gap-1 border border-dashed rounded-full opacity-80",
                    bioTypography === "serif"
                      ? "font-serif-editorial"
                      : bioTypography === "rounded"
                        ? "font-sans-bloom"
                        : bioTypography === "modern"
                          ? "font-sans-vibe"
                          : "font-sans",
                    previewTextColor,
                  )}
                  style={{ borderColor: "rgba(128,128,128,0.4)", background: "transparent" }}
                >
                  <LayoutGrid className="h-2 w-2" />
                  Ver Catálogo
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
