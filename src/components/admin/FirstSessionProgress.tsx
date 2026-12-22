import React, { Suspense, lazy } from "react";
import { ArrowRight, CheckCircle2, ImagePlus, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { withUtmSource } from "@/lib/category-link";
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
 * Muestra el catálogo real del usuario en modo vista previa (`isMockup`),
 * el avance "N de 5 productos" y las 3 acciones: agregar más, compartir, ir al panel.
 */
export function FirstSessionProgress({
  store,
  publishedCount,
  targetCount = 5,
  onAddMore,
  onGoToDashboard,
}: FirstSessionProgressProps) {
  const clampedCount = Math.min(publishedCount, targetCount);
  const progressPct = Math.min(100, Math.round((clampedCount / targetCount) * 100));
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const publicUrl = `${origin}/t/${store.slug}`;
  const shareUrl = withUtmSource(publicUrl, "whatsapp");

  const handleShare = async () => {
    const shareText = `¡Mira mi catálogo digital de ${store.name}!`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: store.name, text: shareText, url: shareUrl });
        return;
      } catch {
        // Usuario canceló o falló share nativo: cae a copiar link
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copiado para compartir");
    } catch {
      toast.error("No se pudo copiar automáticamente");
    }
  };

  return (
    <div
      data-testid="first-session-progress"
      className="fixed inset-0 z-[60] flex flex-col bg-background overflow-y-auto"
    >
      <div className="mx-auto w-full max-w-md flex-1 flex flex-col px-4 py-5 gap-4">
        {/* Cabecera y progreso */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-3 py-1 text-xs font-bold">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span data-testid="first-session-progress-badge">
              {publishedCount} de {targetCount} productos
            </span>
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

        {/* Vista previa real del catálogo */}
        <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden flex-1 min-h-[300px] max-h-[460px] relative">
          <div className="w-full h-full overflow-y-auto pointer-events-none select-none">
            <Suspense
              fallback={
                <div className="flex items-center justify-center h-[300px] text-sm text-muted-foreground">
                  Cargando tu catálogo...
                </div>
              }
            >
              <LazyPublicCatalog store={store} mode="catalog" isMockup={true} />
            </Suspense>
          </div>
        </div>

        {/* 3 acciones principales */}
        <div className="space-y-2.5 pt-1">
          <Button
            type="button"
            data-testid="first-session-add-more"
            onClick={onAddMore}
            className="w-full min-h-[48px] rounded-xl text-sm font-bold gap-2 cursor-pointer"
          >
            <ImagePlus className="h-4 w-4 shrink-0" />
            <span>Agregar más productos</span>
          </Button>
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="outline"
              data-testid="first-session-share"
              onClick={handleShare}
              className="min-h-[44px] rounded-xl text-sm font-semibold gap-1.5 cursor-pointer"
            >
              <Share2 className="h-4 w-4 shrink-0" />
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
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
