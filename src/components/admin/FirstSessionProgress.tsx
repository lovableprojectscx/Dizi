import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Copy, ExternalLink, ImagePlus, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { withUtmSource } from "@/lib/category-link";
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
  onAddMore: () => void;
  onEditLastProduct?: () => void;
  onGoToDashboard: () => void;
}

/**
 * Pantalla "Mira cómo va quedando" (RF-73.5, RF-73.17b, RF-73.20, RF-73.21 #6):
 * - Abre SIEMPRE desde arriba (`scrollTop = 0`), a escala, mostrando portada y primer producto.
 * - Tocar la vista previa abre la tienda real en otra pestaña.
 * - Con 1 a 4 productos: naranja "Agregar más productos", borde "Compartir mi tienda", texto "Corregir" y "Administrar mi tienda".
 * - Con 5 o más: naranja "Compartir mi tienda", borde "Agregar más productos", texto "Copiar link" y "Administrar mi tienda".
 * - Nunca dos botones naranjas.
 * - Copiar o compartir registra `logShareEvent` y `claimTrialRewards` (una sola vez por acción, sin registrar si cancela).
 */
export function FirstSessionProgress({
  store,
  publishedCount,
  targetCount = 5,
  onAddMore,
  onEditLastProduct,
  onGoToDashboard,
}: FirstSessionProgressProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const [previewReady, setPreviewReady] = useState(false);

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
      ).filter((el) => el.offsetParent !== null);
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

  // RF-73.21 #6: abrir SIEMPRE desde arriba (reemplaza punto 13 anterior)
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
      <div className="mx-auto w-full max-w-md flex-1 flex flex-col px-4 py-3 pb-5 gap-2.5">
        {/* Cabecera y progreso */}
        <div className="space-y-1.5 shrink-0">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-3 py-1 text-xs font-bold">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span data-testid="first-session-progress-badge">{badgeText}</span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">
            Mira cómo va quedando
          </h1>
          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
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

        {/* Vista previa real: abre desde arriba, a escala, tocarla abre la tienda en otra pestaña */}
        <a
          href={publicUrl}
          target="_blank"
          rel="noreferrer"
          data-testid="first-session-preview-link"
          aria-label="Abrir mi tienda en otra pestaña"
          className="block rounded-2xl border border-border bg-card shadow-sm overflow-hidden flex-1 min-h-[260px] max-h-[430px] relative"
        >
          <div
            ref={previewScrollRef}
            data-testid="first-session-preview-scroll"
            data-preview-ready={previewReady ? "true" : "false"}
            className="w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
          >
            <div className="pointer-events-none select-none">
              <Suspense
                fallback={
                  <div className="flex items-center justify-center h-[260px] text-sm text-muted-foreground">
                    Cargando tu catálogo...
                  </div>
                }
              >
                <LazyPublicCatalog store={store} mode="catalog" isMockup={true} />
              </Suspense>
            </div>
          </div>
        </a>

        {/* RF-73.20: Botones según cantidad (1-4 vs 5+), NUNCA dos naranjas */}
        <div className="space-y-2 pt-0.5 shrink-0">
          {isComplete ? (
            <>
              <Button
                type="button"
                data-testid="first-session-share"
                onClick={handleShare}
                className="w-full min-h-[48px] rounded-xl text-base font-bold gap-2 cursor-pointer"
              >
                <Share2 className="h-5 w-5" />
                <span>Compartir mi tienda</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="first-session-add-more"
                onClick={onAddMore}
                className="w-full min-h-[44px] rounded-xl text-sm font-semibold gap-2 cursor-pointer"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Agregar más productos</span>
              </Button>
              <div className="flex items-center justify-center gap-5 pt-0.5">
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
                className="w-full min-h-[48px] rounded-xl text-base font-bold gap-2 cursor-pointer"
              >
                <ImagePlus className="h-5 w-5" />
                <span>Agregar más productos</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="first-session-share"
                onClick={handleShare}
                className="w-full min-h-[44px] rounded-xl text-sm font-semibold gap-2 cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                <span>Compartir mi tienda</span>
              </Button>
              <div className="flex items-center justify-center gap-5 pt-0.5">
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
