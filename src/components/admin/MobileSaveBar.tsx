import React from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface MobileSaveBarProps {
  /** Indica si existen cambios locales sin guardar. */
  isDirty: boolean;
  /** Indica si hay un guardado en curso. */
  isSaving: boolean;
  /** Acción al pulsar el botón principal Guardar. */
  onSave: () => void;
  /** Mensaje breve cuando algo impide guardar (ej. teléfono o RUC inválido). */
  blockingReason?: string | null;
  /** Acción al tocar el aviso de bloqueo (lleva y enfoca el campo con error). */
  onBlockingClick?: () => void;
  /** Acción secundaria opcional a la izquierda de Guardar (ej. Vista previa). */
  secondaryAction?: React.ReactNode;
  /** Etiqueta del botón Guardar (por defecto "Guardar cambios"). */
  saveLabel?: string;
  /** Etiqueta mientras guarda (por defecto "Guardando..."). */
  savingLabel?: string;
  /** Etiqueta de cambios pendientes (por defecto "Cambios sin guardar"). */
  dirtyLabel?: string;
  /** data-testid del contenedor de la barra. */
  barTestId?: string;
  /** data-testid del botón Guardar. */
  saveButtonTestId?: string;
  /** data-testid del indicador de cambios sin guardar. */
  unsavedIndicatorTestId?: string;
  /** Clases extra para el botón Guardar (permite preservar diseño exacto en F60). */
  saveButtonClassName?: string;
}

/**
 * Barra fija inferior móvil para pantallas editables del panel (/admin/diseno,
 * /admin/configuracion, /admin/link-bio). Vive encima de la navegación móvil (`bottom-16 z-40`).
 */
export function MobileSaveBar({
  isDirty,
  isSaving,
  onSave,
  blockingReason,
  onBlockingClick,
  secondaryAction,
  saveLabel = "Guardar cambios",
  savingLabel = "Guardando...",
  dirtyLabel = "Cambios sin guardar",
  barTestId = "mobile-save-bar",
  saveButtonTestId = "mobile-save-btn",
  unsavedIndicatorTestId = "mobile-unsaved-indicator",
  saveButtonClassName,
}: MobileSaveBarProps) {
  const hasBlocking = Boolean(blockingReason && !isSaving);

  return (
    <div
      data-testid={barTestId}
      className="lg:hidden fixed bottom-16 left-0 right-0 z-40 border-t border-border/80 bg-background/95 backdrop-blur-md px-3.5 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
    >
      <div className="max-w-lg mx-auto space-y-1.5">
        {hasBlocking ? (
          <button
            type="button"
            data-testid="mobile-save-blocking-reason"
            onClick={onBlockingClick ?? onSave}
            className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-destructive/10 border border-destructive/25 px-2.5 py-1.5 text-[11px] font-bold text-destructive hover:bg-destructive/15 transition-colors cursor-pointer text-center"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{blockingReason}</span>
          </button>
        ) : (
          isDirty &&
          !isSaving && (
            <p
              data-testid={unsavedIndicatorTestId}
              className="text-[11px] font-bold text-amber-800 dark:text-amber-300 text-center"
            >
              {dirtyLabel}
            </p>
          )
        )}

        <div className="flex items-center gap-2">
          {secondaryAction}

          <Button
            type="button"
            onClick={onSave}
            disabled={isSaving}
            data-testid={saveButtonTestId}
            className={cn(
              "flex-1 h-10 rounded-xl text-xs font-bold bg-primary hover:bg-primary/90 text-white gap-1.5 shadow-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed",
              hasBlocking && "opacity-90",
              saveButtonClassName,
            )}
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{savingLabel}</span>
              </>
            ) : (
              <>
                <Check className="h-4 w-4" />
                <span>{saveLabel}</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
