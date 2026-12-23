/**
 * @file ShareStoreCard.tsx
 * @description Bloque único y compacto para compartir en Inicio (/admin/dashboard) — F55.1.
 * Reemplaza a CatalogImageCard y ShareCatalogCard en Inicio:
 * - Si hay >= 3 productos con foto: miniatura de catálogo (historia 9:16) y botón principal coral
 *   "Compartir" (Web Share con imagen + texto + link; en escritorio descarga imagen y copia texto).
 * - Si hay < 3 productos con foto: sin miniatura; botón principal comparte solo el link.
 * - Fila de 4 botones secundarios chicos: "Copiar link", "QR", "PDF" y "Link en Bio".
 * - Registra share_events source='catalogo' y llama claim_trial_rewards en cada compartir.
 */

import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { withUtmSource } from "@/lib/category-link";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  Share2,
  Copy,
  Check,
  QrCode,
  Link2,
  Download,
  Loader2,
  Sparkles,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useApp } from "@/lib/store";
import type { Store } from "@/lib/types";
import { claimTrialRewards } from "@/lib/trial-rewards";
import { supabase } from "@/lib/supabase";

const CatalogPdfExportButton = React.lazy(() =>
  import("@/components/public/CatalogPdfExport").then((m) => ({
    default: m.CatalogPdfExportButton,
  })),
);

export interface ShareStoreCardProps {
  store: Store;
  className?: string;
}

export function ShareStoreCard({ store, className }: ShareStoreCardProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [loadingThumb, setLoadingThumb] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrError, setQrError] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<any>(null);
  const canvasReadyRef = useRef(false);
  const canvasPromiseRef = useRef<Promise<void> | null>(null);
  const [isCardVisible, setIsCardVisible] = useState(false);

  const origin = typeof window !== "undefined" && window.location?.origin
    ? window.location.origin
    : "https://dizi.la";
  const catalogUrl = `${origin}/t/${store.slug}`;
  const whatsappCatalogUrl = withUtmSource(catalogUrl, "whatsapp");
  const qrCatalogUrl = withUtmSource(catalogUrl, "qr");
  const shareText = `¡Ya tenemos nuestro catálogo! 🎉 Mira todos nuestros productos y pide por WhatsApp aquí: ${catalogUrl}`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `¡Mira nuestro catálogo digital de ${store.name}! 🛍️ Pide por WhatsApp aquí: ${whatsappCatalogUrl}`,
  )}`;

  // Productos con foto real
  const eligibleProducts = useMemo(() => {
    return (store.products || []).filter(
      (p) => !p.isSample && p.visible && p.image && p.image.trim().length > 0,
    );
  }, [store.products]);

  // Productos visibles totales (para evaluar si la tienda tiene 0 productos)
  const visibleProducts = useMemo(() => {
    return (store.products || []).filter((p) => p.visible);
  }, [store.products]);

  const has3OrMore = eligibleProducts.length >= 3;
  const hasZeroProducts = visibleProducts.length === 0;
  // V5: el PDF excluye productos de ejemplo (isSample)
  const hasZeroRealProducts = useMemo(
    () => (store.products || []).filter((p) => p.visible && !p.isSample).length === 0,
    [store.products],
  );

  // F70: Observar visibilidad de la tarjeta para diferir la descarga de share-image/* y fotos del canvas
  useEffect(() => {
    if (isCardVisible) return;
    const node = cardRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setIsCardVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsCardVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "50px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isCardVisible]);

  // F70: Generar QR bajo demanda (solo al abrir el diálogo QR o reintentar)
  const generateQr = useCallback(() => {
    if (!qrCatalogUrl) return;
    setQrLoading(true);
    setQrError(false);
    import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(qrCatalogUrl, {
          width: 400,
          margin: 1,
          color: { dark: "#0f172a", light: "#ffffff" },
        }),
      )
      .then((url) => {
        setQrDataUrl(url);
        setQrError(false);
      })
      .catch(() => {
        setQrDataUrl("");
        setQrError(true);
      })
      .finally(() => {
        setQrLoading(false);
      });
  }, [qrCatalogUrl]);

  // Si cambia el slug/URL de la tienda, invalidar el QR previo
  useEffect(() => {
    setQrDataUrl("");
    setQrError(false);
  }, [qrCatalogUrl]);

  useEffect(() => {
    if (qrOpen && !qrDataUrl && !qrLoading && !qrError) {
      generateQr();
    }
  }, [qrOpen, qrDataUrl, qrLoading, qrError, generateQr]);

  // F70: Cargar recursos y dibujar miniatura en canvas bajo demanda (cuando es visible o al tocar Compartir)
  const ensureCanvasReady = useCallback(
    async (signal?: AbortSignal) => {
      if (!has3OrMore) return;
      if (canvasReadyRef.current) return;
      if (canvasPromiseRef.current) return canvasPromiseRef.current;

      const task = (async () => {
        setLoadingThumb(true);
        try {
          const [{ loadCatalogImageAssets }, { prepareCatalogShareData }, { drawShareImage }] =
            await Promise.all([
              import("@/lib/share-image/assets"),
              import("@/lib/share-image/data"),
              import("@/lib/share-image/styles"),
            ]);

          if (signal?.aborted) return;

          const assets = await loadCatalogImageAssets(store, origin, {
            signal,
            qrSize: 260,
          });

          if (signal?.aborted) return;

          assetsRef.current = assets;
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext("2d");
            if (ctx) {
              const shareData = prepareCatalogShareData(store, origin);
              drawShareImage(ctx, shareData, "catalogo", "historia", assets);
              canvasReadyRef.current = true;
            }
          }
        } catch (err) {
          if (!signal?.aborted) {
            console.warn("[ShareStoreCard] Error preparando miniatura:", err);
          }
        } finally {
          if (!signal?.aborted) {
            setLoadingThumb(false);
          }
          canvasPromiseRef.current = null;
        }
      })();

      canvasPromiseRef.current = task;
      return task;
    },
    [store, origin, has3OrMore],
  );

  // Reiniciar estado de canvas si cambia la tienda o productos elegibles
  useEffect(() => {
    canvasReadyRef.current = false;
    canvasPromiseRef.current = null;
  }, [store, origin, eligibleProducts.length, has3OrMore]);

  useEffect(() => {
    if (!has3OrMore || !isCardVisible) return;
    const abortController = new AbortController();
    void ensureCanvasReady(abortController.signal);
    return () => {
      abortController.abort();
    };
  }, [has3OrMore, isCardVisible, ensureCanvasReady]);

  // Acciones posteriores a compartir: métrica en share_events y claim de logros Pro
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
      console.warn("[ShareStoreCard] Error en post-share actions:", err);
    }
  };

  // Copiar link simple
  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(catalogUrl);
      setCopiedLink(true);
      toast.success("Enlace copiado");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("No se pudo copiar el enlace");
    }
  };

  // Descargar código QR desde el diálogo
  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `${store.slug}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast.success("Código QR descargado");
  };

  // Botón principal "Compartir"
  const handleMainShare = async () => {
    if (sharing) return;
    setSharing(true);

    try {
      if (has3OrMore) {
        // Asegurar que el canvas esté dibujado incluso si el usuario tocó Compartir antes de hacerse visible
        await ensureCanvasReady();
        // Compartir imagen + texto + link
        const canvas = canvasRef.current;
        let blob: Blob | null = null;
        if (canvas) {
          blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), "image/png"),
          );
        }

        if (blob) {
          const file = new File([blob], `catalogo-${store.slug}-historia.png`, {
            type: "image/png",
          });

          // Web Share API con archivo (celulares modernos)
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
            return;
          }
        }

        // Web Share sin archivos o fallback de texto + URL
        if (typeof navigator !== "undefined" && (navigator as any).share) {
          await (navigator as any).share({
            title: "¡Ya tenemos nuestro catálogo! 🎉",
            text: shareText,
            url: catalogUrl,
          });
          toast.success("Enlace compartido con éxito");
          await triggerPostShareActions();
        } else {
          // Escritorio sin Web Share: descarga imagen y copia texto
          if (blob) {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `catalogo-${store.slug}-historia.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
          }
          await navigator.clipboard.writeText(shareText);
          toast.info("Imagen descargada y texto copiado para tus redes");
          await triggerPostShareActions();
        }
      } else {
        // Menos de 3 productos con foto: comparte solo el link
        if (typeof navigator !== "undefined" && (navigator as any).share) {
          await (navigator as any).share({
            title: store.name,
            text: `¡Mira nuestro catálogo digital! 🛍️ Pide por WhatsApp aquí: ${catalogUrl}`,
            url: catalogUrl,
          });
          toast.success("Enlace compartido con éxito");
          await triggerPostShareActions();
        } else {
          await navigator.clipboard.writeText(catalogUrl);
          toast.success("Enlace copiado al portapapeles");
          await triggerPostShareActions();
        }
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        console.warn("[ShareStoreCard] Compartir cancelado o error:", err);
        try {
          await navigator.clipboard.writeText(catalogUrl);
          toast.success("Enlace copiado al portapapeles");
          await triggerPostShareActions();
        } catch {
          /* noop */
        }
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <Card
      ref={cardRef}
      className={cn("border border-border/80 rounded-2xl bg-card shadow-xs overflow-hidden", className)}
      data-testid="share-store-card"
    >
      <div className="p-4 sm:p-5 space-y-3.5">
        {/* 1. Cabecera compacta: Icono + Título + Línea explicativa única */}
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0">
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-heading font-bold text-[17px] sm:text-[19px] text-foreground tracking-tight leading-tight">
              Comparte tu tienda
            </h2>
            <p className="text-[13px] text-muted-foreground leading-tight mt-0.5">
              Compártelo en tus estados y redes
            </p>
          </div>
        </div>

        {/* 2. Bloque principal: Con miniatura (>= 3 prods) o sin miniatura (< 3 prods) */}
        {has3OrMore ? (
          <div className="flex items-center gap-3.5 sm:gap-4 p-2.5 sm:p-3 rounded-xl bg-muted/30 border border-border/50">
            {/* Miniatura chica formato historia (9:16) */}
            <div className="relative w-14 sm:w-16 aspect-[9/16] rounded-lg overflow-hidden border border-border/60 bg-muted shrink-0 shadow-xs">
              {loadingThumb && (
                <div className="absolute inset-0 flex items-center justify-center bg-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                </div>
              )}
              <canvas
                ref={canvasRef}
                width={1080}
                height={1920}
                data-testid="catalog-thumb-canvas"
                className="w-full h-full object-cover"
              />
            </div>

            {/* Texto y botón coral */}
            <div className="flex-1 min-w-0 space-y-2">
              <div className="space-y-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-primary">
                  <Sparkles className="h-3 w-3" /> Imagen lista
                </span>
                <p className="text-[13px] font-semibold text-foreground leading-snug line-clamp-2">
                  Collage de tus productos para anunciar tu catálogo
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                <Button
                  type="button"
                  onClick={handleMainShare}
                  disabled={sharing}
                  data-testid="main-share-button"
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-primary hover:bg-primary/90 text-dizi-ink font-bold text-[14px] sm:text-[15px] shadow-xs gap-2 transition-all cursor-pointer"
                >
                  {sharing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Share2 className="h-4 w-4" />
                  )}
                  <span>Compartir</span>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl border-emerald-600/40 bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-800 hover:text-emerald-900 dark:border-emerald-700/50 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-950/50 font-semibold text-[13px] sm:text-[14px] shadow-none gap-2 transition-all cursor-pointer"
                >
                  <a
                    href={whatsappShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="share-store-whatsapp-button"
                  >
                    <WhatsAppIcon className="h-4 w-4 shrink-0" />
                    <span>Enviar por WhatsApp</span>
                  </a>
                </Button>
              </div>
            </div>
          </div>
        ) : (
          /* Sin miniatura: botón principal comparte solo el link */
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 rounded-xl bg-muted/30 border border-border/50">
            <p className="text-[13px] font-medium text-muted-foreground leading-snug">
              Envía el enlace directo a tus clientes por WhatsApp o redes sociales
            </p>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0">
              {hasZeroProducts ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleMainShare}
                  disabled={sharing}
                  data-testid="main-share-button"
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl border-border/80 bg-background hover:bg-muted hover:text-foreground text-foreground font-semibold text-[14px] sm:text-[15px] shadow-none gap-2 shrink-0 transition-all cursor-pointer"
                >
                  {sharing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Share2 className="h-4 w-4" />
                  )}
                  <span>Compartir</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={handleMainShare}
                  disabled={sharing}
                  data-testid="main-share-button"
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-primary hover:bg-primary/90 text-dizi-ink font-bold text-[14px] sm:text-[15px] shadow-xs gap-2 shrink-0 transition-all cursor-pointer"
                >
                  {sharing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Share2 className="h-4 w-4" />
                  )}
                  <span>Compartir</span>
                </Button>
              )}
              <Button
                asChild
                variant="outline"
                className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl border-emerald-600/40 bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-800 hover:text-emerald-900 dark:border-emerald-700/50 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-950/50 font-semibold text-[13px] sm:text-[14px] shadow-none gap-2 shrink-0 transition-all cursor-pointer"
              >
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="share-store-whatsapp-button"
                >
                  <WhatsAppIcon className="h-4 w-4 shrink-0" />
                  <span>Enviar por WhatsApp</span>
                </a>
              </Button>
            </div>
          </div>
        )}

        {/* 3. Fila de 4 botones secundarios ≥ 44 px con nombres claros */}
        <div className="pt-2 border-t border-border/40 space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {/* Botón 1: Copiar enlace */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyLink}
              data-testid="btn-copy-link"
              className="min-h-[44px] h-auto py-2 px-3 rounded-xl gap-1.5 font-bold text-xs shadow-none border-border/60 bg-white dark:bg-card hover:bg-muted hover:text-foreground dark:hover:bg-muted text-foreground cursor-pointer"
              title="Copiar enlace del catálogo"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-primary shrink-0" />
              )}
              <span className="whitespace-nowrap">{copiedLink ? "Enlace copiado" : "Copiar enlace"}</span>
            </Button>

            {/* Botón 2: Código QR */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setQrOpen(true)}
              data-testid="btn-qr"
              className="min-h-[44px] h-auto py-2 px-3 rounded-xl gap-1.5 font-bold text-xs shadow-none border-border/60 bg-white dark:bg-card hover:bg-muted hover:text-foreground dark:hover:bg-muted text-foreground cursor-pointer"
              title="Ver código QR del catálogo"
            >
              <QrCode className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="whitespace-nowrap">Código QR</span>
            </Button>

            {/* Botón 3: Catálogo PDF */}
            <Suspense
              fallback={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled
                  className="min-h-[44px] h-auto py-2 px-3 rounded-xl text-xs bg-white dark:bg-card text-foreground"
                >
                  Catálogo PDF
                </Button>
              }
            >
              <CatalogPdfExportButton
                store={store}
                variant="compact"
                label="Catálogo PDF"
                className="w-full cursor-pointer whitespace-nowrap"
              />
            </Suspense>

            {/* Botón 4: Link en Bio */}
            <Button
              asChild
              variant="outline"
              size="sm"
              data-testid="btn-bio-link"
              className="min-h-[44px] h-auto py-2 px-3 rounded-xl gap-1.5 font-bold text-xs shadow-none border-border/60 bg-white dark:bg-card hover:bg-muted hover:text-foreground dark:hover:bg-muted text-foreground cursor-pointer"
              title="Ir a configuración de Link en Bio"
            >
              <Link to="/admin/link-bio">
                <Link2 className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="whitespace-nowrap">Link en Bio</span>
              </Link>
            </Button>
          </div>

          {hasZeroRealProducts && (
            <p
              data-testid="pdf-zero-products-notice"
              className="text-[12px] text-muted-foreground leading-snug"
            >
              Agrega al menos 1 producto para crear tu PDF
            </p>
          )}
        </div>
      </div>

      {/* Diálogo estándar accesible para Código QR */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent
          data-testid="qr-dialog"
          className="w-[calc(100vw-2rem)] max-w-xs sm:max-w-sm rounded-2xl p-5 gap-4"
        >
          <DialogHeader className="text-left space-y-1.5 pr-6">
            <DialogTitle className="font-heading font-bold text-[16px] text-foreground flex items-center gap-2">
              <QrCode className="h-4 w-4 text-primary shrink-0" />
              <span>Código QR de tu catálogo</span>
            </DialogTitle>
            <DialogDescription className="text-[12px] sm:text-[13px] text-muted-foreground leading-relaxed">
              Tus clientes pueden escanearlo con su celular para ver tu catálogo y pedir directo por WhatsApp.
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-center p-4 bg-muted/40 rounded-xl border border-border/50">
            {qrError ? (
              <div
                data-testid="qr-error-state"
                className="w-48 h-48 rounded-lg bg-background border border-destructive/30 p-3 flex flex-col items-center justify-center text-center gap-2.5"
              >
                <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
                <p className="text-xs font-medium text-foreground">
                  No se pudo generar el código QR
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="btn-retry-qr"
                  onClick={generateQr}
                  className="min-h-[44px] px-3 rounded-xl gap-1.5 text-xs font-semibold hover:text-foreground cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Reintentar</span>
                </Button>
              </div>
            ) : qrDataUrl && !qrLoading ? (
              <img
                src={qrDataUrl}
                alt="Código QR del catálogo"
                className="w-48 h-48 rounded-lg bg-white p-2 shadow-xs object-contain"
                data-testid="qr-dialog-image"
              />
            ) : (
              <div className="w-48 h-48 rounded-lg bg-muted flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Generando QR...</span>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1">
            <Button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl || qrError || qrLoading}
              data-testid="btn-download-qr"
              className="w-full min-h-[44px] rounded-xl bg-primary hover:bg-primary/90 text-dizi-ink font-bold text-[14px] shadow-xs gap-2 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Descargar QR</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setQrOpen(false)}
              className="w-full min-h-[44px] rounded-xl text-xs text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              Cerrar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
