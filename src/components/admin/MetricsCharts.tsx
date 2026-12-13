/**
 * @file MetricsCharts.tsx
 * @description Gráficos de métricas del panel con `recharts` (cargado con React.lazy).
 * Muestra visitas y clics a WhatsApp por día (`7d` / `30d`) o por mes (`month`).
 */

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import type {
  DailySeriesPoint,
  MetricsPeriod,
  MonthlySeriesPoint,
} from "@/lib/store-metrics";

export interface MetricsChartsProps {
  period: MetricsPeriod;
  dailySeries: DailySeriesPoint[];
  monthlySeries: MonthlySeriesPoint[];
}

export default function MetricsCharts({
  period,
  dailySeries,
  monthlySeries,
}: MetricsChartsProps) {
  if (period === "month") {
    return (
      <div className="w-full h-[250px] sm:h-[280px]" data-testid="metrics-monthly-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={monthlySeries}
            margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              wrapperStyle={{ zIndex: 30 }}
              contentStyle={{
                backgroundColor: "var(--card)",
                color: "var(--card-foreground)",
                border: "1px solid var(--border)",
                borderRadius: "12px",
                fontSize: "12px",
                boxShadow: "0 8px 24px rgba(15, 23, 42, 0.12)",
                opacity: 1,
              }}
            />
            <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
            <Bar
              dataKey="storeViews"
              name="Visitas"
              fill="#3F37C9"
              radius={[6, 6, 0, 0]}
              maxBarSize={32}
              isAnimationActive={false}
            />
            <Bar
              dataKey="whatsappClicks"
              name="WhatsApp"
              fill="#16A34A"
              radius={[6, 6, 0, 0]}
              maxBarSize={32}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className="w-full h-[240px] sm:h-[280px]" data-testid="metrics-daily-chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={dailySeries}
          margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
        >
          <defs>
            <linearGradient id="diziViewsGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3F37C9" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#3F37C9" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="diziWaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#16A34A" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#16A34A" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            minTickGap={16}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            wrapperStyle={{ zIndex: 30 }}
            contentStyle={{
              backgroundColor: "var(--card)",
              color: "var(--card-foreground)",
              border: "1px solid var(--border)",
              borderRadius: "12px",
              fontSize: "12px",
              boxShadow: "0 8px 24px rgba(15, 23, 42, 0.12)",
              opacity: 1,
            }}
          />
          <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
          <Area
            type="monotone"
            dataKey="storeViews"
            name="Visitas"
            stroke="#3F37C9"
            strokeWidth={2.5}
            fill="url(#diziViewsGrad)"
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="whatsappClicks"
            name="WhatsApp"
            stroke="#16A34A"
            strokeWidth={2.5}
            fill="url(#diziWaGrad)"
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
