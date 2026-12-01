"use client";

// Trend chart driven by the selected KPI card. Recharts directly, styled with the Andes-inspired palette.
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const SERIES_COLORS = { primary: "#3483FA", compare: "#00A650", compareAlt: "#2D3277", negative: "#F23D4F" };

export type ChartSeries = {
  key: string;
  label: string;
  color: string;
  kind: "bar" | "line";
  dashed?: boolean;
  signColors?: boolean; // bars: green/red by sign
};

export type ChartPoint = { label: string } & Record<string, number | string | null>;

export function MainChart({
  data,
  series,
  format,
  axisFormat,
  events,
}: {
  data: ChartPoint[];
  series: ChartSeries[];
  format: (v: number | null) => string;
  axisFormat: (v: number) => string;
  events: { name: string; from: string; to: string }[];
}) {
  // Event labels share one row. A label that would overlap the previous one is skipped (its band stays).
  // Right edges of the labels drawn so far in this render, in pixels.
  const placed: number[] = [];
  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 24, right: 8, bottom: 0, left: 0 }} barCategoryGap="18%">
          <CartesianGrid stroke="#F0F0F0" vertical={false} />
          {events.map((e) => (
            <ReferenceArea
              key={e.name}
              x1={e.from}
              x2={e.to}
              fill="#FFE600"
              fillOpacity={0.18}
              ifOverflow="extendDomain"
              label={(props: { viewBox?: { x: number; y: number; width: number } }) => {
                const box = props.viewBox;
                if (!box) return <g />;
                const center = box.x + box.width / 2;
                const half = (e.name.length * 6.2) / 2;
                if (placed.length && center - half < placed[placed.length - 1] + 8) return <g />;
                placed.push(center + half);
                return (
                  <text x={center} y={box.y - 8} textAnchor="middle" fontSize={11} fill="#666666" className="max-md:hidden">
                    {e.name}
                  </text>
                );
              }}
            />
          ))}
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#E5E5E5" }} tick={{ fontSize: 12, fill: "#666666" }} minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#666666" }} tickFormatter={axisFormat} width={72} domain={[0, "auto"]} tickCount={5} />
          <Tooltip
            cursor={{ fill: "rgba(52,131,250,0.06)" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="rounded-md border border-ml-border bg-white px-3 py-2 text-xs shadow-card">
                  <p className="mb-1 font-semibold text-ml-text">{label}</p>
                  {series.map((s) => {
                    const point = payload[0].payload as ChartPoint;
                    return (
                      <p key={s.key} className="tabular flex items-center gap-2 text-ml-muted">
                        <span className="size-2 rounded-full" style={{ background: s.color }} />
                        {s.label}: <span className="font-semibold text-ml-text">{format(point[s.key] as number | null)}</span>
                      </p>
                    );
                  })}
                </div>
              ) : null
            }
          />
          {series.map((s) =>
            s.kind === "bar" ? (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[3, 3, 0, 0]} isAnimationActive={false}>
                {s.signColors &&
                  data.map((p) => <Cell key={p.label} fill={(p[s.key] as number) < 0 ? SERIES_COLORS.negative : SERIES_COLORS.compare} />)}
              </Bar>
            ) : (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.dashed ? "5 4" : undefined}
                dot={false}
                activeDot={{ r: 4 }}
                connectNulls
                isAnimationActive={false}
              />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
