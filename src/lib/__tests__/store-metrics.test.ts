import { describe, it, expect, vi, afterEach } from "vitest";
import {
  buildLeastViewedProducts,
  buildTodayRecommendations,
  buildTopProducts,
  buildUtmShareLinks,
  buildWhatsappRateHint,
  buildZeroResultSearches,
  computeKpiMetric,
  computeStoreMetricsSummary,
  fetchAllPaginated,
  formatDateRangeLabel,
  formatDayMonthEs,
  formatLimaTimeHHMM,
  getAvailableMonths,
  getMetricsAccessTier,
  getMetricsDateRange,
  getPartialMeasuredDaysInfo,
  shouldShowEntriesBreakdown,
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
          { source: "tiktok", device: "celular", entry: "catalogo", visits: 25, bio_views: 0, whatsapp_clicks: 3 },
          { source: "qr", device: "celular", entry: "catalogo", visits: 5, bio_views: 0, whatsapp_clicks: 1 },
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
      expect(summary.sources).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: "qr", label: "Código QR", count: 5, pct: 5 }),
        ]),
      );
      expect(summary.devices[0]).toMatchObject({ key: "celular", label: "Celular", count: 90, pct: 90 });
      expect(summary.entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: "bio",
            label: "Desde tu página de enlaces (Link en Bio)",
            count: 60,
            pct: 60,
          }),
          expect.objectContaining({
            key: "catalogo",
            label: "Directo a tu catálogo",
            count: 40,
            pct: 40,
          }),
        ]),
      );
      expect(summary.funnel.map((f) => [f.key, f.count, f.pctOfVisits])).toEqual([
        ["visits", 100, 100],
        ["product_views", 60, 60],
        ["add_to_cart", 20, 20],
        ["orders_sent", 4, 4],
      ]);
      expect(summary.zeroResultSearches).toEqual([
        { term: "zapatillas blancas", zeroResults: 6, searches: 7 },
      ]);
      expect(buildZeroResultSearches(payload.searches)).toHaveLength(1);

      const utms = buildUtmShareLinks("mi-tienda", "https://dizi.idenza.site");
      expect(utms.map((u) => u.url)).toEqual([
        "https://dizi.idenza.site/t/mi-tienda?utm_source=whatsapp",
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

  describe("F66 PR 2b — Por mes (1..D vs 1..D), recomendaciones, menos vistos y fechas", () => {
    it("Por mes: 11 dic compara 1..11 dic contra 1..11 nov (mes en curso)", () => {
      const dec11 = new Date("2026-12-11T17:00:00Z"); // 2026-12-11 12:00 Lima
      const range = getMetricsDateRange("month", "2026-12", dec11);
      expect(range.from).toBe("2026-12-01");
      expect(range.to).toBe("2026-12-11");
      expect(range.prevFrom).toBe("2026-11-01");
      expect(range.prevTo).toBe("2026-11-11");
      expect(range.isCurrentMonthPartial).toBe(true);
    });

    it("Por mes: 31 mar compara contra último día de febrero (28 o 29 en bisiesto)", () => {
      const mar31NonLeap = new Date("2026-03-31T17:00:00Z");
      const r2026 = getMetricsDateRange("month", "2026-03", mar31NonLeap);
      expect(r2026.from).toBe("2026-03-01");
      expect(r2026.to).toBe("2026-03-31");
      expect(r2026.prevFrom).toBe("2026-02-01");
      expect(r2026.prevTo).toBe("2026-02-28");
      expect(r2026.isCurrentMonthPartial).toBe(true);

      const mar31Leap = new Date("2028-03-31T17:00:00Z");
      const r2028 = getMetricsDateRange("month", "2028-03", mar31Leap);
      expect(r2028.prevFrom).toBe("2028-02-01");
      expect(r2028.prevTo).toBe("2028-02-29");
      expect(r2028.isCurrentMonthPartial).toBe(true);
    });

    it("Por mes: enero en curso compara 1..D contra 1..D de diciembre del año anterior", () => {
      const jan15 = new Date("2027-01-15T17:00:00Z");
      const range = getMetricsDateRange("month", "2027-01", jan15);
      expect(range.from).toBe("2027-01-01");
      expect(range.to).toBe("2027-01-15");
      expect(range.prevFrom).toBe("2026-12-01");
      expect(range.prevTo).toBe("2026-12-15");
      expect(range.isCurrentMonthPartial).toBe(true);
    });

    it("Por mes: mes cerrado compara mes completo contra mes anterior completo", () => {
      const dec11 = new Date("2026-12-11T17:00:00Z");
      const range = getMetricsDateRange("month", "2026-11", dec11);
      expect(range.from).toBe("2026-11-01");
      expect(range.to).toBe("2026-11-30");
      expect(range.prevFrom).toBe("2026-10-01");
      expect(range.prevTo).toBe("2026-10-31");
      expect(range.isCurrentMonthPartial).toBe(false);
    });

    it("Reglas de 'Qué te conviene hacer hoy' (máximo 2 tarjetas, búsquedas sin resultados y Directo > 40% con >= 20 visitas)", () => {
      const baseSummary = computeStoreMetricsSummary(
        { daily: [], products: [], sources: [], searches: [] },
        getMetricsDateRange("7d", undefined, new Date("2026-12-11T17:00:00Z")),
        [],
        new Date("2026-12-11T17:00:00Z"),
      );

      // Sin reglas aplicables -> []
      expect(buildTodayRecommendations(baseSummary)).toEqual([]);

      // Directo 100% pero < 20 visitas (ej. 18 visitas) -> dispara tarjeta "Comparte tu catálogo"
      const lowVisits = {
        ...baseSummary,
        kpis: {
          ...baseSummary.kpis,
          storeViews: { value: 18, previous: 0, deltaPct: null },
        },
        sources: [{ key: "directo", label: "Directo", count: 18, pct: 100 }],
      };
      expect(buildTodayRecommendations(lowVisits)).toEqual([
        expect.objectContaining({
          id: "share_catalog",
          title: "Comparte tu catálogo",
          actionType: "copy_store_link",
        }),
      ]);

      // Directo exactamente 40% con 50 visitas -> NO dispara (> 40% estricto)
      const exact40 = {
        ...baseSummary,
        kpis: {
          ...baseSummary.kpis,
          storeViews: { value: 50, previous: 40, deltaPct: 25 },
        },
        sources: [
          { key: "directo", label: "Directo", count: 20, pct: 40 },
          { key: "instagram", label: "Instagram", count: 30, pct: 60 },
        ],
      };
      expect(buildTodayRecommendations(exact40)).toEqual([]);

      // Ambas reglas aplican -> 2 tarjetas con textos y acciones esperadas
      const both = {
        ...baseSummary,
        kpis: {
          ...baseSummary.kpis,
          storeViews: { value: 100, previous: 80, deltaPct: 25 },
        },
        sources: [
          { key: "directo", label: "Directo", count: 45, pct: 45 },
          { key: "instagram", label: "Instagram", count: 55, pct: 55 },
        ],
        zeroResultSearches: [
          { term: "xiaomi redmi 14", zeroResults: 11, searches: 11 },
          { term: "airpods pro", zeroResults: 8, searches: 8 },
        ],
      };
      const recs = buildTodayRecommendations(both);
      expect(recs).toHaveLength(2);
      expect(recs[0]).toMatchObject({
        id: "zero_searches",
        title: "11 personas buscaron «xiaomi redmi 14» y no lo encontraron",
        actionType: "link_products",
        actionLabel: "Subir producto",
      });
      expect(recs[1]).toMatchObject({
        id: "high_direct",
        actionType: "scroll_links",
        actionLabel: "Ver mis enlaces",
        directPct: 45,
      });

      // Singular cuando zeroResults === 1
      const singleSearch = {
        ...baseSummary,
        zeroResultSearches: [{ term: "gorra roja", zeroResults: 1, searches: 1 }],
      };
      const singleRec = buildTodayRecommendations(singleSearch);
      expect(singleRec).toHaveLength(1);
      expect(singleRec[0].title).toBe("1 persona buscó «gorra roja» y no lo encontró");
    });

    it("Lista 'Productos que casi nadie mira': 5 productos visibles con menos vistas (incluye 0) y excluye ocultos/borrados", () => {
      const storeProducts: Product[] = [
        makeProduct({ id: "p-1", name: "Producto A", visible: true }),
        makeProduct({ id: "p-2", name: "Producto B", visible: true }),
        makeProduct({ id: "p-3", name: "Producto C", visible: true }),
        makeProduct({ id: "p-4", name: "Producto D", visible: true }),
        makeProduct({ id: "p-5", name: "Producto E", visible: true }),
        makeProduct({ id: "p-6", name: "Producto F", visible: true }),
        makeProduct({ id: "p-oculto", name: "Producto Oculto", visible: false }),
      ];

      const rows = [
        { product_id: "p-1", product_views: 148, add_to_cart: 10, whatsapp_clicks: 5 },
        { product_id: "p-2", product_views: 50, add_to_cart: 4, whatsapp_clicks: 1 },
        { product_id: "p-3", product_views: 12, add_to_cart: 2, whatsapp_clicks: 0 },
        { product_id: "p-4", product_views: 3, add_to_cart: 0, whatsapp_clicks: 0 },
        { product_id: "p-borrado", product_views: 0, add_to_cart: 0, whatsapp_clicks: 0 },
      ];

      const least = buildLeastViewedProducts(rows, storeProducts, 5);
      expect(least).toHaveLength(5);
      expect(least.map((p) => [p.productId, p.productViews])).toEqual([
        ["p-5", 0],
        ["p-6", 0],
        ["p-4", 3],
        ["p-3", 12],
        ["p-2", 50],
      ]);
      expect(least.some((p) => p.productId === "p-oculto")).toBe(false);
      expect(least.some((p) => p.productId === "p-borrado")).toBe(false);
    });

    it("Productos que casi nadie mira: tienda con 5 productos no repite los del top", () => {
      const now = new Date("2026-12-11T17:00:00Z");
      const range = getMetricsDateRange("7d", undefined, now);
      const storeProducts: Product[] = [
        makeProduct({ id: "k-1", name: "iPhone 15 128GB", visible: true }),
        makeProduct({ id: "k-2", name: "Samsung A55", visible: true }),
        makeProduct({ id: "k-3", name: "Funda MagSafe", visible: true }),
        makeProduct({ id: "k-4", name: "Cable USB-C 2m", visible: true }),
        makeProduct({ id: "k-5", name: "Vidrio Templado 9H", visible: true }),
      ];

      const summary = computeStoreMetricsSummary(
        {
          daily: [{ metric_date: "2026-12-11", store_views: 100, whatsapp_clicks: 10 }],
          products: [
            { product_id: "k-1", product_views: 148, add_to_cart: 32, whatsapp_clicks: 18 },
            { product_id: "k-2", product_views: 86, add_to_cart: 19, whatsapp_clicks: 11 },
            { product_id: "k-3", product_views: 34, add_to_cart: 12, whatsapp_clicks: 4 },
            { product_id: "k-4", product_views: 18, add_to_cart: 5, whatsapp_clicks: 2 },
          ],
          sources: [],
          searches: [],
        },
        range,
        storeProducts,
        now,
      );

      expect(summary.topViewedProducts.map((p) => p.productId)).toEqual([
        "k-1",
        "k-2",
        "k-3",
        "k-4",
      ]);
      expect(summary.leastViewedProducts.map((p) => [p.productId, p.productViews])).toEqual([
        ["k-5", 0],
      ]);
      const topIds = new Set(summary.topViewedProducts.map((p) => p.productId));
      expect(summary.leastViewedProducts.some((p) => topIds.has(p.productId))).toBe(false);
    });

    it("Productos que casi nadie mira: si todos los productos están en el top, devuelve lista vacía", () => {
      const now = new Date("2026-12-11T17:00:00Z");
      const range = getMetricsDateRange("7d", undefined, now);
      const storeProducts: Product[] = [
        makeProduct({ id: "k-1", name: "iPhone 15 128GB", visible: true }),
        makeProduct({ id: "k-2", name: "Samsung A55", visible: true }),
        makeProduct({ id: "k-3", name: "Funda MagSafe", visible: true }),
        makeProduct({ id: "k-4", name: "Cable USB-C 2m", visible: true }),
      ];

      const summary = computeStoreMetricsSummary(
        {
          daily: [{ metric_date: "2026-12-11", store_views: 100, whatsapp_clicks: 10 }],
          products: [
            { product_id: "k-1", product_views: 148, add_to_cart: 32, whatsapp_clicks: 18 },
            { product_id: "k-2", product_views: 86, add_to_cart: 19, whatsapp_clicks: 11 },
            { product_id: "k-3", product_views: 34, add_to_cart: 12, whatsapp_clicks: 4 },
            { product_id: "k-4", product_views: 18, add_to_cart: 5, whatsapp_clicks: 2 },
          ],
          sources: [],
          searches: [],
        },
        range,
        storeProducts,
        now,
      );

      expect(summary.topViewedProducts).toHaveLength(4);
      expect(summary.leastViewedProducts).toEqual([]);
    });

    it("Formatea rangos de fechas en español humano (Del 5 al 11 de dic)", () => {
      expect(formatDateRangeLabel("2026-12-05", "2026-12-11")).toBe("Del 5 al 11 de dic");
      expect(formatDateRangeLabel("2026-11-28", "2026-12-04")).toBe("Del 28 de nov al 4 de dic");
    });
  });

  describe("F66 PR 2c — Fecha de inicio, mes previo, serie recortada, recorrido, ¿Voy bien? y recomendaciones", () => {
    it("Fecha de inicio: con datos, sin datos y tienda nueva de 2 días + serie diaria recortada", () => {
      const now = new Date("2026-12-13T17:00:00Z");
      const r7 = getMetricsDateRange("7d", undefined, now); // 2026-12-07..2026-12-13

      // Sin datos -> firstMetricDate null, serie completa sin crash
      const emptySummary = computeStoreMetricsSummary(
        { daily: [], products: [], sources: [], searches: [], firstMetricDate: null },
        r7,
        [],
        now,
      );
      expect(emptySummary.firstMetricDate).toBeNull();
      expect(emptySummary.isBeforeFirstMetricDate).toBe(false);
      expect(emptySummary.dailySeriesFrom).toBe("2026-12-07");

      // Con datos desde el 8 de dic -> recorta el 7 de dic (6 puntos en vez de 7)
      const sinceDec8 = computeStoreMetricsSummary(
        {
          daily: [
            { metric_date: "2026-12-08", store_views: 20, whatsapp_clicks: 4 },
            { metric_date: "2026-12-13", store_views: 30, whatsapp_clicks: 6 },
          ],
          products: [],
          sources: [],
          searches: [],
          firstMetricDate: "2026-12-08",
        },
        r7,
        [],
        now,
      );
      expect(sinceDec8.firstMetricDate).toBe("2026-12-08");
      expect(formatDayMonthEs(sinceDec8.firstMetricDate!)).toBe("8 de dic");
      expect(sinceDec8.dailySeriesFrom).toBe("2026-12-08");
      expect(sinceDec8.dailySeries).toHaveLength(6);
      expect(sinceDec8.dailySeries[0].dateKey).toBe("2026-12-08");
      expect(sinceDec8.dailySeries[5].dateKey).toBe("2026-12-13");

      // Tienda nueva (2 días: 12 y 13 dic) -> solo 2 puntos en el gráfico
      const newStore = computeStoreMetricsSummary(
        {
          daily: [
            { metric_date: "2026-12-12", store_views: 9, whatsapp_clicks: 2 },
            { metric_date: "2026-12-13", store_views: 7, whatsapp_clicks: 1 },
          ],
          products: [],
          sources: [],
          searches: [],
          firstMetricDate: "2026-12-12",
        },
        r7,
        [],
        now,
      );
      expect(newStore.firstMetricDate).toBe("2026-12-12");
      expect(newStore.dailySeriesFrom).toBe("2026-12-12");
      expect(newStore.dailySeries).toHaveLength(2);
      expect(newStore.dailySeries.map((d) => d.dateKey)).toEqual(["2026-12-12", "2026-12-13"]);
    });

    it("Mes completo anterior a firstMetricDate marca isBeforeFirstMetricDate = true", () => {
      const now = new Date("2026-12-13T17:00:00Z");
      const novRange = getMetricsDateRange("month", "2026-11", now); // 2026-11-01..2026-11-30
      const decRange = getMetricsDateRange("month", "2026-12", now); // 2026-12-01..2026-12-13

      const payload: StoreMetricsPayload = {
        daily: [{ metric_date: "2026-12-08", store_views: 50, whatsapp_clicks: 8 }],
        products: [],
        sources: [],
        searches: [],
        firstMetricDate: "2026-12-08",
      };

      const novSummary = computeStoreMetricsSummary(payload, novRange, [], now);
      expect(novSummary.isBeforeFirstMetricDate).toBe(true);
      expect(novSummary.hasAnyDataInPeriod).toBe(false);

      const decSummary = computeStoreMetricsSummary(payload, decRange, [], now);
      expect(decSummary.isBeforeFirstMetricDate).toBe(false);
      expect(decSummary.hasAnyDataInPeriod).toBe(true);
    });

    it("Recorrido de clientes termina en Pedidos enviados y nunca supera Agregados al carrito", () => {
      const now = new Date("2026-12-13T17:00:00Z");
      const r7 = getMetricsDateRange("7d", undefined, now);

      // Caso extremo: más WhatsApp (64) que carrito (48), y orders_sent (52) > add_to_cart (48) por cruce de día
      const summary = computeStoreMetricsSummary(
        {
          daily: [
            {
              metric_date: "2026-12-12",
              store_views: 285,
              product_views: 210,
              add_to_cart: 48,
              whatsapp_clicks: 64,
              orders_sent: 52,
            },
          ],
          products: [],
          sources: [],
          searches: [],
          firstMetricDate: "2026-12-08",
        },
        r7,
        [],
        now,
      );

      expect(summary.funnel.map((s) => s.key)).toEqual([
        "visits",
        "product_views",
        "add_to_cart",
        "orders_sent",
      ]);
      const cartStep = summary.funnel.find((s) => s.key === "add_to_cart")!;
      const ordersStep = summary.funnel.find((s) => s.key === "orders_sent")!;
      expect(ordersStep.count).toBeLessThanOrEqual(cartStep.count);
      expect(ordersStep.count).toBe(48);
    });

    it("Línea '¿Voy bien?': oculta con 9 visitas, conteo exacto < 100 y por cada 100 con >= 100", () => {
      expect(buildWhatsappRateHint(9, 3)).toBeNull();
      expect(buildWhatsappRateHint(10, 2)).toBe("De tus 10 visitas, 2 te escribieron por WhatsApp.");
      expect(buildWhatsappRateHint(14, 3)).toBe("De tus 14 visitas, 3 te escribieron por WhatsApp.");
      expect(buildWhatsappRateHint(146, 24)).toBe("De cada 100 visitas, 16 te escribieron por WhatsApp.");
      expect(buildWhatsappRateHint(150, 24)).toBe("De cada 100 visitas, 16 te escribieron por WhatsApp.");
    });

    it("Recomendaciones frontera: 19 vs 20 visitas y Directo 40% vs 41%", () => {
      const now = new Date("2026-12-13T17:00:00Z");
      const base = computeStoreMetricsSummary(
        { daily: [], products: [], sources: [], searches: [], firstMetricDate: null },
        getMetricsDateRange("7d", undefined, now),
        [],
        now,
      );

      // 19 visitas sin búsquedas -> "Comparte tu catálogo"
      const v19 = buildTodayRecommendations({
        ...base,
        kpis: { ...base.kpis, storeViews: { value: 19, previous: 0, deltaPct: null } },
        sources: [{ key: "directo", label: "Directo", count: 19, pct: 100 }],
      });
      expect(v19).toHaveLength(1);
      expect(v19[0]).toMatchObject({
        id: "share_catalog",
        title: "Comparte tu catálogo",
        actionType: "copy_store_link",
      });

      // 20 visitas + Directo 40% exacto -> []
      const v20d40 = buildTodayRecommendations({
        ...base,
        kpis: { ...base.kpis, storeViews: { value: 20, previous: 0, deltaPct: null } },
        sources: [
          { key: "directo", label: "Directo", count: 8, pct: 40 },
          { key: "instagram", label: "Instagram", count: 12, pct: 60 },
        ],
      });
      expect(v20d40).toEqual([]);

      // 20 visitas + Directo 41% -> texto neutral y botón "Ver mis enlaces"
      const v20d41 = buildTodayRecommendations({
        ...base,
        kpis: { ...base.kpis, storeViews: { value: 20, previous: 0, deltaPct: null } },
        sources: [
          { key: "directo", label: "Directo", count: 9, pct: 41 },
          { key: "instagram", label: "Instagram", count: 11, pct: 59 },
        ],
      });
      expect(v20d41).toHaveLength(1);
      expect(v20d41[0]).toMatchObject({
        id: "high_direct",
        actionType: "scroll_links",
        actionLabel: "Ver mis enlaces",
      });
      expect(v20d41[0].description).toContain("se detectan solos");
      expect(v20d41[0].description.toLowerCase()).not.toContain("etiqueta");
    });

    it("Enlaces por red incluyen WhatsApp primero en orden WhatsApp, Instagram, TikTok, Facebook", () => {
      const links = buildUtmShareLinks("mi-tienda", "https://dizi.idenza.site");
      expect(links.map((l) => l.id)).toEqual(["whatsapp", "instagram", "tiktok", "facebook"]);
      expect(links.map((l) => l.label)).toEqual(["WhatsApp", "Instagram", "TikTok", "Facebook"]);
    });
  });

  describe("F66 PR 2e — Meses desde inicio, nota días medidos, Cómo entran y hora Lima", () => {
    it("Meses disponibles y serie mensual solo incluyen meses desde firstMetricDate", () => {
      const dec13 = new Date("2026-12-13T17:00:00Z");

      // Inicio 8 dic -> solo Dic 2026
      const decMonths = getAvailableMonths(dec13, 12, "2026-12-08");
      expect(decMonths.map((m) => m.key)).toEqual(["2026-12"]);

      // Inicio 15 nov -> Nov 2026 y Dic 2026
      const novMonths = getAvailableMonths(dec13, 12, "2026-11-15");
      expect(novMonths.map((m) => m.key)).toEqual(["2026-12", "2026-11"]);

      // Sin firstMetricDate -> los 12 meses
      expect(getAvailableMonths(dec13, 12, null)).toHaveLength(12);

      const decRange = getMetricsDateRange("month", "2026-12", dec13);
      const summary1Month = computeStoreMetricsSummary(
        {
          daily: [{ metric_date: "2026-12-08", store_views: 30, whatsapp_clicks: 5 }],
          products: [],
          sources: [],
          searches: [],
          firstMetricDate: "2026-12-08",
        },
        decRange,
        [],
        dec13,
      );
      expect(summary1Month.monthlySeries.map((m) => m.monthKey)).toEqual(["2026-12"]);

      const summary2Months = computeStoreMetricsSummary(
        {
          daily: [
            { metric_date: "2026-11-20", store_views: 40, whatsapp_clicks: 6 },
            { metric_date: "2026-12-10", store_views: 55, whatsapp_clicks: 9 },
          ],
          products: [],
          sources: [],
          searches: [],
          firstMetricDate: "2026-11-20",
        },
        decRange,
        [],
        dec13,
      );
      expect(summary2Months.monthlySeries.map((m) => m.monthKey)).toEqual(["2026-11", "2026-12"]);
    });

    it("Nota de días medidos en 7d y 30d cuando el período empieza antes de firstMetricDate", () => {
      const dec13 = new Date("2026-12-13T17:00:00Z");
      const r7 = getMetricsDateRange("7d", undefined, dec13); // 2026-12-07..2026-12-13
      const r30 = getMetricsDateRange("30d", undefined, dec13); // 2026-11-14..2026-12-13
      const rMonth = getMetricsDateRange("month", "2026-12", dec13);

      // Inicio 8 dic -> 6 días medidos en 7d y 30d
      expect(getPartialMeasuredDaysInfo(r7, "2026-12-08")).toEqual({
        daysCount: 6,
        firstMetricDate: "2026-12-08",
        message: "Solo hay 6 días medidos (desde el 8 de dic)",
      });
      expect(getPartialMeasuredDaysInfo(r30, "2026-12-08")?.message).toBe(
        "Solo hay 6 días medidos (desde el 8 de dic)",
      );

      // Inicio hoy (13 dic) -> singular "1 día medido"
      expect(getPartialMeasuredDaysInfo(r7, "2026-12-13")?.message).toBe(
        "Solo hay 1 día medido (desde el 13 de dic)",
      );

      // Inicio 1 dic -> 7d completo (null), 30d parcial (13 días)
      expect(getPartialMeasuredDaysInfo(r7, "2026-12-01")).toBeNull();
      expect(getPartialMeasuredDaysInfo(r30, "2026-12-01")?.message).toBe(
        "Solo hay 13 días medidos (desde el 1 de dic)",
      );

      // En "Por mes" nunca aplica
      expect(getPartialMeasuredDaysInfo(rMonth, "2026-12-08")).toBeNull();
    });

    it("'Cómo entran': oculto si 100% catálogo y visible si hay visitas desde Link en Bio", () => {
      const dec13 = new Date("2026-12-13T17:00:00Z");
      const r7 = getMetricsDateRange("7d", undefined, dec13);

      const onlyCatalog = computeStoreMetricsSummary(
        {
          daily: [{ metric_date: "2026-12-13", store_views: 20, whatsapp_clicks: 3 }],
          products: [],
          sources: [
            { source: "directo", device: "celular", entry: "catalogo", visits: 20, bio_views: 0, whatsapp_clicks: 3 },
          ],
          searches: [],
        },
        r7,
        [],
        dec13,
      );
      expect(shouldShowEntriesBreakdown(onlyCatalog.entries)).toBe(false);
      expect(shouldShowEntriesBreakdown([])).toBe(false);

      const withBio = computeStoreMetricsSummary(
        {
          daily: [{ metric_date: "2026-12-13", store_views: 25, bio_views: 10, whatsapp_clicks: 4 }],
          products: [],
          sources: [
            { source: "instagram", device: "celular", entry: "bio", visits: 10, bio_views: 10, whatsapp_clicks: 2 },
            { source: "directo", device: "celular", entry: "catalogo", visits: 15, bio_views: 0, whatsapp_clicks: 2 },
          ],
          searches: [],
        },
        r7,
        [],
        dec13,
      );
      expect(shouldShowEntriesBreakdown(withBio.entries)).toBe(true);
      expect(withBio.entries.map((e) => e.label)).toEqual([
        "Directo a tu catálogo",
        "Desde tu página de enlaces (Link en Bio)",
      ]);
    });

    it("formatLimaTimeHHMM formatea siempre en America/Lima 24h", () => {
      expect(formatLimaTimeHHMM(new Date("2026-12-13T17:05:00Z"))).toBe("12:05");
      expect(formatLimaTimeHHMM(new Date("2026-12-14T05:05:00Z"))).toBe("00:05");
    });
  });
});
