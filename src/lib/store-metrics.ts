/**
 * @file store-metrics.ts
 * @description Lógica pura, compuerta por plan, rangos en zona horaria Lima (`America/Lima`),
 * agregaciones y consultas paginadas (`.range()`) para la página `/admin/metricas` (F66 PR 2).
 *
 * Reglas clave:
 * - Cero embeds en PostgREST: los top productos se cruzan en memoria con `store.products`
 *   y los productos borrados se omiten.
 * - Paginación defensiva `.range(offset, offset + 999)` para no truncar tiendas grandes
 *   como `jhoselynperu` (~105 filas/día en `store_product_metrics_daily`).
 * - Fechas calendario siempre en `America/Lima` (alineadas con `record_store_event`).
 */

import { getStoreAccessState, type AppConfigState } from "@/lib/access-state";
import { getLimaDateKey } from "@/lib/bono-navideno";
import { getThumbnailUrl } from "@/lib/image-utils";
import { buildPublicStoreUrl } from "@/lib/plan-panel-state";
import { supabase } from "@/lib/supabase";
import { getEffectivePlan, type Product, type Store } from "@/lib/types";

export type MetricsAccessTier = "locked" | "basic" | "full";
export type MetricsPeriod = "7d" | "30d" | "month";

export const METRICS_PAGE_SIZE = 1000;
export const METRICS_MAX_PAGES = 10;

export interface StoreMetricsDailyRow {
  metric_date: string;
  store_views: number;
  bio_views?: number;
  product_views?: number;
  add_to_cart?: number;
  whatsapp_clicks: number;
  orders_sent?: number;
  orders_items?: number;
  orders_value?: number | string;
}

export interface StoreProductMetricsRow {
  product_id: string;
  product_views: number;
  add_to_cart: number;
  whatsapp_clicks: number;
}

export interface StoreSourceDailyRow {
  metric_date?: string;
  source: string;
  device: string;
  entry: string;
  visits: number;
  bio_views: number;
  whatsapp_clicks: number;
}

export interface StoreSearchDailyRow {
  metric_date?: string;
  term: string;
  searches: number;
  zero_results: number;
}

export interface MonthOption {
  key: string; // YYYY-MM
  label: string; // ej. "Dic 2026"
  from: string; // YYYY-MM-01
  to: string; // YYYY-MM-DD (recortado a hoy Lima si es mes actual)
}

export interface MetricsDateRange {
  period: MetricsPeriod;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  /** Fecha inicial para leer `store_metrics_daily` (incluye período anterior o tendencia mensual). */
  dailyFetchFrom: string;
  selectedMonth?: string;
  /** True cuando `period === "month"` y el mes seleccionado es el mes en curso (comparación 1..D vs 1..min(D, último día del mes anterior)). */
  isCurrentMonthPartial?: boolean;
}

export interface KpiMetric {
  value: number;
  previous: number;
  deltaPct: number | null;
}

export interface DailySeriesPoint {
  dateKey: string;
  label: string;
  storeViews: number;
  bioViews: number;
  productViews: number;
  addToCart: number;
  whatsappClicks: number;
  ordersSent: number;
  ordersValue: number;
}

export interface MonthlySeriesPoint {
  monthKey: string;
  label: string;
  storeViews: number;
  whatsappClicks: number;
  ordersSent: number;
  ordersValue: number;
}

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
  pct: number;
  whatsappClicks?: number;
}

export interface TopProductItem {
  productId: string;
  name: string;
  imageUrl: string;
  productViews: number;
  addToCart: number;
  whatsappClicks: number;
}

export interface ZeroResultSearchItem {
  term: string;
  zeroResults: number;
  searches: number;
}

export interface FunnelStep {
  key: "visits" | "product_views" | "add_to_cart" | "orders_sent";
  label: string;
  count: number;
  pctOfVisits: number;
}

export interface UtmShareLink {
  id: "whatsapp" | "instagram" | "tiktok" | "facebook";
  label: string;
  url: string;
}

export interface TodayRecommendation {
  id: "zero_searches" | "high_direct" | "share_catalog";
  title: string;
  description: string;
  actionType: "link_products" | "scroll_links" | "copy_store_link";
  actionLabel: string;
  term?: string;
  count?: number;
  directPct?: number;
}

export interface StoreMetricsPayload {
  daily: StoreMetricsDailyRow[];
  products: StoreProductMetricsRow[];
  sources: StoreSourceDailyRow[];
  searches: StoreSearchDailyRow[];
  /** Primer `metric_date` registrado para la tienda en `store_metrics_daily` (1 consulta, `limit 1`). */
  firstMetricDate?: string | null;
}

export interface StoreMetricsSummary {
  hasAnyDataInPeriod: boolean;
  /** Primer día con métricas registradas para la tienda (`YYYY-MM-DD`), o `null` si no hay filas. */
  firstMetricDate: string | null;
  /** True cuando el mes seleccionado termina completamente antes de `firstMetricDate`. */
  isBeforeFirstMetricDate: boolean;
  /** Fecha inicial efectiva usada para construir `dailySeries` (recortada a `firstMetricDate` si aplica). */
  dailySeriesFrom: string;
  kpis: {
    storeViews: KpiMetric;
    productViews: KpiMetric;
    addToCart: KpiMetric;
    whatsappClicks: KpiMetric;
    ordersSent: KpiMetric;
    ordersItems: KpiMetric;
    ordersValue: KpiMetric;
    bioViews: KpiMetric;
  };
  dailySeries: DailySeriesPoint[];
  monthlySeries: MonthlySeriesPoint[];
  sources: BreakdownItem[];
  devices: BreakdownItem[];
  entries: BreakdownItem[];
  topViewedProducts: TopProductItem[];
  topCartProducts: TopProductItem[];
  leastViewedProducts: TopProductItem[];
  zeroResultSearches: ZeroResultSearchItem[];
  funnel: FunnelStep[];
}

// ============================================================================
// Compuerta por plan, estado de acceso y prueba (trial)
// ============================================================================

export function getMetricsAccessTier(
  store: Store | null | undefined,
  appConfig: AppConfigState = { pausaActiva: false, pausaDesde: null, semillaFin: null },
  now: Date = new Date(),
): MetricsAccessTier {
  if (!store) return "locked";
  if (store.active === false) return "locked";
  if (store.subscriptionStatus === "cancelled") return "locked";

  const accessState = getStoreAccessState(store, appConfig, now);
  if (accessState === "pausa") return "locked";

  const effectivePlan = getEffectivePlan(store);
  if (effectivePlan === "semilla") return "locked";
  if (effectivePlan === "emprendedor") return "basic";
  if (effectivePlan === "pro" || effectivePlan === "ilimitado") return "full";

  return "locked";
}

// ============================================================================
// Zona horaria Lima (`America/Lima`) y rangos de fechas calendario
// ============================================================================

const SHORT_MONTHS_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split("-").map(Number);
  return { year: y, month: m, day: d };
}

function formatUtcDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatUtcDateKey(dt);
}

function getLastDayOfMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function formatShortDateLabel(dateKey: string): string {
  const { month, day } = parseDateKey(dateKey);
  const mName = SHORT_MONTHS_ES[month - 1] || "";
  return `${day} ${mName}`;
}

/**
 * Formatea una fecha `YYYY-MM-DD` en español corto con "de": ej. `"2026-12-08"` -> `"8 de dic"`.
 */
export function formatDayMonthEs(dateKey: string): string {
  const { month, day } = parseDateKey(dateKey);
  const mName = SHORT_MONTHS_ES[(month || 1) - 1] || "";
  return `${day} de ${mName}`;
}

/**
 * Formatea un rango `YYYY-MM-DD`..`YYYY-MM-DD` en español humano:
 * - Mismo mes: `"Del 5 al 11 de dic"`
 * - Distinto mes: `"Del 28 de nov al 4 de dic"`
 */
export function formatDateRangeLabel(from: string, to: string): string {
  const f = parseDateKey(from);
  const t = parseDateKey(to);
  const fMonth = SHORT_MONTHS_ES[(f.month || 1) - 1] || "";
  const tMonth = SHORT_MONTHS_ES[(t.month || 1) - 1] || "";
  if (f.year === t.year && f.month === t.month) {
    return `Del ${f.day} al ${t.day} de ${tMonth}`;
  }
  return `Del ${f.day} de ${fMonth} al ${t.day} de ${tMonth}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const mName = SHORT_MONTHS_ES[(m || 1) - 1] || "";
  const capitalized = mName ? mName.charAt(0).toUpperCase() + mName.slice(1) : "";
  return `${capitalized} ${y}`;
}

export function getAvailableMonths(
  now: Date = new Date(),
  count = 12,
  firstMetricDate?: string | null,
): MonthOption[] {
  const todayLima = getLimaDateKey(now);
  const { year, month } = parseDateKey(todayLima);
  const months: MonthOption[] = [];

  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(year, month - 1 - i, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const key = `${y}-${String(m).padStart(2, "0")}`;
    const from = `${key}-01`;
    const lastDay = getLastDayOfMonth(y, m);
    const fullEnd = `${key}-${String(lastDay).padStart(2, "0")}`;
    const to = i === 0 && fullEnd > todayLima ? todayLima : fullEnd;

    months.push({
      key,
      label: formatMonthLabel(key),
      from,
      to,
    });
  }

  if (typeof firstMetricDate === "string" && /^\d{4}-\d{2}/.test(firstMetricDate.trim())) {
    const minMonthKey = firstMetricDate.trim().slice(0, 7);
    const filtered = months.filter((m) => m.key >= minMonthKey);
    return filtered.length > 0 ? filtered : months.slice(0, 1);
  }

  return months;
}

export interface PartialMeasuredDaysInfo {
  daysCount: number;
  firstMetricDate: string;
  message: string;
}

/**
 * Si el período elegido (7d o 30d) empieza antes de `firstMetricDate`, devuelve la cantidad
 * real de días medidos y el aviso para mostrar debajo de las pestañas.
 */
export function getPartialMeasuredDaysInfo(
  range: Pick<MetricsDateRange, "period" | "from" | "to">,
  firstMetricDate: string | null | undefined,
): PartialMeasuredDaysInfo | null {
  if (range.period === "month") return null;
  if (!firstMetricDate || !/^\d{4}-\d{2}-\d{2}$/.test(firstMetricDate)) return null;
  if (range.from >= firstMetricDate || firstMetricDate > range.to) return null;

  const start = parseDateKey(firstMetricDate);
  const end = parseDateKey(range.to);
  const startMs = Date.UTC(start.year, start.month - 1, start.day);
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  const daysCount = Math.floor((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
  if (!Number.isFinite(daysCount) || daysCount <= 0) return null;

  const sinceLabel = formatDayMonthEs(firstMetricDate);
  const message =
    daysCount === 1
      ? `Solo hay 1 día medido (desde el ${sinceLabel})`
      : `Solo hay ${daysCount} días medidos (desde el ${sinceLabel})`;

  return {
    daysCount,
    firstMetricDate,
    message,
  };
}

/**
 * Formatea una hora en zona horaria Lima (`America/Lima`) como `HH:mm` (24h).
 */
export function formatLimaTimeHHMM(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Lima",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const rawHour = parts.find((p) => p.type === "hour")?.value || "00";
  const hour = rawHour === "24" ? "00" : rawHour;
  const minute = parts.find((p) => p.type === "minute")?.value || "00";
  return `${hour}:${minute}`;
}

export function getMetricsDateRange(
  period: MetricsPeriod,
  selectedMonth?: string,
  now: Date = new Date(),
): MetricsDateRange {
  const todayLima = getLimaDateKey(now);

  if (period === "7d") {
    const from = shiftDateKey(todayLima, -6);
    const prevTo = shiftDateKey(from, -1);
    const prevFrom = shiftDateKey(prevTo, -6);
    return {
      period,
      from,
      to: todayLima,
      prevFrom,
      prevTo,
      dailyFetchFrom: prevFrom,
    };
  }

  if (period === "30d") {
    const from = shiftDateKey(todayLima, -29);
    const prevTo = shiftDateKey(from, -1);
    const prevFrom = shiftDateKey(prevTo, -29);
    return {
      period,
      from,
      to: todayLima,
      prevFrom,
      prevTo,
      dailyFetchFrom: prevFrom,
    };
  }

  // period === "month": tendencia de los últimos 12 meses + desglose del mes seleccionado (≤ 31 días)
  const available = getAvailableMonths(now, 12);
  const chosen = available.find((m) => m.key === selectedMonth) || available[0];
  const [y, m] = chosen.key.split("-").map(Number);

  const currentMonthKey = todayLima.slice(0, 7);
  const isCurrentMonthPartial = chosen.key === currentMonthKey;

  const prevMonthDate = new Date(Date.UTC(y, m - 2, 1));
  const prevY = prevMonthDate.getUTCFullYear();
  const prevM = prevMonthDate.getUTCMonth() + 1;
  const prevKey = `${prevY}-${String(prevM).padStart(2, "0")}`;
  const prevLastDay = getLastDayOfMonth(prevY, prevM);
  const prevFrom = `${prevKey}-01`;

  let prevTo: string;
  if (isCurrentMonthPartial) {
    const { day: currentDay } = parseDateKey(todayLima);
    const clampedPrevDay = Math.min(currentDay, prevLastDay);
    prevTo = `${prevKey}-${String(clampedPrevDay).padStart(2, "0")}`;
  } else {
    prevTo = `${prevKey}-${String(prevLastDay).padStart(2, "0")}`;
  }

  const oldestTrend = available[available.length - 1]?.from || prevFrom;
  const dailyFetchFrom = oldestTrend < prevFrom ? oldestTrend : prevFrom;

  return {
    period,
    from: chosen.from,
    to: chosen.to,
    prevFrom,
    prevTo,
    dailyFetchFrom,
    selectedMonth: chosen.key,
    isCurrentMonthPartial,
  };
}

// ============================================================================
// Cálculos puros y agregaciones
// ============================================================================

function toNumber(v: number | string | null | undefined): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function computeKpiMetric(current: number, previous: number): KpiMetric {
  if (previous <= 0) {
    return { value: current, previous, deltaPct: null };
  }
  const deltaPct = Math.round(((current - previous) / previous) * 100);
  return { value: current, previous, deltaPct };
}

const SOURCE_LABELS: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  google: "Google",
  qr: "Código QR",
  directo: "Directo",
  otro: "Otro",
};

const DEVICE_LABELS: Record<string, string> = {
  celular: "Celular",
  pc: "Computadora",
  tablet: "Tablet",
  otro: "Otro",
};

const ENTRY_LABELS: Record<string, string> = {
  bio: "Desde tu página de enlaces (Link en Bio)",
  catalogo: "Directo a tu catálogo",
};

/**
 * Muestra "Cómo entran" solo si hay visitas desde Link en Bio;
 * si el 100% entró directo al catálogo (o no hay datos), se oculta.
 */
export function shouldShowEntriesBreakdown(entries: BreakdownItem[]): boolean {
  return entries.some((item) => item.key === "bio" && item.count > 0);
}

function buildBreakdown(
  counts: Map<string, { count: number; whatsappClicks: number }>,
  labels: Record<string, string>,
): BreakdownItem[] {
  const entries = Array.from(counts.entries())
    .filter(([, val]) => val.count > 0)
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]));

  const total = entries.reduce((sum, [, val]) => sum + val.count, 0);
  if (total <= 0) return [];

  return entries.map(([key, val]) => ({
    key,
    label: labels[key] || key,
    count: val.count,
    pct: Math.round((val.count / total) * 100),
    whatsappClicks: val.whatsappClicks,
  }));
}

export function buildDailySeries(
  rows: StoreMetricsDailyRow[],
  from: string,
  to: string,
): DailySeriesPoint[] {
  const byDate = new Map<string, StoreMetricsDailyRow>();
  for (const row of rows) {
    if (row.metric_date >= from && row.metric_date <= to) {
      byDate.set(row.metric_date, row);
    }
  }

  const series: DailySeriesPoint[] = [];
  let cursor = from;
  let guard = 0;
  while (cursor <= to && guard < 400) {
    const row = byDate.get(cursor);
    series.push({
      dateKey: cursor,
      label: formatShortDateLabel(cursor),
      storeViews: toNumber(row?.store_views),
      bioViews: toNumber(row?.bio_views),
      productViews: toNumber(row?.product_views),
      addToCart: toNumber(row?.add_to_cart),
      whatsappClicks: toNumber(row?.whatsapp_clicks),
      ordersSent: toNumber(row?.orders_sent),
      ordersValue: Math.round(toNumber(row?.orders_value) * 100) / 100,
    });
    cursor = shiftDateKey(cursor, 1);
    guard += 1;
  }

  return series;
}

export function buildMonthlySeries(
  rows: StoreMetricsDailyRow[],
  now: Date = new Date(),
  monthsCount = 6,
  firstMetricDate?: string | null,
): MonthlySeriesPoint[] {
  const months = getAvailableMonths(now, monthsCount, firstMetricDate).reverse();
  const buckets = new Map<string, MonthlySeriesPoint>();
  for (const m of months) {
    buckets.set(m.key, {
      monthKey: m.key,
      label: m.label,
      storeViews: 0,
      whatsappClicks: 0,
      ordersSent: 0,
      ordersValue: 0,
    });
  }

  for (const row of rows) {
    const key = row.metric_date.slice(0, 7);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.storeViews += toNumber(row.store_views);
    bucket.whatsappClicks += toNumber(row.whatsapp_clicks);
    bucket.ordersSent += toNumber(row.orders_sent);
    bucket.ordersValue =
      Math.round((bucket.ordersValue + toNumber(row.orders_value)) * 100) / 100;
  }

  return Array.from(buckets.values());
}

/**
 * Cruza `store_product_metrics_daily` en memoria con `store.products` (0 embeds).
 * Los productos que ya fueron borrados (no existen en `store.products`) se omiten.
 */
export function buildTopProducts(
  rows: StoreProductMetricsRow[],
  storeProducts: Product[],
  limit = 6,
): { topViewed: TopProductItem[]; topCart: TopProductItem[] } {
  const productMap = new Map<string, Product>();
  for (const p of storeProducts) {
    productMap.set(p.id, p);
  }

  const totals = new Map<
    string,
    { productViews: number; addToCart: number; whatsappClicks: number }
  >();

  for (const row of rows) {
    if (!productMap.has(row.product_id)) continue; // Omitir productos borrados
    const acc = totals.get(row.product_id) || {
      productViews: 0,
      addToCart: 0,
      whatsappClicks: 0,
    };
    acc.productViews += toNumber(row.product_views);
    acc.addToCart += toNumber(row.add_to_cart);
    acc.whatsappClicks += toNumber(row.whatsapp_clicks);
    totals.set(row.product_id, acc);
  }

  const items: TopProductItem[] = [];
  for (const [productId, acc] of totals.entries()) {
    const product = productMap.get(productId);
    if (!product) continue;
    const rawImage = product.image || "";
    const imageUrl = rawImage ? getThumbnailUrl(rawImage) : "/images/sin-foto.svg";
    items.push({
      productId,
      name: product.name,
      imageUrl,
      productViews: acc.productViews,
      addToCart: acc.addToCart,
      whatsappClicks: acc.whatsappClicks,
    });
  }

  const topViewed = [...items]
    .filter((it) => it.productViews > 0)
    .sort((a, b) => b.productViews - a.productViews || b.addToCart - a.addToCart)
    .slice(0, limit);

  const topCart = [...items]
    .filter((it) => it.addToCart > 0)
    .sort((a, b) => b.addToCart - a.addToCart || b.productViews - a.productViews)
    .slice(0, limit);

  return { topViewed, topCart };
}

/**
 * Devuelve los `limit` productos **visibles** con menos vistas en el período (incluye 0 vistas),
 * excluyendo los IDs que ya aparecen en "Productos más vistos" (`excludeProductIds`),
 * cruzando `storeProducts` ya cargados en memoria contra `store_product_metrics_daily` (0 consultas nuevas).
 */
export function buildLeastViewedProducts(
  rows: StoreProductMetricsRow[],
  storeProducts: Product[],
  limit = 5,
  excludeProductIds?: Iterable<string>,
): TopProductItem[] {
  const excluded = excludeProductIds ? new Set(excludeProductIds) : null;
  const totals = new Map<
    string,
    { productViews: number; addToCart: number; whatsappClicks: number }
  >();

  for (const row of rows) {
    const acc = totals.get(row.product_id) || {
      productViews: 0,
      addToCart: 0,
      whatsappClicks: 0,
    };
    acc.productViews += toNumber(row.product_views);
    acc.addToCart += toNumber(row.add_to_cart);
    acc.whatsappClicks += toNumber(row.whatsapp_clicks);
    totals.set(row.product_id, acc);
  }

  const visibleProducts = storeProducts.filter(
    (p) => p.visible !== false && !(excluded && excluded.has(p.id)),
  );

  const items: TopProductItem[] = visibleProducts.map((product) => {
    const acc = totals.get(product.id);
    const rawImage = product.image || "";
    const imageUrl = rawImage ? getThumbnailUrl(rawImage) : "/images/sin-foto.svg";
    return {
      productId: product.id,
      name: product.name,
      imageUrl,
      productViews: acc?.productViews ?? 0,
      addToCart: acc?.addToCart ?? 0,
      whatsappClicks: acc?.whatsappClicks ?? 0,
    };
  });

  return items
    .sort(
      (a, b) =>
        a.productViews - b.productViews ||
        a.addToCart - b.addToCart ||
        a.name.localeCompare(b.name, "es"),
    )
    .slice(0, limit);
}

/**
 * Línea "¿Voy bien?" bajo las tarjetas KPI cuando hay al menos 10 visitas en el período.
 * Devuelve `null` si `storeViews < 10`.
 */
export function buildWhatsappRateHint(
  storeViews: number,
  whatsappClicks: number,
): string | null {
  if (!Number.isFinite(storeViews) || storeViews < 10) return null;
  const safeClicks =
    Number.isFinite(whatsappClicks) && whatsappClicks > 0 ? Math.round(whatsappClicks) : 0;
  if (storeViews < 100) {
    return `De tus ${Math.round(storeViews)} visitas, ${safeClicks} te escribieron por WhatsApp.`;
  }
  const per100 = Math.min(100, Math.round((safeClicks / storeViews) * 100));
  return `De cada 100 visitas, ${per100} te escribieron por WhatsApp.`;
}

/**
 * Reglas simples en frontend para el bloque "Qué te conviene hacer hoy" (Pro/prueba, máximo 2 tarjetas):
 * a) Si hay búsquedas sin resultados -> sugerir subir el término más buscado.
 * b) Si Directo > 40% y visitas >= 20 -> texto neutral y botón "Ver mis enlaces".
 * c) Si visitas > 0 y < 20 y sin búsquedas sin resultados -> tarjeta "Comparte tu catálogo" con botón copiar.
 */
export function buildTodayRecommendations(
  summary: Pick<StoreMetricsSummary, "zeroResultSearches" | "sources" | "kpis">,
): TodayRecommendation[] {
  const recommendations: TodayRecommendation[] = [];

  if (summary.zeroResultSearches.length > 0) {
    const top = summary.zeroResultSearches[0];
    const count = top.zeroResults;
    recommendations.push({
      id: "zero_searches",
      title:
        count === 1
          ? `1 persona buscó «${top.term}» y no lo encontró`
          : `${count} personas buscaron «${top.term}» y no lo encontraron`,
      description: "Si lo vendes o puedes conseguirlo, súbelo a tu catálogo para no perder esas ventas.",
      actionType: "link_products",
      actionLabel: "Subir producto",
      term: top.term,
      count,
    });
  }

  const views = summary.kpis.storeViews.value;
  const directSource = summary.sources.find((s) => s.key === "directo");
  if (views >= 20 && directSource && directSource.pct > 40) {
    recommendations.push({
      id: "high_direct",
      title: `El ${directSource.pct}% de tus visitas llegan como «Directo»`,
      description:
        "Abrieron tu enlace directo o desde un lugar que no muestra el origen. Instagram, Facebook, TikTok, tus QR y los botones de WhatsApp de DIZI se detectan solos.",
      actionType: "scroll_links",
      actionLabel: "Ver mis enlaces",
      directPct: directSource.pct,
    });
  }

  if (recommendations.length === 0 && views > 0 && views < 20 && summary.zeroResultSearches.length === 0) {
    recommendations.push({
      id: "share_catalog",
      title: "Comparte tu catálogo",
      description:
        "Aún tienes pocas visitas en este período. Comparte tu enlace por WhatsApp o en tus redes para atraer más clientes.",
      actionType: "copy_store_link",
      actionLabel: "Copiar enlace de mi tienda",
    });
  }

  return recommendations.slice(0, 2);
}

export function buildZeroResultSearches(
  rows: StoreSearchDailyRow[],
  limit = 10,
): ZeroResultSearchItem[] {
  const byTerm = new Map<string, { zeroResults: number; searches: number }>();

  for (const row of rows) {
    const term = (row.term || "").trim();
    if (!term) continue;
    const z = toNumber(row.zero_results);
    const s = toNumber(row.searches);
    if (z <= 0) continue;
    const prev = byTerm.get(term) || { zeroResults: 0, searches: 0 };
    prev.zeroResults += z;
    prev.searches += s;
    byTerm.set(term, prev);
  }

  return Array.from(byTerm.entries())
    .map(([term, v]) => ({
      term,
      zeroResults: v.zeroResults,
      searches: v.searches,
    }))
    .sort((a, b) => b.zeroResults - a.zeroResults || b.searches - a.searches || a.term.localeCompare(b.term))
    .slice(0, limit);
}

export function buildUtmShareLinks(slug: string, origin?: string): UtmShareLink[] {
  const base = buildPublicStoreUrl(slug, origin);
  return [
    { id: "whatsapp", label: "WhatsApp", url: `${base}?utm_source=whatsapp` },
    { id: "instagram", label: "Instagram", url: `${base}?utm_source=instagram` },
    { id: "tiktok", label: "TikTok", url: `${base}?utm_source=tiktok` },
    { id: "facebook", label: "Facebook", url: `${base}?utm_source=facebook` },
  ];
}

function pickEarliestMetricDate(
  rows: Array<{ metric_date?: string | null }> | null | undefined,
): string | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  let earliest: string | null = null;
  for (const row of rows) {
    const d = typeof row?.metric_date === "string" ? row.metric_date.trim() : "";
    if (!d) continue;
    if (!earliest || d < earliest) {
      earliest = d;
    }
  }
  return earliest;
}

export function computeStoreMetricsSummary(
  payload: StoreMetricsPayload,
  range: MetricsDateRange,
  storeProducts: Product[],
  now: Date = new Date(),
): StoreMetricsSummary {
  const sumPeriod = (from: string, to: string) => {
    let storeViews = 0;
    let bioViews = 0;
    let productViews = 0;
    let addToCart = 0;
    let whatsappClicks = 0;
    let ordersSent = 0;
    let ordersItems = 0;
    let ordersValue = 0;

    for (const row of payload.daily) {
      if (row.metric_date < from || row.metric_date > to) continue;
      storeViews += toNumber(row.store_views);
      bioViews += toNumber(row.bio_views);
      productViews += toNumber(row.product_views);
      addToCart += toNumber(row.add_to_cart);
      whatsappClicks += toNumber(row.whatsapp_clicks);
      ordersSent += toNumber(row.orders_sent);
      ordersItems += toNumber(row.orders_items);
      ordersValue += toNumber(row.orders_value);
    }

    return {
      storeViews,
      bioViews,
      productViews,
      addToCart,
      whatsappClicks,
      ordersSent,
      ordersItems,
      ordersValue: Math.round(ordersValue * 100) / 100,
    };
  };

  const curr = sumPeriod(range.from, range.to);
  const prev = sumPeriod(range.prevFrom, range.prevTo);

  const firstMetricDate =
    payload.firstMetricDate !== undefined
      ? payload.firstMetricDate
      : pickEarliestMetricDate(payload.daily);

  const isBeforeFirstMetricDate = Boolean(
    firstMetricDate && range.period === "month" && range.to < firstMetricDate,
  );

  // En gráfico diario, empezar en `firstMetricDate` si es posterior al inicio del período
  // (no mostrar días en 0 previos al inicio de medición).
  const dailySeriesFrom =
    firstMetricDate && firstMetricDate > range.from && firstMetricDate <= range.to
      ? firstMetricDate
      : range.from;

  const dailySeries = buildDailySeries(payload.daily, dailySeriesFrom, range.to);
  const monthlySeries = buildMonthlySeries(payload.daily, now, 6, firstMetricDate);

  // Desglose de fuentes, dispositivo y entrada (usando `visits` del catálogo, o `bio_views` si aún solo hubo Bio)
  const totalSourceVisits = payload.sources.reduce((s, r) => s + toNumber(r.visits), 0);
  const useBioFallback = totalSourceVisits === 0;

  const sourceMap = new Map<string, { count: number; whatsappClicks: number }>();
  const deviceMap = new Map<string, { count: number; whatsappClicks: number }>();
  const entryMap = new Map<string, { count: number; whatsappClicks: number }>();

  const bump = (
    map: Map<string, { count: number; whatsappClicks: number }>,
    key: string,
    count: number,
    wa: number,
  ) => {
    const prevVal = map.get(key) || { count: 0, whatsappClicks: 0 };
    prevVal.count += count;
    prevVal.whatsappClicks += wa;
    map.set(key, prevVal);
  };

  for (const row of payload.sources) {
    const count = useBioFallback ? toNumber(row.bio_views) : toNumber(row.visits);
    const wa = toNumber(row.whatsapp_clicks);
    if (count <= 0 && wa <= 0) continue;
    bump(sourceMap, row.source || "directo", count, wa);
    bump(deviceMap, row.device || "otro", count, wa);
    bump(entryMap, row.entry || "catalogo", count, wa);
  }

  const sources = buildBreakdown(sourceMap, SOURCE_LABELS);
  const devices = buildBreakdown(deviceMap, DEVICE_LABELS);
  const entries = buildBreakdown(entryMap, ENTRY_LABELS);

  const { topViewed, topCart } = buildTopProducts(payload.products, storeProducts, 6);
  const leastViewedProducts = buildLeastViewedProducts(
    payload.products,
    storeProducts,
    5,
    topViewed.map((p) => p.productId),
  );
  const zeroResultSearches = buildZeroResultSearches(payload.searches, 10);

  const baseVisits = Math.max(curr.storeViews, 0);
  const pct = (n: number) =>
    baseVisits > 0 ? Math.min(100, Math.round((n / baseVisits) * 100)) : 0;

  const funnelOrdersCount = Math.min(curr.ordersSent, curr.addToCart);

  const funnel: FunnelStep[] = [
    {
      key: "visits",
      label: "Visitas al catálogo",
      count: curr.storeViews,
      pctOfVisits: curr.storeViews > 0 ? 100 : 0,
    },
    {
      key: "product_views",
      label: "Productos vistos",
      count: curr.productViews,
      pctOfVisits: pct(curr.productViews),
    },
    {
      key: "add_to_cart",
      label: "Agregados al carrito",
      count: curr.addToCart,
      pctOfVisits: pct(curr.addToCart),
    },
    {
      key: "orders_sent",
      label: "Pedidos enviados",
      count: funnelOrdersCount,
      pctOfVisits: pct(funnelOrdersCount),
    },
  ];

  const hasAnyDataInPeriod =
    !isBeforeFirstMetricDate &&
    (curr.storeViews > 0 ||
      curr.bioViews > 0 ||
      curr.productViews > 0 ||
      curr.addToCart > 0 ||
      curr.whatsappClicks > 0 ||
      curr.ordersSent > 0 ||
      zeroResultSearches.length > 0);

  return {
    hasAnyDataInPeriod,
    firstMetricDate,
    isBeforeFirstMetricDate,
    dailySeriesFrom,
    kpis: {
      storeViews: computeKpiMetric(curr.storeViews, prev.storeViews),
      productViews: computeKpiMetric(curr.productViews, prev.productViews),
      addToCart: computeKpiMetric(curr.addToCart, prev.addToCart),
      whatsappClicks: computeKpiMetric(curr.whatsappClicks, prev.whatsappClicks),
      ordersSent: computeKpiMetric(curr.ordersSent, prev.ordersSent),
      ordersItems: computeKpiMetric(curr.ordersItems, prev.ordersItems),
      ordersValue: computeKpiMetric(curr.ordersValue, prev.ordersValue),
      bioViews: computeKpiMetric(curr.bioViews, prev.bioViews),
    },
    dailySeries,
    monthlySeries,
    sources,
    devices,
    entries,
    topViewedProducts: topViewed,
    topCartProducts: topCart,
    leastViewedProducts,
    zeroResultSearches,
    funnel,
  };
}

// ============================================================================
// Consultas paginadas a Supabase (`.range()` defensivo, 0 embeds)
// ============================================================================

export async function fetchAllPaginated<T>(
  fetchPage: (from: number, to: number) => Promise<{ data: T[] | null; error: unknown }>,
  pageSize: number = METRICS_PAGE_SIZE,
  maxPages: number = METRICS_MAX_PAGES,
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    all.push(...rows);
    if (rows.length < pageSize) break;
  }
  return all;
}

export async function fetchStoreMetricsData(
  storeId: string,
  tier: MetricsAccessTier,
  range: MetricsDateRange,
): Promise<StoreMetricsPayload> {
  if (tier === "locked") {
    return { daily: [], products: [], sources: [], searches: [], firstMetricDate: null };
  }

  const firstDateQuery = supabase
    .from("store_metrics_daily")
    .select("metric_date")
    .eq("store_id", storeId)
    .order("metric_date", { ascending: true })
    .limit(1);

  if (tier === "basic") {
    const [dailyRes, firstDateRes] = await Promise.all([
      supabase
        .from("store_metrics_daily")
        .select("metric_date, store_views, whatsapp_clicks")
        .eq("store_id", storeId)
        .gte("metric_date", range.dailyFetchFrom)
        .lte("metric_date", range.to)
        .order("metric_date", { ascending: true }),
      firstDateQuery,
    ]);

    if (dailyRes.error) throw dailyRes.error;
    if (firstDateRes.error) throw firstDateRes.error;
    const dailyRows = (dailyRes.data || []) as StoreMetricsDailyRow[];
    const firstMetricDate =
      pickEarliestMetricDate(firstDateRes.data as Array<{ metric_date?: string }>) ??
      pickEarliestMetricDate(dailyRows);

    return {
      daily: dailyRows,
      products: [],
      sources: [],
      searches: [],
      firstMetricDate,
    };
  }

  // tier === "full": 5 consultas en paralelo (con paginación .range() defensiva + primer metric_date limit 1)
  const [dailyRes, firstDateRes, products, sources, searches] = await Promise.all([
    supabase
      .from("store_metrics_daily")
      .select(
        "metric_date, store_views, bio_views, product_views, add_to_cart, whatsapp_clicks, orders_sent, orders_items, orders_value",
      )
      .eq("store_id", storeId)
      .gte("metric_date", range.dailyFetchFrom)
      .lte("metric_date", range.to)
      .order("metric_date", { ascending: true }),

    firstDateQuery,

    fetchAllPaginated<StoreProductMetricsRow>(async (from, to) => {
      const res = await supabase
        .from("store_product_metrics_daily")
        .select("product_id, product_views, add_to_cart, whatsapp_clicks")
        .eq("store_id", storeId)
        .gte("metric_date", range.from)
        .lte("metric_date", range.to)
        .order("metric_date", { ascending: true })
        .order("product_id", { ascending: true })
        .range(from, to);
      return {
        data: (res.data || []) as StoreProductMetricsRow[],
        error: res.error,
      };
    }),

    fetchAllPaginated<StoreSourceDailyRow>(async (from, to) => {
      const res = await supabase
        .from("store_source_daily")
        .select("metric_date, source, device, entry, visits, bio_views, whatsapp_clicks")
        .eq("store_id", storeId)
        .gte("metric_date", range.from)
        .lte("metric_date", range.to)
        .order("metric_date", { ascending: true })
        .range(from, to);
      return {
        data: (res.data || []) as StoreSourceDailyRow[],
        error: res.error,
      };
    }),

    fetchAllPaginated<StoreSearchDailyRow>(async (from, to) => {
      const res = await supabase
        .from("store_search_daily")
        .select("metric_date, term, searches, zero_results")
        .eq("store_id", storeId)
        .gte("metric_date", range.from)
        .lte("metric_date", range.to)
        .gt("zero_results", 0)
        .order("metric_date", { ascending: true })
        .range(from, to);
      return {
        data: (res.data || []) as StoreSearchDailyRow[],
        error: res.error,
      };
    }),
  ]);

  if (dailyRes.error) throw dailyRes.error;
  if (firstDateRes.error) throw firstDateRes.error;

  const dailyRows = (dailyRes.data || []) as StoreMetricsDailyRow[];
  const firstMetricDate =
    pickEarliestMetricDate(firstDateRes.data as Array<{ metric_date?: string }>) ??
    pickEarliestMetricDate(dailyRows);

  return {
    daily: dailyRows,
    products,
    sources,
    searches,
    firstMetricDate,
  };
}
