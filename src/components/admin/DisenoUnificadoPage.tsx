import { Link, useRouter } from "@tanstack/react-router";
import { useApp } from "@/lib/store";
import { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { classifySaveError } from "@/lib/save-errors";
import { convertImageToWebP } from "@/lib/image-utils";
import { loadFontOnDemand } from "@/lib/fonts";
import {
  Lock,
  Check,
  Sparkles,
  Crown,
  Palette,
  Image,
  Sliders,
  Eye,
  LayoutGrid,
  Layers,
  Search,
  FileText,
  Megaphone,
  BarChart3,
  Tag,
  ShieldAlert,
  Moon,
  Sun,
  Maximize2,
  Smartphone,
  Monitor,
  Upload,
  Trash2,
  X,
  Percent,
  RotateCcw,
  Plus,
  ArrowUp,
  ArrowDown,
  Loader2,
} from "lucide-react";
import { type PlanId, getEffectivePlan, getMaxAllowedBanners, planAllowsPromoBar, planAllowsWholesale } from "@/lib/types";
import {
  extractDesignFormSnapshot,
  serializeDesignSnapshot,
  isDesignStateDirty,
  getInitialThemeColorsForStore,
  hasStoreCustomBgColor,
  resolveEffectivePanelTheme,
  applyThemePresetToDesignState,
  normalizePhotoFormatForDesign,
  shouldShowFeaturedNoOffersNotice,
  isDarkBackgroundByContrast,
  type DesignFormSnapshot,
} from "@/lib/design-panel-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { markDesignConfirmed } from "@/components/admin/CompletaTuTienda";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PublicCatalog } from "@/components/public/PublicCatalog";
import { renderProfileTagIcon } from "@/components/public/profile-tag-icons";
import { MobileSaveBar } from "@/components/admin/MobileSaveBar";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { lazy, Suspense } from "react";
const CatalogPdfExportButton = lazy(() =>
  import("@/components/public/CatalogPdfExport").then((m) => ({ default: m.CatalogPdfExportButton }))
);
import { DESIGN_STRUCTURES, StructureDef, resolveStructureId, getDesignSpec } from "@/lib/design-catalog";
import { THEME_PRESETS, ThemePreset } from "@/lib/theme-presets";
import { isFlexiblePhotoLayout, suggestPhotoFormat } from "@/lib/photo-format";
import {
  PROFILE_TAG_PRESETS,
  PROFILE_TAG_CUSTOM_ICONS,
  PROFILE_TAG_MAX_COUNT,
  PROFILE_TAG_MAX_VALUE_LENGTH,
  getProfileTagPreset,
  resolveCustomTagIcon,
  resolveProfileTags,
  type ProfileTagCustomIconId,
  type ProfileTagItem,
  type ProfileTagPresetId,
} from "@/lib/profile-tags";

/**
 * @file admin.diseno.tsx
 * @description Estudio de diseño y personalización de apariencia del catálogo (/admin/diseno).
 * Permite al comercio configurar la identidad visual de su catálogo:
 * - Selección de estructuras arquitectónicas de diseño (grilla, portada, editorial, etc.).
 * - Ajuste de paletas de color con validación de contraste y luminancia (hexLuminance).
 * - Tipografías, estilos y redondez de tarjetas, y formas de imagen.
 * - Gestor de banners múltiples con recorte guiado.
 * - Barra de anuncios promocionales tipo marquesina (planes Pro/Ilimitado).
 * - Simulador de previsualización en vivo para móvil y escritorio.
 */

const PLAN_LEVELS: Record<PlanId, number> = {
  semilla: 0,
  emprendedor: 1,
  pro: 2,
  ilimitado: 3,
};

const BRAND_COLORS = [
  { id: "default", name: "Índigo Dizi", hex: "#4f46e5", display: "#4f46e5" },
  { id: "blue", name: "Azul Océano", hex: "#2563eb", display: "#2563eb" },
  { id: "cyan", name: "Cyan", hex: "#0891b2", display: "#0891b2" },
  { id: "green", name: "Esmeralda", hex: "#059669", display: "#059669" },
  { id: "teal", name: "Teal Nature", hex: "#0d9488", display: "#0d9488" },
  { id: "lime", name: "Lima", hex: "#65a30d", display: "#65a30d" },
  { id: "amber", name: "Ámbar", hex: "#d97706", display: "#d97706" },
  { id: "orange", name: "Naranja Bloom", hex: "#ea580c", display: "#ea580c" },
  { id: "red", name: "Rojo Coral", hex: "#dc2626", display: "#dc2626" },
  { id: "rose", name: "Rosa", hex: "#be185d", display: "#be185d" },
  { id: "purple", name: "Púrpura", hex: "#7c3aed", display: "#7c3aed" },
  { id: "slate", name: "Carbón", hex: "#334155", display: "#334155" },
];

const BG_COLORS = [
  { id: "white", name: "Blanco Puro", hex: "#ffffff", display: "#ffffff" },
  { id: "cream", name: "Crema Cálido", hex: "#fdfaf5", display: "#fdfaf5" },
  { id: "rose_bg", name: "Rosa Suave", hex: "#fff5f7", display: "#fff5f7" },
  { id: "mint_bg", name: "Menta Fresco", hex: "#f0fefb", display: "#f0fefb" },
  { id: "sky_bg", name: "Cielo Suave", hex: "#eff6ff", display: "#eff6ff" },
  { id: "sand", name: "Arena", hex: "#faf5eb", display: "#faf5eb" },
  { id: "gray", name: "Gris Claro", hex: "#f8fafc", display: "#f8fafc" },
  { id: "dark_forest", name: "Bosque Oscuro", hex: "#0d1f0f", display: "#0d1f0f" },
  { id: "charcoal", name: "Carbón Slate", hex: "#1e293b", display: "#1e293b" },
  { id: "midnight", name: "Medianoche", hex: "#0f172a", display: "#0f172a" },
  { id: "obsidian", name: "Obsidiana", hex: "#09090b", display: "#09090b" },
];

function ColorSwatch({
  colors,
  selected,
  onSelect,
  customLabel = "Personalizado",
}: {
  colors: { id: string; name: string; hex: string; display: string }[];
  selected: string;
  onSelect: (hex: string) => void;
  customLabel?: string;
}) {
  return (
    <div className="flex flex-wrap gap-2.5 items-center">
      {colors.map((c) => {
        const active = selected.toLowerCase() === c.hex.toLowerCase();
        return (
          <button
            key={c.id}
            type="button"
            title={c.name}
            onClick={() => onSelect(c.hex)}
            className={cn(
              "relative h-8 w-8 rounded-full border-2 transition-all hover:scale-110 shadow-sm",
              active
                ? "border-foreground ring-2 ring-foreground/20 scale-110 shadow-md"
                : "border-zinc-200"
            )}
            style={{ backgroundColor: c.display }}
          >
            {active && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <Check className="h-3.5 w-3.5 text-white drop-shadow mix-blend-difference" />
              </div>
            )}
          </button>
        );
      })}

      <div className="flex items-center gap-2 border-l border-zinc-200 pl-2.5 ml-0.5">
        <div
          className={cn(
            "relative h-8 w-8 rounded-full overflow-hidden transition-all hover:scale-110 shrink-0 shadow-sm border-2",
            selected && !colors.find((c) => c.hex.toLowerCase() === selected.toLowerCase())
              ? "border-foreground ring-2 ring-foreground/20 scale-110 shadow-md"
              : "border-dashed border-zinc-300"
          )}
          title={customLabel}
        >
          <input
            type="color"
            value={selected || "#000000"}
            onChange={(e) => onSelect(e.target.value)}
            className="absolute -inset-4 h-16 w-16 cursor-pointer opacity-0"
          />
          <div
            className="w-full h-full"
            style={{ backgroundColor: selected || "#ffffff" }}
          />
        </div>
      </div>
    </div>
  );
}

export function DisenoUnificadoPage() {
  const id = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === id) ?? s.stores[0]);
  const update = useApp((s) => s.updateStore);
  const router = useRouter({ warn: false });

  const onSaleProductsCount = useMemo(
    () =>
      (store?.products ?? []).filter(
        (p) => p.visible !== false && Boolean(p.isOnSale)
      ).length,
    [store?.products]
  );

  const effectivePlan = store ? getEffectivePlan(store) : "semilla";
  const currentPlanLevel = PLAN_LEVELS[effectivePlan] ?? 0;

  // Estado principal de navegación entre las 3 secciones
  const [activeSection, setActiveSection] = useState<"estructura" | "tema" | "modulos">("estructura");
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [loadedStoreId, setLoadedStoreId] = useState<string | null>(store?.id ?? null);
  const [isSaving, setIsSaving] = useState(false);
  const saveSeqRef = useRef(0);
  const [syncedBaseline, setSyncedBaseline] = useState<DesignFormSnapshot | null>(() =>
    store ? extractDesignFormSnapshot(store) : null
  );

  // 1. Estructura seleccionada (mapeando modelos legados como boutique a spotlight)
  const currentStoreStructureId = resolveStructureId(store?.model, store?.niche);
  const [selectedStructure, setSelectedStructure] = useState<string>(
    currentStoreStructureId
  );
  const currentSpec = getDesignSpec(selectedStructure, store?.niche);

  // Estructuras visibles: solo las oficiales activas en selector (enSelector: true),
  // más la estructura actual si la tienda ya usa un diseño oculto (Paso 3 N3a).
  const visibleStructures = useMemo(() => {
    return DESIGN_STRUCTURES.filter(
      (struct) => struct.spec.enSelector || struct.id === currentStoreStructureId
    );
  }, [currentStoreStructureId]);

  // 2. Estado del Tema (Los 10 atributos finos — si algún color está vacío en BD, parte del fallback real del diseño)
  const initialThemeColors = getInitialThemeColorsForStore(store, currentStoreStructureId);
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [brandColor, setBrandColor] = useState<string>(store?.brandColor || "#4f46e5");
  const [brandColorTouched, setBrandColorTouched] = useState<boolean>(() => Boolean(store?.brandColor));
  const [bgColor, setBgColor] = useState<string>(initialThemeColors.bgColor);
  const [textColor, setTextColor] = useState<string>(initialThemeColors.textColor);
  const [cardBg, setCardBg] = useState<string>(initialThemeColors.cardBg);
  const [accentColor, setAccentColor] = useState<string>(initialThemeColors.accentColor);
  const [borderRadius, setBorderRadius] = useState<string>((store as any)?.borderRadius || "12px");
  const [imgShape, setImgShape] = useState<"square" | "rounded" | "circle">((store as any)?.imgShape || "rounded");
  const [isDark, setIsDark] = useState<boolean>(initialThemeColors.isDark);
  const [hasCustomBgColor, setHasCustomBgColor] = useState<boolean>(() =>
    hasStoreCustomBgColor(store)
  );
  const [typography, setTypography] = useState<"sans" | "serif" | "rounded" | "modern">(
    store?.catalogTypography || "sans"
  );
  const [cardStyle, setCardStyle] = useState<"standard" | "flat" | "shadow" | "curved">(
    store?.cardStyle || "standard"
  );

  // 3. Portada, Banners y Cintillo
  const originalBannerImage = (store as any)?.bannerImage || "";
  const hasMultipleBanners = originalBannerImage.includes("|||");
  const [bannerImage, setBannerImage] = useState<string>(originalBannerImage);
  const [bannerTitle, setBannerTitle] = useState<string>((store as any)?.bannerTitle || "");
  const [bannerTagline, setBannerTagline] = useState<string>(store?.bannerTagline || "");
  const [bannerBottomTag, setBannerBottomTag] = useState<string>(store?.bannerBottomTag || "");
  const [bannerStyle, setBannerStyle] = useState<"direct" | "framed" | "curved">(
    (store as any)?.bannerStyle || "framed"
  );

  const [promoBarEnabled, setPromoBarEnabled] = useState<boolean>(store?.promoBarEnabled || false);
  const [promoBarText, setPromoBarText] = useState<string>(store?.promoBarText || "");
  const [promoBarActionType, setPromoBarActionType] = useState<"none" | "product" | "category" | "url" | "coupon" | "cart">(
    store?.promoBarActionType || "none"
  );
  const [promoBarActionValue, setPromoBarActionValue] = useState<string>(store?.promoBarActionValue || "");
  const [promoProductQuery, setPromoProductQuery] = useState<string>("");
  const promoCategories = useMemo(
    () =>
      (store?.categories ?? []).map((c) => ({
        id: c.id,
        label: (c.name || "").split("|")[0].trim() || c.name,
      })),
    [store?.categories]
  );
  const promoVisibleProducts = useMemo(
    () => (store?.products ?? []).filter((p) => p.visible !== false && !p.isSample),
    [store?.products]
  );
  const filteredPromoProducts = useMemo(() => {
    const q = promoProductQuery.trim().toLowerCase();
    if (!q) return promoVisibleProducts;
    return promoVisibleProducts.filter((p) => (p.name || "").toLowerCase().includes(q));
  }, [promoVisibleProducts, promoProductQuery]);
  const selectedPromoCategoryExists = useMemo(
    () => !promoBarActionValue || promoCategories.some((c) => c.id === promoBarActionValue),
    [promoBarActionValue, promoCategories]
  );
  const selectedPromoProduct = useMemo(
    () => promoVisibleProducts.find((p) => p.id === promoBarActionValue) ?? null,
    [promoBarActionValue, promoVisibleProducts]
  );
  const selectedPromoProductMissing =
    promoBarActionType === "product" && Boolean(promoBarActionValue) && !selectedPromoProduct;
  const [promoBarBgColor, setPromoBarBgColor] = useState<string>(store?.promoBarBgColor || "");
  const [promoBarTextColor, setPromoBarTextColor] = useState<string>(store?.promoBarTextColor || "");
  const [promoBarIsMarquee, setPromoBarIsMarquee] = useState<boolean>(store?.promoBarIsMarquee || false);
  const [showFeatured, setShowFeatured] = useState<boolean>(store?.showFeatured !== false);
  const [showDiscountPct, setShowDiscountPct] = useState<boolean>(store?.showDiscountPct ?? false);
  const [wholesaleEnabled, setWholesaleEnabled] = useState<boolean>(store?.wholesaleEnabled ?? false);
  const [photoFormat, setPhotoFormat] = useState<"square" | "portrait" | "contain" | null>(
    store?.photoFormat ?? (store as any)?.photo_format ?? null
  );
  const initialProfileTags = useMemo(
    () => resolveProfileTags(store?.profileTags ?? store?.profile_tags),
    [store?.profileTags, store?.profile_tags]
  );
  const [profileTags, setProfileTags] = useState<ProfileTagItem[]>(initialProfileTags);

  const currentSnapshot: DesignFormSnapshot = useMemo(
    () => ({
      selectedStructure,
      brandColor,
      bgColor,
      textColor,
      cardBg,
      accentColor,
      borderRadius,
      imgShape,
      isDark,
      typography,
      cardStyle,
      bannerImage,
      bannerTitle,
      bannerTagline,
      bannerBottomTag,
      bannerStyle,
      promoBarEnabled,
      promoBarText,
      promoBarActionType,
      promoBarActionValue,
      promoBarBgColor,
      promoBarTextColor,
      promoBarIsMarquee,
      showFeatured,
      showDiscountPct,
      wholesaleEnabled,
      photoFormat,
      profileTags,
    }),
    [
      selectedStructure,
      brandColor,
      bgColor,
      textColor,
      cardBg,
      accentColor,
      borderRadius,
      imgShape,
      isDark,
      typography,
      cardStyle,
      bannerImage,
      bannerTitle,
      bannerTagline,
      bannerBottomTag,
      bannerStyle,
      promoBarEnabled,
      promoBarText,
      promoBarActionType,
      promoBarActionValue,
      promoBarBgColor,
      promoBarTextColor,
      promoBarIsMarquee,
      showFeatured,
      showDiscountPct,
      wholesaleEnabled,
      photoFormat,
      profileTags,
    ]
  );

  const isDirty = useMemo(
    () => isDesignStateDirty(currentSnapshot, syncedBaseline),
    [currentSnapshot, syncedBaseline]
  );

  const { unsavedDialog } = useUnsavedChangesGuard({
    isDirty: isDirty && !isSaving,
  });

  // RF-61.2: Al elegir Bite o Diagonal en el panel sin fondo propio (solo cuando cambia de diseño
  // en esta sesión, nunca sobre el diseño ya guardado), aplicar su paleta oscura de fábrica.
  const effectiveTheme = useMemo(
    () =>
      resolveEffectivePanelTheme(
        { bgColor, textColor, cardBg, accentColor, isDark },
        selectedStructure,
        hasCustomBgColor,
        currentStoreStructureId
      ),
    [
      bgColor,
      textColor,
      cardBg,
      accentColor,
      isDark,
      selectedStructure,
      hasCustomBgColor,
      currentStoreStructureId,
    ]
  );

  const structureSwitchedToDarkDefault =
    !hasCustomBgColor &&
    selectedStructure !== currentStoreStructureId &&
    Boolean(currentSpec.oscuroDeFabrica);
  const shouldPersistThemeColors = hasCustomBgColor || structureSwitchedToDarkDefault;

  // Carga inicial, cambio de tienda y resincronización SWR mientras no haya cambios locales (F60 P1)
  useEffect(() => {
    if (!store) return;
    const incoming = extractDesignFormSnapshot(store);
    const storeChanged = loadedStoreId !== store.id;
    const incomingChanged =
      !syncedBaseline ||
      serializeDesignSnapshot(incoming) !== serializeDesignSnapshot(syncedBaseline);

    if (storeChanged || (!isDirty && !isSaving && incomingChanged)) {
      setSelectedStructure(incoming.selectedStructure);
      setPhotoFormat(incoming.photoFormat);
      setProfileTags(incoming.profileTags);
      setBrandColor(incoming.brandColor);
      setBrandColorTouched(Boolean(store.brandColor));
      setBgColor(incoming.bgColor);
      setTextColor(incoming.textColor);
      setCardBg(incoming.cardBg);
      setAccentColor(incoming.accentColor);
      setBorderRadius(incoming.borderRadius);
      setImgShape(incoming.imgShape);
      setIsDark(incoming.isDark);
      setHasCustomBgColor(hasStoreCustomBgColor(store));
      setTypography(incoming.typography);
      setCardStyle(incoming.cardStyle);

      setBannerImage(incoming.bannerImage);
      setBannerTitle(incoming.bannerTitle);
      setBannerTagline(incoming.bannerTagline);
      setBannerBottomTag(incoming.bannerBottomTag);
      setBannerStyle(incoming.bannerStyle);

      setPromoBarEnabled(incoming.promoBarEnabled);
      setPromoBarText(incoming.promoBarText);
      setPromoBarActionType(incoming.promoBarActionType);
      setPromoBarActionValue(incoming.promoBarActionValue);
      setPromoBarBgColor(incoming.promoBarBgColor);
      setPromoBarTextColor(incoming.promoBarTextColor);
      setPromoBarIsMarquee(incoming.promoBarIsMarquee);
      setShowFeatured(incoming.showFeatured);
      setShowDiscountPct(incoming.showDiscountPct);
      setWholesaleEnabled(incoming.wholesaleEnabled);
      setLoadedStoreId(store.id);
      setSyncedBaseline(incoming);
    }
  }, [store, loadedStoreId, syncedBaseline, isDirty, isSaving]);

  useEffect(() => {
    loadFontOnDemand(currentSpec.estiloFijo?.tipografia ?? typography);
  }, [currentSpec.estiloFijo?.tipografia, typography]);

  // Si no hay tienda aún, mostrar estado de carga seguro DESPUÉS de registrar todos los hooks
  if (!store) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-8">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  // Aplicar un Preset de Tema (RF-61.1: solo cambia los atributos que el diseño actual deja editar)
  const handleApplyPreset = (preset: ThemePreset) => {
    setSelectedPresetId(preset.id);
    const next = applyThemePresetToDesignState(
      {
        brandColor,
        bgColor: effectiveTheme.bgColor,
        textColor: effectiveTheme.textColor,
        cardBg: effectiveTheme.cardBg,
        accentColor: effectiveTheme.accentColor,
        borderRadius,
        imgShape,
        isDark: effectiveTheme.isDark,
        typography,
        cardStyle,
      },
      preset.values,
      currentSpec
    );
    setBrandColor(next.brandColor);
    setBgColor(next.bgColor);
    setTextColor(next.textColor);
    setCardBg(next.cardBg);
    setAccentColor(next.accentColor);
    setBorderRadius(next.borderRadius);
    setImgShape(next.imgShape);
    setIsDark(next.isDark);
    setTypography(next.typography);
    setCardStyle(next.cardStyle);
    if (currentSpec.temaEditable.includes("colores")) {
      setHasCustomBgColor(true);
      setBrandColorTouched(true);
    }
    toast.success(`✨ Tema "${preset.name}" aplicado como punto de partida`);
  };

  const handleBgColorSelect = (newBg: string) => {
    setHasCustomBgColor(true);
    setBgColor(newBg);
    const dark = isDarkBackgroundByContrast(newBg);
    setIsDark(dark);
    if (dark) {
      setCardBg("#18181b");
      setTextColor("#f4f4f5");
      setAccentColor("#27272a");
    } else {
      setCardBg("#ffffff");
      setTextColor("#18181b");
      setAccentColor("#e2e8f0");
    }
  };

  // Multi-banner support (up to 5 banners based on plan)
  const bannerList = bannerImage ? bannerImage.split("|||").filter(Boolean) : [];
  const maxAllowedBanners = getMaxAllowedBanners(store);

  const handleAddBanner = async (file: File, indexToReplace?: number) => {
    if (file.size > 50 * 1024 * 1024) {
      toast.error("La imagen es muy pesada (máximo 50 MB)");
      return;
    }
    try {
      const webpDataUrl = await convertImageToWebP(file, "banner");
      const currentList = [...bannerList];
      if (typeof indexToReplace === "number" && indexToReplace < currentList.length) {
        currentList[indexToReplace] = webpDataUrl;
      } else {
        if (maxAllowedBanners > 0 && currentList.length >= maxAllowedBanners) {
          toast.error(`Tu plan actual (${effectivePlan.toUpperCase()}) permite un máximo de ${maxAllowedBanners} banner(s).`);
          return;
        }
        currentList.push(webpDataUrl);
      }
      setBannerImage(currentList.join("|||"));
      toast.info("Banner actualizado. Haz clic en Guardar cambios.");
    } catch {
      toast.error("No se pudo procesar la imagen del banner.");
    }
  };

  const handleRemoveBanner = (index: number) => {
    const currentList = bannerList.filter((_, i) => i !== index);
    setBannerImage(currentList.join("|||"));
    toast.info("Banner eliminado. Haz clic en Guardar cambios.");
  };

  const toggleProfileTag = (id: ProfileTagPresetId) => {
    setProfileTags((prev) => {
      const exists = prev.some((item) => item.id === id);
      if (exists) return prev.filter((item) => item.id !== id);
      if (prev.length >= PROFILE_TAG_MAX_COUNT) {
        toast.info(`Máximo ${PROFILE_TAG_MAX_COUNT} etiquetas activas para cuidar el diseño en celular.`);
        return prev;
      }
      return [...prev, { id }];
    });
  };

  const addCustomProfileTag = () => {
    setProfileTags((prev) => {
      if (prev.length >= PROFILE_TAG_MAX_COUNT) {
        toast.info(`Máximo ${PROFILE_TAG_MAX_COUNT} etiquetas activas.`);
        return prev;
      }
      return [...prev, { id: "custom", value: "", icon: "tag" }];
    });
  };

  const updateProfileTagAt = (
    index: number,
    patch: Partial<Pick<ProfileTagItem, "value" | "icon">>
  ) => {
    setProfileTags((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const nextValue =
          patch.value !== undefined
            ? patch.value.slice(0, PROFILE_TAG_MAX_VALUE_LENGTH)
            : item.value;
        return {
          ...item,
          ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
          ...(patch.value !== undefined ? { value: nextValue } : {}),
        };
      })
    );
  };

  const moveProfileTag = (index: number, direction: -1 | 1) => {
    setProfileTags((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removeProfileTagAt = (index: number) => {
    setProfileTags((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Guardar configuración unificada (F60 P1: isSaving + saveSeqRef + invalidación de caché de ruta /t/$slug; F61: normalización photoFormat y paleta oscura)
  const save = async () => {
    if (isSaving) return;
    const seq = ++saveSeqRef.current;
    const normalizedPhotoFormat = normalizePhotoFormatForDesign(
      photoFormat,
      selectedStructure,
      store?.niche
    );
    const snapshotBeingSaved: DesignFormSnapshot = {
      ...currentSnapshot,
      bgColor: effectiveTheme.bgColor,
      textColor: effectiveTheme.textColor,
      cardBg: effectiveTheme.cardBg,
      accentColor: effectiveTheme.accentColor,
      isDark: effectiveTheme.isDark,
      photoFormat: normalizedPhotoFormat,
      profileTags: resolveProfileTags(profileTags),
    };
    setIsSaving(true);
    const toastId = toast.loading("Guardando diseño...");
    try {
      const normalizedProfileTags = resolveProfileTags(profileTags);
      const profileTagsChanged =
        selectedStructure === "perfil" &&
        JSON.stringify(normalizedProfileTags) !== JSON.stringify(initialProfileTags);

      const patch: Record<string, any> = {
        model: selectedStructure as any,
        photoFormat: normalizedPhotoFormat,
        borderRadius: borderRadius || null,
        imgShape: imgShape || "rounded",
        catalogTypography: typography || null,
        cardStyle: cardStyle || null,
        bannerImage: bannerImage || null,
        bannerTitle: bannerTitle || null,
        bannerTagline: bannerTagline || null,
        bannerBottomTag: bannerBottomTag || null,
        bannerStyle: bannerStyle || null,
        promoBarEnabled,
        promoBarText,
        promoBarActionType,
        promoBarActionValue,
        promoBarBgColor: promoBarBgColor || null,
        promoBarTextColor: promoBarTextColor || null,
        promoBarIsMarquee,
        showFeatured,
        showDiscountPct,
        wholesaleEnabled,
      };

      if (brandColorTouched || Boolean(store?.brandColor)) {
        patch.brandColor = brandColor || null;
      }

      if (shouldPersistThemeColors) {
        patch.bgColor = effectiveTheme.bgColor || null;
        patch.textColor = effectiveTheme.textColor || null;
        patch.cardBg = effectiveTheme.cardBg || null;
        patch.accentColor = effectiveTheme.accentColor || null;
        patch.isDark = effectiveTheme.isDark;
      }

      if (profileTagsChanged) {
        patch.profileTags = normalizedProfileTags;
      }

      await update(store.id, patch);

      // Descartar efectos secundarios si se disparó una secuencia más nueva
      if (seq !== saveSeqRef.current) return;

      setPhotoFormat(normalizedPhotoFormat);
      if (shouldPersistThemeColors) {
        setBgColor(effectiveTheme.bgColor);
        setTextColor(effectiveTheme.textColor);
        setCardBg(effectiveTheme.cardBg);
        setAccentColor(effectiveTheme.accentColor);
        setIsDark(effectiveTheme.isDark);
      }
      setSyncedBaseline(snapshotBeingSaved);
      markDesignConfirmed(store.id);

      // Invalidar caché en memoria de TanStack Router para /t/$slug (F60 P1)
      try {
        if (typeof (router as any)?.clearCache === "function") {
          (router as any).clearCache();
        }
        if (typeof router?.invalidate === "function") {
          await router.invalidate();
        }
      } catch {
        // Ignorar si no hay RouterProvider activo (ej. tests unitarios)
      }

      toast.success("🎨 Diseño guardado con éxito. Ya está activo en tu catálogo.", { id: toastId });
    } catch (err: any) {
      if (seq !== saveSeqRef.current) return;
      console.error("[save diseño unificado]", err);
      toast.error(classifySaveError(err, { context: "store" }).message, { id: toastId });
    } finally {
      if (seq === saveSeqRef.current) {
        setIsSaving(false);
      }
    }
  };

  const effectivePhotoFormat = normalizePhotoFormatForDesign(
    photoFormat,
    selectedStructure,
    store?.niche
  );

  // Tienda virtualizada para el Live Preview
  const previewStore = {
    ...store,
    model: selectedStructure,
    photoFormat: effectivePhotoFormat,
    photo_format: effectivePhotoFormat,
    profileTags: resolveProfileTags(profileTags),
    profile_tags: resolveProfileTags(profileTags),
    brandColor: brandColorTouched || store?.brandColor ? brandColor : store?.brandColor ?? undefined,
    bgColor: shouldPersistThemeColors ? effectiveTheme.bgColor : ((store as any)?.bgColor ?? null),
    textColor: shouldPersistThemeColors ? effectiveTheme.textColor : (store?.textColor ?? null),
    cardBg: shouldPersistThemeColors ? effectiveTheme.cardBg : ((store as any)?.cardBg ?? null),
    accentColor: shouldPersistThemeColors ? effectiveTheme.accentColor : ((store as any)?.accentColor ?? null),
    borderRadius: borderRadius,
    imgShape: imgShape,
    isDark: shouldPersistThemeColors ? effectiveTheme.isDark : ((store as any)?.isDark ?? null),
    catalogTypography: typography,
    cardStyle: cardStyle,
    bannerImage: bannerImage,
    bannerTitle: bannerTitle,
    bannerTagline: bannerTagline,
    bannerBottomTag: bannerBottomTag,
    bannerStyle: bannerStyle,
    promoBarEnabled: planAllowsPromoBar(store) ? promoBarEnabled : false,
    promoBarText: promoBarText,
    promoBarActionType: promoBarActionType,
    promoBarActionValue: promoBarActionValue,
    promoBarBgColor: promoBarBgColor,
    promoBarTextColor: promoBarTextColor,
    promoBarIsMarquee: promoBarIsMarquee,
    showFeatured: showFeatured,
    showDiscountPct: showDiscountPct,
    wholesaleEnabled: planAllowsWholesale(store) ? wholesaleEnabled : false,
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 pt-6 pb-36 lg:pb-6">
      {/* Header Unificado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-heading font-extrabold text-2xl tracking-tight text-foreground">Diseño del Catálogo</h1>
            <Badge className="bg-primary/10 text-primary border-none text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full">
              Sistema Unificado
            </Badge>
            {isDirty && !isSaving && (
              <Badge
                data-testid="unsaved-changes-badge"
                className="hidden lg:inline-flex bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold px-2.5 py-0.5 rounded-full"
              >
                Tienes cambios sin guardar
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1 font-medium">
            Personaliza la estructura visual, la paleta de colores y activa los módulos de tu catálogo digital.
          </p>
        </div>

        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsPreviewOpen(true)}
            className="flex-1 sm:flex-none rounded-xl text-xs font-bold gap-2 bg-white hover:bg-muted border-border/60 cursor-pointer"
          >
            <Eye className="h-4 w-4" />
            Vista previa
          </Button>

          <Button
            type="button"
            onClick={save}
            disabled={isSaving}
            data-testid="save-design-btn"
            className="flex-1 sm:flex-none rounded-xl text-xs font-bold bg-primary hover:bg-primary/90 text-white gap-2 shadow-xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Guardando...
              </>
            ) : (
              <>
                <Check className="h-4 w-4" />
                Guardar cambios
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Navegación por Secciones Principales */}
      <div className="grid grid-cols-3 sm:flex sm:items-center gap-1.5 sm:gap-2 mt-6 p-1.5 bg-zinc-100/90 rounded-2xl border border-zinc-200/80 w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setActiveSection("estructura")}
          className={cn(
            "flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 py-2.5 sm:px-4 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all text-center cursor-pointer",
            activeSection === "estructura"
              ? "bg-white text-zinc-900 shadow-sm"
              : "text-zinc-500 hover:text-zinc-900"
          )}
        >
          <LayoutGrid className={cn("h-5 w-5 sm:h-4 sm:w-4 shrink-0", activeSection === "estructura" ? "text-primary" : "text-zinc-500")} />
          <span className="leading-tight">1. Estructura ({visibleStructures.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection("tema")}
          className={cn(
            "flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 py-2.5 sm:px-4 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all text-center cursor-pointer",
            activeSection === "tema"
              ? "bg-white text-zinc-900 shadow-sm"
              : "text-zinc-500 hover:text-zinc-900"
          )}
        >
          <Palette className={cn("h-5 w-5 sm:h-4 sm:w-4 shrink-0", activeSection === "tema" ? "text-amber-500" : "text-zinc-500")} />
          <span className="leading-tight">2. Tema & Colores</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection("modulos")}
          className={cn(
            "flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 py-2.5 sm:px-4 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all text-center cursor-pointer",
            activeSection === "modulos"
              ? "bg-white text-zinc-900 shadow-sm"
              : "text-zinc-500 hover:text-zinc-900"
          )}
        >
          <Layers className={cn("h-5 w-5 sm:h-4 sm:w-4 shrink-0", activeSection === "modulos" ? "text-purple-500" : "text-zinc-500")} />
          <span className="leading-tight">3. Módulos & Funciones</span>
        </button>
      </div>

      {/* Grid Principal (Controles + Preview lateral) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mt-6">
        {/* Panel de Controles (7 Columna en Desktop) */}
        <div className="lg:col-span-7 space-y-6">
          {/* SECCIÓN 1: ESTRUCTURA */}
          {activeSection === "estructura" && (
            <div className="rounded-3xl border border-zinc-200/85 bg-white p-6 shadow-sm space-y-6 animate-in fade-in duration-200">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900">Catálogo de Estructuras</h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Todas las estructuras están disponibles para todos los planes. Selecciona el diseño que mejor organice tus productos.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {visibleStructures.map((struct) => {
                  const isActive = selectedStructure === struct.id;
                  return (
                    <div
                      key={struct.id}
                      onClick={() => {
                        setSelectedStructure(struct.id);
                      }}
                      className={cn(
                        "relative rounded-2xl border-2 p-4 cursor-pointer transition-all duration-200 flex flex-col justify-between group",
                        isActive
                          ? "border-primary bg-primary/5 shadow-md ring-2 ring-primary/20"
                          : "border-zinc-200 bg-white hover:border-zinc-300 hover:shadow-sm"
                      )}
                    >
                      <div>
                        {/* Img Preview o Tag */}
                        {struct.previewImage ? (
                          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl bg-zinc-100 mb-3 border">
                            <img
                              src={struct.previewImage}
                              alt={struct.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = "none";
                              }}
                            />
                          </div>
                        ) : (
                          <div className="aspect-[16/9] w-full rounded-xl bg-gradient-to-br from-zinc-100 to-zinc-50 border flex items-center justify-center mb-3">
                            <LayoutGrid className="h-8 w-8 text-zinc-400" />
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex flex-col">
                            <h4 className="font-extrabold text-xs text-zinc-900">{struct.name}</h4>
                            {!struct.spec.enSelector && (
                              <span className="text-[10px] font-normal text-amber-600">
                                (ya no disponible para nuevas tiendas)
                              </span>
                            )}
                          </div>
                          {isActive && (
                            <Badge className="bg-primary text-white border-none text-[8px] font-extrabold py-0.5 px-2">
                              SELECCIONADA
                            </Badge>
                          )}
                        </div>

                        <p className="text-[11px] text-zinc-500 leading-relaxed mb-3">
                          {struct.description}
                        </p>
                      </div>

                      {struct.suggestedNiche && (
                        <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-1 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                          <div className="flex items-center gap-1">
                            <Tag className="h-3 w-3" />
                            <span>{struct.suggestedNiche}</span>
                          </div>
                          {struct.supportsCategoryIcons && (
                            <span className="text-[9px] font-extrabold text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20 tracking-normal normal-case">
                              ✨ Soporta Íconos
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Etiquetas comerciales exclusivas del diseño Perfil (F50.1) */}
              {selectedStructure === "perfil" && (
                <div
                  data-testid="profile-tags-editor"
                  className="pt-4 border-t border-zinc-200/80 space-y-3 animate-in fade-in duration-200"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-xs text-zinc-900 flex items-center gap-2">
                        <Tag className="h-3.5 w-3.5 text-primary" />
                        Etiquetas de tu tarjeta Perfil
                      </h4>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Activa opciones con un clic, edita el texto de cualquiera o agrega etiquetas propias (máx. {PROFILE_TAG_MAX_COUNT}).
                      </p>
                    </div>
                    <span
                      data-testid="profile-tags-counter"
                      className={cn(
                        "shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border",
                        profileTags.length >= PROFILE_TAG_MAX_COUNT
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-zinc-100 text-zinc-600 border-zinc-200"
                      )}
                    >
                      {profileTags.length}/{PROFILE_TAG_MAX_COUNT}
                    </span>
                  </div>

                  {/* Presets rápidos (1 clic para activar/desactivar) + botón Etiqueta propia */}
                  <div className="flex flex-wrap items-center gap-2">
                    {PROFILE_TAG_PRESETS.map((preset) => {
                      const isSelected = profileTags.some((item) => item.id === preset.id);
                      const isLimitReached = !isSelected && profileTags.length >= PROFILE_TAG_MAX_COUNT;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={isLimitReached}
                          onClick={() => toggleProfileTag(preset.id)}
                          aria-pressed={isSelected}
                          data-testid={`profile-tag-option-${preset.id}`}
                          className={cn(
                            "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all",
                            isSelected
                              ? "border-primary bg-primary/10 text-primary shadow-2xs"
                              : isLimitReached
                                ? "border-zinc-200 bg-zinc-50 text-zinc-400 opacity-50 cursor-not-allowed"
                                : "border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100"
                          )}
                        >
                          {renderProfileTagIcon({ id: preset.id })}
                          <span>{preset.label}</span>
                          {isSelected && <Check className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      disabled={profileTags.length >= PROFILE_TAG_MAX_COUNT}
                      onClick={addCustomProfileTag}
                      data-testid="profile-tag-add-custom"
                      className={cn(
                        "inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border border-dashed transition-all",
                        profileTags.length >= PROFILE_TAG_MAX_COUNT
                          ? "border-zinc-200 text-zinc-400 opacity-50 cursor-not-allowed"
                          : "border-primary/50 text-primary bg-primary/5 hover:bg-primary/10"
                      )}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Etiqueta propia</span>
                    </button>
                  </div>

                  {/* Configurador por cada etiqueta activa (texto personalizable, ícono y orden) */}
                  {profileTags.length > 0 && (
                    <div data-testid="profile-tags-active-list" className="space-y-2 pt-1">
                      {profileTags.map((item, idx) => {
                        const preset = item.id === "custom" ? undefined : getProfileTagPreset(item.id);
                        const isCustom = item.id === "custom";
                        const resolvedIcon = isCustom ? resolveCustomTagIcon(item.icon) : undefined;
                        return (
                          <div
                            key={`${item.id}-${idx}`}
                            data-testid={`profile-tag-row-${idx}`}
                            className="bg-zinc-50/80 border border-zinc-200/90 rounded-xl p-2.5 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {renderProfileTagIcon(item)}
                                <span className="text-[11px] font-bold text-zinc-800 truncate">
                                  {preset ? preset.label : "Etiqueta propia"}
                                </span>
                                <span className="text-[10px] text-zinc-400 font-medium">
                                  ({(item.value || "").length}/{PROFILE_TAG_MAX_VALUE_LENGTH})
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveProfileTag(idx, -1)}
                                  title="Subir etiqueta"
                                  data-testid={`profile-tag-move-up-${idx}`}
                                  className="h-6 w-6 rounded-md border border-zinc-200 bg-white flex items-center justify-center text-zinc-600 hover:bg-zinc-100 disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === profileTags.length - 1}
                                  onClick={() => moveProfileTag(idx, 1)}
                                  title="Bajar etiqueta"
                                  data-testid={`profile-tag-move-down-${idx}`}
                                  className="h-6 w-6 rounded-md border border-zinc-200 bg-white flex items-center justify-center text-zinc-600 hover:bg-zinc-100 disabled:opacity-35 disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeProfileTagAt(idx)}
                                  title="Quitar etiqueta"
                                  data-testid={`profile-tag-remove-${idx}`}
                                  className="h-6 w-6 rounded-md border border-zinc-200 bg-white flex items-center justify-center text-rose-500 hover:bg-rose-50"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            </div>

                            <input
                              type="text"
                              value={item.value || ""}
                              maxLength={PROFILE_TAG_MAX_VALUE_LENGTH}
                              onChange={(e) => updateProfileTagAt(idx, { value: e.target.value })}
                              placeholder={
                                preset
                                  ? `${preset.customPlaceholder} (opcional)`
                                  : "Escribe un texto corto, ej: Venta por mayor"
                              }
                              data-testid={
                                isCustom
                                  ? `profile-tag-input-custom-${idx}`
                                  : `profile-tag-input-${item.id}`
                              }
                              className="w-full h-8 rounded-lg border border-input bg-white px-2.5 text-xs font-medium"
                            />

                            {isCustom && (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                <span className="text-[10px] font-semibold text-zinc-500 mr-1">
                                  Ícono:
                                </span>
                                {PROFILE_TAG_CUSTOM_ICONS.map((opt) => {
                                  const iconActive = resolvedIcon === opt.id;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      title={opt.label}
                                      aria-label={opt.label}
                                      onClick={() =>
                                        updateProfileTagAt(idx, {
                                          icon: opt.id as ProfileTagCustomIconId,
                                        })
                                      }
                                      data-testid={`profile-tag-icon-${idx}-${opt.id}`}
                                      className={cn(
                                        "h-6 w-6 rounded-md border flex items-center justify-center transition",
                                        iconActive
                                          ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                                          : "border-zinc-200 bg-white hover:bg-zinc-100"
                                      )}
                                    >
                                      {renderProfileTagIcon({ id: "custom", icon: opt.id })}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Formato de Fotos del Catálogo (F41 / F41b) - visible en diseños flexibles según DESIGN_SPECS */}
              {isFlexiblePhotoLayout(selectedStructure, store?.niche) && (() => {
                const currentSpec = getDesignSpec(selectedStructure, store?.niche);
                const allowedFormats = currentSpec.formatosFoto || [];
                const suggestedFormat = suggestPhotoFormat(store?.niche);
                const isFormatActive = photoFormat !== null && allowedFormats.includes(photoFormat);

                return (
                  <div className="pt-4 border-t border-zinc-200/80 space-y-3 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <h4 className="font-bold text-xs text-zinc-900 flex items-center gap-2">
                          Formato de fotos
                          {!isFormatActive && (
                            <Badge variant="outline" className="text-[10px] font-semibold text-zinc-500 bg-zinc-50 border-zinc-200">
                              Ahora: como siempre
                            </Badge>
                          )}
                        </h4>
                        <p className="text-[11px] text-zinc-500">
                          Elige cómo se ven las fotos en tu catálogo
                        </p>
                      </div>
                      {photoFormat !== null && (
                        <button
                          type="button"
                          onClick={() => setPhotoFormat(null)}
                          className="text-[11px] font-semibold text-primary hover:underline cursor-pointer flex items-center gap-1"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Volver al original
                        </button>
                      )}
                    </div>

                    <div className={cn(
                      "grid gap-2 sm:gap-3",
                      allowedFormats.length === 2 ? "grid-cols-2" : "grid-cols-3"
                    )}>
                      {/* Cuadrada */}
                      {allowedFormats.includes("square") && (
                        <button
                          type="button"
                          onClick={() => setPhotoFormat("square")}
                          className={cn(
                            "relative rounded-xl border-2 p-2 sm:p-3 text-center transition-all cursor-pointer flex flex-col items-center justify-between gap-1.5",
                            photoFormat === "square"
                              ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-xs"
                              : "border-zinc-200 bg-white hover:border-zinc-300"
                          )}
                        >
                          {suggestedFormat === "square" && allowedFormats.includes("square") && (
                            <span className="absolute -top-2 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[8px] sm:text-[9px] font-extrabold px-1.5 py-0.5 rounded-full whitespace-nowrap shadow-xs">
                              Sugerido para tu rubro
                            </span>
                          )}
                          <div className={cn(
                            "w-full h-11 sm:h-14 rounded-lg flex items-center justify-center transition-colors",
                            photoFormat === "square" ? "bg-primary/10" : "bg-zinc-50"
                          )}>
                            <div className={cn(
                              "w-7 h-7 sm:w-8 sm:h-8 rounded border-1.5 transition-colors shadow-2xs",
                              photoFormat === "square" ? "border-primary bg-white" : "border-zinc-400 bg-white"
                            )} />
                          </div>
                          <span className="font-bold text-xs text-zinc-900">Cuadrada</span>
                        </button>
                      )}

                      {/* Vertical */}
                      {allowedFormats.includes("portrait") && (
                        <button
                          type="button"
                          onClick={() => setPhotoFormat("portrait")}
                          className={cn(
                            "relative rounded-xl border-2 p-2 sm:p-3 text-center transition-all cursor-pointer flex flex-col items-center justify-between gap-1.5",
                            photoFormat === "portrait"
                              ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-xs"
                              : "border-zinc-200 bg-white hover:border-zinc-300"
                          )}
                        >
                          {suggestedFormat === "portrait" && allowedFormats.includes("portrait") && (
                            <span className="absolute -top-2 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[8px] sm:text-[9px] font-extrabold px-1.5 py-0.5 rounded-full whitespace-nowrap shadow-xs">
                              Sugerido para tu rubro
                            </span>
                          )}
                          <div className={cn(
                            "w-full h-11 sm:h-14 rounded-lg flex items-center justify-center transition-colors",
                            photoFormat === "portrait" ? "bg-primary/10" : "bg-zinc-50"
                          )}>
                            <div className={cn(
                              "w-5 h-7 sm:w-6 sm:h-8 rounded border-1.5 transition-colors shadow-2xs",
                              photoFormat === "portrait" ? "border-primary bg-white" : "border-zinc-400 bg-white"
                            )} />
                          </div>
                          <span className="font-bold text-xs text-zinc-900">Vertical</span>
                        </button>
                      )}

                      {/* Completa */}
                      {allowedFormats.includes("contain") && (
                        <button
                          type="button"
                          onClick={() => setPhotoFormat("contain")}
                          className={cn(
                            "relative rounded-xl border-2 p-2 sm:p-3 text-center transition-all cursor-pointer flex flex-col items-center justify-between gap-1.5",
                            photoFormat === "contain"
                              ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-xs"
                              : "border-zinc-200 bg-white hover:border-zinc-300"
                          )}
                        >
                          <div className={cn(
                            "w-full h-11 sm:h-14 rounded-lg flex items-center justify-center transition-colors",
                            photoFormat === "contain" ? "bg-primary/10" : "bg-zinc-50"
                          )}>
                            <div className={cn(
                              "w-8 h-7 sm:w-10 sm:h-8 rounded border-1.5 border-dashed flex items-center justify-center p-0.5 transition-colors",
                              photoFormat === "contain" ? "border-primary bg-white/70" : "border-zinc-400 bg-white/70"
                            )}>
                              <div className={cn(
                                "w-5 h-4 sm:w-6 sm:h-5 rounded-xs transition-colors",
                                photoFormat === "contain" ? "bg-primary/30" : "bg-zinc-300"
                              )} />
                            </div>
                          </div>
                          <span className="font-bold text-xs text-zinc-900">Completa</span>
                        </button>
                      )}
                    </div>

                    {photoFormat === "contain" && allowedFormats.includes("contain") && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-900 text-[11px] flex items-center gap-2 animate-in fade-in duration-150">
                        <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>Para que se vea profesional, usa fotos del mismo tamaño</span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* SECCIÓN 2: TEMA & COLORES */}
          {activeSection === "tema" && (
            <div className="rounded-3xl border border-zinc-200/85 bg-white p-6 shadow-sm space-y-8 animate-in fade-in duration-200">
              {/* Presets de Arranque */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                    <Sparkles className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-sm text-zinc-900">Presets de Tema</h3>
                    <p className="text-[11px] text-zinc-500">
                      Carga una combinación cromática de arranque. Puedes personalizar cada atributo individualmente.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {THEME_PRESETS.map((preset) => {
                    const active = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyPreset(preset)}
                        className={cn(
                          "flex flex-col gap-2 p-3 rounded-xl border text-left transition-all hover:border-primary/50",
                          active
                            ? "border-primary bg-primary/5 ring-1 ring-primary"
                            : "border-zinc-200 bg-zinc-50/50 hover:bg-white"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-zinc-900">{preset.name}</span>
                          <div
                            className="h-3.5 w-3.5 rounded-full border shadow-xs shrink-0"
                            style={{ backgroundColor: preset.values.brandColor }}
                          />
                        </div>
                        <p className="text-[9.5px] text-zinc-500 line-clamp-2">{preset.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 10 Controles Finos */}
              <div className="pt-6 border-t border-zinc-200 space-y-6">
                <h3 className="font-extrabold text-sm text-zinc-900">Personalización Fina de Tema</h3>

                {/* Color de Marca */}
                <div className="space-y-3 bg-zinc-50/50 p-4 rounded-2xl border">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-xs text-zinc-800">Color Primario (Marca)</label>
                    <span className="font-mono text-[10px] text-zinc-400 uppercase">{brandColor}</span>
                  </div>
                  <ColorSwatch
                    colors={BRAND_COLORS}
                    selected={brandColor}
                    onSelect={(hex) => {
                      setBrandColor(hex);
                      setBrandColorTouched(true);
                    }}
                  />
                </div>

                {/* Color de Fondo */}
                <div className="space-y-3 bg-zinc-50/50 p-4 rounded-2xl border">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-xs text-zinc-800">Color de Fondo del Catálogo</label>
                    <span className="font-mono text-[10px] text-zinc-400 uppercase">{effectiveTheme.bgColor}</span>
                  </div>
                  <ColorSwatch colors={BG_COLORS} selected={effectiveTheme.bgColor} onSelect={handleBgColorSelect} />
                </div>

                {/* Color de Tarjeta, Texto y Acento */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2 bg-zinc-50/50 p-4 rounded-2xl border">
                    <label className="font-bold text-xs text-zinc-800">Fondo de Tarjeta</label>
                    <input
                      type="color"
                      value={effectiveTheme.cardBg}
                      onChange={(e) => {
                        setHasCustomBgColor(true);
                        setCardBg(e.target.value);
                      }}
                      className="h-9 w-full rounded-xl cursor-pointer border border-zinc-200"
                    />
                  </div>

                  <div className="space-y-2 bg-zinc-50/50 p-4 rounded-2xl border">
                    <label className="font-bold text-xs text-zinc-800">Color de Texto</label>
                    <input
                      type="color"
                      value={effectiveTheme.textColor}
                      onChange={(e) => {
                        setHasCustomBgColor(true);
                        setTextColor(e.target.value);
                      }}
                      className="h-9 w-full rounded-xl cursor-pointer border border-zinc-200"
                    />
                  </div>

                  <div className="space-y-2 bg-zinc-50/50 p-4 rounded-2xl border">
                    <label className="font-bold text-xs text-zinc-800">Color de Acento</label>
                    <input
                      type="color"
                      value={effectiveTheme.accentColor}
                      onChange={(e) => {
                        setHasCustomBgColor(true);
                        setAccentColor(e.target.value);
                      }}
                      className="h-9 w-full rounded-xl cursor-pointer border border-zinc-200"
                    />
                  </div>
                </div>

                {/* Tipografía & Estilo de Tarjeta */}
                {currentSpec.estiloFijo ? (
                  <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-600">
                    Este diseño tiene su propio estilo; puedes cambiar los colores
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {currentSpec.temaEditable.includes("tipografia") && (
                      <div className="space-y-2">
                        <label className="font-bold text-xs text-zinc-800">Tipografía</label>
                        <select
                          value={typography}
                          onChange={(e) => setTypography(e.target.value as any)}
                          className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                        >
                          <option value="sans">Sans-serif Moderna (Limpia)</option>
                          <option value="serif">Serif Elegante (Editorial)</option>
                          <option value="rounded">Rounded Amigable (Suave)</option>
                          <option value="modern">Modern Monospace (Geométrica)</option>
                        </select>
                      </div>
                    )}

                    {currentSpec.temaEditable.includes("tarjeta") && (
                      <div className="space-y-2">
                        <label className="font-bold text-xs text-zinc-800">Estilo de Tarjeta</label>
                        <select
                          value={cardStyle}
                          onChange={(e) => setCardStyle(e.target.value as any)}
                          className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                        >
                          <option value="standard">Estándar (Con Borde)</option>
                          <option value="flat">Flat (Plana Sin Sombra)</option>
                          <option value="shadow">Shadow (Sombra Elevada)</option>
                          <option value="curved">Curved (Esquinas Curvadas)</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* Modo Oscuro */}
                <div className="flex items-center justify-between p-3.5 rounded-2xl border bg-zinc-50/50">
                  <div className="flex items-center gap-2">
                    {effectiveTheme.isDark ? <Moon className="h-4 w-4 text-purple-600" /> : <Sun className="h-4 w-4 text-amber-500" />}
                    <span className="font-bold text-xs text-zinc-800">Modo Oscuro</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={effectiveTheme.isDark}
                    onChange={(e) => {
                      const nextDark = e.target.checked;
                      setHasCustomBgColor(true);
                      setIsDark(nextDark);
                      if (nextDark) {
                        setBgColor("#09090b");
                        setCardBg("#18181b");
                        setTextColor("#f4f4f5");
                        setAccentColor("#27272a");
                      } else {
                        setBgColor("#ffffff");
                        setCardBg("#ffffff");
                        setTextColor("#18181b");
                        setAccentColor("#e2e8f0");
                      }
                    }}
                    className="h-4 w-4 rounded accent-primary cursor-pointer"
                  />
                </div>

                {/* Textos y Leyendas del Banner / Portada */}
                {currentSpec.textosPortada.length > 0 && (
                  <div className="pt-6 border-t border-zinc-200 space-y-4">
                    <div className="flex items-center gap-2">
                      <Image className="h-4 w-4 text-blue-600" />
                      <h3 className="font-extrabold text-sm text-zinc-900">Textos y Leyendas de Portada</h3>
                    </div>

                    <div className="space-y-3 bg-zinc-50/50 p-4 rounded-2xl border">
                      {currentSpec.textosPortada.includes("titulo") && (
                        <div className="space-y-1">
                          <label className="font-bold text-xs text-zinc-800">Título Principal del Banner</label>
                          <input
                            type="text"
                            value={bannerTitle}
                            onChange={(e) => setBannerTitle(e.target.value)}
                            placeholder="Ej: Colección Primavera 2026"
                            className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                          />
                        </div>
                      )}

                      {currentSpec.textosPortada.includes("subtitulo") && (
                        <div className="space-y-1">
                          <label className="font-bold text-xs text-zinc-800">Subtítulo / Mensaje Promocional (Tagline)</label>
                          <input
                            type="text"
                            value={bannerTagline}
                            onChange={(e) => setBannerTagline(e.target.value)}
                            placeholder="Ej: Envíos gratis a todo el Perú en compras mayores a S/ 100"
                            className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                          />
                        </div>
                      )}

                      {currentSpec.textosPortada.includes("etiqueta") && (
                        <div className="space-y-1">
                          <label className="font-bold text-xs text-zinc-800">Etiqueta Inferior del Banner</label>
                          <input
                            type="text"
                            value={bannerBottomTag}
                            onChange={(e) => setBannerBottomTag(e.target.value)}
                            placeholder="Ej: Oferta por tiempo limitado"
                            className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECCIÓN 3: MÓDULOS & FUNCIONES */}
          {activeSection === "modulos" && (
            <div className="rounded-3xl border border-zinc-200/85 bg-white p-6 shadow-sm space-y-6 animate-in fade-in duration-200">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900">Módulos & Funcionalidades del Catálogo</h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Haz clic en los botones de acción para gestionar cada función o desbloquear los módulos con un plan superior.
                </p>
              </div>

              <div className="space-y-3">
                {/* Carrusel de Destacados */}
                {currentSpec.destacados && (
                  <div className="p-4 rounded-2xl border bg-zinc-50/50 space-y-3 animate-in fade-in duration-200">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                          <Sparkles className="h-4.5 w-4.5 text-amber-600" />
                        </div>
                        <div>
                          <h4 className="font-bold text-xs text-zinc-900 flex items-center gap-2">
                            Mostrar sección de destacados al inicio
                            <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[9px] font-extrabold py-0.5">
                              Carrusel
                            </Badge>
                          </h4>
                          <p className="text-[11px] text-zinc-500">
                            Carrusel con tus productos destacados u ofertas, arriba del catálogo.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showFeatured}
                            onChange={(e) => setShowFeatured(e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-9 h-5 bg-zinc-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary" />
                        </label>
                      </div>
                    </div>
                    {shouldShowFeaturedNoOffersNotice(
                      currentSpec.destacados,
                      showFeatured,
                      onSaleProductsCount
                    ) && (
                      <div
                        data-testid="featured-no-offers-notice"
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-2.5 text-[11px] text-amber-900"
                      >
                        <span>Marca productos en oferta para que aparezcan aquí.</span>
                        <Link
                          to="/admin/productos"
                          className="font-bold text-primary hover:underline shrink-0"
                        >
                          Ir a Productos →
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {/* Porcentaje de Descuento en Ofertas (F40) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border bg-zinc-50/50 gap-3 animate-in fade-in duration-200">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0">
                      <Percent className="h-4.5 w-4.5 text-emerald-600" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-zinc-900 flex items-center gap-2">
                        Mostrar % de descuento en mis ofertas
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white shadow-sm">
                          {showDiscountPct ? "-20%" : "Oferta"}
                        </span>
                      </h4>
                      <p className="text-[11px] text-zinc-500">
                        Cambia la etiqueta "Oferta" por el porcentaje exacto (ej. "-20%") en ofertas con al menos 5% de descuento.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showDiscountPct}
                        onChange={(e) => setShowDiscountPct(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-zinc-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary" />
                    </label>
                  </div>
                </div>

                {/* Precios por mayor */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border bg-zinc-50/50 gap-3 animate-in fade-in duration-200">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-indigo-100 flex items-center justify-center shrink-0">
                      <Layers className="h-4.5 w-4.5 text-indigo-600" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-zinc-900 flex items-center gap-2">
                        Precios por mayor
                        {!planAllowsWholesale(store) && (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[9px] font-extrabold py-0.5">
                            Disponible en Emprendedor
                          </Badge>
                        )}
                      </h4>
                      <p className="text-[11px] text-zinc-500">
                        Permite definir escalas de precios por volumen en tus productos y aplicar descuentos automáticos en el carrito.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {!planAllowsWholesale(store) && (
                      <Link to="/admin/plan">
                        <Button size="sm" variant="ghost" className="text-xs h-8 text-primary font-bold">
                          Ampliar Plan
                        </Button>
                      </Link>
                    )}
                    <label className={cn("relative inline-flex items-center", planAllowsWholesale(store) ? "cursor-pointer" : "cursor-not-allowed opacity-60")}>
                      <input
                        type="checkbox"
                        checked={planAllowsWholesale(store) && wholesaleEnabled}
                        disabled={!planAllowsWholesale(store)}
                        onChange={(e) => setWholesaleEnabled(e.target.checked)}
                        className="sr-only peer disabled:cursor-not-allowed"
                      />
                      <div className="w-9 h-5 bg-zinc-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary" />
                    </label>
                  </div>
                </div>

                {/* 0. Cintillo Promocional / Barra de Anuncios (Envío Gratis) */}
                <div className="p-4 rounded-2xl border bg-zinc-50/50 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-orange-100 flex items-center justify-center shrink-0">
                        <Sparkles className="h-4.5 w-4.5 text-orange-600" />
                      </div>
                      <div>
                        <h4 className="font-bold text-xs text-zinc-900 flex items-center gap-2">
                          Cintillo Promocional / Envío Gratis
                          <Badge className="bg-orange-100 text-orange-800 border-orange-200 text-[9px] font-extrabold py-0.5">
                            Barra Superior
                          </Badge>
                          {!planAllowsPromoBar(store) && (
                            <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[9px] font-extrabold py-0.5">
                              Disponible en Pro
                            </Badge>
                          )}
                        </h4>
                        <p className="text-[11px] text-zinc-500">
                          Muestra un anuncio superior en el catálogo (Envío gratis, descuentos, avisos importantes).
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      {!planAllowsPromoBar(store) && (
                        <Link to="/admin/plan">
                          <Button size="sm" variant="ghost" className="text-xs h-8 text-primary font-bold">
                            Ampliar Plan
                          </Button>
                        </Link>
                      )}
                      <label className={cn("relative inline-flex items-center", planAllowsPromoBar(store) ? "cursor-pointer" : "cursor-not-allowed opacity-60")}>
                        <input
                          type="checkbox"
                          checked={planAllowsPromoBar(store) && promoBarEnabled}
                          disabled={!planAllowsPromoBar(store)}
                          onChange={(e) => setPromoBarEnabled(e.target.checked)}
                          className="sr-only peer disabled:cursor-not-allowed"
                        />
                        <div className="w-9 h-5 bg-zinc-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary" />
                      </label>
                    </div>
                  </div>

                  {planAllowsPromoBar(store) && promoBarEnabled && (
                    <div className="pt-3 border-t border-zinc-200/80 space-y-3 animate-in fade-in duration-200">
                      <div className="space-y-1">
                        <label className="font-bold text-xs text-zinc-800">Texto del Anuncio / Oferta</label>
                        <input
                          type="text"
                          value={promoBarText}
                          onChange={(e) => setPromoBarText(e.target.value)}
                          placeholder="Ej: ¡Envío gratis a partir de S/. 150 en todos los pedidos!"
                          className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="font-bold text-xs text-zinc-800">Acción al Hacer Clic</label>
                          <select
                            data-testid="promo-bar-action-type"
                            value={promoBarActionType}
                            onChange={(e) => {
                              const nextType = e.target.value as
                                | "none"
                                | "product"
                                | "category"
                                | "url"
                                | "coupon"
                                | "cart";
                              setPromoBarActionType(nextType);
                              setPromoProductQuery("");
                              const savedType = store?.promoBarActionType || "none";
                              const savedValue = store?.promoBarActionValue || "";
                              if (nextType === savedType) {
                                setPromoBarActionValue(savedValue);
                              } else {
                                setPromoBarActionValue("");
                              }
                            }}
                            className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                          >
                            <option value="none">Sin botón (Solo mensaje)</option>
                            <option value="cart">Abrir Carrito</option>
                            <option value="url">Abrir Enlace Externo</option>
                            <option value="category">Ir a Categoría</option>
                            <option value="product">Ver Producto</option>
                            {promoBarActionType === "coupon" && (
                              <option value="coupon">Copiar Cupón</option>
                            )}
                          </select>
                        </div>

                        {promoBarActionType === "category" && (
                          <div className="space-y-1">
                            <label className="font-bold text-xs text-zinc-800">Categoría de destino</label>
                            <select
                              data-testid="promo-bar-category-select"
                              value={promoBarActionValue}
                              onChange={(e) => setPromoBarActionValue(e.target.value)}
                              className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                            >
                              <option value="">Elige una categoría…</option>
                              {!selectedPromoCategoryExists && promoBarActionValue && (
                                <option value={promoBarActionValue}>
                                  Categoría guardada (ya no existe)
                                </option>
                              )}
                              {promoCategories.map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.label}
                                </option>
                              ))}
                            </select>
                            {!selectedPromoCategoryExists && promoBarActionValue && (
                              <p
                                role="alert"
                                data-testid="promo-bar-missing-notice"
                                className="text-[11px] font-medium text-amber-700"
                              >
                                Esa categoría ya no existe. Elige otra.
                              </p>
                            )}
                          </div>
                        )}

                        {promoBarActionType === "product" && (
                          <div className="space-y-1.5 sm:col-span-2">
                            <label className="font-bold text-xs text-zinc-800">Producto de destino</label>
                            {selectedPromoProductMissing && (
                              <p
                                role="alert"
                                data-testid="promo-bar-missing-notice"
                                className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5"
                              >
                                Ese producto ya no existe. Elige otro.
                              </p>
                            )}
                            {selectedPromoProduct && (
                              <div
                                data-testid="promo-bar-selected-product"
                                className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs"
                              >
                                <span className="font-semibold text-zinc-900 truncate">
                                  Elegido: {selectedPromoProduct.name}
                                </span>
                                <Check className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                              </div>
                            )}
                            <div className="relative">
                              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="search"
                                data-testid="promo-bar-product-search"
                                value={promoProductQuery}
                                onChange={(e) => setPromoProductQuery(e.target.value)}
                                placeholder="Buscar producto por nombre..."
                                className="w-full h-10 rounded-xl border border-input bg-white pl-8 pr-3 text-xs font-medium"
                              />
                            </div>
                            <div
                              data-testid="promo-bar-product-list"
                              className="max-h-48 overflow-y-auto rounded-xl border border-input bg-white divide-y divide-zinc-100"
                            >
                              {filteredPromoProducts.length === 0 ? (
                                <p className="px-3 py-3 text-[11px] text-zinc-500 text-center">
                                  {promoVisibleProducts.length === 0
                                    ? "Aún no tienes productos visibles."
                                    : "No encontramos productos con ese nombre."}
                                </p>
                              ) : (
                                <>
                                  {filteredPromoProducts.slice(0, 60).map((prod) => {
                                    const isSelected = prod.id === promoBarActionValue;
                                    return (
                                      <button
                                        key={prod.id}
                                        type="button"
                                        data-testid={`promo-bar-product-option-${prod.id}`}
                                        onClick={() => setPromoBarActionValue(prod.id)}
                                        className={cn(
                                          "w-full min-h-[44px] px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer",
                                          isSelected
                                            ? "bg-primary/10 text-zinc-900 font-bold"
                                            : "hover:bg-zinc-50 text-zinc-700 font-medium"
                                        )}
                                      >
                                        <span className="truncate">{prod.name}</span>
                                        {isSelected && (
                                          <Check className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                                        )}
                                      </button>
                                    );
                                  })}
                                  {filteredPromoProducts.length > 60 && (
                                    <p className="px-3 py-2 text-[11px] text-zinc-500 text-center bg-zinc-50">
                                      Mostrando 60 de {filteredPromoProducts.length}. Escribe el nombre para filtrar.
                                    </p>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        {(promoBarActionType === "url" || promoBarActionType === "coupon") && (
                          <div className="space-y-1">
                            <label className="font-bold text-xs text-zinc-800">
                              {promoBarActionType === "url" ? "URL del Enlace" : "Código del Cupón"}
                            </label>
                            <input
                              type="text"
                              value={promoBarActionValue}
                              onChange={(e) => setPromoBarActionValue(e.target.value)}
                              placeholder={promoBarActionType === "url" ? "https://..." : "Ej: VERANO10"}
                              className="w-full h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                            />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                        <div className="space-y-1">
                          <label className="font-bold text-[11px] text-zinc-700">Fondo Personalizado</label>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={promoBarBgColor || brandColor || "#ea580c"}
                              onChange={(e) => setPromoBarBgColor(e.target.value)}
                              className="h-8 w-10 rounded-lg cursor-pointer border border-zinc-200 p-0.5"
                            />
                            {promoBarBgColor && (
                              <button
                                type="button"
                                onClick={() => setPromoBarBgColor("")}
                                className="text-[10px] text-zinc-400 hover:text-zinc-700 underline"
                              >
                                Restablecer
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="font-bold text-[11px] text-zinc-700">Texto Personalizado</label>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={promoBarTextColor || "#ffffff"}
                              onChange={(e) => setPromoBarTextColor(e.target.value)}
                              className="h-8 w-10 rounded-lg cursor-pointer border border-zinc-200 p-0.5"
                            />
                            {promoBarTextColor && (
                              <button
                                type="button"
                                onClick={() => setPromoBarTextColor("")}
                                className="text-[10px] text-zinc-400 hover:text-zinc-700 underline"
                              >
                                Restablecer
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between p-2 rounded-xl border bg-white mt-auto h-10">
                          <span className="font-bold text-xs text-zinc-700">Marquesina (Scroll)</span>
                          <input
                            type="checkbox"
                            checked={promoBarIsMarquee}
                            onChange={(e) => setPromoBarIsMarquee(e.target.checked)}
                            className="h-4 w-4 rounded accent-primary cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* 1. Marca de Agua Dizi */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border bg-zinc-50/50 gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-zinc-200 flex items-center justify-center shrink-0">
                      <Megaphone className="h-4.5 w-4.5 text-zinc-700" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-zinc-900">Marca de Agua Dizi</h4>
                      <p className="text-[11px] text-zinc-500">
                        {currentPlanLevel === 0
                          ? "Visible al pie en tu plan actual"
                          : (store?.showDiziBranding ?? false)
                            ? "Visible en tu catálogo (puedes ocultarla en Configuración)"
                            : "Oculta automáticamente en tu plan activo"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {currentPlanLevel === 0 ? (
                      <Link to="/admin/plan">
                        <Button size="sm" variant="outline" className="text-xs h-8 border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold">
                          Quitar Marca de Agua
                        </Button>
                      </Link>
                    ) : (
                      <>
                        {(store?.showDiziBranding ?? false) ? (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[10px] font-bold">
                            Visible
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px] font-bold">
                            ✓ Oculta (Marca Propia)
                          </Badge>
                        )}
                        <Link to="/admin/configuracion">
                          <Button size="sm" variant="ghost" className="text-xs h-8 text-primary font-bold">
                            Configuración
                          </Button>
                        </Link>
                      </>
                    )}
                  </div>
                </div>

                {/* 2. Banners en Portada (Hasta 5 Banners según Plan) */}
                {currentSpec.portada === "ninguna" ? (
                  <div className="p-4 rounded-2xl border border-zinc-200/80 bg-zinc-50/50 space-y-2">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-zinc-100 flex items-center justify-center shrink-0">
                        <Image className="h-4.5 w-4.5 text-zinc-400" />
                      </div>
                      <div>
                        <h4 className="font-bold text-xs text-zinc-900">Banners en Portada</h4>
                        <p className="text-xs text-zinc-600 mt-1">
                          Este diseño no usa portada. Si quieres mostrar banners, elige un diseño con portada:
                        </p>
                        <p className="text-xs font-semibold text-zinc-800 mt-0.5">
                          Grilla Simétrica, Portada con Banner, Bloom Estándar, Bloom Floral, Bite, Nature o Lookbook.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl border bg-zinc-50/50 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
                          <Image className="h-4.5 w-4.5 text-blue-600" />
                        </div>
                        <div>
                          <h4 className="font-bold text-xs text-zinc-900 flex items-center gap-2">
                            Banners en Portada
                            <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[9px] font-extrabold py-0.5">
                              {effectivePlan === "semilla"
                                ? "0 Banners en tu plan actual"
                                : effectivePlan === "emprendedor"
                                  ? "1 Banner Max"
                                  : effectivePlan === "pro"
                                    ? "Carrusel 3 Banners"
                                    : "Carrusel 5 Banners"}
                            </Badge>
                          </h4>
                          <p className="text-[11px] text-zinc-500">
                            {maxAllowedBanners === 0
                              ? "Tu plan actual no incluye imágenes personalizadas en portada. Actualiza a Emprendedor (1 banner) o Pro/Ilimitado (hasta 5 en carrusel)."
                              : `Gestiona hasta ${maxAllowedBanners} banner(s) para la portada de tu catálogo. (${bannerList.length}/${maxAllowedBanners} subidos)`}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1.5 text-[10px] sm:text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg w-fit shadow-2xs">
                            <span className="text-amber-600">📐 Tamaño recomendado:</span>
                            <span className="font-black text-amber-950">1200 × 400 px</span>
                            <span className="text-amber-700 font-normal hidden sm:inline">(Formato panorámico 3:1)</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        {maxAllowedBanners > 0 && bannerList.length < maxAllowedBanners && (
                          <label className="cursor-pointer">
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleAddBanner(file);
                              }}
                              className="hidden"
                            />
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-700 shadow-xs transition">
                              <Upload className="h-3.5 w-3.5 text-primary" />
                              + Agregar Banner ({bannerList.length + 1}/{maxAllowedBanners})
                            </span>
                          </label>
                        )}
                        {currentPlanLevel < 3 && (
                          <Link to="/admin/plan">
                            <Button size="sm" variant="ghost" className="text-xs h-8 text-primary font-bold">
                              Ampliar Plan
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>

                    {/* Selector de Corte del Banner (solo si spec.corteBanner y no tiene estiloFijo) */}
                    {currentSpec.corteBanner && !currentSpec.estiloFijo && (
                      <div className="pt-3 border-t border-zinc-200/80 space-y-1.5">
                        <label className="font-bold text-xs text-zinc-800">Corte del Banner</label>
                        <select
                          value={bannerStyle}
                          onChange={(e) => setBannerStyle(e.target.value as any)}
                          className="w-full sm:w-64 h-10 rounded-xl border border-input bg-white px-3 text-xs font-semibold"
                        >
                          <option value="framed">Con Margen (Enmarcado)</option>
                          <option value="direct">Directo (Ancho Completo)</option>
                          <option value="curved">Curvado (Bordes Suaves)</option>
                        </select>
                      </div>
                    )}

                    {/* Banner Gallery Grid */}
                    {bannerList.length > 0 && (
                      <div className="pt-3 border-t border-zinc-200/80 space-y-2">
                        <p className="text-xs font-bold text-zinc-800" data-testid="banners-list-heading">
                          {maxAllowedBanners === 0
                            ? `Imágenes cargadas (${bannerList.length})`
                            : `Imágenes Cargadas (${bannerList.length} de ${maxAllowedBanners})`}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                          {bannerList.map((url, idx) => (
                            <div
                              key={idx}
                              className="relative rounded-2xl border border-zinc-200 bg-white p-2.5 space-y-2 group shadow-xs hover:border-primary/40 transition"
                            >
                              <div className="relative aspect-[16/7] w-full rounded-xl overflow-hidden bg-zinc-100 border border-zinc-100">
                                <img
                                  src={url}
                                  alt={`Banner ${idx + 1}`}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-xs text-white text-[9px] font-bold">
                                  Banner #{idx + 1}
                                </span>
                              </div>

                              <div className="flex items-center justify-between pt-1">
                                <label className="cursor-pointer text-[10px] text-zinc-600 font-bold hover:text-primary transition flex items-center gap-1">
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleAddBanner(file, idx);
                                    }}
                                    className="hidden"
                                  />
                                  <Upload className="h-3 w-3" /> Reemplazar
                                </label>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveBanner(idx)}
                                  className="text-[10px] text-red-600 hover:text-red-700 font-bold flex items-center gap-1"
                                >
                                  <Trash2 className="h-3 w-3" /> Eliminar
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. Buscador Inteligente (F60 P4: libre en todos los planes según Hoja de Precios) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border bg-zinc-50/50 gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-indigo-50 flex items-center justify-center shrink-0">
                      <Search className="h-4.5 w-4.5 text-indigo-600" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-zinc-900">Buscador Inteligente</h4>
                      <p className="text-[11px] text-zinc-500">Filtro en tiempo real para encontrar artículos al instante</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <Badge
                      data-testid="search-module-active-badge"
                      className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px] font-bold"
                    >
                      ✓ Activo
                    </Badge>
                  </div>
                </div>

                {/* 4. Catálogo en PDF */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border bg-zinc-50/50 gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                      <FileText className="h-4.5 w-4.5 text-emerald-600" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-zinc-900">Exportar Catálogo en PDF</h4>
                      <p className="text-[11px] text-zinc-500">Genera un PDF interactivo con enlaces hacia tu WhatsApp</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {currentPlanLevel >= 1 ? (
                      <Suspense fallback={null}>
                        <CatalogPdfExportButton store={store} variant="admin" />
                      </Suspense>
                    ) : (
                      <Link to="/admin/plan">
                        <Button size="sm" variant="outline" className="text-xs h-8 border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-semibold gap-1">
                          <Lock className="h-3 w-3" /> Desbloquear
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>

                {/* 5. Estadísticas de Visitas */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border bg-zinc-50/50 gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-purple-50 flex items-center justify-center shrink-0">
                      <BarChart3 className="h-4.5 w-4.5 text-purple-600" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-zinc-900">Estadísticas de Visitas</h4>
                      <p className="text-[11px] text-zinc-500">Métricas de tráfico y clics en tiempo real</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {currentPlanLevel >= 2 ? (
                      <Link to="/admin/dashboard">
                        <Button size="sm" variant="outline" className="text-xs h-8 font-semibold">
                          Ver Estadísticas
                        </Button>
                      </Link>
                    ) : (
                      <Link to="/admin/plan">
                        <Button size="sm" variant="outline" className="text-xs h-8 border-purple-200 text-purple-700 hover:bg-purple-50 font-semibold gap-1">
                          <Lock className="h-3 w-3" /> Desbloquear
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Panel de Live Preview Lateral (Solo visible en escritorio desktop) */}
        <div className="hidden lg:block lg:col-span-5">
          <div className="sticky top-6 rounded-3xl border border-zinc-900 bg-[#09090b] p-3 shadow-2xl space-y-3">
            <div className="flex items-center justify-between px-3 pt-2 text-white">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-xs font-bold">Live Preview</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsPreviewOpen(true)}
                className="text-zinc-400 hover:text-white text-xs gap-1.5 h-7 px-2"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Expandir
              </Button>
            </div>

            {/* Frame de Teléfono Simulado */}
            <div className="relative aspect-[9/16] w-full overflow-hidden rounded-[24px] border border-zinc-800 bg-zinc-950 shadow-inner">
              <PublicCatalog key={selectedStructure} store={previewStore as any} mode="catalog" isMockup={true} />
            </div>
          </div>
        </div>
      </div>

      {/* Barra fija inferior para Móviles (F60 P3 / F67 componente común MobileSaveBar) */}
      <MobileSaveBar
        isDirty={isDirty}
        isSaving={isSaving}
        onSave={save}
        dirtyLabel="Tienes cambios sin guardar"
        barTestId="mobile-design-action-bar"
        saveButtonTestId="mobile-save-design-btn"
        secondaryAction={
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsPreviewOpen(true)}
            className="flex-1 h-10 rounded-xl text-xs font-bold gap-1.5 bg-white border-border/80 cursor-pointer"
          >
            <Eye className="h-4 w-4" />
            <span>Vista previa</span>
          </Button>
        }
      />

      {unsavedDialog}

      {/* MODAL DE VISTA PREVIA FULLSCREEN (Ultra Optimizado) */}
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="p-0 overflow-hidden bg-background border-border/80 rounded-3xl max-w-lg w-[95vw] h-[92vh] flex flex-col shadow-2xl [&>button:last-child]:hidden">
          <DialogHeader className="px-4 py-3 bg-card border-b border-border/60 flex flex-row items-center justify-between shrink-0">
            <DialogTitle className="text-foreground text-xs sm:text-sm font-heading font-extrabold flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
              Vista Previa de tu Catálogo
            </DialogTitle>

            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setIsPreviewOpen(false)}
              className="h-8 px-3.5 rounded-xl text-xs font-extrabold gap-1 text-white bg-red-600 hover:bg-red-700 active:scale-95 shadow-xs cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span>Cerrar</span>
            </Button>
          </DialogHeader>

          <div className="flex-1 w-full h-full overflow-y-auto bg-background">
            {isPreviewOpen && (
              <PublicCatalog key={selectedStructure} store={previewStore as any} mode="catalog" isMockup={true} />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
