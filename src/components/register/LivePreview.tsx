import React, { useEffect, useMemo, useRef, useState } from "react";
import { PublicCatalog } from "@/components/public/PublicCatalog";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  buildPreviewStore,
  buildRubroIconCardSvg,
  getAllPreviewImageUrls,
} from "@/lib/register-preview";
import { getThumbnailUrl } from "@/lib/image-utils";

const preloadedUrls = new Set<string>();

function preloadPreviewAssets(niche: string) {
  if (typeof window === "undefined" || typeof Image === "undefined") return;
  const urls = getAllPreviewImageUrls(niche);
  for (const rawUrl of urls) {
    const thumb = getThumbnailUrl(rawUrl) || rawUrl;
    for (const candidate of [thumb, rawUrl]) {
      if (candidate && !preloadedUrls.has(candidate)) {
        preloadedUrls.add(candidate);
        const img = new Image();
        img.decoding = "async";
        img.src = candidate;
      }
    }
  }
}

export interface LivePreviewProps {
  storeName: string;
  niche: string;
  phone: string;
  countryCode: string;
  countryIso: string;
  slug: string;
  /** Muestra el botón "Pedir por WhatsApp" sobre el catálogo al tener WhatsApp válido */
  showWhatsappButton: boolean;
  /** En celular renderiza versión compacta a escala (hueco lateral 0 px en cualquier ancho) */
  compact?: boolean;
}

/**
 * Vista previa en vivo del catálogo durante el registro F53.
 * Reutiliza `<PublicCatalog isMockup={true} />` con una tienda en memoria,
 * calcula la escala desde el ancho real de la caja (0 px vacíos en 360–430 px)
 * y etiqueta TODA foto de ejemplo visible como "Ejemplo" sin modificar `PublicCatalog`.
 */
export default function LivePreview({
  storeName,
  niche,
  phone,
  countryCode,
  countryIso,
  slug,
  showWhatsappButton,
  compact = false,
}: LivePreviewProps) {
  const compactRef = useRef<HTMLDivElement | null>(null);
  const [compactWidth, setCompactWidth] = useState(360);

  useEffect(() => {
    preloadPreviewAssets(niche);
  }, [niche]);

  useEffect(() => {
    if (!compact) return;
    const el = compactRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setCompactWidth(el.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact]);

  const placeholderCardUrl = useMemo(() => buildRubroIconCardSvg(niche), [niche]);

  const previewStore = useMemo(
    () =>
      buildPreviewStore({
        storeName,
        niche,
        phone,
        countryCode,
        countryIso,
        slug,
      }),
    [storeName, niche, phone, countryCode, countryIso, slug],
  );

  // Etiqueta "Ejemplo" en TODA tarjeta de producto o carrusel de recomendados (no solo `article`)
  const placeholderCss = `
    .f53-live-preview article img { background-color: #FAF7F2; background-image: url("${placeholderCardUrl}"); background-size: cover; background-position: center; }
    .f53-live-preview article,
    .f53-live-preview .snap-start:has(img),
    .f53-live-preview [class*="shrink-0"]:has(> img),
    .f53-live-preview button:has(> div > img) { position: relative; }
    .f53-live-preview article::after,
    .f53-live-preview .snap-start:has(img)::after {
      content: "Ejemplo";
      position: absolute;
      top: 6px;
      left: 6px;
      z-index: 5;
      border-radius: 9999px;
      background: rgba(30, 27, 75, 0.78);
      color: #FAF7F2;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.02em;
      padding: 2px 6px;
      line-height: 1.2;
      pointer-events: none;
    }
  `;

  if (compact) {
    const scale = compactWidth / 360;
    const compactHeight = Math.round(256 * scale);
    return (
      <div
        ref={compactRef}
        data-testid="live-preview-compact"
        className="f53-live-preview f53-compact-preview relative w-full rounded-2xl border border-[#312E81]/18 bg-white overflow-hidden shadow-sm pointer-events-none select-none"
        style={{ height: `${compactHeight}px` }}
      >
        <style>{`
          ${placeholderCss}
          .f53-compact-preview header[data-testid="catalog-header"] { display: none !important; }
          .f53-compact-preview div.flex.gap-2:has(input),
          .f53-compact-preview div.relative:has(> input),
          .f53-compact-preview div.space-y-3:has(> .overflow-x-auto) { display: none !important; }
          .f53-compact-preview [data-testid="brand-cover"] {
            margin-top: 6px !important;
            margin-bottom: 4px !important;
            min-height: 68px !important;
            max-height: 82px !important;
            padding: 8px 12px !important;
          }
          .f53-compact-preview [data-testid="brand-cover"] img,
          .f53-compact-preview [data-testid="brand-cover"] > div.rounded-full {
            width: 48px !important;
            height: 48px !important;
          }
          .f53-compact-preview main,
          .f53-compact-preview [data-testid="catalog-main"],
          .f53-compact-preview section {
            padding-top: 2px !important;
            margin-top: 0 !important;
          }
          .f53-compact-preview h2,
          .f53-compact-preview h3 {
            margin-top: 2px !important;
            margin-bottom: 4px !important;
          }
          .f53-compact-preview .pt-6,
          .f53-compact-preview .pt-8,
          .f53-compact-preview .mt-6,
          .f53-compact-preview .mt-8,
          .f53-compact-preview .py-4,
          .f53-compact-preview .py-5,
          .f53-compact-preview .py-6 {
            padding-top: 4px !important;
            padding-bottom: 4px !important;
            margin-top: 4px !important;
          }
        `}</style>
        <div
          className="origin-top-left"
          style={{
            width: "360px",
            transform: `scale(${scale})`,
          }}
        >
          {/* Remate #1: solo en vista compacta celular ocultamos recomendados para que se vean los productos en 238px */}
          <PublicCatalog
            store={{ ...previewStore, showFeatured: false }}
            mode="catalog"
            isMockup={true}
          />
        </div>

        {showWhatsappButton && (
          <div
            data-testid="live-preview-whatsapp-btn"
            className="absolute bottom-2.5 right-2.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-[#075E54] text-white px-3.5 py-1.5 text-xs font-bold shadow-md"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>Pedir por WhatsApp</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="live-preview-desktop"
      className="f53-live-preview f53-desktop-preview relative w-full h-full flex flex-col overflow-hidden pointer-events-none select-none"
    >
      <style>{placeholderCss}</style>
      <div className="flex-1 overflow-hidden">
        <div
          className="origin-top-left"
          style={{
            width: "390px",
            transform: "scale(0.8615)",
          }}
        >
          <PublicCatalog store={previewStore} mode="catalog" isMockup={true} />
        </div>
      </div>

      {showWhatsappButton && (
        <div className="shrink-0 border-t border-[#312E81]/10 bg-white/95 px-3 py-2 flex justify-center">
          <div
            data-testid="live-preview-whatsapp-btn"
            className="inline-flex items-center gap-2 rounded-full bg-[#075E54] text-white px-5 py-2 text-sm font-bold shadow-sm"
          >
            <WhatsAppIcon className="w-4 h-4" />
            <span>Pedir por WhatsApp</span>
          </div>
        </div>
      )}
    </div>
  );
}
