import React, { useEffect, useRef, useState } from "react";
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
import { toast } from "sonner";

export interface FirstSessionQueueItem {
  id: string;
  file: File;
  previewUrl: string;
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
  }) => Promise<void>;
  onSwitchToSingleForm: () => void;
  onFinish: (savedCount: number) => void;
  onClose: () => void;
}

/**
 * Flujo guiado de primera sesión (RF-73.2, RF-73.3, RF-73.4, RF-73.7):
 * - Selección múltiple de fotos.
 * - Una foto por pantalla: nombre VACÍO (nunca file.name), precio y "A consultar" sin marcar.
 * - NO guarda borradores en la base: solo publica cuando la dueña pone nombre y toca "Guardar y seguir".
 * - Permite saltar o quitar cada foto, reintentar si falla una, y avisa antes de salir con pendientes.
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const savingRef = useRef(false);
  const [queue, setQueue] = useState<FirstSessionQueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  const currentItem = queue[currentIndex] || null;
  const hasPending = queue.length > 0;

  // Limpia object URLs al desmontar o cerrar
  useEffect(() => {
    if (!open && queue.length > 0) {
      queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      setQueue([]);
      setCurrentIndex(0);
    }
  }, [open, queue]);

  // Aviso beforeunload cuando hay fotos pendientes sin guardar (RF-73.7)
  useEffect(() => {
    if (!open || !hasPending) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [open, hasPending]);

  if (!open) return null;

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
      name: "", // RF-73.4: siempre vacío, nunca tomado del archivo
      price: "",
      isConsultOnly: false, // F56: sin marcar por defecto
    }));

    setQueue(items);
    setCurrentIndex(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const updateCurrent = (patch: Partial<FirstSessionQueueItem>) => {
    if (!currentItem) return;
    setQueue((prev) =>
      prev.map((item, idx) => (idx === currentIndex ? { ...item, ...patch } : item)),
    );
  };

  const removeCurrentAndAdvance = () => {
    if (!currentItem) return;
    URL.revokeObjectURL(currentItem.previewUrl);
    const nextQueue = queue.filter((_, idx) => idx !== currentIndex);
    setQueue(nextQueue);
    if (nextQueue.length === 0) {
      onFinish(savedCountInSession);
      return;
    }
    setCurrentIndex((prev) => Math.min(prev, nextQueue.length - 1));
  };

  const handleSkip = () => {
    if (!currentItem || queue.length <= 1) {
      removeCurrentAndAdvance();
      return;
    }
    // Mueve la foto actual al final para retomarla o descartarla luego
    const rotated = [...queue.slice(0, currentIndex), ...queue.slice(currentIndex + 1), currentItem];
    setQueue(rotated);
    setCurrentIndex((prev) => Math.min(prev, rotated.length - 1));
  };

  const handleSaveAndNext = async () => {
    if (!currentItem || savingRef.current) return;
    const cleanName = currentItem.name.trim();
    if (!cleanName) {
      updateCurrent({ error: "Escribe un nombre para publicar esta foto." });
      return;
    }

    const parsedPrice = currentItem.isConsultOnly
      ? null
      : currentItem.price.trim() === ""
        ? null
        : parseFloat(currentItem.price.replace(",", "."));

    if (
      !currentItem.isConsultOnly &&
      currentItem.price.trim() !== "" &&
      (Number.isNaN(parsedPrice) || (parsedPrice !== null && parsedPrice < 0))
    ) {
      updateCurrent({ error: "Ingresa un precio válido o marca «A consultar»." });
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    updateCurrent({ error: undefined });

    try {
      await onSavePhoto({
        file: currentItem.file,
        name: cleanName,
        price: parsedPrice,
      });

      URL.revokeObjectURL(currentItem.previewUrl);
      const nextQueue = queue.filter((item) => item.id !== currentItem.id);
      const totalSaved = savedCountInSession + 1;
      setQueue(nextQueue);

      if (nextQueue.length === 0) {
        onFinish(totalSaved);
      } else {
        setCurrentIndex((prev) => Math.min(prev, nextQueue.length - 1));
        toast.success("Producto publicado ✓");
      }
    } catch (err: any) {
      const msg =
        err?.message || "No se pudo guardar esta foto. Puedes reintentar o saltarla.";
      updateCurrent({ error: msg });
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleRequestClose = () => {
    if (hasPending) {
      setConfirmExitOpen(true);
    } else {
      onClose();
    }
  };

  const confirmExit = () => {
    setConfirmExitOpen(false);
    queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setQueue([]);
    setCurrentIndex(0);
    if (savedCountInSession > 0) {
      onFinish(savedCountInSession);
    } else {
      onClose();
    }
  };

  return (
    <div
      data-testid="first-session-photo-flow"
      className="fixed inset-0 z-[60] flex flex-col bg-background overflow-y-auto"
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

      <div className="mx-auto w-full max-w-md flex-1 flex flex-col px-4 py-4 gap-4">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {currentItem ? `Foto ${currentIndex + 1} de ${queue.length}` : "Primeros productos"}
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
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-5 py-6">
            <div className="h-16 w-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <ImagePlus className="h-8 w-8" />
            </div>
            <div className="space-y-2 max-w-xs">
              <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
                Elige 5 fotos de lo que vendes
              </h1>
              <p className="text-sm text-muted-foreground">
                Después pondrás el nombre y precio de cada una. Nada se publica hasta que tú lo guardes.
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
          /* Estado paso a paso: una foto por pantalla */
          <div className="flex-1 flex flex-col gap-4">
            <div className="w-full rounded-2xl border border-border bg-muted/40 overflow-hidden aspect-[4/3] max-h-[260px] flex items-center justify-center">
              <img
                src={currentItem.previewUrl}
                alt="Vista previa de producto"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="fs-product-name" className="text-sm font-semibold">
                  Nombre del producto *
                </Label>
                <Input
                  id="fs-product-name"
                  data-testid="first-session-name-input"
                  value={currentItem.name}
                  onChange={(e) => updateCurrent({ name: e.target.value, error: undefined })}
                  placeholder="Ej: Polo básico algodón"
                  className="h-12 text-base rounded-xl"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fs-product-price" className="text-sm font-semibold">
                  Precio (S/)
                </Label>
                <Input
                  id="fs-product-price"
                  data-testid="first-session-price-input"
                  type="text"
                  inputMode="decimal"
                  disabled={currentItem.isConsultOnly}
                  value={currentItem.price}
                  onChange={(e) => updateCurrent({ price: e.target.value, error: undefined })}
                  placeholder="Ej: 49.90"
                  className="h-12 text-base rounded-xl"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-foreground cursor-pointer select-none">
                <Checkbox
                  data-testid="first-session-consult-checkbox"
                  checked={currentItem.isConsultOnly}
                  onCheckedChange={(checked) =>
                    updateCurrent({
                      isConsultOnly: Boolean(checked),
                      price: checked ? "" : currentItem.price,
                      error: undefined,
                    })
                  }
                />
                <span>A consultar (no mostrar precio)</span>
              </label>

              {currentItem.error && (
                <div
                  role="alert"
                  data-testid="first-session-error"
                  className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs font-medium text-destructive"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{currentItem.error}</span>
                </div>
              )}
            </div>

            <div className="mt-auto space-y-2.5 pt-2">
              <Button
                type="button"
                data-testid="first-session-save-next"
                disabled={isSaving || !currentItem.name.trim()}
                onClick={handleSaveAndNext}
                className="w-full min-h-[52px] rounded-xl text-base font-bold gap-2 cursor-pointer"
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

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  data-testid="first-session-skip"
                  disabled={isSaving}
                  onClick={handleSkip}
                  className="min-h-[44px] rounded-xl text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>Saltar</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-testid="first-session-remove"
                  disabled={isSaving}
                  onClick={removeCurrentAndAdvance}
                  className="min-h-[44px] rounded-xl text-xs font-semibold gap-1.5 text-destructive hover:text-destructive cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Quitar</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Confirmación de salida con fotos pendientes (RF-73.7) */}
      <AlertDialog open={confirmExitOpen} onOpenChange={setConfirmExitOpen}>
        <AlertDialogContent className="z-[70]">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Salir sin terminar?</AlertDialogTitle>
            <AlertDialogDescription>
              Tienes {queue.length} {queue.length === 1 ? "foto pendiente" : "fotos pendientes"}.
              Lo que ya guardaste quedará publicado y las fotos sin nombre seguirán en tu galería.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir subiendo</AlertDialogCancel>
            <AlertDialogAction onClick={confirmExit}>Salir igual</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
