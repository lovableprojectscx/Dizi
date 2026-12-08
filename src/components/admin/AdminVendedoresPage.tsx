import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useApp } from "@/lib/store";
import { getEffectivePlan, getMaxSellers, type Seller } from "@/lib/types";
import { canToggleSeller, normalizeMainSellerName } from "@/lib/sellers";
import {
  formatSellersHeroBadge,
  isExtraSellerOnlyActive,
  isMainSellerOnlyActive,
  ONLY_ACTIVE_SELLER_NOTE,
  validateSellerForm,
} from "@/lib/sellers-panel-state";
import { formatPhoneDisplay } from "@/lib/phone";
import { PanelHero } from "@/components/admin/PanelHero";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PhoneInput } from "@/components/PhoneInput";
import { toast } from "sonner";
import { classifySaveError } from "@/lib/save-errors";
import {
  Users,
  Plus,
  Pencil,
  Trash2,
  Sparkles,
  Phone,
  ShieldAlert,
  Store as StoreIcon,
  Loader2,
  AlertCircle,
  Settings,
} from "lucide-react";

/**
 * @file AdminVendedoresPage.tsx
 * @description Gestión de Vendedores y WhatsApp Múltiple (/admin/vendedores - F39b / F67 Parte 2).
 * Guardado inmediato por toque para cambios de turno diarios, con bloqueo anti doble-toque por fila,
 * validación estricta de celular con `PhoneInput` + `validatePhone` y `PanelHero` estándar F54/F67.
 */

export function AdminVendedoresPage() {
  const storeId = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === storeId) ?? s.stores[0]);
  const updateStore = useApp((s) => s.updateStore);

  // Bloqueo anti doble-toque por fila ("main" o seller.id)
  const [savingRows, setSavingRows] = useState<Record<string, boolean>>({});

  // Modal: editar nombre del vendedor principal
  const [editingMainName, setEditingMainName] = useState(false);
  const [mainNameInput, setMainNameInput] = useState("");
  const [mainNameError, setMainNameError] = useState<string | null>(null);

  // Modal: crear o editar vendedor extra
  const [sellerModalOpen, setSellerModalOpen] = useState(false);
  const [sellerModalMode, setSellerModalMode] = useState<"create" | "edit">("create");
  const [targetSellerId, setTargetSellerId] = useState<string | null>(null);
  const [sellerNameInput, setSellerNameInput] = useState("");
  const [sellerPhoneInput, setSellerPhoneInput] = useState("");
  const [sellerIsoInput, setSellerIsoInput] = useState("PE");
  const [sellerNameError, setSellerNameError] = useState<string | null>(null);
  const [sellerPhoneError, setSellerPhoneError] = useState<string | null>(null);
  const [submittingModal, setSubmittingModal] = useState(false);

  // Modal: confirmación de borrado con bloqueo anti doble-toque
  const [deletingSeller, setDeletingSeller] = useState<Seller | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  if (!store) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="vendedores-loading-state"
        className="max-w-4xl w-full mx-auto px-2 sm:px-4 py-12 flex flex-col items-center justify-center gap-3 text-muted-foreground"
      >
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <p className="text-sm font-medium">Cargando vendedores...</p>
      </div>
    );
  }

  const effectivePlan = getEffectivePlan(store);
  const maxTotalSellers = getMaxSellers(store);
  const isProOrUnlimited = effectivePlan === "pro" || effectivePlan === "ilimitado";
  const maxExtraSellers = Math.max(0, maxTotalSellers - 1);

  const sellersList = store.sellers || [];
  const isMainActive = store.mainSellerActive !== false;
  const activeExtraCount = sellersList.filter((s) => s.active && s.phone).length;
  const totalActiveCount = (isMainActive ? 1 : 0) + activeExtraCount;

  const mainOnlyActive = isMainSellerOnlyActive(store);
  const isMainSaving = Boolean(savingRows["main"]);

  const setRowSaving = (key: string, busy: boolean) => {
    setSavingRows((prev) => {
      if (busy) return { ...prev, [key]: true };
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  // ── TOGGLE VENDEDOR PRINCIPAL (1 toque, con bloqueo anti doble-toque) ──
  const handleToggleMain = async (checked: boolean) => {
    if (isMainSaving) return;

    const check = canToggleSeller(store, "main", checked);
    if (!check.ok) {
      toast.error(check.error || ONLY_ACTIVE_SELLER_NOTE);
      return;
    }

    setRowSaving("main", true);
    try {
      await updateStore(store.id, { mainSellerActive: checked });
      toast.success(
        checked
          ? "Vendedor principal activado para WhatsApp"
          : "Vendedor principal desactivado de WhatsApp",
      );
    } catch (err: unknown) {
      toast.error(classifySaveError(err, { context: "store" }).message);
    } finally {
      setRowSaving("main", false);
    }
  };

  // ── GUARDAR NOMBRE VENDEDOR PRINCIPAL ──
  const handleSaveMainName = async () => {
    if (submittingModal) return;

    const trimmed = mainNameInput.trim();
    if (trimmed.length > 40) {
      setMainNameError("El nombre no puede superar los 40 caracteres.");
      return;
    }
    setMainNameError(null);

    const valueToSave = normalizeMainSellerName(mainNameInput);
    setSubmittingModal(true);
    try {
      await updateStore(store.id, { mainSellerName: valueToSave });
      toast.success("Nombre del vendedor principal guardado");
      setEditingMainName(false);
    } catch (err: unknown) {
      toast.error(classifySaveError(err, { context: "store" }).message);
    } finally {
      setSubmittingModal(false);
    }
  };

  // ── TOGGLE VENDEDOR EXTRA (1 toque, con bloqueo anti doble-toque) ──
  const handleToggleExtra = async (sellerId: string, currentActive: boolean) => {
    if (savingRows[sellerId]) return;

    const target = sellersList.find((s) => s.id === sellerId);
    if (!target) return;

    const nextState = !currentActive;
    const check = canToggleSeller(store, sellerId, nextState);
    if (!check.ok) {
      toast.error(check.error || ONLY_ACTIVE_SELLER_NOTE);
      return;
    }

    const updated = sellersList.map((s) => (s.id === sellerId ? { ...s, active: nextState } : s));
    setRowSaving(sellerId, true);
    try {
      await updateStore(store.id, { sellers: updated });
      toast.success(
        nextState
          ? `Vendedor "${target.name}" activado`
          : `Vendedor "${target.name}" desactivado`,
      );
    } catch (err: unknown) {
      toast.error(classifySaveError(err, { context: "store" }).message);
    } finally {
      setRowSaving(sellerId, false);
    }
  };

  // ── ABRIR MODAL CREAR VENDEDOR ──
  const openCreateModal = () => {
    if (!isProOrUnlimited) {
      toast.info("Disponible en planes Pro e Ilimitado");
      return;
    }
    if (sellersList.length >= maxExtraSellers) {
      toast.error(`Has alcanzado el límite de ${maxExtraSellers} vendedores extra para tu plan.`);
      return;
    }
    setSellerModalMode("create");
    setTargetSellerId(null);
    setSellerNameInput("");
    setSellerPhoneInput("");
    setSellerIsoInput(store.countryIso || "PE");
    setSellerNameError(null);
    setSellerPhoneError(null);
    setSellerModalOpen(true);
  };

  // ── ABRIR MODAL EDITAR VENDEDOR ──
  const openEditModal = (seller: Seller) => {
    setSellerModalMode("edit");
    setTargetSellerId(seller.id);
    setSellerNameInput(seller.name);
    setSellerPhoneInput(seller.phone);
    setSellerIsoInput(seller.countryIso || store.countryIso || "PE");
    setSellerNameError(null);
    setSellerPhoneError(null);
    setSellerModalOpen(true);
  };

  // ── GUARDAR VENDEDOR (Crear / Editar) con validación estricta inline ──
  const handleSaveSellerModal = async () => {
    if (submittingModal) return;

    const validation = validateSellerForm({
      name: sellerNameInput,
      phone: sellerPhoneInput,
      countryIso: sellerIsoInput,
    });

    setSellerNameError(validation.errors.name ?? null);
    setSellerPhoneError(validation.errors.phone ?? null);

    if (!validation.ok || !validation.normalized) {
      return;
    }

    const { name: validName, phone: validPhone, countryIso: validIso } = validation.normalized;

    setSubmittingModal(true);
    try {
      let updated: Seller[];
      if (sellerModalMode === "create") {
        const newSeller: Seller = {
          id: `seller_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          name: validName,
          phone: validPhone,
          countryIso: validIso,
          active: totalActiveCount < maxTotalSellers,
        };
        updated = [...sellersList, newSeller];
      } else {
        updated = sellersList.map((s) =>
          s.id === targetSellerId
            ? { ...s, name: validName, phone: validPhone, countryIso: validIso }
            : s,
        );
      }

      await updateStore(store.id, { sellers: updated });
      toast.success(
        sellerModalMode === "create" ? "Vendedor agregado" : "Vendedor actualizado",
      );
      setSellerModalOpen(false);
    } catch (err: unknown) {
      toast.error(classifySaveError(err, { context: "store" }).message);
    } finally {
      setSubmittingModal(false);
    }
  };

  // ── CONFIRMAR BORRADO (con bloqueo anti doble-toque) ──
  const handleConfirmDelete = async () => {
    if (!deletingSeller || deletingBusy) return;
    const sellerId = deletingSeller.id;
    const sellerName = deletingSeller.name;

    if (deletingSeller.active) {
      const remainingActive =
        (isMainActive ? 1 : 0) +
        sellersList.filter((s) => s.id !== sellerId && s.active && Boolean(s.phone)).length;
      if (remainingActive < 1) {
        toast.error(ONLY_ACTIVE_SELLER_NOTE);
        setDeletingSeller(null);
        return;
      }
    }

    const updated = sellersList.filter((s) => s.id !== sellerId);
    setDeletingBusy(true);
    setRowSaving(sellerId, true);
    try {
      await updateStore(store.id, { sellers: updated });
      toast.success(`Vendedor "${sellerName}" eliminado`);
      setDeletingSeller(null);
    } catch (err: unknown) {
      toast.error(classifySaveError(err, { context: "store" }).message);
    } finally {
      setDeletingBusy(false);
      setRowSaving(sellerId, false);
    }
  };

  const heroBadge = formatSellersHeroBadge(isProOrUnlimited, totalActiveCount, maxTotalSellers);

  const heroAction = isProOrUnlimited ? (
    <Button
      type="button"
      onClick={openCreateModal}
      disabled={sellersList.length >= maxExtraSellers}
      data-testid="add-seller-btn"
      className="min-h-[44px] w-full sm:w-auto gap-2 font-bold text-sm bg-primary hover:bg-primary/90 text-dizi-ink shadow-sm cursor-pointer disabled:opacity-60"
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      <span>
        Agregar vendedor ({sellersList.length}/{maxExtraSellers})
      </span>
    </Button>
  ) : (
    <Button
      asChild
      className="min-h-[44px] w-full sm:w-auto gap-2 font-bold text-sm bg-primary hover:bg-primary/90 text-dizi-ink shadow-sm"
    >
      <Link to="/admin/plan">
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        <span>Ampliar a Pro</span>
      </Link>
    </Button>
  );

  return (
    <div className="space-y-6 max-w-4xl w-full mx-auto px-2 sm:px-4 pb-24 lg:pb-12">
      {/* ── CABECERA ESTÁNDAR F54/F67 ── */}
      <PanelHero
        title="Vendedores"
        subtitle="Controla qué números de WhatsApp reciben los mensajes de tus clientes. Activa o desactiva con un toque a los vendedores que atienden hoy."
        badge={heroBadge}
        action={heroAction}
      />

      {/* ── BANNER PRO GATE (Semilla / Emprendedor) ── */}
      {!isProOrUnlimited && (
        <Card className="border-amber-300/60 dark:border-amber-900/60 bg-gradient-to-r from-amber-50 to-amber-100/40 dark:from-amber-950/20 dark:to-amber-900/10 shadow-xs rounded-2xl overflow-hidden">
          <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  ¿Atiendes pedidos con más vendedores?
                </h2>
                <p className="text-xs text-amber-800/90 dark:text-amber-300/80 leading-relaxed max-w-xl">
                  Con el plan <strong>Catálogo Pro</strong> o <strong>Ilimitado</strong> puedes
                  registrar varios números de WhatsApp, cambiar turnos cada día y dejar que tus
                  clientes elijan con quién conversar.
                </p>
              </div>
            </div>
            <Button
              asChild
              variant="outline"
              className="min-h-[44px] font-bold text-xs border-amber-400/70 bg-background/80 hover:bg-amber-100/60 dark:hover:bg-amber-950/40 text-amber-900 dark:text-amber-200 w-full sm:w-auto shrink-0"
            >
              <Link to="/admin/plan">Ver planes</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ── TARJETA: VENDEDOR PRINCIPAL ── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <StoreIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Vendedor principal</span>
          </h2>
          <span className="text-[11px] text-muted-foreground">
            {isMainActive ? "Activo en WhatsApp" : "Inactivo en WhatsApp"}
          </span>
        </div>

        <Card
          data-testid="main-seller-card"
          aria-busy={isMainSaving}
          className={`border transition-all rounded-2xl shadow-xs overflow-hidden ${
            isMainActive ? "border-primary/40 bg-card" : "border-border/60 bg-muted/20 opacity-80"
          } ${isMainSaving ? "opacity-75" : ""}`}
        >
          <CardContent className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {/* Datos del vendedor principal */}
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base sm:text-lg font-bold text-foreground truncate">
                    {store.mainSellerName?.trim() || store.name}
                  </span>
                  <Badge className="bg-primary/10 text-primary border-primary/20 text-[10px] font-bold">
                    Número de la tienda
                  </Badge>
                  {store.mainSellerName?.trim() && (
                    <span className="text-xs text-muted-foreground">
                      (Tienda: {store.name})
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-mono text-muted-foreground">
                    <Phone className="h-3.5 w-3.5 opacity-70 shrink-0" aria-hidden="true" />
                    <span data-testid="main-seller-phone">
                      {formatPhoneDisplay(store.phone, store.countryIso || "PE")}
                    </span>
                  </div>
                  <Link
                    to="/admin/configuracion"
                    data-testid="change-main-phone-link"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline min-h-[44px] py-2"
                  >
                    <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cambiar en Configuración</span>
                  </Link>
                </div>

                <p className="text-xs text-muted-foreground">
                  Es el número principal de tu tienda. Se usa en el catálogo PDF y en avisos del
                  sistema.
                </p>
              </div>

              {/* Controles: Editar nombre + Interruptor */}
              <div className="flex flex-col items-stretch sm:items-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/40 shrink-0">
                <div className="flex items-center justify-between sm:justify-end gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setMainNameInput(store.mainSellerName || "");
                      setMainNameError(null);
                      setEditingMainName(true);
                    }}
                    disabled={isMainSaving}
                    aria-label="Editar nombre del vendedor principal"
                    className="min-h-[44px] px-3.5 text-xs font-semibold gap-1.5 cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    <span>Editar nombre</span>
                  </Button>

                  <div className="flex items-center gap-2.5 bg-muted/40 px-3.5 min-h-[44px] rounded-xl border border-border/50">
                    <Label
                      htmlFor="toggle-main-seller"
                      className={`text-xs font-bold text-foreground select-none flex items-center gap-1.5 ${
                        isMainSaving || mainOnlyActive ? "cursor-not-allowed opacity-75" : "cursor-pointer"
                      }`}
                    >
                      {isMainSaving ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                          <span>Guardando...</span>
                        </>
                      ) : isMainActive ? (
                        "Atiende hoy"
                      ) : (
                        "Descansa"
                      )}
                    </Label>
                    <Switch
                      id="toggle-main-seller"
                      checked={isMainActive}
                      disabled={isMainSaving || mainOnlyActive}
                      onCheckedChange={handleToggleMain}
                      aria-label="Activar o desactivar vendedor principal"
                      className="data-[state=checked]:bg-emerald-600 scale-110 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                {mainOnlyActive && (
                  <p
                    data-testid="main-seller-only-active-note"
                    className="text-[11px] text-muted-foreground sm:text-right"
                  >
                    {ONLY_ACTIVE_SELLER_NOTE}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── TARJETAS: OTROS VENDEDORES ── */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Otros vendedores ({sellersList.length})</span>
          </h2>
        </div>

        {sellersList.length === 0 ? (
          <Card className="border border-dashed border-border/70 rounded-2xl bg-muted/10">
            <CardContent className="p-8 text-center space-y-3">
              <div className="h-12 w-12 rounded-2xl bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto">
                <Users className="h-6 w-6 opacity-60" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  No hay otros vendedores registrados
                </p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  {isProOrUnlimited
                    ? "Agrega más vendedores para repartir los chats de WhatsApp entre varios números."
                    : "Amplía tu plan para repartir los pedidos de WhatsApp entre varios vendedores."}
                </p>
              </div>
              {isProOrUnlimited && (
                <Button
                  type="button"
                  onClick={openCreateModal}
                  variant="outline"
                  className="gap-2 text-xs font-bold min-h-[44px] mt-2 cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Agregar primer vendedor</span>
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3">
            {sellersList.map((seller, index) => {
              const isRowSaving = Boolean(savingRows[seller.id]);
              const extraOnlyActive = isExtraSellerOnlyActive(store, seller.id);

              return (
                <Card
                  key={seller.id}
                  data-testid={`admin-seller-card-${seller.id}`}
                  aria-busy={isRowSaving}
                  className={`border transition-all rounded-2xl shadow-xs overflow-hidden ${
                    seller.active
                      ? "border-emerald-300/50 dark:border-emerald-900/50 bg-card"
                      : "border-border/60 bg-muted/20 opacity-80"
                  } ${isRowSaving ? "opacity-75" : ""}`}
                >
                  <CardContent className="p-5 sm:p-6 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      {/* Datos del vendedor */}
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-foreground truncate">
                            {seller.name}
                          </span>
                          <Badge
                            variant="outline"
                            className="text-[10px] font-semibold text-muted-foreground"
                          >
                            Vendedor #{index + 1}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-mono text-muted-foreground">
                          <Phone className="h-3.5 w-3.5 opacity-70 shrink-0" aria-hidden="true" />
                          <span data-testid={`seller-phone-${seller.id}`}>
                            {formatPhoneDisplay(
                              seller.phone,
                              seller.countryIso || store.countryIso || "PE",
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Acciones: botones 44 px + interruptor */}
                      <div className="flex flex-col items-stretch sm:items-end gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/40 shrink-0">
                        <div className="flex items-center justify-between sm:justify-end gap-3">
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              disabled={isRowSaving}
                              onClick={() => openEditModal(seller)}
                              className="h-11 w-11 text-muted-foreground hover:text-foreground cursor-pointer"
                              aria-label={`Editar vendedor ${seller.name}`}
                              title={`Editar vendedor ${seller.name}`}
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              disabled={isRowSaving}
                              onClick={() => setDeletingSeller(seller)}
                              className="h-11 w-11 text-destructive border-destructive/30 hover:bg-destructive/10 cursor-pointer"
                              aria-label={`Eliminar vendedor ${seller.name}`}
                              title={`Eliminar vendedor ${seller.name}`}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </div>

                          <div className="flex items-center gap-2.5 bg-muted/40 px-3.5 min-h-[44px] rounded-xl border border-border/50">
                            <Label
                              htmlFor={`toggle-seller-${seller.id}`}
                              className={`text-xs font-bold text-foreground select-none flex items-center gap-1.5 ${
                                isRowSaving || extraOnlyActive
                                  ? "cursor-not-allowed opacity-75"
                                  : "cursor-pointer"
                              }`}
                            >
                              {isRowSaving ? (
                                <>
                                  <Loader2
                                    className="h-3.5 w-3.5 animate-spin text-primary"
                                    aria-hidden="true"
                                  />
                                  <span>Guardando...</span>
                                </>
                              ) : seller.active ? (
                                "Atiende hoy"
                              ) : (
                                "Descansa"
                              )}
                            </Label>
                            <Switch
                              id={`toggle-seller-${seller.id}`}
                              checked={seller.active}
                              disabled={isRowSaving || extraOnlyActive}
                              onCheckedChange={() => handleToggleExtra(seller.id, seller.active)}
                              aria-label={`Activar o desactivar a ${seller.name}`}
                              className="data-[state=checked]:bg-emerald-600 scale-110 cursor-pointer disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>

                        {extraOnlyActive && (
                          <p className="text-[11px] text-muted-foreground sm:text-right">
                            {ONLY_ACTIVE_SELLER_NOTE}
                          </p>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* ── DIALOG: EDITAR NOMBRE PRINCIPAL ── */}
      <Dialog
        open={editingMainName}
        onOpenChange={(open) => {
          if (!submittingModal) setEditingMainName(open);
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Nombre del vendedor principal
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Este nombre aparecerá en el selector de vendedores y en el saludo inicial de WhatsApp.
              Si lo dejas vacío, se usará el nombre de tu tienda ({store.name}).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="main-seller-input" className="text-xs font-bold text-foreground">
              Nombre del vendedor o tienda
            </Label>
            <Input
              id="main-seller-input"
              value={mainNameInput}
              onChange={(e) => {
                setMainNameInput(e.target.value.slice(0, 40));
                if (mainNameError) setMainNameError(null);
              }}
              placeholder={store.name}
              maxLength={40}
              className="min-h-[44px] text-base sm:text-sm"
              autoFocus
            />
            {mainNameError && (
              <p role="alert" className="text-xs font-medium text-destructive flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{mainNameError}</span>
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">
              Máximo 40 caracteres. Deja en blanco para usar &ldquo;{store.name}&rdquo;.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingMainName(false)}
              disabled={submittingModal}
              className="min-h-[44px]"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveMainName}
              disabled={submittingModal}
              className="min-h-[44px] font-bold bg-primary hover:bg-primary/90 text-dizi-ink"
            >
              {submittingModal && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── DIALOG: CREAR O EDITAR VENDEDOR EXTRA ── */}
      <Dialog
        open={sellerModalOpen}
        onOpenChange={(open) => {
          if (!submittingModal) setSellerModalOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {sellerModalMode === "create" ? "Agregar nuevo vendedor" : "Editar vendedor"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Ingresa el nombre del vendedor y su celular de WhatsApp con código de país.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="seller-name-input" className="text-xs font-bold text-foreground">
                Nombre del vendedor
              </Label>
              <Input
                id="seller-name-input"
                value={sellerNameInput}
                onChange={(e) => {
                  setSellerNameInput(e.target.value.slice(0, 40));
                  if (sellerNameError) setSellerNameError(null);
                }}
                placeholder="Ej: Dianis, Lucho, Ventas..."
                maxLength={40}
                aria-invalid={Boolean(sellerNameError)}
                className={`min-h-[44px] text-base sm:text-sm ${
                  sellerNameError ? "border-destructive focus-visible:ring-destructive" : ""
                }`}
                autoFocus
              />
              {sellerNameError && (
                <p
                  role="alert"
                  data-testid="seller-name-error"
                  className="text-xs font-medium text-destructive flex items-center gap-1.5"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{sellerNameError}</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="seller-phone-input" className="text-xs font-bold text-foreground">
                Número de WhatsApp
              </Label>
              <PhoneInput
                id="seller-phone-input"
                value={sellerPhoneInput}
                countryIso={sellerIsoInput}
                showValidationMessage={!sellerPhoneError}
                onChange={({ digits, countryIso }) => {
                  setSellerPhoneInput(digits);
                  setSellerIsoInput(countryIso);
                  if (sellerPhoneError) setSellerPhoneError(null);
                }}
              />
              {sellerPhoneError && (
                <p
                  role="alert"
                  data-testid="seller-phone-error"
                  className="text-xs font-medium text-destructive flex items-center gap-1.5"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{sellerPhoneError}</span>
                </p>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSellerModalOpen(false)}
              disabled={submittingModal}
              className="min-h-[44px]"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveSellerModal}
              disabled={submittingModal}
              data-testid="seller-modal-submit-btn"
              className="min-h-[44px] font-bold bg-primary hover:bg-primary/90 text-dizi-ink"
            >
              {submittingModal && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {sellerModalMode === "create" ? "Agregar vendedor" : "Guardar cambios"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── DIALOG: CONFIRMAR ELIMINACIÓN ── */}
      <Dialog
        open={!!deletingSeller}
        onOpenChange={(open) => {
          if (!open && !deletingBusy) setDeletingSeller(null);
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              <span>Eliminar vendedor</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground pt-1">
              ¿Estás segura de que deseas eliminar a <strong>{deletingSeller?.name}</strong>? Este
              número ya no aparecerá como opción en tu catálogo ni en los enlaces de WhatsApp.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:gap-2 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeletingSeller(null)}
              disabled={deletingBusy}
              className="min-h-[44px]"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deletingBusy}
              data-testid="confirm-delete-seller-btn"
              className="min-h-[44px] font-bold"
            >
              {deletingBusy ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Eliminando...
                </>
              ) : (
                "Eliminar"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
