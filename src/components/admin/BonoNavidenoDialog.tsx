/**
 * @file BonoNavidenoDialog.tsx
 * @description Popup promocional "Bono navideño" (F69) en el panel de administración.
 * Muestra el flyer optimizado 4:5, botón "Activar por WhatsApp" y cierre accesible.
 * Máximo 1 vez al día por tienda (fecha Lima en localStorage); se apaga solo tras el 24 dic 23:59 Lima.
 */

import { useState } from "react";
import { MessageCircle, X } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { AppConfigState } from "@/lib/access-state";
import type { Store } from "@/lib/types";
import {
  BONO_NAVIDENO_IMAGE_ALT,
  BONO_NAVIDENO_IMAGE_HEIGHT,
  BONO_NAVIDENO_IMAGE_SRC,
  BONO_NAVIDENO_IMAGE_WIDTH,
  buildBonoNavidenoWhatsAppUrl,
  getLimaDateKey,
  hasSeenBonoNavidenoToday,
  markBonoNavidenoSeenToday,
  shouldShowBonoNavideno,
} from "@/lib/bono-navideno";

export interface BonoNavidenoDialogProps {
  store: Store | undefined;
  config: AppConfigState;
  impersonating: boolean;
  /** Bloquea la apertura cuando hay un aviso de mayor prioridad activo (reloj, sesión o SemillaNoticeDialog). */
  blockedByHigherPriority?: boolean;
  now?: Date;
}

export function BonoNavidenoDialog({
  store,
  config,
  impersonating,
  blockedByHigherPriority = false,
  now,
}: BonoNavidenoDialogProps) {
  const [dismissedToken, setDismissedToken] = useState<string | null>(null);

  const currentNow = now ?? new Date();
  const todayKey = getLimaDateKey(currentNow);
  const storeToken = store?.id && todayKey ? `${store.id}_${todayKey}` : null;

  const eligible = shouldShowBonoNavideno(store, config, {
    impersonating,
    now: currentNow,
  });

  const alreadySeen =
    Boolean(storeToken && dismissedToken === storeToken) ||
    hasSeenBonoNavidenoToday(store?.id, currentNow);

  const isOpen =
    eligible &&
    !blockedByHigherPriority &&
    Boolean(store?.id) &&
    Boolean(storeToken) &&
    !alreadySeen;

  const handleDismiss = () => {
    if (!store?.id || !storeToken) return;
    markBonoNavidenoSeenToday(store.id, currentNow);
    setDismissedToken(storeToken);
  };

  if (!isOpen || !store) {
    return null;
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const whatsappUrl = buildBonoNavidenoWhatsAppUrl(store, origin);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          handleDismiss();
        }
      }}
    >
      <DialogContent
        data-testid="bono-navideno-dialog"
        className="w-[calc(100vw-1.5rem)] max-w-[390px] sm:max-w-[420px] max-h-[92dvh] overflow-y-auto rounded-2xl p-0 border border-white/15 bg-[#1a1835] text-white shadow-2xl gap-0 [&>button:last-child]:hidden"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Bono navideño: 50% en tu primer mes</DialogTitle>
          <DialogDescription>
            Aprovecha el 50% de descuento en tu primer mes en planes Emprendedor, Pro o Ilimitado. Válido hasta el 24 de diciembre de 2026.
          </DialogDescription>
        </DialogHeader>

        <div className="relative bg-[#1a1835]">
          <DialogClose
            type="button"
            onClick={handleDismiss}
            aria-label="Cerrar aviso"
            data-testid="bono-navideno-close"
            className="absolute right-2.5 top-2.5 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#1a1835]/85 text-white border border-white/25 shadow-md backdrop-blur-sm transition-colors hover:bg-[#2a2754] focus:outline-none focus:ring-2 focus:ring-white/70 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </DialogClose>

          <div
            data-testid="bono-navideno-image-frame"
            className="w-full aspect-[4/5] max-h-[66dvh] bg-[#1a1835] flex items-center justify-center overflow-hidden"
          >
            <img
              src={BONO_NAVIDENO_IMAGE_SRC}
              alt={BONO_NAVIDENO_IMAGE_ALT}
              width={BONO_NAVIDENO_IMAGE_WIDTH}
              height={BONO_NAVIDENO_IMAGE_HEIGHT}
              decoding="async"
              fetchPriority="high"
              data-testid="bono-navideno-image"
              className="block w-full h-full object-contain select-none"
            />
          </div>
        </div>

        <div className="px-4 pt-3 pb-4 bg-[#1a1835] border-t border-white/10 flex flex-col gap-2">
          <Button
            asChild
            data-testid="bono-navideno-whatsapp"
            className="h-11 min-h-[44px] w-full rounded-xl bg-[#ff5a36] hover:bg-[#e84c29] text-white font-bold text-sm shadow-lg"
          >
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleDismiss}
            >
              <MessageCircle className="h-4 w-4 mr-2 shrink-0" aria-hidden="true" />
              Activar por WhatsApp
            </a>
          </Button>
          <Button
            type="button"
            variant="ghost"
            data-testid="bono-navideno-dismiss"
            onClick={handleDismiss}
            className="h-10 min-h-[44px] w-full rounded-xl text-white/80 hover:text-white hover:bg-white/10 font-medium text-xs"
          >
            Ahora no
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
