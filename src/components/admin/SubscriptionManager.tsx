/**
 * @file SubscriptionManager.tsx
 * @description Gestor integral de planes, facturación y estados de suscripción para una tienda.
 * Soporta renovación con duración personalizada y precios especiales negociados,
 * ajuste manual de fecha de expiración, extensión de meses adicionales, activación de periodos de prueba,
 * cancelación controlada con registro de motivos, y suspensión/liberación de tiendas.
 */

import { useState, useEffect } from "react";
import { useApp } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { buildWaUrl } from "@/lib/whatsapp";
import { Badge } from "@/components/ui/badge";
import { useNavigate } from "@tanstack/react-router";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Calendar,
  RefreshCw,
  XCircle,
  PlusCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Power,
  Info,
  DollarSign,
  Trash2,
  MessageCircle,
  Gift,
  ShieldCheck,
  SlidersHorizontal,
  LogIn,
} from "lucide-react";
import type { Store, PlanId, SubscriptionStatus } from "@/lib/types";
import { PLANS, PLAN_DURATION_OPTIONS, daysUntilExpiry, formatDate } from "@/lib/types";
import { useAppConfig, getDaysInPause } from "@/lib/access-state";
import { isSemillaAssignable, formatDayBeforeSemillaFin } from "@/lib/semilla-notice";
import { cn } from "@/lib/utils";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function statusLabel(status: SubscriptionStatus | undefined): string {
  switch (status) {
    case "active":
      return "Activa";
    case "expired":
      return "Vencida";
    case "cancelled":
      return "Cancelada";
    case "trial":
      return "Prueba / Trial";
    default:
      return "Sin estado";
  }
}

function StatusBadge({ store }: { store: Store }) {
  const days = daysUntilExpiry(store);
  const isExpired = store.plan !== "semilla" && days !== null && days < 0;

  if (store.subscriptionStatus === "cancelled") {
    return (
      <Badge
        variant="outline"
        className="bg-red-50 text-red-700 border-red-200 text-[10px] font-bold"
      >
        Cancelada
      </Badge>
    );
  }
  if (isExpired) {
    return (
      <Badge
        variant="outline"
        className="bg-red-50 text-red-700 border-red-200 text-[10px] font-bold"
      >
        Vencida
      </Badge>
    );
  }
  if (store.subscriptionStatus === "trial") {
    return (
      <Badge
        variant="outline"
        className="bg-amber-50 text-amber-700 border-amber-200 text-[10px] font-bold"
      >
        Prueba
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-bold"
    >
      Activa
    </Badge>
  );
}

/**
 * Propiedades del componente de gestión de suscripciones.
 */
interface SubscriptionManagerProps {
  /** Tienda objetivo sobre la cual se aplicarán las acciones de suscripción */
  store: Store;
}

/**
 * Panel de control y operaciones para la suscripción de una tienda.
 */
export function SubscriptionManager({ store }: SubscriptionManagerProps) {
  const navigate = useNavigate();
  const appConfig = useAppConfig();
  const allowSemilla = isSemillaAssignable(appConfig);
  const setPlan = useApp((s) => s.setPlan);
  const cancelSubscription = useApp((s) => s.cancelSubscription);
  const extendSubscription = useApp((s) => s.extendSubscription);
  const setTrialPlan = useApp((s) => s.setTrialPlan);
  const toggleActive = useApp((s) => s.toggleStoreActive);
  const deleteStore = useApp((s) => s.deleteStore);
  const updateStore = useApp((s) => s.updateStore);
  const startImpersonation = useApp((s) => s.startImpersonation);

  // Modal: Renovar Contrato
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewPlan, setRenewPlan] = useState<PlanId>(store.plan);
  const [renewDuration, setRenewDuration] = useState(1);
  const [renewLoading, setRenewLoading] = useState(false);
  const [customPriceEnabled, setCustomPriceEnabled] = useState(false);
  const [customPriceVal, setCustomPriceVal] = useState("");

  // Modal: Cambiar Plan (Sin alterar fecha)
  const [changePlanOpen, setChangePlanOpen] = useState(false);
  const [changePlanPlan, setChangePlanPlan] = useState<PlanId>(store.plan);
  const [changePlanLoading, setChangePlanLoading] = useState(false);
  const [changeCustomPriceEnabled, setChangeCustomPriceEnabled] = useState(false);
  const [changeCustomPriceVal, setChangeCustomPriceVal] = useState("");

  // Modal: Ajustar Vencimiento Manual
  const [manualDateOpen, setManualDateOpen] = useState(false);
  const [manualDateVal, setManualDateVal] = useState("");
  const [manualDateLoading, setManualDateLoading] = useState(false);

  // Modal: Extender Contrato
  const [extendOpen, setExtendOpen] = useState(false);
  const [extendMonths, setExtendMonths] = useState(1);
  const [extendLoading, setExtendLoading] = useState(false);

  // Modal: Cancelar Suscripción
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);

  // Modal: Eliminar Tienda
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Modal: Pausar y Liberar URL
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseLoading, setPauseLoading] = useState(false);

  // Sandbox trial states
  const [trialLoading, setTrialLoading] = useState(false);
  const [selectedTrialPlan, setSelectedTrialPlan] = useState<PlanId | null>(null);

  // Sync custom price on renew modal
  useEffect(() => {
    if (renewOpen) {
      const isCustomPriceStored = store.customPrice !== undefined && store.customPrice !== null;
      setCustomPriceEnabled(isCustomPriceStored);
      setCustomPriceVal(store.customPrice?.toString() ?? PLANS[renewPlan].price.toString());
    }
  }, [renewOpen, renewPlan, store.customPrice]);

  // Sync custom price on change plan modal
  useEffect(() => {
    if (changePlanOpen) {
      const isCustomPriceStored = store.customPrice !== undefined && store.customPrice !== null;
      setChangeCustomPriceEnabled(isCustomPriceStored);
      setChangeCustomPriceVal(
        store.customPrice?.toString() ?? PLANS[changePlanPlan].price.toString(),
      );
    }
  }, [changePlanOpen, changePlanPlan, store.customPrice]);

  const days = daysUntilExpiry(store);
  const isPaid = store.plan !== "semilla";

  const handleQuickTrial = async (plan: PlanId) => {
    setTrialLoading(true);
    setSelectedTrialPlan(plan);
    try {
      await setTrialPlan(store.id, plan, 15);
    } finally {
      setTrialLoading(false);
      setSelectedTrialPlan(null);
    }
  };

  const handleRenew = async () => {
    setRenewLoading(true);
    try {
      await setPlan(
        store.id,
        renewPlan,
        renewDuration,
        customPriceEnabled && customPriceVal !== "" ? Number(customPriceVal) : undefined,
        false, // keepExpiration = false
      );
      setRenewOpen(false);
    } finally {
      setRenewLoading(false);
    }
  };

  const handleChangePlan = async () => {
    setChangePlanLoading(true);
    try {
      await setPlan(
        store.id,
        changePlanPlan,
        undefined,
        changeCustomPriceEnabled && changeCustomPriceVal !== ""
          ? Number(changeCustomPriceVal)
          : undefined,
        true, // keepExpiration = true
      );
      setChangePlanOpen(false);
    } finally {
      setChangePlanLoading(false);
    }
  };

  const handleManualDate = async () => {
    if (!manualDateVal) {
      toast.error("Por favor ingresa una fecha y hora válidas");
      return;
    }
    setManualDateLoading(true);
    try {
      const isoDate = new Date(manualDateVal).toISOString();
      await setPlan(
        store.id,
        store.plan,
        undefined,
        store.customPrice ?? undefined,
        false, // keepExpiration = false
        isoDate, // manualExpiration
      );
      setManualDateOpen(false);
    } finally {
      setManualDateLoading(false);
    }
  };

  const handleExtend = async () => {
    setExtendLoading(true);
    try {
      await extendSubscription(store.id, extendMonths);
      setExtendOpen(false);
    } finally {
      setExtendLoading(false);
    }
  };

  const handleCancel = async () => {
    setCancelLoading(true);
    try {
      await cancelSubscription(store.id, cancelReason || undefined);
      setCancelOpen(false);
      setCancelReason("");
    } finally {
      setCancelLoading(false);
    }
  };

  const handleDeleteStore = async () => {
    if (!deletePassword.trim()) {
      toast.error("Por favor, ingresa tu contraseña de Superadmin.");
      return;
    }
    setDeleteLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !user.email) {
        throw new Error("No se pudo identificar la sesión del Superadmin.");
      }

      const { error: authError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: deletePassword,
      });

      if (authError) {
        throw new Error("Contraseña incorrecta. Confirmación de seguridad fallida.");
      }

      await deleteStore(store.id);
      toast.success(`La tienda ${store.name} ha sido eliminada del sistema.`);
      setDeleteOpen(false);
      setDeletePassword("");
    } catch (err: any) {
      toast.error(err.message || "Error al eliminar la tienda.");
    } finally {
      setDeleteLoading(false);
    }
  };

  const handlePauseAndReleaseURL = async () => {
    setPauseLoading(true);
    try {
      let baseSlug = store.slug;
      baseSlug = baseSlug.replace(/(-inactivo-[a-z0-9]+)+$/i, "");
      baseSlug = baseSlug.replace(/-inactivo$/i, "");

      const suffix = Math.random().toString(36).slice(2, 6);
      const newSlug = `${baseSlug}-inactivo-${suffix}`;

      await updateStore(store.id, {
        active: false,
        slug: newSlug,
      });

      toast.success("Tienda pausada y URL liberada con éxito.");
      setPauseOpen(false);
    } catch (err: any) {
      toast.error(err.message || "Error al liberar la URL.");
    } finally {
      setPauseLoading(false);
    }
  };

  const handleSendWhatsAppAlert = () => {
    if (!store.phone) {
      toast.error("Esta tienda no tiene un teléfono registrado.");
      return;
    }

    const text = `Hola *${store.name}*, te saludamos de *Dizi*. 👋\n\nNotamos que tu catálogo digital no registra visitas ni actividad reciente y se encuentra actualmente en pausa comercial.\n\nDe acuerdo con nuestros Términos y Condiciones, los catálogos en pausa conservan su enlace por al menos 90 días. Pasado ese plazo sin actividad en la cuenta, podremos liberar el enlace */t/${store.slug}* para que otros comercios puedan utilizarlo.\n\nSi deseas mantener activo tu catálogo y conservar tu enlace, por favor responde a este mensaje o renueva tu plan ingresando a tu panel de administración. ¡Estamos para ayudarte! 🚀`;

    const url = buildWaUrl(store.phone, text);
    window.open(url, "_blank");
  };

  const handleImpersonate = () => {
    startImpersonation(store.id);
    toast.success("Modo soporte activado");
    navigate({ to: "/admin/dashboard" });
  };

  const [estiloAnteriorSaving, setEstiloAnteriorSaving] = useState(false);
  const [esInternaSaving, setEsInternaSaving] = useState(false);

  const handleToggleEstiloAnterior = async (nextVal: boolean) => {
    setEstiloAnteriorSaving(true);
    try {
      await updateStore(store.id, { estiloAnterior: nextVal });
      toast.success(
        nextVal
          ? `Estilo anterior activado para ${store.name}.`
          : `Estilo anterior desactivado para ${store.name}.`
      );
    } catch (err: any) {
      toast.error(err?.message || "Error al actualizar estilo anterior.");
    } finally {
      setEstiloAnteriorSaving(false);
    }
  };

  const handleToggleEsInterna = async (nextVal: boolean) => {
    setEsInternaSaving(true);
    try {
      await updateStore(store.id, { esInterna: nextVal });
      toast.success(
        nextVal
          ? `${store.name} marcada como tienda interna.`
          : `${store.name} desmarcada como tienda interna.`
      );
    } catch (err: any) {
      toast.error(err?.message || "Error al actualizar tienda interna.");
    } finally {
      setEsInternaSaving(false);
    }
  };

  return (
    <>
      <Tabs defaultValue="info" className="w-full">
        <TabsList className="grid w-full grid-cols-4 h-10 mb-5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg">
          <TabsTrigger value="info" className="text-xs font-bold py-1.5">
            Estado
          </TabsTrigger>
          <TabsTrigger value="planes" className="text-xs font-bold py-1.5">
            Planes
          </TabsTrigger>
          <TabsTrigger value="soporte" className="text-xs font-bold py-1.5">
            Soporte
          </TabsTrigger>
          <TabsTrigger
            value="danger"
            className="text-xs font-bold text-red-500 py-1.5 data-[state=active]:text-red-600 dark:data-[state=active]:text-red-400"
          >
            Peligro
          </TabsTrigger>
        </TabsList>

        {/* ── TAB 1: ESTADO Y DATOS ── */}
        <TabsContent value="info" className="space-y-4 pt-1 outline-none">
          {/* Card: Suscripción actual */}
          <div className="bg-white dark:bg-zinc-900/50 rounded-xl p-4 border border-zinc-200/80 dark:border-zinc-800/80 shadow-sm space-y-3.5">
            <div className="flex justify-between items-center">
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                Plan y Vencimiento
              </span>
              <StatusBadge store={store} />
            </div>

            <div>
              <h4 className="text-lg font-black text-foreground tracking-tight">
                Plan {PLANS[store.plan].name}
              </h4>
              {isPaid && store.customPrice !== undefined && store.customPrice !== null && (
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                  Precio personalizado: S/ {store.customPrice.toFixed(2)} / mes
                </p>
              )}
            </div>

            <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/50 space-y-2">
              {isPaid && store.planExpiresAt ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground font-semibold">
                  <Calendar className="w-4 h-4 text-primary shrink-0" />
                  {days !== null && days >= 0 ? (
                    <span>
                      Vence el <strong>{formatDate(store.planExpiresAt)}</strong> (
                      {days === 0 ? "hoy" : `en ${days} día${days !== 1 ? "s" : ""}`})
                    </span>
                  ) : (
                    <span className="text-red-600 dark:text-red-400">
                      Venció el <strong>{formatDate(store.planExpiresAt)}</strong>
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
                  <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span>Sin vencimiento</span>
                </div>
              )}
            </div>
          </div>

          {/* Card: Estilo anterior (RF-61.5 — solo Super Admin) */}
          <div className="bg-white dark:bg-zinc-900/50 rounded-xl p-4 border border-zinc-200/80 dark:border-zinc-800/80 shadow-sm flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
                Apariencia del catálogo
              </span>
              <p className="text-xs font-bold text-foreground">Estilo anterior</p>
              <p className="text-[11px] text-muted-foreground leading-snug">
                Conserva la portada y estilos anteriores a N3a (solo editable por Super Admin).
              </p>
            </div>
            <Switch
              data-testid="toggle-estilo-anterior"
              checked={Boolean(store.estiloAnterior)}
              disabled={estiloAnteriorSaving}
              onCheckedChange={handleToggleEstiloAnterior}
              aria-label="Estilo anterior"
            />
          </div>

          {/* Card: Tienda interna (RF-62.4 — solo Super Admin) */}
          <div className="bg-white dark:bg-zinc-900/50 rounded-xl p-4 border border-zinc-200/80 dark:border-zinc-800/80 shadow-sm flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
                Clasificación interna
              </span>
              <p className="text-xs font-bold text-foreground">Tienda interna</p>
              <p className="text-[11px] text-muted-foreground leading-snug">
                Demos o pruebas de Jack: nunca se pausa, no entra al 25 dic y se excluye de cifras Super.
              </p>
            </div>
            <Switch
              data-testid="toggle-es-interna"
              checked={Boolean(store.esInterna)}
              disabled={esInternaSaving}
              onCheckedChange={handleToggleEsInterna}
              aria-label="Tienda interna"
            />
          </div>

          {/* Card: Referidos e Info comercial */}
          {store.referredBy && (
            <div className="bg-white dark:bg-zinc-900/50 rounded-xl p-4 border border-zinc-200/80 dark:border-zinc-800/80 shadow-sm space-y-3">
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
                Referidos y Recompensas
              </span>

              <div className="space-y-1">
                <p className="text-xs text-purple-600 dark:text-purple-400 flex items-center gap-1.5 font-bold">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  Recomendado por: {store.referredBy}
                </p>
                <p className="text-[10px] text-muted-foreground pl-5 font-medium">
                  {store.referralRewarded ? (
                    <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Recompensa entregada
                    </span>
                  ) : (
                    <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-amber-500" /> Recompensa pendiente de pago
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Card: Cancelación activa */}
          {store.cancelledAt && (
            <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-4 space-y-2">
              <span className="text-[10px] uppercase font-bold tracking-wider text-red-600 dark:text-red-400 block">
                Suscripción Cancelada
              </span>
              <p className="text-xs text-red-700 dark:text-red-400 flex items-start gap-1.5">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Cancelada el {formatDate(store.cancelledAt)}
                  {store.cancelReason && (
                    <span className="block text-[10px] font-normal italic mt-1 text-muted-foreground">
                      Motivo: {store.cancelReason}
                    </span>
                  )}
                </span>
              </p>
            </div>
          )}

          {/* Switch/Toggle de Acceso Público */}
          <div className="bg-white dark:bg-zinc-900/50 rounded-xl p-4 border border-zinc-200/80 dark:border-zinc-800/80 shadow-sm flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <span className="text-xs font-bold block text-foreground">Acceso de Tienda</span>
              <span className="text-[10px] text-muted-foreground block leading-tight">
                {store.active
                  ? "Catálogo y administración visibles en la web."
                  : "Tienda suspendida para visitantes y admin."}
              </span>
            </div>
            <Button
              size="sm"
              variant={store.active ? "outline" : "destructive"}
              className="h-8.5 text-xs gap-1.5 font-bold shrink-0 shadow-sm"
              onClick={() => {
                const confirmMsg = store.active
                  ? "¿Estás seguro de suspender esta tienda? El catálogo público mostrará un error y el cliente no podrá acceder al administrador."
                  : "¿Deseas reactivar esta tienda?";
                if (confirm(confirmMsg)) {
                  toggleActive(store.id);
                }
              }}
            >
              <Power className="w-3.5 h-3.5" />
              {store.active ? "Suspender" : "Activar"}
            </Button>
          </div>
        </TabsContent>

        {/* ── TAB 2: SUSCRIPCIÓN Y PLANES ── */}
        <TabsContent value="planes" className="space-y-4 pt-1 outline-none">
          <div className="bg-white dark:bg-zinc-900/50 rounded-xl p-4 border border-zinc-200/80 dark:border-zinc-800/80 shadow-sm space-y-3">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
              Gestión de Contratos
            </span>

            <div className="flex flex-col gap-2">
              <Button
                size="sm"
                variant="default"
                className="w-full h-10 text-xs gap-2 font-bold justify-start px-4"
                onClick={() => {
                  setRenewPlan(store.plan);
                  setRenewDuration(store.planDurationMonths ?? 1);
                  setRenewOpen(true);
                }}
              >
                <RefreshCw className="w-4 h-4" />
                Renovar Contrato (Reiniciar Fecha)
              </Button>

              <Button
                size="sm"
                variant="outline"
                className="w-full h-10 text-xs gap-2 border-zinc-200 dark:border-zinc-800 bg-background text-foreground font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 justify-start px-4"
                onClick={() => {
                  setChangePlanPlan(store.plan);
                  setChangePlanOpen(true);
                }}
              >
                <SlidersHorizontal className="w-4 h-4 text-primary" />
                Cambiar Plan (Sin alterar fecha)
              </Button>

              {isPaid && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full h-10 text-xs gap-2 border-zinc-200 dark:border-zinc-800 bg-background text-foreground font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 justify-start px-4"
                  onClick={() => setExtendOpen(true)}
                >
                  <PlusCircle className="w-4 h-4 text-emerald-500" />
                  Extender Contrato (+ Meses)
                </Button>
              )}

              {isPaid && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full h-10 text-xs gap-2 border-zinc-200 dark:border-zinc-800 bg-background text-foreground font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 justify-start px-4"
                  onClick={() => {
                    setManualDateVal(
                      store.planExpiresAt ? store.planExpiresAt.substring(0, 16) : "",
                    );
                    setManualDateOpen(true);
                  }}
                >
                  <Calendar className="w-4 h-4 text-blue-500" />
                  Ajustar Vencimiento Manual
                </Button>
              )}
            </div>
          </div>

          {/* Trials rápidos */}
          <div className="bg-white dark:bg-zinc-900/50 rounded-xl p-4 border border-zinc-200/80 dark:border-zinc-800/80 shadow-sm space-y-3">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
              Periodos de Prueba (Sandbox)
            </span>
            <p className="text-[10px] text-muted-foreground leading-tight">
              Permite habilitar de manera inmediata una prueba trial de 15 días sobre un plan
              comercial.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-9 text-xs gap-1.5 border-blue-200 bg-blue-50/50 hover:bg-blue-100 hover:text-blue-900 dark:bg-blue-950/20 dark:border-blue-800/40 dark:text-blue-300 text-blue-700 font-semibold"
                onClick={() => handleQuickTrial("emprendedor")}
                disabled={trialLoading}
              >
                <Clock className="w-3.5 h-3.5 text-blue-500" />
                {trialLoading && selectedTrialPlan === "emprendedor"
                  ? "Asignando..."
                  : "Trial Emprendedor"}
              </Button>

              <Button
                size="sm"
                variant="outline"
                className="h-9 text-xs gap-1.5 border-amber-200 bg-amber-50/50 hover:bg-amber-100 hover:text-amber-900 dark:bg-amber-950/20 dark:border-amber-800/40 dark:text-amber-300 text-amber-700 font-semibold"
                onClick={() => handleQuickTrial("pro")}
                disabled={trialLoading}
              >
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                {trialLoading && selectedTrialPlan === "pro" ? "Asignando..." : "Trial Pro"}
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* ── TAB 3: SOPORTE Y HERRAMIENTAS ── */}
        <TabsContent value="soporte" className="space-y-4 pt-1 outline-none">
          <div className="bg-white dark:bg-zinc-900/50 rounded-xl p-4 border border-zinc-200/80 dark:border-zinc-800/80 shadow-sm space-y-3">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground block">
              Herramientas de Asistencia
            </span>

            <div className="flex flex-col gap-2">
              <Button
                size="sm"
                variant="outline"
                className="w-full h-10 text-xs gap-2 border-zinc-200 dark:border-zinc-800 bg-background text-foreground font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 justify-start px-4"
                onClick={handleImpersonate}
              >
                <LogIn className="w-4 h-4 text-primary shrink-0" />
                Acceder como la tienda (Impersonar)
              </Button>

              <Button
                size="sm"
                variant="outline"
                className="w-full h-10 text-xs gap-2 border-zinc-200 dark:border-zinc-800 bg-background text-foreground font-bold hover:bg-zinc-50 dark:hover:bg-zinc-800 justify-start px-4"
                onClick={handleSendWhatsAppAlert}
              >
                <MessageCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                Notificar Inactividad por WhatsApp
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* ── TAB 4: ZONA DE PELIGRO ── */}
        <TabsContent value="danger" className="space-y-4 pt-1 outline-none">
          <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-4 space-y-4">
            <div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-red-600 dark:text-red-400 block">
                Acciones Críticas
              </span>
              <p className="text-[10px] text-red-600/80 mt-0.5 leading-tight">
                Acciones administrativas de alto riesgo. Preste atención antes de confirmar.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {store.subscriptionStatus !== "cancelled" && isPaid && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full h-10 text-xs gap-2 text-red-600 border-red-200 bg-background hover:bg-red-50 dark:hover:bg-red-950/20 justify-start px-4 font-bold"
                  onClick={() => setCancelOpen(true)}
                >
                  <XCircle className="w-4 h-4 shrink-0" />
                  Cancelar Suscripción Activa
                </Button>
              )}

              {store.active ? (
                (() => {
                  const daysInPause = getDaysInPause(store, appConfig);
                  const isEligible = daysInPause >= 90;
                  return (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!isEligible}
                      className={cn(
                        "w-full h-10 text-xs gap-2 border-amber-200 bg-background text-amber-700 hover:bg-amber-100/50 justify-start px-4 font-bold",
                        !isEligible && "opacity-60 cursor-not-allowed text-muted-foreground border-zinc-200"
                      )}
                      onClick={() => setPauseOpen(true)}
                      title={!isEligible ? `Requiere al menos 90 días en pausa (actual: ${daysInPause}d)` : undefined}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                      Liberar URL / Pausar Tienda {daysInPause > 0 ? `(${daysInPause}d en pausa)` : "(0d en pausa)"}
                    </Button>
                  );
                })()
              ) : (
                <div className="inline-flex items-center gap-1.5 text-xs text-amber-600 bg-amber-500/5 px-3 py-2 rounded-lg border border-amber-500/10 font-bold dark:text-amber-400">
                  <CheckCircle2 className="w-4 h-4 text-amber-500" />
                  Tienda Pausada y URL Liberada
                </div>
              )}

              <Button
                size="sm"
                variant="destructive"
                className="w-full h-10 text-xs gap-2 font-bold justify-start px-4"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                Eliminar Tienda Permanentemente
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* ── Modal: Renovar Contrato (Bloque A) ── */}
      <Dialog open={renewOpen} onOpenChange={setRenewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Renovar Contrato</DialogTitle>
            <DialogDescription>
              Establece un nuevo período de suscripción activa desde hoy para{" "}
              <strong>{store.name}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Plan</label>
              <select
                value={renewPlan}
                onChange={(e) => setRenewPlan(e.target.value as PlanId)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary font-medium"
              >
                {allowSemilla && (
                  <option value="semilla">
                    {PLANS.semilla.name} {appConfig.semillaFin ? `(hasta el ${formatDayBeforeSemillaFin(appConfig)})` : "(Gratis)"}
                  </option>
                )}
                <option value="emprendedor">{PLANS.emprendedor.name} (S/ {PLANS.emprendedor.price.toFixed(2)}/mes)</option>
                <option value="pro">{PLANS.pro.name} (S/ {PLANS.pro.price.toFixed(2)}/mes)</option>
                <option value="ilimitado">{PLANS.ilimitado.name} (S/ {PLANS.ilimitado.price.toFixed(2)}/mes)</option>
              </select>
            </div>

            {renewPlan !== "semilla" && (
              <>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Duración</label>
                  <div className="grid grid-cols-2 gap-2">
                    {PLAN_DURATION_OPTIONS.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        onClick={() => setRenewDuration(o.value)}
                        className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-all text-left ${
                          renewDuration === o.value
                            ? "border-primary bg-primary/5 ring-1 ring-primary"
                            : "border-input hover:border-primary/50"
                        }`}
                      >
                        <div>{o.label}</div>
                        <div className="text-xs text-muted-foreground font-normal">
                          Vence:{" "}
                          {(() => {
                            const d = new Date();
                            d.setMonth(d.getMonth() + o.value);
                            return formatDate(d.toISOString());
                          })()}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="h-px bg-zinc-100 dark:bg-zinc-800 my-2" />

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="renew-custom-price-checkbox"
                      checked={customPriceEnabled}
                      onChange={(e) => {
                        setCustomPriceEnabled(e.target.checked);
                      }}
                      className="rounded border-input text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                    />
                    <label
                      htmlFor="renew-custom-price-checkbox"
                      className="text-sm font-semibold select-none cursor-pointer"
                    >
                      Tarifa Especial de Cobro (S/)
                    </label>
                  </div>

                  {customPriceEnabled && (
                    <div className="space-y-1.5 pl-6">
                      <label className="text-xs text-muted-foreground">Monto mensual (S/)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={customPriceVal}
                        onChange={(e) => setCustomPriceVal(e.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-bold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                        placeholder="0.00"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Esta tarifa reemplazará los cálculos de renovación estándar para este
                        comercio.
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}

            {renewPlan !== "semilla" && (
              <div className="rounded-lg bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Precio total estimado:</span> S/{" "}
                {(
                  (customPriceEnabled && customPriceVal !== ""
                    ? Number(customPriceVal)
                    : PLANS[renewPlan].price) * renewDuration
                ).toFixed(2)}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRenewOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleRenew} disabled={renewLoading}>
              {renewLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  Guardando...
                </span>
              ) : (
                "Confirmar Renovación"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal: Cambiar Plan (Sin alterar fecha) (Bloque A) ── */}
      <Dialog open={changePlanOpen} onOpenChange={setChangePlanOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cambiar Plan (Sin alterar fecha)</DialogTitle>
            <DialogDescription>
              Modifica la categoría del plan actual para <strong>{store.name}</strong> sin alterar
              su fecha de vencimiento.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Nuevo Plan</label>
              <select
                value={changePlanPlan}
                onChange={(e) => setChangePlanPlan(e.target.value as PlanId)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary font-medium"
              >
                {allowSemilla && (
                  <option value="semilla">
                    {PLANS.semilla.name} {appConfig.semillaFin ? `(hasta el ${formatDayBeforeSemillaFin(appConfig)})` : "(Gratis)"}
                  </option>
                )}
                <option value="emprendedor">{PLANS.emprendedor.name} (S/ {PLANS.emprendedor.price.toFixed(2)}/mes)</option>
                <option value="pro">{PLANS.pro.name} (S/ {PLANS.pro.price.toFixed(2)}/mes)</option>
                <option value="ilimitado">{PLANS.ilimitado.name} (S/ {PLANS.ilimitado.price.toFixed(2)}/mes)</option>
              </select>
            </div>

            {changePlanPlan !== "semilla" && (
              <>
                <div className="bg-zinc-50 dark:bg-zinc-950/20 border rounded-lg p-3 text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground mb-1">
                    Fecha de vencimiento conservada:
                  </p>
                  <p>
                    {store.planExpiresAt
                      ? formatDate(store.planExpiresAt)
                      : "Sin fecha límite establecida"}
                  </p>
                </div>

                <div className="h-px bg-zinc-100 dark:bg-zinc-800 my-2" />

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="change-custom-price-checkbox"
                      checked={changeCustomPriceEnabled}
                      onChange={(e) => {
                        setChangeCustomPriceEnabled(e.target.checked);
                      }}
                      className="rounded border-input text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                    />
                    <label
                      htmlFor="change-custom-price-checkbox"
                      className="text-sm font-semibold select-none cursor-pointer"
                    >
                      Tarifa Especial de Cobro (S/)
                    </label>
                  </div>

                  {changeCustomPriceEnabled && (
                    <div className="space-y-1.5 pl-6">
                      <label className="text-xs text-muted-foreground">Monto mensual (S/)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={changeCustomPriceVal}
                        onChange={(e) => setChangeCustomPriceVal(e.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-bold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                        placeholder="0.00"
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setChangePlanOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleChangePlan} disabled={changePlanLoading}>
              {changePlanLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  Guardando...
                </span>
              ) : (
                "Confirmar Cambio"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal: Ajustar Vencimiento Manual (Bloque A) ── */}
      <Dialog open={manualDateOpen} onOpenChange={setManualDateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ajustar Vencimiento Manual</DialogTitle>
            <DialogDescription>
              Establece una fecha y hora exacta de vencimiento para la tienda{" "}
              <strong>{store.name}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Fecha y Hora de Expiración</label>
              <input
                type="datetime-local"
                value={manualDateVal}
                onChange={(e) => setManualDateVal(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary font-medium"
              />
            </div>
            {store.planExpiresAt && (
              <p className="text-[10px] text-muted-foreground">
                Vencimiento actual: {formatDate(store.planExpiresAt)}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setManualDateOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleManualDate} disabled={manualDateLoading}>
              {manualDateLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  Guardando...
                </span>
              ) : (
                "Actualizar Fecha"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal: Extender Contrato (Bloque A) ── */}
      <Dialog open={extendOpen} onOpenChange={setExtendOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Extender Contrato</DialogTitle>
            <DialogDescription>
              Suma meses adicionales al vencimiento actual de <strong>{store.name}</strong>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <label className="text-sm font-medium">Meses a agregar</label>
            <div className="grid grid-cols-2 gap-2">
              {PLAN_DURATION_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setExtendMonths(o.value)}
                  className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-all text-left ${
                    extendMonths === o.value
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "border-input hover:border-primary/50"
                  }`}
                >
                  <div>+ {o.label}</div>
                  <div className="text-xs text-muted-foreground font-normal">
                    Nueva fecha:{" "}
                    {(() => {
                      const base =
                        store.planExpiresAt && new Date(store.planExpiresAt) > new Date()
                          ? new Date(store.planExpiresAt)
                          : new Date();
                      base.setMonth(base.getMonth() + o.value);
                      return formatDate(base.toISOString());
                    })()}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setExtendOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleExtend} disabled={extendLoading}>
              {extendLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  Extendiendo...
                </span>
              ) : (
                "Extender Plan"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal: Cancelar Suscripción (Bloque B) ── */}
      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar suscripción</AlertDialogTitle>
            <AlertDialogDescription>
              La suscripción de la tienda <strong>{store.name}</strong> quedará cancelada de forma
              inmediata y su catálogo pasará a pausa. Esta acción puede revertirse renovando el plan.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="py-2">
            <label className="text-sm font-medium">Motivo (opcional)</label>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ej: Solicitud del cliente, falta de pago..."
              className="mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
            />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancel}
              disabled={cancelLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelLoading ? "Cancelando..." : "Sí, cancelar suscripción"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Modal: Eliminar Tienda (Danger Zone) ── */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-red-600 flex items-center gap-1.5 font-bold">
              <Trash2 className="w-5 h-5" />
              Eliminar Tienda Permanentemente
            </DialogTitle>
            <DialogDescription>
              Esta acción es <strong>irreversible</strong> y eliminará la tienda{" "}
              <strong>{store.name}</strong> de forma definitiva, incluyendo todos sus productos,
              categorías y configuraciones, liberando el enlace <code>/t/{store.slug}</code>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground">
              Por motivos de seguridad extrema, ingresa tu contraseña de Superadmin.
            </p>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Contraseña de Superadmin</label>
              <input
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Ingresa tu contraseña"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary font-medium"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeleteOpen(false);
                setDeletePassword("");
              }}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleDeleteStore}
              disabled={deleteLoading || !deletePassword}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 font-bold text-xs h-9 px-4"
            >
              {deleteLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  Eliminando...
                </span>
              ) : (
                "Eliminar Permanentemente"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal: Liberar URL / Pausar tienda (Danger Zone) ── */}
      <Dialog open={pauseOpen} onOpenChange={setPauseOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-amber-600 flex items-center gap-1.5 font-bold">
              <AlertTriangle className="w-5 h-5" />
              Liberar URL y Pausar Tienda
            </DialogTitle>
            <DialogDescription>
              Esta acción suspenderá temporalmente el acceso a la tienda{" "}
              <strong>{store.name}</strong> y cambiará su enlace de <code>/t/{store.slug}</code> a
              uno inactivo, liberando el nombre original de forma inmediata para otros comercios.
            </DialogDescription>
          </DialogHeader>

          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200/50 rounded-lg p-3 text-xs text-amber-800 dark:text-amber-300 space-y-1">
            <p className="font-bold">¿Qué sucede con los datos del comercio?</p>
            <p>
              Los productos, categorías, imágenes y configuraciones NO se eliminarán. Permanecerán
              guardados de forma segura. Si el cliente regresa, podrás reactivar su cuenta y
              asignarle un nuevo enlace.
            </p>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPauseOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handlePauseAndReleaseURL}
              disabled={pauseLoading}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs h-9 px-4"
            >
              {pauseLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  Procesando...
                </span>
              ) : (
                "Sí, Liberar Enlace"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
