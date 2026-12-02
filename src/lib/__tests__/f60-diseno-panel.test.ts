import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const mockEq = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    from: vi.fn(() => ({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
      update: vi.fn(() => ({
        eq: mockEq,
      })),
    })),
  },
  invokeRpcWithRetry: vi.fn().mockResolvedValue({ data: null, error: null }),
}));

import {
  extractDesignFormSnapshot,
  isDesignStateDirty,
  shouldShowHiddenBannerNotice,
  shouldShowStructureBannerNotice,
} from "../design-panel-state";
import { useApp } from "@/lib/store";
import { DisenoUnificadoPage } from "@/components/admin/DisenoUnificadoPage";
import type { Store } from "@/lib/types";

vi.mock("@tanstack/react-router", async () => {
  const actual: any = await vi.importActual("@tanstack/react-router");
  return {
    ...actual,
    Link: ({ children, to, ...rest }: any) => React.createElement("a", { href: to, ...rest }, children),
    useRouter: () => ({
      invalidate: vi.fn(),
      clearCache: vi.fn(),
    }),
  };
});

function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    id: "store-f60-unit",
    slug: "milance-sim",
    name: "Milance Simulada",
    phone: "999888777",
    countryCode: "51",
    countryIso: "PE",
    plan: "pro",
    planExpiresAt: "2026-11-20T00:00:00.000Z", // vencido > 3 días
    subscriptionStatus: "expired",
    model: "banner_grid",
    niche: "moda",
    brandColor: "#be185d",
    bgColor: "#ffffff",
    textColor: "#1e293b",
    cardBg: "#f8fafc",
    accentColor: "#fce7f3",
    borderRadius: "12px",
    imgShape: "rounded",
    isDark: false,
    catalogTypography: "sans",
    cardStyle: "standard",
    bannerImage: "https://example.com/banner-milance.webp",
    bannerTitle: "Colección 2026",
    bannerTagline: "Moda exclusiva",
    bannerBottomTag: "Envíos",
    bannerStyle: "framed",
    promoBarEnabled: false,
    promoBarText: "",
    promoBarActionType: "none",
    promoBarActionValue: "",
    promoBarBgColor: "",
    promoBarTextColor: "",
    promoBarIsMarquee: false,
    showFeatured: true,
    showDiscountPct: false,
    wholesaleEnabled: false,
    active: true,
    createdAt: "2026-06-01T00:00:00.000Z",
    whatsappClicks: 0,
    categories: [],
    products: [],
    ...overrides,
  };
}

describe("F60 Paso 1 — Estado de Diseño, avisos de banner oculto y F57", () => {
  it("E1 (P1): detecta cambios sin guardar (isDirty) y limpia al volver al valor base", () => {
    const store = makeStore({ model: "grid" });
    const base = extractDesignFormSnapshot(store);
    expect(isDesignStateDirty(base, base)).toBe(false);

    const changed = { ...base, selectedStructure: "overlay" };
    expect(isDesignStateDirty(changed, base)).toBe(true);

    const reverted = { ...changed, selectedStructure: "grid" };
    expect(isDesignStateDirty(reverted, base)).toBe(false);
  });

  it("E2 (P2 · Milance): muestra aviso cuando getMaxAllowedBanners=0, hay banner guardado y pausa_activa=false", () => {
    const milance = makeStore();
    const cfg = { pausaActiva: false, pausaDesde: null, semillaFin: "2026-12-25" };
    const now = new Date("2026-12-02T12:00:00.000Z");

    expect(shouldShowHiddenBannerNotice(milance, 1, cfg, now)).toBe(true);
    expect(shouldShowStructureBannerNotice(milance, "banner_grid", 1, cfg, now)).toBe(true);
    expect(shouldShowStructureBannerNotice(milance, "grid", 1, cfg, now)).toBe(true);
    // Diseño sin portada (overlay) no muestra el aviso en Estructura
    expect(shouldShowStructureBannerNotice(milance, "overlay", 1, cfg, now)).toBe(false);
  });

  it("E3 (P2 · F57 pausa_activa=true): NO muestra avisos de banner oculto cuando la tienda está en pausa", () => {
    const pausedStore = makeStore({ slug: "milance-sim", planExpiresAt: "2026-11-20T00:00:00.000Z" });
    const cfgPaused = { pausaActiva: true, pausaDesde: "2026-11-01T00:00:00.000Z", semillaFin: "2026-12-25" };
    const now = new Date("2026-12-02T12:00:00.000Z");

    expect(shouldShowHiddenBannerNotice(pausedStore, 1, cfgPaused, now)).toBe(false);
    expect(shouldShowStructureBannerNotice(pausedStore, "banner_grid", 1, cfgPaused, now)).toBe(false);
  });

  it("E4 (P2 · bordes): NO muestra aviso si no hay banners guardados o si el plan activo permite banners", () => {
    const cfg = { pausaActiva: false, pausaDesde: null, semillaFin: "2026-12-25" };
    const now = new Date("2026-12-02T12:00:00.000Z");

    const expiredNoBanner = makeStore({ bannerImage: "" });
    expect(shouldShowHiddenBannerNotice(expiredNoBanner, 0, cfg, now)).toBe(false);

    const activePro = makeStore({ planExpiresAt: "2027-01-20T00:00:00.000Z", subscriptionStatus: "active" });
    expect(shouldShowHiddenBannerNotice(activePro, 1, cfg, now)).toBe(false);
  });

  describe("E5 (P2 + P3 + P6): render SSR de DisenoUnificadoPage", () => {
    let initialState: any;
    let syncSpy: any;

    beforeEach(() => {
      initialState = useApp.getState();
      syncSpy = vi
        .spyOn(React, "useSyncExternalStore")
        .mockImplementation((_sub, getSnap) => getSnap());
    });

    afterEach(() => {
      syncSpy?.mockRestore();
      useApp.setState(initialState, true);
    });

    it("muestra el aviso neutro de banner oculto en 1. Estructura, barra móvil fija y sin showFeatured duplicado", () => {
      const milance = makeStore({ model: "banner_grid" });
      useApp.setState({ stores: [milance], currentStoreId: milance.id });

      const html = renderToStaticMarkup(React.createElement(DisenoUnificadoPage));
      expect(html).toContain("Tu banner está oculto con tu plan actual");
      expect(html).toContain("Renovar plan");
      expect(html).toContain('data-testid="mobile-design-action-bar"');
      // P6: showFeatured ya no se duplica en 1. Estructura
      expect(html).not.toContain("Mostrar sección de destacados al inicio");
      // RF-57.2.12: el aviso no menciona Semilla ni gratis
      expect(html).not.toContain("pásate a Emprendedor");
    });
  });

  describe("E6 (Revisión Paso 1): updateStore cruzado por campo en store.ts", () => {
    let initialState: any;

    beforeEach(() => {
      initialState = useApp.getState();
      mockEq.mockReset();
    });

    afterEach(() => {
      useApp.setState(initialState, true);
    });

    it("dos updateStore cruzados con campos DISTINTOS conservan ambos cambios en memoria", async () => {
      const store = makeStore({ model: "grid", bioDescription: "Inicial" });
      useApp.setState({ stores: [store], currentStoreId: store.id });

      let resolveFirst!: (val: { error: null }) => void;
      let resolveSecond!: (val: { error: null }) => void;

      mockEq
        .mockImplementationOnce(
          () =>
            new Promise((res) => {
              resolveFirst = res;
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise((res) => {
              resolveSecond = res;
            }),
        );

      // 1) Guardado lento de bioDescription; 2) Guardado rápido de model
      const p1 = useApp.getState().updateStore(store.id, { bioDescription: "Nueva bio" });
      const p2 = useApp.getState().updateStore(store.id, { model: "overlay" });

      // Resuelve primero el segundo y luego el primero
      resolveSecond({ error: null });
      await p2;
      resolveFirst({ error: null });
      await p1;

      const finalStore = useApp.getState().stores.find((s) => s.id === store.id);
      expect(finalStore?.model).toBe("overlay");
      expect(finalStore?.bioDescription).toBe("Nueva bio");
    });

    it("dos updateStore cruzados con el MISMO campo mantienen el valor más nuevo (y preservan campos no conflictivos)", async () => {
      const store = makeStore({ model: "grid", bioDescription: "Inicial" });
      useApp.setState({ stores: [store], currentStoreId: store.id });

      let resolveFirst!: (val: { error: null }) => void;
      let resolveSecond!: (val: { error: null }) => void;

      mockEq
        .mockImplementationOnce(
          () =>
            new Promise((res) => {
              resolveFirst = res;
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise((res) => {
              resolveSecond = res;
            }),
        );

      // 1) Guardado lento con model='bloom_general' y bioDescription='Bio desde p1'
      // 2) Guardado rápido con model='overlay'
      const p1 = useApp
        .getState()
        .updateStore(store.id, { model: "bloom_general", bioDescription: "Bio desde p1" });
      const p2 = useApp.getState().updateStore(store.id, { model: "overlay" });

      // Resuelve primero p2 (más nuevo), luego p1 (más viejo)
      resolveSecond({ error: null });
      await p2;
      resolveFirst({ error: null });
      await p1;

      const finalStore = useApp.getState().stores.find((s) => s.id === store.id);
      expect(finalStore?.model).toBe("overlay");
      expect(finalStore?.bioDescription).toBe("Bio desde p1");
    });
  });
});
