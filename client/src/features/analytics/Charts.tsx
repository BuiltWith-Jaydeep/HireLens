// Recharts wrappers, styled to the glass design system.
//
// Charts are theme-aware through CSS variables, use the documented stage
// colors, and are always responsive (ResponsiveContainer + a fixed aspect
// height so they never overflow their card on mobile).

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TrendPoint } from "@shared/types";
import type { ColoredBar } from "./chartData";

const AXIS = {
  stroke: "var(--ink-muted)",
  fontSize: 12,
};

/** Shared tooltip styling so every chart reads the same. */
const TOOLTIP_STYLE = {
  contentStyle: {
    background: "rgba(255,255,255,0.92)",
    border: "1px solid var(--glass-border)",
    borderRadius: "0.75rem",
    boxShadow: "var(--glass-shadow)",
    fontSize: "0.8125rem",
    color: "var(--ink)",
  },
  labelStyle: { color: "var(--ink)", fontWeight: 600 },
  cursor: { fill: "rgba(99,102,241,0.06)" },
};

/** Applications per stage/bucket — each bar in its own color. */
export function StageBarChart({ data }: { data: ColoredBar[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid
          strokeDasharray="3 3"
          vertical={false}
          stroke="var(--glass-border-soft)"
        />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          {...AXIS}
          interval={0}
          // Keep long stage labels readable on narrow screens.
          tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
        />
        <YAxis tickLine={false} axisLine={false} allowDecimals={false} {...AXIS} />
        <Tooltip {...TOOLTIP_STYLE} />
        <Bar dataKey="value" name="Applications" radius={[6, 6, 0, 0]}>
          {data.map((d) => (
            <Cell key={d.key} fill={d.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Average days spent in each stage/bucket. */
export function TimeInStageChart({ data }: { data: ColoredBar[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 8, right: 16, bottom: 0, left: 8 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          horizontal={false}
          stroke="var(--glass-border-soft)"
        />
        <XAxis type="number" tickLine={false} axisLine={false} {...AXIS} />
        <YAxis
          type="category"
          dataKey="label"
          tickLine={false}
          axisLine={false}
          width={96}
          tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
          {...AXIS}
        />
        <Tooltip
          {...TOOLTIP_STYLE}
          formatter={(v) => [`${Number(v ?? 0)} days`, "Average"]}
        />
        <Bar dataKey="value" name="Avg days" radius={[0, 6, 6, 0]}>
          {data.map((d) => (
            <Cell key={d.key} fill={d.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Applications received over time. */
export function TrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <defs>
          <linearGradient id="hl-trend" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--role)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--role)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          vertical={false}
          stroke="var(--glass-border-soft)"
        />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          minTickGap={24}
          {...AXIS}
        />
        <YAxis tickLine={false} axisLine={false} allowDecimals={false} {...AXIS} />
        <Tooltip {...TOOLTIP_STYLE} />
        <Area
          type="monotone"
          dataKey="applications"
          name="Applications"
          stroke="var(--role)"
          strokeWidth={2}
          fill="url(#hl-trend)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Horizontal bars for applicants per job / per recruiter. */
export function CountBarChart({
  data,
  labelKey,
  valueKey,
}: {
  data: Record<string, unknown>[];
  labelKey: string;
  valueKey: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(200, data.length * 46)}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 16, bottom: 0, left: 8 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          horizontal={false}
          stroke="var(--glass-border-soft)"
        />
        <XAxis type="number" tickLine={false} axisLine={false} allowDecimals={false} {...AXIS} />
        <YAxis
          type="category"
          dataKey={labelKey}
          tickLine={false}
          axisLine={false}
          width={110}
          tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
        />
        <Tooltip {...TOOLTIP_STYLE} />
        <Bar
          dataKey={valueKey}
          name="Applicants"
          fill="var(--role)"
          radius={[0, 6, 6, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
