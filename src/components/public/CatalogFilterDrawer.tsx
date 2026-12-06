import React from "react";
import { Flame, X } from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerClose,
  DrawerDescription,
} from "@/components/ui/drawer";
import type { Category } from "@/lib/types";

export interface CatalogFilterDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  themeVars: React.CSSProperties;
  cardRounded: string;
  headerStyle: string;
  categories: Category[];
  activeCat: string;
  setActiveCat: (cat: string) => void;
  parseCategoryName: (name: string, icon?: string) => { label: string };
  hasPriceFilter: boolean;
  hasActivePriceFilter: boolean;
  onResetPriceFilter: () => void;
  priceFilterSlot?: React.ReactNode;
  drawerCount: number;
  showCategoryFilter?: boolean;
}

export default function CatalogFilterDrawer({
  open,
  onOpenChange,
  themeVars,
  cardRounded,
  headerStyle,
  categories,
  activeCat,
  setActiveCat,
  parseCategoryName,
  hasPriceFilter,
  hasActivePriceFilter,
  onResetPriceFilter,
  priceFilterSlot,
  drawerCount,
  showCategoryFilter = true,
}: CatalogFilterDrawerProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        className="max-h-[90vh] focus:outline-none"
        style={
          {
            backgroundColor: "var(--background)",
            color: "var(--foreground)",
            ...themeVars,
          } as React.CSSProperties
        }
      >
        <DrawerHeader
          className="text-left border-b pb-4"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center justify-between">
            <DrawerTitle
              className="text-base font-black uppercase tracking-wide"
              style={{ color: "var(--foreground)" }}
            >
              Filtros
            </DrawerTitle>
            <DrawerClose asChild>
              <button
                aria-label="Cerrar filtros"
                className="h-11 w-11 flex items-center justify-center rounded-full hover:bg-muted transition"
                style={{ color: "var(--muted-foreground)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </DrawerClose>
          </div>
          <DrawerDescription
            className="text-xs mt-1"
            style={{ color: "var(--muted-foreground)" }}
          >
            Filtra los productos por categoría{hasPriceFilter ? " y precio" : ""}
          </DrawerDescription>
        </DrawerHeader>

        <div className="overflow-y-auto flex-1 px-4 py-5 space-y-6">
          {/* ── Categorías ── */}
          {showCategoryFilter && (
          <div className="space-y-3">
            <p
              className="text-xs font-black uppercase tracking-widest"
              style={{ color: "var(--muted-foreground)" }}
            >
              Categorías
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setActiveCat("all")}
                className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-3 text-sm font-semibold border transition"
                style={{
                  borderRadius: cardRounded,
                  backgroundColor: activeCat === "all" ? "var(--primary)" : "var(--secondary)",
                  color: activeCat === "all" ? "var(--primary-foreground)" : "var(--foreground)",
                  borderColor: activeCat === "all" ? "var(--primary)" : "var(--border)",
                }}
              >
                Todos
              </button>

              <button
                onClick={() => setActiveCat("sale")}
                className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-3 text-sm font-semibold border transition"
                style={{
                  borderRadius: cardRounded,
                  backgroundColor: activeCat === "sale" ? "var(--primary)" : "var(--secondary)",
                  color: activeCat === "sale" ? "var(--primary-foreground)" : "var(--foreground)",
                  borderColor: activeCat === "sale" ? "var(--primary)" : "var(--border)",
                }}
              >
                <Flame className="h-3.5 w-3.5 text-red-500" />
                Ofertas
              </button>

              {categories.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setActiveCat(c.id)}
                  className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-3 text-sm font-semibold border transition"
                  style={{
                    borderRadius: cardRounded,
                    backgroundColor: activeCat === c.id ? "var(--primary)" : "var(--secondary)",
                    color: activeCat === c.id ? "var(--primary-foreground)" : "var(--foreground)",
                    borderColor: activeCat === c.id ? "var(--primary)" : "var(--border)",
                  }}
                >
                  {parseCategoryName(c.name, c.icon).label}
                </button>
              ))}
            </div>
          </div>
          )}

          {/* ── Precio ── */}
          {hasPriceFilter && priceFilterSlot && (
            <div className="space-y-3">
              <p
                className="text-xs font-black uppercase tracking-widest"
                style={{ color: "var(--muted-foreground)" }}
              >
                Precio
              </p>
              {priceFilterSlot}
            </div>
          )}
        </div>

        {/* ── Footer actions ── */}
        <div
          className="px-4 pt-3 pb-6 space-y-2 border-t shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          {(activeCat !== "all" || hasActivePriceFilter) && (
            <button
              onClick={() => {
                setActiveCat("all");
                onResetPriceFilter();
              }}
              className="w-full h-11 text-sm font-semibold border rounded-full transition hover:bg-muted"
              style={{ borderColor: "var(--border)", color: "var(--muted-foreground)" }}
            >
              Restablecer filtros
            </button>
          )}
          <DrawerClose asChild>
            <button
              className="w-full h-12 font-bold text-sm transition hover:opacity-90 flex items-center justify-center gap-2"
              style={{
                backgroundColor: "var(--primary)",
                color: "var(--primary-foreground)",
                borderRadius: cardRounded,
                ...(headerStyle === "minimal"
                  ? {
                      letterSpacing: "0.15em",
                      textTransform: "uppercase" as const,
                      fontSize: "11px",
                    }
                  : {}),
              }}
            >
              {`Ver ${drawerCount} ${drawerCount === 1 ? "producto" : "productos"}`}
            </button>
          </DrawerClose>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
