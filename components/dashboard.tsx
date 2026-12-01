"use client";

import { useMemo, useState } from "react";
import { RiAlertLine, RiArrowDownSLine, RiBarChartBoxLine, RiCloseLine, RiFilter3Line } from "@remixicon/react";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/tremor/Popover";
import rawData from "@/public/data/dashboard.json";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/tremor/Select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/tremor/Tabs";
import { MultiSelect } from "@/components/multi-select";
import { SortableTable, type Column } from "@/components/sortable-table";
import { BudgetView } from "@/components/budget-view";
import { MainChart, SERIES_COLORS, type ChartPoint, type ChartSeries } from "@/components/main-chart";
import { Panel, PanelTitle, Pill, StatusSwitch } from "@/components/ui";
import { cx } from "@/lib/tremor-cx";
import { focusInput } from "@/lib/tremor-focusInput";
import {
  aggregate,
  bucketDays,
  createModel,
  toMetrics,
  type Campaign,
  type DashboardData,
  type Filters,
  type Listing,
  type Metrics,
} from "@/lib/metrics";
import { breakeven, compactMoney, count, dayLabel, fullDate, money, money2, multiple, percent, percent2 } from "@/lib/format";

const data = rawData as unknown as DashboardData;
const model = createModel(data);
const LAST = data.days.length - 1;
// Dates outside the data range clamp to the nearest edge (ISO strings compare in date order).
const dayIndex = (iso: string) => (iso <= data.days[0] ? 0 : iso >= data.days[LAST] ? LAST : data.days.indexOf(iso));
const categoryName = new Map(data.categories.map((c) => [c.id, c.name]));

const PRESETS: { id: string; label: string; range: () => [number, number] }[] = [
  { id: "all", label: "Todo el período (ene–nov)", range: () => [0, LAST] },
  { id: "last30", label: "Últimos 30 días", range: () => [LAST - 29, LAST] },
  { id: "last90", label: "Últimos 90 días", range: () => [LAST - 89, LAST] },
  { id: "q1", label: "1er trimestre", range: () => [dayIndex("2026-01-01"), dayIndex("2026-03-31")] },
  { id: "q2", label: "2do trimestre", range: () => [dayIndex("2026-04-01"), dayIndex("2026-06-30")] },
  { id: "q3", label: "3er trimestre", range: () => [dayIndex("2026-07-01"), dayIndex("2026-09-30")] },
  { id: "hotsale", label: "Hot Sale (4–17 may)", range: () => [dayIndex("2026-05-04"), dayIndex("2026-05-17")] },
  { id: "nov", label: "Noviembre (CyberMonday y Black Friday)", range: () => [dayIndex("2026-11-01"), LAST] },
];

type Delta = { value: number; goodWhenUp: boolean } | null;

function delta(current: number | null, previous: number | null, goodWhenUp: boolean): Delta {
  if (current === null || previous === null || previous === 0) return null;
  return { value: current / previous - 1, goodWhenUp };
}

function DeltaPill({ d }: { d: Delta }) {
  if (!d) return null;
  const good = Math.abs(d.value) < 0.0005 ? null : d.value > 0 === d.goodWhenUp;
  return (
    <Pill tone={good === null ? "neutral" : good ? "positive" : "negative"}>
      {d.value > 0 ? "▲" : d.value < 0 ? "▼" : ""} {percent(Math.abs(d.value))}
    </Pill>
  );
}

// KPI definitions: each card selects what the main chart shows.
type KpiId = "spend" | "attributed" | "roas" | "acos" | "tacos" | "profit" | "cpc" | "ctr" | "cvr";

type KpiDef = {
  id: KpiId;
  label: string;
  hint: string;
  value: (m: Metrics) => number | null;
  format: (v: number | null) => string;
  axis: (v: number) => string;
  goodWhenUp: boolean;
  series: ChartSeries[];
  point: (m: Metrics, days: number) => Record<string, number | null>;
  sub?: (m: Metrics) => React.ReactNode;
};

const pctAxis = (v: number) => percent(v).replace(",0", "");
const B = SERIES_COLORS;
const REFERENCE = "#333333"; // breakeven lines: always dark gray dashed

const KPIS: KpiDef[] = [
  {
    id: "spend", label: "Inversión en ads", hint: "Suma del costo de los clics", value: (m) => m.spend, format: money, axis: compactMoney, goodWhenUp: false,
    series: [{ key: "v", label: "Inversión (promedio diario)", color: B.primary, kind: "bar" }],
    point: (m, d) => ({ v: m.spend / d }),
    sub: (m) => `${count(m.clicks)} clics`,
  },
  {
    id: "attributed", label: "Ventas atribuidas", hint: "Ventas directas + indirectas atribuidas a un clic en un anuncio", value: (m) => m.attributedRevenue, format: money, axis: compactMoney, goodWhenUp: true,
    series: [
      { key: "v", label: "Ventas atribuidas a ads", color: B.primary, kind: "line" },
      { key: "c", label: "Ventas totales (ads + orgánicas)", color: B.compareAlt, kind: "line", dashed: true },
    ],
    point: (m, d) => ({ v: m.attributedRevenue / d, c: m.totalRevenue / d }),
    sub: (m) => `${count(m.attributedOrders)} órdenes`,
  },
  {
    id: "roas", label: "ROAS", hint: "Ventas atribuidas ÷ inversión", value: (m) => m.roas, format: multiple, axis: (v) => `${v}x`, goodWhenUp: true,
    series: [
      { key: "v", label: "ROAS", color: B.primary, kind: "line" },
      { key: "c", label: "ROAS de equilibrio (1 ÷ ACoS de equilibrio)", color: REFERENCE, kind: "line", dashed: true },
    ],
    point: (m) => ({ v: m.roas, c: m.breakevenAcos ? 1 / m.breakevenAcos : null }),
  },
  {
    id: "acos", label: "ACoS", hint: "Inversión ÷ ventas atribuidas. Si supera el equilibrio, los ads pierden plata.", value: (m) => m.acos, format: percent, axis: pctAxis, goodWhenUp: false,
    series: [
      { key: "v", label: "ACoS", color: B.primary, kind: "line" },
      { key: "c", label: "ACoS de equilibrio", color: REFERENCE, kind: "line", dashed: true },
    ],
    point: (m) => ({ v: m.acos, c: m.breakevenAcos }),
    sub: (m) => <>Equilibrio <span className="font-semibold text-ml-text">{percent(m.breakevenAcos)}</span></>,
  },
  {
    id: "tacos", label: "TACoS", hint: "Inversión ÷ ventas totales (ads + orgánicas)", value: (m) => m.tacos, format: percent, axis: pctAxis, goodWhenUp: false,
    series: [{ key: "v", label: "TACoS", color: B.primary, kind: "line" }],
    point: (m) => ({ v: m.tacos }),
    sub: (m) => `Ventas totales ${money(m.totalRevenue)}`,
  },
  {
    id: "profit", label: "Ganancia después de ads", hint: "Contribución de las ventas atribuidas (antes de ads) − inversión", value: (m) => m.profitAfterAds, format: money, axis: compactMoney, goodWhenUp: true,
    series: [{ key: "v", label: "Ganancia después de ads (promedio diario)", color: B.compare, kind: "bar", signColors: true }],
    point: (m, d) => ({ v: m.profitAfterAds / d }),
    sub: () => "Contribución atribuida − inversión",
  },
  {
    id: "cpc", label: "CPC", hint: "Inversión ÷ clics", value: (m) => m.cpc, format: money2, axis: (v) => `US$ ${v.toFixed(2).replace(".", ",")}`, goodWhenUp: false,
    series: [{ key: "v", label: "CPC", color: B.primary, kind: "line" }], point: (m) => ({ v: m.cpc }),
  },
  {
    id: "ctr", label: "CTR", hint: "Clics ÷ impresiones", value: (m) => m.ctr, format: percent2, axis: (v) => percent2(v), goodWhenUp: true,
    series: [{ key: "v", label: "CTR", color: B.primary, kind: "line" }], point: (m) => ({ v: m.ctr }),
  },
  {
    id: "cvr", label: "CVR", hint: "Órdenes atribuidas ÷ clics", value: (m) => m.cvr, format: percent, axis: pctAxis, goodWhenUp: true,
    series: [{ key: "v", label: "CVR", color: B.primary, kind: "line" }], point: (m) => ({ v: m.cvr }),
  },
];
const byId = (id: KpiId) => KPIS.find((k) => k.id === id)!;
// The answer first (profit, ACoS vs breakeven), then volume. ROAS lives with the efficiency metrics.
const PRIMARY_KPIS = (["profit", "acos", "spend", "attributed", "tacos"] as KpiId[]).map(byId);
const SHORT_EVENT: Record<string, string> = { "Día del Padre": "D. Padre", "Día del Niño": "D. Niño", "Día de la Madre": "D. Madre", CyberMonday: "Cyber", "Black Friday": "BF" };
const FUNNEL_KPIS = (["roas", "cpc", "ctr", "cvr"] as KpiId[]).map(byId);

function campaignIsNew(c: Campaign, endIso: string) {
  const days = (Date.parse(endIso) - Date.parse(c.startDate)) / 86_400_000;
  return days >= 0 && days < 45;
}

const selectorBase = "rounded-md border bg-white text-left shadow-card transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ml-blue";
const selectorState = (on: boolean) =>
  on ? "border-ml-border border-t-4 border-t-ml-blue bg-ml-blue/5" : "border-ml-border border-t-4 border-t-transparent hover:bg-ml-canvas";

export default function Dashboard() {
  const [preset, setPreset] = useState("all");
  const [range, setRange] = useState<[number, number]>([0, LAST]);
  const [campaigns, setCampaigns] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [kpi, setKpi] = useState<KpiId>("profit");
  const [tab, setTab] = useState("overview");

  const filters: Filters = useMemo(() => ({ start: range[0], end: range[1], campaigns, categories }), [range, campaigns, categories]);
  const agg = useMemo(() => aggregate(model, filters), [filters]);
  const span = range[1] - range[0] + 1;
  const prev = useMemo(
    () => (range[0] - span >= 0 ? aggregate(model, { ...filters, start: range[0] - span, end: range[0] - 1 }) : null),
    [filters, range, span],
  );
  const total = toMetrics(agg.total);
  const before = prev ? toMetrics(prev.total) : null;

  const campaignRows = data.campaigns.map((c, n) => ({ campaign: c, m: toMetrics(agg.byCampaign[n]) })).filter((r) => r.m.spend > 0);
  const listingRows = data.listings.map((l, n) => ({ listing: l, m: toMetrics(agg.byListing[n]) })).filter((r) => r.m.spend > 0 || r.m.totalRevenue > 0);
  const losingCampaigns = campaignRows.filter((r) => r.m.acos !== null && r.m.breakevenAcos !== null && r.m.acos > r.m.breakevenAcos);
  const categoryRows = data.categories
    .map((c) => ({ id: c.id, name: c.name, m: toMetrics(agg.byCategory.get(c.id)!) }))
    .filter((r) => r.m.spend > 0 || r.m.totalRevenue > 0);

  const startIso = data.days[range[0]];
  const endIso = data.days[range[1]];
  const bucket = span > 120 ? 7 : 1;
  const selected = KPIS.find((k) => k.id === kpi)!;
  const buckets = bucketDays(agg.byDay, range[0], range[1], bucket);
  // Weekly buckets show daily averages so a partial last week does not look like a drop.
  const chartData: ChartPoint[] = buckets.map(({ from, days, totals }) => ({ label: dayLabel(data.days[from]), ...selected.point(toMetrics(totals), days) }));
  const bucketOf = (iso: string) => {
    const d = dayIndex(iso);
    return buckets.findIndex((x) => d >= x.from && d < x.from + x.days);
  };
  const labelAt = (n: number) => (n >= 0 && n < buckets.length ? dayLabel(data.days[buckets[n].from]) : null);
  const eventsInRange = data.events.filter((e) => e.end >= startIso && e.start <= endIso);
  const eventBands = eventsInRange
    .map((e) => {
      const from = bucketOf(e.start < startIso ? startIso : e.start);
      let to = bucketOf(e.end > endIso ? endIso : e.end);
      if (to === from && to < buckets.length - 1) to += 1; // give one-bucket events a visible width
      return { name: SHORT_EVENT[e.name] ?? e.name, from: labelAt(from), to: labelAt(to) };
    })
    .filter((e): e is { name: string; from: string; to: string } => !!e.from && !!e.to);

  const applyPreset = (id: string) => {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    if (p) setRange(p.range());
  };
  const setDate = (which: 0 | 1, iso: string) => {
    if (!iso) return;
    const next: [number, number] = [...range];
    next[which] = dayIndex(iso);
    if (next[0] > next[1]) next[which === 0 ? 1 : 0] = next[which];
    setRange(next);
    // If the typed range matches a preset (e.g. the full period), show that preset instead of "Personalizado".
    const match = PRESETS.find((p) => { const [a, b] = p.range(); return a === next[0] && b === next[1]; });
    setPreset(match?.id ?? "custom");
  };
  const presetLabel = PRESETS.find((p) => p.id === preset)?.label ?? `${fullDate(startIso)} – ${fullDate(endIso)}`;
  const activePills = [
    ...(preset !== "all" ? [{ key: "period", label: presetLabel, clear: () => applyPreset("all") }] : []),
    ...campaigns.map((id) => ({ key: id, label: data.campaigns.find((c) => c.id === id)!.name, clear: () => setCampaigns(campaigns.filter((x) => x !== id)) })),
    ...categories.map((id) => ({ key: id, label: categoryName.get(id)!, clear: () => setCategories(categories.filter((x) => x !== id)) })),
  ];

  const red = (on: boolean) => (on ? "font-semibold text-ml-red-text" : "");
  const metricColumns = <T extends { m: Metrics }>(withTacos: boolean): Column<T>[] => [
    {
      key: "profit", label: "Ganancia después de ads", hint: "Contribución de las ventas atribuidas − inversión", numeric: true, value: (r) => r.m.profitAfterAds,
      render: (r) => <span className={r.m.profitAfterAds < 0 ? "font-semibold text-ml-red-text" : "font-semibold text-ml-green-text"}>{money(r.m.profitAfterAds)}</span>,
      footer: money(total.profitAfterAds),
    },
    { key: "spend", label: "Inversión", numeric: true, value: (r) => r.m.spend, render: (r) => money(r.m.spend), footer: money(total.spend) },
    { key: "attr", label: "Ventas atrib.", hint: "Directas + indirectas", numeric: true, value: (r) => r.m.attributedRevenue, render: (r) => money(r.m.attributedRevenue), footer: money(total.attributedRevenue) },
    { key: "roas", label: "ROAS", numeric: true, value: (r) => r.m.roas, render: (r) => multiple(r.m.roas), footer: multiple(total.roas) },
    {
      key: "acos", label: "ACoS", numeric: true, value: (r) => r.m.acos,
      render: (r) => <span className={red(r.m.acos !== null && r.m.breakevenAcos !== null && r.m.acos > r.m.breakevenAcos)}>{percent(r.m.acos)}</span>,
      footer: percent(total.acos),
    },
    { key: "be", label: "ACoS equilibrio", hint: "Margen antes de ads ÷ precio, ponderado por ventas atribuidas", numeric: true, value: (r) => r.m.breakevenAcos, render: (r) => breakeven(r.m.breakevenAcos), footer: percent(total.breakevenAcos) },
    ...(withTacos
      ? [{ key: "tacos", label: "TACoS", hint: "Inversión ÷ ventas totales (ads + orgánicas)", numeric: true, value: (r: T) => r.m.tacos, render: (r: T) => percent(r.m.tacos), footer: percent(total.tacos) } as Column<T>]
      : []),
    { key: "cpc", label: "CPC", numeric: true, value: (r) => r.m.cpc, render: (r) => money2(r.m.cpc), footer: money2(total.cpc) },
    { key: "ctr", label: "CTR", numeric: true, value: (r) => r.m.ctr, render: (r) => percent2(r.m.ctr), footer: percent2(total.ctr) },
    { key: "cvr", label: "CVR", numeric: true, value: (r) => r.m.cvr, render: (r) => percent(r.m.cvr), footer: percent(total.cvr) },
  ];

  type CampaignRow = { campaign: Campaign; m: Metrics };
  type ListingRow = { listing: Listing; m: Metrics };
  type CategoryRow = { id: string; name: string; m: Metrics };

  const campaignColumns: Column<CampaignRow>[] = [
    {
      key: "name", label: "Campaña", value: (r) => r.campaign.name,
      render: (r) => (
        <div>
          <div className="flex items-center gap-2 font-semibold text-ml-text">
            {r.campaign.name}
            {campaignIsNew(r.campaign, endIso) && <Pill tone="info">Nueva</Pill>}
          </div>
          <div className="text-xs text-ml-muted">{r.campaign.strategy} · objetivo {percent(r.campaign.targetAcos)} · {money(r.campaign.dailyBudget)}/día</div>
        </div>
      ),
      footer: "Total",
    },
    {
      key: "status", label: "Estado", value: (r) => (r.campaign.endDate && r.campaign.endDate < data.meta.end ? 0 : 1),
      render: (r) => <StatusSwitch on={!r.campaign.endDate || r.campaign.endDate >= data.meta.end} label={`Estado de ${r.campaign.name}`} />,
    },
    {
      key: "split", label: "Directas / indirectas", hint: "Ventas atribuidas directas (mismo producto) e indirectas (otro producto del vendedor)",
      render: (r) => (
        <span className="tabular text-ml-muted">
          {percent(r.m.attributedRevenue ? r.m.directRevenue / r.m.attributedRevenue : null)} / {percent(r.m.attributedRevenue ? r.m.indirectRevenue / r.m.attributedRevenue : null)}
        </span>
      ),
    },
    ...metricColumns<CampaignRow>(false),
  ];

  const listingColumns: Column<ListingRow>[] = [
    {
      key: "sku", label: "Publicación", value: (r) => r.listing.title,
      render: (r) => (
        <div>
          <div className="font-semibold text-ml-text">{r.listing.title}</div>
          <div className="text-xs text-ml-muted">{r.listing.sku} · {categoryName.get(r.listing.category)} · {money(r.listing.price)}</div>
        </div>
      ),
      footer: "Total",
    },
    {
      key: "cost", label: "Origen del costo", value: (r) => r.listing.costSource,
      render: (r) => (r.listing.costSource === "seller" ? <Pill tone="neutral">Cargado por el vendedor</Pill> : <Pill tone="warning">Default de categoría</Pill>),
    },
    { key: "total", label: "Ventas totales", hint: "Ads + orgánicas", numeric: true, value: (r) => r.m.totalRevenue, render: (r) => money(r.m.totalRevenue), footer: money(total.totalRevenue) },
    ...metricColumns<ListingRow>(true),
  ];

  const categoryColumns: Column<CategoryRow>[] = [
    { key: "name", label: "Categoría", value: (r) => r.name, render: (r) => <span className="font-semibold text-ml-text">{r.name}</span>, footer: "Total" },
    { key: "total", label: "Ventas totales", numeric: true, value: (r) => r.m.totalRevenue, render: (r) => money(r.m.totalRevenue), footer: money(total.totalRevenue) },
    ...metricColumns<CategoryRow>(true),
  ];

  const fieldLabel = "text-xs font-semibold text-ml-muted";
  const control = cx("mt-1 block h-9 w-full rounded-full border border-ml-border bg-white px-4 text-sm text-ml-text shadow-card", focusInput);

  return (
    <Tabs value={tab} onValueChange={setTab} className="min-h-screen">
      <header className="bg-ml-yellow">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <p className="flex min-w-0 items-center gap-2 text-base font-semibold text-ml-header-text">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-ml-navy text-white">
              <RiBarChartBoxLine className="size-4" aria-hidden />
            </span>
            <span className="truncate">Product Ads</span>
          </p>
          <span className="shrink-0 rounded-full bg-white/70 px-3 py-1 text-xs font-semibold text-ml-header-text">Demo no oficial<span className="hidden sm:inline"> · datos sintéticos</span></span>
        </div>
      </header>

      <div className="border-b border-ml-border bg-white">
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-ml-text">Rentabilidad de ads por campaña y SKU</h1>
              <p className="mt-1 text-sm text-ml-muted">
                {data.meta.seller} · {data.meta.site} · {fullDate(data.meta.start)} al {fullDate(data.meta.end)} · valores en USD
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-ml-muted">
            <Popover>
              <PopoverTrigger asChild>
                <button type="button"
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-ml-blue bg-white px-4 text-sm font-semibold text-ml-blue shadow-card hover:bg-ml-blue/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ml-blue">
                  <RiFilter3Line className="size-4" aria-hidden />
                  Filtros
                  {activePills.length > 0 && (
                    <span className="tabular inline-flex size-5 items-center justify-center rounded-full bg-ml-blue text-xs text-white">{activePills.length}</span>
                  )}
                  <RiArrowDownSLine className="size-4" aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" sideOffset={8} className="w-[min(92vw,640px)] rounded-md border-ml-border p-5 shadow-lg">
                <section aria-label="Filtros" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="preset" className={fieldLabel}>Período</label>
                    <Select value={preset} onValueChange={applyPreset}>
                      <SelectTrigger id="preset" className="mt-1 h-9 rounded-full border-ml-border px-4 shadow-card">
                        <SelectValue placeholder="Personalizado" />
                      </SelectTrigger>
                      <SelectContent>
                        {PRESETS.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}
                        <SelectItem value="custom">Personalizado</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {(["Desde", "Hasta"] as const).map((label, n) => (
                    <div key={label}>
                      <label htmlFor={`date-${n}`} className={fieldLabel}>{label}</label>
                      <input id={`date-${n}`} type="date" min={data.meta.start} max={data.meta.end} value={data.days[range[n]]}
                        onChange={(e) => setDate(n as 0 | 1, e.target.value)} className={control} />
                    </div>
                  ))}
                  <div>
                    <label htmlFor="campaigns" className={fieldLabel}>Campañas</label>
                    <div className="mt-1">
                      <MultiSelect id="campaigns" allLabel="Todas las campañas" selected={campaigns} onChange={setCampaigns}
                        options={data.campaigns.map((c) => ({ value: c.id, label: c.name }))} />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="categories" className={fieldLabel}>Categorías</label>
                    <div className="mt-1">
                      <MultiSelect id="categories" allLabel="Todas las categorías" selected={categories} onChange={setCategories}
                        options={data.categories.map((c) => ({ value: c.id, label: c.name }))} />
                    </div>
                  </div>
                </section>
                <div className="mt-5 flex items-center justify-between border-t border-ml-border pt-4">
                  <button type="button" disabled={activePills.length === 0} className="text-sm font-medium text-ml-blue-text hover:underline disabled:text-gray-400 disabled:no-underline"
                    onClick={() => { applyPreset("all"); setCampaigns([]); setCategories([]); }}>
                    Limpiar filtros
                  </button>
                  <PopoverClose asChild>
                    <button type="button" className="h-9 rounded-full bg-ml-blue px-5 text-sm font-semibold text-white hover:bg-ml-blue-hover">Listo</button>
                  </PopoverClose>
                </div>
              </PopoverContent>
            </Popover>
            {activePills.map((p) => (
              <button key={p.key} type="button" onClick={p.clear}
                className="inline-flex items-center gap-1 rounded-full bg-ml-blue/10 px-3 py-1.5 text-xs font-medium text-ml-blue-text hover:bg-ml-blue/15"
                aria-label={`Quitar filtro ${p.label}`}>
                {p.label}
                <RiCloseLine className="size-3.5" aria-hidden />
              </button>
            ))}
            <span className="ml-1">
              {span} días · {prev ? `variación contra los ${span} días anteriores` : "sin período anterior comparable"}
              {eventsInRange.length > 0 && <> · eventos: {eventsInRange.map((e) => e.name).join(", ")}</>}
            </span>
          </div>

          <TabsList className="mt-4 gap-4 overflow-x-auto border-b-0 sm:gap-6">
            <TabsTrigger value="overview" className="shrink-0 whitespace-nowrap rounded-sm px-1 pb-3 text-sm font-semibold focus-visible:outline-offset-0 data-[state=active]:text-ml-blue-text">Resumen</TabsTrigger>
            <TabsTrigger value="breakdown" className="shrink-0 whitespace-nowrap rounded-sm px-1 pb-3 text-sm font-semibold focus-visible:outline-offset-0 data-[state=active]:text-ml-blue-text">Campañas y SKUs</TabsTrigger>
            <TabsTrigger value="budget" className="shrink-0 whitespace-nowrap rounded-sm px-1 pb-3 text-sm font-semibold focus-visible:outline-offset-0 data-[state=active]:text-ml-blue-text">Mover presupuesto</TabsTrigger>
          </TabsList>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {total.spend === 0 ? (
          <Panel>
            <PanelTitle title="No hay inversión con estos filtros" subtitle="Probá con otro período o quitá algún filtro. Por ejemplo, la campaña de Hot Sale solo estuvo activa del 4 al 17 de mayo." />
          </Panel>
        ) : (
          <>
            <TabsContent value="overview" className="space-y-5">
              {losingCampaigns.length > 0 && (
                <div className="flex flex-col gap-2 rounded-md border border-ml-border border-l-4 border-l-ml-red bg-white px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-ml-text">
                    <span className="font-semibold">
                      {losingCampaigns.length} de {campaignRows.length} campañas pierden plata: {money(losingCampaigns.reduce((t, r) => t + r.m.profitAfterAds, 0))}
                    </span>{" "}
                    después de ads, con {percent(total.spend ? losingCampaigns.reduce((t, r) => t + r.m.spend, 0) / total.spend : null)} de la inversión. El total
                    se ve sano porque las ganadoras compensan.
                  </p>
                  <button type="button" onClick={() => setTab("budget")} className="shrink-0 rounded-full bg-ml-blue px-4 py-2 text-sm font-semibold text-white hover:bg-ml-blue-hover">
                    Ver dónde mover presupuesto
                  </button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" role="group" aria-label="Elegí la métrica del gráfico">
                {PRIMARY_KPIS.map((k, n) => {
                  const on = k.id === kpi;
                  const last = n === PRIMARY_KPIS.length - 1;
                  const v = k.value(total);
                  const bad = (k.id === "acos" && total.acos !== null && total.breakevenAcos !== null && total.acos > total.breakevenAcos) || (k.id === "profit" && total.profitAfterAds < 0);
                  return (
                    <button key={k.id} type="button" aria-pressed={on} onClick={() => setKpi(k.id)} title={k.hint} className={cx(selectorBase, selectorState(on), "flex flex-col items-stretch justify-start p-4", last && "col-span-2 lg:col-span-1")}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm text-ml-muted">
                          <span className={cx("size-2 shrink-0 rounded-full", on ? "" : "bg-gray-300")} style={on ? { background: k.series[0].color } : undefined} />
                          {k.label}
                        </span>
                      </span>
                      <span className={cx("tabular mt-2 block text-[20px] font-semibold leading-tight sm:text-[24px] xl:text-[28px]", bad ? "text-ml-red-text" : "text-ml-text")}>{k.format(v)}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ml-muted">
                        <DeltaPill d={k.id === "profit" && !(before && before.profitAfterAds > 0) ? null : delta(v, before ? k.value(before) : null, k.goodWhenUp)} />
                        {k.sub?.(total)}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Métricas del embudo">
                <span className="col-span-2 text-xs font-semibold text-ml-muted">Eficiencia y embudo</span>
                {FUNNEL_KPIS.map((k) => {
                  const on = k.id === kpi;
                  const v = k.value(total);
                  return (
                    <button key={k.id} type="button" aria-pressed={on} onClick={() => setKpi(k.id)} title={k.hint}
                      className={cx(selectorBase, selectorState(on), "flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2")}>
                      <span className={cx("size-2 rounded-full", on ? "bg-ml-blue" : "bg-gray-300")} />
                      <span className="text-sm text-ml-muted">{k.label}</span>
                      <span className="tabular text-lg font-semibold text-ml-text">{k.format(v)}</span>
                      <DeltaPill d={delta(v, before ? k.value(before) : null, k.goodWhenUp)} />
                    </button>
                  );
                })}
              </div>

              <Panel>
                <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-ml-text">{selected.label}</h2>
                    <p className="mt-0.5 text-sm text-ml-muted">{bucket === 7 ? "Por semana" : "Por día"}. {selected.hint.replace(/\.$/, "")}. Las franjas amarillas marcan eventos comerciales.</p>
                  </div>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ml-muted">
                    {selected.series.map((s) => (
                      <li key={s.key} className="flex items-center gap-1.5">
                        {s.kind === "bar" ? (
                          <span className="inline-block size-2.5 rounded-sm" style={{ background: s.signColors ? `linear-gradient(90deg, ${B.compare} 50%, ${B.negative} 50%)` : s.color }} />
                        ) : (
                          <span className={cx("inline-block h-0 w-4 border-t-2", s.dashed && "border-dashed")} style={{ borderColor: s.color }} />
                        )}
                        {s.label}
                      </li>
                    ))}
                  </ul>
                </div>
                <MainChart data={chartData} series={selected.series} format={selected.format} axisFormat={selected.axis} events={eventBands} />
              </Panel>

              <Panel>
                <PanelTitle title="Por categoría" subtitle="Electrónica tiene el margen más bajo: un ACoS que en otra categoría es sano, acá pierde plata." />
                <SortableTable caption="Métricas por categoría" rows={categoryRows} rowKey={(r) => r.id} columns={categoryColumns} initialSort={{ key: "spend", desc: true }} stickyFirst />
              </Panel>
            </TabsContent>

            <TabsContent value="breakdown" className="space-y-5">
              <Panel>
                <PanelTitle title="Campañas" subtitle="Hacé clic en un encabezado para ordenar. En rojo: ACoS por encima del equilibrio o ganancia negativa." />
                <SortableTable caption="Métricas por campaña" rows={campaignRows} rowKey={(r) => r.campaign.id} columns={campaignColumns} initialSort={{ key: "spend", desc: true }} stickyFirst />
              </Panel>
              <Panel>
                <PanelTitle title="Publicaciones (SKUs)" subtitle="El ACoS de equilibrio depende del costo del producto, que Mercado Libre no conoce. Si el vendedor no lo carga, se usa un default de la categoría." />
                <SortableTable caption="Métricas por publicación" rows={listingRows} rowKey={(r) => r.listing.id} columns={listingColumns} initialSort={{ key: "profit", desc: false }} stickyFirst />
              </Panel>
            </TabsContent>

            <TabsContent value="budget" className="space-y-5">
              <BudgetView rows={campaignRows} listings={listingRows} total={total} threshold={data.meta.scaleThreshold} endIso={endIso} dataEnd={data.meta.end} isNew={campaignIsNew} />
            </TabsContent>
          </>
        )}

        <Panel className="mt-8 text-sm text-ml-text">
          <PanelTitle title="Cómo se calculan las métricas" />
          <dl className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-2">
            {[
              ["ROAS", "ventas atribuidas ÷ inversión"],
              ["ACoS", "inversión ÷ ventas atribuidas"],
              ["TACoS", "inversión ÷ ventas totales de las publicaciones (ads + orgánicas)"],
              ["CPC · CTR · CVR", "inversión ÷ clics · clics ÷ impresiones · órdenes atribuidas ÷ clics"],
              ["Ventas atribuidas", "directas + indirectas, como las reporta Product Ads"],
              ["ACoS de equilibrio (SKU)", "(precio − costo − comisión − envío a cargo del vendedor − impuestos) ÷ precio"],
              ["ACoS de equilibrio (campaña, categoría)", "contribución de las ventas atribuidas ÷ ventas atribuidas"],
              ["Ganancia después de ads", "contribución de las ventas atribuidas − inversión"],
            ].map(([term, def]) => (
              <div key={term}>
                <dt className="inline font-semibold">{term}: </dt>
                <dd className="inline text-ml-muted">{def}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 flex gap-2 text-xs text-ml-muted">
            <RiAlertLine className="size-4 shrink-0 text-ml-orange" aria-hidden />
            Los ratios se calculan después de sumar numerador y denominador, nunca promediando filas. Supuesto de la v1: toda venta atribuida es incremental (k = 1), así que el equilibrio es optimista.
          </p>
        </Panel>

        <footer className="mt-6 pb-8">
          <p className="rounded-md border border-ml-border bg-white px-4 py-3 text-xs text-ml-muted shadow-card">
            <span className="font-semibold text-ml-text">Aviso: </span>
            este es un dashboard de prueba, hecho como proyecto personal con datos sintéticos. No tiene ningún tipo de relación con Mercado Libre ni con
            Mercado Ads, y no representa a ningún vendedor real. Las fechas de eventos son aproximadas.{" "}
            <a className="font-medium text-ml-blue-text hover:underline" href="https://github.com/nrohland/mercado-ads-measurement-demo">Código, SQL y PRD en GitHub</a>.
          </p>
        </footer>
      </main>
    </Tabs>
  );
}
