/**
 * @file CatalogPdfExport.tsx
 * @description Botón de exportación del Catálogo en PDF (F75).
 * Mantiene las 3 variantes (`admin`, `catalog`, `compact`) y carga `PdfCatalogoDialog`
 * (y con él el motor PDF) bajo demanda recién al tocar el botón.
 * Para tiendas en plan Semilla o plan vencido muestra el aviso de plan existente.
 */

import { useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Download, Loader2, Lock, RefreshCw, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PLANS, type Store, getEffectivePlan } from "@/lib/types";
import type { PdfCatalogoDialogProps } from "@/components/admin/PdfCatalogoDialog";

const ZERO_PRODUCTS_NOTICE = "Agrega al menos 1 producto para crear tu PDF";

/**
 * Botón que abre la ventana de creación de Catálogo en PDF.
 *
 * @param store Tienda con sus productos y categorías.
 * @param variant Variante visual: `"admin"` (Diseño), `"compact"` (Inicio) o `"catalog"`.
 */
export function CatalogPdfExportButton({
  store,
  variant = "admin",
  label,
  className,
}: {
  store: Store;
  variant?: "admin" | "catalog" | "compact";
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [DialogComponent, setDialogComponent] =
    useState<ComponentType<PdfCatalogoDialogProps> | null>(null);
  const [loadingDialog, setLoadingDialog] = useState(false);
  const [chunkLoadError, setChunkLoadError] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const visibleCount = (store.products || []).filter((p) => p.visible && !p.isSample).length;
  const categoryCount = store.categories?.length || 0;
  const hasZeroProducts = visibleCount === 0;
  const isSemilla = getEffectivePlan(store) === "semilla";

  // Cargar PdfCatalogoDialog únicamente al tocar el botón en planes de pago
  useEffect(() => {
    if (!open || isSemilla || DialogComponent) return;
    let cancelled = false;
    setLoadingDialog(true);
    setChunkLoadError(false);

    import("@/components/admin/PdfCatalogoDialog")
      .then((mod) => {
        if (cancelled) return;
        setDialogComponent(() => mod.PdfCatalogoDialog);
        setLoadingDialog(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadingDialog(false);
        setChunkLoadError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [open, isSemilla, DialogComponent]);

  // Cerrar modal Semilla o estado de carga con Escape y devolver foco al botón
  useEffect(() => {
    if (!open || (!isSemilla && !loadingDialog && !chunkLoadError)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isSemilla, loadingDialog, chunkLoadError]);

  const handleOpen = () => {
    if (hasZeroProducts) return;
    setOpen(true);
  };

  const handleClose = () => {
    setOpen(false);
    setChunkLoadError(false);
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    } else {
      triggerRef.current?.focus();
    }
  };

  return (
    <>
      {variant === "compact" ? (
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          size="sm"
          disabled={hasZeroProducts}
          data-testid="btn-pdf"
          title={hasZeroProducts ? ZERO_PRODUCTS_NOTICE : "Descargar catálogo en PDF"}
          onClick={handleOpen}
          className={cn(
            "min-h-[44px] h-auto py-2 px-3 rounded-xl gap-1.5 font-bold text-xs shadow-none border-border/60 bg-white dark:bg-card hover:bg-muted hover:text-foreground dark:hover:bg-muted text-foreground disabled:opacity-50 disabled:cursor-not-allowed",
            className,
          )}
        >
          <Download className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>{label || "PDF"}</span>
        </Button>
      ) : variant === "admin" ? (
        <div className="flex flex-col items-end gap-1">
          <Button
            ref={triggerRef}
            type="button"
            variant="outline"
            disabled={hasZeroProducts}
            data-testid="btn-pdf-admin"
            title={hasZeroProducts ? ZERO_PRODUCTS_NOTICE : "Descargar catálogo en PDF"}
            onClick={handleOpen}
            className={cn("min-h-[44px] gap-2 disabled:opacity-50 disabled:cursor-not-allowed", className)}
          >
            <Download className="h-4 w-4" />
            Descargar PDF
          </Button>
          {hasZeroProducts && (
            <p
              data-testid="pdf-zero-products-notice"
              className="text-[11px] font-medium text-muted-foreground text-right"
            >
              {ZERO_PRODUCTS_NOTICE}
            </p>
          )}
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          disabled={hasZeroProducts}
          onClick={handleOpen}
          title={hasZeroProducts ? ZERO_PRODUCTS_NOTICE : "Descargar catálogo PDF"}
          className={cn(
            "shrink-0 h-8 px-3 rounded-full border border-primary/20 bg-primary/5 text-primary",
            "text-[11px] font-bold uppercase tracking-wider hover:bg-primary/10 transition",
            "flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed",
            className,
          )}
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">PDF</span>
        </button>
      )}

      {/* Tienda en semilla o plan vencido: exactamente la ventana existente */}
      {open &&
        isSemilla &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center"
            style={{ backgroundColor: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)" }}
            onClick={(e) => e.target === e.currentTarget && handleClose()}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Descargar Catálogo PDF"
              data-testid="pdf-export-modal"
              className="bg-background rounded-t-3xl sm:rounded-2xl w-full sm:max-w-lg max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom-4 duration-300 motion-reduce:animate-none"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b shrink-0 bg-background z-10">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center">
                    <Download className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <h2 className="font-bold text-base">Descargar Catálogo PDF</h2>
                    <p data-testid="pdf-modal-counts" className="text-[11px] text-muted-foreground">
                      {visibleCount} {visibleCount === 1 ? "producto" : "productos"} · {categoryCount}{" "}
                      {categoryCount === 1 ? "categoría" : "categorías"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar"
                  onClick={handleClose}
                  className="h-11 w-11 rounded-full hover:bg-muted flex items-center justify-center transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Contenido Semilla / plan vencido */}
              <div className="p-6 text-center space-y-4">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
                  <Lock className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-bold text-base">Función Exclusiva para Planes de Paga</h3>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                    La exportación de catálogo interactivo en formato PDF vectorial está disponible
                    para tiendas en plan{" "}
                    <strong>
                      {PLANS.emprendedor.name} (S/ {PLANS.emprendedor.price.toFixed(2)}/mes)
                    </strong>
                    , <strong>{PLANS.pro.name}</strong> o <strong>{PLANS.ilimitado.name}</strong>.
                  </p>
                </div>
                <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
                  <Button
                    size="sm"
                    onClick={() => (window.location.href = "/admin/plan")}
                    className="min-h-[44px] font-semibold gap-1.5 bg-gradient-to-r from-amber-500 to-orange-500 text-white border-none shadow-md"
                  >
                    <Sparkles className="h-4 w-4" /> Desbloquear con Plan Emprendedor
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleClose}
                    className="min-h-[44px]"
                  >
                    Cerrar
                  </Button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Planes de pago: carga diferida de PdfCatalogoDialog (permanece montado para devolver foco al cerrar) */}
      {!isSemilla && DialogComponent && (
        <DialogComponent
          store={store}
          open={open}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              handleClose();
            } else {
              setOpen(true);
            }
          }}
        />
      )}

      {/* Estado transitorio mientras baja el chunk de PdfCatalogoDialog o si falla por deploy nuevo */}
      {open &&
        !isSemilla &&
        !DialogComponent &&
        (loadingDialog || chunkLoadError) &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px]"
            onClick={(e) => e.target === e.currentTarget && handleClose()}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Tu catálogo en PDF"
              data-testid="pdf-loading-modal"
              className="bg-background text-foreground rounded-t-3xl sm:rounded-2xl w-full sm:max-w-lg p-6 text-center space-y-4 shadow-2xl border border-border/70"
            >
              {chunkLoadError ? (
                <>
                  <div className="mx-auto h-12 w-12 rounded-2xl bg-destructive/15 text-destructive flex items-center justify-center">
                    <AlertTriangle className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-bold text-base">Hubo una actualización de DIZI</h3>
                    <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
                      Recarga la página para abrir el creador de catálogo en PDF.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Button
                      type="button"
                      data-testid="pdf-reload-btn"
                      onClick={() => window.location.reload()}
                      className="w-full min-h-[44px] rounded-full bg-primary text-dizi-ink font-bold gap-2"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Recargar página
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={handleClose}
                      className="w-full min-h-[44px] rounded-full text-xs"
                    >
                      Cerrar
                    </Button>
                  </div>
                </>
              ) : (
                <div className="py-8 flex flex-col items-center gap-3" role="status" aria-live="polite">
                  <Loader2 className="h-6 w-6 animate-spin text-primary motion-reduce:animate-none" />
                  <p className="text-xs text-muted-foreground">Abriendo tu catálogo en PDF...</p>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
