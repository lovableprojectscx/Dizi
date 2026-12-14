/**
 * @file CatalogImageCard.tsx
 * @description Tarjeta de imagen de catálogo (F55 / F67-P3B).
 * En Promociona se muestra como tarjeta compacta (miniatura + "Compartir catálogo" + "Editar")
 * con modal para elegir tamaño ("Historia", "Publicación", "Cuadrada"), editar texto,
 * reintentar si fallan fotos del collage y evitar toasts duplicados.
 */

import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Share2,
  Sparkles,
  X,
  Smartphone,
  Square,
  RectangleVertical,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useApp } from "@/lib/store";
import type { Store } from "@/lib/types";
import type { ShareImageFormat } from "@/lib/share-image/types";
import { prepareCatalogShareData } from "@/lib/share-image/data";
import { loadCatalogImageAssets, type LoadedCatalogImageAssets } from "@/lib/share-image/assets";
import { drawShareImage } from "@/lib/share-image/styles";
import { logShareEvent } from "@/lib/share-image/metrics";
import { claimTrialRewards } from "@/lib/trial-rewards";
import { supabase } from "@/lib/supabase";

export const CATALOG_CARD_DISMISSED_KEY_PREFIX = "dizi_catalog_image_card_dismissed_";

export function isCatalogCardDismissed(storeId: string): boolean {
  if (typeof window === "undefined" || !storeId) return false;
  try {
    return window.localStorage.getItem(`${CATALOG_CARD_DISMISSED_KEY_PREFIX}${storeId}`) === "1";
  } catch {
    return false;
  }
}

export function dismissCatalogCard(storeId: string): void {
  if (typeof window === "undefined" || !storeId) return;
  try {
    window.localStorage.setItem(`${CATALOG_CARD_DISMISSED_KEY_PREFIX}${storeId}`, "1");
  } catch {
    // Silencioso
  }
}

export interface CatalogImageCardProps {
  store: Store;
  dismissible?: boolean;
  compact?: boolean;
  onDismiss?: () => void;
  title?: string;
  subtitle?: string;
}

const CATALOG_FORMATS: {
  id: ShareImageFormat;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "historia", label: "Historia", icon: Smartphone },
  { id: "post-ig", label: "Publicación", icon: RectangleVertical },
  { id: "cuadrada", label: "Cuadrada", icon: Square },
];

export function CatalogImageCard({
  store,
  dismissible = false,
  compact = false,
  onDismiss,
  title = "Tu imagen de catálogo está lista",
  subtitle = "Comparte un collage con tus productos en redes y WhatsApp para anunciar tu catálogo",
}: CatalogImageCardProps) {
  const [format, setFormat] = useState<ShareImageFormat>("historia");
  const [loading, setLoading] = useState(true);
  const [imageError, setImageError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);

  const origin = typeof window !== "undefined" ? window.location.origin : "https://dizi.la";
  const catalogUrl = `${origin}/t/${store.slug}`;
  const defaultShareText = `¡Ya tenemos nuestro catálogo! 🎉 Mira todos nuestros productos y pide por WhatsApp aquí: ${catalogUrl}`;
  const [shareText, setShareText] = useState(defaultShareText);
  const prevDefaultTextRef = useRef(defaultShareText);

  useEffect(() => {
    if (shareText === prevDefaultTextRef.current) {
      setShareText(defaultShareText);
    }
    prevDefaultTextRef.current = defaultShareText;
  }, [defaultShareText, shareText]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<LoadedCatalogImageAssets | null>(null);

  const eligibleProducts = useMemo(() => {
    return (store.products || []).filter(
      (p) => !p.isSample && p.visible && p.image && p.image.trim().length > 0,
    );
  }, [store.products]);

  const productsCacheKey = useMemo(
    () =>
      eligibleProducts
        .slice(0, 4)
        .map((p) => `${p.id}:${p.image}`)
        .join("|"),
    [eligibleProducts],
  );

  const renderToTargetCanvas = useCallback(
    (target: HTMLCanvasElement | null, fmt: ShareImageFormat, assets: LoadedCatalogImageAssets | null) => {
      if (!target || !assets) return;
      const ctx = target.getContext("2d");
      if (!ctx) return;
      const shareData = prepareCatalogShareData(store, origin);
      drawShareImage(ctx, shareData, "catalogo", fmt, {
        productImages: assets.productImages,
        storeLogoImage: assets.storeLogoImage,
        qrImage: assets.qrImage,
      });
    },
    [store, origin],
  );

  const renderAllCanvases = useCallback(
    (fmt: ShareImageFormat, assets: LoadedCatalogImageAssets | null) => {
      renderToTargetCanvas(canvasRef.current, fmt, assets);
      renderToTargetCanvas(modalCanvasRef.current, fmt, assets);
    },
    [renderToTargetCanvas],
  );

  // Cargar recursos (solo al cambiar tienda/logo/fotos o al pulsar Reintentar, nunca al cambiar formato)
  useEffect(() => {
    if (eligibleProducts.length === 0) return;
    let active = true;
    const abortController = new AbortController();

    async function loadAssets() {
      setLoading(true);
      setImageError(null);
      try {
        const assets = await loadCatalogImageAssets(store, origin, {
          signal: abortController.signal,
          qrSize: 260,
        });

        if (active) {
          assetsRef.current = assets;
          setImageError(assets.imageError);
          renderAllCanvases(format, assets);
        }
      } catch (err) {
        if (active) {
          console.warn("[CatalogImageCard] Error cargando recursos:", err);
          setImageError("No se pudieron cargar las fotos del collage.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadAssets();

    return () => {
      active = false;
      abortController.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.id, store.slug, store.logo, productsCacheKey, origin, retryTick]);

  // Re-dibujar sin recargar imágenes al cambiar formato o abrir el modal
  useEffect(() => {
    if (assetsRef.current) {
      renderAllCanvases(format, assetsRef.current);
    }
  }, [format, editModalOpen, renderAllCanvases]);

  const handleRetryAssets = () => {
    setRetryTick((t) => t + 1);
  };

  const handleFormatChange = (newFormat: ShareImageFormat) => {
    if (newFormat === format) return;
    setFormat(newFormat);
  };

  const copyShareText = async (showToast: boolean): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedText(true);
      if (showToast) {
        toast.success("Texto copiado al portapapeles");
      }
      setTimeout(() => setCopiedText(false), 2500);
      return true;
    } catch {
      if (showToast) {
        toast.error("No se pudo copiar automáticamente");
      }
      return false;
    }
  };

  const handleCopyText = () => copyShareText(true);

  const triggerPostShareActions = async () => {
    await logShareEvent(supabase, {
      storeId: store.id,
      productId: null,
      style: "catalogo",
      size: format,
      source: "catalogo",
    });

    const result = await claimTrialRewards(store.id, supabase);
    if (result.totalDaysAdded > 0) {
      useApp.getState().applyGrantedTrialDays(store.id, result.totalDaysAdded);
      useApp.getState().fetchData(true);
    }
  };

  const getActiveCanvas = (): HTMLCanvasElement | null => {
    if (editModalOpen && modalCanvasRef.current) return modalCanvasRef.current;
    return canvasRef.current;
  };

  const downloadCanvasImage = async (showToast: boolean): Promise<boolean> => {
    const canvas = getActiveCanvas();
    if (!canvas) return false;

    setDownloading(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) throw new Error("No se pudo generar imagen");

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `catalogo-${store.slug}-${format}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      if (showToast) {
        toast.success("Imagen descargada con éxito");
      }
      await triggerPostShareActions();
      return true;
    } catch (err) {
      console.error("[CatalogImageCard] Error al descargar:", err);
      if (showToast) {
        toast.error("Error al descargar la imagen");
      }
      return false;
    } finally {
      setDownloading(false);
    }
  };

  const handleDownload = () => downloadCanvasImage(true);

  const handleShare = async () => {
    const canvas = getActiveCanvas();
    if (!canvas) return;

    setSharing(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) throw new Error("No se pudo exportar la imagen");

      const file = new File([blob], `catalogo-${store.slug}-${format}.png`, {
        type: "image/png",
      });

      if (
        typeof navigator !== "undefined" &&
        navigator.canShare &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: "¡Ya tenemos nuestro catálogo! 🎉",
          text: shareText,
          url: catalogUrl,
        });
        toast.success("Catálogo compartido con éxito");
        await triggerPostShareActions();
      } else if (typeof navigator !== "undefined" && (navigator as any).share) {
        await (navigator as any).share({
          title: "¡Ya tenemos nuestro catálogo! 🎉",
          text: shareText,
          url: catalogUrl,
        });
        toast.success("Enlace compartido con éxito");
        await triggerPostShareActions();
      } else {
        // Fallback en escritorio o navegador sin Web Share: descarga + copia texto con UN SOLO aviso
        const downloaded = await downloadCanvasImage(false);
        const copied = await copyShareText(false);
        if (downloaded && copied) {
          toast.success("Imagen descargada y texto copiado para pegar en tus redes.");
        } else if (downloaded) {
          toast.success("Imagen descargada. Copia el texto para compartir en tus redes.");
        } else {
          toast.error("No se pudo descargar la imagen");
        }
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        console.warn("[CatalogImageCard] Web Share falló, aplicando fallback:", err);
        await downloadCanvasImage(true);
      }
    } finally {
      setSharing(false);
    }
  };

  if (eligibleProducts.length === 0) {
    return null;
  }

  const renderFormatSelector = () => (
    <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-muted/70 text-xs font-semibold w-full">
      {CATALOG_FORMATS.map((fmt) => {
        const Icon = fmt.icon;
        const active = format === fmt.id;
        return (
          <button
            key={fmt.id}
            type="button"
            onClick={() => handleFormatChange(fmt.id)}
            className={cn(
              "flex items-center justify-center gap-1.5 px-2.5 min-h-[44px] rounded-lg transition-all cursor-pointer",
              active
                ? "bg-primary text-dizi-ink shadow-xs font-bold"
                : "text-foreground/80 hover:text-foreground hover:bg-background/60",
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{fmt.label}</span>
          </button>
        );
      })}
    </div>
  );

  const renderErrorBanner = () =>
    imageError ? (
      <div
        data-testid="catalog-image-error"
        role="alert"
        className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="leading-snug">{imageError}</span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRetryAssets}
          className="shrink-0 min-h-[36px] px-2.5 text-xs font-semibold gap-1 border-amber-500/40 bg-background hover:bg-muted text-foreground hover:text-foreground cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reintentar</span>
        </Button>
      </div>
    ) : null;

  const renderCatalogEditModal = () => (
    <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
      <DialogContent
        data-testid="catalog-image-dialog"
        className="max-w-md w-[95vw] sm:w-full p-0 max-h-[92dvh] flex flex-col overflow-hidden gap-0"
      >
        <DialogHeader className="px-4 pt-4 pb-3 border-b shrink-0 text-left pr-12">
          <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary shrink-0" />
            <span>{title}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Elige el tamaño, revisa o edita el texto y comparte tu catálogo.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {renderErrorBanner()}
          {renderFormatSelector()}

          <div className="relative rounded-xl overflow-hidden border border-border bg-muted/40 p-2 flex items-center justify-center min-h-[200px]">
            <canvas
              ref={modalCanvasRef}
              data-testid="catalog-image-modal-canvas"
              className={cn(
                "max-h-[30vh] max-w-full rounded-lg shadow-sm object-contain",
                format === "historia"
                  ? "aspect-[9/16]"
                  : format === "post-ig"
                    ? "aspect-[4/5]"
                    : "aspect-square",
              )}
            />
            {loading && (
              <div className="absolute inset-0 bg-background/80 backdrop-blur-xs flex items-center justify-center gap-2 text-xs font-semibold text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Preparando imagen...</span>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="catalog-share-text-input"
                className="text-xs font-bold text-foreground uppercase tracking-wide"
              >
                Texto para acompañar:
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyText}
                className="min-h-[36px] px-2.5 text-xs font-semibold gap-1.5 rounded-lg bg-background hover:bg-muted text-foreground hover:text-foreground cursor-pointer"
              >
                {copiedText ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copiar texto</span>
                  </>
                )}
              </Button>
            </div>
            <Textarea
              id="catalog-share-text-input"
              value={shareText}
              onChange={(e) => setShareText(e.target.value)}
              rows={3}
              className="text-sm font-sans leading-relaxed bg-background min-h-[84px]"
            />
          </div>
        </div>

        <div className="sticky bottom-0 shrink-0 border-t bg-background px-4 py-3 flex items-center gap-2">
          <Button
            type="button"
            onClick={handleShare}
            disabled={loading || sharing}
            className="flex-1 rounded-xl bg-primary hover:bg-primary/90 text-dizi-ink font-bold text-sm min-h-[44px] gap-2 shadow-xs cursor-pointer"
          >
            {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            <span>Compartir catálogo</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleDownload}
            disabled={loading || downloading}
            aria-label="Descargar imagen del catálogo"
            className="rounded-xl border-border bg-background hover:bg-muted text-foreground hover:text-foreground font-semibold text-sm min-h-[44px] gap-2 px-3.5 cursor-pointer"
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Descargar</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );

  if (compact) {
    return (
      <>
        <Card
          data-testid="catalog-image-card"
          data-compact="true"
          className="border border-primary/25 bg-gradient-to-br from-primary/[0.04] via-card to-card shadow-xs rounded-2xl overflow-hidden"
        >
          <CardContent className="p-3 sm:p-4 space-y-2.5">
            <div className="flex items-center gap-3">
              {/* Miniatura real del collage */}
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                aria-label="Ver vista previa del catálogo"
                className="relative w-12 h-[84px] sm:w-14 sm:h-24 rounded-xl overflow-hidden border border-border bg-muted/60 shrink-0 shadow-xs cursor-pointer"
              >
                <canvas
                  ref={canvasRef}
                  data-testid="catalog-image-canvas"
                  className="w-full h-full object-contain"
                />
                {loading && (
                  <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  </div>
                )}
              </button>

              {/* Título corto y acciones compactas */}
              <div className="flex-1 min-w-0 space-y-2">
                <div className="min-w-0">
                  <h2 className="text-[15px] sm:text-base font-heading font-extrabold text-foreground leading-tight truncate">
                    {title}
                  </h2>
                  <p className="text-xs text-muted-foreground leading-snug line-clamp-1 mt-0.5">
                    {subtitle}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    onClick={handleShare}
                    disabled={loading || sharing}
                    className="flex-1 rounded-xl bg-primary hover:bg-primary/90 text-dizi-ink font-bold text-xs sm:text-sm min-h-[44px] gap-1.5 px-3 shadow-xs cursor-pointer"
                  >
                    {sharing ? (
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    ) : (
                      <Share2 className="h-4 w-4 shrink-0" />
                    )}
                    <span className="truncate">Compartir catálogo</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditModalOpen(true)}
                    aria-label="Editar texto y tamaño del catálogo"
                    className="rounded-xl border-border bg-background hover:bg-muted text-foreground hover:text-foreground font-semibold text-xs sm:text-sm min-h-[44px] gap-1.5 px-3 shrink-0 cursor-pointer"
                  >
                    <SlidersHorizontal className="h-4 w-4 shrink-0" />
                    <span>Editar</span>
                  </Button>
                </div>
              </div>
            </div>

            {renderErrorBanner()}
          </CardContent>
        </Card>

        {renderCatalogEditModal()}
      </>
    );
  }

  return (
    <Card
      data-testid="catalog-image-card"
      className="border border-primary/25 bg-gradient-to-br from-primary/[0.04] via-card to-card shadow-xs rounded-2xl overflow-hidden"
    >
      <CardContent className="p-4 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-base sm:text-lg font-heading font-extrabold text-foreground leading-snug">
                {title}
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {subtitle}
              </p>
            </div>
          </div>

          {dismissible && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onDismiss}
              aria-label="Cerrar tarjeta de imagen de catálogo"
              className="h-11 w-11 -mr-2 -mt-2 rounded-xl text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>

        {renderErrorBanner()}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-5 flex flex-col items-center justify-center gap-3">
            {renderFormatSelector()}

            <div
              className={cn(
                "relative rounded-2xl overflow-hidden border border-border shadow-md bg-muted/40 max-h-[360px] flex items-center justify-center",
                format === "historia"
                  ? "aspect-[9/16] w-[202px]"
                  : format === "post-ig"
                    ? "aspect-[4/5] w-[240px]"
                    : "aspect-square w-[280px]",
              )}
            >
              <canvas
                ref={canvasRef}
                data-testid="catalog-image-canvas"
                className="w-full h-full object-contain"
              />
              {loading && (
                <div className="absolute inset-0 bg-background/80 backdrop-blur-xs flex items-center justify-center gap-2 text-xs font-semibold text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>Preparando imagen...</span>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="catalog-share-text-full"
                  className="text-xs font-bold text-foreground uppercase tracking-wide"
                >
                  Texto listo para acompañar tu publicación:
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyText}
                  className="h-9 px-2.5 text-xs font-semibold gap-1.5 rounded-lg bg-background hover:bg-muted text-foreground hover:text-foreground cursor-pointer"
                >
                  {copiedText ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copiar texto</span>
                    </>
                  )}
                </Button>
              </div>
              <Textarea
                id="catalog-share-text-full"
                value={shareText}
                onChange={(e) => setShareText(e.target.value)}
                rows={3}
                className="rounded-xl border border-border bg-background p-3 text-sm text-foreground/90 leading-relaxed font-sans"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button
                type="button"
                onClick={handleShare}
                disabled={loading || sharing}
                className="flex-1 rounded-xl bg-primary hover:bg-primary/90 text-dizi-ink font-bold text-sm min-h-[44px] gap-2 shadow-xs cursor-pointer"
              >
                {sharing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Share2 className="h-4 w-4" />
                )}
                <span>Compartir catálogo</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={handleDownload}
                disabled={loading || downloading}
                className="rounded-xl border-border bg-background hover:bg-muted text-foreground hover:text-foreground font-semibold text-sm min-h-[44px] gap-2 px-4 cursor-pointer"
              >
                {downloading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>Descargar imagen</span>
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
