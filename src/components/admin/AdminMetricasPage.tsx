/**
 * @file AdminMetricasPage.tsx
 * @description Página "Métricas" del panel de administración (`/admin/metricas`, F66 PR 2).
 *
 * Compuerta por plan:
 * - Semilla / vencida / pausa / cancelada: candado con botón a `/admin/plan` (0 queries a BD).
 * - Emprendedor: visitas + clics a WhatsApp de los últimos 7 días + upsell Pro.
 * - Pro / Ilimitado / Prueba (trial): dashboard completo (7d / 30d / Por mes).
 */

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  Check,
  Copy,
  Eye,
  Lock,
  MessageCircle,
  Package,
  RefreshCw,
  SearchX,
  Share2,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  Globe,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/store";
import { useAppConfig } from "@/lib/access-state";
import { getTrialStatus } from "@/lib/panel-home";
import { handleImageError } from "@/lib/image-utils";
import { PanelHero } from "@/components/admin/PanelHero";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  buildUtmShareLinks,
  computeStoreMetricsSummary,
  fetchStoreMetricsData,
  getAvailableMonths,
  getMetricsAccessTier,
  getMetricsDateRange,
  type BreakdownItem,
  type KpiMetric,
  type MetricsPeriod,
  type StoreMetricsPayload,
  type TopProductItem,
} from "@/lib/store-metrics";

const LazyMetricsCharts = React.lazy(() => import("@/components/admin/MetricsCharts"));

function formatNumber(n: number): string {
  return new Intl.NumberFormat("es-PE").format(Math.round(n));
}

function formatMoney(n: number, currencySymbol: string): string {
  return `${currencySymbol} ${new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)}`;
}

function DeltaPill({ metric, label }: { metric: KpiMetric; label: string }) {
  if (metric.deltaPct === null) {
    return (
      <span className="text-[11px] text-muted-foreground">
        Sin datos {label}
      </span>
    );
  }
  const positive = metric.deltaPct > 0;
  const negative = metric.deltaPct < 0;
  return (
    <span
      className={
        positive
          ? "inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
          : negative
            ? "inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400"
            : "inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground"
      }
    >
      {positive ? (
        <TrendingUp className="h-3.5 w-3.5 shrink-0" />
      ) : negative ? (
        <TrendingDown className="h-3.5 w-3.5 shrink-0" />
      ) : null}
      {positive ? `+${metric.deltaPct}%` : `${metric.deltaPct}%`} vs {label}
    </span>
  );
}

function KpiCard({
  testId,
  title,
  value,
  icon: Icon,
  iconClass,
  metric,
  compareLabel,
  note,
}: {
  testId: string;
  title: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
  metric: KpiMetric;
  compareLabel: string;
  note?: string;
}) {
  return (
    <Card data-testid={testId} className="border-border/70 shadow-xs">
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-muted-foreground">{title}</p>
          <span className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${iconClass}`}>
            <Icon className="h-4 w-4" />
          </span>
        </div>
        <p className="font-heading text-2xl font-bold tracking-tight text-foreground">
          {value}
        </p>
        <div className="flex flex-col gap-0.5">
          <DeltaPill metric={metric} label={compareLabel} />
          {note ? (
            <p className="text-[11px] text-muted-foreground leading-snug">{note}</p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function BreakdownList({
  items,
  emptyText,
}: {
  items: BreakdownItem[];
  emptyText: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground py-2">{emptyText}</p>;
  }
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.key} className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium text-foreground truncate">{item.label}</span>
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">
              {formatNumber(item.count)} ({item.pct}%)
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-dizi-indigo transition-all"
              style={{ width: `${Math.max(4, item.pct)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function TopProductsList({
  items,
  metricKey,
  metricLabel,
  emptyText,
}: {
  items: TopProductItem[];
  metricKey: "productViews" | "addToCart";
  metricLabel: string;
  emptyText: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground py-2">{emptyText}</p>;
  }
  return (
    <ul className="divide-y divide-border/60">
      {items.map((item, idx) => (
        <li key={item.productId} className="py-2.5 flex items-center gap-3">
          <span className="text-xs font-bold text-muted-foreground w-5 text-center shrink-0">
            {idx + 1}
          </span>
          <img
            src={item.imageUrl}
            alt={item.name}
            loading="lazy"
            onError={(e) => handleImageError(e, [item.imageUrl, "/images/sin-foto.svg"])}
            className="h-11 w-11 rounded-lg object-cover border border-border/60 bg-muted shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground truncate">{item.name}</p>
            <p className="text-xs text-muted-foreground">
              {formatNumber(item[metricKey])} {metricLabel}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function UtmShareBlock({ slug }: { slug: string }) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://dizi.idenza.site";

  const links = useMemo(() => buildUtmShareLinks(slug, origin), [slug, origin]);

  const handleCopy = async (id: string, label: string, url: string) => {
    let copied = false;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== "undefined") {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedId(id);
      toast.success(`Enlace para ${label} copiado`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    } else {
      toast.error("No se pudo copiar el enlace");
    }
  };

  return (
    <Card data-testid="metrics-utm-share-block" className="border-border/70">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-heading flex items-center gap-2">
          <Share2 className="h-4 w-4 text-dizi-indigo" />
          Comparte tu enlace con etiqueta
        </CardTitle>
        <CardDescription className="text-xs sm:text-sm">
          Copia y pega cada enlace en su red para ver aquí de dónde llegan tus clientes.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {links.map((item) => {
          const isCopied = copiedId === item.id;
          return (
            <Button
              key={item.id}
              type="button"
              variant="outline"
              data-testid={`copy-utm-${item.id}`}
              onClick={() => handleCopy(item.id, item.label, item.url)}
              className="min-h-[44px] h-auto py-2.5 px-3 justify-between gap-2 text-left"
            >
              <span className="flex flex-col min-w-0">
                <span className="text-sm font-semibold text-foreground">{item.label}</span>
                <span className="text-[11px] text-muted-foreground truncate">
                  ?utm_source={item.id}
                </span>
              </span>
              {isCopied ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 shrink-0">
                  <Check className="h-4 w-4" />
                  Copiado
                </span>
              ) : (
                <Copy className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
            </Button>
          );
        })}
      </CardContent>
    </Card>
  );
}

function MetricsLoadingSkeleton() {
  return (
    <div data-testid="metrics-loading" className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div
            key={n}
            className="h-28 rounded-xl bg-muted/70 animate-pulse border border-border/50"
          />
        ))}
      </div>
      <div className="h-64 rounded-xl bg-muted/70 animate-pulse border border-border/50" />
    </div>
  );
}

export function AdminMetricasPage() {
  const storeId = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === storeId));
  const isValidating = useApp((s) => s.isValidating);
  const appConfig = useAppConfig();

  const availableMonths = useMemo(() => getAvailableMonths(new Date(), 12), []);
  const [period, setPeriod] = useState<MetricsPeriod>("7d");
  const [selectedMonth, setSelectedMonth] = useState<string>(
    availableMonths[0]?.key || "",
  );
  const [payload, setPayload] = useState<StoreMetricsPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tier = useMemo(
    () => getMetricsAccessTier(store, appConfig),
    [store, appConfig],
  );

  // En Emprendedor forzamos siempre 7d
  const effectivePeriod: MetricsPeriod = tier === "basic" ? "7d" : period;

  const range = useMemo(
    () => getMetricsDateRange(effectivePeriod, selectedMonth),
    [effectivePeriod, selectedMonth],
  );

  const loadMetrics = useCallback(async () => {
    if (!store?.id || tier === "locked") {
      setPayload(null);
      setLoading(false);
      setErrorMsg(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchStoreMetricsData(store.id, tier, range);
      setPayload(data);
    } catch (err) {
      console.error("[AdminMetricasPage] Error cargando métricas:", err);
      setErrorMsg("No pudimos cargar tus métricas en este momento. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  }, [store?.id, tier, range]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const summary = useMemo(() => {
    if (!payload || !store) return null;
    return computeStoreMetricsSummary(payload, range, store.products || []);
  }, [payload, range, store]);

  if (!store) {
    return (
      <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
        <div className="h-32 rounded-2xl bg-muted/70 animate-pulse" />
        <MetricsLoadingSkeleton />
        {!isValidating ? (
          <p className="text-sm text-muted-foreground text-center">
            Cargando datos de tu tienda...
          </p>
        ) : null}
      </div>
    );
  }

  const trialStatus = getTrialStatus(store);
  const currencySymbol = "S/";
  const heroBadge =
    tier === "locked"
      ? "Disponible en Emprendedor y Pro"
      : trialStatus.isTrial && trialStatus.daysLeft > 0
        ? `Prueba Pro · ${trialStatus.daysLeft === 1 ? "queda 1 día" : `quedan ${trialStatus.daysLeft} días`}`
        : tier === "basic"
          ? "Plan Emprendedor · últimos 7 días"
          : "Métricas completas";

  const compareLabel =
    effectivePeriod === "7d"
      ? "7 días previos"
      : effectivePeriod === "30d"
        ? "30 días previos"
        : "mes anterior";

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5 pb-24 sm:pb-10">
      <PanelHero
        title="Métricas de tu tienda"
        subtitle="Mira cuántas personas visitan tu catálogo, qué productos les interesan y cuántos te escriben por WhatsApp."
        badge={heroBadge}
      />

      {/* Histórico total acumulado (siempre visible como referencia) */}
      <div
        data-testid="metrics-historical-bar"
        className="rounded-xl border border-border/70 bg-card px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
      >
        <div className="flex items-center gap-2 text-muted-foreground">
          <BarChart3 className="h-4 w-4 text-dizi-indigo shrink-0" />
          <span className="font-semibold text-foreground">Histórico total:</span>
          <span>
            {formatNumber(store.views || 0)} visitas ·{" "}
            {formatNumber(store.whatsappClicks || 0)} clics a WhatsApp
          </span>
        </div>
        {tier !== "locked" ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={loadMetrics}
            disabled={loading}
            className="min-h-[44px] sm:min-h-[36px] text-xs gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        ) : null}
      </div>

      {/* Estado CANDADO: Semilla, vencida, pausa o cancelada */}
      {tier === "locked" ? (
        <Card data-testid="metrics-locked-card" className="border-amber-200 dark:border-amber-900/60 bg-card">
          <CardContent className="p-6 sm:p-8 flex flex-col items-center text-center gap-4">
            <div className="h-14 w-14 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center">
              <Lock className="h-7 w-7" />
            </div>
            <div className="space-y-1.5 max-w-md">
              <h2 className="font-heading text-xl font-bold text-foreground">
                Activa un plan para ver tus métricas por día
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Descubre de dónde llegan tus clientes, qué productos miran más, qué buscan sin
                encontrar y cuántos pedidos te envían por WhatsApp.
              </p>
            </div>
            <ul className="text-left text-sm text-muted-foreground space-y-1.5 max-w-sm w-full bg-muted/40 rounded-xl p-4">
              <li>• Plan Emprendedor: visitas y clics a WhatsApp de los últimos 7 días.</li>
              <li>• Plan Pro e Ilimitado: 30 días, por mes, top productos, fuentes, búsquedas y embudo.</li>
            </ul>
            <Button asChild size="lg" className="min-h-[44px] w-full sm:w-auto px-6 font-semibold">
              <Link to="/admin/plan" data-testid="metrics-locked-cta">
                <Sparkles className="h-4 w-4 mr-2" />
                Ver planes
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Controles de período (Pro/Ilimitado/Trial) */}
          {tier === "full" ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Período de métricas"
                className="inline-flex rounded-xl bg-muted p-1 gap-1 w-full sm:w-auto"
              >
                {(
                  [
                    { id: "7d", label: "7 días" },
                    { id: "30d", label: "30 días" },
                    { id: "month", label: "Por mes" },
                  ] as const
                ).map((opt) => {
                  const active = period === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`period-tab-${opt.id}`}
                      onClick={() => setPeriod(opt.id)}
                      className={`flex-1 sm:flex-none min-h-[44px] px-4 rounded-lg text-sm font-semibold transition-all ${
                        active
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {period === "month" ? (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="metrics-month-select"
                    className="text-xs font-semibold text-muted-foreground whitespace-nowrap"
                  >
                    Detalle del mes:
                  </label>
                  <select
                    id="metrics-month-select"
                    data-testid="metrics-month-select"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="min-h-[44px] rounded-xl border border-input bg-background px-3 text-sm font-medium text-foreground"
                  >
                    {availableMonths.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">
                Resumen de los últimos 7 días
              </p>
            </div>
          )}

          {/* Error de red */}
          {errorMsg ? (
            <Card data-testid="metrics-error" className="border-destructive/40">
              <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-destructive font-medium">{errorMsg}</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={loadMetrics}
                  className="min-h-[44px]"
                >
                  Reintentar
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {/* Estado de carga */}
          {loading && !summary ? <MetricsLoadingSkeleton /> : null}

          {/* Contenido principal */}
          {summary ? (
            <div className="space-y-5">
              {/* Estado vacío claro cuando no hay datos en el período */}
              {!summary.hasAnyDataInPeriod ? (
                <Card data-testid="metrics-empty-state" className="border-dashed border-border">
                  <CardContent className="p-6 text-center space-y-2">
                    <BarChart3 className="h-9 w-9 mx-auto text-muted-foreground/70" />
                    <h2 className="font-heading text-lg font-bold text-foreground">
                      Aún no hay datos: comparte tu enlace
                    </h2>
                    <p className="text-sm text-muted-foreground max-w-md mx-auto">
                      Cuando tus clientes abran tu catálogo o toquen WhatsApp en este período, verás
                      aquí tus visitas, productos más vistos y resultados.
                    </p>
                  </CardContent>
                </Card>
              ) : null}

              {/* KPIs principales */}
              {tier === "basic" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <KpiCard
                    testId="kpi-store-views"
                    title="Visitas al catálogo"
                    value={formatNumber(summary.kpis.storeViews.value)}
                    icon={Eye}
                    iconClass="bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                    metric={summary.kpis.storeViews}
                    compareLabel={compareLabel}
                  />
                  <KpiCard
                    testId="kpi-whatsapp-clicks"
                    title="Clics a WhatsApp"
                    value={formatNumber(summary.kpis.whatsappClicks.value)}
                    icon={MessageCircle}
                    iconClass="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    metric={summary.kpis.whatsappClicks}
                    compareLabel={compareLabel}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  <KpiCard
                    testId="kpi-store-views"
                    title="Visitas"
                    value={formatNumber(summary.kpis.storeViews.value)}
                    icon={Eye}
                    iconClass="bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                    metric={summary.kpis.storeViews}
                    compareLabel={compareLabel}
                  />
                  <KpiCard
                    testId="kpi-product-views"
                    title="Productos vistos"
                    value={formatNumber(summary.kpis.productViews.value)}
                    icon={Package}
                    iconClass="bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300"
                    metric={summary.kpis.productViews}
                    compareLabel={compareLabel}
                  />
                  <KpiCard
                    testId="kpi-add-to-cart"
                    title="Al carrito"
                    value={formatNumber(summary.kpis.addToCart.value)}
                    icon={ShoppingCart}
                    iconClass="bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                    metric={summary.kpis.addToCart}
                    compareLabel={compareLabel}
                  />
                  <KpiCard
                    testId="kpi-whatsapp-clicks"
                    title="WhatsApp"
                    value={formatNumber(summary.kpis.whatsappClicks.value)}
                    icon={MessageCircle}
                    iconClass="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    metric={summary.kpis.whatsappClicks}
                    compareLabel={compareLabel}
                  />
                  <KpiCard
                    testId="kpi-orders-sent"
                    title="Pedidos enviados"
                    value={formatNumber(summary.kpis.ordersSent.value)}
                    icon={ShoppingBag}
                    iconClass="bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                    metric={summary.kpis.ordersSent}
                    compareLabel={compareLabel}
                  />
                  <KpiCard
                    testId="kpi-orders-value"
                    title="Valor estimado de pedidos"
                    value={formatMoney(summary.kpis.ordersValue.value, currencySymbol)}
                    icon={Wallet}
                    iconClass="bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300"
                    metric={summary.kpis.ordersValue}
                    compareLabel={compareLabel}
                    note="Estimado, según carritos enviados"
                  />
                </div>
              )}

              {/* Gráfico principal (lazy Recharts) */}
              <Card className="border-border/70">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-heading">
                    {effectivePeriod === "month"
                      ? "Evolución por mes"
                      : "Visitas y WhatsApp por día"}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {effectivePeriod === "month"
                      ? "Comparativa mensual de los últimos 6 meses"
                      : `Del ${range.from} al ${range.to} (hora Lima)`}
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-2">
                  <Suspense
                    fallback={
                      <div className="h-[240px] w-full rounded-xl bg-muted/60 animate-pulse" />
                    }
                  >
                    <LazyMetricsCharts
                      period={effectivePeriod}
                      dailySeries={summary.dailySeries}
                      monthlySeries={summary.monthlySeries}
                    />
                  </Suspense>
                </CardContent>
              </Card>

              {/* Upsell Pro para Emprendedor */}
              {tier === "basic" ? (
                <Card
                  data-testid="metrics-emprendedor-upsell"
                  className="border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20"
                >
                  <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <Lock className="h-5 w-5" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-heading text-sm font-bold text-foreground">
                          Desbloquea el detalle completo con Plan Pro
                        </p>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Mira últimos 30 días y por mes, de dónde vienen tus clientes, top
                          productos vistos y al carrito, búsquedas sin resultados, embudo y valor
                          estimado de pedidos.
                        </p>
                      </div>
                    </div>
                    <Button asChild className="min-h-[44px] shrink-0 font-semibold">
                      <Link to="/admin/plan">Ver Plan Pro</Link>
                    </Button>
                  </CardContent>
                </Card>
              ) : null}

              {/* Bloques exclusivos Pro / Ilimitado / Trial */}
              {tier === "full" ? (
                <>
                  {/* Embudo: Visita -> Producto -> Carrito -> WhatsApp */}
                  <Card data-testid="metrics-funnel-card" className="border-border/70">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base font-heading">
                        Recorrido de tus clientes
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Cómo avanzan desde que abren tu catálogo hasta que te escriben por WhatsApp.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {summary.funnel.map((step) => (
                        <div key={step.key} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="font-medium text-foreground">{step.label}</span>
                            <span className="text-xs font-semibold text-muted-foreground">
                              {formatNumber(step.count)} ({step.pctOfVisits}%)
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-dizi-indigo transition-all"
                              style={{
                                width: `${step.count > 0 ? Math.max(5, step.pctOfVisits) : 0}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  {/* De dónde vienen, Celular/PC y Link en Bio vs directo */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Card data-testid="metrics-sources-card" className="border-border/70">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-heading flex items-center gap-2">
                          <Globe className="h-4 w-4 text-dizi-indigo" />
                          De dónde vienen
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <BreakdownList
                          items={summary.sources}
                          emptyText="Aún no hay visitas con origen registrado."
                        />
                      </CardContent>
                    </Card>

                    <Card data-testid="metrics-devices-card" className="border-border/70">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-heading flex items-center gap-2">
                          <Smartphone className="h-4 w-4 text-dizi-indigo" />
                          Desde qué dispositivo
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <BreakdownList
                          items={summary.devices}
                          emptyText="Aún no hay datos de dispositivos."
                        />
                      </CardContent>
                    </Card>

                    <Card data-testid="metrics-entries-card" className="border-border/70">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-heading flex items-center gap-2">
                          <Link2 className="h-4 w-4 text-dizi-indigo" />
                          Cómo entran
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <BreakdownList
                          items={summary.entries}
                          emptyText="Aún no hay entradas registradas."
                        />
                      </CardContent>
                    </Card>
                  </div>

                  {/* Top productos vistos y al carrito */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Card data-testid="metrics-top-viewed-card" className="border-border/70">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base font-heading">
                          Productos más vistos
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Los que más abren tus clientes para ver detalles.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <TopProductsList
                          items={summary.topViewedProducts}
                          metricKey="productViews"
                          metricLabel="vistas"
                          emptyText="Aún no hay vistas de productos en este período."
                        />
                      </CardContent>
                    </Card>

                    <Card data-testid="metrics-top-cart-card" className="border-border/70">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base font-heading">
                          Más agregados al carrito
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Los productos con mayor intención de compra.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <TopProductsList
                          items={summary.topCartProducts}
                          metricKey="addToCart"
                          metricLabel="al carrito"
                          emptyText="Aún no hay productos agregados al carrito en este período."
                        />
                      </CardContent>
                    </Card>
                  </div>

                  {/* Lo que te buscan y no encuentran */}
                  <Card data-testid="metrics-zero-searches-card" className="border-border/70">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base font-heading flex items-center gap-2">
                        <SearchX className="h-4 w-4 text-rose-600" />
                        Lo que te buscan y no encuentran
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Palabras que tus clientes escribieron en el buscador sin resultados. Úsalas
                        para decidir qué productos subir.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {summary.zeroResultSearches.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-2">
                          Aún no hay búsquedas sin resultados en este período.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {summary.zeroResultSearches.map((item) => (
                            <span
                              key={item.term}
                              className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-sm"
                            >
                              <span className="font-medium text-foreground">{item.term}</span>
                              <span className="text-xs font-bold text-rose-700 dark:text-rose-400">
                                {formatNumber(item.zeroResults)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </>
              ) : null}

              {/* Bloque "Comparte tu enlace con etiqueta" (útil en Emprendedor y Pro) */}
              <UtmShareBlock slug={store.slug} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
