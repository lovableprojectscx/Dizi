import { createFileRoute, Link } from "@tanstack/react-router";
import { useApp } from "@/lib/store";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { classifySaveError } from "@/lib/save-errors";
import { loadFontOnDemand } from "@/lib/fonts";
import { convertImageToWebP } from "@/lib/image-utils";
import { cn } from "@/lib/utils";
import { formatPhoneDisplay } from "@/lib/phone";
import { type QuickLink, getBioLinksLimit, canUsePremiumBioFeatures, getEffectivePlan } from "@/lib/types";
import { ImageUploadGuided } from "@/components/admin/ImageUploadGuided";
import { PanelHero } from "@/components/admin/PanelHero";
import { MobileSaveBar } from "@/components/admin/MobileSaveBar";
import { BioPhonePreview } from "@/components/admin/BioPhonePreview";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import {
  BIO_BUTTON_STYLE_OPTIONS,
  BIO_ICON_OPTIONS,
  BIO_THEME_OPTIONS,
  BIO_TYPOGRAPHY_OPTIONS,
  extractLinkBioFormSnapshot,
  formatLinkBioUrl,
  formatNewBioLinkUrl,
  getBioPlatformBadgeLabel,
  getBioPlatformInfo,
  getLinkBioBlockingIssue,
  getMapErrorMessage,
  isLinkBioStateDirty,
  serializeLinkBioSnapshot,
  type LinkBioBlockingIssue,
  type LinkBioFormSnapshot,
} from "@/lib/link-bio-panel-state";
import {
  Globe,
  MapPin,
  Plus,
  Trash2,
  Phone,
  Link2,
  ExternalLink,
  Loader2,
  HelpCircle,
  FileText,
  Palette,
  Crown,
  Lock,
  Copy,
  Check,
  LayoutGrid,
  AlertCircle,
  Eye,
  X,
  ArrowUp,
  ArrowDown,
} from "lucide-react";

const bioLogoSpec = {
  ratio: "1/1",
  width: 400,
  height: 400,
  label: "Foto de Perfil del Link en Bio",
  hint: "La foto de perfil se recorta en círculo. Sube una foto cuadrada.",
  tolerance: 0.15,
};

const bioBannerSpec = {
  ratio: "16/9",
  width: 1200,
  height: 675,
  label: "Portada del Link en Bio",
  hint: "La portada aparece en la parte superior en celulares.",
  tolerance: 0.2,
};

const bioBgImageSpec = {
  ratio: "9/16",
  width: 1080,
  height: 1920,
  label: "Imagen de Fondo del Link en Bio",
  hint: "Se recomienda una imagen vertical de alta calidad.",
  tolerance: 0.25,
};

/**
 * @file admin.link-bio.tsx
 * @description Editor de la página Link en Bio (/admin/link-bio) — rediseño F67 Parte 1 · PR 2.
 * Mantiene `isDirty` real frente al último estado guardado, barra fija móvil con Vista previa,
 * confirmación al salir con cambios sin guardar, y mensajes en español cotidiano.
 */

export const Route = createFileRoute("/admin/link-bio")({
  component: LinkBioPage,
});

function LinkBioPage() {
  const id = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === id) ?? s.stores[0]);
  const update = useApp((s) => s.updateStore);

  const [syncedBaseline, setSyncedBaseline] = useState<LinkBioFormSnapshot | null>(() =>
    store ? extractLinkBioFormSnapshot(store) : null,
  );
  const [loadedStoreId, setLoadedStoreId] = useState<string | null>(store?.id ?? null);

  const [bioDescription, setBioDescription] = useState(store?.bioDescription || "");
  const [bioLinksEnabled, setBioLinksEnabled] = useState(store?.bioLinksEnabled ?? false);
  const [bioLogo, setBioLogo] = useState(store?.bioLogo || "");
  const [bioBanner, setBioBanner] = useState(store?.bioBanner || "");
  const [bioTheme, setBioTheme] = useState(store?.bioTheme || "default");
  const [bioTypography, setBioTypography] = useState(store?.bioTypography || "sans");
  const [showCatalogButton, setShowCatalogButton] = useState<boolean>(
    store?.bioShowCatalogButton ?? (store?.bioTypography || "sans") === "serif",
  );
  const [bioButtonStyle, setBioButtonStyle] = useState(store?.bioButtonStyle || "pill-solid");
  const [bioButtonColor, setBioButtonColor] = useState(store?.bioButtonColor || "");
  const [bioButtonTextColor, setBioButtonTextColor] = useState(store?.bioButtonTextColor || "");
  const [bioBgImage, setBioBgImage] = useState(store?.bioBgImage || "");
  const [bioBgColor, setBioBgColor] = useState(store?.bioBgColor || "#0f172a");

  const [activeEditTab, setActiveEditTab] = useState<"contenido" | "apariencia" | "ubicacion">(
    "contenido",
  );
  const [activeBgTab, setActiveBgTab] = useState<"color" | "image">(
    store?.bioBgImage ? "image" : "color",
  );

  const [customLinks, setCustomLinks] = useState<QuickLink[]>(() => store?.quickLinks ?? []);
  const [locationAddress, setLocationAddress] = useState(store?.locationAddress || "");
  const [locationLat, setLocationLat] = useState<number | undefined>(store?.locationLat);
  const [locationLng, setLocationLng] = useState<number | undefined>(store?.locationLng);
  const [showMap, setShowMap] = useState<boolean>(store?.showMap ?? true);

  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [newLinkIcon, setNewLinkIcon] = useState("");

  const [copiedBio, setCopiedBio] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [suggestions, setSuggestions] = useState<
    { display_name: string; lat: string; lon: string }[]
  >([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const lastSelectedAddress = useRef<string>(store?.locationAddress || "");

  const [mapElement, setMapElement] = useState<HTMLDivElement | null>(null);
  const mapRef = useCallback((node: HTMLDivElement | null) => {
    setMapElement(node);
  }, []);
  const mapInstance = useRef<any>(null);
  const markerInstance = useRef<any>(null);

  const currentSnapshot: LinkBioFormSnapshot = useMemo(
    () => ({
      bioDescription,
      bioLinksEnabled,
      customLinks,
      locationAddress,
      locationLat: locationLat ?? null,
      locationLng: locationLng ?? null,
      showMap,
      bioLogo,
      bioBanner,
      bioTheme,
      bioTypography,
      showCatalogButton,
      bioButtonStyle,
      bioButtonColor,
      bioButtonTextColor,
      bioBgImage,
      bioBgColor,
    }),
    [
      bioDescription,
      bioLinksEnabled,
      customLinks,
      locationAddress,
      locationLat,
      locationLng,
      showMap,
      bioLogo,
      bioBanner,
      bioTheme,
      bioTypography,
      showCatalogButton,
      bioButtonStyle,
      bioButtonColor,
      bioButtonTextColor,
      bioBgImage,
      bioBgColor,
    ],
  );

  const isDirty = useMemo(
    () => isLinkBioStateDirty(currentSnapshot, syncedBaseline),
    [currentSnapshot, syncedBaseline],
  );

  const { unsavedDialog } = useUnsavedChangesGuard({
    isDirty: isDirty && !saving,
  });

  /* Carga inicial, cambio de tienda y resincronización SWR mientras no haya cambios sin guardar */
  useEffect(() => {
    if (!store) return;
    const incoming = extractLinkBioFormSnapshot(store);
    const storeChanged = loadedStoreId !== store.id;
    const incomingChanged =
      !syncedBaseline ||
      serializeLinkBioSnapshot(incoming) !== serializeLinkBioSnapshot(syncedBaseline);

    if (storeChanged || (!isDirty && !saving && incomingChanged)) {
      setBioDescription(incoming.bioDescription);
      setBioLinksEnabled(incoming.bioLinksEnabled);
      setLocationAddress(incoming.locationAddress);
      lastSelectedAddress.current = incoming.locationAddress;
      setLocationLat(incoming.locationLat ?? undefined);
      setLocationLng(incoming.locationLng ?? undefined);
      setShowMap(incoming.showMap);
      setBioLogo(incoming.bioLogo);
      setBioBanner(incoming.bioBanner);
      setBioTheme(incoming.bioTheme);
      setBioTypography(incoming.bioTypography);
      setShowCatalogButton(incoming.showCatalogButton);
      setBioButtonStyle(incoming.bioButtonStyle);
      setBioButtonColor(incoming.bioButtonColor);
      setBioButtonTextColor(incoming.bioButtonTextColor);
      setBioBgImage(incoming.bioBgImage);
      setBioBgColor(incoming.bioBgColor);
      setActiveBgTab(incoming.bioBgImage ? "image" : "color");
      setCustomLinks(incoming.customLinks);
      setSyncedBaseline(incoming);
      setLoadedStoreId(store.id);
    }
  }, [store, loadedStoreId, syncedBaseline, isDirty, saving]);

  useEffect(() => {
    loadFontOnDemand(bioTypography);
  }, [bioTypography]);

  /* Autocompletado de direcciones con OpenStreetMap */
  useEffect(() => {
    if (
      !locationAddress.trim() ||
      locationAddress.length < 4 ||
      locationAddress === lastSelectedAddress.current
    ) {
      setSuggestions([]);
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      setLoadingSuggestions(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(locationAddress)}&limit=5&addressdetails=1&accept-language=es&email=soporte@dizi.la`,
        );
        const data = await res.json();
        setSuggestions(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error("Error fetching address suggestions:", error);
        toast.error("No pudimos buscar sugerencias de dirección en este momento.");
      } finally {
        setLoadingSuggestions(false);
      }
    }, 600);

    return () => clearTimeout(delayDebounceFn);
  }, [locationAddress]);

  const handleSelectSuggestion = (sug: { display_name: string; lat: string; lon: string }) => {
    const lat = parseFloat(sug.lat);
    const lng = parseFloat(sug.lon);

    lastSelectedAddress.current = sug.display_name;
    setLocationAddress(sug.display_name);
    setLocationLat(lat);
    setLocationLng(lng);
    setSuggestions([]);

    if (mapInstance.current && markerInstance.current) {
      mapInstance.current.setView([lat, lng], 16);
      markerInstance.current.setLatLng([lat, lng]);
    }
  };

  /* Mapa interactivo Leaflet */
  useEffect(() => {
    if (!bioLinksEnabled || activeEditTab !== "ubicacion" || !mapElement) {
      if (mapInstance.current) {
        try {
          mapInstance.current.remove();
        } catch (e) {
          console.error("Error removing map instance:", e);
        }
        mapInstance.current = null;
        markerInstance.current = null;
      }
      return;
    }
    const timer = setTimeout(async () => {
      try {
        if (!mapElement) return;

        const LModule = await import("leaflet");
        const L = (LModule as any).default || LModule;
        await import("leaflet/dist/leaflet.css");

        if (mapElement.classList.contains("leaflet-container")) {
          mapElement.innerHTML = "";
          mapElement.className =
            "h-[230px] w-full rounded-xl border border-border/40 shadow-inner relative z-10 bg-muted/30 overflow-hidden";
        }

        delete (L.Icon.Default.prototype as any)._getIconUrl;
        L.Icon.Default.mergeOptions({
          iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
          iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
          shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
        });

        const defaultLat = locationLat || -12.046374;
        const defaultLng = locationLng || -77.042793;

        if (!mapInstance.current && mapElement) {
          const map = L.map(mapElement).setView([defaultLat, defaultLng], 14);
          L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: '&copy; <a href="https://openstreetmap.org">OSM</a>',
          }).addTo(map);
          const marker = L.marker([defaultLat, defaultLng], { draggable: true }).addTo(map);

          marker.on("dragend", () => {
            const latLng = marker.getLatLng();
            setLocationLat(Number(latLng.lat.toFixed(6)));
            setLocationLng(Number(latLng.lng.toFixed(6)));
          });

          map.on("click", (e: any) => {
            marker.setLatLng(e.latlng);
            setLocationLat(Number(e.latlng.lat.toFixed(6)));
            setLocationLng(Number(e.latlng.lng.toFixed(6)));
          });

          mapInstance.current = map;
          markerInstance.current = marker;

          map.invalidateSize();
          setTimeout(() => {
            if (mapInstance.current) {
              mapInstance.current.invalidateSize();
            }
          }, 200);
        }
      } catch (error) {
        console.error("Error loading Leaflet map:", error);
        toast.error(getMapErrorMessage());
      }
    }, 150);
    return () => {
      clearTimeout(timer);
      if (mapInstance.current) {
        try {
          mapInstance.current.remove();
        } catch (e) {
          console.error("Error removing map instance in cleanup:", e);
        }
        mapInstance.current = null;
        markerInstance.current = null;
      }
    };
  }, [bioLinksEnabled, loadedStoreId, activeEditTab, mapElement]);

  useEffect(() => {
    if (activeEditTab === "ubicacion" && mapInstance.current) {
      const timer = setTimeout(() => {
        if (mapInstance.current) {
          mapInstance.current.invalidateSize();
        }
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [activeEditTab]);

  if (!store) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground font-medium">Cargando Link en Bio...</p>
        </div>
      </div>
    );
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://dizi.idenza.site";
  const bioUrl = formatLinkBioUrl(origin, store.slug);
  const hasWhatsAppPhone = Boolean(store.phone && store.phone.trim());
  const isSemilla = getEffectivePlan(store) === "semilla";
  const hasPremiumBio = canUsePremiumBioFeatures(store);
  const maxBioLinks = getBioLinksLimit(store);

  const blockingIssue = getLinkBioBlockingIssue({
    customLinks,
    store,
  });

  const scrollToIssue = (issue: LinkBioBlockingIssue) => {
    if (issue.tab && activeEditTab !== issue.tab) {
      setActiveEditTab(issue.tab);
    }
    setTimeout(() => {
      const el = document.getElementById(issue.fieldId);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const focusable = el.querySelector<HTMLElement>("input, textarea, select, button");
      focusable?.focus({ preventScroll: true });
    }, 50);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBio(true);
      setTimeout(() => setCopiedBio(false), 2000);
      toast.info("Enlace copiado al portapapeles");
    } catch {
      toast.error("No se pudo copiar el enlace. Cópialo manualmente.");
    }
  };

  const handleAddLink = () => {
    if (isSemilla && customLinks.length >= maxBioLinks) {
      toast.error(
        `Tu plan actual permite hasta ${maxBioLinks} enlaces. Mejora tu plan para agregar más.`,
      );
      return;
    }
    if (!newLinkLabel.trim() || !newLinkUrl.trim()) {
      toast.error("Escribe el título y el enlace del botón");
      return;
    }

    const formattedUrl = formatNewBioLinkUrl(newLinkLabel, newLinkUrl);
    setCustomLinks([
      ...customLinks,
      {
        label: newLinkLabel.trim(),
        url: formattedUrl,
        iconName: newLinkIcon || undefined,
      },
    ]);
    setNewLinkLabel("");
    setNewLinkUrl("");
    setNewLinkIcon("");
  };

  const handleThumbnailUpload = async (idx: number, file?: File) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.error("La imagen es muy pesada (máximo 50 MB)");
      return;
    }
    try {
      const base64 = await convertImageToWebP(file, 120, 0.8);
      setCustomLinks((prev) =>
        prev.map((item, i) => (i === idx ? { ...item, thumbnailUrl: base64 } : item)),
      );
      toast.info("Imagen lista. Pulsa Guardar cambios");
    } catch {
      toast.error("No se pudo procesar la imagen.");
    }
  };

  const save = async () => {
    const currentBlocking = getLinkBioBlockingIssue({ customLinks, store });
    if (currentBlocking) {
      toast.error(currentBlocking.message);
      scrollToIssue(currentBlocking);
      return;
    }

    setSaving(true);
    try {
      await update(store.id, {
        bioDescription: bioDescription.trim(),
        bioLinksEnabled,
        quickLinks: customLinks.map((l) => ({
          ...l,
          label: l.label.trim(),
          url: l.url.trim(),
        })),
        locationAddress: locationAddress.trim(),
        locationLat,
        locationLng,
        showMap,
        bioLogo: bioLogo || null,
        bioBanner: bioBanner || null,
        bioTheme,
        bioTypography,
        bioShowCatalogButton: showCatalogButton,
        bioButtonStyle,
        bioButtonColor: bioButtonColor || null,
        bioButtonTextColor: bioButtonTextColor || null,
        bioBgImage: bioBgImage || null,
        bioBgColor: bioBgColor || null,
      });

      const updatedStore = useApp.getState().stores.find((st) => st.id === store.id);
      if (updatedStore) {
        const nextBaseline = extractLinkBioFormSnapshot(updatedStore);
        setBioLogo(nextBaseline.bioLogo);
        setBioBanner(nextBaseline.bioBanner);
        setBioBgImage(nextBaseline.bioBgImage);
        setCustomLinks(nextBaseline.customLinks);
        setSyncedBaseline(nextBaseline);
      } else {
        setSyncedBaseline(currentSnapshot);
      }

      toast.success("Link en Bio guardado correctamente");
    } catch (err) {
      toast.error(classifySaveError(err, { context: "store" }).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-6xl w-full mx-auto px-2 sm:px-4 pb-28 lg:pb-10 overflow-x-hidden">
      {/* Cabecera unificada F54/F67 */}
      <PanelHero
        title="Link en Bio"
        subtitle="Tu tarjeta digital con tus redes, enlaces y ubicación para compartir en Instagram o TikTok."
        badge={isDirty ? "Cambios sin guardar" : undefined}
      />

      {/* Enlace público del Link en Bio */}
      <Card className="border border-border/50 rounded-xl bg-card shadow-sm overflow-hidden bg-gradient-to-br from-card via-card to-primary/[0.01]">
        <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-2 flex-1 w-full min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Tu enlace para compartir
              </span>
              {bioLinksEnabled ? (
                <span className="text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 px-2.5 py-0.5 rounded-full border border-emerald-200/70 font-bold uppercase tracking-wider">
                  Activo
                </span>
              ) : (
                <span className="text-[10px] text-muted-foreground bg-muted px-2.5 py-0.5 rounded-full border border-border/50 font-bold uppercase tracking-wider">
                  Inactivo
                </span>
              )}
            </div>

            <div
              className={cn(
                "flex items-center justify-between gap-2 bg-muted/20 hover:bg-muted/30 transition-colors rounded-xl px-3 py-1.5 border border-border/40 max-w-xl",
                !bioLinksEnabled && "opacity-60",
              )}
            >
              <span className="truncate select-all font-mono text-xs font-semibold text-foreground/85 flex-1 min-w-0">
                {bioUrl}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  disabled={!bioLinksEnabled}
                  onClick={() => copyText(bioUrl)}
                  variant="ghost"
                  size="icon"
                  aria-label="Copiar enlace de tu Link en Bio"
                  data-testid="copy-link-bio-btn"
                  className="h-11 w-11 rounded-lg text-muted-foreground hover:text-primary transition-colors shrink-0 cursor-pointer"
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
                  aria-label="Abrir tu Link en Bio en una pestaña nueva"
                  className={cn(
                    "h-11 w-11 rounded-lg hover:bg-muted/40 flex items-center justify-center text-muted-foreground hover:text-primary transition-colors shrink-0",
                    !bioLinksEnabled && "pointer-events-none opacity-50",
                  )}
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Grilla principal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: formulario por pestañas */}
        <div className="lg:col-span-7 space-y-5">
          <Card className="border-border/50 shadow-sm overflow-visible rounded-xl">
            <CardContent className="p-4 sm:p-6 space-y-6">
              {/* Toggle Habilitación */}
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-border/40">
                <div className="flex items-center gap-1.5">
                  <Label
                    htmlFor="link-bio-enabled-switch"
                    className="text-sm font-semibold text-foreground cursor-pointer"
                  >
                    Activar Link en Bio
                  </Label>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="Más información sobre Activar Link en Bio"
                        className="h-11 w-11 -my-3 flex items-center justify-center text-muted-foreground/50 hover:text-muted-foreground transition-colors cursor-help"
                      >
                        <HelpCircle className="h-4 w-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      Activa tu página de enlaces con redes sociales, presentación y mapa del
                      negocio.
                    </TooltipContent>
                  </Tooltip>
                </div>
                <Switch
                  id="link-bio-enabled-switch"
                  aria-label="Activar Link en Bio"
                  checked={bioLinksEnabled}
                  onCheckedChange={setBioLinksEnabled}
                />
              </div>

              {bioLinksEnabled ? (
                <div className="space-y-4">
                  <Tabs
                    value={activeEditTab}
                    onValueChange={(v) =>
                      setActiveEditTab(v as "contenido" | "apariencia" | "ubicacion")
                    }
                    className="w-full"
                  >
                    <TabsList className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground w-full grid grid-cols-3 mb-5">
                      <TabsTrigger
                        value="contenido"
                        className="min-h-[38px] flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>Contenido</span>
                      </TabsTrigger>
                      <TabsTrigger
                        value="apariencia"
                        className="min-h-[38px] flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer"
                      >
                        <Palette className="h-3.5 w-3.5" />
                        <span>Apariencia</span>
                      </TabsTrigger>
                      <TabsTrigger
                        value="ubicacion"
                        className="min-h-[38px] flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        <span>Ubicación</span>
                      </TabsTrigger>
                    </TabsList>

                    {/* ──────────────── TAB 1: CONTENIDO ──────────────── */}
                    <TabsContent
                      value="contenido"
                      className="space-y-5 mt-2 animate-in fade-in duration-300"
                    >
                      {/* Presentación corta */}
                      <div className="space-y-1.5">
                        <Label
                          htmlFor="link-bio-description"
                          className="text-xs font-bold text-muted-foreground uppercase tracking-wider block"
                        >
                          Presentación corta
                        </Label>
                        <textarea
                          id="link-bio-description"
                          value={bioDescription}
                          onChange={(e) => setBioDescription(e.target.value)}
                          placeholder="Ej: Envíos a todo el país. Horario: Lunes a Sábado de 9:00 a. m. a 8:00 p. m."
                          className="w-full min-h-[96px] rounded-lg border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                        />
                      </div>

                      {/* Enlaces */}
                      <div
                        id="link-bio-links-section"
                        className="space-y-4 pt-4 border-t border-border/30"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                            Tus enlaces
                          </Label>
                          {isSemilla && (
                            <span className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-200/60 font-bold uppercase tracking-wider">
                              {customLinks.length}/{maxBioLinks} Enlaces
                            </span>
                          )}
                        </div>

                        {/* WhatsApp automático */}
                        <div className="bg-muted/30 border border-border/50 p-3 rounded-xl flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Phone
                              className={cn(
                                "h-4 w-4 shrink-0",
                                hasWhatsAppPhone ? "text-emerald-600" : "text-amber-600",
                              )}
                            />
                            <div className="min-w-0">
                              <p className="text-muted-foreground text-xs">
                                WhatsApp de la tienda:{" "}
                                <span className="font-bold text-foreground">
                                  {hasWhatsAppPhone
                                    ? formatPhoneDisplay(store.phone, store.countryIso)
                                    : "Sin configurar"}
                                </span>
                              </p>
                              {!hasWhatsAppPhone && (
                                <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                                  Agrega tu WhatsApp en{" "}
                                  <Link
                                    to="/admin/configuracion"
                                    className="underline font-bold hover:opacity-80"
                                  >
                                    Configuración
                                  </Link>{" "}
                                  para mostrar el botón automático.
                                </p>
                              )}
                            </div>
                          </div>
                          <span
                            data-testid="link-bio-whatsapp-status"
                            className={cn(
                              "text-[10px] font-bold px-2.5 py-0.5 rounded-full border shrink-0",
                              hasWhatsAppPhone
                                ? "text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25"
                                : "text-amber-800 dark:text-amber-300 bg-amber-500/10 border-amber-500/25",
                            )}
                          >
                            {hasWhatsAppPhone ? "Activo" : "Sin número"}
                          </span>
                        </div>

                        {/* Botón "Ver Catálogo" */}
                        <div className="bg-muted/[0.03] border border-border/40 p-3 rounded-xl flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <LayoutGrid className="h-4 w-4 text-primary shrink-0" />
                            <p className="text-muted-foreground text-xs">
                              Botón{" "}
                              <span className="font-bold text-foreground">"Ver Catálogo"</span>:
                              baja directo a tus productos
                            </p>
                          </div>
                          <Switch
                            aria-label='Botón "Ver Catálogo"'
                            checked={showCatalogButton}
                            onCheckedChange={setShowCatalogButton}
                          />
                        </div>

                        {/* Agregar nuevo enlace */}
                        <div className="bg-muted/[0.04] p-4 rounded-xl border border-border/50 space-y-3">
                          <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                            Agregar nuevo enlace
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                              <Label
                                htmlFor="new-bio-link-label"
                                className="text-xs text-muted-foreground font-medium"
                              >
                                Texto del botón
                              </Label>
                              <Input
                                id="new-bio-link-label"
                                value={newLinkLabel}
                                onChange={(e) => setNewLinkLabel(e.target.value)}
                                placeholder="Ej: Síguenos en Instagram"
                                className="h-11 bg-transparent rounded-lg text-sm"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label
                                htmlFor="new-bio-link-url"
                                className="text-xs text-muted-foreground font-medium"
                              >
                                Enlace (URL)
                              </Label>
                              <Input
                                id="new-bio-link-url"
                                value={newLinkUrl}
                                onChange={(e) => setNewLinkUrl(e.target.value)}
                                placeholder="Ej: instagram.com/mitienda"
                                className="h-11 bg-transparent rounded-lg text-sm"
                              />
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between border-t border-border/20 pt-3">
                            <div className="flex items-center gap-2">
                              <Label
                                htmlFor="new-bio-link-icon"
                                className="text-xs text-muted-foreground font-semibold shrink-0"
                              >
                                Ícono (opcional):
                              </Label>
                              <select
                                id="new-bio-link-icon"
                                aria-label="Ícono del nuevo enlace"
                                value={newLinkIcon}
                                onChange={(e) => setNewLinkIcon(e.target.value)}
                                className="text-xs bg-card border rounded-lg px-2.5 h-11 text-foreground outline-none flex-1 sm:flex-initial"
                              >
                                {BIO_ICON_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {isSemilla && customLinks.length >= maxBioLinks ? (
                              <div className="flex flex-col items-end gap-1.5 w-full sm:w-auto shrink-0">
                                <Button
                                  type="button"
                                  disabled
                                  className="w-full sm:w-auto text-xs font-bold gap-1.5 min-h-[44px] bg-zinc-100 text-zinc-400 border border-zinc-200 cursor-not-allowed dark:bg-zinc-800 dark:border-zinc-700"
                                >
                                  <Lock className="h-3.5 w-3.5" />
                                  Añadir enlace
                                </Button>
                                <span className="text-xs text-amber-700 dark:text-amber-400 font-medium block text-right leading-tight max-w-[260px]">
                                  Límite de tu plan alcanzado.{" "}
                                  <Link
                                    to="/admin/plan"
                                    data-testid="upgrade-link-bio-limit"
                                    className="underline font-bold hover:opacity-80"
                                  >
                                    Mejorar plan
                                  </Link>{" "}
                                  para añadir enlaces ilimitados.
                                </span>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                onClick={handleAddLink}
                                data-testid="add-bio-link-btn"
                                className="min-h-[44px] font-bold px-5 w-full sm:w-auto cursor-pointer rounded-lg text-xs"
                              >
                                <Plus className="h-4 w-4 mr-1.5" /> Añadir enlace
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Lista de enlaces */}
                        <div className="space-y-3 pt-2">
                          {customLinks.length === 0 ? (
                            <div className="text-center py-6 border border-dashed rounded-xl bg-muted/5">
                              <p className="text-xs text-muted-foreground">
                                Todavía no agregaste enlaces. Añade el primero arriba.
                              </p>
                            </div>
                          ) : (
                            customLinks.map((link, idx) => {
                              const { platform } = getBioPlatformInfo(link);
                              const badgeLabel = getBioPlatformBadgeLabel(platform);
                              const isMissingLabel = !link.label.trim();
                              const isMissingUrl = !link.url.trim();

                              return (
                                <div
                                  key={idx}
                                  id={`link-bio-item-${idx}`}
                                  data-testid={`link-bio-card-${idx}`}
                                  className="bg-card border border-border/60 rounded-xl p-3.5 sm:p-4 shadow-sm space-y-3"
                                >
                                  <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary shrink-0 uppercase">
                                        {platform === "custom"
                                          ? (link.label || "E").charAt(0)
                                          : platform.charAt(0)}
                                      </div>
                                      <span className="text-xs font-bold text-foreground truncate">
                                        {link.label || "Enlace sin título"}
                                      </span>
                                      <span className="text-[10px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full border border-border/40 shrink-0">
                                        {badgeLabel}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        disabled={idx === 0}
                                        aria-label={`Subir enlace ${link.label || idx + 1}`}
                                        onClick={() => {
                                          const updated = [...customLinks];
                                          const temp = updated[idx];
                                          updated[idx] = updated[idx - 1];
                                          updated[idx - 1] = temp;
                                          setCustomLinks(updated);
                                        }}
                                        className="h-11 w-11 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-lg cursor-pointer"
                                      >
                                        <ArrowUp className="h-4 w-4" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        disabled={idx === customLinks.length - 1}
                                        aria-label={`Bajar enlace ${link.label || idx + 1}`}
                                        onClick={() => {
                                          const updated = [...customLinks];
                                          const temp = updated[idx];
                                          updated[idx] = updated[idx + 1];
                                          updated[idx + 1] = temp;
                                          setCustomLinks(updated);
                                        }}
                                        className="h-11 w-11 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-lg cursor-pointer"
                                      >
                                        <ArrowDown className="h-4 w-4" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Eliminar enlace ${link.label || idx + 1}`}
                                        onClick={() => {
                                          setCustomLinks(customLinks.filter((_, i) => i !== idx));
                                        }}
                                        className="h-11 w-11 text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </div>
                                  </div>

                                  {/* Edición inline */}
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1">
                                      <Label
                                        htmlFor={`link-label-${idx}`}
                                        className="text-xs text-muted-foreground font-semibold"
                                      >
                                        Título del enlace
                                      </Label>
                                      <Input
                                        id={`link-label-${idx}`}
                                        value={link.label}
                                        aria-invalid={isMissingLabel}
                                        onChange={(e) => {
                                          const updated = [...customLinks];
                                          updated[idx] = { ...link, label: e.target.value };
                                          setCustomLinks(updated);
                                        }}
                                        className={cn(
                                          "h-11 bg-transparent text-sm rounded-lg",
                                          isMissingLabel &&
                                            "border-destructive focus-visible:ring-destructive",
                                        )}
                                      />
                                      {isMissingLabel && (
                                        <p role="alert" className="text-xs text-destructive">
                                          Escribe un título para este enlace
                                        </p>
                                      )}
                                    </div>
                                    <div className="space-y-1">
                                      <Label
                                        htmlFor={`link-url-${idx}`}
                                        className="text-xs text-muted-foreground font-semibold"
                                      >
                                        Enlace (URL)
                                      </Label>
                                      <Input
                                        id={`link-url-${idx}`}
                                        value={link.url}
                                        aria-invalid={isMissingUrl}
                                        onChange={(e) => {
                                          const updated = [...customLinks];
                                          updated[idx] = { ...link, url: e.target.value };
                                          setCustomLinks(updated);
                                        }}
                                        className={cn(
                                          "h-11 bg-transparent text-sm rounded-lg",
                                          isMissingUrl &&
                                            "border-destructive focus-visible:ring-destructive",
                                        )}
                                      />
                                      {isMissingUrl && (
                                        <p role="alert" className="text-xs text-destructive">
                                          Escribe la dirección de este enlace
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  {/* Ícono e imagen pequeña */}
                                  <div className="grid gap-3 sm:grid-cols-2 pt-1">
                                    <div className="space-y-1">
                                      <Label
                                        htmlFor={`link-icon-${idx}`}
                                        className="text-xs text-muted-foreground font-semibold block"
                                      >
                                        Ícono
                                      </Label>
                                      <select
                                        id={`link-icon-${idx}`}
                                        value={link.iconName || ""}
                                        onChange={(e) => {
                                          const updated = [...customLinks];
                                          updated[idx] = {
                                            ...link,
                                            iconName: e.target.value || undefined,
                                          };
                                          setCustomLinks(updated);
                                        }}
                                        className="w-full text-xs bg-card border rounded-lg px-2.5 h-11 text-foreground outline-none"
                                      >
                                        {BIO_ICON_OPTIONS.map((opt) => (
                                          <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="space-y-1">
                                      <Label className="text-xs text-muted-foreground font-semibold block">
                                        Imagen pequeña (opcional)
                                      </Label>
                                      <div className="flex items-center gap-2">
                                        <div className="h-11 w-11 rounded-full border bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                                          {link.thumbnailUrl ? (
                                            <img
                                              src={link.thumbnailUrl}
                                              alt={link.label || "Imagen del enlace"}
                                              className="h-full w-full object-cover"
                                            />
                                          ) : (
                                            <Link2
                                              className="h-4 w-4 text-muted-foreground"
                                              aria-hidden="true"
                                            />
                                          )}
                                        </div>
                                        <input
                                          type="file"
                                          accept="image/*"
                                          id={`thumb-upload-${idx}`}
                                          className="sr-only"
                                          onChange={async (e) => {
                                            const file = e.target.files?.[0];
                                            await handleThumbnailUpload(idx, file);
                                            e.target.value = "";
                                          }}
                                        />
                                        <label
                                          htmlFor={`thumb-upload-${idx}`}
                                          className="text-xs font-semibold border rounded-lg px-3 min-h-[44px] flex items-center justify-center bg-card hover:bg-muted/30 cursor-pointer transition-colors"
                                        >
                                          Subir foto
                                        </label>
                                        {link.thumbnailUrl && (
                                          <button
                                            type="button"
                                            aria-label={`Quitar imagen del enlace ${link.label || idx + 1}`}
                                            onClick={() => {
                                              const updated = [...customLinks];
                                              const item = { ...updated[idx] };
                                              delete item.thumbnailUrl;
                                              updated[idx] = item;
                                              setCustomLinks(updated);
                                            }}
                                            className="text-xs text-destructive hover:underline font-bold min-h-[44px] px-2 cursor-pointer"
                                          >
                                            Quitar
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Colores personalizados por botón (planes pagos) */}
                                  {hasPremiumBio && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/30">
                                      <div className="space-y-1">
                                        <span className="text-[11px] text-muted-foreground font-bold uppercase tracking-wider">
                                          Fondo de este botón
                                        </span>
                                        <div className="flex items-center gap-2 border rounded-lg px-2 bg-muted/10 min-h-[44px]">
                                          <input
                                            type="color"
                                            aria-label={`Color de fondo de ${link.label || idx + 1}`}
                                            value={link.bgColor || "#000000"}
                                            onChange={(e) => {
                                              const updated = [...customLinks];
                                              updated[idx] = { ...link, bgColor: e.target.value };
                                              setCustomLinks(updated);
                                            }}
                                            className="h-7 w-7 rounded cursor-pointer border shrink-0"
                                          />
                                          <span className="text-xs font-mono truncate">
                                            {link.bgColor || "Por defecto"}
                                          </span>
                                          {link.bgColor && (
                                            <button
                                              type="button"
                                              aria-label={`Restablecer color de fondo de ${link.label || idx + 1}`}
                                              onClick={() => {
                                                const updated = [...customLinks];
                                                const item = { ...updated[idx] };
                                                delete item.bgColor;
                                                updated[idx] = item;
                                                setCustomLinks(updated);
                                              }}
                                              className="text-xs text-destructive ml-auto hover:underline font-semibold min-h-[44px] px-2 cursor-pointer"
                                            >
                                              Restablecer
                                            </button>
                                          )}
                                        </div>
                                      </div>

                                      <div className="space-y-1">
                                        <span className="text-[11px] text-muted-foreground font-bold uppercase tracking-wider">
                                          Texto de este botón
                                        </span>
                                        <div className="flex items-center gap-2 border rounded-lg px-2 bg-muted/10 min-h-[44px]">
                                          <input
                                            type="color"
                                            aria-label={`Color de texto de ${link.label || idx + 1}`}
                                            value={link.textColor || "#ffffff"}
                                            onChange={(e) => {
                                              const updated = [...customLinks];
                                              updated[idx] = { ...link, textColor: e.target.value };
                                              setCustomLinks(updated);
                                            }}
                                            className="h-7 w-7 rounded cursor-pointer border shrink-0"
                                          />
                                          <span className="text-xs font-mono truncate">
                                            {link.textColor || "Por defecto"}
                                          </span>
                                          {link.textColor && (
                                            <button
                                              type="button"
                                              aria-label={`Restablecer color de texto de ${link.label || idx + 1}`}
                                              onClick={() => {
                                                const updated = [...customLinks];
                                                const item = { ...updated[idx] };
                                                delete item.textColor;
                                                updated[idx] = item;
                                                setCustomLinks(updated);
                                              }}
                                              className="text-xs text-destructive ml-auto hover:underline font-semibold min-h-[44px] px-2 cursor-pointer"
                                            >
                                              Restablecer
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </TabsContent>

                    {/* ──────────────── TAB 2: APARIENCIA ──────────────── */}
                    <TabsContent
                      value="apariencia"
                      className="space-y-5 mt-2 animate-in fade-in duration-300"
                    >
                      {/* Tipografía */}
                      <div className="space-y-3">
                        <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                          Tipo de letra
                        </Label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {BIO_TYPOGRAPHY_OPTIONS.map((t) => {
                            const isSelected = bioTypography === t.id;
                            const isLocked = t.isPremium && !hasPremiumBio;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                  if (isLocked) {
                                    toast.error(
                                      `El estilo "${t.name}" es exclusivo de Emprendedor o superior.`,
                                    );
                                    return;
                                  }
                                  setBioTypography(t.id);
                                }}
                                className={cn(
                                  "flex flex-col text-left p-3 min-h-[44px] rounded-xl border transition-all hover:scale-[1.01] gap-1 relative cursor-pointer",
                                  isSelected
                                    ? "border-primary ring-2 ring-primary/20 bg-primary/5 shadow-sm"
                                    : "border-border bg-card/40",
                                )}
                              >
                                <div className="flex items-center justify-between w-full gap-1">
                                  <span className="text-xs font-extrabold text-foreground">
                                    {t.name}
                                  </span>
                                  {isLocked && (
                                    <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                  )}
                                </div>
                                <span className="text-[11px] text-muted-foreground leading-snug font-normal">
                                  {t.desc}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Fotos del Link en Bio */}
                      <div className="space-y-3 border-t border-border/40 pt-4">
                        <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                          Fotos del Link en Bio
                        </Label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-2 flex flex-col">
                            <Label className="text-xs text-muted-foreground font-bold">
                              Foto de perfil especial
                            </Label>
                            <ImageUploadGuided
                              value={bioLogo}
                              onChange={setBioLogo}
                              spec={bioLogoSpec}
                              label="Subir foto de perfil"
                            />
                            <div className="flex flex-wrap gap-2">
                              {store.logo && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => {
                                    setBioLogo(store.logo || "");
                                    toast.info(
                                      "Foto de perfil lista. Pulsa Guardar cambios para aplicarla.",
                                    );
                                  }}
                                  className="min-h-[44px] text-xs font-bold cursor-pointer"
                                >
                                  <Copy className="h-3.5 w-3.5 mr-1.5" /> Usar logo de mi tienda
                                </Button>
                              )}
                              {bioLogo && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => setBioLogo("")}
                                  aria-label="Quitar foto de perfil del Link en Bio"
                                  className="min-h-[44px] text-xs font-semibold text-destructive hover:text-destructive border-destructive/30 cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5 mr-1" /> Quitar
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="space-y-2 flex flex-col">
                            <Label className="text-xs text-muted-foreground font-bold">
                              Foto de portada especial
                            </Label>
                            <ImageUploadGuided
                              value={bioBanner}
                              onChange={setBioBanner}
                              spec={bioBannerSpec}
                              label="Subir foto de portada"
                            />
                            <div className="flex flex-wrap gap-2">
                              {store.bannerImage && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => {
                                    setBioBanner(store.bannerImage || "");
                                    toast.info(
                                      "Foto de portada lista. Pulsa Guardar cambios para aplicarla.",
                                    );
                                  }}
                                  className="min-h-[44px] text-xs font-bold cursor-pointer"
                                >
                                  <Copy className="h-3.5 w-3.5 mr-1.5" /> Usar portada de mi tienda
                                </Button>
                              )}
                              {bioBanner && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => setBioBanner("")}
                                  aria-label="Quitar foto de portada del Link en Bio"
                                  className="min-h-[44px] text-xs font-semibold text-destructive hover:text-destructive border-destructive/30 cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5 mr-1" /> Quitar
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Tema de fondo */}
                      <div className="space-y-3 border-t border-border/40 pt-4">
                        <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                          Tema de fondo
                        </Label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {BIO_THEME_OPTIONS.map((t) => {
                            const isSelected = bioTheme === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setBioTheme(t.id)}
                                className={cn(
                                  "flex flex-col items-center justify-center p-2.5 min-h-[44px] rounded-xl border text-center transition-all hover:scale-[1.02] gap-1.5 cursor-pointer",
                                  isSelected
                                    ? "border-primary ring-2 ring-primary/20 bg-primary/5 shadow-sm"
                                    : "border-border bg-card/40",
                                )}
                              >
                                <div className={cn("h-4 w-full rounded-md shadow-inner", t.bg)} />
                                <span className="text-[11px] font-bold text-foreground truncate w-full">
                                  {t.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {bioTheme === "custom" && (
                          <div className="mt-3 bg-muted/[0.04] border border-border/40 p-4 rounded-xl space-y-4 animate-in slide-in-from-top-2 duration-300">
                            <div className="flex rounded-lg bg-muted/20 p-1 max-w-xs gap-1">
                              <button
                                type="button"
                                onClick={() => setActiveBgTab("color")}
                                className={cn(
                                  "flex-1 px-3 min-h-[44px] rounded-md text-xs font-bold transition-all text-center cursor-pointer",
                                  activeBgTab === "color"
                                    ? "bg-background text-foreground shadow-sm"
                                    : "text-muted-foreground hover:text-foreground",
                                )}
                              >
                                Color sólido
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!hasPremiumBio) {
                                    toast.error(
                                      "Subir una imagen de fondo requiere el Plan Emprendedor o superior.",
                                    );
                                    return;
                                  }
                                  setActiveBgTab("image");
                                }}
                                className={cn(
                                  "flex-1 px-3 min-h-[44px] rounded-md text-xs font-bold transition-all text-center flex items-center justify-center gap-1 cursor-pointer",
                                  activeBgTab === "image"
                                    ? "bg-background text-foreground shadow-sm"
                                    : "text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {!hasPremiumBio && (
                                  <Lock className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                )}
                                Imagen de fondo
                              </button>
                            </div>

                            {activeBgTab === "color" ? (
                              <div className="space-y-1.5 max-w-xs">
                                <Label className="text-xs font-semibold">
                                  Elige el color de fondo
                                </Label>
                                <div className="flex items-center gap-2 border rounded-lg p-2 bg-muted/10 min-h-[44px]">
                                  <input
                                    type="color"
                                    aria-label="Color de fondo personalizado"
                                    value={bioBgColor || "#0f172a"}
                                    onChange={(e) => setBioBgColor(e.target.value)}
                                    className="h-8 w-8 rounded-md cursor-pointer border shrink-0"
                                  />
                                  <div className="flex flex-col min-w-0">
                                    <span className="text-[10px] text-muted-foreground leading-none">
                                      Fondo
                                    </span>
                                    <span className="text-xs font-mono font-medium truncate uppercase mt-0.5">
                                      {bioBgColor || "#0f172a"}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">
                                  Sube una imagen de fondo vertical
                                </Label>
                                <ImageUploadGuided
                                  value={bioBgImage}
                                  onChange={setBioBgImage}
                                  spec={bioBgImageSpec}
                                  label="Subir imagen de fondo"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Diseño de botones */}
                      <div className="space-y-3 border-t border-border/40 pt-4">
                        <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block">
                          Diseño de botones
                        </Label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {BIO_BUTTON_STYLE_OPTIONS.map((style) => {
                            const isSelected = bioButtonStyle === style.id;
                            const isLocked = !hasPremiumBio && style.id !== "pill-solid";
                            return (
                              <button
                                key={style.id}
                                type="button"
                                onClick={() => {
                                  if (isLocked) {
                                    toast.error(
                                      "Los estilos de botón premium requieren el Plan Emprendedor o superior.",
                                    );
                                    return;
                                  }
                                  setBioButtonStyle(style.id);
                                }}
                                className={cn(
                                  "relative flex flex-col items-center justify-center p-2.5 min-h-[44px] rounded-xl border text-center transition-all hover:scale-[1.02] gap-1.5 cursor-pointer",
                                  isSelected
                                    ? "border-primary ring-2 ring-primary/20 bg-primary/5 shadow-sm"
                                    : "border-border bg-card/40",
                                )}
                              >
                                {isLocked && (
                                  <Lock className="absolute top-1.5 right-1.5 h-3.5 w-3.5 text-amber-500 bg-background/80 rounded-full p-0.5" />
                                )}
                                <div
                                  className={cn(
                                    "h-5 w-full border text-[7px] font-bold flex items-center justify-center",
                                    style.pClass,
                                  )}
                                >
                                  Tu enlace
                                </div>
                                <span className="text-[11px] font-bold text-foreground truncate w-full">
                                  {style.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Colores personalizados */}
                      <div className="space-y-3 border-t border-border/40 pt-4">
                        <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                          Colores de botón personalizados
                          {!hasPremiumBio && <Lock className="h-3.5 w-3.5 text-amber-500" />}
                        </Label>
                        {!hasPremiumBio ? (
                          <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 space-y-1.5">
                            <p className="font-bold flex items-center gap-1.5">
                              <Crown className="h-4 w-4 text-amber-500" /> Función del plan
                              Emprendedor o superior
                            </p>
                            <p>
                              Personalizar libremente el color de tus botones requiere un plan pago.{" "}
                              <Link
                                to="/admin/plan"
                                data-testid="upgrade-link-bio-colors"
                                className="underline font-bold hover:opacity-80"
                              >
                                Mejorar plan
                              </Link>{" "}
                              para desbloquearlo.
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <Label className="text-xs font-semibold">Fondo del botón</Label>
                                {bioButtonColor && (
                                  <button
                                    type="button"
                                    onClick={() => setBioButtonColor("")}
                                    className="text-xs text-destructive hover:underline font-semibold min-h-[44px] px-2 cursor-pointer"
                                  >
                                    Restablecer
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-2 border rounded-lg p-2 bg-muted/10 min-h-[44px]">
                                <input
                                  type="color"
                                  aria-label="Color de fondo general de botones"
                                  value={bioButtonColor || "#000000"}
                                  onChange={(e) => setBioButtonColor(e.target.value)}
                                  className="h-8 w-8 rounded-md cursor-pointer border shrink-0"
                                />
                                <div className="flex flex-col min-w-0">
                                  <span className="text-[10px] text-muted-foreground leading-none">
                                    Fondo
                                  </span>
                                  <span className="text-xs font-mono font-medium truncate uppercase mt-0.5">
                                    {bioButtonColor || "Por defecto"}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <Label className="text-xs font-semibold">Texto del botón</Label>
                                {bioButtonTextColor && (
                                  <button
                                    type="button"
                                    onClick={() => setBioButtonTextColor("")}
                                    className="text-xs text-destructive hover:underline font-semibold min-h-[44px] px-2 cursor-pointer"
                                  >
                                    Restablecer
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-2 border rounded-lg p-2 bg-muted/10 min-h-[44px]">
                                <input
                                  type="color"
                                  aria-label="Color de texto general de botones"
                                  value={bioButtonTextColor || "#ffffff"}
                                  onChange={(e) => setBioButtonTextColor(e.target.value)}
                                  className="h-8 w-8 rounded-md cursor-pointer border shrink-0"
                                />
                                <div className="flex flex-col min-w-0">
                                  <span className="text-[10px] text-muted-foreground leading-none">
                                    Texto
                                  </span>
                                  <span className="text-xs font-mono font-medium truncate uppercase mt-0.5">
                                    {bioButtonTextColor || "Por defecto"}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </TabsContent>

                    {/* ──────────────── TAB 3: UBICACIÓN ──────────────── */}
                    <TabsContent
                      value="ubicacion"
                      className="space-y-5 mt-2 animate-in fade-in duration-300"
                    >
                      <div className="flex items-center justify-between gap-4 pb-3 border-b border-border/40">
                        <div className="flex items-center gap-1.5">
                          <Label
                            htmlFor="link-bio-show-map"
                            className="text-sm font-semibold text-foreground cursor-pointer"
                          >
                            Mostrar mapa en catálogo y Link en Bio
                          </Label>
                        </div>
                        <Switch
                          id="link-bio-show-map"
                          aria-label="Mostrar mapa en catálogo y Link en Bio"
                          checked={showMap}
                          onCheckedChange={setShowMap}
                        />
                      </div>

                      <div className="space-y-1.5 relative">
                        <Label
                          htmlFor="link-bio-address"
                          className="text-xs font-bold text-muted-foreground uppercase tracking-wider block"
                        >
                          Dirección de tu local
                        </Label>
                        <div className="relative">
                          <Input
                            id="link-bio-address"
                            value={locationAddress}
                            onChange={(e) => setLocationAddress(e.target.value)}
                            placeholder="Escribe la dirección de tu tienda..."
                            className="bg-transparent rounded-lg pr-9 text-sm h-11 w-full"
                          />
                          {loadingSuggestions && (
                            <div className="absolute right-3 top-3.5 h-4 w-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                          )}
                        </div>

                        {suggestions.length > 0 && (
                          <div className="absolute z-50 left-0 right-0 mt-1 bg-card border border-border/85 rounded-lg shadow-lg max-h-48 overflow-y-auto divide-y divide-border/40">
                            {suggestions.map((sug, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleSelectSuggestion(sug)}
                                className="w-full text-left px-3 min-h-[44px] text-xs hover:bg-muted transition-colors text-foreground truncate block font-medium cursor-pointer"
                                title={sug.display_name}
                              >
                                {sug.display_name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <details className="text-xs text-muted-foreground border border-border/40 rounded-lg p-3 bg-muted/[0.04] cursor-pointer group">
                        <summary className="font-semibold select-none list-none flex items-center justify-between min-h-[28px]">
                          <span>Coordenadas de ubicación (avanzado)</span>
                          <span className="text-[10px] group-open:rotate-180 transition-transform">
                            ▼
                          </span>
                        </summary>
                        <div className="grid grid-cols-2 gap-3 mt-3">
                          <div className="space-y-1">
                            <Label className="text-[10px]">Latitud</Label>
                            <Input
                              value={locationLat || ""}
                              readOnly
                              placeholder="No asignada"
                              className="h-10 bg-muted/40 text-muted-foreground text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px]">Longitud</Label>
                            <Input
                              value={locationLng || ""}
                              readOnly
                              placeholder="No asignada"
                              className="h-10 bg-muted/40 text-muted-foreground text-xs"
                            />
                          </div>
                        </div>
                      </details>

                      <div className="space-y-2">
                        <Label className="text-xs text-muted-foreground font-semibold block">
                          Posiciona tu negocio en el mapa:
                        </Label>
                        <div
                          ref={mapRef}
                          className="h-[230px] w-full rounded-xl border border-border/40 shadow-inner relative z-10 bg-muted/30 overflow-hidden"
                        />
                      </div>
                    </TabsContent>
                  </Tabs>
                </div>
              ) : (
                <div className="py-8 text-center border-2 border-dashed rounded-xl bg-muted/5">
                  <Globe className="h-8 w-8 mx-auto text-muted-foreground/30 mb-2" />
                  <p className="text-sm font-semibold text-muted-foreground">
                    Tu Link en Bio está desactivado
                  </p>
                  <p className="text-xs text-muted-foreground/80 mt-1 max-w-xs mx-auto">
                    Activa el interruptor superior para configurar tu biografía, enlaces a redes y
                    mapa de tu tienda.
                  </p>
                </div>
              )}

              {/* Guardar en escritorio (lg+) */}
              <div className="hidden lg:flex flex-col items-end gap-2 pt-3 border-t border-border/40">
                {blockingIssue && !saving && (
                  <button
                    type="button"
                    data-testid="desktop-save-blocking-reason"
                    onClick={() => scrollToIssue(blockingIssue)}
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
                    data-testid="desktop-save-link-bio-btn"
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
            </CardContent>
          </Card>
        </div>

        {/* Columna derecha: vista previa en escritorio */}
        <div className="hidden lg:block lg:col-span-5 sticky top-24">
          <BioPhonePreview
            name={store.name}
            logo={bioLogo || store.logo || ""}
            bioDescription={bioDescription}
            brandColor={store.brandColor || undefined}
            bannerImage={bioBanner || store.bannerImage || undefined}
            phone={store.phone}
            locationAddress={locationAddress}
            locationLat={locationLat}
            locationLng={locationLng}
            customLinks={customLinks}
            bioTheme={bioTheme}
            bioButtonStyle={bioButtonStyle}
            bioButtonColor={bioButtonColor}
            bioButtonTextColor={bioButtonTextColor}
            bioBgImage={bioBgImage}
            bioBgColor={bioBgColor}
            bioTypography={bioTypography}
            showMap={showMap}
            showCatalogButton={showCatalogButton}
          />
        </div>
      </div>

      {/* Barra fija inferior móvil (< lg) con Vista previa + Guardar */}
      <MobileSaveBar
        isDirty={isDirty}
        isSaving={saving}
        onSave={save}
        blockingReason={blockingIssue?.message}
        onBlockingClick={() => {
          if (blockingIssue) scrollToIssue(blockingIssue);
        }}
        barTestId="mobile-link-bio-save-bar"
        saveButtonTestId="mobile-save-link-bio-btn"
        saveButtonClassName="min-h-[44px]"
        secondaryAction={
          <Button
            type="button"
            variant="outline"
            onClick={() => setPreviewOpen(true)}
            data-testid="mobile-preview-link-bio-btn"
            aria-label="Vista previa"
            className="flex-1 min-h-[44px] rounded-xl text-xs font-bold gap-1.5 bg-background border-border/80 cursor-pointer"
          >
            <Eye className="h-4 w-4" />
            <span>Vista previa</span>
          </Button>
        }
      />

      {/* Modal de vista previa en celular */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent
          data-testid="mobile-link-bio-preview-dialog"
          className="p-0 overflow-hidden bg-background border-border/80 rounded-3xl max-w-md w-[94vw] max-h-[90vh] flex flex-col shadow-2xl [&>button:last-child]:hidden"
        >
          <DialogHeader className="px-4 py-3 bg-card border-b border-border/60 flex flex-row items-center justify-between shrink-0">
            <DialogTitle className="text-foreground text-sm font-heading font-extrabold flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
              Vista previa de tu Link en Bio
            </DialogTitle>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewOpen(false)}
              aria-label="Cerrar vista previa"
              className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold gap-1 cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span>Cerrar</span>
            </Button>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto p-4 flex items-center justify-center">
            <BioPhonePreview
              name={store.name}
              logo={bioLogo || store.logo || ""}
              bioDescription={bioDescription}
              brandColor={store.brandColor || undefined}
              bannerImage={bioBanner || store.bannerImage || undefined}
              phone={store.phone}
              locationAddress={locationAddress}
              locationLat={locationLat}
              locationLng={locationLng}
              customLinks={customLinks}
              bioTheme={bioTheme}
              bioButtonStyle={bioButtonStyle}
              bioButtonColor={bioButtonColor}
              bioButtonTextColor={bioButtonTextColor}
              bioBgImage={bioBgImage}
              bioBgColor={bioBgColor}
              bioTypography={bioTypography}
              showMap={showMap}
              showCatalogButton={showCatalogButton}
            />
          </div>
        </DialogContent>
      </Dialog>

      {unsavedDialog}
    </div>
  );
}
