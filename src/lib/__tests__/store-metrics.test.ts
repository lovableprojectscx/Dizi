import { describe, it, expect, vi, afterEach } from "vitest";
import {
  buildTopProducts,
  buildUtmShareLinks,
  buildZeroResultSearches,
  computeKpiMetric,
  computeStoreMetricsSummary,
  fetchAllPaginated,
  getAvailableMonths,
  getMetricsAccessTier,
  getMetricsDateRange,
  shiftDateKey,
  type StoreMetricsPayload,
} from "@/lib/store-metrics";
import type { Product, Store } from "@/lib/types";
import type { AppConfigState } from "@/lib/access-state";

function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    id: "s_zz_test",
    slug: "zz-audit-metrics",
    name: "Tienda Prueba",
    phone: "51999888777",
    countryCode: "51",
    countryIso: "PE",
    plan: "pro",
    planExpiresAt: "2027-01-15T00:00:00.000Z",
    subscriptionStatus: "active",
    active: true,
    model: "grid",
    niche: "moda",
    brandColor: "#3F37C9",
    bgColor: "#ffffff",
    categories: [],
    products: [],
    views: 250,
    whatsappClicks: 40,
    ...overrides,
  } as Store;
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "prod-1",
    name: "Polo Oversize",
    price: 59.9,
    categoryId: "cat-1",
    image: "https://example.supabase.co/storage/v1/object/public/images/s_test/p1.webp",
    description: "",
    available: true,
    visible: true,
    ...overrides,
  } as Product;
}

const DEFAULT_CONFIG: AppConfigState = {
  pausaActiva: false,
  pausaDesde: null,
  semillaFin: "2026-12-25T23:59:59-05:00",
};

describe("F66 PR 2 — store-metrics (compuerta, Lima, cálculos y paginación)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("Compuerta por plan, acceso y prueba (getMetricsAccessTier)", () => {
    it("bloquea Semilla, vencida > 3 días, pausa y cancelada", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));

      expect(getMetricsAccessTier(makeStore({ plan: "semilla" }), DEFAULT_CONFIG)).toBe("locked");
      expect(
        getMetricsAccessTier(
          makeStore({ plan: "pro", planExpiresAt: "2026-12-01T00:00:00.000Z" }),
          DEFAULT_CONFIG,
        ),
      ).toBe("locked");
      expect(
        getMetricsAccessTier(
          makeStore({ plan: "pro", subscriptionStatus: "cancelled" }),
          DEFAULT_CONFIG,
        ),
      ).toBe("locked");
      expect(
        getMetricsAccessTier(
          makeStore({ plan: "pro", active: false }),
          DEFAULT_CONFIG,
        ),
      ).toBe("locked");
      expect(
        getMetricsAccessTier(
          makeStore({
            slug: "tienda-real",
            plan: "pro",
            planExpiresAt: "2026-12-01T00:00:00.000Z",
          }),
          { pausaActiva: true, pausaDesde: "2026-11-20T00:00:00Z", semillaFin: null },
        ),
      ).toBe("locked");
    });

    it("devuelve basic para Emprendedor activo y en gracia (<= 3 días)", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));

      expect(
        getMetricsAccessTier(
          makeStore({ plan: "emprendedor", planExpiresAt: "2027-01-11T00:00:00.000Z" }),
          DEFAULT_CONFIG,
        ),
      ).toBe("basic");

      expect(
        getMetricsAccessTier(
          makeStore({ plan: "emprendedor", planExpiresAt: "2026-12-09T15:00:00.000Z" }),
          DEFAULT_CONFIG,
        ),
      ).toBe("basic");
    });

    it("devuelve full para Pro, Ilimitado y Prueba (trial) vigente", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));

      expect(getMetricsAccessTier(makeStore({ plan: "pro" }), DEFAULT_CONFIG)).toBe("full");
      expect(getMetricsAccessTier(makeStore({ plan: "ilimitado" }), DEFAULT_CONFIG)).toBe("full");
      expect(
        getMetricsAccessTier(
          makeStore({
            plan: "pro",
            subscriptionStatus: "trial",
            planExpiresAt: "2026-12-16T00:00:00.000Z",
          }),
          DEFAULT_CONFIG,
        ),
      ).toBe("full");
    });
  });

  describe("Zona horaria America/Lima en rangos de fechas", () => {
    it("no salta al día siguiente UTC cuando son las 23:30 en Lima (04:30 UTC)", () => {
      const limaLateNight = new Date("2026-12-12T04:30:00Z"); // 2026-12-11 23:30 America/Lima
      const r7 = getMetricsDateRange("7d", undefined, limaLateNight);

      expect(r7.to).toBe("2026-12-11");
      expect(r7.from).toBe("2026-12-05");
      expect(r7.prevTo).toBe("2026-12-04");
      expect(r7.prevFrom).toBe("2026-11-28");
    });

    it("calcula correctamente 30 días y Por mes (mes seleccionable <= 31 días)", () => {
      const now = new Date("2026-12-11T17:00:00Z");
      const r30 = getMetricsDateRange("30d", undefined, now);
      expect(r30.from).toBe("2026-11-12");
      expect(r30.to).toBe("2026-12-11");
      expect(r30.prevFrom).toBe("2026-10-13");
      expect(r30.prevTo).toBe("2026-11-11");

      const months = getAvailableMonths(now, 6);
      expect(months[0]).toMatchObject({ key: "2026-12", from: "2026-12-01", to: "2026-12-11" });
      expect(months[1]).toMatchObject({ key: "2026-11", from: "2026-11-01", to: "2026-11-30" });

      const rMonth = getMetricsDateRange("month", "2026-11", now);
      expect(rMonth.from).toBe("2026-11-01");
      expect(rMonth.to).toBe("2026-11-30");
      expect(rMonth.prevFrom).toBe("2026-10-01");
      expect(rMonth.prevTo).toBe("2026-10-31");
      expect(shiftDateKey("2026-12-01", -1)).toBe("2026-11-30");
    });
  });

  describe("Cálculos, omisión de productos borrados, búsquedas y UTM", () => {
    it("calcula deltas porcentuales y maneja división por 0", () => {
      expect(computeKpiMetric(120, 100)).toEqual({ value: 120, previous: 100, deltaPct: 20 });
      expect(computeKpiMetric(75, 100)).toEqual({ value: 75, previous: 100, deltaPct: -25 });
      expect(computeKpiMetric(50, 0)).toEqual({ value: 50, previous: 0, deltaPct: null });
    });

    it("omite productos borrados en top productos (0 embeds, cruce con store.products)", () => {
      const storeProducts = [
        makeProduct({ id: "p-1", name: "Vestido Verano" }),
        makeProduct({ id: "p-2", name: "Casaca Denim" }),
      ];

      const { topViewed, topCart } = buildTopProducts(
        [
          { product_id: "p-borrado", product_views: 999, add_to_cart: 500, whatsapp_clicks: 10 },
          { product_id: "p-1", product_views: 30, add_to_cart: 5, whatsapp_clicks: 2 },
          { product_id: "p-1", product_views: 15, add_to_cart: 3, whatsapp_clicks: 1 },
          { product_id: "p-2", product_views: 20, add_to_cart: 12, whatsapp_clicks: 4 },
        ],
        storeProducts,
      );

      expect(topViewed.map((p) => p.productId)).toEqual(["p-1", "p-2"]);
      expect(topViewed[0].productViews).toBe(45);
      expect(topCart.map((p) => p.productId)).toEqual(["p-2", "p-1"]);
      expect(topCart[0].addToCart).toBe(12);
    });

    it("agrega búsquedas sin resultados, embudo, fuentes y enlaces UTM", () => {
      const now = new Date("2026-12-11T17:00:00Z");
      const range = getMetricsDateRange("7d", undefined, now);
      const payload: StoreMetricsPayload = {
        daily: [
          {
            metric_date: "2026-12-03",
            store_views: 50,
            product_views: 30,
            add_to_cart: 10,
            whatsapp_clicks: 5,
            orders_sent: 2,
            orders_items: 4,
            orders_value: 100,
          },
          {
            metric_date: "2026-12-10",
            store_views: 100,
            bio_views: 25,
            product_views: 60,
            add_to_cart: 20,
            whatsapp_clicks: 10,
            orders_sent: 4,
            orders_items: 8,
            orders_value: "250.50",
          },
        ],
        products: [{ product_id: "p-1", product_views: 40, add_to_cart: 10, whatsapp_clicks: 4 }],
        sources: [
          { source: "instagram", device: "celular", entry: "bio", visits: 60, bio_views: 25, whatsapp_clicks: 6 },
          { source: "tiktok", device: "celular", entry: "catalogo", visits: 30, bio_views: 0, whatsapp_clicks: 3 },
          { source: "directo", device: "pc", entry: "catalogo", visits: 10, bio_views: 0, whatsapp_clicks: 1 },
        ],
        searches: [
          { term: "zapatillas blancas", searches: 5, zero_results: 4 },
          { term: "zapatillas blancas", searches: 2, zero_results: 2 },
          { term: "polo negro", searches: 8, zero_results: 0 },
        ],
      };

      const summary = computeStoreMetricsSummary(
        payload,
        range,
        [makeProduct({ id: "p-1", name: "Polo Oversize" })],
        now,
      );

      expect(summary.hasAnyDataInPeriod).toBe(true);
      expect(summary.kpis.storeViews).toEqual({ value: 100, previous: 50, deltaPct: 100 });
      expect(summary.kpis.ordersValue.value).toBeCloseTo(250.5, 2);
      expect(summary.dailySeries).toHaveLength(7);
      expect(summary.sources[0]).toMatchObject({ key: "instagram", label: "Instagram", count: 60, pct: 60 });
      expect(summary.devices[0]).toMatchObject({ key: "celular", label: "Celular", count: 90, pct: 90 });
      expect(summary.entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: "bio", label: "Link en Bio", count: 60, pct: 60 }),
          expect.objectContaining({ key: "catalogo", label: "Catálogo directo", count: 40, pct: 40 }),
        ]),
      );
      expect(summary.funnel.map((f) => [f.key, f.count, f.pctOfVisits])).toEqual([
        ["visits", 100, 100],
        ["product_views", 60, 60],
        ["add_to_cart", 20, 20],
        ["whatsapp_clicks", 10, 10],
      ]);
      expect(summary.zeroResultSearches).toEqual([
        { term: "zapatillas blancas", zeroResults: 6, searches: 7 },
      ]);
      expect(buildZeroResultSearches(payload.searches)).toHaveLength(1);

      const utms = buildUtmShareLinks("mi-tienda", "https://dizi.idenza.site");
      expect(utms.map((u) => u.url)).toEqual([
        "https://dizi.idenza.site/t/mi-tienda?utm_source=instagram",
        "https://dizi.idenza.site/t/mi-tienda?utm_source=tiktok",
        "https://dizi.idenza.site/t/mi-tienda?utm_source=facebook",
      ]);
    });
  });

  describe("Paginación defensiva .range() (fetchAllPaginated)", () => {
    it("solicita páginas consecutivas mientras el lote devuelva pageSize filas y se detiene al final", async () => {
      const calls: Array<[number, number]> = [];
      const result = await fetchAllPaginated<number>(
        async (from, to) => {
          calls.push([from, to]);
          if (from === 0) return { data: [1, 2, 3], error: null };
          if (from === 3) return { data: [4, 5, 6], error: null };
          return { data: [7], error: null };
        },
        3,
        10,
      );

      expect(calls).toEqual([
        [0, 2],
        [3, 5],
        [6, 8],
      ]);
      expect(result).toEqual([1, 2, 3, 4, 5, 6, 7]);
    });

    it("propaga el error si alguna página falla", async () => {
      await expect(
        fetchAllPaginated(
          async () => ({ data: null, error: new Error("RLS error") }),
          1000,
          5,
        ),
      ).rejects.toThrow("RLS error");
    });
  });
});
