/**
 * @file link-bio-panel-state.ts
 * @description Helpers puros para el editor `/admin/link-bio` (F67 Parte 1 · PR 2):
 * - Snapshot canónico de los campos editables para detección real de `isDirty` y resincronización SWR.
 * - Cálculo determinista del motivo que bloquea el guardado y el campo destino al cual desplazarse.
 * - Detección de plataforma y etiquetas en español cotidiano (sin tecnicismos).
 * - Formateo seguro de enlaces de redes sociales y URL pública del Bio-Link.
 */

import { getBioLinksLimit, getEffectivePlan, type QuickLink, type Store } from "./types";

export interface LinkBioFormSnapshot {
  bioDescription: string;
  bioLinksEnabled: boolean;
  customLinks: QuickLink[];
  locationAddress: string;
  locationLat: number | null;
  locationLng: number | null;
  showMap: boolean;
  bioLogo: string;
  bioBanner: string;
  bioTheme: string;
  bioTypography: "sans" | "serif" | "rounded" | "modern";
  showCatalogButton: boolean;
  bioButtonStyle: string;
  bioButtonColor: string;
  bioButtonTextColor: string;
  bioBgImage: string;
  bioBgColor: string;
}

function normalizeQuickLinks(links: QuickLink[] | undefined | null): QuickLink[] {
  if (!Array.isArray(links)) return [];
  return links.map((link) => ({
    label: link.label || "",
    url: link.url || "",
    bgColor: link.bgColor || undefined,
    textColor: link.textColor || undefined,
    thumbnailUrl: link.thumbnailUrl || undefined,
    iconName: link.iconName || undefined,
  }));
}

export function extractLinkBioFormSnapshot(store: Store): LinkBioFormSnapshot {
  const typography = (store.bioTypography || "sans") as "sans" | "serif" | "rounded" | "modern";
  return {
    bioDescription: store.bioDescription || "",
    bioLinksEnabled: store.bioLinksEnabled ?? false,
    customLinks: normalizeQuickLinks(store.quickLinks),
    locationAddress: store.locationAddress || "",
    locationLat: store.locationLat ?? null,
    locationLng: store.locationLng ?? null,
    showMap: store.showMap ?? true,
    bioLogo: store.bioLogo || "",
    bioBanner: store.bioBanner || "",
    bioTheme: store.bioTheme || "default",
    bioTypography: typography,
    showCatalogButton: store.bioShowCatalogButton ?? typography === "serif",
    bioButtonStyle: store.bioButtonStyle || "pill-solid",
    bioButtonColor: store.bioButtonColor || "",
    bioButtonTextColor: store.bioButtonTextColor || "",
    bioBgImage: store.bioBgImage || "",
    bioBgColor: store.bioBgColor || "#0f172a",
  };
}

export function serializeLinkBioSnapshot(snapshot: LinkBioFormSnapshot): string {
  return JSON.stringify({
    ...snapshot,
    bioDescription: snapshot.bioDescription.trim(),
    locationAddress: snapshot.locationAddress.trim(),
    customLinks: snapshot.customLinks.map((l) => ({
      label: l.label.trim(),
      url: l.url.trim(),
      bgColor: l.bgColor || "",
      textColor: l.textColor || "",
      thumbnailUrl: l.thumbnailUrl || "",
      iconName: l.iconName || "",
    })),
  });
}

export function isLinkBioStateDirty(
  current: LinkBioFormSnapshot,
  baseline: LinkBioFormSnapshot | null,
): boolean {
  if (!baseline) return false;
  return serializeLinkBioSnapshot(current) !== serializeLinkBioSnapshot(baseline);
}

export interface LinkBioBlockingIssue {
  fieldId: string;
  message: string;
  tab?: "contenido" | "apariencia" | "ubicacion";
}

export interface LinkBioBlockingInput {
  customLinks: QuickLink[];
  store: Pick<Store, "plan" | "planExpiresAt" | "subscriptionStatus" | "createdAt"> | null;
}

/**
 * Devuelve el primer problema que impide guardar el Link en Bio
 * (p. ej. un enlace existente con título o dirección vacía, o exceso sobre el límite del plan).
 */
export function getLinkBioBlockingIssue(input: LinkBioBlockingInput): LinkBioBlockingIssue | null {
  for (let i = 0; i < input.customLinks.length; i++) {
    const link = input.customLinks[i];
    if (!link.label.trim()) {
      return {
        fieldId: `link-bio-item-${i}`,
        message: `Escribe un título para el enlace #${i + 1}`,
        tab: "contenido",
      };
    }
    if (!link.url.trim()) {
      return {
        fieldId: `link-bio-item-${i}`,
        message: `Escribe la dirección del enlace #${i + 1}`,
        tab: "contenido",
      };
    }
  }

  if (input.store && getEffectivePlan(input.store as Store) === "semilla") {
    const limit = getBioLinksLimit(input.store as Store);
    if (input.customLinks.length > limit) {
      return {
        fieldId: "link-bio-links-section",
        message: `Tu plan actual permite hasta ${limit} enlaces`,
        tab: "contenido",
      };
    }
  }

  return null;
}

export function formatLinkBioUrl(origin: string, slug: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "") || "https://dizi.idenza.site";
  return `${cleanOrigin}/bio/${slug}`;
}

export function formatBioSocialUrl(
  value: string,
  platform: "instagram" | "facebook" | "tiktok" | "linkedin",
): string {
  let clean = value.trim();
  if (!clean) return "";
  clean = clean.replace(/\/+$/, "");
  if (/^https?:\/\//i.test(clean)) {
    return clean;
  }
  const domains = {
    instagram: "instagram.com",
    facebook: "facebook.com",
    tiktok: "tiktok.com",
    linkedin: "linkedin.com",
  };
  const domain = domains[platform];
  if (clean.toLowerCase().includes(domain)) {
    return "https://" + clean.replace(/^(https?:\/\/)?(www\.)?/i, "");
  }
  const username = clean.replace(/^@/, "");
  if (platform === "instagram") return `https://instagram.com/${username}`;
  if (platform === "facebook") return `https://facebook.com/${username}`;
  if (platform === "tiktok") return `https://tiktok.com/@${username}`;
  if (platform === "linkedin") return `https://linkedin.com/in/${username}`;
  return clean;
}

export function formatNewBioLinkUrl(label: string, rawUrl: string): string {
  const formattedUrl = rawUrl.trim();
  if (!formattedUrl) return "";
  if (formattedUrl.startsWith("http://") || formattedUrl.startsWith("https://")) {
    return formattedUrl;
  }
  const urlLower = formattedUrl.toLowerCase();
  const labelLower = label.toLowerCase();
  if (urlLower.includes("instagram.com") || labelLower.includes("instagram")) {
    return formatBioSocialUrl(formattedUrl, "instagram");
  }
  if (urlLower.includes("facebook.com") || labelLower.includes("facebook")) {
    return formatBioSocialUrl(formattedUrl, "facebook");
  }
  if (urlLower.includes("tiktok.com") || labelLower.includes("tiktok")) {
    return formatBioSocialUrl(formattedUrl, "tiktok");
  }
  if (urlLower.includes("linkedin.com") || labelLower.includes("linkedin")) {
    return formatBioSocialUrl(formattedUrl, "linkedin");
  }
  return "https://" + formattedUrl;
}

export function getBioPlatformInfo(link: Pick<QuickLink, "label" | "url">): {
  platform: string;
  char: string;
} {
  const labelLower = (link.label || "").toLowerCase();
  const urlLower = (link.url || "").toLowerCase();

  let platform = "custom";
  let char = (link.label || "E").charAt(0) || "E";

  if (
    urlLower.includes("wa.me") ||
    urlLower.includes("whatsapp.com") ||
    labelLower.includes("whatsapp")
  ) {
    platform = "whatsapp";
    char = "W";
  } else if (urlLower.includes("instagram.com") || labelLower.includes("instagram")) {
    platform = "instagram";
    char = "I";
  } else if (
    urlLower.includes("facebook.com") ||
    labelLower.includes("facebook") ||
    urlLower.includes("fb.com")
  ) {
    platform = "facebook";
    char = "F";
  } else if (urlLower.includes("tiktok.com") || labelLower.includes("tiktok")) {
    platform = "tiktok";
    char = "T";
  } else if (urlLower.includes("linkedin.com") || labelLower.includes("linkedin")) {
    platform = "linkedin";
    char = "L";
  } else if (
    urlLower.includes("youtube.com") ||
    urlLower.includes("youtu.be") ||
    labelLower.includes("youtube")
  ) {
    platform = "youtube";
    char = "Y";
  } else if (urlLower.includes("spotify.com") || labelLower.includes("spotify")) {
    platform = "spotify";
    char = "S";
  } else if (urlLower.includes("pinterest.com") || labelLower.includes("pinterest")) {
    platform = "pinterest";
    char = "P";
  } else if (
    urlLower.includes("twitter.com") ||
    urlLower.includes("x.com") ||
    labelLower.includes("twitter") ||
    labelLower.includes(" x ")
  ) {
    platform = "twitter";
    char = "X";
  }

  return { platform, char };
}

const PLATFORM_BADGE_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  spotify: "Spotify",
  pinterest: "Pinterest",
  twitter: "X / Twitter",
  location: "Ubicación",
  custom: "Enlace propio",
};

export function getBioPlatformBadgeLabel(platform: string): string {
  return PLATFORM_BADGE_LABELS[platform] || "Enlace propio";
}

export function getMapErrorMessage(): string {
  return "No pudimos cargar el mapa en este momento. Intenta recargar la página o revisa tu conexión.";
}

export const BIO_TYPOGRAPHY_OPTIONS = [
  {
    id: "sans",
    name: "Limpia y actual",
    desc: "Limpia y fácil de leer",
    isPremium: false,
  },
  {
    id: "serif",
    name: "Clásica elegante",
    desc: "Estilo revista o boutique",
    isPremium: true,
  },
  {
    id: "rounded",
    name: "Suave y amigable",
    desc: "Redondeada y cercana",
    isPremium: true,
  },
  {
    id: "modern",
    name: "Geométrica",
    desc: "Actual y llamativa",
    isPremium: true,
  },
] as const;

export const BIO_THEME_OPTIONS = [
  {
    id: "default",
    name: "Claro clásico",
    bg: "bg-slate-200 dark:bg-slate-800",
  },
  { id: "dark", name: "Oscuro", bg: "bg-zinc-950" },
  {
    id: "sunset",
    name: "Atardecer",
    bg: "bg-gradient-to-r from-indigo-950 via-purple-950 to-pink-900",
  },
  {
    id: "forest",
    name: "Bosque",
    bg: "bg-gradient-to-r from-emerald-950 via-teal-950 to-emerald-950",
  },
  { id: "neon", name: "Neón", bg: "bg-black border border-pink-500/25" },
  {
    id: "glass",
    name: "Efecto vidrio",
    bg: "bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-white/5",
  },
  {
    id: "pastel",
    name: "Pastel",
    bg: "bg-gradient-to-r from-yellow-50 via-pink-100 to-purple-100 text-slate-800",
  },
  {
    id: "ocean",
    name: "Océano",
    bg: "bg-gradient-to-r from-cyan-950 via-blue-950 to-slate-900",
  },
  {
    id: "custom",
    name: "Color o foto propia",
    bg: "bg-gradient-to-r from-primary/20 via-card to-secondary/20 border border-primary/25",
  },
] as const;

export const BIO_BUTTON_STYLE_OPTIONS = [
  {
    id: "pill-solid",
    name: "Píldora relleno",
    pClass: "rounded-full bg-primary border-primary text-white",
  },
  {
    id: "pill-outline",
    name: "Píldora contorno",
    pClass: "rounded-full bg-transparent border-primary text-primary",
  },
  {
    id: "pill-glass",
    name: "Píldora vidrio",
    pClass: "rounded-full bg-white/10 border-white/20 text-foreground",
  },
  {
    id: "rounded-solid",
    name: "Redondeado relleno",
    pClass: "rounded-md bg-primary border-primary text-white",
  },
  {
    id: "rounded-outline",
    name: "Redondeado contorno",
    pClass: "rounded-md bg-transparent border-primary text-primary",
  },
  {
    id: "rounded-glass",
    name: "Redondeado vidrio",
    pClass: "rounded-md bg-white/10 border-white/20 text-foreground",
  },
  {
    id: "sharp-solid",
    name: "Recto relleno",
    pClass: "rounded-none bg-primary border-primary text-white",
  },
  {
    id: "sharp-outline",
    name: "Recto contorno",
    pClass: "rounded-none bg-transparent border-primary text-primary",
  },
  {
    id: "sharp-glass",
    name: "Recto vidrio",
    pClass: "rounded-none bg-white/10 border-white/20 text-foreground",
  },
] as const;

export const BIO_ICON_OPTIONS = [
  { value: "", label: "Automático según tu enlace" },
  { value: "globe", label: "Sitio web" },
  { value: "phone", label: "Teléfono" },
  { value: "map-pin", label: "Ubicación" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "tiktok", label: "TikTok" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "youtube", label: "YouTube" },
  { value: "music", label: "Música / Spotify" },
  { value: "twitter", label: "X / Twitter" },
] as const;
