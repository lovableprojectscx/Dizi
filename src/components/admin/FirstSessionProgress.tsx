import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, CheckCircle2, ImagePlus, Share2 } from "lucide-react";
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
  onGoToDashboard: () => void;
}

/**
 * Pantalla "Mira cómo va quedando" (RF-73.5):
 * - Renderizada en portal a `document.body` con foco atrapado y scroll del body bloqueado.
 * - Muestra el catálogo real del usuario en modo vista previa (`isMockup`), deslizable sin poder comprar/navegar.
 * - Posiciona automáticamente la vista previa a la altura del primer producto.
 * - Badge: "N de 5 productos" mientras < 5; "N productos" con 5 o más (Punto 8).
 * - Compartir registra `logShareEvent` y `claimTrialRewards` como `ShareStoreCard`, sin registrar si cancela (Punto 9).
 */
export function FirstSessionProgress({
  store,
  publishedCount,
  targetCount = 5,
  onAddMore,
  onGoToDashboard,
}: FirstSessionProgressProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const [previewReady, setPreviewReady] = useState(false);

  const clampedCount = Math.min(publishedCount, targetCount);
  const progressPct = Math.min(100, Math.round((clampedCount / targetCount) * 100));
  const badgeText =
    publishedCount >= targetCount
      ? `${publishedCount} productos`
      : `${publishedCount} de ${targetCount} productos`;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const publicUrl = `${origin}/t/${store.slug}`;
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
          'button:not([disabled]), [tabindex]:not([tabindex="-1"])',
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

  // Punto 13: auto-posicionar la vista previa a la altura del primer producto al montar el catálogo
  useEffect(() => {
    const container = previewScrollRef.current;
    if (!container) return;

    const scrollToFirstProduct = () => {
      const target = container.querySelector<HTMLElement>(
        '[data-testid="product-card"], article',
      );
      if (!target) return false;
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const stickyHeaderOffset = 120;
      const isAlreadyVisible =
        targetRect.top >= containerRect.top + stickyHeaderOffset &&
        targetRect.bottom <= containerRect.bottom;
      if (!isAlreadyVisible) {
        const delta = targetRect.top - containerRect.top - stickyHeaderOffset;
        if (delta > 0) {
          container.scrollTop = container.scrollTop + delta;
        }
      }
      setPreviewReady(true);
      return true;
    };

    if (scrollToFirstProduct()) return;

    const observer = new MutationObserver(() => {
      if (scrollToFirstProduct()) {
        observer.disconnect();
      }
    });
    observer.observe(container, { childList: true, subtree: true });

    const fallbackTimer = window.setTimeout(() => {
      scrollToFirstProduct();
      observer.disconnect();
    }, 1500);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [store.products.length]);

  const triggerPostShareActions = async () => {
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
      console.warn("[FirstSessionProgress] Error en post-share actions:", err);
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
        // Punto 9: si la dueña cancela el menú nativo, NO copiar ni registrar nada
        if (name === "AbortError") {
          return;
        }
        // Otro error distinto de AbortError: cae a copiar link
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copiado para compartir");
      await triggerPostShareActions();
    } catch {
      toast.error("No se pudo copiar automáticamente");
    }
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
      <div className="mx-auto w-full max-w-md flex-1 flex flex-col px-4 py-4 pb-6 gap-3">
        {/* Cabecera y progreso */}
        <div className="space-y-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-3 py-1 text-xs font-bold">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span data-testid="first-session-progress-badge">{badgeText}</span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            Mira cómo va quedando
          </h1>
          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Vista previa real del catálogo: deslizable pero sin poder navegar/comprar dentro */}
        <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden flex-1 min-h-[260px] max-h-[460px] relative">
          <div
            ref={previewScrollRef}
            data-testid="first-session-preview-scroll"
            data-preview-ready={previewReady ? "true" : "false"}
            className="w-full h-full overflow-y-auto overscroll-contain touch-pan-y"
          >
            <div className="pointer-events-none select-none">
              <Suspense
                fallback={
                  <div className="flex items-center justify-center h-[280px] text-sm text-muted-foreground">
                    Cargando tu catálogo...
                  </div>
                }
              >
                <LazyPublicCatalog store={store} mode="catalog" isMockup={true} />
              </Suspense>
            </div>
          </div>
        </div>

        {/* 3 acciones principales */}
        <div className="space-y-2 pt-1 shrink-0">
          <Button
            type="button"
            data-testid="first-session-add-more"
            onClick={onAddMore}
            className="w-full min-h-[48px] rounded-xl text-base font-bold gap-2 cursor-pointer"
          >
            <ImagePlus className="h-5 w-5" />
            <span>Agregar más productos</span>
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              data-testid="first-session-share"
              onClick={handleShare}
              className="min-h-[44px] rounded-xl text-sm font-semibold gap-1.5 cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              <span>Compartir</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              data-testid="first-session-go-dashboard"
              onClick={onGoToDashboard}
              className="min-h-[44px] rounded-xl text-sm font-semibold gap-1.5 cursor-pointer"
            >
              <span>Ir al panel</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
