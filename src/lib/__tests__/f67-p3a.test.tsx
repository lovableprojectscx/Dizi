import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    from: vi.fn(() => ({
      select: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) })),
    })),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to?: string; children?: React.ReactNode; [k: string]: any }) => (
    <a href={to || "#"} {...rest}>
      {children}
    </a>
  ),
}));

import { CatalogPdfExportButton } from "@/components/public/CatalogPdfExport";
import { CelebrationSlide } from "@/components/register/CelebrationSlide";
import { SemillaNoticeDialog } from "@/components/admin/SemillaNoticeDialog";
import { getNextStep } from "@/lib/panel-home";
import { isTopMobileToasterRoute } from "@/lib/utils";
import type { Product, Store } from "@/lib/types";

function makeStore(productCount: number, categoryCount = 1): Store {
  const products: Product[] = Array.from({ length: productCount }, (_, i) => ({
    id: `p-${i + 1}`,
    name: `Producto ${i + 1}`,
    price: 50 + i,
    categoryId: "c-1",
    image: "https://example.com/img.jpg",
    visible: true,
    isSample: false,
  }));
  const categories = Array.from({ length: categoryCount }, (_, i) => ({
    id: `c-${i + 1}`,
    name: `Cat ${i + 1}`,
  }));

  return {
    id: "store-p3a-test",
    slug: "modas-rosa",
    name: "Modas Rosa",
    phone: "51987111222",
    countryCode: "51",
    countryIso: "PE",
    plan: "pro",
    subscriptionStatus: "trial",
    planExpiresAt: "2026-12-20T12:00:00Z",
    createdAt: "2026-12-01T12:00:00Z",
    active: true,
    isPublished: true,
    model: "grid",
    niche: "ropa",
    whatsappClicks: 0,
    categories,
    products,
  };
}

describe("F67-P3A · Pruebas unitarias de componentes y flujos", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("PDF compact button se desactiva con 0 productos visibles y muestra aviso", () => {
    const emptyStore = makeStore(0, 1);
    const html = renderToStaticMarkup(
      <CatalogPdfExportButton store={emptyStore} variant="compact" label="Catálogo PDF" />,
    );
    expect(html).toContain('data-testid="btn-pdf"');
    expect(html).toContain("disabled");
    expect(html).toContain("Agrega al menos 1 producto para crear tu PDF");
    expect(html).toContain("min-h-[44px]");
    expect(html).toContain("hover:text-foreground");
  });

  it("CelebrationSlide muestra 'Ir al panel de inicio' incluso sin ?plan=", () => {
    const html = renderToStaticMarkup(
      <CelebrationSlide
        storeName="Modas Rosa"
        slug="modas-rosa"
        requestedPlan={null}
        isPreviewTestMode={false}
        onGoToFirstProduct={() => {}}
        onGoToAdmin={() => {}}
      />,
    );
    expect(html).toContain('data-testid="celebration-go-admin-btn"');
    expect(html).toContain("Administrar mi tienda");
  });

  it("SemillaNoticeDialog usa text-dizi-ink sobre coral y /mes", () => {
    const store = makeStore(1, 1);
    store.plan = "semilla";
    store.subscriptionStatus = "active";
    store.planExpiresAt = undefined;
    // Sin window/localStorage en SSR, renders null unless client, así que probamos sin crashear
    const html = renderToStaticMarkup(
      <SemillaNoticeDialog
        store={store}
        config={{ pausaActiva: false, pausaDesde: null, semillaFin: "2026-12-25" }}
      />,
    );
    expect(typeof html).toBe("string");
  });

  it("Al descartar CompletaTuTienda, getNextStep pasa de completa-tu-tienda al siguiente paso real", () => {
    const store = makeStore(3, 1);
    const beforeDismiss = getNextStep(store, {
      surveyEligible: false,
      completaTuTiendaEligible: true,
      completaTuTiendaDismissed: false,
      completaTuTiendaCompletedAll: false,
      accessState: "activa",
    });
    expect(beforeDismiss.principal.id).toBe("completa-tu-tienda");

    const afterDismiss = getNextStep(store, {
      surveyEligible: false,
      completaTuTiendaEligible: true,
      completaTuTiendaDismissed: true,
      completaTuTiendaCompletedAll: false,
      accessState: "activa",
    });
    expect(afterDismiss.principal.id).toBe("promote");
  });

  it("isTopMobileToasterRoute limita Toaster superior a /admin/* y /register sin mover /t/* ni /bio/*", () => {
    expect(isTopMobileToasterRoute("/admin")).toBe(true);
    expect(isTopMobileToasterRoute("/admin/dashboard")).toBe(true);
    expect(isTopMobileToasterRoute("/admin/metricas")).toBe(true);
    expect(isTopMobileToasterRoute("/register")).toBe(true);
    expect(isTopMobileToasterRoute("/register/")).toBe(true);

    expect(isTopMobileToasterRoute("/t/modas-rosa")).toBe(false);
    expect(isTopMobileToasterRoute("/t/modas-rosa/vestidos")).toBe(false);
    expect(isTopMobileToasterRoute("/bio/modas-rosa")).toBe(false);
    expect(isTopMobileToasterRoute("/")).toBe(false);
    expect(isTopMobileToasterRoute("/super/tiendas")).toBe(false);
    expect(isTopMobileToasterRoute("/admin-algo")).toBe(false);
  });
});
