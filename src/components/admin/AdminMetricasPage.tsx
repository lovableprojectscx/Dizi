/**
 * @file AdminMetricasPage.tsx
 * @description Página "Métricas" del panel de administración (`/admin/metricas`, F66 PR 2 / PR 2b).
 *
 * Compuerta por plan:
 * - Semilla / vencida / pausa / cancelada: candado con botón a `/admin/plan` (0 queries a BD).
 * - Emprendedor: visitas + clics a WhatsApp de los últimos 7 días + enlace simple + upsell Pro.
 * - Pro / Ilimitado / Prueba (trial): dashboard completo (7d / 30d / Por mes).
 */

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  Lightbulb,
  Link2,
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
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/store";
import { useAppConfig } from "@/lib/access-state";
import { getTrialStatus } from "@/lib/panel-home";
import { handleImageError } from "@/lib/image-utils";
import { buildPublicStoreUrl } from "@/lib/plan-panel-state";
import { PLANS } from "@/lib/types";
import { PanelHero } from "@/components/admin/PanelHero";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  buildTodayRecommendations,
  buildUtmShareLinks,
  buildWhatsappRateHint,
  computeStoreMetricsSummary,
  fetchStoreMetricsData,
  formatDateRangeLabel,
  formatDayMonthEs,
  formatLimaTimeHHMM,
  formatMonthLabel,
  getAvailableMonths,
  getMetricsAccessTier,
  getMetricsDateRange,
  getPartialMeasuredDaysInfo,
  shouldShowEntriesBreakdown,
  type BreakdownItem,
  type KpiMetric,
  type MetricsPeriod,
  type StoreMetricsPayload,
  type TodayRecommendation,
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

async function copyTextToClipboard(text: string): Promise<boolean> {
  let copied = false;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }

  if (!copied && typeof document !== "undefined") {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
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

  return copied;
}

function getStoreOrigin(): string {
  return typeof window !== "undefined" && window.location?.origin
    ? window.location.origin
    : "https://dizi.idenza.site";
}

function formatDeltaText({
  metric,
  period,
  isCurrentMonthPartial,
  isMoney,
  currencySymbol = "S/",
}: {
  metric: KpiMetric;
  period: MetricsPeriod;
  isCurrentMonthPartial?: boolean;
  isMoney?: boolean;
  currencySymbol?: string;
}): string {
  const diff = metric.value - metric.previous;
  const absDiff = Math.abs(diff);
  const diffStr = isMoney ? formatMoney(absDiff, currencySymbol) : formatNumber(absDiff);
  const pct = metric.deltaPct ?? 0;
  const pctStr = pct > 0 ? `+${pct}%` : `${pct}%`;

  if (period === "7d") {
    if (diff > 0) return `+${diffStr} más que la semana pasada (${pctStr})`;
    if (diff < 0) return `-${diffStr} menos que la semana pasada (${pctStr})`;
    return "Igual que la semana pasada (0%)";
  }

  const label =
    period === "30d"
      ? "30 días previos"
      : isCurrentMonthPartial
        ? "mismos días del mes anterior"
        : "mes anterior";

  if (diff > 0) return `+${diffStr} (${pctStr}) vs ${label}`;
  if (diff < 0) return `-${diffStr} (${pctStr}) vs ${label}`;
  return `Igual (0%) vs ${label}`;
}

function DeltaPill({
  metric,
  period,
  isCurrentMonthPartial,
  isMoney,
  currencySymbol,
  hideWhenNoPrev,
}: {
  metric: KpiMetric;
  period: MetricsPeriod;
  isCurrentMonthPartial?: boolean;
  isMoney?: boolean;
  currencySymbol?: string;
  hideWhenNoPrev?: boolean;
}) {
  if (metric.deltaPct === null) {
    if (hideWhenNoPrev) return null;
    return (
      <span className="text-[11px] text-muted-foreground">
        Sin datos previos
      </span>
    );
  }
  const positive = metric.deltaPct > 0;
  const negative = metric.deltaPct < 0;
  const text = formatDeltaText({
    metric,
    period,
    isCurrentMonthPartial,
    isMoney,
    currencySymbol,
  });

  return (
    <span
      className={
        positive
          ? "inline-flex items-start gap-1 text-[11px] font-semibold leading-snug text-emerald-700 dark:text-emerald-400"
          : negative
            ? "inline-flex items-start gap-1 text-[11px] font-semibold leading-snug text-rose-700 dark:text-rose-400"
            : "inline-flex items-start gap-1 text-[11px] font-medium leading-snug text-muted-foreground"
      }
    >
      {positive ? (
        <TrendingUp className="h-3.5 w-3.5 shrink-0 mt-0.5" />
      ) : negative ? (
        <TrendingDown className="h-3.5 w-3.5 shrink-0 mt-0.5" />
      ) : null}
      <span>{text}</span>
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
  period,
  isCurrentMonthPartial,
  isMoney,
  currencySymbol,
  hideWhenNoPrev,
  note,
}: {
  testId: string;
  title: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
  metric: KpiMetric;
  period: MetricsPeriod;
  isCurrentMonthPartial?: boolean;
  isMoney?: boolean;
  currencySymbol?: string;
  hideWhenNoPrev?: boolean;
  note?: string;
}) {
  return (
    <Card data-testid={testId} className="border-border/70 shadow-xs">
      <CardContent className="p-3.5 sm:p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-muted-foreground leading-tight">{title}</p>
          <span className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${iconClass}`}>
            <Icon className="h-4 w-4" />
          </span>
        </div>
        <p
          data-testid={`${testId}-value`}
          className="font-heading text-lg sm:text-2xl font-bold tracking-tight text-foreground whitespace-nowrap tabular-nums"
        >
          {value}
        </p>
        <div className="flex flex-col gap-0.5">
          <DeltaPill
            metric={metric}
            period={period}
            isCurrentMonthPartial={isCurrentMonthPartial}
            isMoney={isMoney}
            currencySymbol={currencySymbol}
            hideWhenNoPrev={hideWhenNoPrev}
          />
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
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-medium text-foreground leading-snug">{item.label}</span>
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap shrink-0">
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
  singularLabel,
  emptyText,
}: {
  items: TopProductItem[];
  metricKey: "productViews" | "addToCart";
  metricLabel: string;
  singularLabel?: string;
  emptyText: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground py-2">{emptyText}</p>;
  }
  return (
    <ul className="divide-y divide-border/60">
      {items.map((item, idx) => {
        const count = item[metricKey];
        const label = count === 1 && singularLabel ? singularLabel : metricLabel;
        return (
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
              <p className="text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                {item.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatNumber(count)} {label}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const DIRECT_SOURCE_BODY =
  "abrieron tu enlace normal o desde un lugar que no muestra el origen. Instagram, Facebook, TikTok, tus QR y los botones de WhatsApp de DIZI se detectan solos.";

const OPTIONAL_LINKS_SUBTITLE =
  "Instagram, Facebook, TikTok, tus QR de DIZI y los botones de WhatsApp de DIZI se detectan solos.";

function copyOutlineButtonClass(isCopied: boolean): string {
  return isCopied
    ? "border-emerald-600 bg-emerald-50 text-emerald-950 hover:bg-emerald-100 hover:text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/70 dark:text-emerald-100 dark:hover:bg-emerald-950/90"
    : "hover:bg-muted hover:text-foreground";
}

function UtmShareButtons({
  slug,
  copiedId,
  onCopy,
}: {
  slug: string;
  copiedId: string | null;
  onCopy: (id: string, label: string, url: string) => void;
}) {
  const origin = getStoreOrigin();
  const links = useMemo(() => buildUtmShareLinks(slug, origin), [slug, origin]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
      {links.map((item) => {
        const isCopied = copiedId === item.id;
        return (
          <Button
            key={item.id}
            type="button"
            variant="outline"
            data-testid={`copy-utm-${item.id}`}
            onClick={() => onCopy(item.id, item.label, item.url)}
            className={`min-h-[44px] h-auto py-2.5 px-3 justify-between gap-2 text-left ${copyOutlineButtonClass(isCopied)}`}
          >
            <span className="text-sm font-semibold truncate">
              Para {item.label}
            </span>
            {isCopied ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold shrink-0">
                <Check className="h-4 w-4" />
                Copiado
              </span>
            ) : (
              <Copy className="h-4 w-4 text-muted-foreground shrink-0" />
            )}
          </Button>
        );
      })}
    </div>
  );
}

function UtmShareBlock({
  slug,
  copiedId,
  onCopy,
  open,
  onToggle,
}: {
  slug: string;
  copiedId: string | null;
  onCopy: (id: string, label: string, url: string) => void;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Card
      id="metrics-share-links"
      data-testid="metrics-utm-share-block"
      className="border-border/70 scroll-mt-20"
    >
      <CardHeader className={open ? "pb-3" : "pb-4"}>
        <button
          type="button"
          data-testid="metrics-utm-links-toggle"
          aria-expanded={open}
          onClick={onToggle}
          className="w-full text-left flex items-start justify-between gap-3 cursor-pointer"
        >
          <div className="space-y-1 min-w-0">
            <CardTitle className="text-base font-heading flex items-center gap-2">
              <Share2 className="h-4 w-4 text-dizi-indigo shrink-0" />
              <span>Opcional: enlaces para cada red</span>
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm leading-relaxed">
              {OPTIONAL_LINKS_SUBTITLE}
            </CardDescription>
          </div>
          {open ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0 mt-1" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 mt-1" />
          )}
        </button>
      </CardHeader>
      {open ? (
        <CardContent data-testid="metrics-utm-links-panel" className="pt-0 space-y-2.5">
          <p className="text-xs text-muted-foreground">
            Úsalos solo si quieres medir una publicación o campaña específica:
          </p>
          <UtmShareButtons slug={slug} copiedId={copiedId} onCopy={onCopy} />
        </CardContent>
      ) : null}
    </Card>
  );
}

function SimpleStoreLinkBlock({
  slug,
  copiedId,
  onCopyStoreLink,
}: {
  slug: string;
  copiedId: string | null;
  onCopyStoreLink: (url: string) => void;
}) {
  const origin = getStoreOrigin();
  const storeUrl = useMemo(() => buildPublicStoreUrl(slug, origin), [slug, origin]);
  const isCopied = copiedId === "store_link";

  return (
    <Card data-testid="metrics-simple-share-block" className="border-border/70">
      <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-heading font-semibold text-foreground flex items-center gap-2">
            <Share2 className="h-4 w-4 text-dizi-indigo shrink-0" />
            Comparte tu tienda
          </p>
          <p className="text-xs text-muted-foreground">
            En Plan Pro verás de qué red llega cada cliente.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          data-testid="copy-store-link"
          onClick={() => onCopyStoreLink(storeUrl)}
          className={`min-h-[44px] w-full sm:w-auto font-semibold gap-2 shrink-0 ${copyOutlineButtonClass(isCopied)}`}
        >
          {isCopied ? (
            <>
              <Check className="h-4 w-4" />
              Enlace copiado
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" />
              Copiar enlace de mi tienda
            </>
          )}
        </Button>
      </CardContent>
    </Card>
  );
}

function TodayActionsBlock({
  recommendations,
  copiedId,
  onScrollToLinks,
  onCopyStoreLink,
}: {
  recommendations: TodayRecommendation[];
  copiedId: string | null;
  onScrollToLinks: () => void;
  onCopyStoreLink: () => void;
}) {
  if (recommendations.length === 0) return null;

  return (
    <Card
      data-testid="metrics-today-actions"
      className="border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20"
    >
      <CardHeader className="pb-2.5">
        <CardTitle className="text-base font-heading flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-dizi-indigo shrink-0" />
          Qué te conviene hacer hoy
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {recommendations.map((rec) => {
          const isStoreLinkCopied =
            rec.actionType === "copy_store_link" && copiedId === "store_link_rec";
          return (
            <div
              key={rec.id}
              data-testid={`recommendation-${rec.id}`}
              className="rounded-xl border border-border/70 bg-card p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground leading-snug">{rec.title}</p>
                <p className="text-xs text-muted-foreground leading-relaxed">{rec.description}</p>
              </div>
              {rec.actionType === "link_products" ? (
                <Button asChild size="sm" className="min-h-[44px] w-full sm:w-auto self-start font-semibold">
                  <Link to="/admin/productos" data-testid="recommendation-upload-product">
                    {rec.actionLabel}
                  </Link>
                </Button>
              ) : rec.actionType === "scroll_links" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="recommendation-view-links"
                  onClick={onScrollToLinks}
                  className="min-h-[44px] w-full sm:w-auto self-start font-semibold gap-2 hover:bg-muted hover:text-foreground"
                >
                  <ArrowDown className="h-4 w-4" />
                  {rec.actionLabel}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="recommendation-copy-store-link"
                  onClick={onCopyStoreLink}
                  className={`min-h-[44px] w-full sm:w-auto self-start font-semibold gap-2 ${copyOutlineButtonClass(isStoreLinkCopied)}`}
                >
                  {isStoreLinkCopied ? (
                    <>
                      <Check className="h-4 w-4" />
                      Enlace copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      {rec.actionLabel}
                    </>
                  )}
                </Button>
              )}
            </div>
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

const HOW_IT_WORKS_SEEN_KEY = "dizi_metrics_how_it_works_seen_v1";
const METRICS_TOAST_CLASS = "mb-[72px] md:mb-0";

function readHowItWorksInitialOpen(): boolean {
  try {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(HOW_IT_WORKS_SEEN_KEY) !== "1";
  } catch {
    return false;
  }
}

export function AdminMetricasPage() {
  const storeId = useApp((s) => s.currentStoreId);
  const store = useApp((s) => s.stores.find((st) => st.id === storeId));
  const isValidating = useApp((s) => s.isValidating);
  const appConfig = useAppConfig();

  const [period, setPeriod] = useState<MetricsPeriod>("7d");
  const [payload, setPayload] = useState<StoreMetricsPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [howItWorksOpen, setHowItWorksOpen] = useState<boolean>(readHowItWorksInitialOpen);
  const [utmLinksOpen, setUtmLinksOpen] = useState<boolean>(false);
  const [lastUpdatedLima, setLastUpdatedLima] = useState<string | null>(null);

  const tier = useMemo(
    () => getMetricsAccessTier(store, appConfig),
    [store, appConfig],
  );

  // En Emprendedor forzamos siempre 7d
  const effectivePeriod: MetricsPeriod = tier === "basic" ? "7d" : period;

  const earliestDateForMonths = useMemo(() => {
    if (!payload) return null;
    if (payload.firstMetricDate) return payload.firstMetricDate;
    let earliest: string | null = null;
    for (const row of payload.daily) {
      if (row.metric_date && (!earliest || row.metric_date < earliest)) {
        earliest = row.metric_date;
      }
    }
    return earliest;
  }, [payload]);

  const availableMonths = useMemo(
    () => getAvailableMonths(new Date(), 12, earliestDateForMonths),
    [earliestDateForMonths],
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(
    () => getAvailableMonths(new Date(), 12)[0]?.key || "",
  );

  const effectiveSelectedMonth = useMemo(() => {
    if (availableMonths.some((m) => m.key === selectedMonth)) return selectedMonth;
    return availableMonths[0]?.key || "";
  }, [availableMonths, selectedMonth]);

  useEffect(() => {
    if (availableMonths.length > 0 && !availableMonths.some((m) => m.key === selectedMonth)) {
      setSelectedMonth(availableMonths[0].key);
    }
  }, [availableMonths, selectedMonth]);

  const range = useMemo(
    () => getMetricsDateRange(effectivePeriod, effectiveSelectedMonth),
    [effectivePeriod, effectiveSelectedMonth],
  );

  const loadMetrics = useCallback(
    async (manualRefresh = false) => {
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
        if (manualRefresh) {
          setLastUpdatedLima(formatLimaTimeHHMM(new Date()));
        }
      } catch (err) {
        console.error("[AdminMetricasPage] Error cargando métricas:", err);
        setErrorMsg("No pudimos cargar tus métricas en este momento. Intenta de nuevo.");
      } finally {
        setLoading(false);
      }
    },
    [store?.id, tier, range],
  );

  useEffect(() => {
    loadMetrics(false);
  }, [loadMetrics]);

  const summary = useMemo(() => {
    if (!payload || !store) return null;
    return computeStoreMetricsSummary(payload, range, store.products || []);
  }, [payload, range, store]);

  // Guardar en navegador que ya se mostró "¿Cómo se mide?" la primera vez
  useEffect(() => {
    if (tier === "locked" || !summary) return;
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(HOW_IT_WORKS_SEEN_KEY, "1");
      }
    } catch {
      // Ignorar si el navegador bloquea storage
    }
  }, [tier, summary]);

  const partialMeasuredDays = useMemo(() => {
    if (!summary) return null;
    return getPartialMeasuredDaysInfo(range, summary.firstMetricDate);
  }, [range, summary]);

  const recommendations = useMemo(() => {
    if (!summary || tier !== "full" || !summary.hasAnyDataInPeriod) return [];
    return buildTodayRecommendations(summary);
  }, [summary, tier]);

  const markCopied = useCallback((id: string, successText: string) => {
    setCopiedId(id);
    toast.success(successText, { className: METRICS_TOAST_CLASS });
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 2200);
  }, []);

  const handleCopyUtm = useCallback(
    async (id: string, label: string, url: string) => {
      const ok = await copyTextToClipboard(url);
      if (ok) {
        markCopied(id, `Enlace para ${label} copiado`);
      } else {
        toast.error("No se pudo copiar el enlace", { className: METRICS_TOAST_CLASS });
      }
    },
    [markCopied],
  );

  const handleCopyStoreLink = useCallback(
    async (url: string) => {
      const ok = await copyTextToClipboard(url);
      if (ok) {
        markCopied("store_link", "Enlace de tu tienda copiado");
      } else {
        toast.error("No se pudo copiar el enlace", { className: METRICS_TOAST_CLASS });
      }
    },
    [markCopied],
  );

  const handleCopyStoreLinkRecommendation = useCallback(async () => {
    if (!store) return;
    const url = buildPublicStoreUrl(store.slug, getStoreOrigin());
    const ok = await copyTextToClipboard(url);
    if (ok) {
      markCopied("store_link_rec", "Enlace de tu tienda copiado");
    } else {
      toast.error("No se pudo copiar el enlace", { className: METRICS_TOAST_CLASS });
    }
  }, [store, markCopied]);

  const handleScrollToLinks = useCallback(() => {
    setUtmLinksOpen(true);
    if (typeof document === "undefined") return;
    const scrollToTarget = () => {
      document.getElementById("metrics-share-links")?.scrollIntoView({ behavior: "smooth" });
    };
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(scrollToTarget);
    } else {
      scrollToTarget();
    }
  }, []);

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
  const proPriceLabel = `${formatMoney(PLANS.pro.price, currencySymbol)}/mes`;
  const storePublicUrl = buildPublicStoreUrl(store.slug, getStoreOrigin());

  const heroBadge =
    tier === "locked"
      ? "Disponible en Emprendedor y Pro"
      : trialStatus.isTrial && trialStatus.daysLeft > 0
        ? `Prueba Pro · ${trialStatus.daysLeft === 1 ? "queda 1 día" : `quedan ${trialStatus.daysLeft} días`}`
        : tier === "basic"
          ? "Plan Emprendedor · últimos 7 días"
          : "Métricas completas";

  const hasPreviousPeriodData = summary
    ? tier === "basic"
      ? summary.kpis.storeViews.deltaPct !== null ||
        summary.kpis.whatsappClicks.deltaPct !== null
      : [
          summary.kpis.storeViews,
          summary.kpis.productViews,
          summary.kpis.addToCart,
          summary.kpis.whatsappClicks,
          summary.kpis.ordersSent,
          summary.kpis.ordersValue,
        ].some((m) => m.deltaPct !== null)
    : true;

  const whatsappRateHint = summary
    ? buildWhatsappRateHint(
        summary.kpis.storeViews.value,
        summary.kpis.whatsappClicks.value,
      )
    : null;

  const isPrevPeriodBeforeStart = Boolean(
    summary?.firstMetricDate && range.prevFrom < summary.firstMetricDate,
  );

  const singleDevice100 =
    summary && summary.devices.length === 1 && summary.devices[0].pct === 100
      ? summary.devices[0]
      : null;

  const singleEntry100 =
    summary && summary.entries.length === 1 && summary.entries[0].pct === 100
      ? summary.entries[0]
      : null;

  const showEntriesCard = summary ? shouldShowEntriesBreakdown(summary.entries) : false;

  const showMainChart = Boolean(
    summary && (effectivePeriod !== "month" || summary.monthlySeries.length > 1),
  );

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5 pb-24 sm:pb-10">
      <PanelHero
        title="Métricas de tu tienda"
        subtitle="Mira cuántas personas visitan tu catálogo, qué productos les interesan y cuántos te escriben por WhatsApp."
        badge={heroBadge}
      />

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
              <li>
                • Plan Pro e Ilimitado: 30 días, por mes, top productos, fuentes, búsquedas y
                recorrido de tus clientes.
              </li>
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
          {/* Controles de período (Pro/Ilimitado/Trial) — siempre visibles, incluso en estado vacío */}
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
                  <div className="relative">
                    <select
                      id="metrics-month-select"
                      data-testid="metrics-month-select"
                      value={effectiveSelectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="h-11 appearance-none rounded-xl border border-input bg-background pl-3 pr-9 py-0 text-sm font-medium text-foreground leading-none"
                    >
                      {availableMonths.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  </div>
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

          {/* Nota bajo las pestañas cuando 7d o 30d empieza antes de firstMetricDate */}
          {partialMeasuredDays ? (
            <p
              data-testid="metrics-partial-days-note"
              className="text-xs font-medium text-muted-foreground"
            >
              {partialMeasuredDays.message}
            </p>
          ) : null}

          {/* Línea discreta "Midiendo desde..." + botón "¿Cómo se mide?" (cerrado por defecto) */}
          {summary ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {summary.firstMetricDate ? (
                  <span
                    data-testid="metrics-since-date"
                    className="inline-flex items-center gap-1.5"
                  >
                    <Calendar className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    Midiendo desde el {formatDayMonthEs(summary.firstMetricDate)}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  data-testid="metrics-how-it-works-toggle"
                  aria-expanded={howItWorksOpen}
                  onClick={() => setHowItWorksOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 min-h-[44px] px-1 text-xs font-semibold text-dizi-indigo hover:underline"
                >
                  <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                  ¿Cómo se mide?
                  {howItWorksOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  )}
                </button>
              </div>

              {howItWorksOpen ? (
                <Card
                  data-testid="metrics-how-it-works-panel"
                  className="border-border/70 bg-muted/30"
                >
                  <CardContent className="p-3.5 sm:p-4">
                    <ul className="space-y-1.5 text-xs text-muted-foreground leading-relaxed">
                      <li>
                        • <span className="font-semibold text-foreground">Visitas:</span> cada vez
                        que un cliente abre tu catálogo. Tus propias visitas no cuentan si tienes la
                        sesión iniciada. Si recarga en menos de 30 minutos, cuenta una sola vez.
                      </li>
                      <li>
                        •{" "}
                        <span className="font-semibold text-foreground">
                          Productos vistos y Al carrito:
                        </span>{" "}
                        cuántas veces abrieron un producto y cuántas lo agregaron al carrito.
                      </li>
                      <li>
                        • <span className="font-semibold text-foreground">WhatsApp:</span> todos
                        los toques a tus botones de WhatsApp. Incluye los pedidos enviados.
                      </li>
                      <li>
                        • <span className="font-semibold text-foreground">Valor estimado:</span>{" "}
                        suma de los carritos que te enviaron. No son ventas cobradas; el pago lo
                        coordinas tú.
                      </li>
                      <li>
                        • <span className="font-semibold text-foreground">Directo =</span>{" "}
                        {DIRECT_SOURCE_BODY}
                      </li>
                    </ul>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}

          {/* Error de red */}
          {errorMsg ? (
            <Card data-testid="metrics-error" className="border-destructive/40">
              <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-destructive font-medium">{errorMsg}</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => loadMetrics(true)}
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
            summary.isBeforeFirstMetricDate && summary.firstMetricDate ? (
              /* Mes completo anterior al inicio de medición (sin botón de compartir) */
              <Card
                data-testid="metrics-before-start-state"
                className="border-dashed border-border"
              >
                <CardContent className="p-5 sm:p-6 text-center space-y-2">
                  <Calendar className="h-8 w-8 mx-auto text-muted-foreground/70" />
                  <h2 className="font-heading text-base font-bold text-foreground">
                    Sin datos en {formatMonthLabel(range.selectedMonth || "")}.
                  </h2>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Empezamos a medir tu tienda el {formatDayMonthEs(summary.firstMetricDate)}.
                  </p>
                </CardContent>
              </Card>
            ) : !summary.hasAnyDataInPeriod ? (
              /* Estado vacío: acción directa con botón + enlaces para redes, ocultando tarjetas/gráficos en 0 */
              <Card data-testid="metrics-empty-state" className="border-dashed border-border">
                <CardContent className="p-5 sm:p-6 space-y-5">
                  <div className="text-center space-y-2">
                    <BarChart3 className="h-9 w-9 mx-auto text-muted-foreground/70" />
                    <h2 className="font-heading text-lg font-bold text-foreground">
                      Aún no hay datos: comparte tu enlace
                    </h2>
                    <p className="text-sm text-muted-foreground max-w-md mx-auto">
                      Cuando tus clientes abran tu catálogo o toquen WhatsApp en este período, verás
                      aquí tus visitas, productos más vistos y resultados.
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-2">
                    <Button
                      type="button"
                      data-testid="empty-copy-store-link"
                      onClick={() => handleCopyStoreLink(storePublicUrl)}
                      className="min-h-[44px] w-full sm:w-auto px-6 font-semibold gap-2"
                    >
                      {copiedId === "store_link" ? (
                        <>
                          <Check className="h-4 w-4" />
                          Enlace copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          Copiar enlace de mi tienda
                        </>
                      )}
                    </Button>
                    {tier === "basic" ? (
                      <p className="text-xs text-muted-foreground text-center">
                        En Plan Pro verás de qué red llega cada cliente.
                      </p>
                    ) : null}
                  </div>

                  {tier === "full" ? (
                    <UtmShareBlock
                      slug={store.slug}
                      copiedId={copiedId}
                      onCopy={handleCopyUtm}
                      open={utmLinksOpen}
                      onToggle={() => setUtmLinksOpen((prev) => !prev)}
                    />
                  ) : null}
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-5">
                {/* Una sola nota arriba cuando no hay datos del período anterior */}
                {!hasPreviousPeriodData ? (
                  <p
                    data-testid="metrics-no-prev-note"
                    className="text-xs text-muted-foreground bg-muted/50 border border-border/60 rounded-lg px-3 py-2"
                  >
                    {isPrevPeriodBeforeStart && summary.firstMetricDate
                      ? `Todavía no hay datos del período anterior para comparar porque empezamos a medir el ${formatDayMonthEs(summary.firstMetricDate)}.`
                      : "Todavía no hay datos del período anterior para comparar."}
                  </p>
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
                      period={effectivePeriod}
                      isCurrentMonthPartial={range.isCurrentMonthPartial}
                      hideWhenNoPrev={!hasPreviousPeriodData}
                    />
                    <KpiCard
                      testId="kpi-whatsapp-clicks"
                      title="Clics a WhatsApp"
                      value={formatNumber(summary.kpis.whatsappClicks.value)}
                      icon={MessageCircle}
                      iconClass="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      metric={summary.kpis.whatsappClicks}
                      period={effectivePeriod}
                      isCurrentMonthPartial={range.isCurrentMonthPartial}
                      hideWhenNoPrev={!hasPreviousPeriodData}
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
                      period={effectivePeriod}
                      isCurrentMonthPartial={range.isCurrentMonthPartial}
                      hideWhenNoPrev={!hasPreviousPeriodData}
                    />
                    <KpiCard
                      testId="kpi-product-views"
                      title="Productos vistos"
                      value={formatNumber(summary.kpis.productViews.value)}
                      icon={Package}
                      iconClass="bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300"
                      metric={summary.kpis.productViews}
                      period={effectivePeriod}
                      isCurrentMonthPartial={range.isCurrentMonthPartial}
                      hideWhenNoPrev={!hasPreviousPeriodData}
                    />
                    <KpiCard
                      testId="kpi-add-to-cart"
                      title="Al carrito"
                      value={formatNumber(summary.kpis.addToCart.value)}
                      icon={ShoppingCart}
                      iconClass="bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                      metric={summary.kpis.addToCart}
                      period={effectivePeriod}
                      isCurrentMonthPartial={range.isCurrentMonthPartial}
                      hideWhenNoPrev={!hasPreviousPeriodData}
                    />
                    <KpiCard
                      testId="kpi-whatsapp-clicks"
                      title="WhatsApp"
                      value={formatNumber(summary.kpis.whatsappClicks.value)}
                      icon={MessageCircle}
                      iconClass="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      metric={summary.kpis.whatsappClicks}
                      period={effectivePeriod}
                      isCurrentMonthPartial={range.isCurrentMonthPartial}
                      hideWhenNoPrev={!hasPreviousPeriodData}
                    />
                    <KpiCard
                      testId="kpi-orders-sent"
                      title="Pedidos enviados"
                      value={formatNumber(summary.kpis.ordersSent.value)}
                      icon={ShoppingBag}
                      iconClass="bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                      metric={summary.kpis.ordersSent}
                      period={effectivePeriod}
                      isCurrentMonthPartial={range.isCurrentMonthPartial}
                      hideWhenNoPrev={!hasPreviousPeriodData}
                      note="Incluidos en WhatsApp"
                    />
                    <KpiCard
                      testId="kpi-orders-value"
                      title="Valor estimado de pedidos"
                      value={formatMoney(summary.kpis.ordersValue.value, currencySymbol)}
                      icon={Wallet}
                      iconClass="bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300"
                      metric={summary.kpis.ordersValue}
                      period={effectivePeriod}
                      isCurrentMonthPartial={range.isCurrentMonthPartial}
                      isMoney
                      currencySymbol={currencySymbol}
                      hideWhenNoPrev={!hasPreviousPeriodData}
                      note="Carritos enviados (no confirma pago)"
                    />
                  </div>
                )}

                {/* Línea "¿Voy bien?" bajo las tarjetas cuando hay >= 10 visitas (Emprendedor y Pro) */}
                {whatsappRateHint ? (
                  <p
                    data-testid="metrics-whatsapp-rate-hint"
                    className="text-xs font-medium text-foreground/90 bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 rounded-lg px-3 py-2 flex items-center gap-2"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span>{whatsappRateHint}</span>
                  </p>
                ) : null}

                {/* Bloque "Qué te conviene hacer hoy" (Pro/prueba, solo si aplica al menos 1 regla) */}
                {tier === "full" && recommendations.length > 0 ? (
                  <TodayActionsBlock
                    recommendations={recommendations}
                    copiedId={copiedId}
                    onScrollToLinks={handleScrollToLinks}
                    onCopyStoreLink={handleCopyStoreLinkRecommendation}
                  />
                ) : null}

                {/* Gráfico principal (lazy Recharts; en Por mes se oculta si solo hay 1 mes) */}
                {showMainChart ? (
                  <Card className="border-border/70">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base font-heading">
                        {effectivePeriod === "month"
                          ? "Evolución por mes"
                          : "Visitas y WhatsApp por día"}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {effectivePeriod === "month"
                          ? summary.monthlySeries.length >= 6
                            ? "Comparativa mensual de los últimos 6 meses"
                            : `Comparativa mensual de los últimos ${summary.monthlySeries.length} meses`
                          : `${formatDateRangeLabel(summary.dailySeriesFrom, range.to)} (hora Lima)`}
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
                ) : null}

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
                            Desbloquea el detalle completo con Plan Pro ({proPriceLabel})
                          </p>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Mira últimos 30 días y por mes, de dónde vienen tus clientes, top
                            productos vistos y al carrito, búsquedas sin resultados, recorrido de
                            tus clientes y valor estimado de pedidos.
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
                    {/* Recorrido de tus clientes */}
                    <Card data-testid="metrics-funnel-card" className="border-border/70">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base font-heading">
                          Recorrido de tus clientes
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Cómo avanzan desde que abren tu catálogo hasta que te envían un pedido.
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
                    <div
                      className={`grid grid-cols-1 ${showEntriesCard ? "md:grid-cols-3" : "md:grid-cols-2"} gap-4`}
                    >
                      <Card data-testid="metrics-sources-card" className="border-border/70">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm font-heading flex items-center gap-2">
                            <Globe className="h-4 w-4 text-dizi-indigo" />
                            De dónde vienen
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <BreakdownList
                            items={summary.sources}
                            emptyText="Aún no hay visitas con origen registrado."
                          />
                          <div className="pt-2 border-t border-border/60 space-y-1.5">
                            <p className="text-[11px] text-muted-foreground leading-relaxed">
                              Directo = {DIRECT_SOURCE_BODY}
                            </p>
                            <button
                              type="button"
                              data-testid="sources-go-to-links"
                              onClick={handleScrollToLinks}
                              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[32px] text-xs font-semibold text-dizi-indigo hover:underline"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                              Ir a tus enlaces
                            </button>
                          </div>
                        </CardContent>
                      </Card>

                      {singleDevice100 ? (
                        <div
                          data-testid="metrics-devices-card"
                          data-compact="true"
                          className="rounded-xl border border-border/70 bg-card px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs self-start"
                        >
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground font-medium">
                            <Smartphone className="h-3.5 w-3.5 text-dizi-indigo shrink-0" />
                            Desde qué dispositivo
                          </span>
                          <span className="font-semibold text-foreground whitespace-nowrap">
                            {singleDevice100.label} 100% ({formatNumber(singleDevice100.count)})
                          </span>
                        </div>
                      ) : (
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
                      )}

                      {showEntriesCard ? (
                        singleEntry100 ? (
                          <div
                            data-testid="metrics-entries-card"
                            data-compact="true"
                            className="rounded-xl border border-border/70 bg-card px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs self-start"
                          >
                            <span className="inline-flex items-center gap-1.5 text-muted-foreground font-medium">
                              <Link2 className="h-3.5 w-3.5 text-dizi-indigo shrink-0" />
                              Cómo entran
                            </span>
                            <span className="font-semibold text-foreground whitespace-nowrap">
                              {singleEntry100.label} 100% ({formatNumber(singleEntry100.count)})
                            </span>
                          </div>
                        ) : (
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
                        )
                      ) : null}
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
                            singularLabel="vista"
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

                    {/* Productos que casi nadie mira (excluye los del top; oculto si no queda ninguno) */}
                    {summary.leastViewedProducts.length > 0 ? (
                      <Card data-testid="metrics-least-viewed-card" className="border-border/70">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-base font-heading flex items-center gap-2">
                            <EyeOff className="h-4 w-4 text-muted-foreground" />
                            Productos que casi nadie mira
                          </CardTitle>
                          <CardDescription className="text-xs">
                            Tus productos visibles con menos vistas en este período. Revisa su foto
                            y su nombre, o compártelos.
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <TopProductsList
                            items={summary.leastViewedProducts}
                            metricKey="productViews"
                            metricLabel="vistas"
                            singularLabel="vista"
                            emptyText="No tienes productos visibles en tu catálogo."
                          />
                        </CardContent>
                      </Card>
                    ) : null}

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

                {/* Bloque de enlaces: simple en Emprendedor, opcional por red en Pro/Prueba */}
                {tier === "basic" ? (
                  <SimpleStoreLinkBlock
                    slug={store.slug}
                    copiedId={copiedId}
                    onCopyStoreLink={handleCopyStoreLink}
                  />
                ) : (
                  <UtmShareBlock
                    slug={store.slug}
                    copiedId={copiedId}
                    onCopy={handleCopyUtm}
                    open={utmLinksOpen}
                    onToggle={() => setUtmLinksOpen((prev) => !prev)}
                  />
                )}
              </div>
            )
          ) : null}
        </>
      )}

      {/* Total acumulado desde la creación de la tienda */}
      <div
        data-testid="metrics-historical-bar"
        className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5 flex items-start justify-between gap-2 text-xs text-muted-foreground"
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <BarChart3 className="h-3.5 w-3.5 text-dizi-indigo shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <p className="leading-snug text-foreground/90">
              <span className="font-semibold text-foreground">Desde que creaste tu tienda:</span>{" "}
              {formatNumber(store.views || 0)} visitas ·{" "}
              {formatNumber(store.whatsappClicks || 0)} WhatsApp
            </p>
            {summary?.firstMetricDate ? (
              <p className="text-[11px] text-muted-foreground leading-snug">
                Este total se cuenta desde antes; el detalle por día empezó el{" "}
                {formatDayMonthEs(summary.firstMetricDate)}.
              </p>
            ) : null}
          </div>
        </div>
        {tier !== "locked" ? (
          <div className="flex flex-col items-end gap-0.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="metrics-refresh-btn"
              onClick={() => loadMetrics(true)}
              disabled={loading}
              aria-label="Actualizar métricas"
              className="min-h-[44px] sm:min-h-[34px] px-2.5 text-xs gap-1.5 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Actualizar</span>
            </Button>
            {lastUpdatedLima ? (
              <span
                data-testid="metrics-updated-at"
                className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
              >
                Actualizado {lastUpdatedLima}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
