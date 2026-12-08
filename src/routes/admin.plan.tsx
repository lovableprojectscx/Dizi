import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Info,
  MessageCircle,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/store";
import { PLANS, type PlanId, daysUntilExpiry, formatDate } from "@/lib/types";
import { hasPaidActivePlan, useAppConfig } from "@/lib/access-state";
import { formatHeroPlanBadge } from "@/lib/panel-home";
import {
  INCLUDED_SETUP_HELP_TEXT,
  PAYMENT_INFO_TEXT,
  buildPlanActivationWhatsAppMessage,
  buildPlanRenewalWhatsAppMessage,
  buildPublicStoreUrl,
  buildReferralWhatsAppMessage,
  formatExpiringSoonHeadline,
  formatPlanExpiredDateSentence,
  formatPlanExpiresOnSentence,
  formatRemainingDaysLabel,
  getStoreProductUsage,
} from "@/lib/plan-panel-state";
import { DIZI_SUPPORT_PHONE, buildWaUrl } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { PanelHero } from "@/components/admin/PanelHero";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * @file admin.plan.tsx
 * @description Módulo de visualización y contratación de planes de suscripción (/admin/plan).
 * Rediseñado en F67 (RF-67.5) con PanelHero, conteo/límite compartido con Inicio,
 * textos claros sin duplicados, confirmación previa de pago por Yape/transferencia vía WhatsApp
 * y controles táctiles accesibles de ≥ 44 px.
 */

export const Route = createFileRoute("/admin/plan")({
  component: PlanPage,
});

const PLAN_ORDER: readonly PlanId[] = ["emprendedor", "pro", "ilimitado"];

interface SelectedPaymentAction {
  title: string;
  subtitle: string;
  whatsappUrl: string;
}

function PlanPage() {
  const id = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === id) ?? s.stores[0]);
  const [isAnnual, setIsAnnual] = useState(false);
  const [paymentDialogAction, setPaymentDialogAction] = useState<SelectedPaymentAction | null>(null);
  const appConfig = useAppConfig();

  if (!store) {
    return (
      <div
        data-testid="plan-loading-state"
        className="flex items-center justify-center h-[70vh]"
        role="status"
        aria-live="polite"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-[16px] text-muted-foreground font-medium">Cargando tu plan...</p>
        </div>
      </div>
    );
  }

  const usage = getStoreProductUsage(store, appConfig);
  const { accessState, isCancelled, showNoActivePlan, used, limit: effectiveProductLimit } = usage;

  const days = daysUntilExpiry(store);
  const isPaid = store.plan !== "semilla";
  const isExpiringSoon = days !== null && days >= 0 && days <= 7;
  const isExpired = days !== null && days < 0;
  const limaDateKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const expiresToday =
    days === 0 ||
    (days === 1 &&
      Boolean(store.planExpiresAt) &&
      limaDateKey(new Date(store.planExpiresAt!)) === limaDateKey(new Date()));

  const origin = typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const publicStoreUrl = buildPublicStoreUrl(store.slug, origin);
  const referralUrl = `${origin.replace(/\/+$/, "")}/register?ref=${store.slug}`;

  const heroBadge = showNoActivePlan
    ? "Sin plan activo"
    : formatHeroPlanBadge(store, accessState);

  const heroSubtitle = showNoActivePlan
    ? "Tu catálogo está en pausa. Elige un plan para volver a mostrar tus productos."
    : `Plan actual: ${PLANS[store.plan].name}. Administra tu suscripción y conoce los planes disponibles.`;

  const remainingDaysText = formatRemainingDaysLabel(days);
  const expiredDateSentence = formatPlanExpiredDateSentence(store.planExpiresAt);
  const expiresOnSentence = formatPlanExpiresOnSentence(store.planExpiresAt);

  const openRenewalDialog = () => {
    const message = buildPlanRenewalWhatsAppMessage({
      storeName: store.name,
      storeUrl: publicStoreUrl,
    });
    setPaymentDialogAction({
      title: "Renovar tu plan por WhatsApp",
      subtitle: `Tienda: ${store.name}`,
      whatsappUrl: buildWaUrl(DIZI_SUPPORT_PHONE, message),
    });
  };

  const openPlanDialog = (planId: PlanId, isLowerPlan: boolean) => {
    const planInfo = PLANS[planId];
    const displayPrice = isAnnual && planInfo.annualPrice > 0 ? planInfo.annualPrice : planInfo.price;
    const periodLabel = isAnnual ? "Anual" : "Mensual";
    const priceSuffix = isAnnual ? "/año" : "/mes";
    const message = buildPlanActivationWhatsAppMessage({
      planName: planInfo.name,
      isAnnual,
      storeName: store.name,
      storeUrl: publicStoreUrl,
      isLowerPlan,
    });
    setPaymentDialogAction({
      title: isLowerPlan
        ? `Cambiar al plan ${planInfo.name}`
        : `Activar plan ${planInfo.name}`,
      subtitle: `${periodLabel} · S/ ${displayPrice.toFixed(2)}${priceSuffix}`,
      whatsappUrl: buildWaUrl(DIZI_SUPPORT_PHONE, message),
    });
  };

  const copyReferralLink = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      toast.success("¡Enlace copiado al portapapeles!");
    } catch {
      const el = document.createElement("textarea");
      el.value = referralUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      toast.success("¡Enlace copiado!");
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-5xl w-full mx-auto px-2 sm:px-4 pb-10">
      {/* Cabecera unificada F54/F67 */}
      <PanelHero title="Mi Plan" subtitle={heroSubtitle} badge={heroBadge} />

      {/* ── Banners de estado de suscripción ── */}
      {showNoActivePlan && (
        <div
          data-testid="plan-paused-banner"
          className="rounded-2xl border border-destructive/40 bg-destructive/5 dark:bg-destructive/15 p-4 sm:p-5 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-2">
            <p className="font-semibold text-destructive text-sm">
              {isCancelled ? "Suscripción cancelada" : "Tu suscripción ha vencido"}
            </p>
            <p className="text-sm text-muted-foreground">
              {isCancelled
                ? `Tu suscripción fue cancelada. Tu catálogo está en pausa. Para reactivarlo desde S/ ${PLANS.emprendedor.price.toFixed(2)}, elige tu plan o escríbenos por WhatsApp.`
                : `${expiredDateSentence} Tu catálogo está en pausa. Para reactivarlo desde S/ ${PLANS.emprendedor.price.toFixed(2)}, elige tu plan o escríbenos por WhatsApp.`}
            </p>
            <Button
              type="button"
              variant="destructive"
              onClick={openRenewalDialog}
              aria-label="Renovar plan por WhatsApp"
              className="min-h-[44px] px-4 text-sm font-semibold gap-2"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Renovar por WhatsApp</span>
            </Button>
          </div>
        </div>
      )}

      {!showNoActivePlan && accessState === "gracia" && (
        <div
          data-testid="plan-grace-banner"
          className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 sm:p-5 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-2">
            <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">
              Tu plan venció, tienes 3 días de gracia
            </p>
            <p className="text-sm text-amber-950/80 dark:text-amber-100/80">
              {expiredDateSentence} Estás dentro de los 3 días de tolerancia antes de pausar tu catálogo. Para mantenerlo activo sin pausas desde S/ {PLANS.emprendedor.price.toFixed(2)}, renueva tu plan por WhatsApp.
            </p>
            <Button
              type="button"
              onClick={openRenewalDialog}
              aria-label="Renovar plan por WhatsApp"
              className="min-h-[44px] px-4 text-sm font-semibold gap-2 bg-amber-700 hover:bg-amber-800 text-white"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Renovar por WhatsApp</span>
            </Button>
          </div>
        </div>
      )}

      {!showNoActivePlan && accessState === "activa" && isPaid && isExpired && (
        <div
          data-testid="plan-expired-limited-banner"
          className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 sm:p-5 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-2">
            <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">
              Tu suscripción ha vencido
            </p>
            <p className="text-sm text-amber-950/80 dark:text-amber-100/80">
              {expiredDateSentence} Tu catálogo conserva tu diseño y muestra hasta 20 productos. Para mostrar todos tus productos desde S/ {PLANS.emprendedor.price.toFixed(2)}, renueva tu plan por WhatsApp.
            </p>
            <Button
              type="button"
              onClick={openRenewalDialog}
              aria-label="Renovar plan por WhatsApp"
              className="min-h-[44px] px-4 text-sm font-semibold gap-2 bg-amber-700 hover:bg-amber-800 text-white"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Renovar por WhatsApp</span>
            </Button>
          </div>
        </div>
      )}

      {isPaid && isExpiringSoon && !isExpired && !showNoActivePlan && (
        <div
          data-testid="plan-expiring-soon-banner"
          className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 sm:p-5 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-2">
            <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">
              {formatExpiringSoonHeadline(days, expiresToday)}
            </p>
            <p className="text-sm text-amber-950/80 dark:text-amber-100/80">
              {expiresOnSentence ? `${expiresOnSentence} ` : ""}Escríbenos por WhatsApp para renovar sin interrupciones.
            </p>
            <Button
              type="button"
              onClick={openRenewalDialog}
              aria-label="Renovar plan por WhatsApp"
              className="min-h-[44px] px-4 text-sm font-semibold gap-2 bg-amber-700 hover:bg-amber-800 text-white"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Renovar por WhatsApp</span>
            </Button>
          </div>
        </div>
      )}

      {isPaid &&
        !isExpired &&
        !isExpiringSoon &&
        !showNoActivePlan &&
        store.planExpiresAt &&
        (store.subscriptionStatus === "trial" ? (
          <div
            data-testid="plan-active-trial-banner"
            className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex items-center gap-3"
          >
            <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <div className="flex items-center gap-2 flex-wrap">
              <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium text-amber-900 dark:text-amber-100">
                Período de prueba activo hasta <strong>{formatDate(store.planExpiresAt)}</strong>
                {remainingDaysText && (
                  <span className="text-amber-700 dark:text-amber-300 font-normal">
                    {" "}({remainingDaysText})
                  </span>
                )}
              </span>
            </div>
          </div>
        ) : (
          <div
            data-testid="plan-active-paid-banner"
            className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex items-center gap-3"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <div className="flex items-center gap-2 flex-wrap">
              <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium text-emerald-900 dark:text-emerald-100">
                Plan activo hasta <strong>{formatDate(store.planExpiresAt)}</strong>
                {remainingDaysText && (
                  <span className="text-emerald-700 dark:text-emerald-300 font-normal">
                    {" "}({remainingDaysText})
                  </span>
                )}
              </span>
            </div>
          </div>
        ))}

      {/* ── Uso de productos (misma lógica pura que Inicio: solo visibles) ── */}
      <Card className="rounded-2xl border border-border/60 shadow-xs">
        <CardContent className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <div>
              <span className="font-semibold text-foreground">Uso de productos</span>
              <span className="block text-xs text-muted-foreground">
                Cuenta los productos visibles en tu catálogo
              </span>
            </div>
            <span
              className="font-bold text-base tabular-nums whitespace-nowrap shrink-0"
              data-testid="plan-product-usage"
            >
              {usage.planUsageLabel}
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-secondary overflow-hidden">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${usage.progressPercent}%` }}
            />
          </div>
        </CardContent>
      </Card>

      {/* ── Encabezado de planes + Toggle Mensual / Anual ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <div>
          <h2 className="text-lg font-bold text-foreground">Planes disponibles</h2>
          <p className="text-sm text-muted-foreground">
            Elige el plan que mejor se adapte a tu tienda
          </p>
        </div>
        <div
          className="inline-flex items-center gap-1 p-1 bg-muted rounded-full border self-start sm:self-auto"
          role="group"
          aria-label="Periodicidad del plan"
        >
          <button
            type="button"
            aria-pressed={!isAnnual}
            aria-label="Ver precios mensuales"
            onClick={() => setIsAnnual(false)}
            className={cn(
              "min-h-[44px] px-4 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer",
              !isAnnual
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Mensual
          </button>
          <button
            type="button"
            aria-pressed={isAnnual}
            aria-label="Ver precios anuales con 25% de descuento"
            onClick={() => setIsAnnual(true)}
            className={cn(
              "min-h-[44px] px-4 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer",
              isAnnual
                ? "bg-dizi-indigo text-dizi-cream shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span>Anual</span>
            <span
              className={cn(
                "text-[10px] px-1.5 py-0.5 rounded-full font-black uppercase tracking-wider",
                isAnnual
                  ? "bg-dizi-cream/20 text-dizi-cream"
                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
              )}
            >
              -25%
            </span>
          </button>
        </div>
      </div>

      {/* ── Explicación visible del pago antes de abrir WhatsApp ── */}
      <div
        data-testid="plan-payment-info"
        className="rounded-2xl border border-dizi-indigo/20 dark:border-dizi-indigo-light/30 bg-dizi-indigo/[0.04] dark:bg-dizi-indigo/20 px-4 py-3.5 flex items-start gap-3"
      >
        <Info className="h-5 w-5 text-dizi-indigo dark:text-dizi-cream shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-sm text-foreground leading-relaxed">{PAYMENT_INFO_TEXT}</p>
      </div>

      {/* ── Tarjetas de planes de pago ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {PLAN_ORDER.map((p, planIndex) => {
          const isPaidAndActive = hasPaidActivePlan(store, appConfig);
          const currentPlanIndex = isPaidAndActive ? PLAN_ORDER.indexOf(store.plan) : -1;
          const isCurrent = isPaidAndActive && store.plan === p;
          const isLowerPlan = isPaidAndActive && planIndex < currentPlanIndex;
          const planInfo = PLANS[p];
          const displayPrice =
            isAnnual && planInfo.annualPrice > 0 ? planInfo.annualPrice : planInfo.price;
          const periodLabel = isAnnual && planInfo.annualPrice > 0 ? "/año" : "/mes";

          return (
            <Card
              key={p}
              data-testid={`plan-card-${p}`}
              className={cn(
                "relative flex flex-col justify-between rounded-2xl border-border/60",
                isCurrent && "border-primary ring-2 ring-primary/30",
              )}
            >
              {isCurrent && (
                <span className="absolute -top-2.5 left-4 bg-dizi-indigo text-dizi-cream text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 z-10">
                  <Star className="h-3 w-3" aria-hidden="true" /> Plan Actual
                </span>
              )}
              <CardContent className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex flex-col">
                    <h3 className="text-base font-bold text-foreground">{planInfo.name}</h3>
                    <div className="flex items-baseline gap-1 mt-1">
                      <span className="text-2xl font-black tabular-nums">
                        S/ {displayPrice > 0 ? displayPrice.toFixed(2) : "0"}
                      </span>
                      <span className="text-xs text-muted-foreground uppercase font-bold">
                        {periodLabel}
                      </span>
                    </div>
                    {isAnnual && planInfo.annualPrice > 0 && (
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">
                        Equivalente a S/ {(planInfo.annualPrice / 12).toFixed(2)}/mes
                      </span>
                    )}
                  </div>

                  <ul className="space-y-2 text-sm pt-1">
                    {planInfo.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <Check
                          className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span className="leading-snug text-foreground">{feature}</span>
                      </li>
                    ))}
                    <li className="flex items-start gap-2">
                      <Check
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span className="leading-snug font-medium text-foreground">
                        {INCLUDED_SETUP_HELP_TEXT}
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="pt-2">
                  {isCurrent ? (
                    <div className="min-h-[44px] w-full flex items-center justify-center text-sm font-bold text-muted-foreground bg-muted/60 rounded-xl">
                      Plan Activo
                    </div>
                  ) : isLowerPlan ? (
                    <Button
                      type="button"
                      variant="outline"
                      data-testid={`plan-cta-${p}`}
                      aria-label={`Cambiar al plan ${planInfo.name} por WhatsApp`}
                      onClick={() => openPlanDialog(p, true)}
                      className="min-h-[44px] w-full rounded-xl text-sm font-semibold gap-2 cursor-pointer"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Cambiar a {planInfo.name}</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      data-testid={`plan-cta-${p}`}
                      aria-label={`Activar plan ${planInfo.name} por WhatsApp`}
                      onClick={() => openPlanDialog(p, false)}
                      className="min-h-[44px] w-full rounded-xl bg-primary hover:bg-primary/90 text-dizi-ink font-bold text-sm gap-2 shadow-sm cursor-pointer"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Activar por WhatsApp</span>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* ── Sección de Referidos / Recompensas ── */}
      <Card className="border border-primary/20 bg-primary/5 dark:bg-primary/10 overflow-hidden rounded-2xl">
        <CardContent className="p-5 sm:p-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-8 space-y-2.5">
              <div className="flex items-center gap-2">
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary text-xs shrink-0"
                  aria-hidden="true"
                >
                  🎉
                </span>
                <h3 className="font-extrabold text-base text-foreground">
                  Gana meses gratis recomendando Dizi
                </h3>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Por cada tienda que recomiendes y contrate un plan de pago,{" "}
                <strong className="text-foreground">ambos reciben 1 mes gratis</strong>.
              </p>
              <div className="pt-1 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                <div className="bg-background border rounded-xl px-3.5 min-h-[44px] flex items-center text-xs font-mono text-muted-foreground select-all truncate flex-1 min-w-0">
                  {referralUrl}
                </div>
                <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    aria-label="Copiar enlace de referidos"
                    className="min-h-[44px] text-sm font-semibold px-4 gap-2 cursor-pointer"
                    onClick={copyReferralLink}
                  >
                    <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Copiar enlace</span>
                  </Button>
                  <Button
                    type="button"
                    aria-label="Compartir enlace de referidos por WhatsApp"
                    className="min-h-[44px] text-sm font-bold px-4 gap-2 bg-dizi-indigo hover:bg-dizi-indigo/90 text-dizi-cream shadow-sm cursor-pointer"
                    onClick={() => {
                      const text = buildReferralWhatsAppMessage(referralUrl);
                      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
                    }}
                  >
                    <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Compartir por WhatsApp</span>
                  </Button>
                </div>
              </div>
            </div>
            <div className="hidden md:flex md:col-span-4 justify-center items-center">
              <div
                className="h-24 w-24 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary text-5xl select-none"
                aria-hidden="true"
              >
                🎁
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Diálogo de confirmación antes de abrir WhatsApp ── */}
      <Dialog
        open={Boolean(paymentDialogAction)}
        onOpenChange={(open) => {
          if (!open) setPaymentDialogAction(null);
        }}
      >
        <DialogContent data-testid="plan-payment-dialog" className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>{paymentDialogAction?.title}</DialogTitle>
            <DialogDescription>{paymentDialogAction?.subtitle}</DialogDescription>
          </DialogHeader>
          <div className="rounded-xl bg-muted/60 p-4 text-sm text-foreground leading-relaxed">
            {PAYMENT_INFO_TEXT}
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              aria-label="Cancelar"
              onClick={() => setPaymentDialogAction(null)}
              className="min-h-[44px] w-full sm:w-auto cursor-pointer"
            >
              Cancelar
            </Button>
            {paymentDialogAction && (
              <a
                href={paymentDialogAction.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                data-testid="plan-payment-confirm-wa"
                aria-label="Continuar a WhatsApp para activar tu plan"
                onClick={() => setPaymentDialogAction(null)}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary/90 px-4 text-sm font-bold text-dizi-ink shadow-sm transition-colors"
              >
                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Continuar a WhatsApp</span>
              </a>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
