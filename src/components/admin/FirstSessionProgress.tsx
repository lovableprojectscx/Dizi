import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Copy, ExternalLink, ImagePlus, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { withUtmSource } from "@/lib/category-link";
import {
  resolveFirstSessionPreviewStore,
  type LocalPreviewEntry,
} from "@/lib/first-session-preview";
import { useApp } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { claimTrialRewards } from "@/lib/trial-rewards";
import type { Store } from "@/lib/types";

const LazyPublicCatalog = lazy(() =>
  import("@/components/public/PublicCatalog").then((mod) => ({ default: mod.PublicCatalog })),
);

export interface FirstSessionProgressProps {
  store: Store;
  publishedCount: number;
  targetCount?: number;
  localPreviews?: Record<string, LocalPreviewEntry>;
  onAddMore: () => void;
  onEditLastProduct?: () => void;
  onGoToDashboard: () => void;
}

/**
 * Pantalla "Mira cómo va quedando" (RF-73.5, RF-73.17b, RF-73.20, RF-73.21 #6):
 * - Oculta encabezado y buscador dentro de la vista previa (mismo patrón que `f53-compact-preview`)
 *   y escala proporcionalmente para mostrar portada + primer producto (foto, nombre, precio) sin deslizar.
 * - Abre SIEMPRE desde arriba (`scrollTop = 0`).
 * - El catálogo vive dentro de un contenedor `inert` (sin enlaces/botones alcanzables por teclado ni clic)
 *   y el enlace a la tienda real es una capa hermana encima (sin `<a>` anidados).
 * - Con 1 a 4 productos: naranja "Agregar más productos", borde "Compartir mi tienda", texto "Corregir" y "Administrar mi tienda".
 * - Con 5 o más: naranja "Compartir mi tienda", borde "Agregar más productos", texto "Copiar link" y "Administrar mi tienda".
 */
export function FirstSessionProgress({
  store,
  publishedCount,
  targetCount = 5,
  localPreviews,
  onAddMore,
  onEditLastProduct,
  onGoToDashboard,
}: FirstSessionProgressProps) {
  const previewStore = useMemo(
    () => (localPreviews ? resolveFirstSessionPreviewStore(store, localPreviews) : store),
    [store, localPreviews],
  );
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const previewFrameRef = useRef<HTMLDivElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const inertWrapperRef = useRef<HTMLDivElement | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const [frameWidth, setFrameWidth] = useState(328);
  const [frameHeight, setFrameHeight] = useState(400);
  const [singleFitScale, setSingleFitScale] = useState<number | null>(null);
  const [scaledContentHeight, setScaledContentHeight] = useState<number | null>(null);

  const isComplete = publishedCount >= targetCount;
  const clampedCount = Math.min(publishedCount, targetCount);
  const progressPct = Math.min(100, Math.round((clampedCount / targetCount) * 100));
  const badgeText = isComplete
    ? `${publishedCount} productos`
    : `${publishedCount} de ${targetCount} productos`;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const displayHost =
    typeof window !== "undefined" && window.location.host
      ? window.location.host
      : "dizi.idenza.site";
  const publicUrl = `${origin}/t/${store.slug}`;
  const canonicalDisplayUrl = `${displayHost}/t/${store.slug}`;
  const shareUrl = withUtmSource(publicUrl, "whatsapp");

  // Medir ancho real del marco para escalar el catálogo a ancho exacto sin huecos
  useEffect(() => {
    const el = previewFrameRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0) setFrameWidth(w);
      if (h > 0) setFrameHeight(h);
    };
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Aplicar atributo `inert` al contenedor del catálogo (compatible con React 18)
  useEffect(() => {
    const el = inertWrapperRef.current;
    if (!el) return;
    el.setAttribute("inert", "");
  }, []);

  // Bloquear scroll del body y atrapar foco dentro del portal
  useEffect(() => {
    if (typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const root = overlayRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null && !el.closest("[inert]"));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // RF-73.21 #6: abrir SIEMPRE desde arriba
  useEffect(() => {
    const container = previewScrollRef.current;
    if (!container) return;
    container.scrollTop = 0;

    const markReady = () => {
      const hasCard = Boolean(container.querySelector('[data-testid="product-card"], article'));
      if (hasCard) {
        setPreviewReady(true);
        return true;
      }
      return false;
    };

    if (markReady()) return;

    const observer = new MutationObserver(() => {
      if (markReady()) observer.disconnect();
    });
    observer.observe(container, { childList: true, subtree: true });

    const fallbackTimer = window.setTimeout(() => {
      setPreviewReady(true);
      observer.disconnect();
    }, 1500);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [store.products.length]);

  const shareLoggedRef = useRef(false);

  const triggerPostShareActions = async () => {
    if (shareLoggedRef.current) return;
    shareLoggedRef.current = true;
    try {
      const { logShareEvent } = await import("@/lib/share-image/metrics");
      await logShareEvent(supabase, {
        storeId: store.id,
        productId: null,
        style: "catalogo",
        size: "historia",
        source: "catalogo",
      });

      const result = await claimTrialRewards(store.id, supabase);
      if (result.totalDaysAdded > 0) {
        useApp.getState().applyGrantedTrialDays(store.id, result.totalDaysAdded);
        useApp.getState().fetchData(true);
      }
    } catch (err) {
      shareLoggedRef.current = false;
      console.warn("[FirstSessionProgress] Error en post-share actions:", err);
    }
  };

  const handleCopyAndLog = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copiado para compartir");
      await triggerPostShareActions();
    } catch {
      toast.error("No se pudo copiar automáticamente");
    }
  };

  const handleShare = async () => {
    const shareText = `¡Mira mi catálogo digital de ${store.name}!`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: store.name, text: shareText, url: shareUrl });
        await triggerPostShareActions();
        return;
      } catch (err: unknown) {
        const name = err && typeof err === "object" ? (err as { name?: string }).name : "";
        if (name === "AbortError") {
          return;
        }
      }
    }
    await handleCopyAndLog();
  };

  const baseRenderWidth = 390;
  const baseScaleFactor = Math.min(1, frameWidth / baseRenderWidth);
  const isSingleProduct = publishedCount === 1;
  const scaleFactor =
    isSingleProduct && singleFitScale !== null ? singleFitScale : baseScaleFactor;

  // Error #3 (F73-B): con 1 producto a todo ancho, ajustar escala (mín. 0.55) para que quepan portada, foto, nombre y precio.
  useEffect(() => {
    if (!isSingleProduct) {
      setSingleFitScale(null);
      return;
    }
    const wrapper = inertWrapperRef.current;
    if (!wrapper || !previewReady || frameHeight <= 0) return;

    const recalc = () => {
      const article = wrapper.querySelector<HTMLElement>("article");
      if (!article) return;
      const wrapperRect = wrapper.getBoundingClientRect();
      const articleRect = article.getBoundingClientRect();
      const currentScale = scaleFactor > 0 ? scaleFactor : baseScaleFactor;
      const unscaledBottom = (articleRect.bottom - wrapperRect.top) / currentScale;
      if (unscaledBottom <= 0) return;
      const ideal = (frameHeight - 10) / unscaledBottom;
      const clamped = Math.max(0.55, Math.min(baseScaleFactor, Number(ideal.toFixed(3))));
      if (Math.abs(clamped - (singleFitScale ?? baseScaleFactor)) > 0.01) {
        setSingleFitScale(clamped);
      }
    };

    recalc();
    const t = window.setTimeout(recalc, 120);
    return () => window.clearTimeout(t);
  }, [isSingleProduct, previewReady, frameHeight, baseScaleFactor, scaleFactor, singleFitScale, store.model, store.photoFormat]);

  // Medir altura real sin escala para que el contenedor escalado no deje espacio blanco abajo (Remate #2)
  useEffect(() => {
    const el = inertWrapperRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = el.scrollHeight || el.offsetHeight;
      if (h > 0) setScaledContentHeight(Math.ceil(h * scaleFactor));
    };
    updateHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scaleFactor, store.products.length, previewReady]);

  if (typeof document === "undefined") return null;

  const content = (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Mira cómo va quedando"
      data-testid="first-session-progress"
      className="fixed inset-0 z-[100] flex flex-col bg-background h-[100dvh] overflow-y-auto"
    >
      <style>{`
        .f73-progress-preview header[data-testid="catalog-header"] { display: none !important; }
        .f73-progress-preview div.flex.gap-2:has(input),
        .f73-progress-preview div.relative:has(> input),
        .f73-progress-preview div.space-y-3:has(> .overflow-x-auto) { display: none !important; }
      `}</style>
      <div className="mx-auto w-full max-w-md flex-1 flex flex-col px-4 py-3 pb-4 gap-2">
        {/* Cabecera y progreso */}
        <div className="space-y-1 shrink-0">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-3 py-0.5 text-xs font-bold">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span data-testid="first-session-progress-badge">{badgeText}</span>
          </div>
          <h1 className="text-lg font-extrabold tracking-tight text-foreground leading-tight">
            Mira cómo va quedando
          </h1>
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* RF-73.17(b): link visible siempre */}
        <div
          data-testid="first-session-progress-link"
          className="text-[12px] text-muted-foreground flex items-center justify-between gap-2 shrink-0 px-0.5"
        >
          <span className="truncate font-medium">{canonicalDisplayUrl}</span>
          <a
            href={publicUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-primary font-semibold shrink-0 hover:underline"
          >
            <span>Abrir</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        {/* Vista previa real: <a> hermano DENTRO del scroll para permitir deslizar y tocar sin huecos (Remate #2) */}
        <div
          ref={previewFrameRef}
          className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden flex-1 min-h-[320px] max-h-[480px] relative"
        >
          <div
            ref={previewScrollRef}
            data-testid="first-session-preview-scroll"
            data-preview-ready={previewReady ? "true" : "false"}
            className="f73-progress-preview w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
          >
            <div
              className="relative w-full"
              style={scaledContentHeight ? { height: `${scaledContentHeight}px` } : undefined}
            >
              <div
                ref={inertWrapperRef}
                className="origin-top-left pointer-events-none select-none"
                style={{
                  width: `${baseRenderWidth}px`,
                  marginLeft:
                    isSingleProduct && scaleFactor < baseScaleFactor
                      ? `${Math.max(0, Math.round((frameWidth - baseRenderWidth * scaleFactor) / 2))}px`
                      : undefined,
                  transform: `scale(${scaleFactor})`,
                }}
              >
                <Suspense
                  fallback={
                    <div className="flex items-center justify-center h-[320px] text-sm text-muted-foreground">
                      Cargando tu catálogo...
                    </div>
                  }
                >
                  <LazyPublicCatalog store={previewStore} mode="catalog" isMockup={true} />
                </Suspense>
              </div>

              {/* Enlace hermano que cubre todo el contenido escalado: tocar abre la tienda, deslizar mueve el scroll */}
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                data-testid="first-session-preview-link"
                aria-label="Abrir mi tienda en otra pestaña"
                className="absolute inset-0 z-10 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* RF-73.20: Botones según cantidad (1-4 vs 5+), NUNCA dos naranjas */}
        <div className="space-y-1.5 pt-0.5 shrink-0">
          {isComplete ? (
            <>
              <Button
                type="button"
                data-testid="first-session-share"
                onClick={handleShare}
                className="w-full min-h-[46px] rounded-xl text-base font-bold gap-2 cursor-pointer"
              >
                <Share2 className="h-5 w-5" />
                <span>Compartir mi tienda</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="first-session-add-more"
                onClick={onAddMore}
                className="w-full min-h-[42px] rounded-xl text-sm font-semibold gap-2 cursor-pointer"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Agregar más productos</span>
              </Button>
              <div className="flex items-center justify-center gap-5">
                <button
                  type="button"
                  data-testid="first-session-copy-link"
                  onClick={handleCopyAndLog}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-foreground/80 hover:text-foreground underline underline-offset-2 cursor-pointer min-h-[36px]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copiar link</span>
                </button>
                <button
                  type="button"
                  data-testid="first-session-go-dashboard"
                  onClick={onGoToDashboard}
                  className="text-xs font-semibold text-foreground/80 hover:text-foreground underline underline-offset-2 cursor-pointer min-h-[36px]"
                >
                  Administrar mi tienda
                </button>
              </div>
            </>
          ) : (
            <>
              <Button
                type="button"
                data-testid="first-session-add-more"
                onClick={onAddMore}
                className="w-full min-h-[46px] rounded-xl text-base font-bold gap-2 cursor-pointer"
              >
                <ImagePlus className="h-5 w-5" />
                <span>Agregar más productos</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="first-session-share"
                onClick={handleShare}
                className="w-full min-h-[42px] rounded-xl text-sm font-semibold gap-2 cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                <span>Compartir mi tienda</span>
              </Button>
              <div className="flex items-center justify-center gap-5">
                {onEditLastProduct && (
                  <button
                    type="button"
                    data-testid="first-session-edit-last"
                    onClick={onEditLastProduct}
                    className="text-xs font-semibold text-foreground/80 hover:text-foreground underline underline-offset-2 cursor-pointer min-h-[36px]"
                  >
                    Corregir
                  </button>
                )}
                <button
                  type="button"
                  data-testid="first-session-go-dashboard"
                  onClick={onGoToDashboard}
                  className="text-xs font-semibold text-foreground/80 hover:text-foreground underline underline-offset-2 cursor-pointer min-h-[36px]"
                >
                  Administrar mi tienda
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
