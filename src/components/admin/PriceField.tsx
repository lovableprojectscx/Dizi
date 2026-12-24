import React, { forwardRef } from "react";
import { Input } from "@/components/ui/input";
import { parsePriceInput, shouldShowPricePreview } from "@/lib/price-input";
import { formatPrice } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";

export interface PriceFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: string;
  onValueChange: (raw: string) => void;
  /** Error externo forzado (ej. al intentar guardar) */
  error?: string | null;
  /** Oculta el error en vivo hasta que se solicite (por defecto true: muestra error al escribir inválido) */
  showLiveError?: boolean;
  /** Oculta la vista previa "Se verá S/ ..." (ej. espacios ultra compactos) */
  hidePreview?: boolean;
  /** Clases del contenedor raíz */
  containerClassName?: string;
  /** Clases del prefijo "S/" */
  prefixClassName?: string;
  /** Clases del texto de ayuda/error */
  helperClassName?: string;
  /** Tamaño/color compacto para variantes o mayorista */
  compact?: boolean;
}

/**
 * Campo de precio reutilizable (F56.1).
 * - Conserva EXACTAMENTE lo que la persona escribe (RF-56.1.2).
 * - Cuando hay coma o separador de miles, muestra "Se verá S/ ..." con formatPrice (RF-56.1.6).
 * - Muestra el error bajo el campo cuando el valor es inválido (RF-56.1.7).
 */
export const PriceField = forwardRef<HTMLInputElement, PriceFieldProps>(
  (
    {
      value,
      onValueChange,
      error,
      showLiveError = true,
      hidePreview = false,
      containerClassName,
      prefixClassName,
      helperClassName,
      compact = false,
      className,
      onKeyDown,
      ...rest
    },
    ref,
  ) => {
    const parsed = parsePriceInput(value);
    const liveError = showLiveError && !parsed.ok ? parsed.error : null;
    const shownError = error || liveError;
    const showPreview = !shownError && !hidePreview && shouldShowPricePreview(value) && parsed.ok && parsed.value !== null;

    return (
      <div className={cn("w-full", containerClassName)}>
        <div className="relative flex items-center">
          <span
            className={cn(
              "absolute select-none text-muted-foreground font-semibold pointer-events-none",
              compact ? "left-2 text-xs" : "left-3.5 text-base",
              prefixClassName,
            )}
          >
            S/
          </span>
          <Input
            ref={ref}
            type="text"
            inputMode="decimal"
            value={value}
            aria-invalid={shownError ? true : undefined}
            onChange={(e) => onValueChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === " ") e.stopPropagation();
              onKeyDown?.(e);
            }}
            className={cn(
              compact
                ? "pl-6 text-base"
                : "pl-10 h-[52px] min-h-[52px] rounded-xl text-base",
              shownError && "border-destructive focus-visible:ring-destructive",
              className,
            )}
            {...rest}
          />
        </div>
        {shownError && (
          <p
            role="alert"
            className={cn(
              "mt-1 text-xs font-medium text-destructive leading-snug",
              helperClassName,
            )}
          >
            {shownError}
          </p>
        )}
        {showPreview && (
          <p
            className={cn(
              "mt-1 text-xs font-medium text-dizi-indigo leading-snug",
              helperClassName,
            )}
          >
            Se verá {formatPrice(parsed.value)}
          </p>
        )}
      </div>
    );
  },
);

PriceField.displayName = "PriceField";
