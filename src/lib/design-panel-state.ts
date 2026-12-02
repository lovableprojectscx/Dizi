/**
 * @file design-panel-state.ts
 * @description Helpers puros para el estado del panel `/admin/diseno` (F60 Paso 1):
 * - Extracción de snapshot canónico de los campos editables de diseño desde `Store`.
 * - Detección determinista de cambios sin guardar (`isDesignStateDirty`).
 */

import { resolveStructureId } from "./design-catalog";
import { resolveProfileTags, type ProfileTagItem } from "./profile-tags";
import type { Store } from "./types";

export interface DesignFormSnapshot {
  selectedStructure: string;
  brandColor: string;
  bgColor: string;
  textColor: string;
  cardBg: string;
  accentColor: string;
  borderRadius: string;
  imgShape: "square" | "rounded" | "circle";
  isDark: boolean;
  typography: "sans" | "serif" | "rounded" | "modern";
  cardStyle: "standard" | "flat" | "shadow" | "curved";
  bannerImage: string;
  bannerTitle: string;
  bannerTagline: string;
  bannerBottomTag: string;
  bannerStyle: "direct" | "framed" | "curved";
  promoBarEnabled: boolean;
  promoBarText: string;
  promoBarActionType: "none" | "product" | "category" | "url" | "coupon" | "cart";
  promoBarActionValue: string;
  promoBarBgColor: string;
  promoBarTextColor: string;
  promoBarIsMarquee: boolean;
  showFeatured: boolean;
  showDiscountPct: boolean;
  wholesaleEnabled: boolean;
  photoFormat: "square" | "portrait" | "contain" | null;
  profileTags: ProfileTagItem[];
}

export function extractDesignFormSnapshot(store: Store): DesignFormSnapshot {
  const s = store as any;
  return {
    selectedStructure: resolveStructureId(store.model, store.niche),
    brandColor: store.brandColor || "#4f46e5",
    bgColor: s.bgColor || "#ffffff",
    textColor: store.textColor || "#1e293b",
    cardBg: s.cardBg || "#f8fafc",
    accentColor: s.accentColor || "#e0e7ff",
    borderRadius: s.borderRadius || "12px",
    imgShape: s.imgShape || "rounded",
    isDark: Boolean(s.isDark),
    typography: store.catalogTypography || "sans",
    cardStyle: store.cardStyle || "standard",
    bannerImage: s.bannerImage || "",
    bannerTitle: s.bannerTitle || "",
    bannerTagline: store.bannerTagline || "",
    bannerBottomTag: store.bannerBottomTag || "",
    bannerStyle: s.bannerStyle || "framed",
    promoBarEnabled: Boolean(store.promoBarEnabled),
    promoBarText: store.promoBarText || "",
    promoBarActionType: store.promoBarActionType || "none",
    promoBarActionValue: store.promoBarActionValue || "",
    promoBarBgColor: store.promoBarBgColor || "",
    promoBarTextColor: store.promoBarTextColor || "",
    promoBarIsMarquee: Boolean(store.promoBarIsMarquee),
    showFeatured: store.showFeatured !== false,
    showDiscountPct: store.showDiscountPct ?? false,
    wholesaleEnabled: store.wholesaleEnabled ?? false,
    photoFormat: store.photoFormat ?? s.photo_format ?? null,
    profileTags: resolveProfileTags(store.profileTags ?? store.profile_tags),
  };
}

export function serializeDesignSnapshot(snapshot: DesignFormSnapshot): string {
  return JSON.stringify({
    ...snapshot,
    profileTags: resolveProfileTags(snapshot.profileTags),
  });
}

export function isDesignStateDirty(
  current: DesignFormSnapshot,
  baseline: DesignFormSnapshot | null,
): boolean {
  if (!baseline) return false;
  return serializeDesignSnapshot(current) !== serializeDesignSnapshot(baseline);
}
