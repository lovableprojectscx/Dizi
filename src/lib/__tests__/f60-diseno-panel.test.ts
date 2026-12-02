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

import { extractDesignFormSnapshot, isDesignStateDirty } from "../design-panel-state";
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
    slug: "zz-audit-f60",
    name: "zz-audit-f60",
    phone: "999888777",
    countryCode: "51",
    countryIso: "PE",
    plan: "pro",
    planExpiresAt: "2026-11-20T00:00:00.000Z",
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
    bannerImage: "https://example.com/banner.webp",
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

describe("F60 Paso 1 — Estado de Diseño, barra móvil, módulos y concurrencia en store.ts", () => {
  it("E1 (P1): detecta cambios sin guardar (isDirty) y limpia al volver al valor base", () => {
    const store = makeStore({ model: "grid" });
    const base = extractDesignFormSnapshot(store);
    expect(isDesignStateDirty(base, base)).toBe(false);

    const changed = { ...base, selectedStructure: "overlay" };
    expect(isDesignStateDirty(changed, base)).toBe(true);

    const reverted = { ...changed, selectedStructure: "grid" };
    expect(isDesignStateDirty(reverted, base)).toBe(false);
  });

  describe("E2 (P3 + P6): render SSR de DisenoUnificadoPage", () => {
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

    it("renderiza barra móvil fija, sin avisos P2 y sin showFeatured duplicado en 1. Estructura", () => {
      const store = makeStore({ model: "banner_grid" });
      useApp.setState({ stores: [store], currentStoreId: store.id });

      const html = renderToStaticMarkup(React.createElement(DisenoUnificadoPage));
      expect(html).toContain('data-testid="mobile-design-action-bar"');
      // P2 retirado por decisión de Jack
      expect(html).not.toContain('data-testid="design-banner-hidden-notice"');
      // P6: showFeatured ya no se duplica en 1. Estructura
      expect(html).not.toContain("Mostrar sección de destacados al inicio");
    });
  });

  describe("E3 (Revisión Paso 1): updateStore cruzado por campo en store.ts", () => {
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

      const p1 = useApp.getState().updateStore(store.id, { bioDescription: "Nueva bio" });
      const p2 = useApp.getState().updateStore(store.id, { model: "overlay" });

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

      const p1 = useApp
        .getState()
        .updateStore(store.id, { model: "bloom_general", bioDescription: "Bio desde p1" });
      const p2 = useApp.getState().updateStore(store.id, { model: "overlay" });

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
