import { createFileRoute, useNavigate } from "@tanstack/react-router";
import React, { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { useApp } from "@/lib/store";
import { logFunnelStep } from "@/lib/signup-funnel";
import {
  clearFirstSessionProgressActive,
  findLastCreatedProduct,
  getPublishedCardPreviewUrl,
  isFirstSessionProgressActive,
  markFirstSessionProgressActive,
  preloadPublishedImage,
  scheduleSafeRevoke,
  shouldLogSaltoProducto,
  shouldReopenFirstSessionProgress,
  type LocalPreviewEntry,
} from "@/lib/first-session-preview";
import { getProductNameExample } from "@/lib/rubros";
import { isStoreEligibleForCompletaTuTienda } from "@/components/admin/CompletaTuTienda";
import { getStoreAccessState, useAppConfig } from "@/lib/access-state";
import { formatProductsPlanLabel } from "@/lib/panel-home";
import { cn } from "@/lib/utils";
import {
  loadRecentBulkUploads,
  saveRecentBulkUploads,
  findRecentDuplicateFiles,
  getBulkFileSignature,
} from "@/lib/bulk-upload-utils";
import { DIZI_SUPPORT_PHONE, buildWaUrl } from "@/lib/whatsapp";
import {
  PLANS,
  type Product,
  type ProductVariation,
  type WholesaleTier,
  getEffectivePlan,
  getEffectiveProductLimit,
  isSubscriptionExpired,
  getImageSpec,
} from "@/lib/types";
import { WholesaleEditor } from "@/components/admin/WholesaleEditor";
import { PriceField } from "@/components/admin/PriceField";
import { parsePriceInput, resolvePriceValue } from "@/lib/price-input";
import { validateTiers } from "@/lib/wholesale";
import { isProductIncomplete, isPlaceholderOrFilename } from "@/lib/products";
import {
  initialPriceState,
  usedOptionsCount,
  needsConsultConfirm,
  validateEssentials,
  countBulkWithoutPrice,
} from "@/lib/product-form";
import { ProductConflictError } from "@/lib/product-sync";
import { resolveFilteredSwapIndices } from "@/lib/product-order";
import {
  PRODUCTS_PAGE_SIZE,
  getNextVisibleCount,
  sliceVisibleProducts,
} from "@/lib/product-list-window";
import { useIsMobile } from "@/hooks/use-mobile";
import { ImageUploadGuided } from "@/components/admin/ImageUploadGuided";
import { FirstSessionPhotoFlow } from "@/components/admin/FirstSessionPhotoFlow";
import { FirstSessionProgress } from "@/components/admin/FirstSessionProgress";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Pencil,
  Trash2,
  Plus,
  ImageIcon,
  Lock,
  Loader2,
  Tag,
  Check,
  LayoutGrid,
  Layers,
  X,
  Package,
  Search,
  CupSoda,
  Pizza,
  IceCream,
  Cake,
  Utensils,
  Flower,
  Gift,
  Heart,
  Sprout,
  Leaf,
  Images,
  Sparkles,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Link2,
  ArrowUp,
  ArrowDown,
  Shirt,
  Gem,
  Smartphone,
  Laptop,
  Headphones,
  Gamepad,
  Home,
  Lightbulb,
  Sofa,
  Dumbbell,
  Scissors,
  Camera,
  Coffee,
  Beer,
  Croissant,
  Copy,
  Percent,
  Info,
  Share2,
} from "lucide-react";
import { toast } from "sonner";
import { classifySaveError } from "@/lib/save-errors";
import { formatPrice } from "@/lib/whatsapp";
import type { Category } from "@/lib/types";
import { convertImageToWebP, convertImageUrlToWebP, createCard900FromFile } from "@/lib/image-utils";
import { getCategorySlug, buildStoreUrl } from "@/lib/category-link";

// Carga perezosa (lazy) del generador de imágenes de estados (F46)
const ShareImageDialog = React.lazy(() =>
  import("@/components/admin/ShareImageDialog").then((m) => ({ default: m.ShareImageDialog }))
);

/**
 * @file admin.productos.tsx
 * @description Módulo de administración de productos, inventario, categorías y variantes (/admin/productos).
 * Gestiona el ciclo completo de vida del catálogo:
 * - Creación y edición con carga guiada de imágenes y compresión a WebP.
 * - Variantes con precio y fotografía diferenciada.
 * - Categorización y filtros por estado.
 * - Reordenamiento visual táctil/drag-and-drop con sincronización debounced en base de datos.
 * - Eliminación automática de productos de prueba (samples).
 */

export const Route = createFileRoute("/admin/productos")({
  validateSearch: (search: Record<string, unknown>): { bienvenida?: number; modo?: string } => {
    const out: { bienvenida?: number; modo?: string } = {};
    const raw = search.bienvenida;
    if (raw === 1 || raw === "1" || raw === '"1"') {
      out.bienvenida = 1;
    }
    const rawModo = search.modo;
    if (typeof rawModo === "string" && rawModo.replace(/"/g, "") === "fotos") {
      out.modo = "fotos";
    }
    return out;
  },
  component: ProductsPage,
});

const empty = (): Product => ({
  id: "",
  name: "",
  price: 0,
  isOnSale: false,
  visible: true,
  isSample: false,
  categoryId: "",
  image: "",
});

const parseCategoryName = (name: string, icon?: string) => {
  if (!name) return { label: "", iconKey: icon || "" };
  if (name.includes("|")) {
    const [label, iconKey] = name.split("|");
    return {
      label: label ? label.trim() : "",
      iconKey: icon ? icon.trim() : (iconKey ? iconKey.trim() : ""),
    };
  }
  return {
    label: name.trim(),
    iconKey: icon ? icon.trim() : "",
  };
};

function CategoryIcon({ iconKey, className }: { iconKey: string; className?: string }) {
  const sizeClass = className || "h-4 w-4";
  switch (iconKey) {
    case "burger":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={sizeClass}
        >
          <path d="M3 11c0-3.3 2.7-6 6-6h6c3.3 0 6 2.7 6 6" />
          <path d="M2 13h20" />
          <path d="M4 17h16" />
          <path d="M3 17c0 2.2 1.8 4 4 4h10c2.2 0 4-1.8 4-4" />
        </svg>
      );
    case "fries":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={sizeClass}
        >
          <path d="M5 11l1.5 9h11l1.5-9" />
          <path d="M8 11V4M12 11V3M16 11V5M10 11V6M14 11V6" />
        </svg>
      );
    case "combo":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={sizeClass}
        >
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M3 12h18" />
          <path d="M12 12v9" />
        </svg>
      );
    case "drink":
      return <CupSoda className={sizeClass} />;
    case "pizza":
      return <Pizza className={sizeClass} />;
    case "icecream":
      return <IceCream className={sizeClass} />;
    case "dessert":
      return <Cake className={sizeClass} />;
    case "flower":
      return <Flower className={sizeClass} />;
    case "gift":
      return <Gift className={sizeClass} />;
    case "heart":
      return <Heart className={sizeClass} />;
    case "sprout":
      return <Sprout className={sizeClass} />;
    case "leaf":
      return <Leaf className={sizeClass} />;
    case "shirt":
      return <Shirt className={sizeClass} />;
    case "gem":
      return <Gem className={sizeClass} />;
    case "smartphone":
      return <Smartphone className={sizeClass} />;
    case "laptop":
      return <Laptop className={sizeClass} />;
    case "headphones":
      return <Headphones className={sizeClass} />;
    case "gamepad":
      return <Gamepad className={sizeClass} />;
    case "home":
      return <Home className={sizeClass} />;
    case "lightbulb":
      return <Lightbulb className={sizeClass} />;
    case "sofa":
      return <Sofa className={sizeClass} />;
    case "dumbbell":
      return <Dumbbell className={sizeClass} />;
    case "scissors":
      return <Scissors className={sizeClass} />;
    case "camera":
      return <Camera className={sizeClass} />;
    case "coffee":
      return <Coffee className={sizeClass} />;
    case "beer":
      return <Beer className={sizeClass} />;
    case "croissant":
      return <Croissant className={sizeClass} />;
    case "sparkles":
      return <Sparkles className={sizeClass} />;
    case "bouquet":
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={sizeClass}
        >
          <path d="M12 2a3 3 0 0 0-3 3c0 2 3 5 3 5s3-3 3-5a3 3 0 0 0-3-3z" />
          <path d="M8 6a3 3 0 0 0-3 3c0 2 3 5 3 5s3-3 3-5a3 3 0 0 0-3-3z" />
          <path d="M16 6a3 3 0 0 0-3 3c0 2 3 5 3 5s3-3 3-5a3 3 0 0 0-3-3z" />
          <path d="M12 10v12M9 14l6 6M15 14l-6 6" />
        </svg>
      );
    default:
      return <Tag className={sizeClass} />;
  }
}

const NICHE_ICONS: Record<string, { key: string; label: string }[]> = {
  bite: [
    { key: "", label: "Ninguno" },
    { key: "burger", label: "Burgers" },
    { key: "fries", label: "Papas" },
    { key: "drink", label: "Bebidas" },
    { key: "combo", label: "Combos" },
    { key: "dessert", label: "Postres" },
    { key: "pizza", label: "Pizza" },
    { key: "icecream", label: "Helado" },
  ],
  bloom: [
    { key: "", label: "Ninguno" },
    { key: "flower", label: "Flores" },
    { key: "bouquet", label: "Arreglos" },
    { key: "gift", label: "Regalos" },
    { key: "heart", label: "Amor" },
    { key: "sprout", label: "Plantas" },
    { key: "leaf", label: "Follaje" },
  ],
  nature: [
    { key: "", label: "Ninguno" },
    { key: "flower", label: "Flores" },
    { key: "bouquet", label: "Arreglos" },
    { key: "gift", label: "Regalos" },
    { key: "heart", label: "Amor" },
    { key: "sprout", label: "Plantas" },
    { key: "leaf", label: "Follaje" },
  ],
};

import { getDesignSpec, modelSupportsCategoryIcons, resolveStructureId } from "@/lib/design-catalog";

const isPremiumModel = (model?: string, niche?: string) => getDesignSpec(model, niche).iconosCategoria;

const supportsFeaturedProducts = (model?: string, niche?: string) => getDesignSpec(model, niche).destacados;

const getNicheLabel = (model?: string) => {
  return "Ícono de la Categoría";
};

const getAvailableIcons = (store: any) => {
  return [
    { key: "", label: "Ninguno" },
    { key: "burger", label: "Burgers" },
    { key: "fries", label: "Papas" },
    { key: "drink", label: "Bebidas" },
    { key: "combo", label: "Combos" },
    { key: "pizza", label: "Pizza" },
    { key: "icecream", label: "Helado" },
    { key: "dessert", label: "Postres" },
    { key: "coffee", label: "Café" },
    { key: "beer", label: "Bar/Licores" },
    { key: "croissant", label: "Panadería" },
    { key: "flower", label: "Flores" },
    { key: "bouquet", label: "Arreglos" },
    { key: "gift", label: "Regalos" },
    { key: "heart", label: "Amor" },
    { key: "sprout", label: "Plantas" },
    { key: "leaf", label: "Follaje" },
    { key: "shirt", label: "Ropa/Moda" },
    { key: "gem", label: "Joyas/Accesorios" },
    { key: "smartphone", label: "Celulares" },
    { key: "laptop", label: "Laptops/PC" },
    { key: "headphones", label: "Audífonos" },
    { key: "gamepad", label: "Videojuegos" },
    { key: "home", label: "Hogar/Deco" },
    { key: "lightbulb", label: "Iluminación" },
    { key: "sofa", label: "Muebles" },
    { key: "dumbbell", label: "Deportes/Fitness" },
    { key: "scissors", label: "Estética/Salón" },
    { key: "camera", label: "Fotografía" },
    { key: "sparkles", label: "Novedades/Destacados" },
  ];
};

const getCleanCategoryName = (rawName: string) => {
  if (!rawName) return "";
  const { label } = parseCategoryName(rawName);
  return label;
};

/* ── Selector de categoría con creación inline ── */
function CategorySelect({
  value,
  categories,
  onChange,
  onCreateCategory,
  storeModel,
  hasError = false,
}: {
  value: string;
  categories: Category[];
  onChange: (id: string) => void;
  onCreateCategory: (name: string) => Promise<string | null>;
  storeModel?: string;
  hasError?: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);

  const handleCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setSaving(true);
    const newId = await onCreateCategory(trimmed);
    if (newId) {
      onChange(newId);
      setNewName("");
      setCreating(false);
    }
    setSaving(false);
  };

  if (creating) {
    return (
      <div className="flex gap-1.5">
        <Input
          autoFocus
          placeholder="Nombre de categoría..."
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          ref={(el) => {
            if (el) {
              const handleNativeKeyDown = (e: KeyboardEvent) => {
                if (e.key === " ") e.stopPropagation();
              };
              if ((el as any)._keydownHandler) {
                el.removeEventListener("keydown", (el as any)._keydownHandler);
              }
              el.addEventListener("keydown", handleNativeKeyDown);
              (el as any)._keydownHandler = handleNativeKeyDown;
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleCreate();
            }
            if (e.key === "Escape") {
              setCreating(false);
              setNewName("");
            }
          }}
          className="h-12 min-h-[48px] text-base rounded-xl"
        />
        <button
          type="button"
          onClick={handleCreate}
          disabled={saving || !newName.trim()}
          className="h-12 min-w-[44px] px-3 shrink-0 rounded-xl bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-50 hover:opacity-90 transition"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4" />
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            setCreating(false);
            setNewName("");
          }}
          className="h-12 min-w-[44px] px-3 shrink-0 rounded-xl border text-sm text-muted-foreground hover:bg-muted transition"
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          className={cn(
            "flex-1 min-w-0 h-[52px] min-h-[52px] text-base rounded-xl",
            hasError && "border-red-500 focus:ring-red-500",
          )}
        >
          <SelectValue placeholder="Selecciona una..." />
        </SelectTrigger>
        <SelectContent>
          {categories.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">Sin categorías aún</div>
          )}
          {categories.map((c) => {
            const { label, iconKey } = parseCategoryName(c.name);
            return (
              <SelectItem key={c.id} value={c.id}>
                <div className="flex items-center gap-2">
                  {isPremiumModel(storeModel) && iconKey && (
                    <CategoryIcon
                      iconKey={iconKey}
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                    />
                  )}
                  <span>{label}</span>
                </div>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      <button
        type="button"
        onClick={() => setCreating(true)}
        title="Nueva categoría"
        className="min-h-[52px] px-3.5 shrink-0 rounded-xl border border-dashed border-dizi-indigo/30 text-dizi-indigo font-semibold text-sm flex items-center justify-center gap-1 hover:bg-dizi-indigo/5 transition cursor-pointer"
      >
        + Nueva
      </button>
    </div>
  );
}

/* ── Modal de Producto Aislado para Máximo Rendimiento y Fluidez ── */
interface SingleProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: Product;
  store: any;
  imageSpec: any;
  onSave: (product: Product, baseProduct?: Product) => Promise<void>;
  onCreateCategory: (name: string) => Promise<string | null>;
  welcomeMode?: boolean;
  onSkipWelcome?: () => void;
  onAddAnother?: (categoryId: string) => void;
  showConfirm: (config: {
    title: string;
    description: string;
    cancelText?: string;
    actionText?: string;
    onAction: () => void;
    onCancel?: () => void;
  }) => void;
}

function SingleProductDialog({
  open,
  onOpenChange,
  product,
  store,
  imageSpec,
  onSave,
  onCreateCategory,
  welcomeMode = false,
  onSkipWelcome,
  onAddAnother,
  showConfirm,
}: SingleProductDialogProps) {
  const [baseSnapshot, setBaseSnapshot] = useState<Product>(product);
  const [editing, setEditing] = useState<Product>(product);
  const [variations, setVariations] = useState<ProductVariation[]>(product.variations || []);
  const [wholesaleTiers, setWholesaleTiers] = useState<WholesaleTier[]>(product.wholesaleTiers || []);
  const [priceInput, setPriceInput] = useState("");
  const [priceTouched, setPriceTouched] = useState(false);
  const [isConsultOnly, setIsConsultOnly] = useState(false);
  const [originalPriceInput, setOriginalPriceInput] = useState("");
  const [originalPriceTouched, setOriginalPriceTouched] = useState(false);
  const [varPriceTexts, setVarPriceTexts] = useState<Record<string, string>>({});
  const [varPriceTouched, setVarPriceTouched] = useState<Record<string, boolean>>({});
  const varPriceInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const originalPriceInputRef = useRef<HTMLInputElement>(null);
  const wholesalePriceErrorRef = useRef<{
    hasError: boolean;
    message: string | null;
    focusFirst: () => void;
  }>({ hasError: false, message: null, focusFirst: () => {} });
  const [isFeatured, setIsFeatured] = useState(false);
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const [showConsultConfirm, setShowConsultConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; category?: string }>({});
  const [showRatioGuide, setShowRatioGuide] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [importingUrl, setImportingUrl] = useState(false);
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);
  const categoryBoxRef = useRef<HTMLDivElement>(null);
  const fetchProductFresh = useApp((s) => s.fetchProductFresh);

  const isNewProduct =
    !product.id ||
    product.id === "" ||
    !store?.products?.some((p: any) => p.id === product.id);

  useEffect(() => {
    if (open) {
      setBaseSnapshot(product);
      const cleanDesc = (product.description || "").replace(/#destacado/g, "").trim();
      setEditing({
        ...product,
        description: cleanDesc,
      });
      const initialVars = (product.variations || []).map((v, i) => ({
        ...v,
        id: v.id || `var_init_${i}_${Math.random().toString(36).slice(2, 6)}`,
      }));
      setVariations(initialVars);
      const nextVarTexts: Record<string, string> = {};
      initialVars.forEach((v) => {
        nextVarTexts[v.id] = v.price !== null && v.price !== undefined ? v.price.toString() : "";
      });
      setVarPriceTexts(nextVarTexts);
      setVarPriceTouched({});
      setWholesaleTiers(product.wholesaleTiers || []);
      const priceState = initialPriceState(product, isNewProduct);
      setPriceInput(priceState.priceInput);
      setPriceTouched(false);
      setIsConsultOnly(priceState.isConsultOnly);
      setOriginalPriceInput(product.originalPrice ? product.originalPrice.toString() : "");
      setOriginalPriceTouched(false);
      setIsFeatured(
        product.description?.includes("#destacado") || product.name?.includes("#destacado") || false
      );
      setMoreOptionsOpen(!isNewProduct && usedOptionsCount(product) > 0);
      setShowConsultConfirm(false);
      setFieldErrors({});
      setShowRatioGuide(false);
      setImageUrlInput(
        typeof product.image === "string" &&
          product.image.startsWith("http") &&
          !product.image.includes(".supabase.co/")
          ? product.image
          : "",
      );
    }
  }, [open, product.id]);

  const handleAddVariation = () => {
    if (variations.length >= 10) {
      toast.error("Máximo 10 variaciones por producto");
      return;
    }
    const newVar: ProductVariation = {
      id: Math.random().toString(36).slice(2, 7),
      name: "",
      price: null,
      image: null,
    };
    setVariations((prev) => [...prev, newVar]);
    setVarPriceTexts((prev) => ({ ...prev, [newVar.id]: "" }));
  };

  const handleRemoveVariation = (index: number) => {
    const removed = variations[index];
    if (removed?.id) {
      setVarPriceTexts((prev) => {
        const next = { ...prev };
        delete next[removed.id];
        return next;
      });
      setVarPriceTouched((prev) => {
        const next = { ...prev };
        delete next[removed.id];
        return next;
      });
      delete varPriceInputRefs.current[removed.id];
    }
    setVariations((prev) => prev.filter((_, i) => i !== index));
  };

  const handleVarChange = (index: number, field: keyof ProductVariation, val: any) => {
    setVariations((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: val };
      return next;
    });
  };

  const handleUploadVarImage = async (index: number, file: File) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.error("La foto es muy pesada (máximo 50 MB)");
      return;
    }
    try {
      const webpData = await convertImageToWebP(file, "product");
      handleVarChange(index, "image", webpData);
      toast.success("Foto de variante cargada");
    } catch {
      toast.error("No se pudo procesar la imagen de la variante");
    }
  };

  const handleRemoveVarImage = (index: number) => {
    handleVarChange(index, "image", null);
  };

  const handleCloseAttempt = (isOpen: boolean) => {
    if (!isOpen) {
      const hadNoPrice =
        product.price === null || product.price === undefined || product.price === 0;
      const hasChanges =
        (editing.name || "").trim() !== (product.name || "").trim() ||
        priceInput.trim() !== (product.price ? product.price.toString() : "") ||
        isConsultOnly !== hadNoPrice ||
        editing.image !== (product.image || "") ||
        JSON.stringify(variations) !== JSON.stringify(product.variations || []) ||
        JSON.stringify(wholesaleTiers) !== JSON.stringify(product.wholesaleTiers || []) ||
        (editing.description || "").trim() !==
          ((product.description || "").replace(/#destacado/g, "").trim());

      if (hasChanges) {
        showConfirm({
          title: "Cambios sin guardar",
          description:
            "Tienes cambios sin guardar en este producto. ¿Deseas cerrar el formulario y perder los cambios?",
          actionText: "Descartar",
          cancelText: "Seguir editando",
          onAction: () => onOpenChange(false),
        });
        return;
      }
    }
    onOpenChange(isOpen);
  };

  const handleSave = async (forceConsult = false) => {
    let parsedPrice: number | null = null;
    if (!forceConsult && !isConsultOnly) {
      const priceRes = resolvePriceValue(
        priceInput,
        priceTouched,
        isNewProduct ? null : baseSnapshot.price,
      );
      if (!priceRes.ok) {
        toast.error(priceRes.error);
        priceInputRef.current?.focus();
        return;
      }
      parsedPrice = priceRes.value;
    }

    let parsedOriginalPrice: number | null = null;
    if (editing.isOnSale) {
      const origRes = resolvePriceValue(
        originalPriceInput,
        originalPriceTouched,
        isNewProduct ? null : baseSnapshot.originalPrice,
      );
      if (!origRes.ok) {
        setMoreOptionsOpen(true);
        toast.error(origRes.error);
        setTimeout(() => originalPriceInputRef.current?.focus(), 0);
        return;
      }
      parsedOriginalPrice = origRes.value;
    }

    // Validar precios de variaciones antes de guardar (RF-56.1.7)
    for (const v of variations) {
      const rawVar = varPriceTexts[v.id] ?? "";
      const touchedVar = Boolean(varPriceTouched[v.id]);
      const varRes = resolvePriceValue(rawVar, touchedVar, v.price);
      if (!varRes.ok) {
        setMoreOptionsOpen(true);
        toast.error(varRes.error);
        setTimeout(() => varPriceInputRefs.current[v.id]?.focus(), 0);
        return;
      }
    }

    // Validar texto inválido o vacío en niveles por mayor (RF-56.1.5, RF-56.1.7)
    if (store?.wholesaleEnabled && wholesaleTiers.length > 0 && wholesalePriceErrorRef.current.hasError) {
      setMoreOptionsOpen(true);
      toast.error(wholesalePriceErrorRef.current.message || "Corrige los niveles de precio por mayor");
      wholesalePriceErrorRef.current.focusFirst();
      return;
    }

    if (!editing.name || !editing.categoryId) {
      toast.error("Completa los campos requeridos (nombre y categoría)");
      return;
    }

    if (!editing.name || editing.name.trim().length === 0) {
      toast.error("El nombre del producto no puede estar vacío.");
      return;
    }

    let rawDesc = (editing.description || "").replace(/#destacado/g, "").trim();
    if (isFeatured) {
      rawDesc = (rawDesc + " #destacado").trim();
    }

    const cleanVariations = variations
      .map((v) => {
        const rawVar = varPriceTexts[v.id] ?? "";
        const touchedVar = Boolean(varPriceTouched[v.id]);
        const varRes = resolvePriceValue(rawVar, touchedVar, v.price);
        return {
          ...v,
          name: v.name.trim(),
          price: varRes.ok ? varRes.value : v.price,
        };
      })
      .filter((v) => v.name.length > 0);

    // Si la tienda tiene precios por mayor activos y hay niveles configurados:
    // Solo bloqueamos si hay errores estructurales (cantidades < 2, precios <= 0, etc.).
    // Si la dueña bajó el precio por debajo de un nivel, se permite guardar (getTiers lo descarta en catálogo y WholesaleEditor muestra aviso).
    if (store?.wholesaleEnabled && wholesaleTiers.length > 0) {
      const validation = validateTiers(wholesaleTiers, parsedPrice, cleanVariations);
      const isPriceOnlyMismatch =
        !validation.valid &&
        Boolean(validation.error?.includes("debe ser menor al precio normal del producto"));

      if (!validation.valid && !isPriceOnlyMismatch) {
        toast.error(validation.error || "Corrige los niveles de precio por mayor");
        return;
      }
    }

    const isStillSampleName =
      Boolean(editing.isSample) &&
      (editing.name.trim().toLowerCase().startsWith("producto de ejemplo") ||
        editing.name.trim().toLowerCase() === "ejemplo");

    const updatedProduct: Product = {
      ...editing,
      name: editing.name.trim(),
      price: parsedPrice,
      originalPrice: editing.isOnSale ? parsedOriginalPrice : null,
      description: rawDesc || undefined,
      variations: cleanVariations,
      wholesaleTiers: wholesaleTiers,
      isSample: isStillSampleName,
    };

    setSaving(true);
    try {
      await onSave(updatedProduct, baseSnapshot);
      onOpenChange(false);
      if (isStillSampleName) {
        toast.info("Guardado. Sigue marcado como ejemplo porque conserva el nombre de muestra.");
      } else if (isNewProduct) {
        toast.success("Producto agregado ✓", {
          duration: 8000,
          action: onAddAnother
            ? {
                label: "Agregar otro",
                onClick: () => onAddAnother(updatedProduct.categoryId),
              }
            : undefined,
        });
      } else {
        toast.success("Producto guardado correctamente");
      }
    } catch (err: any) {
      console.error("[save product] Error:", err);
      if (err instanceof ProductConflictError || err?.code === "PRODUCT_VERSION_CONFLICT") {
        toast.error(
          "Este producto se modificó desde otro dispositivo. Te mostramos la versión actual; revisa y vuelve a guardar.",
          { duration: 6000 }
        );
        const fresh = err.freshProduct || (await fetchProductFresh(store.id, editing.id));
        if (fresh) {
          setBaseSnapshot(fresh);
          const cleanDesc = (fresh.description || "").replace(/#destacado/g, "").trim();
          setEditing({
            ...fresh,
            description: cleanDesc,
          });
          const freshVars: ProductVariation[] = (fresh.variations || []).map((v: ProductVariation, i: number) => ({
            ...v,
            id: v.id || `var_fresh_${i}_${Math.random().toString(36).slice(2, 6)}`,
          }));
          setVariations(freshVars);
          const freshVarTexts: Record<string, string> = {};
          freshVars.forEach((v: ProductVariation) => {
            freshVarTexts[v.id] = v.price !== null && v.price !== undefined ? v.price.toString() : "";
          });
          setVarPriceTexts(freshVarTexts);
          setVarPriceTouched({});
          setWholesaleTiers(fresh.wholesaleTiers || []);
          const freshPriceState = initialPriceState(fresh, false);
          setPriceInput(freshPriceState.priceInput);
          setPriceTouched(false);
          setIsConsultOnly(freshPriceState.isConsultOnly);
          setOriginalPriceInput(fresh.originalPrice ? fresh.originalPrice.toString() : "");
          setOriginalPriceTouched(false);
          setIsFeatured(
            fresh.description?.includes("#destacado") || fresh.name?.includes("#destacado") || false
          );
        }
        return;
      }
      const isLimitError = /límite de (tu plan|productos)|limite de (tu plan|productos)/i.test(
        err?.message || "",
      );
      if (isLimitError) {
        const limitNum = store ? getEffectiveProductLimit(store) : 20;
        toast.error(
          `Llegaste al límite de tu plan (${limitNum} productos). Oculta alguno o mejora tu plan.`
        );
      } else {
        toast.error(classifySaveError(err, { context: "product" }).message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitClick = () => {
    const check = validateEssentials(editing.name, editing.categoryId);
    if (!check.valid) {
      if (check.missingField === "name") {
        setFieldErrors({ name: check.message || "Falta el nombre" });
        nameInputRef.current?.focus();
      } else {
        setFieldErrors({ category: check.message || "Elige una categoría" });
        categoryBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    setFieldErrors({});
    if (needsConsultConfirm(priceInput, isConsultOnly)) {
      setShowConsultConfirm(true);
      return;
    }
    void handleSave(false);
  };

  const handleMoreOptionsUrlChange = async (url: string) => {
    setImageUrlInput(url);
    setEditing((prev) => ({ ...prev, image: url }));
    const trimmed = url.trim();
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return;
    setImportingUrl(true);
    try {
      const webpDataUrl = await convertImageUrlToWebP(trimmed, "product");
      setEditing((prev) => ({ ...prev, image: webpDataUrl }));
      toast.success("Imagen importada y optimizada");
    } catch {
      // Mantiene la URL si hay CORS
    } finally {
      setImportingUrl(false);
    }
  };

  const activeOptionsCount = usedOptionsCount(
    {
      ...editing,
      variations,
      wholesaleTiers,
    },
    isFeatured,
  );

  return (
    <Dialog open={open} onOpenChange={handleCloseAttempt}>
      <DialogContent
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        className="max-w-3xl max-h-[95dvh] md:max-h-[90dvh] flex flex-col p-0 gap-0 border-none shadow-2xl rounded-2xl overflow-hidden bg-background"
      >
        <DialogHeader className="px-5 py-4 border-b bg-slate-50/50 dark:bg-slate-900/20 shrink-0">
          <div className="pr-6">
            <DialogTitle className="font-display text-xl font-bold tracking-tight flex items-center gap-2 text-foreground">
              {welcomeMode
                ? "Sube tu primer producto"
                : isNewProduct
                  ? "Agregar producto"
                  : "Editar producto"}
            </DialogTitle>
            {welcomeMode && (
              <DialogDescription className="text-sm text-muted-foreground mt-0.5">
                {`¡Bienvenido a ${store?.name || "tu tienda"}! Publica tu primer artículo o hazlo después.`}
              </DialogDescription>
            )}
          </div>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 p-5 md:p-6">
          {welcomeMode && (
            <div
              data-testid="first-product-welcome-banner"
              className="flex items-start gap-2.5 p-3.5 mb-5 rounded-xl bg-primary/5 border border-primary/20 text-foreground text-sm"
            >
              <Sparkles className="w-4 h-4 shrink-0 text-primary mt-0.5" />
              <span>
                <strong>¡Tu tienda ya está creada!</strong> Agrega tu primer producto para que tus clientes puedan comprar por WhatsApp, o toca <em>Lo hago después</em> para ir a Inicio.
              </span>
            </div>
          )}
          {editing.isSample && (
            <div className="flex items-center gap-2.5 p-3.5 mb-5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Este es un producto de ejemplo;</strong> cámbiale nombre, foto y precio para usarlo como tuyo.
              </span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            {/* Columna Izquierda: Foto */}
            <div className="md:col-span-5">
              <ImageUploadGuided
                simplified
                value={editing.image}
                onChange={(image, thumb, cardImage) =>
                  setEditing((prev) => ({
                    ...prev,
                    image,
                    ...(thumb ? { thumbnail: thumb } : {}),
                    cardImage: cardImage || undefined,
                  }))
                }
                spec={imageSpec}
                label=""
              />
            </div>

            {/* Columna Derecha: Lo esencial primero */}
            <div className="md:col-span-7 space-y-5">
              {/* 1. ¿Cómo se llama? */}
              <div className="space-y-1.5">
                <Label
                  htmlFor="f56-product-name"
                  className="text-[15px] font-semibold text-foreground"
                >
                  ¿Cómo se llama?
                </Label>
                <Input
                  id="f56-product-name"
                  ref={nameInputRef}
                  placeholder={getProductNameExample(store?.niche, true)}
                  aria-invalid={Boolean(fieldErrors.name)}
                  className={cn(
                    "focus-visible:ring-primary h-[52px] min-h-[52px] rounded-xl text-base border-slate-200 dark:border-slate-800",
                    fieldErrors.name && "border-red-500 focus-visible:ring-red-500",
                  )}
                  value={editing.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditing((prev) => ({ ...prev, name: val }));
                    if (fieldErrors.name && val.trim()) {
                      setFieldErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === " ") e.stopPropagation();
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      priceInputRef.current?.focus();
                    }
                  }}
                />
                {fieldErrors.name && (
                  <p className="text-xs font-medium text-red-600">{fieldErrors.name}</p>
                )}
              </div>

              {/* 2. ¿Cuánto cuesta? */}
              <div className="space-y-1.5">
                <Label
                  htmlFor="f56-product-price"
                  className="text-[15px] font-semibold text-foreground"
                >
                  ¿Cuánto cuesta?
                </Label>
                {isConsultOnly ? (
                  <div className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/30 flex items-center justify-between gap-2">
                    <span className="text-base text-muted-foreground">
                      Precio a consultar
                    </span>
                    <button
                      type="button"
                      className="min-h-[44px] px-2 text-sm font-semibold text-dizi-indigo hover:underline cursor-pointer"
                      onClick={() => {
                        setIsConsultOnly(false);
                        setPriceInput("");
                        setTimeout(() => priceInputRef.current?.focus(), 0);
                      }}
                    >
                      Cambiar
                    </button>
                  </div>
                ) : (
                  <>
                    <PriceField
                      id="f56-product-price"
                      ref={priceInputRef}
                      placeholder="0.00"
                      className="border-slate-200 dark:border-slate-800 focus-visible:ring-primary"
                      value={priceInput}
                      showLiveError={priceTouched}
                      onValueChange={(raw) => {
                        setPriceInput(raw);
                        setPriceTouched(true);
                        if (showConsultConfirm) setShowConsultConfirm(false);
                      }}
                    />
                    <button
                      type="button"
                      className="min-h-[44px] inline-flex items-center text-sm font-medium text-dizi-indigo hover:underline cursor-pointer"
                      onClick={() => {
                        setIsConsultOnly(true);
                        setPriceInput("");
                        setShowConsultConfirm(false);
                      }}
                    >
                      No quiero mostrar el precio
                    </button>
                  </>
                )}
              </div>

              {/* 3. Categoría */}
              <div ref={categoryBoxRef} className="space-y-1.5">
                <Label className="text-[15px] font-semibold text-foreground">
                  Categoría
                </Label>
                <CategorySelect
                  value={editing.categoryId}
                  categories={store.categories}
                  onChange={(v) => {
                    setEditing((prev) => ({ ...prev, categoryId: v }));
                    if (fieldErrors.category && v) {
                      setFieldErrors((prev) => ({ ...prev, category: undefined }));
                    }
                  }}
                  onCreateCategory={onCreateCategory}
                  storeModel={store.model}
                  hasError={Boolean(fieldErrors.category)}
                />
                {fieldErrors.category && (
                  <p className="text-xs font-medium text-red-600">{fieldErrors.category}</p>
                )}
              </div>

              {/* 4. Más opciones */}
              <div className="pt-1 border-t border-slate-200/80 dark:border-slate-800/80">
                <button
                  type="button"
                  aria-expanded={moreOptionsOpen}
                  onClick={() => setMoreOptionsOpen((v) => !v)}
                  className="w-full min-h-[44px] flex items-center justify-between py-2 text-left cursor-pointer"
                >
                  <span className="text-[15px] font-semibold text-dizi-indigo flex items-center gap-2">
                    Más opciones
                    {activeOptionsCount > 0 && (
                      <Badge variant="secondary" className="text-xs font-medium">
                        {activeOptionsCount}{" "}
                        {activeOptionsCount === 1 ? "opción usada" : "opciones usadas"}
                      </Badge>
                    )}
                  </span>
                  {moreOptionsOpen ? (
                    <ChevronUp className="h-4 w-4 text-dizi-indigo" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-dizi-indigo" />
                  )}
                </button>

                {moreOptionsOpen && (
                  <div className="pt-3 space-y-5">
                    {/* 4.1 Descripción */}
                    <div className="space-y-1.5">
                      <Label className="text-[15px] font-semibold text-foreground">
                        Descripción (opcional)
                      </Label>
                      <Textarea
                        rows={2}
                        placeholder="Ej. Medidas, materiales o detalles..."
                        className="focus-visible:ring-primary rounded-xl min-h-[84px] text-base py-2.5 resize-none border-slate-200 dark:border-slate-800"
                        value={editing.description ?? ""}
                        onChange={(e) => setEditing((prev) => ({ ...prev, description: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === " " || e.key === "Enter") e.stopPropagation();
                        }}
                      />
                    </div>

                    {/* 4.2 Oferta (precio antes) */}
                    <div className="border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-900/10 p-4 rounded-xl space-y-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-[15px] text-foreground">
                            ¿Este producto está en oferta?
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Muestra el precio anterior tachado.
                          </p>
                        </div>
                        <Switch
                          checked={editing.isOnSale ?? false}
                          onCheckedChange={(v) => {
                            setEditing((prev) => ({
                              ...prev,
                              isOnSale: v,
                              originalPrice: v ? prev.originalPrice : null,
                            }));
                            if (!v) setOriginalPriceInput("");
                          }}
                        />
                      </div>

                      {editing.isOnSale && (
                        <div className="space-y-3 pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
                          <div className="space-y-1.5">
                            <Label className="text-[15px] font-semibold text-foreground">
                              Precio antes (tachado)
                            </Label>
                            <PriceField
                              ref={originalPriceInputRef}
                              placeholder="0.00"
                              className="border-slate-200 dark:border-slate-800 focus-visible:ring-primary"
                              value={originalPriceInput}
                              showLiveError={originalPriceTouched}
                              onValueChange={(raw) => {
                                setOriginalPriceInput(raw);
                                setOriginalPriceTouched(true);
                              }}
                            />
                          </div>

                          {(() => {
                            const priceRes = resolvePriceValue(
                              priceInput,
                              priceTouched,
                              isNewProduct ? null : baseSnapshot.price,
                            );
                            const origRes = resolvePriceValue(
                              originalPriceInput,
                              originalPriceTouched,
                              isNewProduct ? null : baseSnapshot.originalPrice,
                            );
                            const parsedPrice = priceRes.ok ? priceRes.value : null;
                            const parsedOrig = origRes.ok ? origRes.value : null;
                            if (!parsedPrice || !parsedOrig || parsedOrig <= 0 || parsedPrice <= 0) {
                              return null;
                            }
                            if (parsedOrig <= parsedPrice) {
                              return (
                                <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-1.5">
                                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                                  <span>El precio anterior debe ser mayor al precio actual.</span>
                                </div>
                              );
                            }
                            const diff = parsedOrig - parsedPrice;
                            const pct = Math.floor((diff / parsedOrig) * 100);
                            return (
                              <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-1.5 font-medium">
                                <Percent className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                <span>Descuento: <strong className="font-bold">{pct}%</strong> · ahorras <strong className="font-bold">{formatPrice(diff)}</strong></span>
                              </div>
                            );
                          })()}
                        </div>
                      )}

                      {/* 4.3 Destacar */}
                      {supportsFeaturedProducts(store.model, store.niche) && (
                        <div className="pt-3 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-[15px] text-foreground flex items-center gap-1.5">
                              <Sparkles className="h-4 w-4 text-orange-500" /> ¿Destacar este producto?
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Aparecerá en recomendados.
                            </p>
                          </div>
                          <Switch checked={isFeatured} onCheckedChange={setIsFeatured} />
                        </div>
                      )}
                    </div>

                    {/* 4.4 Tallas, colores y variaciones */}
                    <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <Label className="text-[15px] font-semibold text-foreground flex items-center gap-1.5">
                            <Layers className="h-4 w-4 text-primary" /> Tallas, colores y variaciones
                          </Label>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Opciones con foto y precio opcional.
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[44px] px-3 text-sm font-semibold rounded-xl gap-1 border-dashed hover:border-primary hover:text-primary cursor-pointer"
                          onClick={handleAddVariation}
                        >
                          <Plus className="h-4 w-4" /> Agregar opción
                        </Button>
                      </div>

                      {variations.length > 0 && (
                        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                          {variations.map((v, index) => (
                            <div
                              key={v.id || index}
                              className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/30"
                            >
                              <div className="relative shrink-0">
                                {v.image ? (
                                  <div className="relative group w-11 h-11">
                                    <img src={v.image} alt={v.name} className="w-full h-full object-cover rounded-lg border border-slate-300 dark:border-slate-700 bg-white" />
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveVarImage(index)}
                                      aria-label={
                                        v.name?.trim()
                                          ? `Quitar foto de la variante ${v.name.trim()}`
                                          : "Quitar foto de la variante"
                                      }
                                      data-testid={`remove-var-image-${index}`}
                                      className="absolute inset-0 w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center transition-opacity cursor-pointer bg-transparent opacity-100 [@media(hover:hover)]:bg-black/60 [@media(hover:hover)]:text-white [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                      title="Quitar foto"
                                    >
                                      <Trash2 className="hidden [@media(hover:hover)]:block h-3.5 w-3.5" aria-hidden="true" />
                                      <span
                                        aria-hidden="true"
                                        className="[@media(hover:hover)]:hidden absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-900/90 text-white shadow-sm flex items-center justify-center border border-white/80"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </span>
                                    </button>
                                  </div>
                                ) : (
                                  <label className="w-11 h-11 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-primary hover:bg-primary/5 flex flex-col items-center justify-center cursor-pointer transition-colors text-muted-foreground hover:text-primary" title="Subir foto de esta variante">
                                    <Camera className="h-4 w-4" />
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) handleUploadVarImage(index, file);
                                      }}
                                    />
                                  </label>
                                )}
                              </div>

                              <div className="flex-1 min-w-[100px]">
                                <Input
                                  placeholder="Ej: Rojo, XL..."
                                  value={v.name}
                                  onChange={(e) => handleVarChange(index, "name", e.target.value)}
                                  className="h-12 min-h-[48px] text-base rounded-lg border-slate-200 dark:border-slate-700"
                                  onKeyDown={(e) => {
                                    if (e.key === " " || e.key === "Enter") e.stopPropagation();
                                  }}
                                />
                              </div>

                              <div className="w-28 shrink-0">
                                <PriceField
                                  ref={(el) => {
                                    varPriceInputRefs.current[v.id] = el;
                                  }}
                                  compact
                                  placeholder="Precio"
                                  value={
                                    varPriceTexts[v.id] !== undefined
                                      ? varPriceTexts[v.id]
                                      : v.price !== null && v.price !== undefined
                                        ? v.price.toString()
                                        : ""
                                  }
                                  showLiveError={Boolean(varPriceTouched[v.id])}
                                  onValueChange={(raw) => {
                                    setVarPriceTexts((prev) => ({ ...prev, [v.id]: raw }));
                                    setVarPriceTouched((prev) => ({ ...prev, [v.id]: true }));
                                    const parsed = parsePriceInput(raw);
                                    if (parsed.ok) {
                                      handleVarChange(index, "price", parsed.value);
                                    }
                                  }}
                                  prefixClassName="left-2.5 text-xs text-muted-foreground/70"
                                  className="pl-7 h-12 min-h-[48px] text-base rounded-lg border-slate-200 dark:border-slate-700"
                                />
                              </div>

                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => handleRemoveVariation(index)}
                                className="h-11 w-11 min-h-[44px] min-w-[44px] text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
                                title="Eliminar opción"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* 4.5 Precio por mayor */}
                    {store?.wholesaleEnabled && (
                      <WholesaleEditor
                        key={`${baseSnapshot.id}-${baseSnapshot.version ?? 0}`}
                        tiers={wholesaleTiers}
                        onChange={setWholesaleTiers}
                        productPrice={
                          isConsultOnly
                            ? null
                            : (() => {
                                const res = resolvePriceValue(
                                  priceInput,
                                  priceTouched,
                                  isNewProduct ? null : baseSnapshot.price,
                                );
                                return res.ok ? res.value : null;
                              })()
                        }
                        variations={variations}
                        disabled={saving}
                        onPriceErrorChange={(info) => {
                          wholesalePriceErrorRef.current = info;
                        }}
                      />
                    )}

                    {/* 4.6 Pegar enlace de imagen */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
                      <Label className="text-[15px] font-semibold text-foreground flex items-center gap-1.5">
                        <Link2 className="h-4 w-4 text-muted-foreground" /> Pegar enlace de imagen
                      </Label>
                      <div className="relative flex items-center">
                        <Input
                          placeholder="https://..."
                          value={imageUrlInput}
                          onChange={(e) => handleMoreOptionsUrlChange(e.target.value)}
                          disabled={importingUrl}
                          className="h-12 min-h-[48px] text-base rounded-xl pr-9"
                        />
                        {importingUrl && (
                          <Loader2 className="absolute right-3 h-4 w-4 animate-spin text-muted-foreground" />
                        )}
                      </div>
                    </div>

                    {/* 4.7 Ver proporción */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowRatioGuide((v) => !v)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-dizi-indigo hover:underline cursor-pointer"
                      >
                        <Info className="h-4 w-4" />
                        {showRatioGuide ? "Ocultar proporción" : "Ver proporción recomendada"}
                      </button>
                      {showRatioGuide && (
                        <div className="rounded-xl border border-primary/15 bg-primary/5 p-3 text-xs text-muted-foreground">
                          <p className="font-semibold text-foreground">
                            {imageSpec.label} — {imageSpec.width} × {imageSpec.height} px
                          </p>
                          <p className="mt-0.5">{imageSpec.hint}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>

        <DialogFooter className="px-5 py-4 border-t bg-slate-50/50 dark:bg-slate-900/20 shrink-0 flex flex-row gap-3 w-full">
          {showConsultConfirm ? (
            <div
              data-testid="consult-confirm-box"
              className="w-full flex flex-col gap-2.5"
            >
              <p className="text-sm font-semibold text-foreground text-center">
                ¿Lo dejas como &quot;A consultar&quot;?
              </p>
              <div className="flex flex-row gap-2.5 w-full">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 min-h-[48px] rounded-xl text-sm font-semibold cursor-pointer"
                  onClick={() => {
                    setShowConsultConfirm(false);
                    setTimeout(() => priceInputRef.current?.focus(), 0);
                  }}
                >
                  Poner precio
                </Button>
                <Button
                  type="button"
                  className="flex-1 min-h-[48px] rounded-xl text-sm font-bold bg-primary text-white cursor-pointer"
                  onClick={() => {
                    setShowConsultConfirm(false);
                    setIsConsultOnly(true);
                    void handleSave(true);
                  }}
                >
                  Sí, a consultar
                </Button>
              </div>
            </div>
          ) : (
            <>
              {welcomeMode && onSkipWelcome && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  className="min-h-[48px] rounded-xl cursor-pointer hover:bg-slate-100 font-semibold text-sm px-4"
                  onClick={onSkipWelcome}
                >
                  Lo hago después
                </Button>
              )}
              <Button
                type="button"
                disabled={saving}
                className="flex-1 min-h-[48px] rounded-xl cursor-pointer bg-primary hover:opacity-95 font-bold px-6 shadow-sm shadow-primary/20 text-base text-white"
                onClick={handleSubmitClick}
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin inline" />
                    Guardando producto...
                  </>
                ) : isNewProduct ? (
                  "Guardar producto"
                ) : (
                  "Guardar cambios"
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Pantalla Modal: Completa tus productos (Fase 1B - Bug B3) ── */
interface CompleteDraftItem {
  id: string;
  name: string;
  price: string;
  isConsultOnly: boolean;
  image: string;
  originalProduct: Product;
}

function CompleteProductsDialog({
  open,
  onOpenChange,
  incompleteProducts,
  onSaveBatch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incompleteProducts: Product[];
  onSaveBatch: (updates: Product[]) => Promise<void>;
}) {
  const [items, setItems] = useState<CompleteDraftItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setItems(
        incompleteProducts.map((p) => {
          const hasPrice = p.price !== null && p.price !== undefined;
          return {
            id: p.id,
            name: isPlaceholderOrFilename(p.name) ? "" : p.name,
            price: hasPrice ? p.price!.toString() : "",
            isConsultOnly: !hasPrice,
            image: p.image,
            originalProduct: p,
          };
        })
      );
    }
  }, [open, incompleteProducts]);

  const updateItem = (id: string, field: keyof CompleteDraftItem, val: any) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: val } : item))
    );
  };

  const handleSave = async () => {
    for (const item of items) {
      if (!item.name.trim()) {
        toast.error("Todos los productos deben tener un nombre.");
        return;
      }
      if (!item.isConsultOnly) {
        const res = resolvePriceValue(
          item.price,
          Boolean((item as any).priceTouched),
          item.originalProduct.price,
        );
        if (!res.ok) {
          toast.error(`${item.name.trim()}: ${res.error}`);
          return;
        }
      }
    }

    setSaving(true);
    try {
      const updatedProducts: Product[] = items.map((item) => {
        const res = item.isConsultOnly
          ? { ok: true as const, value: null }
          : resolvePriceValue(
              item.price,
              Boolean((item as any).priceTouched),
              item.originalProduct.price,
            );
        return {
          ...item.originalProduct,
          name: item.name.trim(),
          price: res.ok ? res.value : item.originalProduct.price,
          isSample: false,
        };
      });

      await onSaveBatch(updatedProducts);
      toast.success("¡Productos actualizados con éxito!");
      onOpenChange(false);
    } catch (err: any) {
      console.error("[CompleteProductsDialog] Error:", err);
      toast.error(classifySaveError(err, { context: "product" }).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onPointerDownOutside={(e) => e.preventDefault()}
        className="max-w-3xl max-h-[92dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl border-none shadow-2xl bg-background"
      >
        <DialogHeader className="px-6 py-4 border-b bg-slate-50/50 dark:bg-slate-900/20 shrink-0">
          <DialogTitle className="text-lg font-extrabold flex items-center gap-2">
            <span className="h-5 w-1 rounded bg-amber-500" />
            Completa tus productos
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Asigna un nombre real y precio a tus fotos importadas en un solo paso sin abrir una por una.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3.5">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-card hover:border-slate-300 dark:hover:border-slate-700 transition-colors shadow-2xs"
            >
              <div className="flex items-center gap-3 shrink-0">
                <img
                  src={item.image}
                  alt={item.name || "Producto"}
                  className="w-13 h-13 rounded-lg object-cover bg-muted shrink-0"
                />
                <span className="text-xs font-mono font-bold text-muted-foreground w-6">
                  #{idx + 1}
                </span>
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                  Nombre del producto *
                </Label>
                <Input
                  value={item.name}
                  onChange={(e) => updateItem(item.id, "name", e.target.value)}
                  placeholder="Ej. Vestido Floral, Zapatillas..."
                  className="h-9 text-xs rounded-lg"
                />
              </div>

              <div className="w-full sm:w-48 shrink-0 space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                    Precio (S/)
                  </Label>
                  <label className="flex items-center gap-1 text-[10px] text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={item.isConsultOnly}
                      onChange={(e) => updateItem(item.id, "isConsultOnly", e.target.checked)}
                      className="rounded border-slate-300 text-primary h-3 w-3"
                    />
                    <span>A consultar</span>
                  </label>
                </div>
                <PriceField
                  compact
                  disabled={item.isConsultOnly}
                  value={item.isConsultOnly ? "" : item.price}
                  showLiveError={Boolean((item as any).priceTouched)}
                  onValueChange={(raw) => {
                    setItems((prev) =>
                      prev.map((it) =>
                        it.id === item.id ? ({ ...it, price: raw, priceTouched: true } as any) : it,
                      ),
                    );
                  }}
                  placeholder={item.isConsultOnly ? "A consultar" : "0.00"}
                  prefixClassName="left-2.5 text-xs font-semibold text-muted-foreground/60"
                  className="pl-8 h-12 min-h-[48px] text-base rounded-xl disabled:bg-muted/50 disabled:text-muted-foreground"
                />
              </div>
            </div>
          ))}
        </div>

        <DialogFooter className="px-6 py-3.5 border-t bg-slate-50/50 dark:bg-slate-900/20 shrink-0 flex flex-row gap-2 justify-end w-full">
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
            className="min-h-[44px] text-sm rounded-xl cursor-pointer"
          >
            Hacerlo más tarde
          </Button>
          <Button
            disabled={saving || items.length === 0}
            onClick={handleSave}
            className="min-h-[44px] text-sm rounded-xl font-bold bg-primary text-white cursor-pointer"
          >
            {saving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Guardando...
              </>
            ) : (
              `Guardar todos los cambios (${items.length})`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ── Fila de Tabla de Producto Memoizada para 60+ FPS ── */
interface ProductTableRowProps {
  p: Product;
  idx: number;
  totalCount: number;
  storeModel?: string;
  storeNiche?: string;
  categoryLabel: string;
  categoryIconKey?: string;
  onEdit: (p: Product) => void;
  onDelete: (p: Product) => void;
  onToggle: (id: string, expectedVersion?: number) => void;
  onSwap: (fromIdx: number, toIdx: number) => void;
  onShare?: (p: Product) => void;
}

const ProductTableRow = React.memo(function ProductTableRow({
  p,
  idx,
  totalCount,
  storeModel,
  storeNiche,
  categoryLabel,
  categoryIconKey,
  onEdit,
  onDelete,
  onToggle,
  onSwap,
  onShare,
}: ProductTableRowProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <TableRow>
      <TableCell>
        {p.image && !imgError ? (
          <img
            src={p.image}
            alt={p.name}
            className="h-10 w-10 rounded-lg object-cover bg-muted/30"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center">
            <ImageIcon className="h-4 w-4 text-muted-foreground" />
          </div>
        )}
      </TableCell>
      <TableCell className="font-medium">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span>{p.name}</span>
          {p.isSample && (
            <Badge
              variant="outline"
              className="text-[10px] py-0 px-1.5 border-purple-300 text-purple-700 bg-purple-50 dark:border-purple-800 dark:text-purple-300 dark:bg-purple-950/30 shrink-0 font-bold"
            >
              EJEMPLO
            </Badge>
          )}
          {!p.isSample && isProductIncomplete(p) && (
            <Badge
              variant="outline"
              className="text-[10px] py-0 px-1.5 border-amber-400 text-amber-800 bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:bg-amber-950/30 shrink-0 font-semibold"
            >
              Incompleto
            </Badge>
          )}
          {supportsFeaturedProducts(storeModel, storeNiche) && p.description?.includes("#destacado") && (
            <Badge
              variant="outline"
              className="text-[10px] py-0 px-1.5 border-orange-500 text-orange-600 bg-orange-50 shrink-0"
            >
              ⭐ Destacado
            </Badge>
          )}
          {!p.visible && (
            <Badge
              variant="outline"
              className="text-[10px] py-0 px-1.5 border-amber-300 text-amber-700 bg-amber-50 dark:border-amber-900/50 dark:text-amber-400 dark:bg-amber-950/20 shrink-0"
            >
              Borrador
            </Badge>
          )}
          {p.variations && p.variations.length > 0 && (
            <Badge
              variant="outline"
              className="text-[9px] py-0 px-1.5 border-primary/30 text-primary bg-primary/5 font-medium shrink-0"
            >
              {p.variations.length} {p.variations.length === 1 ? "variante" : "variantes"}
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell>
        <div className="flex flex-col">
          <span className="font-bold">{formatPrice(p.price)}</span>
          {p.isOnSale &&
            p.originalPrice &&
            p.price !== null &&
            p.price !== undefined &&
            p.originalPrice > p.price && (
              <span className="text-[10px] text-muted-foreground line-through">
                {formatPrice(p.originalPrice)}
              </span>
            )}
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground">
        <div className="flex items-center gap-2">
          {isPremiumModel(storeModel) && categoryIconKey && (
            <CategoryIcon
              iconKey={categoryIconKey}
              className="h-4 w-4 shrink-0 text-muted-foreground"
            />
          )}
          <span>{categoryLabel}</span>
        </div>
      </TableCell>
      <TableCell>
        <Switch checked={p.visible} onCheckedChange={() => onToggle(p.id, p.version)} />
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={idx === 0}
            onClick={() => onSwap(idx, idx - 1)}
            className="h-7 w-7 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-md shrink-0 cursor-pointer"
            title="Subir"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={idx === totalCount - 1}
            onClick={() => onSwap(idx, idx + 1)}
            className="h-7 w-7 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-md shrink-0 cursor-pointer"
            title="Bajar"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </Button>
        </div>
      </TableCell>
      <TableCell className="text-right whitespace-nowrap">
        {onShare && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs font-semibold gap-1.5 border-primary/30 text-primary hover:bg-primary hover:text-white transition-colors mr-1 cursor-pointer shrink-0 inline-flex items-center"
            onClick={() => onShare(p)}
            title="Crear imagen para estados y redes"
            aria-label="Crear imagen"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Crear imagen</span>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 hover:bg-primary hover:text-white transition-colors duration-75 cursor-pointer"
          onClick={() => onEdit(p)}
          title="Editar producto"
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 hover:bg-destructive hover:text-white transition-colors duration-75 cursor-pointer"
          onClick={() => onDelete(p)}
          title="Eliminar producto"
        >
          <Trash2 className="h-4 w-4 text-destructive hover:text-white" />
        </Button>
      </TableCell>
    </TableRow>
  );
});

/* ── Tarjeta Móvil de Producto Memoizada ── */
const ProductMobileCard = React.memo(function ProductMobileCard({
  p,
  idx,
  totalCount,
  storeModel,
  storeNiche,
  categoryLabel,
  categoryIconKey,
  onEdit,
  onDelete,
  onToggle,
  onSwap,
  onShare,
}: ProductTableRowProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="p-3 border rounded-xl bg-card flex flex-col gap-2.5">
      <div className="flex items-center gap-3">
        {p.image && !imgError ? (
          <img
            src={p.image}
            alt={p.name}
            className="h-14 w-14 rounded-lg object-cover shrink-0 bg-muted/30"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="h-14 w-14 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <ImageIcon className="h-5 w-5 text-muted-foreground" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <p className="font-semibold text-sm truncate">{p.name}</p>
            {p.isSample && (
              <span className="shrink-0 text-[9px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-1 rounded dark:text-purple-300 dark:bg-purple-950/30 dark:border-purple-800">
                EJEMPLO
              </span>
            )}
            {!p.isSample && isProductIncomplete(p) && (
              <span className="shrink-0 text-[9px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-1 rounded dark:text-amber-300 dark:bg-amber-950/30 dark:border-amber-700">
                Incompleto
              </span>
            )}
            {supportsFeaturedProducts(storeModel, storeNiche) && p.description?.includes("#destacado") && (
              <span className="shrink-0 text-[9px] font-bold text-orange-600 bg-orange-50 border border-orange-200 px-1 rounded">
                ⭐ Destacado
              </span>
            )}
            {!p.visible && (
              <span className="shrink-0 text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1 rounded dark:text-amber-400 dark:bg-amber-950/20 dark:border-amber-900/50">
                Borrador
              </span>
            )}
            {p.variations && p.variations.length > 0 && (
              <span className="shrink-0 text-[9px] font-medium text-primary bg-primary/5 border border-primary/20 px-1 rounded">
                {p.variations.length} {p.variations.length === 1 ? "opción" : "opciones"}
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground">
            <div className="flex items-center gap-1.5 mt-0.5">
              {isPremiumModel(storeModel) && categoryIconKey && (
                <CategoryIcon
                  iconKey={categoryIconKey}
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                />
              )}
              <span>{categoryLabel}</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-sm font-bold text-primary">{formatPrice(p.price)}</span>
            {p.isOnSale &&
              p.originalPrice &&
              p.price !== null &&
              p.price !== undefined &&
              p.originalPrice > p.price && (
                <span className="text-[11px] text-muted-foreground line-through">
                  {formatPrice(p.originalPrice)}
                </span>
              )}
          </div>
        </div>
        <div className="flex flex-col items-center gap-2 shrink-0">
          <Switch checked={p.visible} onCheckedChange={() => onToggle(p.id, p.version)} />
          <div className="flex gap-1 items-center">
            <div className="flex items-center gap-0.5 border border-border/60 rounded-md p-0.5 bg-muted/10">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={idx === 0}
                onClick={() => onSwap(idx, idx - 1)}
                className="h-7 w-7 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-md shrink-0 cursor-pointer"
                title="Subir"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={idx === totalCount - 1}
                onClick={() => onSwap(idx, idx + 1)}
                className="h-7 w-7 text-muted-foreground hover:text-foreground disabled:opacity-30 rounded-md shrink-0 cursor-pointer"
                title="Bajar"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 hover:bg-primary hover:text-white transition-colors duration-75 cursor-pointer"
              onClick={() => onEdit(p)}
              title="Editar producto"
              aria-label="Editar producto"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 hover:bg-destructive hover:text-white transition-colors duration-75 cursor-pointer"
              onClick={() => onDelete(p)}
              title="Eliminar producto"
              aria-label="Eliminar producto"
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive hover:text-white" />
            </Button>
          </div>
        </div>
      </div>
      {onShare && (
        <div className="pt-2 border-t border-border/50 flex items-center justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full h-8 px-3 text-xs font-semibold gap-1.5 border-primary/30 text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer justify-center"
            onClick={() => onShare(p)}
            title="Crear imagen para estados y redes"
            aria-label="Crear imagen"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Crear imagen</span>
          </Button>
        </div>
      )}
    </div>
  );
});

function ProductsPage() {
  const navigate = useNavigate();
  const id = useApp((s) => s.currentStoreId);
  const appConfig = useAppConfig();
  const store = useApp((s) => s.stores.find((st) => st.id === id) ?? s.stores[0]);

  // F46: Estado para modal de creación de imágenes para estados (antes de cualquier early return)
  const [sharingProduct, setSharingProduct] = useState<Product | null>(null);
  const handleOpenShare = useCallback((p: Product) => {
    setSharingProduct(p);
  }, []);

  const upsert = useApp((s) => s.upsertProduct);
  const del = useApp((s) => s.deleteProduct);
  const toggle = useApp((s) => s.toggleProductVisible);
  const swap = useApp((s) => s.swapProductsOrder);
  const upsertCategory = useApp((s) => s.upsertCategory);
  const deleteCategory = useApp((s) => s.deleteCategory);
  const moveProductsAndDeleteCategory = useApp((s) => s.moveProductsAndDeleteCategory);
  const fetchProductFresh = useApp((s) => s.fetchProductFresh);

  const [completeProductsOpen, setCompleteProductsOpen] = useState(false);
  const incompleteProducts = useMemo(
    () => (store?.products ? store.products.filter(isProductIncomplete) : []),
    [store?.products]
  );

  // Tabs routing logic
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("tab") === "categorias" ? "categorias" : "productos";
    }
    return "productos";
  });

  // Reusable AlertDialog state
  const [confirmConfig, setConfirmConfig] = useState<{
    open: boolean;
    title: string;
    description: string;
    cancelText?: string;
    actionText?: string;
    onAction: () => void;
    onCancel?: () => void;
  } | null>(null);

  const showConfirm = (config: Omit<NonNullable<typeof confirmConfig>, "open">) => {
    setConfirmConfig({ ...config, open: true });
  };

  // Products UI state
  const [isSingleDialogOpen, setIsSingleDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [welcomeMode, setWelcomeMode] = useState(false);
  const [isFirstSessionPhotoOpen, setIsFirstSessionPhotoOpen] = useState(false);
  const [isFirstSessionProgressOpen, setIsFirstSessionProgressOpen] = useState(false);
  const [firstSessionSavedCount, setFirstSessionSavedCount] = useState(0);
  const [localPreviews, setLocalPreviews] = useState<Record<string, LocalPreviewEntry>>({});
  const localPreviewsRef = useRef<Record<string, LocalPreviewEntry>>({});
  const preloadCancelsRef = useRef<Record<string, () => void>>({});
  const revokedUrlsRef = useRef<Set<string>>(new Set());
  const welcomeHandledRef = useRef(false);
  const welcomeFunnelLoggedRef = useRef(false);
  const lastSavedProductRef = useRef<Product | null>(null);
  const returnToProgressRef = useRef(false);

  const revokeUrlOnce = useCallback((url: string, immediate = false) => {
    if (!url || revokedUrlsRef.current.has(url)) return;
    revokedUrlsRef.current.add(url);
    if (immediate) {
      if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(url);
      }
    } else {
      scheduleSafeRevoke(url);
    }
  }, []);

  const clearAllLocalPreviews = useCallback(() => {
    Object.values(preloadCancelsRef.current).forEach((cancel) => cancel());
    preloadCancelsRef.current = {};
    Object.values(localPreviewsRef.current).forEach((entry) => {
      if (entry.localUrl) revokeUrlOnce(entry.localUrl, true);
    });
    localPreviewsRef.current = {};
    setLocalPreviews({});
  }, [revokeUrlOnce]);

  useEffect(() => {
    return () => {
      clearAllLocalPreviews();
    };
  }, [clearAllLocalPreviews]);

  const registerAndPreloadLocalPreview = useCallback(
    (saved: Product | undefined, previewUrl?: string, localReadable = true) => {
      if (!previewUrl) return;
      if (!saved?.id || !saved.image || !localReadable) {
        // A4: copia local ilegible o producto sin imagen publicada -> liberar de inmediato y usar publicada
        revokeUrlOnce(previewUrl, true);
        return;
      }

      const productId = saved.id;
      const publishedUrl = saved.image;

      // Cancelar precarga anterior si existía para el mismo producto
      preloadCancelsRef.current[productId]?.();
      const prevEntry = localPreviewsRef.current[productId];
      if (prevEntry?.localUrl && prevEntry.localUrl !== previewUrl) {
        revokeUrlOnce(prevEntry.localUrl, false);
      }

      const nextEntry: LocalPreviewEntry = {
        localUrl: previewUrl,
        publishedUrl,
        localReadable: true,
        remoteReady: false,
      };
      localPreviewsRef.current = { ...localPreviewsRef.current, [productId]: nextEntry };
      setLocalPreviews(localPreviewsRef.current);

      // A1: precargar la versión publicada apenas se guarda el producto
      const remoteCardUrl = getPublishedCardPreviewUrl(saved);
      preloadCancelsRef.current[productId] = preloadPublishedImage(
        remoteCardUrl,
        () => {
          delete preloadCancelsRef.current[productId];
          const current = localPreviewsRef.current[productId];
          if (!current || current.publishedUrl !== publishedUrl) return;
          const updated: LocalPreviewEntry = { ...current, remoteReady: true };
          localPreviewsRef.current = { ...localPreviewsRef.current, [productId]: updated };
          setLocalPreviews(localPreviewsRef.current);
          // A1/A5: revocar la copia local después de que React pinte la versión publicada
          revokeUrlOnce(current.localUrl, false);
        },
        () => {
          // Si la publicada falla (ej. 404), mantener remoteReady=false para conservar la copia local
          delete preloadCancelsRef.current[productId];
        },
      );
    },
    [revokeUrlOnce],
  );

  const clearWelcomeQueryParams = () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("bienvenida") && !url.searchParams.has("modo")) return;
    url.searchParams.delete("bienvenida");
    url.searchParams.delete("modo");
    window.history.replaceState(null, "", url.pathname + url.search);
  };

  const getWelcomeDoneKey = (storeId: string) => `dizi_f73a_welcome_done_${storeId}`;
  const getCreoProductoKey = (storeId: string) => `dizi_f73a_creo_producto_logged_${storeId}`;

  const markWelcomeDone = (storeId: string) => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(getWelcomeDoneKey(storeId), "1");
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  };

  const logCreoProductoOnce = (storeId: string, signupUtm?: string | null) => {
    if (welcomeFunnelLoggedRef.current) return;
    try {
      if (typeof window !== "undefined" && window.sessionStorage.getItem(getCreoProductoKey(storeId)) === "1") {
        welcomeFunnelLoggedRef.current = true;
        return;
      }
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(getCreoProductoKey(storeId), "1");
      }
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
    welcomeFunnelLoggedRef.current = true;
    void logFunnelStep("creo_producto", signupUtm);
  };

  useEffect(() => {
    if (welcomeHandledRef.current || !store || !store.categories?.length) return;
    if (typeof window === "undefined") return;

    const publishedCount = store.products.filter((p) => p.visible && !p.isSample).length;
    const progressActive = isFirstSessionProgressActive(store.id);

    // B1/B2/B5/B6: si hay marca de sesión activa y 1–4 productos reales, reabrir "Mira cómo va quedando"
    if (shouldReopenFirstSessionProgress({ progressActive, publishedCount, targetCount: 5 })) {
      welcomeHandledRef.current = true;
      clearWelcomeQueryParams();
      setIsFirstSessionProgressOpen(true);
      return;
    }

    if (progressActive && (publishedCount >= 5 || publishedCount === 0)) {
      clearFirstSessionProgressActive(store.id);
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("bienvenida")?.replace(/"/g, "") === "1") {
      welcomeHandledRef.current = true;
      let alreadyDone = false;
      try {
        alreadyDone = window.sessionStorage.getItem(getWelcomeDoneKey(store.id)) === "1";
      } catch {
        alreadyDone = false;
      }
      if (alreadyDone) {
        clearWelcomeQueryParams();
        return;
      }
      setWelcomeMode(true);
      const modo = params.get("modo")?.replace(/"/g, "");
      if (modo === "fotos") {
        setIsFirstSessionPhotoOpen(true);
      } else {
        setEditingProduct({ ...empty(), categoryId: store.categories[0]?.id ?? "" });
        setIsSingleDialogOpen(true);
      }
    }
  }, [store?.id, store?.categories?.length]);

  // Buscador y filtro de productos para el administrador
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("all");
  const isMobile = useIsMobile();
  const [visibleCount, setVisibleCount] = useState(PRODUCTS_PAGE_SIZE);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const prevFilterKeyRef = useRef("");

  const filteredProducts = useMemo(() => {
    if (!store?.products) return [];
    const q = searchQuery.trim().toLowerCase();
    return store.products.filter((p) => {
      const matchesSearch =
        q === "" ||
        p.name.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q));
      const matchesCategory =
        selectedCategoryFilter === "all" || p.categoryId === selectedCategoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [store?.products, searchQuery, selectedCategoryFilter]);

  // F70: Al cambiar búsqueda o filtro de categoría, volver a la tanda inicial (30) y arriba.
  // No se reinicia al editar, ocultar, duplicar, crear o reordenar productos.
  useEffect(() => {
    const nextKey = `${searchQuery}\0${selectedCategoryFilter}`;
    if (prevFilterKeyRef.current !== "" && prevFilterKeyRef.current !== nextKey) {
      setVisibleCount(PRODUCTS_PAGE_SIZE);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0 });
      }
    }
    prevFilterKeyRef.current = nextKey;
  }, [searchQuery, selectedCategoryFilter]);

  const windowedProducts = useMemo(
    () => sliceVisibleProducts(filteredProducts, visibleCount),
    [filteredProducts, visibleCount]
  );

  const hasMoreVisibleProducts = windowedProducts.length < filteredProducts.length;

  useEffect(() => {
    if (!hasMoreVisibleProducts) return;
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisibleCount(filteredProducts.length);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => getNextVisibleCount(prev, filteredProducts.length));
        }
      },
      { rootMargin: "300px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreVisibleProducts, filteredProducts.length, isMobile]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, { label: string; iconKey?: string }>();
    if (!store?.categories) return map;
    store.categories.forEach((c) => {
      map.set(c.id, parseCategoryName(c.name, c.icon));
    });
    return map;
  }, [store?.categories]);

  const handleOpenEdit = useCallback(
    async (p: Product) => {
      if (!store) return;
      if (p.id) {
        const fresh = await fetchProductFresh(store.id, p.id);
        if (fresh) {
          setEditingProduct(fresh);
          setIsSingleDialogOpen(true);
          return;
        }
      }
      setEditingProduct(p);
      setIsSingleDialogOpen(true);
    },
    [fetchProductFresh, store?.id]
  );

  const handleConfirmDelete = useCallback((p: Product) => {
    if (!store) return;
    showConfirm({
      title: "Eliminar producto",
      description: `¿Estás seguro de que deseas eliminar "${p.name}"? Esta acción no se puede deshacer.`,
      actionText: "Eliminar",
      cancelText: "Cancelar",
      onAction: () => del(store.id, p.id),
    });
  }, [del, store?.id]);

  const handleToggleVisible = useCallback((productId: string, expectedVersion?: number) => {
    if (!store) return;
    toggle(store.id, productId, expectedVersion);
  }, [toggle, store?.id]);

  const handleSwapOrder = useCallback((fromIdx: number, toIdx: number) => {
    if (!store) return;
    const resolved = resolveFilteredSwapIndices(store.products, filteredProducts, fromIdx, toIdx);
    if (!resolved) return;
    swap(store.id, resolved[0], resolved[1]);
  }, [swap, store, filteredProducts]);

  interface BulkDraft {
    id: string;
    name: string;
    price: string;
    categoryId: string;
    description: string;
    variations?: ProductVariation[];
    file: File;
    previewUrl: string;
    status: "pending" | "processing" | "success" | "error";
    errorMessage?: string;
  }

  // Bulk Draft Upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bulkCancelRef = useRef(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkConsultConfirmCount, setBulkConsultConfirmCount] = useState<number | null>(null);
  const [uploadingDrafts, setUploadingDrafts] = useState(false);
  const [bulkCancelling, setBulkCancelling] = useState(false);
  const [draftsTotal, setDraftsTotal] = useState(0);
  const [draftsProcessed, setDraftsProcessed] = useState(0);
  const [bulkDuplicateNames, setBulkDuplicateNames] = useState<string[]>([]);
  const [bulkDuplicateKeys, setBulkDuplicateKeys] = useState<string[]>([]);
  const [bulkLastSummaryBanner, setBulkLastSummaryBanner] = useState<string | null>(null);
  const [bulkResult, setBulkResult] = useState<{
    total: number;
    succeeded: number;
    failed: Array<{ name: string; error: string }>;
    createdNames: string[];
    cancelled: boolean;
  } | null>(null);

  const [bulkDrafts, setBulkDrafts] = useState<BulkDraft[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);

  // Categories UI state
  const [newCatName, setNewCatName] = useState("");
  const [isAddingCat, setIsAddingCat] = useState(false);
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [editCatId, setEditCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState("");
  const [isEditingCat, setIsEditingCat] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedIconKey, setSelectedIconKey] = useState("");
  const [editIconKey, setEditIconKey] = useState("");
  const [moveDeleteCat, setMoveDeleteCat] = useState<{ id: string; name: string; count: number } | null>(null);
  const [moveTargetCatId, setMoveTargetCatId] = useState("");
  const [isMovingDeleteCat, setIsMovingDeleteCat] = useState(false);

  if (!store) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
          <p className="text-muted-foreground animate-pulse">Cargando productos...</p>
        </div>
      </div>
    );
  }

  const plan = PLANS[store.plan];
  const effectivePlan = PLANS[getEffectivePlan(store)];
  const effectiveLimit = getEffectiveProductLimit(store);
  const subscriptionExpired = isSubscriptionExpired(store);
  const accessState = getStoreAccessState(store, appConfig);
  const productsPlanLabel = formatProductsPlanLabel(store, accessState, subscriptionExpired);
  const imageSpec = getImageSpec(store);

  const visibleProducts = store.products.filter((p) => p.visible);
  const hiddenByExpiry = subscriptionExpired
    ? Math.max(0, visibleProducts.length - effectiveLimit)
    : 0;

  const reachedLimit = store.products.filter((p) => p.visible && !p.isSample).length >= effectiveLimit;

  const handleSaveBatch = async (updatedProducts: Product[]) => {
    for (const prod of updatedProducts) {
      await upsert(store.id, prod);
    }
  };

  const handleTabChange = (val: string) => {
    setActiveTab(val);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", val);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  };

  const activeDraft = bulkDrafts.find((d) => d.id === selectedDraftId) || null;

  const handleBulkButtonClick = () => {
    if (bulkDrafts.length > 0) {
      showConfirm({
        title: "Carga masiva activa",
        description:
          "Tienes una carga masiva en progreso con fotos sin guardar. ¿Deseas continuar editando tu lista actual de fotos o prefieres descartarla y subir fotos nuevas?",
        actionText: "Continuar editando",
        cancelText: "Subir nuevas",
        onAction: () => {
          setBulkOpen(true);
        },
        onCancel: () => {
          fileInputRef.current?.click();
        },
      });
      return;
    }
    fileInputRef.current?.click();
  };

  const updateActiveDraft = (updates: Partial<BulkDraft>) => {
    if (!selectedDraftId) return;
    setBulkDrafts((prev) => prev.map((d) => (d.id === selectedDraftId ? { ...d, ...updates } : d)));
  };

  const handleAddBulkVariation = () => {
    if (!activeDraft) return;
    const currentVars = activeDraft.variations || [];
    if (currentVars.length >= 10) {
      toast.error("Máximo 10 variaciones por producto");
      return;
    }
    const newVar: ProductVariation = {
      id: Math.random().toString(36).slice(2, 7),
      name: "",
      price: null,
      image: null,
    };
    updateActiveDraft({ variations: [...currentVars, newVar] });
  };

  const handleRemoveBulkVariation = (varIdx: number) => {
    if (!activeDraft) return;
    const currentVars = activeDraft.variations || [];
    updateActiveDraft({
      variations: currentVars.filter((_, i) => i !== varIdx),
    });
  };

  const handleBulkVarChange = (varIdx: number, field: keyof ProductVariation, val: any) => {
    if (!activeDraft) return;
    const currentVars = [...(activeDraft.variations || [])];
    currentVars[varIdx] = { ...currentVars[varIdx], [field]: val };
    updateActiveDraft({ variations: currentVars });
  };

  const handleUploadBulkVarImage = async (varIdx: number, file: File) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.error("La foto es muy pesada (máximo 50 MB)");
      return;
    }
    try {
      const webpData = await convertImageToWebP(file, "product");
      handleBulkVarChange(varIdx, "image", webpData);
      toast.success("Foto de variante cargada");
    } catch {
      toast.error("No se pudo procesar la imagen de la variante");
    }
  };

  const handleRemoveBulkVarImage = (varIdx: number) => {
    handleBulkVarChange(varIdx, "image", null);
  };

  const removeDraft = (id: string) => {
    setBulkDrafts((prev) => {
      const filtered = prev.filter((d) => {
        if (d.id === id) {
          URL.revokeObjectURL(d.previewUrl);
          return false;
        }
        return true;
      });
      if (selectedDraftId === id) {
        setSelectedDraftId(filtered[0]?.id || null);
      }
      return filtered;
    });
  };

  const handleBulkFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const currentCount = store.products.filter((p) => p.visible && !p.isSample).length;
    if (currentCount + files.length > effectiveLimit) {
      toast.error(`La subida masiva excede el límite de tu plan (${effectiveLimit} productos activos).`);
      return;
    }

    let defaultCatId = store.categories[0]?.id;
    if (!defaultCatId) {
      const newCatId = await handleCreateCategory("General");
      defaultCatId = newCatId || "";
    }

    // Limpiar URLs previas para evitar fugas de memoria
    bulkDrafts.forEach((d) => URL.revokeObjectURL(d.previewUrl));

    const newDrafts: BulkDraft[] = Array.from(files).map((file) => {
      const baseName = file.name.substring(0, file.name.lastIndexOf(".")) || file.name;
      const cleanName = baseName.replace(/[-_]/g, " ").trim();
      const capitalizedName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);

      return {
        id: crypto.randomUUID(),
        name: capitalizedName.substring(0, 50),
        price: "",
        categoryId: defaultCatId!,
        description: "",
        variations: [],
        file,
        previewUrl: URL.createObjectURL(file),
        status: "pending",
      };
    });

    // RF-63.5: Detectar fotos ya subidas en los últimos 10 minutos cuyo producto siga existiendo
    const recentEntries = loadRecentBulkUploads(store.id);
    const existingProductIds = new Set(store.products.map((p) => p.id));
    const duplicateFiles = findRecentDuplicateFiles(
      Array.from(files),
      recentEntries,
      existingProductIds,
    );
    setBulkDuplicateNames(duplicateFiles.map((f) => f.name));
    setBulkDuplicateKeys(duplicateFiles.map((f) => getBulkFileSignature(f)));
    setBulkResult(null);

    setBulkDrafts(newDrafts);
    setSelectedDraftId(newDrafts[0]?.id || null);
    setBulkOpen(true);

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleStartImport = async () => {
    if (bulkDrafts.length === 0) return;

    // RF-56.1.7: validar precios de cada borrador y sus variantes antes de subir nada
    for (const draft of bulkDrafts) {
      const priceRes = parsePriceInput(draft.price);
      if (!priceRes.ok) {
        setSelectedDraftId(draft.id);
        toast.error(`${draft.name || "Producto"}: ${priceRes.error}`);
        return;
      }
      for (const v of draft.variations || []) {
        const rawVar = (v as any).priceText;
        if (typeof rawVar === "string") {
          const vr = parsePriceInput(rawVar);
          if (!vr.ok) {
            setSelectedDraftId(draft.id);
            toast.error(`${draft.name || "Producto"} (${v.name || "variante"}): ${vr.error}`);
            return;
          }
        }
      }
    }

    bulkCancelRef.current = false;
    setBulkCancelling(false);
    setBulkResult(null);
    setBulkLastSummaryBanner(null);
    setUploadingDrafts(true);
    setDraftsTotal(bulkDrafts.length);
    setDraftsProcessed(0);

    // Reset status to pending for all drafts
    const updatedDrafts: BulkDraft[] = bulkDrafts.map((d) => ({
      ...d,
      status: "pending",
      errorMessage: undefined,
    }));
    setBulkDrafts(updatedDrafts);

    const concurrencyLimit = 4;
    let index = 0;

    const processNext = async (): Promise<void> => {
      if (bulkCancelRef.current) return;
      if (index >= updatedDrafts.length) return;
      const currentIdx = index++;
      const draft = updatedDrafts[currentIdx];

      // Mark active processing status
      draft.status = "processing";
      setBulkDrafts([...updatedDrafts]);

      try {
        const [webpDataUrl, thumbDataUrl, card900] = await Promise.all([
          convertImageToWebP(draft.file, "product"),
          convertImageToWebP(draft.file, "thumb"),
          createCard900FromFile(draft.file).catch(() => null),
        ]);
        if (bulkCancelRef.current) {
          draft.status = "pending";
          setBulkDrafts([...updatedDrafts]);
          return;
        }

        const priceRes = parsePriceInput(draft.price);
        if (!priceRes.ok) {
          throw new Error(priceRes.error);
        }
        const parsedPrice = priceRes.value;

        const cleanVariations = (draft.variations || [])
          .map((v) => {
            const rawVar = (v as any).priceText;
            const { priceText: _ignored, ...rest } = v as any;
            if (typeof rawVar === "string") {
              const vr = parsePriceInput(rawVar);
              return { ...rest, name: v.name.trim(), price: vr.ok ? vr.value : v.price };
            }
            return { ...rest, name: v.name.trim() };
          })
          .filter((v) => v.name.length > 0);

        const savedProduct = await upsert(store.id, {
          id: "",
          name: draft.name,
          price: parsedPrice,
          categoryId: draft.categoryId,
          image: webpDataUrl,
          thumbnail: thumbDataUrl,
          cardImage: card900?.dataUrl,
          description: draft.description || undefined,
          variations: cleanVariations,
          visible: true,
          isSample: false,
        });

        draft.status = "success";
        if (savedProduct?.id) {
          saveRecentBulkUploads(store.id, [{ file: draft.file, productId: savedProduct.id }]);
        }
      } catch (err: any) {
        console.error(err);
        draft.status = "error";
        const isLimitError = /límite de (tu plan|productos)|limite de (tu plan|productos)/i.test(
          err?.message || "",
        );
        draft.errorMessage = isLimitError
          ? `Llegaste al límite de tu plan (${effectiveLimit} productos). Oculta alguno o mejora tu plan.`
          : classifySaveError(err, { context: "product" }).message;
      }

      setDraftsProcessed((prev) => prev + 1);
      setBulkDrafts([...updatedDrafts]);

      if (bulkCancelRef.current) return;
      return processNext();
    };

    const workers = [];
    const activeLimit = Math.min(concurrencyLimit, updatedDrafts.length);
    for (let i = 0; i < activeLimit; i++) {
      workers.push(processNext());
    }

    await Promise.all(workers);
    setUploadingDrafts(false);
    setBulkCancelling(false);

    const succeededDrafts = updatedDrafts.filter((d) => d.status === "success");
    const failedDrafts = updatedDrafts.filter((d) => d.status === "error");
    const wasCancelled = bulkCancelRef.current;

    if (wasCancelled) {
      const msg = `${succeededDrafts.length} de ${updatedDrafts.length} fotos subidas (carga cancelada)`;
      setBulkLastSummaryBanner(msg);
      setBulkResult({
        total: updatedDrafts.length,
        succeeded: succeededDrafts.length,
        failed: failedDrafts.map((d) => ({ name: d.name, error: d.errorMessage || "Error al subir" })),
        createdNames: succeededDrafts.map((d) => d.name),
        cancelled: true,
      });
      // Conservar fallidas y pendientes como borrador para el banner de recuperación ("Continuar")
      succeededDrafts.forEach((d) => URL.revokeObjectURL(d.previewUrl));
      const remainingDrafts: BulkDraft[] = updatedDrafts
        .filter((d) => d.status !== "success")
        .map((d) => (d.status === "processing" ? { ...d, status: "pending" as const } : d));
      setBulkDrafts(remainingDrafts);
      setSelectedDraftId(remainingDrafts[0]?.id || null);
      setBulkDuplicateNames([]);
      setBulkDuplicateKeys([]);
      toast.warning(msg);
      return;
    }

    const hasLimitError = failedDrafts.some((d) =>
      d.errorMessage?.includes("límite de tu plan")
    );
    if (hasLimitError) {
      toast.error(
        `Llegaste al límite de tu plan (${effectiveLimit} productos). Oculta alguno o mejora tu plan.`
      );
      setBulkResult({
        total: updatedDrafts.length,
        succeeded: succeededDrafts.length,
        failed: failedDrafts.map((d) => ({ name: d.name, error: d.errorMessage || "Límite alcanzado" })),
        createdNames: succeededDrafts.map((d) => d.name),
        cancelled: false,
      });
    } else if (failedDrafts.length > 0) {
      const msg = `${succeededDrafts.length} de ${updatedDrafts.length} fotos subidas`;
      toast.warning(
        `${msg}. ${
          failedDrafts.length === 1
            ? "1 producto falló y sigue"
            : `${failedDrafts.length} productos fallaron y siguen`
        } en la grilla.`,
      );
      setBulkResult({
        total: updatedDrafts.length,
        succeeded: succeededDrafts.length,
        failed: failedDrafts.map((d) => ({ name: d.name, error: d.errorMessage || "Error al subir" })),
        createdNames: succeededDrafts.map((d) => d.name),
        cancelled: false,
      });
    } else {
      const msg = `${succeededDrafts.length} de ${updatedDrafts.length} fotos subidas`;
      toast.success(msg);
      setBulkLastSummaryBanner(msg);
      setBulkResult({
        total: updatedDrafts.length,
        succeeded: succeededDrafts.length,
        failed: [],
        createdNames: succeededDrafts.map((d) => d.name),
        cancelled: false,
      });
      bulkDrafts.forEach((d) => URL.revokeObjectURL(d.previewUrl));
      setBulkDrafts([]);
      setSelectedDraftId(null);
      setBulkDuplicateNames([]);
      setBulkDuplicateKeys([]);
    }
  };

  // Categories UI handlers
  const startEditCategory = (c: Category) => {
    setEditCatId(c.id);
    const { label, iconKey } = parseCategoryName(c.name, c.icon);
    setEditCatName(label);
    setEditIconKey(c.icon || iconKey);
    setEditDialogOpen(true);
  };

  const copyCategoryLink = (c: Category) => {
    const slug = getCategorySlug(store.categories, c);
    const origin = typeof window !== "undefined" ? window.location.origin : undefined;
    const url = buildStoreUrl(store.slug, { c: slug, origin });
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      toast.success("¡Link de la categoría copiado!");
    } else {
      const textArea = document.createElement("textarea");
      textArea.value = url;
      textArea.style.position = "fixed";
      textArea.style.opacity = "0";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        document.execCommand("copy");
        toast.success("¡Link de la categoría copiado!");
      } catch {
        toast.error("No se pudo copiar el enlace");
      }
      document.body.removeChild(textArea);
    }
  };

  const openNew = () => {
    if (reachedLimit) {
      toast.error("Has alcanzado el límite de tu plan");
      return;
    }
    setWelcomeMode(false);
    setEditingProduct({ ...empty(), categoryId: store.categories[0]?.id ?? "" });
    setIsSingleDialogOpen(true);
  };

  const openEdit = async (p: Product) => {
    setWelcomeMode(false);
    if (p.id) {
      const fresh = await fetchProductFresh(store.id, p.id);
      if (fresh) {
        setEditingProduct(fresh);
        setIsSingleDialogOpen(true);
        return;
      }
    }
    setEditingProduct(p);
    setIsSingleDialogOpen(true);
  };

  const handleSaveProduct = async (productToSave: Product, baseProduct?: Product) => {
    const saved = await upsert(store.id, productToSave, baseProduct);
    lastSavedProductRef.current = saved || productToSave;

    // A3: si "Corregir" cambió la foto de un producto, invalidar y revocar la copia local anterior
    const savedId = saved?.id || productToSave.id;
    const savedImg = saved?.image ?? productToSave.image;
    const prevLocal = savedId ? localPreviewsRef.current[savedId] : undefined;
    if (prevLocal && prevLocal.publishedUrl !== savedImg) {
      preloadCancelsRef.current[savedId]?.();
      delete preloadCancelsRef.current[savedId];
      const nextMap = { ...localPreviewsRef.current };
      delete nextMap[savedId];
      localPreviewsRef.current = nextMap;
      setLocalPreviews(nextMap);
      revokeUrlOnce(prevLocal.localUrl, false);
    }

    if (welcomeMode) {
      const nextPublishedCount = store.products.filter((p) => p.visible && !p.isSample).length + 1;
      logCreoProductoOnce(store.id, store.signupUtm);
      markWelcomeDone(store.id);
      if (nextPublishedCount >= 5) {
        clearFirstSessionProgressActive(store.id);
      } else {
        markFirstSessionProgressActive(store.id);
      }
      setFirstSessionSavedCount((c) => c + 1);
      setWelcomeMode(false);
      setIsFirstSessionProgressOpen(true);
    } else if (returnToProgressRef.current) {
      // Ajuste 3: "Corregir" vuelve a "Mira cómo va quedando" sin registrar otro creo_producto
      returnToProgressRef.current = false;
      setIsFirstSessionProgressOpen(true);
    }
  };

  const handleSaveFirstSessionPhoto = async (input: {
    file: File;
    name: string;
    price: number | null;
    previewUrl: string;
    localReadable: boolean;
  }) => {
    const [webpDataUrl, thumbDataUrl, card900] = await Promise.all([
      convertImageToWebP(input.file, "product"),
      convertImageToWebP(input.file, "thumb"),
      createCard900FromFile(input.file).catch(() => null),
    ]);

    const saved = await upsert(store.id, {
      id: "",
      name: input.name.trim(),
      price: input.price,
      categoryId: store.categories[0]?.id ?? "",
      image: webpDataUrl,
      thumbnail: thumbDataUrl,
      cardImage: card900?.dataUrl,
      visible: true,
      isSample: false,
      isOnSale: false,
    });
    if (saved) {
      lastSavedProductRef.current = saved;
      registerAndPreloadLocalPreview(saved, input.previewUrl, input.localReadable);
    } else if (input.previewUrl) {
      revokeUrlOnce(input.previewUrl, true);
    }

    const nextPublishedCount = store.products.filter((p) => p.visible && !p.isSample).length + 1;
    logCreoProductoOnce(store.id, store.signupUtm);
    markWelcomeDone(store.id);
    if (nextPublishedCount >= 5) {
      clearFirstSessionProgressActive(store.id);
    } else {
      markFirstSessionProgressActive(store.id);
    }
    setFirstSessionSavedCount((c) => c + 1);
  };

  const firstSessionPublishedCount = store.products.filter((p) => p.visible && !p.isSample).length;
  const firstSessionRemainingSlots = Math.max(0, effectiveLimit - firstSessionPublishedCount);

  const handleSkipWelcome = () => {
    void logFunnelStep("salto_producto", store.signupUtm);
    markWelcomeDone(store.id);
    clearWelcomeQueryParams();
    setWelcomeMode(false);
    setIsSingleDialogOpen(false);
    navigate({ to: "/admin/dashboard" });
  };

  /* Crea categoría inline y devuelve el nuevo id */
  const handleCreateCategory = async (name: string): Promise<string | null> => {
    const newCat: Category = { id: crypto.randomUUID(), name };
    try {
      await upsertCategory(store.id, newCat);
      return newCat.id;
    } catch {
      toast.error("No se pudo crear la categoría");
      return null;
    }
  };

  const handleAddCategoryTab = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    // RF-63.2: Detectar si solo existía "General" antes de crear la primera categoría propia
    const onlyGeneral =
      store.categories.length === 1 &&
      getCleanCategoryName(store.categories[0].name).toLowerCase() === "general" &&
      trimmed.toLowerCase() !== "general"
        ? store.categories[0]
        : null;
    const generalCount = onlyGeneral
      ? store.products.filter((p) => p.categoryId === onlyGeneral.id).length
      : 0;

    setIsAddingCat(true);
    try {
      const finalName = selectedIconKey ? `${trimmed}|${selectedIconKey}` : trimmed;
      const createdCat = await upsertCategory(store.id, {
        id: "",
        name: finalName,
        icon: selectedIconKey,
      });
      if (!createdCat?.id) {
        toast.error("No se pudo crear la categoría");
        return;
      }
      setNewCatName("");
      setSelectedIconKey("");
      setCatDialogOpen(false);
      toast.success("Categoría creada con éxito");

      if (onlyGeneral && generalCount === 0) {
        showConfirm({
          title: '¿Eliminar categoría "General"?',
          description:
            'Ya creaste tu primera categoría propia y "General" está vacía. ¿Quieres borrarla?',
          actionText: 'Sí, borrar "General"',
          cancelText: "Conservar",
          onAction: () => deleteCategory(store.id, onlyGeneral.id),
        });
      } else if (onlyGeneral && generalCount > 0 && createdCat?.id) {
        showConfirm({
          title: 'Mover productos de "General"',
          description: `¿Mover tus ${generalCount} producto${generalCount !== 1 ? "s" : ""} de General a ${trimmed}?`,
          actionText: "Mover y borrar General",
          cancelText: "No, gracias",
          onAction: () => {
            void moveProductsAndDeleteCategory(store.id, onlyGeneral.id, createdCat.id);
          },
        });
      }
    } catch (e) {
      console.error(e);
      toast.error("No se pudo crear la categoría");
    } finally {
      setIsAddingCat(false);
    }
  };

  const handleSaveEditCategoryTab = async () => {
    if (!editCatId) return;
    const trimmed = editCatName.trim();
    if (!trimmed) return;
    setIsEditingCat(true);
    try {
      const finalName = editIconKey ? `${trimmed}|${editIconKey}` : trimmed;
      await upsertCategory(store.id, { id: editCatId, name: finalName, icon: editIconKey });
      setEditCatId(null);
      setEditDialogOpen(false);
      toast.success("Categoría actualizada con éxito");
    } catch (e) {
      console.error(e);
      toast.error("No se pudo actualizar la categoría");
    } finally {
      setIsEditingCat(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-heading font-extrabold tracking-tight text-foreground">
          Gestión de Catálogo
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 font-medium">
          Organiza, crea y edita los productos y categorías de tu catálogo digital.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="inline-flex h-11 items-center justify-center rounded-xl bg-muted/80 p-1 text-muted-foreground max-w-md w-full grid grid-cols-2 border border-border/40">
          <TabsTrigger value="productos" className="flex items-center justify-center gap-2 rounded-lg font-bold text-xs cursor-pointer data-[state=active]:bg-white data-[state=active]:text-foreground data-[state=active]:shadow-xs">
            <Package className="h-4 w-4 text-primary" />
            <span>Productos</span>
          </TabsTrigger>
          <TabsTrigger value="categorias" className="flex items-center justify-center gap-2 rounded-lg font-bold text-xs cursor-pointer data-[state=active]:bg-white data-[state=active]:text-foreground data-[state=active]:shadow-xs">
            <Tag className="h-4 w-4 text-primary" />
            <span>Categorías</span>
          </TabsTrigger>
        </TabsList>

        {/* ── PRODUCTS TAB CONTENT ── */}
        <TabsContent value="productos" className="space-y-4 mt-6">
          {/* RF-63.4: Banner de resultado persistente tras carga masiva */}
          {!bulkOpen && bulkLastSummaryBanner && (
            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/35 bg-emerald-50/70 dark:bg-emerald-950/20 p-3.5 shadow-xs flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  {bulkLastSummaryBanner}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-emerald-800 dark:text-emerald-300"
                onClick={() => setBulkLastSummaryBanner(null)}
              >
                Ocultar
              </Button>
            </div>
          )}

          {/* Banner de recuperación de carga masiva en progreso */}
          {!bulkOpen && bulkDrafts.length > 0 && (
            <div className="animate-in fade-in slide-in-from-top-4 duration-300 rounded-2xl border border-amber-200/80 dark:border-amber-900/35 bg-amber-50/70 dark:bg-amber-950/20 p-4 shadow-xs backdrop-blur-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-start gap-3">
                <div className="text-amber-600 dark:text-amber-500 mt-0.5 shrink-0 bg-amber-100 dark:bg-amber-900/40 p-2 rounded-xl">
                  <Images className="h-5 w-5 animate-pulse" />
                </div>
                <div>
                  <h4 className="font-heading font-bold text-amber-800 dark:text-amber-200 text-sm">
                    Carga masiva en progreso
                  </h4>
                  <p className="text-xs text-amber-700/85 dark:text-amber-300/80 mt-0.5 leading-relaxed">
                    Tienes <strong>{bulkDrafts.length} fotos</strong> configuradas sin guardar.
                    Puedes continuar editándolas o descartarlas.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-center shrink-0 w-full sm:w-auto">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 sm:flex-none h-8.5 text-xs font-semibold rounded-lg bg-transparent border-amber-300/50 hover:bg-amber-100/50 dark:border-amber-800/40 dark:hover:bg-amber-900/30 text-amber-800 dark:text-amber-300 transition-all active:scale-95 cursor-pointer"
                  onClick={() => {
                    showConfirm({
                      title: "Descartar borradores",
                      description:
                        "¿Estás seguro de que deseas descartar estos borradores de carga masiva? Se perderán todas las fotos y datos configurados.",
                      actionText: "Sí, descartar",
                      cancelText: "Cancelar",
                      onAction: () => {
                        bulkDrafts.forEach((d) => URL.revokeObjectURL(d.previewUrl));
                        setBulkDrafts([]);
                        setSelectedDraftId(null);
                      },
                    });
                  }}
                >
                  Descartar
                </Button>
                <Button
                  size="sm"
                  className="flex-1 sm:flex-none h-8.5 text-xs font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white shadow-xs transition-all active:scale-95 gap-1.5 cursor-pointer"
                  onClick={() => setBulkOpen(true)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Continuar editando ({bulkDrafts.length})
                </Button>
              </div>
            </div>
          )}

          {/* Banner de productos incompletos (Fase 1B - Bug B3) */}
          {incompleteProducts.length > 0 && (
            <div className="rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/20 p-3.5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 shrink-0">
                  <AlertCircle className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-heading font-bold text-amber-900 dark:text-amber-200 text-xs sm:text-sm">
                    {incompleteProducts.length}{" "}
                    {incompleteProducts.length === 1
                      ? "producto incompleto (sin precio o con nombre de foto)"
                      : "productos incompletos (sin precio o con nombre de foto)"}
                  </h4>
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                    Completa nombres y precios en un solo paso para que tus clientes puedan comprar sin dudas.
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCompleteProductsOpen(true)}
                className="h-8.5 border-amber-400 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-200 shrink-0 font-bold cursor-pointer rounded-xl"
              >
                Completar en lista
              </Button>
            </div>
          )}

          {/* Subencabezado de productos */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
            <div>
              <h2 className="text-base sm:text-lg font-heading font-bold text-foreground">Mis Productos</h2>
              <p className="text-xs text-muted-foreground" data-testid="products-plan-summary">
                {visibleProducts.filter((p) => !p.isSample).length} activos de{" "}
                {effectiveLimit === Infinity ? "Ilimitados" : effectiveLimit} ({productsPlanLabel})
                {store.products.some((p) => !p.visible) && (
                  <span>
                    {" "}· {store.products.filter((p) => !p.visible).length} en borrador
                  </span>
                )}
              </p>
            </div>

            <div className="flex gap-2 items-center flex-wrap">
              <Button
                variant="outline"
                onClick={handleBulkButtonClick}
                className="gap-1.5 font-bold text-xs h-9 sm:h-10 px-4 border-dashed border-primary/50 text-primary hover:bg-primary/5 hover:border-primary rounded-xl cursor-pointer"
              >
                <Images className="h-4 w-4 text-primary shrink-0" />
                Carga Rápida por Fotos
              </Button>
              <Button
                onClick={openNew}
                disabled={reachedLimit}
                className="font-bold text-xs h-9 sm:h-10 px-4 gap-1.5 bg-primary hover:bg-primary/90 text-white rounded-xl shadow-xs cursor-pointer"
              >
                {reachedLimit ? (
                  <Lock className="h-4 w-4 shrink-0" />
                ) : (
                  <Plus className="h-4 w-4 shrink-0" />
                )}
                Nuevo Producto
              </Button>
            </div>
          </div>

          {store.products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/80 bg-card/40 p-8 sm:p-12 text-center flex flex-col items-center justify-center gap-4 my-2">
              <div className="h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                <Package className="h-6 w-6" />
              </div>
              <div className="max-w-sm space-y-1">
                <h3 className="font-bold text-base text-foreground">Aún no tienes productos</h3>
                <p className="text-xs text-muted-foreground">
                  Comienza agregando tu primer producto individual o sube varias fotos a la vez.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button
                  variant="outline"
                  onClick={handleBulkButtonClick}
                  className="gap-1.5 font-bold text-xs h-9 sm:h-10 px-4 border-dashed border-primary/50 text-primary hover:bg-primary/5 hover:border-primary rounded-xl cursor-pointer"
                >
                  <Images className="h-4 w-4 text-primary shrink-0" />
                  Carga Rápida por Fotos
                </Button>
                <Button
                  onClick={openNew}
                  disabled={reachedLimit}
                  className="font-bold text-xs h-9 sm:h-10 px-4 gap-1.5 bg-primary hover:bg-primary/90 text-white rounded-xl shadow-xs cursor-pointer"
                >
                  {reachedLimit ? (
                    <Lock className="h-4 w-4 shrink-0" />
                  ) : (
                    <Plus className="h-4 w-4 shrink-0" />
                  )}
                  Nuevo Producto
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* ── BARRA DE BÚSQUEDA Y FILTRO DE PRODUCTOS ── */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card border border-border/60 p-3 rounded-2xl shadow-xs">
                {/* Input de Búsqueda por Nombre o Descripción */}
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="Buscar producto por nombre..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 pr-9 h-10 text-xs rounded-xl border-border/60 bg-background focus-visible:ring-primary font-medium"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/60 hover:text-foreground transition-colors p-1"
                      title="Limpiar búsqueda"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Selector de Filtro por Categoría */}
                <div className="w-full sm:w-60 shrink-0">
                  <Select value={selectedCategoryFilter} onValueChange={setSelectedCategoryFilter}>
                    <SelectTrigger className="h-10 text-xs rounded-xl border-border/60 bg-background font-medium">
                      <SelectValue placeholder="Todas las categorías" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las categorías ({store.products.length})</SelectItem>
                      {store.categories.map((cat) => {
                        const { label } = parseCategoryName(cat.name);
                        const count = store.products.filter((p) => p.categoryId === cat.id).length;
                        return (
                          <SelectItem key={cat.id} value={cat.id}>
                            {label} ({count})
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Banner: productos ocultos por vencimiento */}
              {hiddenByExpiry > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
                  <div className="text-amber-500 mt-0.5 shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
                      />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold text-amber-800 text-sm">
                      {hiddenByExpiry} producto{hiddenByExpiry > 1 ? "s" : ""} oculto
                      {hiddenByExpiry > 1 ? "s" : ""} en tu catálogo público
                    </p>
                    <p className="text-sm text-amber-700 mt-0.5">
                      Tu suscripción venció. Tu catálogo muestra hasta {effectiveLimit} productos
                      visibles. Tus productos están guardados — renueva para mostrarlos todos de nuevo.
                    </p>
                    <a
                      href={buildWaUrl(DIZI_SUPPORT_PHONE, `Hola Dizi, quiero renovar mi plan de la tienda "${store.name}".`)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex mt-2 h-8 items-center justify-center rounded-md bg-amber-600 px-4 text-xs font-semibold text-white hover:bg-amber-700 transition-colors"
                    >
                      Renovar plan por WhatsApp
                    </a>
                  </div>
                </div>
              )}

              {/* F70: Montar únicamente la vista activa (escritorio o móvil) y renderizar por tandas de 30 */}
              {!isMobile ? (
                <div className="hidden md:block border rounded-xl bg-card overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">Foto</TableHead>
                        <TableHead>Nombre</TableHead>
                        <TableHead>Precio</TableHead>
                        <TableHead>Categoría</TableHead>
                        <TableHead>Visible</TableHead>
                        <TableHead className="w-24">Orden</TableHead>
                        <TableHead className="text-right">Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {windowedProducts.map((p, idx) => {
                        const catInfo = categoryMap.get(p.categoryId) || { label: "Sin categoría", iconKey: "" };
                        return (
                          <ProductTableRow
                            key={p.id}
                            p={p}
                            idx={idx}
                            totalCount={filteredProducts.length}
                            storeModel={store.model}
                            storeNiche={store.niche}
                            categoryLabel={catInfo.label}
                            categoryIconKey={catInfo.iconKey}
                            onEdit={handleOpenEdit}
                            onDelete={handleConfirmDelete}
                            onToggle={handleToggleVisible}
                            onSwap={handleSwapOrder}
                            onShare={handleOpenShare}
                          />
                        );
                      })}
                      {filteredProducts.length === 0 && (
                        <TableRow>
                          <TableCell
                            colSpan={7}
                            className="text-center text-sm text-muted-foreground py-10"
                          >
                            No se encontraron productos que coincidan con la búsqueda.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="flex flex-col gap-3 md:hidden">
                  {filteredProducts.length === 0 && (
                    <p className="text-center text-sm text-muted-foreground py-10">
                      No se encontraron productos que coincidan con la búsqueda.
                    </p>
                  )}
                  {windowedProducts.map((p, idx) => {
                    const catInfo = categoryMap.get(p.categoryId) || { label: "Sin categoría", iconKey: "" };
                    return (
                      <ProductMobileCard
                        key={p.id}
                        p={p}
                        idx={idx}
                        totalCount={filteredProducts.length}
                        storeModel={store.model}
                        storeNiche={store.niche}
                        categoryLabel={catInfo.label}
                        categoryIconKey={catInfo.iconKey}
                        onEdit={handleOpenEdit}
                        onDelete={handleConfirmDelete}
                        onToggle={handleToggleVisible}
                        onSwap={handleSwapOrder}
                        onShare={handleOpenShare}
                      />
                    );
                  })}
                </div>
              )}

              {hasMoreVisibleProducts && (
                <div
                  ref={loadMoreSentinelRef}
                  data-testid="products-load-more-sentinel"
                  aria-hidden="true"
                  className="h-2 w-full"
                />
              )}
            </>
          )}
        </TabsContent>

        {/* ── CATEGORIES TAB CONTENT ── */}
        <TabsContent value="categorias" className="space-y-4 mt-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-muted/30 p-4 rounded-2xl border">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <LayoutGrid className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-sm">Gestionar Categorías</h2>
                <p className="text-[11px] text-muted-foreground">
                  {store.categories.length} categorías registradas
                </p>
              </div>
            </div>

            <Dialog
              open={catDialogOpen}
              onOpenChange={(val) => {
                setCatDialogOpen(val);
                if (!val) {
                  setNewCatName("");
                  setSelectedIconKey("");
                }
              }}
            >
              <DialogTrigger asChild>
                <Button className="font-bold gap-2 shadow-lg shadow-primary/20 w-full sm:w-auto">
                  <Plus className="h-4 w-4" /> Nueva Categoría
                </Button>
              </DialogTrigger>
              <DialogContent
                onPointerDownOutside={(e) => e.preventDefault()}
                onEscapeKeyDown={(e) => e.preventDefault()}
                className="sm:max-w-[425px] max-h-[90dvh] flex flex-col"
              >
                <DialogHeader>
                  <DialogTitle>Crear Categoría</DialogTitle>
                  <DialogDescription>
                    Asigna un nombre e ícono a tu categoría para organizar tus productos.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4 overflow-y-auto">
                  <div className="grid gap-2">
                    <label
                      htmlFor="cat-name"
                      className="text-xs font-bold uppercase tracking-widest text-muted-foreground"
                    >
                      Nombre de la categoría
                    </label>
                    <Input
                      id="cat-name"
                      placeholder="Ej: Menú del día, Bebidas, Postres..."
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      ref={(el) => {
                        if (el) {
                          const handleNativeKeyDown = (e: KeyboardEvent) => {
                            if (e.key === " ") e.stopPropagation();
                          };
                          if ((el as any)._keydownHandler) {
                            el.removeEventListener("keydown", (el as any)._keydownHandler);
                          }
                          el.addEventListener("keydown", handleNativeKeyDown);
                          (el as any)._keydownHandler = handleNativeKeyDown;
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleAddCategoryTab();
                      }}
                      autoFocus
                    />
                  </div>

                  {isPremiumModel(store.model) && (
                    <div className="grid gap-2 mt-2">
                      <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                        {getNicheLabel(store.model)}
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {getAvailableIcons(store).map((item) => {
                          const active = selectedIconKey === item.key;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => setSelectedIconKey(item.key)}
                              className={cn(
                                "flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-all",
                                active
                                  ? "bg-orange-500 border-orange-500 text-white shadow-md scale-105"
                                  : "bg-secondary hover:bg-accent border-border text-muted-foreground",
                              )}
                              title={item.label}
                            >
                              {item.key === "" ? (
                                <X className="h-4 w-4 shrink-0" />
                              ) : (
                                <CategoryIcon
                                  iconKey={item.key}
                                  className={cn(
                                    "h-4 w-4 shrink-0",
                                    active ? "text-white" : "text-orange-500",
                                  )}
                                />
                              )}
                              <span className="text-[10px]">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                <DialogFooter className="flex-row gap-2 sm:justify-end">
                  <Button
                    variant="outline"
                    className="flex-1 sm:flex-none"
                    onClick={() => setCatDialogOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    className="flex-1 sm:flex-none"
                    onClick={handleAddCategoryTab}
                    disabled={isAddingCat || !newCatName.trim()}
                  >
                    {isAddingCat ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : (
                      <Check className="h-4 w-4 mr-2" />
                    )}
                    {isAddingCat ? "Guardando..." : "Crear Categoría"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          <div className="border rounded-xl divide-y bg-card max-w-2xl">
            {store.categories.length === 0 && (
              <p className="p-6 text-sm text-muted-foreground text-center">
                Aún no tienes categorías creadas.
              </p>
            )}
            {store.categories.map((c) => {
              const count = store.products.filter((p) => p.categoryId === c.id).length;
              return (
                <div key={c.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 p-3">
                  <div className="flex-1 min-w-[140px]">
                    <div className="font-medium text-sm sm:text-base flex items-center gap-2">
                      {(() => {
                        const { label, iconKey } = parseCategoryName(c.name, c.icon);
                        return (
                          <>
                            {isPremiumModel(store.model) && iconKey && (
                              <CategoryIcon
                                iconKey={iconKey}
                                className="h-4 w-4 shrink-0 text-muted-foreground"
                              />
                            )}
                            <span>{label}</span>
                          </>
                        );
                      })()}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {count} producto{count !== 1 ? "s" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => copyCategoryLink(c)}
                      title="Copiar link directo a esta categoría"
                      className="gap-1.5 h-8 text-xs font-semibold px-2 sm:px-3 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Copiar link</span>
                    </Button>
                    {/* RF-63.2: Botón Cambiar nombre siempre visible */}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => startEditCategory(c)}
                      className="gap-1.5 h-8 text-xs font-semibold px-2.5 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Cambiar nombre</span>
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Eliminar ${getCleanCategoryName(c.name)}`}
                      onClick={() => {
                        if (count > 0) {
                          const otherCats = store.categories.filter((cat) => cat.id !== c.id);
                          if (otherCats.length === 0) {
                            toast.error(
                              `Crea otra categoría primero para mover sus ${count} producto${count !== 1 ? "s" : ""} antes de eliminar esta.`,
                            );
                            return;
                          }
                          setMoveDeleteCat({
                            id: c.id,
                            name: getCleanCategoryName(c.name),
                            count,
                          });
                          setMoveTargetCatId("");
                          return;
                        }
                        showConfirm({
                          title: "Eliminar categoría",
                          description: `¿Estás seguro de que deseas eliminar la categoría "${getCleanCategoryName(c.name)}"? Esta acción no se puede deshacer.`,
                          actionText: "Eliminar",
                          cancelText: "Cancelar",
                          onAction: () => deleteCategory(store.id, c.id),
                        });
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dialog Editar Categoría */}
          <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
            <DialogContent
              onPointerDownOutside={(e) => e.preventDefault()}
              onEscapeKeyDown={(e) => e.preventDefault()}
              className="sm:max-w-[425px] max-h-[90dvh] flex flex-col"
            >
              <DialogHeader>
                <DialogTitle>Editar Categoría</DialogTitle>
                <DialogDescription>
                  Modifica el nombre y el ícono de la categoría seleccionada.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4 overflow-y-auto">
                <div className="grid gap-2">
                  <label
                    htmlFor="edit-cat-name"
                    className="text-xs font-bold uppercase tracking-widest text-muted-foreground"
                  >
                    Nombre de la categoría
                  </label>
                  <Input
                    id="edit-cat-name"
                    value={editCatName}
                    onChange={(e) => setEditCatName(e.target.value)}
                    ref={(el) => {
                      if (el) {
                        const handleNativeKeyDown = (e: KeyboardEvent) => {
                          if (e.key === " ") e.stopPropagation();
                        };
                        if ((el as any)._keydownHandler) {
                          el.removeEventListener("keydown", (el as any)._keydownHandler);
                        }
                        el.addEventListener("keydown", handleNativeKeyDown);
                        (el as any)._keydownHandler = handleNativeKeyDown;
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveEditCategoryTab();
                    }}
                    autoFocus
                  />
                </div>

                {isPremiumModel(store.model) && (
                  <div className="grid gap-2 mt-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      {getNicheLabel(store.model)}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {getAvailableIcons(store).map((item) => {
                        const active = editIconKey === item.key;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => setEditIconKey(item.key)}
                            className={cn(
                              "flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-all",
                              active
                                ? "bg-orange-500 border-orange-500 text-white shadow-md scale-105"
                                : "bg-secondary hover:bg-accent border-border text-muted-foreground",
                            )}
                            title={item.label}
                          >
                            {item.key === "" ? (
                              <X className="h-4 w-4 shrink-0" />
                            ) : (
                              <CategoryIcon
                                iconKey={item.key}
                                className={cn(
                                  "h-4 w-4 shrink-0",
                                  active ? "text-white" : "text-orange-500",
                                )}
                              />
                            )}
                            <span className="text-[10px]">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              <DialogFooter className="flex-row gap-2 sm:justify-end">
                <Button
                  variant="outline"
                  className="flex-1 sm:flex-none"
                  onClick={() => setEditDialogOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  className="flex-1 sm:flex-none"
                  onClick={handleSaveEditCategoryTab}
                  disabled={isEditingCat || !editCatName.trim()}
                >
                  {isEditingCat ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Check className="h-4 w-4 mr-2" />
                  )}
                  {isEditingCat ? "Guardando..." : "Guardar Cambios"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* RF-63.3: Dialog Mover productos y eliminar categoría */}
          <Dialog
            open={!!moveDeleteCat}
            onOpenChange={(val) => {
              if (!val && !isMovingDeleteCat) setMoveDeleteCat(null);
            }}
          >
            <DialogContent
              onPointerDownOutside={(e) => e.preventDefault()}
              onEscapeKeyDown={(e) => e.preventDefault()}
              className="sm:max-w-[425px]"
            >
              <DialogHeader>
                <DialogTitle>Eliminar categoría "{moveDeleteCat?.name}"</DialogTitle>
                <DialogDescription>
                  ¿A qué categoría muevo sus {moveDeleteCat?.count ?? 0}{" "}
                  {moveDeleteCat?.count === 1 ? "producto" : "productos"}?
                </DialogDescription>
              </DialogHeader>
              <div className="py-3 space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Categoría destino
                </label>
                <Select value={moveTargetCatId} onValueChange={setMoveTargetCatId}>
                  <SelectTrigger className="w-full min-h-[44px]">
                    <SelectValue placeholder="Selecciona categoría destino" />
                  </SelectTrigger>
                  <SelectContent>
                    {store.categories
                      .filter((cat) => cat.id !== moveDeleteCat?.id)
                      .map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {getCleanCategoryName(cat.name)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter className="flex-row gap-2 sm:justify-end">
                <Button
                  variant="outline"
                  className="flex-1 sm:flex-none"
                  disabled={isMovingDeleteCat}
                  onClick={() => setMoveDeleteCat(null)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1 sm:flex-none"
                  disabled={isMovingDeleteCat || !moveTargetCatId}
                  onClick={async () => {
                    if (!moveDeleteCat || !moveTargetCatId) return;
                    setIsMovingDeleteCat(true);
                    const ok = await moveProductsAndDeleteCategory(
                      store.id,
                      moveDeleteCat.id,
                      moveTargetCatId,
                    );
                    setIsMovingDeleteCat(false);
                    if (ok) setMoveDeleteCat(null);
                  }}
                >
                  {isMovingDeleteCat ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin mr-2" /> Moviendo...
                    </>
                  ) : (
                    "Mover y eliminar"
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </TabsContent>
      </Tabs>

      {/* Modal optimizado de producto */}
      <SingleProductDialog
        open={isSingleDialogOpen}
        onOpenChange={(open) => {
          setIsSingleDialogOpen(open);
          if (!open && welcomeMode) {
            setWelcomeMode(false);
          } else if (!open && returnToProgressRef.current) {
            returnToProgressRef.current = false;
            setIsFirstSessionProgressOpen(true);
          }
        }}
        product={editingProduct || empty()}
        store={store}
        imageSpec={imageSpec}
        onSave={handleSaveProduct}
        onCreateCategory={handleCreateCategory}
        welcomeMode={welcomeMode}
        onSkipWelcome={handleSkipWelcome}
        onAddAnother={(categoryId) => {
          setIsFirstSessionProgressOpen(false);
          setWelcomeMode(false);
          setEditingProduct({ ...empty(), categoryId });
          setIsSingleDialogOpen(true);
        }}
        showConfirm={showConfirm}
      />

      {/* Flujo guiado de primera sesión por fotos (F73-A) */}
      <FirstSessionPhotoFlow
        open={isFirstSessionPhotoOpen}
        remainingSlots={firstSessionRemainingSlots}
        maxLimit={effectiveLimit}
        savedCountInSession={firstSessionSavedCount}
        onSavePhoto={handleSaveFirstSessionPhoto}
        onSwitchToSingleForm={() => {
          setIsFirstSessionPhotoOpen(false);
          setWelcomeMode(true);
          setEditingProduct({ ...empty(), categoryId: store.categories[0]?.id ?? "" });
          setIsSingleDialogOpen(true);
        }}
        onFinish={() => {
          setIsFirstSessionPhotoOpen(false);
          setWelcomeMode(false);
          markWelcomeDone(store.id);
          if (firstSessionPublishedCount >= 5) {
            clearFirstSessionProgressActive(store.id);
          } else if (firstSessionPublishedCount >= 1) {
            markFirstSessionProgressActive(store.id);
          }
          setIsFirstSessionProgressOpen(true);
        }}
        onClose={() => {
          if (
            shouldLogSaltoProducto({
              savedCountInSession: firstSessionSavedCount,
              publishedCount: firstSessionPublishedCount,
            })
          ) {
            void logFunnelStep("salto_producto", store.signupUtm);
          }
          clearFirstSessionProgressActive(store.id);
          clearAllLocalPreviews();
          markWelcomeDone(store.id);
          clearWelcomeQueryParams();
          setIsFirstSessionPhotoOpen(false);
          setWelcomeMode(false);
        }}
      />

      {/* Pantalla "Mira cómo va quedando" (F73-A) */}
      {isFirstSessionProgressOpen && (
        <FirstSessionProgress
          store={store}
          publishedCount={firstSessionPublishedCount}
          targetCount={5}
          localPreviews={localPreviews}
          onAddMore={() => {
            setIsFirstSessionProgressOpen(false);
            if (firstSessionRemainingSlots <= 0) {
              toast.error("Has alcanzado el límite de tu plan");
              clearFirstSessionProgressActive(store.id);
              clearAllLocalPreviews();
              clearWelcomeQueryParams();
              return;
            }
            setIsFirstSessionPhotoOpen(true);
          }}
          onEditLastProduct={() => {
            const target = lastSavedProductRef.current || findLastCreatedProduct(store.products);
            if (!target) return;
            returnToProgressRef.current = true;
            setIsFirstSessionProgressOpen(false);
            setWelcomeMode(false);
            setEditingProduct(target);
            setIsSingleDialogOpen(true);
          }}
          onGoToDashboard={() => {
            clearFirstSessionProgressActive(store.id);
            clearAllLocalPreviews();
            clearWelcomeQueryParams();
            setIsFirstSessionProgressOpen(false);
            navigate({ to: "/admin/dashboard" });
          }}
        />
      )}

      {/* Modal para completar productos incompletos en lista (Fase 1B - Bug B3) */}
      <CompleteProductsDialog
        open={completeProductsOpen}
        onOpenChange={setCompleteProductsOpen}
        incompleteProducts={incompleteProducts}
        onSaveBatch={handleSaveBatch}
      />

      {/* Input oculto para carga masiva por fotos */}
      <input
        type="file"
        multiple
        accept="image/*"
        ref={fileInputRef}
        onChange={handleBulkFileChange}
        className="hidden"
      />

      {/* Dialog Carga Rápida / Upgrade */}
      <Dialog
        open={bulkOpen}
        onOpenChange={(val) => {
          if (!uploadingDrafts) setBulkOpen(val);
        }}
      >
        <DialogContent
          onPointerDownOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
          className="max-w-4xl w-[95vw] md:w-[85vw] max-h-[95dvh] md:max-h-[85dvh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl border-primary/10"
        >
          <DialogHeader className="px-5 pt-5 pb-3 border-b shrink-0">
            <div>
              <DialogTitle className="text-lg md:text-xl font-extrabold text-foreground flex items-center gap-2">
                <span>Carga Masiva por Fotos</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                  {bulkDrafts.length} {bulkDrafts.length === 1 ? "foto" : "fotos"}
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Revisa y edita los detalles de cada producto antes de guardarlos.
              </DialogDescription>
            </div>
          </DialogHeader>

          {bulkResult ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 space-y-4 text-center overflow-y-auto">
              <div
                className={cn(
                  "inline-flex h-14 w-14 items-center justify-center rounded-full border",
                  bulkResult.cancelled || bulkResult.failed.length > 0
                    ? "bg-amber-50 text-amber-600 border-amber-200"
                    : "bg-emerald-50 text-emerald-600 border-emerald-200",
                )}
              >
                {bulkResult.cancelled || bulkResult.failed.length > 0 ? (
                  <AlertCircle className="h-7 w-7" />
                ) : (
                  <Check className="h-7 w-7" />
                )}
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-lg font-bold text-foreground">
                  {bulkResult.succeeded} de {bulkResult.total} fotos subidas
                </h3>
                {bulkResult.cancelled ? (
                  <p className="text-sm text-muted-foreground">
                    Carga cancelada. Se detuvieron las fotos que faltaban.
                    {bulkResult.createdNames.length > 0
                      ? bulkResult.createdNames.length === 1
                        ? ` Ya se creó 1 producto: ${bulkResult.createdNames[0]}.`
                        : ` Ya se crearon ${bulkResult.createdNames.length} productos: ${bulkResult.createdNames.join(", ")}.`
                      : " No se llegó a crear ningún producto."}
                  </p>
                ) : bulkResult.failed.length > 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {bulkResult.failed.length === 1
                      ? "Falló 1 foto"
                      : `Fallaron ${bulkResult.failed.length} fotos`}
                    :{" "}
                    {bulkResult.failed.map((f) => `${f.name} (${f.error})`).join("; ")}.
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {bulkResult.succeeded === 1
                      ? "Tu catálogo ya se actualizó con 1 producto creado."
                      : `Tu catálogo ya se actualizó con los ${bulkResult.succeeded} productos creados.`}
                  </p>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 w-full max-w-sm pt-2">
                {bulkResult.cancelled && bulkDrafts.length > 0 ? (
                  <>
                    <Button
                      className="flex-1 min-h-[44px] text-xs font-bold rounded-xl bg-primary"
                      onClick={() => {
                        setBulkResult(null);
                      }}
                    >
                      {bulkDrafts.length === 1
                        ? "Subir la que falta"
                        : `Subir las ${bulkDrafts.length} que faltan`}
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1 min-h-[44px] text-xs font-bold rounded-xl"
                      onClick={() => {
                        setBulkResult(null);
                        setBulkOpen(false);
                      }}
                    >
                      Ver lista de productos
                    </Button>
                  </>
                ) : (
                  <>
                    {bulkResult.failed.length > 0 ? (
                      <Button
                        className="flex-1 min-h-[44px] text-xs font-bold rounded-xl"
                        onClick={() => {
                          setBulkDrafts((prev) => prev.filter((d) => d.status === "error"));
                          setBulkResult(null);
                        }}
                      >
                        Revisar fallidos ({bulkResult.failed.length})
                      </Button>
                    ) : bulkResult.succeeded > 0 && !bulkResult.cancelled ? (
                      <Button
                        variant="outline"
                        className="flex-1 min-h-[44px] text-xs font-bold rounded-xl"
                        onClick={() => {
                          setBulkResult(null);
                          setBulkOpen(false);
                          setCompleteProductsOpen(true);
                        }}
                      >
                        Completar nombres y precios
                      </Button>
                    ) : null}
                    <Button
                      className="flex-1 min-h-[44px] text-xs font-bold rounded-xl bg-primary"
                      onClick={() => {
                        setBulkResult(null);
                        setBulkOpen(false);
                      }}
                    >
                      Ver lista de productos
                    </Button>
                  </>
                )}
              </div>
            </div>
          ) : uploadingDrafts ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 space-y-6 text-center">
              <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary border border-primary/20 animate-pulse">
                <Loader2 className="h-8 w-8 animate-spin" />
              </div>
              <div className="space-y-2 max-w-md">
                <h3 className="text-lg font-bold text-foreground">Importando tu catálogo...</h3>
                <p className="text-sm text-muted-foreground leading-normal">
                  Optimizando fotos a WebP e ingresando el producto{" "}
                  <strong>{draftsProcessed + 1}</strong> de <strong>{draftsTotal}</strong>
                </p>
              </div>
              {/* Progress bar */}
              <div className="w-full max-w-md bg-zinc-100 dark:bg-zinc-800 rounded-full h-2 overflow-hidden mt-4 shadow-inner">
                <div
                  className="bg-primary h-2 rounded-full transition-all duration-300 shadow"
                  style={{ width: `${(draftsProcessed / draftsTotal) * 100}%` }}
                />
              </div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-semibold">
                No cierres esta ventana hasta terminar la importación
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto md:overflow-hidden p-4 md:p-5 flex flex-col gap-3 min-h-0">
              {/* RF-63.5: Aviso de posible duplicado (< 10 min) */}
              {bulkDuplicateNames.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
                  <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                    <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Posible duplicado:</strong> {bulkDuplicateNames.length}{" "}
                      {bulkDuplicateNames.length === 1 ? "foto ya se subió" : "fotos ya se subieron"}{" "}
                      en los últimos 10 min ({bulkDuplicateNames.slice(0, 3).join(", ")}
                      {bulkDuplicateNames.length > 3 ? "…" : ""}).
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] border-amber-400 text-amber-900 bg-white/80"
                      onClick={() => {
                        const dupSet = new Set(bulkDuplicateKeys);
                        setBulkDrafts((prev) => {
                          const kept = prev.filter((d) => {
                            if (dupSet.has(getBulkFileSignature(d.file))) {
                              URL.revokeObjectURL(d.previewUrl);
                              return false;
                            }
                            return true;
                          });
                          if (kept.length === 0) setBulkOpen(false);
                          else setSelectedDraftId(kept[0].id);
                          return kept;
                        });
                        setBulkDuplicateNames([]);
                        setBulkDuplicateKeys([]);
                      }}
                    >
                      Quitar duplicadas
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-[11px] text-amber-900"
                      onClick={() => {
                        setBulkDuplicateNames([]);
                        setBulkDuplicateKeys([]);
                      }}
                    >
                      Subir igual
                    </Button>
                  </div>
                </div>
              )}
              <div className="flex-1 overflow-y-auto md:overflow-hidden flex flex-col md:flex-row gap-4 md:gap-5 min-h-0">
              {/* Left Column: Progress Grid (Desktop only) */}
              <div className="hidden md:flex md:flex-col flex-1 min-h-0">
                <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
                  Fotos Seleccionadas
                </h4>
                <div className="flex-1 overflow-y-auto border rounded-xl bg-zinc-50/50 dark:bg-zinc-900/50 p-3 max-h-[35vh] md:max-h-full">
                  {bulkDrafts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center py-6 text-muted-foreground">
                      <ImageIcon className="h-8 w-8 stroke-1 mb-2" />
                      <p className="text-xs">No hay fotos seleccionadas</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                      {bulkDrafts.map((draft, idx) => {
                        const isSelected = draft.id === selectedDraftId;
                        const isPending = !draft.name.trim();
                        const isDuplicate = bulkDuplicateKeys.includes(
                          getBulkFileSignature(draft.file),
                        );

                        return (
                          <div
                            key={draft.id}
                            className={cn(
                              "group relative aspect-square rounded-xl overflow-hidden border-2 cursor-pointer transition-all active:scale-95 shadow-sm",
                              isDuplicate
                                ? isSelected
                                  ? "border-amber-500 ring-2 ring-primary ring-offset-2 dark:ring-offset-zinc-950"
                                  : "border-amber-500 bg-amber-50/20"
                                : isSelected
                                  ? "ring-2 ring-primary border-primary ring-offset-2 dark:ring-offset-zinc-950"
                                  : isPending
                                    ? "border-amber-400/80 bg-amber-50/30"
                                    : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400",
                            )}
                            onClick={() => setSelectedDraftId(draft.id)}
                          >
                            <img
                              src={draft.previewUrl}
                              alt={draft.name}
                              className="h-full w-full object-cover select-none"
                            />

                            {/* Number indicator */}
                            <span className="absolute top-1 left-1 bg-black/60 text-white text-[9px] px-1.5 py-0.5 rounded-md font-bold backdrop-blur-sm">
                              #{idx + 1}
                            </span>

                            {/* RF-63.5: Etiqueta Ya subida en 1 línea abajo a la izquierda */}
                            {isDuplicate && (
                              <span className="absolute bottom-1 left-1 whitespace-nowrap bg-amber-500 text-white text-[10px] leading-none px-1 py-0.5 rounded font-extrabold shadow-xs">
                                Ya subida
                              </span>
                            )}

                            {/* Variations badge */}
                            {draft.variations && draft.variations.length > 0 && (
                              <span className="absolute top-1 left-1 bg-primary text-white text-[8px] px-1.5 py-0.2 rounded-md font-bold shadow-xs">
                                {draft.variations.length} {draft.variations.length === 1 ? "opc" : "opcs"}
                              </span>
                            )}

                            {/* Status overlays */}
                            {draft.status === "processing" && (
                              <div className="absolute inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center">
                                <Loader2 className="h-5 w-5 text-white animate-spin" />
                              </div>
                            )}

                            {draft.status === "success" && (
                              <div className="absolute inset-0 bg-emerald-500/20 backdrop-blur-sm flex items-center justify-center">
                                <span className="bg-emerald-500 text-white rounded-full p-1 shadow-md">
                                  <Check className="h-3 w-3 stroke-[3]" />
                                </span>
                              </div>
                            )}

                            {draft.status === "error" && (
                              <div className="absolute inset-0 bg-red-500/20 backdrop-blur-sm flex items-center justify-center">
                                <span
                                  className="bg-red-500 text-white rounded-full p-1 shadow-md"
                                  title={draft.errorMessage}
                                >
                                  <AlertCircle className="h-3 w-3 stroke-[3]" />
                                </span>
                              </div>
                            )}

                            {/* Delete floating button */}
                            {draft.status === "pending" && (
                              <button
                                type="button"
                                className="absolute top-1 right-1 h-5 w-5 rounded-full bg-black/60 hover:bg-red-600 text-white flex items-center justify-center backdrop-blur-sm transition-colors border border-white/10"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeDraft(draft.id);
                                }}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Left Column: Progress Slider (Mobile only) */}
              <div className="block md:hidden shrink-0">
                <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
                  Fotos Seleccionadas
                </h4>
                <div className="flex overflow-x-auto gap-3 py-2 px-1 border rounded-xl bg-zinc-50/50 dark:bg-zinc-900/50 scrollbar-none">
                  {bulkDrafts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center w-full py-4 text-muted-foreground text-center">
                      <p className="text-xs">No hay fotos seleccionadas</p>
                    </div>
                  ) : (
                    bulkDrafts.map((draft, idx) => {
                      const isSelected = draft.id === selectedDraftId;
                      const isPending = !draft.name.trim();
                      const isDuplicate = bulkDuplicateKeys.includes(
                        getBulkFileSignature(draft.file),
                      );

                      return (
                        <div
                          key={draft.id}
                          className={cn(
                            "relative w-16 h-16 shrink-0 aspect-square rounded-xl overflow-hidden border-2 cursor-pointer transition-all active:scale-95 shadow-sm",
                            isDuplicate
                              ? isSelected
                                ? "border-amber-500 ring-2 ring-primary ring-offset-2 dark:ring-offset-zinc-950"
                                : "border-amber-500 bg-amber-50/20"
                              : isSelected
                                ? "ring-2 ring-primary border-primary ring-offset-2 dark:ring-offset-zinc-950"
                                : isPending
                                  ? "border-amber-400/80 bg-amber-50/30"
                                  : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400",
                          )}
                          onClick={() => setSelectedDraftId(draft.id)}
                        >
                          <img
                            src={draft.previewUrl}
                            alt={draft.name}
                            className="h-full w-full object-cover select-none"
                          />

                          <span className="absolute top-0.5 left-0.5 bg-black/60 text-white text-[8px] px-1 py-0.2 rounded font-bold backdrop-blur-sm">
                            #{idx + 1}
                          </span>

                          {isDuplicate && (
                            <span className="absolute bottom-0.5 left-0.5 whitespace-nowrap bg-amber-500 text-white text-[10px] leading-none px-1 py-0.5 rounded font-extrabold shadow-xs">
                              Ya subida
                            </span>
                          )}

                          {draft.variations && draft.variations.length > 0 && (
                            <span className="absolute top-0.5 left-0.5 bg-primary text-white text-[7px] px-1 py-0.2 rounded font-bold">
                              +{draft.variations.length}
                            </span>
                          )}

                          {draft.status === "processing" && (
                            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center">
                              <Loader2 className="h-4 w-4 text-white animate-spin" />
                            </div>
                          )}

                          {draft.status === "success" && (
                            <div className="absolute inset-0 bg-emerald-500/20 backdrop-blur-sm flex items-center justify-center">
                              <span className="bg-emerald-500 text-white rounded-full p-0.5 shadow-md">
                                <Check className="h-2 w-2 stroke-[3]" />
                              </span>
                            </div>
                          )}

                          {draft.status === "error" && (
                            <div className="absolute inset-0 bg-red-500/20 backdrop-blur-sm flex items-center justify-center">
                              <span
                                className="bg-red-500 text-white rounded-full p-0.5 shadow-md"
                                title={draft.errorMessage}
                              >
                                <AlertCircle className="h-2 w-2 stroke-[3]" />
                              </span>
                            </div>
                          )}

                          {draft.status === "pending" && (
                            <button
                              type="button"
                              className="absolute top-0.5 right-0.5 h-4.5 w-4.5 rounded-full bg-black/65 hover:bg-red-600 text-white flex items-center justify-center backdrop-blur-sm transition-colors border border-white/10"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeDraft(draft.id);
                              }}
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Bottom Sheet / Detail Editor */}
              <div className="w-full md:w-[350px] flex flex-col border-t-0 md:border-l border-zinc-100 dark:border-zinc-800 pt-1 md:pt-0 md:pl-5 shrink-0 min-h-0">
                <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2 hidden md:block">
                  Detalle de Producto
                </h4>
                {activeDraft ? (
                  <div className="flex-1 flex flex-col justify-between min-h-0 space-y-3 md:space-y-4">
                    <div className="space-y-2.5 md:space-y-3 flex-1 overflow-y-auto pr-1">
                      {/* Active Draft Miniature Card (Desktop only) */}
                      <div className="hidden md:flex items-center gap-3 bg-zinc-100/55 dark:bg-zinc-900/60 p-2.5 rounded-xl border border-zinc-200/50 dark:border-zinc-800/50">
                        <img
                          src={activeDraft.previewUrl}
                          alt="preview"
                          className="h-12 w-12 rounded-lg object-cover border dark:border-zinc-800"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-foreground truncate">
                            {activeDraft.name || "Sin Nombre"}
                          </p>
                          <p className="text-[10px] text-muted-foreground font-mono truncate">
                            {activeDraft.file.name}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg cursor-pointer shrink-0"
                          onClick={() => removeDraft(activeDraft.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      {/* Inputs */}
                      <div className="space-y-2.5 md:space-y-3">
                        <div>
                          <Label className="text-xs">Nombre del Producto</Label>
                          <Input
                            value={activeDraft.name}
                            onChange={(e) => updateActiveDraft({ name: e.target.value })}
                            placeholder="Ej. Casaca Impermeable"
                            className="h-9 mt-1 text-sm rounded-lg"
                            ref={(el) => {
                              if (el) {
                                const handleNativeKeyDown = (e: KeyboardEvent) => {
                                  if (e.key === " ") e.stopPropagation();
                                };
                                if ((el as any)._keydownHandler) {
                                  el.removeEventListener("keydown", (el as any)._keydownHandler);
                                }
                                el.addEventListener("keydown", handleNativeKeyDown);
                                (el as any)._keydownHandler = handleNativeKeyDown;
                              }
                            }}
                          />
                        </div>

                        <div>
                          <Label className="text-xs flex items-center justify-between">
                            <span>Precio (S/)</span>
                            <span className="text-[10px] text-muted-foreground font-normal">
                              Opcional (A consultar)
                            </span>
                          </Label>
                          <PriceField
                            compact
                            value={activeDraft.price}
                            onValueChange={(raw) => updateActiveDraft({ price: raw })}
                            placeholder="Dejar vacío para consultar"
                            className="pl-7 h-10 mt-1 text-base rounded-lg"
                          />
                        </div>

                        <div>
                          <Label className="text-xs">Categoría</Label>
                          <div className="mt-1">
                            <CategorySelect
                              value={activeDraft.categoryId}
                              categories={store.categories}
                              onChange={(v) => updateActiveDraft({ categoryId: v })}
                              onCreateCategory={handleCreateCategory}
                              storeModel={store.model}
                            />
                          </div>
                        </div>

                        <div>
                          <Label className="text-xs">Descripción (opcional)</Label>
                          <Textarea
                            rows={2}
                            value={activeDraft.description}
                            onChange={(e) => updateActiveDraft({ description: e.target.value })}
                            placeholder="Ej. Tallas S, M, L. Material algodón..."
                            className="mt-1 text-xs rounded-lg resize-none"
                            ref={(el) => {
                              if (el) {
                                const handleNativeKeyDown = (e: KeyboardEvent) => {
                                  if (e.key === " " || e.key === "Enter") {
                                    e.stopPropagation();
                                  }
                                };
                                if ((el as any)._keydownHandler) {
                                  el.removeEventListener("keydown", (el as any)._keydownHandler);
                                }
                                el.addEventListener("keydown", handleNativeKeyDown);
                                (el as any)._keydownHandler = handleNativeKeyDown;
                              }
                            }}
                          />
                        </div>

                        {/* ── Variaciones del Producto en Carga Masiva ── */}
                        <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                          <div className="flex items-center justify-between">
                            <div>
                              <Label className="text-xs font-semibold flex items-center gap-1.5">
                                <Layers className="h-3.5 w-3.5 text-primary" /> Opciones / Variaciones
                              </Label>
                              <p className="text-[10px] text-muted-foreground">
                                Colores o tallas con foto y precio opcional.
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-6.5 text-[11px] font-semibold rounded-md gap-1 border-dashed hover:border-primary hover:text-primary cursor-pointer px-2"
                              onClick={handleAddBulkVariation}
                            >
                              <Plus className="h-3 w-3" /> Opción
                            </Button>
                          </div>

                          {activeDraft.variations && activeDraft.variations.length > 0 && (
                            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                              {activeDraft.variations.map((v, vIdx) => (
                                <div
                                  key={v.id || vIdx}
                                  className="flex items-center gap-1.5 p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30"
                                >
                                  {/* Subir foto de variante */}
                                  <div className="relative shrink-0">
                                    {v.image ? (
                                      <div className="relative group w-11 h-11 [@media(hover:hover)]:w-7 [@media(hover:hover)]:h-7 flex items-center justify-center">
                                        <div className="w-7 h-7 rounded-md overflow-hidden border border-zinc-300 dark:border-zinc-700 bg-white pointer-events-none">
                                          <img src={v.image} alt={v.name} className="w-full h-full object-cover" />
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveBulkVarImage(vIdx)}
                                          aria-label={
                                            v.name?.trim()
                                              ? `Quitar foto de la variante ${v.name.trim()}`
                                              : "Quitar foto de la variante"
                                          }
                                          data-testid={`remove-bulk-var-image-${vIdx}`}
                                          className="absolute inset-0 w-11 h-11 min-w-[44px] min-h-[44px] [@media(hover:hover)]:w-7 [@media(hover:hover)]:h-7 [@media(hover:hover)]:min-w-0 [@media(hover:hover)]:min-h-0 rounded-md flex items-center justify-center transition-opacity cursor-pointer bg-transparent opacity-100 [@media(hover:hover)]:bg-black/60 [@media(hover:hover)]:text-white [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                          title="Quitar foto"
                                        >
                                          <Trash2 className="hidden [@media(hover:hover)]:block h-3 w-3" aria-hidden="true" />
                                          <span
                                            aria-hidden="true"
                                            className="[@media(hover:hover)]:hidden absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-zinc-900/90 text-white shadow-sm flex items-center justify-center border border-white/80"
                                          >
                                            <Trash2 className="h-2.5 w-2.5" />
                                          </span>
                                        </button>
                                      </div>
                                    ) : (
                                      <label
                                        className="w-7 h-7 rounded-md border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-primary hover:bg-primary/5 flex items-center justify-center cursor-pointer text-muted-foreground hover:text-primary transition-colors"
                                        title="Subir foto de esta variante"
                                      >
                                        <Camera className="h-3 w-3" />
                                        <input
                                          type="file"
                                          accept="image/*"
                                          className="hidden"
                                          onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) handleUploadBulkVarImage(vIdx, file);
                                          }}
                                        />
                                      </label>
                                    )}
                                  </div>

                                  {/* Nombre de la variante */}
                                  <div className="flex-1 min-w-[80px]">
                                    <Input
                                      placeholder="Ej. Rojo, Talla M..."
                                      value={v.name}
                                      onChange={(e) => handleBulkVarChange(vIdx, "name", e.target.value)}
                                      className="h-7 text-xs rounded-md"
                                      onKeyDown={(e) => {
                                        if (e.key === " " || e.key === "Enter") e.stopPropagation();
                                      }}
                                    />
                                  </div>

                                  {/* Precio opcional de la variante */}
                                  <div className="w-24 shrink-0">
                                    <PriceField
                                      compact
                                      placeholder="Precio"
                                      value={
                                        typeof (v as any).priceText === "string"
                                          ? (v as any).priceText
                                          : v.price !== null && v.price !== undefined
                                            ? v.price.toString()
                                            : ""
                                      }
                                      onValueChange={(raw) => {
                                        const parsed = parsePriceInput(raw);
                                        const updatedVars = (activeDraft.variations || []).map((item, idx) =>
                                          idx === vIdx
                                            ? {
                                                ...item,
                                                price: parsed.ok ? parsed.value : item.price,
                                                priceText: raw,
                                              }
                                            : item,
                                        );
                                        updateActiveDraft({ variations: updatedVars });
                                      }}
                                      prefixClassName="left-1.5 text-[9px] text-muted-foreground/60"
                                      className="pl-5 h-8 text-base rounded-md"
                                    />
                                  </div>

                                  {/* Eliminar variante */}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleRemoveBulkVariation(vIdx)}
                                    className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
                                    title="Eliminar opción"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Navigation Buttons */}
                    <div className="flex gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 text-xs gap-1.5 h-8.5 rounded-lg cursor-pointer"
                        disabled={bulkDrafts.findIndex((d) => d.id === selectedDraftId) === 0}
                        onClick={() => {
                          const idx = bulkDrafts.findIndex((d) => d.id === selectedDraftId);
                          if (idx > 0) setSelectedDraftId(bulkDrafts[idx - 1].id);
                        }}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" /> Anterior
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 text-xs gap-1.5 h-8.5 rounded-lg cursor-pointer"
                        disabled={
                          bulkDrafts.findIndex((d) => d.id === selectedDraftId) ===
                          bulkDrafts.length - 1
                        }
                        onClick={() => {
                          const idx = bulkDrafts.findIndex((d) => d.id === selectedDraftId);
                          if (idx !== -1 && idx < bulkDrafts.length - 1)
                            setSelectedDraftId(bulkDrafts[idx + 1].id);
                        }}
                      >
                        Siguiente <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 border border-dashed rounded-2xl bg-zinc-50/20">
                    <ImageIcon className="h-8 w-8 text-muted-foreground stroke-1 mb-2 animate-bounce" />
                    <p className="text-xs text-muted-foreground">
                      Selecciona una imagen de la grilla para configurar sus detalles.
                    </p>
                  </div>
                )}
              </div>
              </div>
            </div>
          )}

          {bulkConsultConfirmCount !== null && (
            <div
              data-testid="bulk-consult-confirm-box"
              className="mx-5 mb-3 p-3.5 rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <p className="text-sm font-semibold text-foreground">
                {bulkConsultConfirmCount}{" "}
                {bulkConsultConfirmCount === 1
                  ? "producto se verá como 'A consultar'"
                  : "productos se verán como 'A consultar'"}
              </p>
              <div className="flex gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] rounded-xl text-sm font-semibold cursor-pointer"
                  onClick={() => setBulkConsultConfirmCount(null)}
                >
                  Revisar
                </Button>
                <Button
                  type="button"
                  className="min-h-[44px] rounded-xl text-sm font-bold bg-primary text-white cursor-pointer"
                  onClick={() => {
                    setBulkConsultConfirmCount(null);
                    void handleStartImport();
                  }}
                >
                  Guardar igual
                </Button>
              </div>
            </div>
          )}

          {!bulkResult && (
          <DialogFooter className="px-5 py-4 border-t shrink-0 flex flex-row gap-2 sm:justify-end bg-zinc-50 dark:bg-zinc-950/20">
            <Button
              variant="outline"
              className="flex-1 sm:flex-none min-h-[44px] text-xs rounded-xl cursor-pointer"
              disabled={bulkCancelling}
              onClick={() => {
                if (uploadingDrafts) {
                  bulkCancelRef.current = true;
                  setBulkCancelling(true);
                  return;
                }
                showConfirm({
                  title: "Cancelar Carga Masiva",
                  description:
                    "¿Estás seguro de que deseas cancelar? Se descartarán todas las fotos y configuraciones de este borrador.",
                  actionText: "Sí, cancelar",
                  cancelText: "Volver a editar",
                  onAction: () => {
                    bulkDrafts.forEach((d) => URL.revokeObjectURL(d.previewUrl));
                    setBulkDrafts([]);
                    setSelectedDraftId(null);
                    setBulkConsultConfirmCount(null);
                    setBulkDuplicateNames([]);
                    setBulkDuplicateKeys([]);
                    setBulkOpen(false);
                  },
                });
              }}
            >
              {bulkCancelling ? "Cancelando..." : "Cancelar"}
            </Button>
            <Button
              className="flex-1 sm:flex-none min-h-[44px] text-xs font-bold gap-1.5 rounded-xl cursor-pointer bg-primary"
              disabled={bulkDrafts.length === 0 || uploadingDrafts}
              onClick={() => {
                const withoutPrice = countBulkWithoutPrice(bulkDrafts);
                if (withoutPrice > 0) {
                  setBulkConsultConfirmCount(withoutPrice);
                  return;
                }
                void handleStartImport();
              }}
            >
              {uploadingDrafts ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Subiendo...
                </>
              ) : (
                <>Confirmar Importación ({bulkDrafts.length})</>
              )}
            </Button>
          </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* Diálogo de Confirmación Reutilizable (AlertDialog) */}
      <AlertDialog
        open={!!confirmConfig?.open}
        onOpenChange={(val) => {
          if (!val) setConfirmConfig((prev) => (prev ? { ...prev, open: false } : null));
        }}
      >
        <AlertDialogContent className="max-w-[400px] w-[90vw] rounded-2xl border-none shadow-2xl bg-background p-6 text-slate-900 dark:text-zinc-50">
          <AlertDialogHeader className="gap-1.5">
            <AlertDialogTitle className="text-base font-bold text-foreground">
              {confirmConfig?.title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              {confirmConfig?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex flex-row gap-2 mt-4 sm:justify-end">
            <AlertDialogCancel
              className="flex-1 sm:flex-none text-xs h-9 rounded-xl border border-slate-200 dark:border-slate-800 font-semibold cursor-pointer"
              onClick={() => {
                confirmConfig?.onCancel?.();
                setConfirmConfig(null);
              }}
            >
              {confirmConfig?.cancelText || "Cancelar"}
            </AlertDialogCancel>
            <AlertDialogAction
              className="flex-1 sm:flex-none text-xs h-9 rounded-xl font-bold bg-primary hover:opacity-90 text-white cursor-pointer"
              onClick={() => {
                confirmConfig?.onAction();
                setConfirmConfig(null);
              }}
            >
              {confirmConfig?.actionText || "Aceptar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* F46: Modal de Generación de Imágenes para Estados e Historias */}
      {sharingProduct && (
        <React.Suspense fallback={null}>
          <ShareImageDialog
            open={sharingProduct !== null}
            onOpenChange={(open) => {
              if (!open) setSharingProduct(null);
            }}
            product={sharingProduct}
            store={store}
            source="productos"
          />
        </React.Suspense>
      )}
    </div>
  );
}
