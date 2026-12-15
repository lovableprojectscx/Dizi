/**
 * @file ShareImageDialog.tsx
 * @description Modal de creación y exportación de imágenes para estados e historias (F46 / F67-P3B).
 * Diseño compacto en 2 pasos ("1. Imagen" y "2. Texto") con pie de acción fijo abajo (sin scroll),
 * caché de recursos para no recargar foto/logo/QR al cambiar estilo o tamaño, botones coral con text-dizi-ink,
 * etiquetas de tamaño simples ("Historia", "Publicación", "Cuadrada") y campañas estacionales (Navidad, etc.).
 */

import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { toast } from "sonner";
import {
  Share2,
  Download,
  Loader2,
  AlertCircle,
  Tag,
  BookOpen,
  Layout,
  Percent,
  Copy,
  Check,
  RefreshCw,
  ArrowLeftRight,
  Gift,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/lib/supabase";
import {
  resolveShareAssetsWithCache,
  getShareAssetsCacheKey,
  type ShareAssetsCacheEntry,
} from "@/lib/share-image/assets";
import { prepareShareImageData } from "@/lib/share-image/data";
import { drawShareImage } from "@/lib/share-image/styles";
import {
  generateCaption,
  getSavedProductEmoji,
  saveProductEmoji,
  PRODUCT_EMOJI_LIST,
  DEFAULT_PRODUCT_EMOJI,
  type CaptionTemplate,
} from "@/lib/share-image/caption";
import { formatIdeaCaptionHeader, isChristmasStyleActive, type PromoIdea } from "@/lib/promo-ideas";
import { logShareEvent } from "@/lib/share-image/metrics";
import type {
  ShareImageData,
  ShareImageFormat,
  ShareImageStyle,
  ShareEventSource,
} from "@/lib/share-image/types";
import type { Product, Store } from "@/lib/types";

export interface ShareImageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: Product | null;
  store: Store;
  source?: ShareEventSource;
  /** Estilo inicial opcional (RF-54.8). Sin él, abre en "etiqueta" como siempre. */
  initialStyle?: ShareImageStyle;
  /** Plantilla de texto inicial opcional (RF-54.9). */
  initialCaptionTemplate?: CaptionTemplate;
  /** Idea estacional opcional (ej. Navidad) para texto y diseño de campaña. */
  promoIdea?: PromoIdea | null;
  /** Lista opcional de productos visibles para permitir cambiar producto dentro del modal. */
  products?: Product[];
  /** Callback al elegir otro producto desde el modal. */
  onSelectProduct?: (product: Product) => void;
}

const STYLES_CONFIG: {
  id: ShareImageStyle;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: "etiqueta",
    label: "Etiqueta",
    desc: "Colgante dinámico",
    icon: Tag,
  },
  {
    id: "editorial",
    label: "Editorial",
    desc: "Estilo revista",
    icon: BookOpen,
  },
  {
    id: "marco-color",
    label: "Marco de color",
    desc: "Identidad de marca",
    icon: Layout,
  },
  {
    id: "oferta",
    label: "Oferta",
    desc: "Liquidación y ahorro",
    icon: Percent,
  },
  {
    id: "navidad",
    label: "Navidad",
    desc: "Especial navideño",
    icon: Gift,
  },
];

const FORMAT_OPTIONS: { id: ShareImageFormat; label: string }[] = [
  { id: "historia", label: "Historia" },
  { id: "post-ig", label: "Publicación" },
  { id: "cuadrada", label: "Cuadrada" },
];

export function ShareImageDialog({
  open,
  onOpenChange,
  product,
  store,
  source = "productos",
  initialStyle,
  initialCaptionTemplate,
  promoIdea,
  products,
  onSelectProduct,
}: ShareImageDialogProps) {
  const [step, setStep] = useState<"imagen" | "texto">("imagen");
  const [format, setFormat] = useState<ShareImageFormat>("historia");
  const [style, setStyle] = useState<ShareImageStyle>(initialStyle ?? "etiqueta");
  const [rendering, setRendering] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const [showProductSwitcher, setShowProductSwitcher] = useState(false);

  // Opciones de campaña / etiqueta promocional en imagen
  const [promoBadgeText, setPromoBadgeText] = useState<string>("");
  const [useIdeaTheme, setUseIdeaTheme] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedProductImgRef = useRef<HTMLImageElement | null>(null);
  const loadedLogoImgRef = useRef<HTMLImageElement | null>(null);
  const loadedQrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedAssetsCacheRef = useRef<ShareAssetsCacheEntry | null>(null);
  const [assetRetryTick, setAssetRetryTick] = useState(0);
  const captionTextareaRef = useRef<HTMLTextAreaElement>(null);

  const originUrl = typeof window !== "undefined" ? window.location.origin : undefined;

  // 1. Preparar datos base del producto (sin depender de promoBadge/theme)
  const baseShareData: ShareImageData | null = useMemo(() => {
    if (!product || !store) return null;
    return prepareShareImageData({
      product,
      store,
      baseUrl: originUrl,
    });
  }, [product, store, originUrl]);

  const seasonId = useMemo(() => {
    if (!promoIdea?.id) return null;
    if (promoIdea.id.startsWith("navidad-")) return "navidad";
    return promoIdea.id.replace(/-\d{4}$/, "");
  }, [promoIdea?.id]);

  // Datos efectivos con color temático / etiqueta opcional en la imagen
  const shareData: ShareImageData | null = useMemo(() => {
    if (!baseShareData) return null;
    const trimmedBadge = promoBadgeText.trim();
    const effectiveColor =
      useIdeaTheme && promoIdea?.themeColor ? promoIdea.themeColor : baseShareData.primaryColor;
    return {
      ...baseShareData,
      primaryColor: effectiveColor,
      promoBadgeText: trimmedBadge.length > 0 ? trimmedBadge : null,
      seasonId: useIdeaTheme ? seasonId : null,
    };
  }, [baseShareData, promoBadgeText, useIdeaTheme, promoIdea?.themeColor, seasonId]);

  const assetCacheKey = useMemo(
    () => (baseShareData ? getShareAssetsCacheKey(baseShareData) : ""),
    [baseShareData],
  );

  const christmasActive = isChristmasStyleActive();
  const availableStyles = useMemo(
    () =>
      STYLES_CONFIG.filter(
        (st) => st.id !== "navidad" || christmasActive || initialStyle === "navidad",
      ),
    [christmasActive, initialStyle],
  );

  // Sincronizar paso, estilo y opciones de campaña al abrir o cambiar idea
  useEffect(() => {
    if (!open) return;
    setStep("imagen");
    setShowProductSwitcher(false);
    const effectiveInitial = initialStyle ?? "etiqueta";
    setStyle(effectiveInitial);
    // En estilo "navidad" la cinta ya dice "🎄 Especial de Navidad", por lo que la etiqueta opcional arranca vacía
    setPromoBadgeText(effectiveInitial === "navidad" ? "" : (promoIdea?.imageBadgeText ?? ""));
    setUseIdeaTheme(effectiveInitial !== "navidad" && Boolean(promoIdea?.themeColor));
  }, [open, initialStyle, promoIdea?.id, promoIdea?.imageBadgeText, promoIdea?.themeColor, product?.id]);

  // Si el producto no tiene oferta real ni es a consultar y estaba en estilo oferta, pasar a etiqueta
  useEffect(() => {
    if (baseShareData && !baseShareData.isOnSale && !baseShareData.isConsultPrice && style === "oferta") {
      setStyle("etiqueta");
    }
  }, [baseShareData, style]);

  // 2. Detección de soporte para compartir archivos nativamente
  useEffect(() => {
    if (typeof navigator !== "undefined" && typeof navigator.canShare === "function") {
      try {
        const dummyFile = new File(["dummy"], "check.png", { type: "image/png" });
        setCanShareFiles(navigator.canShare({ files: [dummyFile] }));
      } catch {
        setCanShareFiles(false);
      }
    } else {
      setCanShareFiles(false);
    }
  }, []);

  // F46.2: Estados y persistencia para textos formateados (captions)
  const [captionTemplate, setCaptionTemplate] = useState<CaptionTemplate>("novedad");
  const [productEmoji, setProductEmoji] = useState<string>(DEFAULT_PRODUCT_EMOJI);
  const [captionText, setCaptionText] = useState("");
  const [copiedCaption, setCopiedCaption] = useState(false);

  const seasonalCaptionHeader = useMemo(
    () =>
      promoIdea && store
        ? formatIdeaCaptionHeader(promoIdea, store.name)
        : null,
    [promoIdea, store],
  );

  // Inicializar plantilla de texto según idea estacional u oferta
  useEffect(() => {
    if (!open) return;
    if (initialCaptionTemplate === "especial" && seasonalCaptionHeader) {
      setCaptionTemplate("especial");
      return;
    }
    if (initialCaptionTemplate) {
      if (initialCaptionTemplate === "oferta" && !baseShareData?.isOnSale) {
        setCaptionTemplate("novedad");
      } else {
        setCaptionTemplate(initialCaptionTemplate);
      }
      return;
    }
    if (baseShareData?.isOnSale) {
      setCaptionTemplate("oferta");
    } else {
      setCaptionTemplate("novedad");
    }
  }, [open, initialCaptionTemplate, seasonalCaptionHeader, baseShareData?.productId, baseShareData?.isOnSale]);

  useEffect(() => {
    if (baseShareData && !baseShareData.isOnSale && captionTemplate === "oferta") {
      setCaptionTemplate("novedad");
    }
  }, [baseShareData, captionTemplate]);

  // Inicializar emoji: si hay idea con suggestedEmoji (ej. 🎄), usarlo; si no, recordar el guardado
  useEffect(() => {
    if (!open) return;
    if (promoIdea?.suggestedEmoji) {
      setProductEmoji(promoIdea.suggestedEmoji);
      return;
    }
    if (store?.id) {
      const saved = getSavedProductEmoji(store.id);
      if (saved !== null) {
        setProductEmoji(saved);
      } else {
        setProductEmoji(DEFAULT_PRODUCT_EMOJI);
      }
    }
  }, [open, store?.id, promoIdea?.suggestedEmoji]);

  // Generar texto reactivamente al cambiar plantilla, emoji o producto
  useEffect(() => {
    if (!baseShareData) return;
    const txt = generateCaption({
      storeName: baseShareData.storeName,
      productName: baseShareData.productName,
      price: baseShareData.price,
      originalPrice: baseShareData.originalPrice,
      isOnSale: baseShareData.isOnSale,
      productUrl: baseShareData.catalogProductUrl,
      template: captionTemplate,
      productEmoji,
      customHeader: seasonalCaptionHeader,
    });
    setCaptionText(txt);
  }, [baseShareData, captionTemplate, productEmoji, seasonalCaptionHeader]);

  const handleSelectEmoji = (emoji: string) => {
    setProductEmoji(emoji);
    if (store?.id) {
      saveProductEmoji(store.id, emoji);
    }
  };

  const handleCopyCaption = async () => {
    if (!captionText) return;
    try {
      await navigator.clipboard.writeText(captionText);
      setCopiedCaption(true);
      toast.success("Texto copiado al portapapeles");
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      toast.error("No se pudo copiar el texto");
    }
  };

  // Ajuste dinámico de altura del cuadro de texto
  useEffect(() => {
    if (captionTextareaRef.current) {
      captionTextareaRef.current.style.height = "auto";
      const scrollH = captionTextareaRef.current.scrollHeight;
      captionTextareaRef.current.style.height = `${Math.max(136, scrollH)}px`;
    }
  }, [captionText, step]);

  // 3. Dibujo síncrono del canvas usando recursos cacheados
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !shareData) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    try {
      drawShareImage(ctx, shareData, style, format, {
        productImage: loadedProductImgRef.current,
        storeLogoImage: loadedLogoImgRef.current,
        qrImage: loadedQrCanvasRef.current,
      });
    } catch (err) {
      console.error("Error al renderizar canvas de estado:", err);
    }
  }, [shareData, style, format]);

  const renderCanvasRef = useRef(renderCanvas);
  renderCanvasRef.current = renderCanvas;

  // 4. Cargar imágenes externas SOLO cuando cambia la clave de recursos (producto/logo/foto)
  useEffect(() => {
    if (!open || !baseShareData || !assetCacheKey) return;

    const controller = new AbortController();
    const needsReload =
      assetRetryTick > 0 || loadedAssetsCacheRef.current?.key !== assetCacheKey;

    if (needsReload) {
      setRendering(true);
      setImageError(null);
    }

    const loadImages = async () => {
      try {
        const { assets } = await resolveShareAssetsWithCache(
          baseShareData,
          loadedAssetsCacheRef,
          {
            qrSize: 300,
            signal: controller.signal,
            forceReload: assetRetryTick > 0,
          },
        );
        if (controller.signal.aborted) return;

        loadedQrCanvasRef.current = assets.qrImage;
        loadedLogoImgRef.current = assets.storeLogoImage;
        loadedProductImgRef.current = assets.productImage;
        setImageError(assets.imageError);

        renderCanvasRef.current();
      } catch (e) {
        if (!controller.signal.aborted) {
          console.error("Error al preparar recursos de imagen:", e);
          setImageError("No se pudieron cargar las imágenes para exportar.");
        }
      } finally {
        if (!controller.signal.aborted) setRendering(false);
      }
    };

    loadImages();

    return () => {
      controller.abort();
    };
  }, [open, assetCacheKey, assetRetryTick, baseShareData]);

  // Redibujar instantáneamente (sin redescargar) cuando cambia estilo, tamaño, paso o etiqueta
  useEffect(() => {
    if (open && shareData && step === "imagen") {
      renderCanvas();
    }
  }, [open, shareData, style, format, step, renderCanvas]);

  const handleRetryImages = () => {
    loadedAssetsCacheRef.current = null;
    setAssetRetryTick((t) => t + 1);
  };

  // 5. Medición en share_events
  const logShareMetric = async () => {
    if (!store || !product) return;
    try {
      await logShareEvent(supabase, {
        storeId: store.id,
        productId: product.id,
        style,
        size: format,
        source,
      });
    } catch {
      // No bloqueante
    }
  };

  // 6. Exportar desde el canvas (redibuja si está en Paso 2 antes de exportar si fuera necesario)
  const handleExport = async (forceDownload: boolean = false) => {
    if (!shareData) return;

    let canvas = canvasRef.current;
    if (!canvas) {
      // Si el usuario exporta desde Paso 2 ("Texto"), generamos en canvas temporal con los assets cacheados
      const offscreen = document.createElement("canvas");
      const ctx = offscreen.getContext("2d");
      if (!ctx) return;
      drawShareImage(ctx, shareData, style, format, {
        productImage: loadedProductImgRef.current,
        storeLogoImage: loadedLogoImgRef.current,
        qrImage: loadedQrCanvasRef.current,
      });
      canvas = offscreen;
    }

    setExporting(true);
    try {
      const fileName = `${shareData.storeSlug}-${shareData.productId}-${format}.png`;

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas!.toBlob((b) => resolve(b), "image/png", 0.95);
      });

      if (!blob) {
        throw new Error("No se pudo generar el archivo de imagen");
      }

      const file = new File([blob], fileName, { type: "image/png" });

      if (!forceDownload && canShareFiles && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: shareData.productName,
          text: captionText || `Mira ${shareData.productName} en ${shareData.storeName}: ${shareData.catalogProductUrl}`,
        });
        toast.success("¡Imagen lista para compartir!");
        logShareMetric();
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 2000);

        toast.success("Imagen descargada. Súbela a tu estado o historia.");
        logShareMetric();
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        console.error("Error al compartir o descargar imagen:", err);
        toast.error("Ocurrió un inconveniente al procesar la imagen.");
      }
    } finally {
      setExporting(false);
    }
  };

  if (!product || !shareData) return null;

  const canSwitchProducts = Boolean(products && products.length > 1 && onSelectProduct);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="share-image-dialog"
        className="max-w-md w-[95vw] sm:w-full p-0 max-h-[92dvh] flex flex-col overflow-hidden gap-0"
      >
        {/* Cabecera fija */}
        <DialogHeader className="px-4 pt-3.5 pb-2.5 border-b shrink-0 text-left pr-12 space-y-0.5">
          <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
            <Share2 className="h-4 w-4 text-primary shrink-0" />
            <span>
              {promoIdea && !promoIdea.isPermanent
                ? `Imagen para ${promoIdea.title}`
                : "Crear imagen para estados"}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground line-clamp-1">
            {canSwitchProducts ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="truncate font-medium text-foreground/85">{product.name}</span>
                <button
                  type="button"
                  onClick={() => setShowProductSwitcher((s) => !s)}
                  className="inline-flex items-center gap-1 text-brand font-semibold hover:underline cursor-pointer shrink-0"
                >
                  <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                  <span>{showProductSwitcher ? "Cerrar" : "Cambiar"}</span>
                </button>
              </span>
            ) : (
              "Comparte tu producto listo con precio y enlace."
            )}
          </DialogDescription>
        </DialogHeader>

        {/* Selector rápido de 2 pasos cortos */}
        <div className="px-4 pt-2.5 pb-2 border-b bg-muted/30 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-muted/70 rounded-xl">
            <button
              type="button"
              data-testid="share-step-imagen"
              onClick={() => setStep("imagen")}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                step === "imagen"
                  ? "bg-primary text-dizi-ink shadow-xs"
                  : "text-foreground/80 hover:text-foreground"
              }`}
            >
              1. Imagen y estilo
            </button>
            <button
              type="button"
              data-testid="share-step-texto"
              onClick={() => setStep("texto")}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                step === "texto"
                  ? "bg-primary text-dizi-ink shadow-xs"
                  : "text-foreground/80 hover:text-foreground"
              }`}
            >
              2. Texto para acompañar
            </button>
          </div>
        </div>

        {/* Cuerpo desplazable */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {showProductSwitcher && canSwitchProducts && (
            <div
              data-testid="share-product-switcher"
              className="rounded-xl border border-border bg-muted/30 p-2 max-h-44 overflow-y-auto space-y-1"
            >
              {products!.map((item) => {
                const isCurrent = item.id === product.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectProduct!(item);
                      setShowProductSwitcher(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 cursor-pointer ${
                      isCurrent
                        ? "bg-primary/15 text-foreground font-bold border border-primary/40"
                        : "hover:bg-background text-foreground"
                    }`}
                  >
                    <span className="truncate">{item.name}</span>
                    {isCurrent && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {imageError && (
            <div
              role="alert"
              className="bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 rounded-xl p-2.5 text-xs flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{imageError}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRetryImages}
                className="shrink-0 h-8 px-2.5 text-xs font-semibold gap-1 bg-background hover:bg-muted text-foreground hover:text-foreground cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Reintentar</span>
              </Button>
            </div>
          )}

          {step === "imagen" ? (
            <div className="space-y-3">
              {/* Vista previa compacta para dejar controles y botones visibles */}
              <div className="relative w-full bg-slate-950/5 dark:bg-slate-900/40 border rounded-xl p-2 flex items-center justify-center min-h-[190px] max-h-[28vh] overflow-hidden">
                {rendering && (
                  <div className="absolute inset-0 z-10 bg-background/70 backdrop-blur-xs flex flex-col items-center justify-center gap-1.5">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span className="text-xs font-medium text-muted-foreground">Preparando diseño...</span>
                  </div>
                )}

                <canvas
                  ref={canvasRef}
                  data-testid="share-image-canvas"
                  className={`max-h-[25vh] max-w-full rounded-md shadow-sm object-contain transition-all duration-200 ${
                    format === "historia"
                      ? "aspect-[9/16]"
                      : format === "post-ig"
                        ? "aspect-[4/5]"
                        : "aspect-square"
                  }`}
                />
              </div>

              {/* Tamaño: Historia, Publicación, Cuadrada (sin jerga técnica) */}
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1.5">
                  Tamaño
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {FORMAT_OPTIONS.map((opt) => {
                    const active = format === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormat(opt.id)}
                        className={`min-h-[44px] px-2.5 rounded-xl text-xs border transition text-center flex items-center justify-center cursor-pointer ${
                          active
                            ? "bg-primary text-dizi-ink border-primary font-bold shadow-xs"
                            : "bg-muted/40 hover:bg-muted text-foreground border-border font-semibold"
                        }`}
                      >
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selector de 4 Estilos */}
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block mb-1.5">
                  Estilo
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {availableStyles.map((st) => {
                    const Icon = st.icon;
                    const isOferta = st.id === "oferta";
                    const isOfertaDisabled = isOferta && !shareData.isOnSale && !shareData.isConsultPrice;
                    const isSelected = style === st.id;

                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={isOfertaDisabled}
                        onClick={() => setStyle(st.id)}
                        title={isOfertaDisabled ? "Disponible solo en productos con descuento" : st.desc}
                        className={`p-2 min-h-[44px] rounded-xl border text-left transition flex items-start gap-2 cursor-pointer ${
                          isSelected
                            ? "border-primary bg-primary/10 text-foreground shadow-xs"
                            : isOfertaDisabled
                              ? "opacity-40 cursor-not-allowed bg-muted/20 border-border text-muted-foreground"
                              : "bg-background hover:bg-muted/50 border-border text-foreground"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 mt-0.5 shrink-0 ${
                            isSelected ? "text-primary" : "text-muted-foreground"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight truncate">{st.label}</div>
                          <div className="text-[11px] text-muted-foreground leading-tight truncate mt-0.5">
                            {isOfertaDisabled ? "Requiere oferta" : st.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Etiqueta opcional en la imagen y diseño estacional */}
              <div className="space-y-1.5 pt-1 border-t">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="share-promo-badge-input"
                    className="text-xs font-semibold text-muted-foreground uppercase tracking-wider"
                  >
                    Etiqueta en la imagen (opcional)
                  </label>
                  {promoIdea?.themeColor && style !== "navidad" && (
                    <button
                      type="button"
                      data-testid="toggle-idea-theme"
                      onClick={() => setUseIdeaTheme((v) => !v)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                        useIdeaTheme
                          ? "bg-primary text-dizi-ink border-primary shadow-xs"
                          : "bg-muted/50 text-foreground border-border hover:bg-muted"
                      }`}
                    >
                      {useIdeaTheme ? `Diseño ${promoIdea.title}` : "Color de tu tienda"}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Input
                    id="share-promo-badge-input"
                    data-testid="share-promo-badge-input"
                    type="text"
                    maxLength={24}
                    value={promoBadgeText}
                    onChange={(e) => setPromoBadgeText(e.target.value)}
                    placeholder={promoIdea?.imageBadgeText ? `Ej: ${promoIdea.imageBadgeText}` : "Ej: PROMO NAVIDAD"}
                    className="h-9 text-xs rounded-lg bg-background flex-1"
                  />
                  {promoIdea?.imageBadgeText && promoBadgeText !== promoIdea.imageBadgeText && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPromoBadgeText(promoIdea.imageBadgeText || "")}
                      className="h-9 px-2.5 text-[11px] font-semibold shrink-0 bg-background hover:bg-muted text-foreground hover:text-foreground cursor-pointer"
                    >
                      {promoIdea.imageBadgeText}
                    </Button>
                  )}
                  {promoBadgeText && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPromoBadgeText("")}
                      className="h-9 px-2.5 text-[11px] font-semibold shrink-0 bg-background hover:bg-muted text-foreground hover:text-foreground cursor-pointer"
                    >
                      Quitar
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Paso 2: Texto para acompañar */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  Plantilla de texto
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyCaption}
                  className="min-h-[36px] px-2.5 text-xs font-semibold gap-1.5 rounded-lg bg-background hover:bg-muted text-foreground hover:text-foreground cursor-pointer"
                >
                  {copiedCaption ? (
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

              <div className="flex flex-wrap gap-1.5 p-1 bg-muted/40 rounded-xl border">
                {seasonalCaptionHeader && promoIdea && (
                  <button
                    type="button"
                    onClick={() => setCaptionTemplate("especial")}
                    className={`flex-1 min-w-[96px] py-2 px-2 rounded-lg text-xs font-semibold transition text-center cursor-pointer ${
                      captionTemplate === "especial"
                        ? "bg-primary text-dizi-ink shadow-xs font-bold"
                        : "text-foreground/80 hover:text-foreground"
                    }`}
                  >
                    {promoIdea.suggestedEmoji || "✨"} {promoIdea.title}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCaptionTemplate("novedad")}
                  className={`flex-1 min-w-[80px] py-2 px-2 rounded-lg text-xs font-semibold transition text-center cursor-pointer ${
                    captionTemplate === "novedad"
                      ? "bg-background text-foreground shadow-xs border border-border font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ✨ Novedad
                </button>
                <button
                  type="button"
                  disabled={!shareData.isOnSale}
                  onClick={() => setCaptionTemplate("oferta")}
                  title={!shareData.isOnSale ? "Disponible solo en productos con descuento" : "Plantilla de oferta"}
                  className={`flex-1 min-w-[76px] py-2 px-2 rounded-lg text-xs font-semibold transition text-center cursor-pointer ${
                    captionTemplate === "oferta"
                      ? "bg-background text-foreground shadow-xs border border-border font-bold"
                      : !shareData.isOnSale
                        ? "opacity-40 cursor-not-allowed text-muted-foreground"
                        : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  🔥 Oferta
                </button>
                <button
                  type="button"
                  onClick={() => setCaptionTemplate("simple")}
                  className={`flex-1 min-w-[72px] py-2 px-2 rounded-lg text-xs font-semibold transition text-center cursor-pointer ${
                    captionTemplate === "simple"
                      ? "bg-background text-foreground shadow-xs border border-border font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Simple
                </button>
              </div>

              {/* Emojis con flex-wrap para que ninguno se corte en móvil */}
              <div>
                <div className="text-[11px] text-muted-foreground mb-1.5">
                  Emoji de tu producto (opcional):
                </div>
                <div data-testid="share-emoji-list" className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectEmoji("none")}
                    className={`px-2.5 py-1.5 min-h-[34px] text-xs rounded-full border transition font-semibold cursor-pointer ${
                      productEmoji === "none"
                        ? "bg-primary text-dizi-ink border-primary shadow-xs font-bold"
                        : "bg-muted/40 hover:bg-muted text-foreground/80 border-border"
                    }`}
                  >
                    Ninguno
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectEmoji(DEFAULT_PRODUCT_EMOJI)}
                    title="Emoji por defecto (bolsa)"
                    className={`px-2.5 py-1.5 min-h-[34px] text-sm rounded-full border transition font-medium cursor-pointer ${
                      productEmoji === DEFAULT_PRODUCT_EMOJI
                        ? "bg-primary text-dizi-ink border-primary shadow-xs font-bold"
                        : "bg-muted/40 hover:bg-muted text-foreground/80 border-border"
                    }`}
                  >
                    {DEFAULT_PRODUCT_EMOJI}
                  </button>
                  {PRODUCT_EMOJI_LIST.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectEmoji(item.emoji)}
                      title={item.label}
                      aria-label={item.label}
                      className={`px-2.5 py-1.5 min-h-[34px] text-sm rounded-full border transition font-medium cursor-pointer ${
                        productEmoji === item.emoji
                          ? "bg-primary text-dizi-ink border-primary shadow-xs font-bold"
                          : "bg-muted/40 hover:bg-muted text-foreground/80 border-border"
                      }`}
                    >
                      {item.emoji}
                    </button>
                  ))}
                </div>
              </div>

              <Textarea
                ref={captionTextareaRef}
                data-testid="share-caption-textarea"
                value={captionText}
                onChange={(e) => setCaptionText(e.target.value)}
                rows={6}
                placeholder="Escribe o edita el texto para tu estado..."
                className="text-sm font-sans resize-y bg-background leading-relaxed min-h-[136px] transition-[height] duration-150"
              />
            </div>
          )}
        </div>

        {/* Pie fijo abajo (siempre visible sin scroll, patrón F60, coral con text-dizi-ink) */}
        <div
          data-testid="share-dialog-footer"
          className="sticky bottom-0 shrink-0 flex items-center gap-2 px-4 py-3 border-t bg-background z-20"
        >
          {canShareFiles ? (
            <>
              <Button
                type="button"
                className="flex-1 gap-2 font-bold bg-primary hover:bg-primary/90 text-dizi-ink min-h-[44px] rounded-xl shadow-xs cursor-pointer"
                disabled={rendering || exporting}
                onClick={() => handleExport(false)}
              >
                {exporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Share2 className="h-4 w-4" />
                )}
                <span>Compartir</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={rendering || exporting}
                onClick={() => handleExport(true)}
                title="Descargar imagen"
                aria-label="Descargar imagen"
                className="h-11 w-11 shrink-0 rounded-xl bg-background hover:bg-muted text-foreground hover:text-foreground cursor-pointer"
              >
                <Download className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <Button
              type="button"
              className="w-full gap-2 font-bold bg-primary hover:bg-primary/90 text-dizi-ink min-h-[44px] rounded-xl shadow-xs cursor-pointer"
              disabled={rendering || exporting}
              onClick={() => handleExport(true)}
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Descargar imagen</span>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
