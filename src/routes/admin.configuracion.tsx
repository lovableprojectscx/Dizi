import { createFileRoute, Link } from "@tanstack/react-router";
import { useApp, invalidateStorePublicCache } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { getEffectivePlan, getMaxSellers, planAllowsOrderLink } from "@/lib/types";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { classifySaveError } from "@/lib/save-errors";
import {
  ImageIcon,
  Phone,
  Store,
  Link2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ClipboardList,
  Copy,
  Check,
  Globe,
  Sliders,
  Users,
  ChevronRight,
  Upload,
  X,
} from "lucide-react";
import { convertImageToWebP } from "@/lib/image-utils";
import { PhoneInput } from "@/components/PhoneInput";
import { validatePhone, toWhatsAppDigits } from "@/lib/phone";
import { validateLibroReclamacionesConfig } from "@/lib/libro-reclamaciones";
import { PanelHero } from "@/components/admin/PanelHero";
import { MobileSaveBar } from "@/components/admin/MobileSaveBar";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { sanitizeSlugInput } from "@/lib/slug";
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
import {
  extractConfigFormSnapshot,
  serializeConfigSnapshot,
  isConfigStateDirty,
  getConfigBlockingIssue,
  formatStoreLinkPrefix,
  type ConfigFormSnapshot,
  type SlugCheckStatus,
} from "@/lib/config-panel-state";

/**
 * @file admin.configuracion.tsx
 * @description Módulo de configuración general del comercio (/admin/configuracion) — rediseño F67 Parte 1.
 * Permite gestionar:
 * - Enlace de tu tienda con verificación de disponibilidad en tiempo real.
 * - Nombre comercial, WhatsApp de pedidos y logo del negocio.
 * - Opciones del catálogo (filtro de precios, firma DIZI, link de pedido, Libro de Reclamaciones).
 * - Acceso a gestión de vendedores.
 */

export const Route = createFileRoute("/admin/configuracion")({
  component: ConfigPage,
});

function ConfigPage() {
  const id = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === id) ?? s.stores[0]);
  const update = useApp((s) => s.updateStore);

  const slugCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [syncedBaseline, setSyncedBaseline] = useState<ConfigFormSnapshot | null>(() =>
    store ? extractConfigFormSnapshot(store) : null,
  );
  const [loadedStoreId, setLoadedStoreId] = useState<string | null>(store?.id ?? null);

  /* Basic fields */
  const [name, setName] = useState(store?.name || "");
  const [phone, setPhone] = useState(store?.phone || "");
  const [countryIso, setCountryIso] = useState(store?.countryIso || "PE");
  const [countryCode, setCountryCode] = useState(store?.countryCode || "51");
  const [isPhoneValid, setIsPhoneValid] = useState(() =>
    validatePhone(store?.countryIso || "PE", store?.phone || "").ok,
  );
  const [logo, setLogo] = useState(store?.logo ?? "");
  const [slug, setSlug] = useState(store?.slug || "");
  const [slugStatus, setSlugStatus] = useState<SlugCheckStatus>("idle");
  const [confirmSlugOpen, setConfirmSlugOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [priceFilter, setPriceFilter] = useState(store?.priceFilterEnabled ?? false);
  const [libroActivo, setLibroActivo] = useState(store?.libroReclamacionesActivo ?? false);
  const [empresaRuc, setEmpresaRuc] = useState(store?.empresaRuc ?? "");
  const [empresaRazonSocial, setEmpresaRazonSocial] = useState(store?.empresaRazonSocial ?? "");
  const [empresaDireccion, setEmpresaDireccion] = useState(store?.empresaDireccion ?? "");
  const [libroValidationShown, setLibroValidationShown] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [showDiziBranding, setShowDiziBranding] = useState(
    store?.showDiziBranding ?? (store ? getEffectivePlan(store) === "semilla" : false),
  );
  const [orderLinkEnabled, setOrderLinkEnabled] = useState(store?.orderLinkEnabled ?? false);

  const [copiedCatalog, setCopiedCatalog] = useState(false);
  const [copiedBio, setCopiedBio] = useState(false);

  const currentSnapshot: ConfigFormSnapshot = useMemo(
    () => ({
      name,
      phone,
      countryIso,
      countryCode,
      logo,
      slug,
      priceFilterEnabled: priceFilter,
      libroReclamacionesActivo: libroActivo,
      empresaRuc,
      empresaRazonSocial,
      empresaDireccion,
      showDiziBranding,
      orderLinkEnabled,
    }),
    [
      name,
      phone,
      countryIso,
      countryCode,
      logo,
      slug,
      priceFilter,
      libroActivo,
      empresaRuc,
      empresaRazonSocial,
      empresaDireccion,
      showDiziBranding,
      orderLinkEnabled,
    ],
  );

  const isDirty = useMemo(
    () => isConfigStateDirty(currentSnapshot, syncedBaseline),
    [currentSnapshot, syncedBaseline],
  );

  const { unsavedDialog } = useUnsavedChangesGuard({
    isDirty: isDirty && !saving,
  });

  /* Limpieza del temporizador de verificación de enlace al desmontar */
  useEffect(() => {
    return () => {
      if (slugCheckTimerRef.current) {
        clearTimeout(slugCheckTimerRef.current);
        slugCheckTimerRef.current = null;
      }
    };
  }, []);

  /* Carga inicial, cambio de tienda y resincronización SWR mientras no haya cambios locales */
  useEffect(() => {
    if (!store) return;
    const incoming = extractConfigFormSnapshot(store);
    const storeChanged = loadedStoreId !== store.id;
    const incomingChanged =
      !syncedBaseline ||
      serializeConfigSnapshot(incoming) !== serializeConfigSnapshot(syncedBaseline);

    if (storeChanged || (!isDirty && !saving && incomingChanged)) {
      setName(incoming.name);
      setPhone(incoming.phone);
      setCountryIso(incoming.countryIso);
      setCountryCode(incoming.countryCode);
      setIsPhoneValid(validatePhone(incoming.countryIso, incoming.phone).ok);
      setLogo(incoming.logo);
      setSlug(incoming.slug);
      setSlugStatus("idle");
      setPriceFilter(incoming.priceFilterEnabled);
      setLibroActivo(incoming.libroReclamacionesActivo);
      setEmpresaRuc(incoming.empresaRuc);
      setEmpresaRazonSocial(incoming.empresaRazonSocial);
      setEmpresaDireccion(incoming.empresaDireccion);
      setShowDiziBranding(incoming.showDiziBranding);
      setOrderLinkEnabled(incoming.orderLinkEnabled);
      setSyncedBaseline(incoming);
      setLoadedStoreId(store.id);
      if (storeChanged) {
        setLibroValidationShown(false);
        setSubmitAttempted(false);
      }
    }
  }, [store, loadedStoreId, syncedBaseline, isDirty, saving]);

  const maxTotalSellers = store ? getMaxSellers(store) : 1;
  const maxExtraSellers = Math.max(0, maxTotalSellers - 1);
  const effectivePlan = store ? getEffectivePlan(store) : "semilla";
  const isSemilla = effectivePlan === "semilla";
  const canUseOrderLink = store ? planAllowsOrderLink(store) : false;

  if (!store) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground font-medium">Cargando configuración...</p>
        </div>
      </div>
    );
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const linkPrefix = formatStoreLinkPrefix(origin);
  const catalogUrl = `${origin}/t/${store.slug}`;
  const bioUrl = `${origin}/bio/${store.slug}`;

  const runSlugAvailabilityCheck = (cleanSlug: string) => {
    if (slugCheckTimerRef.current) {
      clearTimeout(slugCheckTimerRef.current);
      slugCheckTimerRef.current = null;
    }
    if (!cleanSlug || cleanSlug.length < 3) {
      setSlugStatus(cleanSlug.length > 0 ? "invalid" : "idle");
      return;
    }
    if (cleanSlug === store.slug) {
      setSlugStatus("available");
      return;
    }
    setSlugStatus("checking");
    slugCheckTimerRef.current = setTimeout(async () => {
      try {
        const { data: isAvailable, error } = await supabase.rpc("check_store_slug_available", {
          p_store_id: store.id,
          p_slug: cleanSlug,
        });
        if (error) {
          setSlugStatus("error");
        } else {
          setSlugStatus(isAvailable ? "available" : "taken");
        }
      } catch {
        setSlugStatus("error");
      }
    }, 500);
  };

  const handleSlugChange = (value: string) => {
    const clean = sanitizeSlugInput(value);
    setSlug(clean);
    runSlugAvailabilityCheck(clean);
  };

  const copyLink = async (text: string, type: "catalog" | "bio") => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "catalog") {
        setCopiedCatalog(true);
        setTimeout(() => setCopiedCatalog(false), 2000);
      } else {
        setCopiedBio(true);
        setTimeout(() => setCopiedBio(false), 2000);
      }
      toast.success("Enlace copiado");
    } catch {
      toast.error("No se pudo copiar el enlace. Cópialo manualmente.");
    }
  };

  const libroValidation = validateLibroReclamacionesConfig({
    activo: libroActivo,
    ruc: empresaRuc,
    razonSocial: empresaRazonSocial,
    direccion: empresaDireccion,
  });

  const blockingIssue = getConfigBlockingIssue({
    name,
    phone,
    isPhoneValid,
    slug,
    slugStatus,
    libroActivo,
    empresaRuc,
    empresaRazonSocial,
    empresaDireccion,
    includeLibroErrors: true,
  });

  const scrollToField = (fieldId: string) => {
    const el = document.getElementById(fieldId);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    const focusable = el.matches("input, textarea, select, button")
      ? el
      : (el.querySelector<HTMLElement>("input, textarea, select") ??
        el.querySelector<HTMLElement>("button"));
    focusable?.focus({ preventScroll: true });
  };

  const executeSave = async () => {
    const phoneResult = validatePhone(countryIso, phone);
    const previousSlug = store.slug;

    setLibroValidationShown(false);
    setSaving(true);
    try {
      const normalizedPhone = phoneResult.e164Digits || toWhatsAppDigits(countryIso, phone);
      await update(store.id, {
        name: name.trim(),
        countryCode,
        countryIso,
        phone: normalizedPhone,
        logo: logo || null,
        slug,
        priceFilterEnabled: priceFilter,
        libroReclamacionesActivo: libroActivo,
        empresaRuc: empresaRuc.trim() || undefined,
        empresaRazonSocial: empresaRazonSocial.trim() || undefined,
        empresaDireccion: empresaDireccion.trim() || undefined,
        showDiziBranding,
        orderLinkEnabled: canUseOrderLink ? orderLinkEnabled : (store.orderLinkEnabled ?? false),
      });

      if (previousSlug && previousSlug !== slug) {
        invalidateStorePublicCache(previousSlug);
      }

      const updatedStore = useApp.getState().stores.find((st) => st.id === store.id);
      if (updatedStore) {
        const nextBaseline = extractConfigFormSnapshot(updatedStore);
        setLogo(nextBaseline.logo);
        setPhone(nextBaseline.phone);
        setSyncedBaseline(nextBaseline);
      } else {
        setSyncedBaseline({
          ...currentSnapshot,
          name: name.trim(),
          phone: normalizedPhone,
          empresaRuc: empresaRuc.trim(),
          empresaRazonSocial: empresaRazonSocial.trim(),
          empresaDireccion: empresaDireccion.trim(),
        });
      }

      setSlugStatus("idle");
      setSubmitAttempted(false);
      toast.success("Configuración guardada correctamente");
    } catch (err) {
      const classified = classifySaveError(err, { context: "store" });
      if (classified.kind === "slug_taken") {
        setSlugStatus("taken");
        scrollToField("config-slug-field");
      }
      toast.error(classified.message);
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    setSubmitAttempted(true);
    if (libroActivo && !libroValidation.ok) {
      setLibroValidationShown(true);
    }

    const phoneResult = validatePhone(countryIso, phone);
    const currentBlocking = getConfigBlockingIssue({
      name,
      phone,
      isPhoneValid: phoneResult.ok,
      slug,
      slugStatus,
      libroActivo,
      empresaRuc,
      empresaRazonSocial,
      empresaDireccion,
      includeLibroErrors: true,
    });

    if (currentBlocking) {
      toast.error(currentBlocking.message);
      scrollToField(currentBlocking.fieldId);
      return;
    }

    if (slug !== store.slug) {
      setConfirmSlugOpen(true);
      return;
    }

    await executeSave();
  };

  const onLogo = async (file?: File) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.error("El logo es muy pesado (máximo 50 MB)");
      return;
    }
    try {
      const webpDataUrl = await convertImageToWebP(file, "logo");
      setLogo(webpDataUrl);
      toast.info("Logo listo. Pulsa Guardar cambios para aplicarlo.");
    } catch {
      toast.error("No se pudo procesar la imagen.");
    } finally {
      if (logoInputRef.current) {
        logoInputRef.current.value = "";
      }
    }
  };

  const showNameError = !name.trim() && (submitAttempted || isDirty);
  const showPhoneEmptyError = !phone.trim() && (submitAttempted || isDirty);

  return (
    <div className="space-y-5 sm:space-y-6 max-w-2xl w-full mx-auto px-2 sm:px-4 pb-28 lg:pb-10 overflow-x-hidden">
      {/* Cabecera unificada F54/F67 */}
      <PanelHero
        title="Configuración"
        subtitle="Ajustes generales de tu negocio: enlace, nombre, WhatsApp, logo y opciones legales."
        badge={isDirty ? "Cambios sin guardar" : undefined}
      />

      {/* ── CARD 1: ENLACE DE TU TIENDA Y COMPARTIR ── */}
      <Card className="border-border/50 shadow-sm overflow-hidden bg-gradient-to-br from-card via-card to-primary/[0.01] w-full max-w-full">
        <CardContent className="p-4 sm:p-6 space-y-5 overflow-hidden">
          <div className="flex items-center gap-2 border-b pb-3 border-border/30">
            <Globe className="h-4 w-4 text-primary shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold tracking-tight text-foreground uppercase tracking-wider">
              Tu enlace
            </h2>
          </div>

          {/* Input del Enlace de tu tienda */}
          <div id="config-slug-field" className="space-y-1.5 w-full max-w-full">
            <Label
              htmlFor="config-slug-input"
              className="text-xs font-bold text-muted-foreground uppercase tracking-wider"
            >
              Enlace de tu tienda
            </Label>

            {/* En celular: prefijo en línea superior para dar 100% de ancho al campo */}
            <div className="flex flex-col sm:flex-row w-full rounded-lg border border-input shadow-none focus-within:ring-1 focus-within:ring-primary bg-background overflow-hidden transition-shadow">
              <span
                data-testid="config-slug-prefix"
                className="flex items-center px-3 py-2 sm:py-0 bg-muted/40 text-muted-foreground text-xs border-b sm:border-b-0 sm:border-r shrink-0 font-medium select-none truncate"
              >
                {linkPrefix}
              </span>
              <div className="flex items-center flex-1 min-w-0">
                <Input
                  id="config-slug-input"
                  value={slug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  aria-invalid={
                    slugStatus === "taken" ||
                    slugStatus === "invalid" ||
                    slugStatus === "error" ||
                    slug.length < 3
                  }
                  className="rounded-none border-0 shadow-none focus-visible:ring-0 min-w-0 text-sm h-11 px-3 flex-1"
                  placeholder="mi-tienda"
                />
                {slugStatus === "checking" && (
                  <span className="flex items-center px-3 text-muted-foreground shrink-0">
                    <Loader2 className="h-4 w-4 animate-spin" />
                  </span>
                )}
                {slugStatus === "available" && (
                  <span className="flex items-center px-3 text-emerald-600 shrink-0">
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                )}
                {(slugStatus === "taken" ||
                  slugStatus === "invalid" ||
                  slugStatus === "error") && (
                  <span className="flex items-center px-3 text-destructive shrink-0">
                    <AlertCircle className="h-4 w-4" />
                  </span>
                )}
              </div>
            </div>

            {slugStatus === "taken" && (
              <p role="alert" className="text-xs text-destructive font-medium">
                Ese enlace ya está en uso, elige otro.
              </p>
            )}
            {(slugStatus === "invalid" || (slug.length > 0 && slug.length < 3)) && (
              <p role="alert" className="text-xs text-destructive font-medium">
                Mínimo 3 caracteres (letras, números y guiones).
              </p>
            )}
            {slug.length === 0 && (
              <p role="alert" className="text-xs text-destructive font-medium">
                Escribe el enlace de tu tienda (mínimo 3 caracteres).
              </p>
            )}
            {slugStatus === "error" && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 text-xs text-destructive font-medium"
              >
                <span>
                  No pudimos comprobar si este enlace está disponible. Revisa tu conexión e inténtalo
                  de nuevo.
                </span>
                <button
                  type="button"
                  onClick={() => runSlugAvailabilityCheck(slug)}
                  className="underline font-bold hover:opacity-80 cursor-pointer"
                >
                  Reintentar
                </button>
              </div>
            )}
            {slugStatus === "available" && slug !== store.slug && (
              <p className="text-xs text-emerald-600 font-medium">¡Enlace disponible!</p>
            )}
          </div>

          {/* Enlaces de Compartir Visuales */}
          <div className="grid gap-4 pt-1 sm:grid-cols-2 w-full max-w-full">
            {/* Catálogo Directo */}
            <div className="space-y-1.5 min-w-0">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                Catálogo Digital
              </span>
              <div className="flex items-center justify-between gap-1 bg-muted/20 hover:bg-muted/30 transition-colors rounded-xl pl-3 pr-1 py-1 border border-border/40 overflow-hidden w-full max-w-full">
                <span className="truncate min-w-0 select-all font-mono text-[11px] sm:text-xs font-semibold text-foreground/80 flex-1">
                  {catalogUrl}
                </span>
                <div className="flex items-center shrink-0">
                  <Button
                    type="button"
                    onClick={() => copyLink(catalogUrl, "catalog")}
                    variant="ghost"
                    size="icon"
                    aria-label="Copiar enlace del catálogo"
                    className="h-11 w-11 rounded-lg text-muted-foreground hover:text-primary transition-colors shrink-0"
                    title="Copiar enlace"
                  >
                    {copiedCatalog ? (
                      <Check className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                  <a
                    href={catalogUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Abrir catálogo en nueva pestaña"
                    className="h-11 w-11 rounded-lg hover:bg-muted/40 flex items-center justify-center text-muted-foreground hover:text-primary transition-colors shrink-0"
                    title="Ver catálogo"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </div>
            </div>

            {/* Link en Bio / Redes */}
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-1 flex-wrap sm:flex-nowrap">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
                  Link en Bio / Redes
                </span>
                {store.bioLinksEnabled ? (
                  <span className="text-[9px] text-emerald-600 bg-emerald-50 dark:bg-emerald-950/20 px-2 py-0.5 rounded-full border border-emerald-200/50 font-bold uppercase tracking-wider shrink-0 ml-auto">
                    Activo
                  </span>
                ) : (
                  <span className="text-[9px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full border border-border/50 font-bold uppercase tracking-wider shrink-0 ml-auto">
                    Inactivo
                  </span>
                )}
              </div>
              <div
                className={`flex items-center justify-between gap-1 bg-muted/20 hover:bg-muted/30 transition-colors rounded-xl pl-3 pr-1 py-1 border border-border/40 overflow-hidden w-full max-w-full ${!store.bioLinksEnabled ? "opacity-50 select-none" : ""}`}
              >
                <span className="truncate min-w-0 select-all font-mono text-[11px] sm:text-xs font-semibold text-foreground/80 flex-1">
                  {bioUrl}
                </span>
                <div className="flex items-center shrink-0">
                  <Button
                    type="button"
                    disabled={!store.bioLinksEnabled}
                    onClick={() => copyLink(bioUrl, "bio")}
                    variant="ghost"
                    size="icon"
                    aria-label="Copiar enlace de Link en Bio"
                    className="h-11 w-11 rounded-lg text-muted-foreground hover:text-primary transition-colors shrink-0"
                    title="Copiar enlace"
                  >
                    {copiedBio ? (
                      <Check className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                  <a
                    href={bioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Abrir Link en Bio en nueva pestaña"
                    aria-disabled={!store.bioLinksEnabled || undefined}
                    className={`h-11 w-11 rounded-lg hover:bg-muted/40 flex items-center justify-center text-muted-foreground hover:text-primary transition-colors shrink-0 ${!store.bioLinksEnabled ? "pointer-events-none" : ""}`}
                    title="Ver página"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── CARD 2: IDENTIDAD DE TU NEGOCIO Y LOGO ── */}
      <Card className="border-border/50 shadow-sm">
        <CardContent className="p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-2 border-b pb-3 border-border/30">
            <Store className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold tracking-tight text-foreground uppercase tracking-wider">
              Identidad de tu Negocio
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 min-w-0">
            <div id="config-name-field" className="space-y-1.5 min-w-0">
              <Label
                htmlFor="config-name-input"
                className="text-xs font-bold text-muted-foreground uppercase tracking-wider"
              >
                Nombre comercial
              </Label>
              <Input
                id="config-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mi Tienda"
                aria-invalid={showNameError}
                className={`h-11 text-sm ${showNameError ? "border-destructive focus-visible:ring-destructive" : ""}`}
              />
              {showNameError && (
                <p role="alert" className="text-xs text-destructive font-medium">
                  Escribe el nombre de tu tienda.
                </p>
              )}
            </div>

            <div id="config-phone-field" className="space-y-1.5 min-w-0">
              <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-primary" /> WhatsApp de Pedidos
              </Label>
              <PhoneInput
                value={phone}
                countryIso={countryIso}
                onChange={({ digits, countryIso: iso, dial, valid }) => {
                  setPhone(digits);
                  setCountryIso(iso);
                  setCountryCode(dial);
                  setIsPhoneValid(valid);
                }}
              />
              {showPhoneEmptyError && (
                <p role="alert" className="text-xs text-destructive font-medium">
                  Ingresa tu número de WhatsApp para recibir pedidos.
                </p>
              )}
            </div>
          </div>

          {/* Logo del negocio con botón siempre visible en celular */}
          <div className="flex flex-col sm:flex-row items-center gap-5 pt-4 border-t border-border/30">
            <div className="shrink-0">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => onLogo(e.target.files?.[0])}
                className="sr-only"
                aria-label="Seleccionar imagen para el logo"
              />
              {logo ? (
                <div className="h-20 w-20 rounded-full overflow-hidden ring-2 ring-primary/20 shadow-md">
                  <img src={logo} alt="Logo del negocio" className="h-20 w-20 object-cover" />
                </div>
              ) : (
                <div className="h-20 w-20 rounded-full bg-muted flex items-center justify-center border-2 border-dashed border-muted-foreground/25">
                  <ImageIcon className="h-7 w-7 text-muted-foreground/40" />
                </div>
              )}
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2.5">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">Logo del Negocio</p>
                <p className="text-xs text-muted-foreground">
                  Se ve mejor con una foto cuadrada de tu marca o local.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => logoInputRef.current?.click()}
                  data-testid="config-logo-upload-btn"
                  className="min-h-[44px] px-4 text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  <span>{logo ? "Cambiar logo" : "Subir logo"}</span>
                </Button>
                {logo && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLogo("")}
                    aria-label="Quitar logo"
                    data-testid="config-logo-remove-btn"
                    className="min-h-[44px] min-w-[44px] px-3 text-xs font-semibold text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10 gap-1.5 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                    <span>Quitar</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── CARD 3: OPCIONES Y CUMPLIMIENTO ── */}
      <Card className="border-border/50 shadow-sm">
        <CardContent className="p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-2 border-b pb-3 border-border/30">
            <Sliders className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold tracking-tight text-foreground uppercase tracking-wider">
              Opciones y Cumplimiento
            </h2>
          </div>

          {/* Filtro de precios */}
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">Filtro de Precios</p>
              <p className="text-xs text-muted-foreground">
                Permite a tus clientes filtrar los productos por rango de precio.
              </p>
            </div>
            <Switch
              aria-label="Filtro de Precios"
              checked={priceFilter}
              onCheckedChange={setPriceFilter}
            />
          </div>

          {/* Firma de Dizi en WhatsApp */}
          <div className="pt-4 border-t border-border/30 flex items-center justify-between gap-4">
            <div className="space-y-1 max-w-[80%]">
              <p className="text-sm font-semibold">Firma de Dizi en WhatsApp</p>
              <p className="text-xs text-muted-foreground">
                Añade un enlace discreto de Dizi al final de los mensajes enviados por tus clientes
                (incluye tu enlace de referidos en planes pagos).
              </p>
              {isSemilla && (
                <p className="text-xs text-amber-700 dark:text-amber-400 font-medium pt-0.5">
                  Incluido en tu plan actual.{" "}
                  <Link
                    to="/admin/plan"
                    data-testid="upgrade-link-branding"
                    className="underline font-bold hover:opacity-80"
                  >
                    Mejorar plan
                  </Link>{" "}
                  para poder desactivarlo.
                </p>
              )}
            </div>
            <Switch
              aria-label="Firma de Dizi en WhatsApp"
              disabled={isSemilla}
              checked={isSemilla ? true : showDiziBranding}
              onCheckedChange={setShowDiziBranding}
            />
          </div>

          {/* Link de Pedido Detallado en WhatsApp (Pro / Ilimitado) */}
          <div className="pt-4 border-t border-border/30 flex items-center justify-between gap-4">
            <div className="space-y-1 max-w-[80%]">
              <div className="flex items-center gap-2 flex-wrap">
                <Link2 className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">Link de pedido por WhatsApp</p>
                {!canUseOrderLink && (
                  <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[9px] font-extrabold py-0.5">
                    Disponible en Pro
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Crea un enlace único con fotos, variaciones, cantidades y total para ver cada pedido
                detallado en un solo lugar (vigencia de 90 días en Pro y 180 días en Ilimitado).
              </p>
              {!canUseOrderLink && (
                <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                  Exclusivo para Catálogo Pro e Ilimitado.{" "}
                  <Link
                    to="/admin/plan"
                    data-testid="upgrade-link-order-link"
                    className="underline font-bold hover:opacity-80"
                  >
                    Mejorar plan
                  </Link>
                </p>
              )}
            </div>
            <Switch
              data-testid="toggle-order-link"
              aria-label="Link de pedido por WhatsApp"
              disabled={!canUseOrderLink}
              checked={canUseOrderLink ? orderLinkEnabled : false}
              onCheckedChange={(checked) => {
                if (canUseOrderLink) setOrderLinkEnabled(checked);
              }}
            />
          </div>

          {/* Libro de reclamaciones */}
          <div className="pt-4 border-t border-border/30 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <ClipboardList className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold">Libro de Reclamaciones Virtual</p>
                  <p className="text-xs text-muted-foreground">
                    Obligatorio en Perú para comercio electrónico según normas de INDECOPI.
                  </p>
                </div>
              </div>
              <Switch
                aria-label="Libro de Reclamaciones Virtual"
                checked={libroActivo}
                onCheckedChange={(next) => {
                  setLibroActivo(next);
                  if (!next) setLibroValidationShown(false);
                }}
              />
            </div>

            {libroActivo && (
              <div className="rounded-xl border border-primary/10 bg-primary/[0.01] p-4 space-y-3.5 mt-2">
                <p className="text-xs font-bold text-primary flex items-center gap-1.5 uppercase tracking-wider">
                  <ClipboardList className="h-3.5 w-3.5" /> Datos Legales de tu Empresa
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div id="config-ruc-field" className="space-y-1.5">
                    <Label
                      htmlFor="config-ruc-input"
                      className="text-xs font-bold text-muted-foreground uppercase tracking-wider"
                    >
                      RUC *
                    </Label>
                    <Input
                      id="config-ruc-input"
                      value={empresaRuc}
                      onChange={(e) =>
                        setEmpresaRuc(e.target.value.replace(/\D/g, "").slice(0, 11))
                      }
                      placeholder="20123456789"
                      inputMode="numeric"
                      maxLength={11}
                      aria-invalid={Boolean(libroValidationShown && libroValidation.errors.ruc)}
                      className={`h-11 text-sm ${libroValidationShown && libroValidation.errors.ruc ? "border-red-500 focus-visible:ring-red-500" : ""}`}
                    />
                    {libroValidationShown && libroValidation.errors.ruc && (
                      <p role="alert" className="text-xs text-red-600 font-medium">
                        {libroValidation.errors.ruc}
                      </p>
                    )}
                  </div>
                  <div id="config-razon-field" className="space-y-1.5">
                    <Label
                      htmlFor="config-razon-input"
                      className="text-xs font-bold text-muted-foreground uppercase tracking-wider"
                    >
                      Razón Social / Nombre Legal *
                    </Label>
                    <Input
                      id="config-razon-input"
                      value={empresaRazonSocial}
                      onChange={(e) => setEmpresaRazonSocial(e.target.value)}
                      placeholder="Mi Empresa S.A.C."
                      aria-invalid={Boolean(
                        libroValidationShown && libroValidation.errors.razonSocial,
                      )}
                      className={`h-11 text-sm ${libroValidationShown && libroValidation.errors.razonSocial ? "border-red-500 focus-visible:ring-red-500" : ""}`}
                    />
                    {libroValidationShown && libroValidation.errors.razonSocial && (
                      <p role="alert" className="text-xs text-red-600 font-medium">
                        {libroValidation.errors.razonSocial}
                      </p>
                    )}
                  </div>
                </div>
                <div id="config-direccion-field" className="space-y-1.5">
                  <Label
                    htmlFor="config-direccion-input"
                    className="text-xs font-bold text-muted-foreground uppercase tracking-wider"
                  >
                    Dirección Fiscal / Establecimiento *
                  </Label>
                  <Input
                    id="config-direccion-input"
                    value={empresaDireccion}
                    onChange={(e) => setEmpresaDireccion(e.target.value)}
                    placeholder="Av. Principal 123, Lima"
                    aria-invalid={Boolean(libroValidationShown && libroValidation.errors.direccion)}
                    className={`h-11 text-sm ${libroValidationShown && libroValidation.errors.direccion ? "border-red-500 focus-visible:ring-red-500" : ""}`}
                  />
                  {libroValidationShown && libroValidation.errors.direccion && (
                    <p role="alert" className="text-xs text-red-600 font-medium">
                      {libroValidation.errors.direccion}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Enlace a Página de Vendedores (F39b) ── */}
      <Card className="border border-border/60 shadow-xs rounded-2xl overflow-hidden">
        <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-teal-100 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-foreground">
                  Vendedores (WhatsApp Múltiple)
                </h2>
                {maxExtraSellers === 0 ? (
                  <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[9px] font-extrabold py-0.5">
                    Disponible en Pro
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] font-bold">
                    Hasta {maxTotalSellers} vendedores
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Administra tu equipo de atención, nombres de WhatsApp e interruptores de turno desde
                su página dedicada.
              </p>
              {maxExtraSellers === 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-400 font-medium mt-1">
                  Agrega más vendedores subiendo a Catálogo Pro.{" "}
                  <Link
                    to="/admin/plan"
                    data-testid="upgrade-link-sellers"
                    className="underline font-bold hover:opacity-80"
                  >
                    Mejorar plan
                  </Link>
                </p>
              )}
            </div>
          </div>
          <Link to="/admin/vendedores" className="w-full sm:w-auto">
            <Button
              variant="outline"
              className="min-h-[44px] text-xs font-semibold gap-1.5 w-full sm:w-auto cursor-pointer"
            >
              <span>Gestionar Vendedores</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>

      {/* ── GUARDAR EN ESCRITORIO (lg+) ── */}
      <div className="hidden lg:flex flex-col items-end gap-2 pt-2">
        {blockingIssue && !saving && (
          <button
            type="button"
            data-testid="desktop-save-blocking-reason"
            onClick={() => scrollToField(blockingIssue.fieldId)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-destructive/10 border border-destructive/25 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/15 transition-colors cursor-pointer"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{blockingIssue.message}</span>
          </button>
        )}
        <div className="flex items-center gap-3">
          {isDirty && !saving && !blockingIssue && (
            <span
              data-testid="desktop-unsaved-indicator"
              className="text-xs font-semibold text-amber-700 dark:text-amber-400"
            >
              Cambios sin guardar
            </span>
          )}
          <Button
            type="button"
            onClick={save}
            disabled={saving}
            data-testid="desktop-save-config-btn"
            className="px-10 min-h-[44px] font-bold shadow-lg shadow-primary/20 text-sm rounded-lg cursor-pointer"
          >
            {saving ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Guardando...
              </span>
            ) : (
              "Guardar cambios"
            )}
          </Button>
        </div>
      </div>

      {/* ── BARRA FIJA INFERIOR MÓVIL (< lg) ── */}
      <MobileSaveBar
        isDirty={isDirty}
        isSaving={saving}
        onSave={save}
        blockingReason={blockingIssue?.message}
        onBlockingClick={() => {
          if (blockingIssue) scrollToField(blockingIssue.fieldId);
        }}
        barTestId="mobile-config-save-bar"
        saveButtonTestId="mobile-save-config-btn"
        saveButtonClassName="min-h-[44px]"
      />

      <AlertDialog open={confirmSlugOpen} onOpenChange={setConfirmSlugOpen}>
        <AlertDialogContent data-testid="confirm-slug-change-dialog" className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cambiar el enlace de tu tienda?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground pt-1">
                <div className="rounded-xl border border-border/60 bg-muted/30 p-3 space-y-2 text-xs">
                  <div className="space-y-0.5">
                    <span className="block text-[11px] font-semibold text-muted-foreground">
                      Tu enlace actual:
                    </span>
                    <span
                      data-testid="confirm-slug-old"
                      className="block font-mono font-semibold text-foreground break-all"
                    >
                      {linkPrefix}
                      {store.slug}
                    </span>
                  </div>
                  <div className="space-y-0.5 pt-1 border-t border-border/40">
                    <span className="block text-[11px] font-semibold text-muted-foreground">
                      Tu nuevo enlace:
                    </span>
                    <span
                      data-testid="confirm-slug-new"
                      className="block font-mono font-bold text-primary break-all"
                    >
                      {linkPrefix}
                      {slug}
                    </span>
                  </div>
                </div>
                <p>
                  No te preocupes: si alguien abre tu enlace anterior (de WhatsApp, Instagram, un QR
                  o un PDF), lo llevaremos automáticamente al nuevo. Además, nadie más podrá usar tu
                  enlace anterior.
                </p>
                <p>
                  Si más adelante quieres volver a tu enlace anterior, podrás hacerlo desde aquí.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel
              data-testid="confirm-slug-cancel-btn"
              className="min-h-[44px] cursor-pointer"
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="confirm-slug-accept-btn"
              className="min-h-[44px] cursor-pointer"
              onClick={() => {
                setConfirmSlugOpen(false);
                void executeSave();
              }}
            >
              Cambiar enlace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {unsavedDialog}
    </div>
  );
}
