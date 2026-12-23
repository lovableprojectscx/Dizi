import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowRight,
  ImagePlus,
  Loader2,
  SkipForward,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { needsConsultConfirm } from "@/lib/product-form";
import { classifySaveError } from "@/lib/save-errors";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { toast } from "sonner";

export interface FirstSessionQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  localReadable: boolean;
  name: string;
  price: string;
  isConsultOnly: boolean;
  error?: string;
}

export interface FirstSessionPhotoFlowProps {
  open: boolean;
  remainingSlots: number;
  maxLimit: number;
  savedCountInSession: number;
  onSavePhoto: (input: {
    file: File;
    name: string;
    price: number | null;
    previewUrl: string;
    localReadable: boolean;
  }) => Promise<void>;
  onSwitchToSingleForm: () => void;
  onFinish: (savedCount: number) => void;
  onClose: () => void;
}

/**
 * Parsea un precio ingresado por la dueña aceptando:
 * - Enteros: "49" -> 49
 * - Decimales con punto o coma: "49.90" / "1200,50" -> 49.9 / 1200.5
 * - Miles con coma: "1,200" / "1,200.50" -> 1200 / 1200.5
 * Rechaza letras o formatos ambiguos como "12abc", "-5", "1.2.3".
 */
export function parseFirstSessionPrice(
  raw: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: true, value: null };

  // Rechazar cualquier carácter que no sea dígito, coma o punto
  if (!/^[0-9.,]+$/.test(trimmed)) {
    return { ok: false, error: "Escribe un precio válido (ej: 49.90 o 1200,50)." };
  }

  let normalized = trimmed;
  if (trimmed.includes(",") && trimmed.includes(".")) {
    // Formato mixto: coma = miles, punto = decimal (ej. 1,200.50)
    normalized = trimmed.replace(/,/g, "");
    const parts = normalized.split(".");
    if (parts.length > 2 || parts[1].length > 2) {
      return { ok: false, error: "Escribe un precio válido (máximo 2 decimales)." };
    }
  } else if (trimmed.includes(",") || trimmed.includes(".")) {
    const sep = trimmed.includes(",") ? "," : ".";
    const parts = trimmed.split(sep);
    if (parts.length > 2) {
      return { ok: false, error: "Escribe un precio válido (ej: 49.90 o 1200,50)." };
    }
    const [intPart, fracPart] = parts;
    // Exactamente 3 cifras después de un solo separador:
    // - Si la parte entera es > 0 (ej. 1,200 o 1.200) -> separador de miles
    // - Si es "0" (ej. 0.500 o 0,500) -> no es miles, pedir corregir
    if (fracPart.length === 3) {
      if (intPart.length > 0 && Number(intPart) > 0) {
        normalized = `${intPart}${fracPart}`;
      } else {
        return { ok: false, error: "Escribe un precio válido (máximo 2 decimales)." };
      }
    } else if (fracPart.length > 2) {
      return { ok: false, error: "Escribe un precio válido (máximo 2 decimales)." };
    } else {
      normalized = `${intPart}.${fracPart}`;
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { ok: false, error: "Escribe un precio válido (ej: 49.90 o 1200,50)." };
  }
  return { ok: true, value: parsed };
}

/**
 * Flujo guiado de primera sesión (RF-73.2, RF-73.3, RF-73.4, RF-73.7):
 * - Renderizado en portal a `document.body` con foco atrapado y bloqueo de scroll.
 * - Selección múltiple de fotos.
 * - Una foto por pantalla: nombre VACÍO (nunca file.name), precio y "A consultar" sin marcar.
 * - NO guarda borradores en la base: solo publica cuando la dueña confirma y toca "Guardar y seguir".
 * - Permite saltar (si hay >1 foto) o quitar, reintentar si falla, y avisa al salir (X, Atrás o navegación interna).
 */
export function FirstSessionPhotoFlow({
  open,
  remainingSlots,
  maxLimit,
  savedCountInSession,
  onSavePhoto,
  onSwitchToSingleForm,
  onFinish,
  onClose,
}: FirstSessionPhotoFlowProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);
  const savingRef = useRef(false);
  const bypassPopGuardRef = useRef(false);

  const [queue, setQueue] = useState<FirstSessionQueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionCompleted, setSessionCompleted] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [showConsultConfirm, setShowConsultConfirm] = useState(false);

  const currentItem = queue[currentIndex] || null;
  const hasPending = queue.length > 0;

  // Bloquea navegación interna de TanStack Router + beforeunload cuando hay fotos pendientes
  const { unsavedDialog: navigationGuardDialog } = useUnsavedChangesGuard({
    isDirty: open && hasPending,
    title: "¿Salir sin terminar?",
    description:
      "Tienes fotos pendientes sin guardar. Lo que ya guardaste quedará publicado y las demás seguirán en tu galería.",
    contentClassName: "z-[110]",
  });

  // Limpia object URLs y estado al cerrar
  useEffect(() => {
    if (!open && queue.length > 0) {
      queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      setQueue([]);
      setCurrentIndex(0);
      setSessionTotal(0);
      setSessionCompleted(0);
      setShowConsultConfirm(false);
    }
  }, [open, queue]);

  // Bloquear scroll del body y atrapar foco dentro del portal
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || confirmExitOpen) return;
      const root = overlayRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
  }, [open, confirmExitOpen]);

  // Aviso al tocar botón Atrás del navegador/celular con fotos pendientes (RF-73.7)
  useEffect(() => {
    if (!open || !hasPending || typeof window === "undefined") return;
    bypassPopGuardRef.current = false;
    window.history.pushState({ f73aGuard: true }, "", window.location.href);

    const handlePopState = () => {
      if (bypassPopGuardRef.current) return;
      window.history.pushState({ f73aGuard: true }, "", window.location.href);
      setConfirmExitOpen(true);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [open, hasPending]);

  if (!open || typeof document === "undefined") return null;

  const handleSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (remainingSlots <= 0) {
      toast.error(`Ya alcanzaste el límite de tu plan (${maxLimit} productos).`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const picked = Array.from(files);
    if (picked.length > remainingSlots) {
      toast.warning(
        `Tu plan permite ${remainingSlots} ${remainingSlots === 1 ? "producto más" : "productos más"}. Cargamos las primeras ${remainingSlots} fotos.`,
      );
    }

    const allowed = picked.slice(0, remainingSlots);
    const items: FirstSessionQueueItem[] = allowed.map((file) => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
      localReadable: true,
      name: "", // RF-73.4: siempre vacío, nunca tomado del archivo
      price: "",
      isConsultOnly: false, // F56: sin marcar por defecto
    }));

    setQueue(items);
    setCurrentIndex(0);
    setSessionTotal(items.length);
    setSessionCompleted(0);
    setShowConsultConfirm(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const updateCurrent = (patch: Partial<FirstSessionQueueItem>) => {
    if (!currentItem) return;
    setQueue((prev) =>
      prev.map((item, idx) => (idx === currentIndex ? { ...item, ...patch } : item)),
    );
  };

  const removeCurrentAndAdvance = (
    savedCountOverride?: number,
    options?: { keepPreviewUrl?: boolean },
  ) => {
    if (!currentItem) return;
    if (!options?.keepPreviewUrl) {
      URL.revokeObjectURL(currentItem.previewUrl);
    }
    const nextQueue = queue.filter((_, idx) => idx !== currentIndex);
    setQueue(nextQueue);
    setSessionCompleted((c) => c + 1);
    setShowConsultConfirm(false);

    if (nextQueue.length === 0) {
      const effectiveSaved = savedCountOverride ?? savedCountInSession;
      // Punto 5: si no se guardó nada, volver a elegir fotos (no mostrar "0 de 5")
      if (effectiveSaved > 0) {
        onFinish(effectiveSaved);
      } else {
        setSessionTotal(0);
        setSessionCompleted(0);
      }
      return;
    }
    setCurrentIndex((prev) => Math.min(prev, nextQueue.length - 1));
  };

  const handleSkip = () => {
    if (!currentItem || queue.length <= 1) return;
    setShowConsultConfirm(false);
    // Mueve la foto actual al final para retomarla o descartarla luego
    const rotated = [...queue.slice(0, currentIndex), ...queue.slice(currentIndex + 1), currentItem];
    setQueue(rotated);
    setCurrentIndex((prev) => Math.min(prev, rotated.length - 1));
  };

  const executeSave = async (forceConsult = false) => {
    if (!currentItem || savingRef.current) return;
    const cleanName = currentItem.name.trim();
    if (!cleanName) {
      updateCurrent({ error: "Escribe un nombre para publicar esta foto." });
      return;
    }

    let finalPrice: number | null = null;
    if (!forceConsult && !currentItem.isConsultOnly) {
      const parsed = parseFirstSessionPrice(currentItem.price);
      if (!parsed.ok) {
        updateCurrent({ error: parsed.error });
        priceInputRef.current?.focus();
        return;
      }
      finalPrice = parsed.value;
    }

    savingRef.current = true;
    setIsSaving(true);
    setShowConsultConfirm(false);
    updateCurrent({ error: undefined });

    try {
      await onSavePhoto({
        file: currentItem.file,
        name: cleanName,
        price: finalPrice,
        previewUrl: currentItem.previewUrl,
        localReadable: currentItem.localReadable,
      });
      // A1/A5: tras guardar con éxito, la propiedad y revocación del blob pasan al padre (una sola revocación)
      removeCurrentAndAdvance(savedCountInSession + 1, {
        keepPreviewUrl: true,
      });
    } catch (err: unknown) {
      // Punto 10: usar siempre classifySaveError, nunca err.message
      const classified = classifySaveError(err, { context: "product" });
      updateCurrent({ error: classified.message });
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSubmitClick = () => {
    if (!currentItem || savingRef.current) return;
    const cleanName = currentItem.name.trim();
    if (!cleanName) {
      updateCurrent({ error: "Escribe un nombre para publicar esta foto." });
      return;
    }

    if (!currentItem.isConsultOnly && currentItem.price.trim() !== "") {
      const parsed = parseFirstSessionPrice(currentItem.price);
      if (!parsed.ok) {
        updateCurrent({ error: parsed.error });
        priceInputRef.current?.focus();
        return;
      }
    }

    // Punto 3: misma confirmación que F56 cuando el precio está vacío y no marcó "A consultar"
    if (needsConsultConfirm(currentItem.price, currentItem.isConsultOnly)) {
      setShowConsultConfirm(true);
      return;
    }
    void executeSave(false);
  };

  const handleRequestClose = () => {
    if (hasPending) {
      setConfirmExitOpen(true);
      return;
    }
    // Cierre A1: si ya guardó 1 o más, llevar a "Mira cómo va quedando"
    if (savedCountInSession > 0) {
      onFinish(savedCountInSession);
      return;
    }
    onClose();
  };

  const confirmExit = () => {
    bypassPopGuardRef.current = true;
    setConfirmExitOpen(false);
    queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setQueue([]);
    setCurrentIndex(0);
    setSessionTotal(0);
    setSessionCompleted(0);
    setShowConsultConfirm(false);
    // Cierre A1: si ya guardó 1 o más, llevar a "Mira cómo va quedando"
    if (savedCountInSession > 0) {
      onFinish(savedCountInSession);
      return;
    }
    onClose();
  };

  const displayStep = sessionTotal > 0 ? Math.min(sessionCompleted + 1, sessionTotal) : 1;

  const content = (
    <>
      <div
        ref={overlayRef}
        role="dialog"
        aria-modal="true"
        aria-label="Primeros productos"
        data-testid="first-session-photo-flow"
        className="fixed inset-0 z-[100] flex flex-col bg-background h-[100dvh] overflow-y-auto"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*"
          onChange={handleSelectFiles}
          className="hidden"
          data-testid="first-session-file-input"
        />

        <div className="mx-auto w-full max-w-md flex flex-col px-4 py-3 pb-6 gap-3">
          {/* Top bar */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span
              data-testid="first-session-counter"
              className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
            >
              {currentItem ? `Foto ${displayStep} de ${sessionTotal}` : "Primeros productos"}
            </span>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Cerrar"
              className="h-9 w-9 rounded-full flex items-center justify-center border border-border hover:bg-muted cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Estado inicial: elegir fotos */}
          {!currentItem ? (
            <div className="flex flex-col items-center justify-center text-center gap-5 py-10">
              <div className="h-16 w-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <ImagePlus className="h-8 w-8" />
              </div>
              <div className="space-y-2 max-w-xs">
                <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
                  Elige tus fotos
                </h1>
                <p className="text-sm text-muted-foreground">
                  Con una basta. Con 5 tu tienda ya se ve completa.
                </p>
              </div>
              <div className="w-full space-y-2.5 pt-2">
                <Button
                  type="button"
                  data-testid="first-session-pick-photos-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[52px] rounded-xl text-base font-bold gap-2 cursor-pointer"
                >
                  <ImagePlus className="h-5 w-5" />
                  <span>Elegir fotos de mi galería</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="first-session-single-photo-btn"
                  onClick={onSwitchToSingleForm}
                  className="w-full min-h-[44px] rounded-xl text-sm font-semibold cursor-pointer"
                >
                  Solo tengo una foto por ahora
                </Button>
              </div>
            </div>
          ) : (
            /* Estado paso a paso: una foto por pantalla (compacto para teclado en 360px) */
            <div className="flex flex-col gap-3">
              <div className="w-full rounded-2xl border border-border bg-muted/40 overflow-hidden aspect-[4/3] max-h-[200px] flex items-center justify-center shrink-0">
                <img
                  src={currentItem.previewUrl}
                  alt="Vista previa de producto"
                  className="w-full h-full object-contain"
                  onLoad={(e) => {
                    if (e.currentTarget.naturalWidth === 0 && currentItem.localReadable) {
                      updateCurrent({ localReadable: false });
                    }
                  }}
                  onError={() => {
                    if (currentItem.localReadable) {
                      updateCurrent({ localReadable: false });
                    }
                  }}
                />
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <Label htmlFor="fs-product-name" className="text-sm font-semibold">
                    Nombre del producto *
                  </Label>
                  <Input
                    id="fs-product-name"
                    data-testid="first-session-name-input"
                    value={currentItem.name}
                    onChange={(e) => updateCurrent({ name: e.target.value, error: undefined })}
                    placeholder="Ej: Polo básico algodón"
                    className="h-11 text-base rounded-xl"
                    autoFocus
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="fs-product-price" className="text-sm font-semibold">
                    Precio (S/)
                  </Label>
                  <Input
                    ref={priceInputRef}
                    id="fs-product-price"
                    data-testid="first-session-price-input"
                    type="text"
                    inputMode="decimal"
                    disabled={currentItem.isConsultOnly}
                    value={currentItem.price}
                    onChange={(e) => {
                      updateCurrent({ price: e.target.value, error: undefined });
                      if (showConsultConfirm) setShowConsultConfirm(false);
                    }}
                    placeholder="Ej: 49.90"
                    className="h-11 text-base rounded-xl"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-sm text-foreground cursor-pointer select-none py-0.5">
                  <Checkbox
                    data-testid="first-session-consult-checkbox"
                    checked={currentItem.isConsultOnly}
                    onCheckedChange={(checked) => {
                      updateCurrent({
                        isConsultOnly: Boolean(checked),
                        price: checked ? "" : currentItem.price,
                        error: undefined,
                      });
                      if (checked) setShowConsultConfirm(false);
                    }}
                  />
                  <span>A consultar (no mostrar precio)</span>
                </label>

                {currentItem.error && (
                  <div
                    role="alert"
                    data-testid="first-session-error"
                    className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{currentItem.error}</span>
                  </div>
                )}

                {showConsultConfirm && (
                  <div
                    data-testid="first-session-consult-confirm"
                    className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900/50 p-3 space-y-2.5"
                  >
                    <p className="text-xs font-semibold text-foreground">
                      Este producto se verá como &ldquo;A consultar&rdquo;. ¿Guardar igual?
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        data-testid="first-session-consult-edit-price"
                        className="min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer"
                        onClick={() => {
                          setShowConsultConfirm(false);
                          priceInputRef.current?.focus();
                        }}
                      >
                        Escribir precio
                      </Button>
                      <Button
                        type="button"
                        data-testid="first-session-consult-confirm-save"
                        className="min-h-[40px] rounded-lg text-xs font-bold cursor-pointer"
                        onClick={() => void executeSave(true)}
                      >
                        Guardar igual
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {!showConsultConfirm && (
                <div className="space-y-2 pt-1">
                  <Button
                    type="button"
                    data-testid="first-session-save-next"
                    disabled={isSaving || !currentItem.name.trim()}
                    onClick={handleSubmitClick}
                    className="w-full min-h-[48px] rounded-xl text-base font-bold gap-2 cursor-pointer"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      <>
                        <span>{currentItem.error ? "Reintentar" : "Guardar y seguir"}</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>

                  <div className={queue.length > 1 ? "grid grid-cols-2 gap-2" : "grid grid-cols-1"}>
                    {queue.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        data-testid="first-session-skip"
                        disabled={isSaving}
                        onClick={handleSkip}
                        className="min-h-[42px] rounded-xl text-xs font-semibold gap-1.5 cursor-pointer"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        <span>Saltar</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      data-testid="first-session-remove"
                      disabled={isSaving}
                      onClick={() => removeCurrentAndAdvance()}
                      className="min-h-[42px] rounded-xl text-xs font-semibold gap-1.5 text-destructive hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Quitar</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirmación de salida con fotos pendientes (RF-73.7) */}
      <AlertDialog open={confirmExitOpen} onOpenChange={setConfirmExitOpen}>
        <AlertDialogContent data-testid="first-session-exit-dialog" className="z-[110]">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Salir sin terminar?</AlertDialogTitle>
            <AlertDialogDescription>
              Tienes {queue.length} {queue.length === 1 ? "foto pendiente" : "fotos pendientes"}.
              Lo que ya guardaste quedará publicado y las fotos sin nombre seguirán en tu galería.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="first-session-exit-stay">Seguir subiendo</AlertDialogCancel>
            <AlertDialogAction data-testid="first-session-exit-leave" onClick={confirmExit}>
              Salir igual
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {navigationGuardDialog}
    </>
  );

  return createPortal(content, document.body);
}
