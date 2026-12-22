import React, { useMemo, useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { BrandCover } from "@/components/public/BrandCover";
import { buildPreviewStore } from "@/lib/register-preview";
import { DIZI_SUPPORT_PHONE, buildWaUrl } from "@/lib/whatsapp";
import { PLANS, type PlanId } from "@/lib/types";
import { toast } from "sonner";

export interface CelebrationSlideProps {
  storeName: string;
  slug: string;
  requestedPlan: PlanId | null;
  isPreviewTestMode: boolean;
  niche?: string;
  phone?: string;
  countryCode?: string;
  countryIso?: string;
  invitePlan?: PlanId | null;
  inviteDurationText?: string;
  onGoToFirstProduct: () => void;
  onGoToSingleProduct?: () => void;
  onGoToAdmin?: () => void;
}

/**
 * Pantalla 6 (RF-73.16 y RF-73.17a): Última pantalla del registro simple y clara.
 * - "¡{tienda} ya está creada!"
 * - Portada de marca real (`BrandCover`) sin fotos falsas ni "0 productos todavía"
 * - "Falta un paso: sube tus productos. Con una foto basta para empezar."
 * - Dos botones visibles sin deslizar a 360×800: "Subir mis productos" (coral) y "Administrar mi tienda"
 * - Link en texto chico con botón copiar (NO abre la tienda vacía, NO registra premio)
 * - Con `?plan=` o invitación: una sola línea fiel a lo que recibe
 * - "¿Necesitas ayuda? Escríbenos"
 */
export function CelebrationSlide({
  storeName,
  slug,
  requestedPlan,
  isPreviewTestMode,
  niche = "general",
  phone = "",
  countryCode = "51",
  countryIso = "PE",
  invitePlan = null,
  inviteDurationText = "",
  onGoToFirstProduct,
  onGoToAdmin,
}: CelebrationSlideProps) {
  const [copied, setCopied] = useState(false);

  const previewStore = useMemo(
    () =>
      buildPreviewStore({
        storeName,
        niche,
        phone,
        countryCode,
        countryIso,
        slug,
      }),
    [storeName, niche, phone, countryCode, countryIso, slug],
  );

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const publicUrl = `${origin}/t/${slug}`;
  const displayHost =
    typeof window !== "undefined" && window.location.host
      ? window.location.host
      : "dizi.idenza.site";
  const canonicalDisplayUrl = `${displayHost}/t/${slug}`;

  // RF-73.17(a): copiar link NO abre la tienda ni registra compartir ni premio
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      toast.success("Link copiado");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("No se pudo copiar automáticamente");
    }
  };

  const cleanName = storeName.trim() || "Tu negocio";
  const helpWaUrl = buildWaUrl(
    DIZI_SUPPORT_PHONE,
    `Hola, acabo de crear mi tienda ${cleanName} (${slug}) y necesito ayuda para empezar.`,
  );

  return (
    <div
      data-testid="register-celebration-slide"
      className="w-full space-y-4 py-1"
    >
      <div className="space-y-2">
        {isPreviewTestMode && (
          <div
            data-testid="celebration-preview-notice"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#312E81] px-3 py-1 text-[12px] font-semibold text-[#FAF7F2]"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Modo prueba: no se crea ninguna cuenta</span>
          </div>
        )}

        <h1 className="font-heading font-bold text-[26px] lg:text-[32px] leading-[1.15] tracking-tight text-[#312E81] break-words">
          ¡{cleanName} ya está creada!
        </h1>

        <p className="text-[15px] text-[#1E1B4B]/85 leading-snug">
          Falta un paso: sube tus productos. Con una foto basta para empezar.
        </p>
      </div>

      {/* Portada real de la tienda (sin fotos falsas ni "0 productos") */}
      <div
        data-testid="celebration-honest-store-card"
        className="rounded-2xl overflow-hidden border border-[#312E81]/15 bg-white"
      >
        <BrandCover
          store={previewStore}
          model={previewStore.model}
          isDark={Boolean(previewStore.isDark)}
          className="!m-0 rounded-none border-0 shadow-none"
        />
      </div>

      {/* Acciones principales visibles sin deslizar a 360×800 */}
      <div className="space-y-2.5 pt-0.5">
        <button
          type="button"
          data-testid="celebration-choose-5-photos-btn"
          onClick={onGoToFirstProduct}
          className="w-full min-h-[52px] rounded-2xl bg-[#FF5C39] hover:bg-[#ff4b24] active:scale-[0.99] text-[#1E1B4B] text-[16px] font-bold flex items-center justify-center shadow-sm transition-all motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
        >
          Subir mis productos
        </button>

        {onGoToAdmin && (
          <button
            type="button"
            data-testid="celebration-go-admin-btn"
            onClick={onGoToAdmin}
            className="w-full min-h-[48px] rounded-2xl border-2 border-[#312E81]/25 bg-white hover:bg-[#312E81]/5 text-[15px] font-semibold text-[#312E81] flex items-center justify-center transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
          >
            Administrar mi tienda
          </button>
        )}
      </div>

      {/* RF-73.17(a): link en texto chico con copiar, NO abre la tienda */}
      <button
        type="button"
        data-testid="celebration-store-link"
        onClick={handleCopy}
        className="w-full rounded-xl bg-white/80 border border-[#312E81]/15 px-3 py-2 text-[13px] text-[#1E1B4B] flex items-center justify-between gap-2 text-left hover:bg-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
      >
        <span className="min-w-0 break-all leading-snug">
          <span className="font-medium text-[#312E81]/75">Tu link: </span>
          <span className="font-semibold text-[#312E81]">{canonicalDisplayUrl}</span>
        </span>
        <span className="shrink-0 inline-flex items-center gap-1 text-[#312E81] font-semibold">
          {copied ? (
            <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          ) : (
            <Copy className="w-4 h-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {/* Una sola línea si llegó con invitación o ?plan= */}
      {invitePlan ? (
        <p
          data-testid="celebration-invite-line"
          className="text-[12px] font-medium text-[#312E81]/85 text-center"
        >
          Invitación: Plan {PLANS[invitePlan]?.name || invitePlan}
          {inviteDurationText ? ` · ${inviteDurationText}` : ""}
        </p>
      ) : requestedPlan && requestedPlan !== "semilla" ? (
        <p
          data-testid="celebration-plan-line"
          className="text-[12px] font-medium text-[#312E81]/85 text-center"
        >
          Empiezas con 7 días gratis. Después, {PLANS[requestedPlan]?.name || requestedPlan} a S/{" "}
          {PLANS[requestedPlan]?.price.toFixed(2)} al mes.
        </p>
      ) : null}

      {/* Ayuda */}
      <p className="text-center text-[13px] text-[#312E81]/80 pt-1">
        ¿Necesitas ayuda?{" "}
        <a
          href={helpWaUrl}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-[#312E81] underline underline-offset-2"
        >
          Escríbenos
        </a>
      </p>
    </div>
  );
}
