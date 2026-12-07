import { createFileRoute, Link } from "@tanstack/react-router";
import { useApp } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { getEffectivePlan, getMaxSellers, planAllowsOrderLink, type Seller } from "@/lib/types";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useState, useEffect } from "react";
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
  Plus,
  Trash2,
  ChevronRight,
} from "lucide-react";
import { convertImageToWebP } from "@/lib/image-utils";
import { PhoneInput } from "@/components/PhoneInput";
import { validatePhone, toWhatsAppDigits } from "@/lib/phone";
import { validateLibroReclamacionesConfig } from "@/lib/libro-reclamaciones";

/**
 * @file admin.configuracion.tsx
 * @description Módulo de configuración general del comercio (/admin/configuracion).
 * Permite gestionar:
 * - Nombre comercial, slug único con validación de disponibilidad en tiempo real.
 * - Logotipo principal y número de WhatsApp con selector de código de país.
 * - Activación del Libro de Reclamaciones virtual y datos fiscales (RUC, Razón Social, Dirección).
 * - Opciones de catálogo (filtro de precios, visibilidad de marca DIZI).
 */

export const Route = createFileRoute("/admin/configuracion")({
  component: ConfigPage,
});

let slugCheckTimer: ReturnType<typeof setTimeout> | null = null;

function ConfigPage() {
  const id = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === id) ?? s.stores[0]);
  const update = useApp((s) => s.updateStore);

  /* Basic fields */
  const [name, setName] = useState(store?.name || "");
  const [phone, setPhone] = useState(store?.phone || "");
  const [countryIso, setCountryIso] = useState(store?.countryIso || "PE");
  const [countryCode, setCountryCode] = useState(store?.countryCode || "51");
  const [isPhoneValid, setIsPhoneValid] = useState(() =>
    validatePhone(store?.countryIso || "PE", store?.phone || "").ok
  );
  const [logo, setLogo] = useState(store?.logo ?? "");
  const [slug, setSlug] = useState(store?.slug || "");
  const [slugStatus, setSlugStatus] = useState<
    "idle" | "checking" | "available" | "taken" | "invalid"
  >("idle");
  const [saving, setSaving] = useState(false);
  const [priceFilter, setPriceFilter] = useState(store?.priceFilterEnabled ?? false);
  const [libroActivo, setLibroActivo] = useState(store?.libroReclamacionesActivo ?? false);
  const [empresaRuc, setEmpresaRuc] = useState(store?.empresaRuc ?? "");
  const [empresaRazonSocial, setEmpresaRazonSocial] = useState(store?.empresaRazonSocial ?? "");
  const [empresaDireccion, setEmpresaDireccion] = useState(store?.empresaDireccion ?? "");
  const [libroValidationShown, setLibroValidationShown] = useState(false);
  const [showDiziBranding, setShowDiziBranding] = useState(
    store?.showDiziBranding ?? (store ? getEffectivePlan(store) === "semilla" : false)
  );
  const [orderLinkEnabled, setOrderLinkEnabled] = useState(store?.orderLinkEnabled ?? false);

  const [copiedCatalog, setCopiedCatalog] = useState(false);
  const [copiedBio, setCopiedBio] = useState(false);

  const [loadedStoreId, setLoadedStoreId] = useState<string | null>(null);

  /* Sincroniza los campos cuando carga la tienda o cuando cambia de tienda/impersonación */
  useEffect(() => {
    if (store && loadedStoreId !== store.id) {
      setName(store.name || "");
      setPhone(store.phone || "");
      setCountryIso(store.countryIso || "PE");
      setCountryCode(store.countryCode || "51");
      setIsPhoneValid(validatePhone(store.countryIso || "PE", store.phone || "").ok);
      setLogo(store.logo ?? "");
      setSlug(store.slug || "");
      setPriceFilter(store.priceFilterEnabled ?? false);
      setLibroActivo(store.libroReclamacionesActivo ?? false);
      setEmpresaRuc(store.empresaRuc ?? "");
      setEmpresaRazonSocial(store.empresaRazonSocial ?? "");
      setEmpresaDireccion(store.empresaDireccion ?? "");
      setShowDiziBranding(
        store.showDiziBranding ?? (getEffectivePlan(store) === "semilla")
      );
      setOrderLinkEnabled(store.orderLinkEnabled ?? false);
      setLoadedStoreId(store.id);
    }
  }, [store, loadedStoreId]);

  const maxTotalSellers = store ? getMaxSellers(store) : 1;
  const maxExtraSellers = Math.max(0, maxTotalSellers - 1);
  const effectivePlan = store ? getEffectivePlan(store) : "semilla";
  const canUseOrderLink = store ? planAllowsOrderLink(store) : false;

  if (!store) return null;

  const origin = typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const catalogUrl = `${origin}/t/${store.slug}`;
  const bioUrl = `${origin}/bio/${store.slug}`;

  const handleSlugChange = (value: string) => {
    const clean = value
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");
    setSlug(clean);
    if (slugCheckTimer) clearTimeout(slugCheckTimer);
    if (!clean || clean.length < 3) {
      setSlugStatus(clean.length > 0 ? "invalid" : "idle");
      return;
    }
    if (clean === store.slug) {
      setSlugStatus("available");
      return;
    }
    setSlugStatus("checking");
    slugCheckTimer = setTimeout(async () => {
      const { data: isAvailable, error } = await supabase.rpc("check_slug_available", { p_slug: clean });
      if (error) {
        setSlugStatus("idle");
      } else {
        setSlugStatus(isAvailable ? "available" : "taken");
      }
    }, 500);
  };

  const copyLink = (text: string, type: "catalog" | "bio") => {
    navigator.clipboard.writeText(text);
    if (type === "catalog") {
      setCopiedCatalog(true);
      setTimeout(() => setCopiedCatalog(false), 2000);
    } else {
      setCopiedBio(true);
      setTimeout(() => setCopiedBio(false), 2000);
    }
    toast.success("Enlace copiado");
  };

  const libroValidation = validateLibroReclamacionesConfig({
    activo: libroActivo,
    ruc: empresaRuc,
    razonSocial: empresaRazonSocial,
    direccion: empresaDireccion,
  });

  const save = async () => {
    if (!name.trim() || !phone.trim()) {
      toast.error("Completa los campos requeridos");
      return;
    }
    const valResult = validatePhone(countryIso, phone);
    if (!valResult.ok) {
      toast.error("Ingresa un número de celular válido para guardar");
      return;
    }
    if (slug.length < 3) {
      toast.error("El link debe tener al menos 3 caracteres");
      return;
    }
    if (slugStatus === "taken") {
      toast.error("Ese link ya está en uso, elige otro");
      return;
    }
    if (slugStatus === "checking") {
      toast.error("Espera un momento, verificando disponibilidad...");
      return;
    }
    if (!libroValidation.ok) {
      setLibroValidationShown(true);
      toast.error("Completa el RUC, Razón Social y Dirección Fiscal para activar el Libro de Reclamaciones");
      return;
    }
    setLibroValidationShown(false);

    setSaving(true);
    try {
      await update(store.id, {
        name: name.trim(),
        countryCode,
        countryIso,
        phone: valResult.e164Digits || toWhatsAppDigits(countryIso, phone),
        logo: logo || null,
        slug,
        priceFilterEnabled: priceFilter,
        libroReclamacionesActivo: libroActivo,
        empresaRuc: empresaRuc.trim() || undefined,
        empresaRazonSocial: empresaRazonSocial.trim() || undefined,
        empresaDireccion: empresaDireccion.trim() || undefined,
        showDiziBranding: showDiziBranding,
        orderLinkEnabled: canUseOrderLink ? orderLinkEnabled : (store.orderLinkEnabled ?? false),
      });

      const updatedStore = useApp.getState().stores.find((st) => st.id === store.id);
      if (updatedStore) {
        setLogo(updatedStore.logo ?? "");
      }

      toast.success("Configuración guardada correctamente");
    } catch (err) {
      toast.error(classifySaveError(err, { context: "store" }).message);
    } finally {
      setSaving(false);
    }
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
      toast.info("Logo cargado. Haz clic en Guardar para confirmar.");
    } catch {
      toast.error("No se pudo procesar la imagen.");
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-2xl w-full mx-auto px-2 sm:px-4 pb-10 overflow-x-hidden">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-foreground via-foreground/90 to-muted-foreground bg-clip-text text-transparent flex items-center gap-2">
          <Store className="h-7 w-7 text-primary shrink-0" />
          Configuración
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Ajustes generales de tu negocio: nombre, contacto, logo y dirección web.
        </p>
      </div>

      {/* ── CARD 1: DIRECCIÓN WEB Y ENLACES (Share Widget) ── */}
      <Card className="border-border/50 shadow-sm overflow-hidden bg-gradient-to-br from-card via-card to-primary/[0.01] w-full max-w-full">
        <CardContent className="p-4 sm:p-6 space-y-5 overflow-hidden">
          <div className="flex items-center gap-2 border-b pb-3 border-border/30">
            <Globe className="h-4 w-4 text-primary shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold tracking-tight text-foreground uppercase tracking-wider">
              Dirección Web de la Tienda
            </h2>
          </div>

          {/* Input del Slug */}
          <div className="space-y-1.5 w-full max-w-full">
            <Label className="text-[11px] sm:text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Link de tu Tienda (Slug)
            </Label>
            <div className="flex w-full max-w-md rounded-lg border border-input shadow-none focus-within:ring-1 focus-within:ring-primary bg-background overflow-hidden h-10 transition-shadow">
              <span className="flex items-center px-2 sm:px-3 bg-muted/30 text-muted-foreground/80 text-[11px] sm:text-xs border-r shrink-0 font-medium select-none">
                dizi.idenza.site/t/
              </span>
              <Input
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                className="rounded-none border-0 shadow-none focus-visible:ring-0 min-w-0 text-xs sm:text-sm h-full px-2 sm:px-3 flex-1"
                placeholder="mi-tienda"
              />
              {slugStatus === "checking" && (
                <span className="flex items-center px-2 text-muted-foreground shrink-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                </span>
              )}
              {slugStatus === "available" && (
                <span className="flex items-center px-2 text-emerald-500 shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </span>
              )}
              {(slugStatus === "taken" || slugStatus === "invalid") && (
                <span className="flex items-center px-2 text-destructive shrink-0">
                  <AlertCircle className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
            {slugStatus === "taken" && (
              <p className="text-xs text-destructive">Ese link ya está en uso, elige otro.</p>
            )}
            {slugStatus === "invalid" && (
              <p className="text-xs text-destructive">
                Mínimo 3 caracteres (letras, números y guiones).
              </p>
            )}
            {slugStatus === "available" && slug !== store.slug && (
              <p className="text-xs text-emerald-600 font-medium">¡Link disponible!</p>
            )}
          </div>

          {/* Enlaces de Compartir Visuales (No inputs!) */}
          <div className="grid gap-4 pt-1 sm:grid-cols-2 w-full max-w-full">
            {/* Catalogo Directo */}
            <div className="space-y-1.5 min-w-0">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block">
                Catálogo Digital
              </span>
              <div className="flex items-center justify-between gap-2 bg-muted/20 hover:bg-muted/30 transition-colors rounded-xl px-2.5 sm:px-3 py-2 sm:py-2.5 border border-border/40 shadow-none overflow-hidden w-full max-w-full">
                <span className="truncate min-w-0 select-all font-mono text-[11px] sm:text-xs font-semibold text-foreground/80 flex-1">
                  {catalogUrl}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    onClick={() => copyLink(catalogUrl, "catalog")}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-md text-muted-foreground hover:text-primary transition-colors shrink-0"
                    title="Copiar link"
                  >
                    {copiedCatalog ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <a
                    href={catalogUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-7 w-7 rounded-md hover:bg-muted/40 flex items-center justify-center text-muted-foreground hover:text-primary transition-colors shrink-0"
                    title="Ver catálogo"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>

            {/* Bio-Link Profesional */}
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
                className={`flex items-center justify-between gap-2 bg-muted/20 hover:bg-muted/30 transition-colors rounded-xl px-2.5 sm:px-3 py-2 sm:py-2.5 border border-border/40 shadow-none overflow-hidden w-full max-w-full ${!store.bioLinksEnabled ? "opacity-50 select-none pointer-events-none" : ""}`}
              >
                <span className="truncate min-w-0 select-all font-mono text-[11px] sm:text-xs font-semibold text-foreground/80 flex-1">
                  {bioUrl}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    disabled={!store.bioLinksEnabled}
                    onClick={() => copyLink(bioUrl, "bio")}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-md text-muted-foreground hover:text-primary transition-colors shrink-0"
                    title="Copiar link"
                  >
                    {copiedBio ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <a
                    href={bioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`h-7 w-7 rounded-md hover:bg-muted/40 flex items-center justify-center text-muted-foreground hover:text-primary transition-colors shrink-0 ${!store.bioLinksEnabled ? "pointer-events-none" : ""}`}
                    title="Ver página"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── CARD 2: DATOS DE LA TIENDA Y LOGO CLAYMORPHIC ── */}
      <Card className="border-border/50 shadow-sm">
        <CardContent className="p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-2 border-b pb-3 border-border/30">
            <Store className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold tracking-tight text-foreground uppercase tracking-wider">
              Identidad de tu Negocio
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Nombre comercial
              </Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mi Tienda"
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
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
            </div>
          </div>

          {/* Logo Circular Integrado (Sin el gran cuadro de subir archivos) */}
          <div className="flex flex-col sm:flex-row items-center gap-5 pt-4 border-t border-border/30">
            <div className="relative group shrink-0 cursor-pointer w-20 h-20">
              <input
                type="file"
                accept="image/*"
                onChange={(e) => onLogo(e.target.files?.[0])}
                className="absolute inset-0 opacity-0 cursor-pointer z-10 w-full h-full"
                title="Haz clic para subir logo"
              />
              {logo ? (
                <div className="relative h-20 w-20 rounded-full overflow-hidden ring-2 ring-primary/20 shadow-md">
                  <img src={logo} alt="Logo" className="h-20 w-20 object-cover" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <ImageIcon className="h-5 w-5 text-white" />
                  </div>
                </div>
              ) : (
                <div className="h-20 w-20 rounded-full bg-muted flex items-center justify-center border-2 border-dashed border-muted-foreground/20 group-hover:bg-primary/5 group-hover:border-primary/40 transition-colors">
                  <ImageIcon className="h-7 w-7 text-muted-foreground/30 group-hover:text-primary/60 transition-colors" />
                </div>
              )}
              {logo && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setLogo("");
                  }}
                  className="absolute -top-1 -right-1 h-5 w-5 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center shadow-md z-20 text-[10px] font-bold"
                  title="Remover imagen"
                >
                  ✕
                </button>
              )}
            </div>
            <div className="flex-1 text-center sm:text-left space-y-1">
              <p className="text-sm font-semibold">Logo del Negocio</p>
              <p className="text-xs text-muted-foreground">
                Haz clic en el círculo para subir tu logotipo. Recomendado cuadrado de 500x500px.
                JPG, PNG o WEBP con compresión automática.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── CARD 3: CARACTERÍSTICAS Y CUMPLIMIENTO LEGAL (Toggles) ── */}
      <Card className="border-border/50 shadow-sm">
        <CardContent className="p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-2 border-b pb-3 border-border/30">
            <Sliders className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold tracking-tight text-foreground uppercase tracking-wider">
              Opciones y Cumplimiento
            </h2>
          </div>

          {/* Filtro de precios */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">Filtro de Precios</p>
              <p className="text-xs text-muted-foreground">
                Permite a tus clientes filtrar los productos por rango de precio.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={priceFilter}
              onClick={() => setPriceFilter(!priceFilter)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${priceFilter ? "bg-primary" : "bg-input"}`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 ${priceFilter ? "translate-x-5" : "translate-x-0"}`}
              />
            </button>
          </div>

          {/* Firma Viral de WhatsApp */}
          {(() => {
            const effectivePlan = store ? getEffectivePlan(store) : "semilla";
            const isSemilla = effectivePlan === "semilla";

            return (
              <div className="pt-4 border-t border-border/30 flex items-center justify-between">
                <div className="space-y-0.5 max-w-[80%]">
                  <p className="text-sm font-semibold">Firma de Dizi en WhatsApp</p>
                  <p className="text-xs text-muted-foreground">
                    Añade un enlace discreto de Dizi al final de los mensajes enviados por tus
                    clientes (incluye tu enlace de afiliado en planes pagos).
                  </p>
                  {isSemilla && (
                    <p className="text-[10px] text-amber-600 font-medium mt-1">
                      * Obligatorio en tu plan actual. Actualiza tu plan para poder desactivarlo.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled={isSemilla}
                  aria-checked={isSemilla ? true : showDiziBranding}
                  onClick={() => setShowDiziBranding(!showDiziBranding)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${isSemilla ? "opacity-50 cursor-not-allowed bg-primary" : showDiziBranding ? "bg-primary" : "bg-input"}`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 ${isSemilla || showDiziBranding ? "translate-x-5" : "translate-x-0"}`}
                  />
                </button>
              </div>
            );
          })()}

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
                Crea un enlace único con fotos, variaciones, cantidades y total para ver cada
                pedido detallado en un solo lugar (vigencia de 90 días en Pro y 180 días en Ilimitado).
              </p>
              {!canUseOrderLink && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                  Exclusivo para Catálogo Pro e Ilimitado.{" "}
                  <Link to="/admin/plan" className="underline font-bold hover:opacity-80">
                    Mejorar plan
                  </Link>
                </p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              data-testid="toggle-order-link"
              aria-label="Link de pedido por WhatsApp"
              disabled={!canUseOrderLink}
              aria-checked={canUseOrderLink ? orderLinkEnabled : false}
              onClick={() => {
                if (canUseOrderLink) setOrderLinkEnabled(!orderLinkEnabled);
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
                !canUseOrderLink
                  ? "opacity-50 cursor-not-allowed bg-input"
                  : orderLinkEnabled
                    ? "cursor-pointer bg-primary"
                    : "cursor-pointer bg-input"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 ${
                  canUseOrderLink && orderLinkEnabled ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Libro de reclamaciones */}
          <div className="pt-4 border-t border-border/30 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-start gap-2.5">
                <ClipboardList className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold">Libro de Reclamaciones Virtual</p>
                  <p className="text-xs text-muted-foreground">
                    Obligatorio en Perú para comercio electrónico según normas de INDECOPI.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={libroActivo}
                onClick={() => {
                  const next = !libroActivo;
                  setLibroActivo(next);
                  if (!next) setLibroValidationShown(false);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ml-4 ${libroActivo ? "bg-primary" : "bg-input"}`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 ${libroActivo ? "translate-x-5" : "translate-x-0"}`}
                />
              </button>
            </div>

            {libroActivo && (
              <div className="rounded-xl border border-primary/10 bg-primary/[0.01] p-4 space-y-3.5 mt-2">
                <p className="text-xs font-bold text-primary flex items-center gap-1.5 uppercase tracking-wider">
                  <ClipboardList className="h-3.5 w-3.5" /> Datos Legales de tu Empresa
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                      RUC *
                    </Label>
                    <Input
                      value={empresaRuc}
                      onChange={(e) =>
                        setEmpresaRuc(e.target.value.replace(/\D/g, "").slice(0, 11))
                      }
                      placeholder="20123456789"
                      inputMode="numeric"
                      maxLength={11}
                      aria-invalid={Boolean(libroValidationShown && libroValidation.errors.ruc)}
                      className={`h-10 ${libroValidationShown && libroValidation.errors.ruc ? "border-red-500 focus-visible:ring-red-500" : ""}`}
                    />
                    {libroValidationShown && libroValidation.errors.ruc && (
                      <p role="alert" className="text-xs text-red-600 font-medium">
                        {libroValidation.errors.ruc}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                      Razón Social / Nombre Legal *
                    </Label>
                    <Input
                      value={empresaRazonSocial}
                      onChange={(e) => setEmpresaRazonSocial(e.target.value)}
                      placeholder="Mi Empresa S.A.C."
                      aria-invalid={Boolean(libroValidationShown && libroValidation.errors.razonSocial)}
                      className={`h-10 ${libroValidationShown && libroValidation.errors.razonSocial ? "border-red-500 focus-visible:ring-red-500" : ""}`}
                    />
                    {libroValidationShown && libroValidation.errors.razonSocial && (
                      <p role="alert" className="text-xs text-red-600 font-medium">
                        {libroValidation.errors.razonSocial}
                      </p>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Dirección Fiscal / Establecimiento *
                  </Label>
                  <Input
                    value={empresaDireccion}
                    onChange={(e) => setEmpresaDireccion(e.target.value)}
                    placeholder="Av. Principal 123, Lima"
                    aria-invalid={Boolean(libroValidationShown && libroValidation.errors.direccion)}
                    className={`h-10 ${libroValidationShown && libroValidation.errors.direccion ? "border-red-500 focus-visible:ring-red-500" : ""}`}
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
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-foreground">Vendedores (WhatsApp Múltiple)</h2>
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
                Administra tu equipo de atención, nombres de WhatsApp e interruptores de turno desde su página dedicada.
              </p>
            </div>
          </div>
          <Link to="/admin/vendedores" className="w-full sm:w-auto">
            <Button variant="outline" className="text-xs font-semibold gap-1.5 w-full sm:w-auto">
              <span>Gestionar Vendedores</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>

      {/* ── SAVE BUTTON ── */}
      <div className="pt-2 flex justify-end">
        <Button
          onClick={save}
          disabled={
            saving ||
            !isPhoneValid ||
            slugStatus === "taken" ||
            slugStatus === "checking" ||
            slugStatus === "invalid"
          }
          className="w-full sm:w-auto px-10 h-11 font-bold shadow-lg shadow-primary/20 text-sm rounded-lg"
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
  );
}
