"use client";

// Account-team view: which campaigns earn money at their current ACoS and where to move budget.
// The scatter uses Recharts directly (Tremor has no scatter chart).
import { useState } from "react";
import {
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { RiInformationLine } from "@remixicon/react";
import { Panel, PanelTitle, Pill, type Tone } from "@/components/ui";
import { SortableTable, type Column } from "@/components/sortable-table";
import { budgetAction, withIncrementality, type BudgetAction, type Campaign, type Listing, type Metrics } from "@/lib/metrics";
import { breakeven, compactMoney, money, percent, percent0 } from "@/lib/format";
import { cx } from "@/lib/tremor-cx";

type CampaignRow = { campaign: Campaign; m: Metrics };
type ListingRow = { listing: Listing; m: Metrics };

const ACTION: Record<BudgetAction, { label: string; tone: Tone; color: string }> = {
  scale: { label: "Escalar", tone: "positive", color: "#00A650" },
  keep: { label: "Mantener", tone: "warning", color: "#FF7733" },
  cut: { label: "Recortar", tone: "negative", color: "#F23D4F" },
};
const REFERENCE = "#333333";

const shortName = (name: string) => name.split(" · ")[1] ?? name;

function advice(r: { campaign: Campaign; m: Metrics; be: number | null; ended: boolean }, action: BudgetAction | null, threshold: number) {
  const { be } = r;
  if (r.ended) {
    return action === "cut"
      ? `Finalizada. Si se repite en el próximo evento, usá un ACoS objetivo de ${percent(be)} o menos.`
      : "Finalizada. Replicá la configuración en el próximo evento.";
  }
  const parts: string[] = [];
  if (action === "scale") parts.push(`Subí presupuesto. Hay ${percent(be! - r.m.acos!)} de margen hasta el equilibrio.`);
  if (action === "keep") parts.push(`Mantené. Para escalar, el ACoS tiene que bajar a ${percent(threshold * be!)}.`);
  if (action === "cut") parts.push(be !== null && be > 0 ? `Bajá el ACoS objetivo a ${percent(be)} o recortá presupuesto.` : "Pausala: sin margen para pagar ads.");
  if (be !== null && r.campaign.targetAcos > be && action !== "cut") parts.push(`Ajustá el objetivo de ${percent(r.campaign.targetAcos)} a ${percent(be)} o menos.`);
  return parts.join(" ");
}

/** Pick a label side per point so labels do not overlap (greedy, in normalized chart space). */
function placeLabels(points: { x: number; y: number; text: string }[], xMax: number, yMax: number) {
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const sides = ["right", "left", "top", "bottom"] as const;
  return points.map((p) => {
    const px = p.x / xMax;
    const py = p.y / yMax;
    const w = 0.012 * p.text.length + 0.02;
    const h = 0.07;
    for (const side of sides) {
      const box =
        side === "right" ? { x0: px + 0.01, x1: px + 0.01 + w, y0: py - h / 2, y1: py + h / 2 }
        : side === "left" ? { x0: px - 0.01 - w, x1: px - 0.01, y0: py - h / 2, y1: py + h / 2 }
        : side === "top" ? { x0: px - w / 2, x1: px + w / 2, y0: py + 0.02, y1: py + 0.02 + h }
        : { x0: px - w / 2, x1: px + w / 2, y0: py - 0.02 - h, y1: py - 0.02 };
      const inside = box.x0 >= -0.02 && box.x1 <= 1.0;
      const clear = boxes.every((b) => box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1);
      if (inside && clear) {
        boxes.push(box);
        return side;
      }
    }
    return "right";
  });
}

export function BudgetView({
  rows,
  listings,
  total,
  threshold,
  endIso,
  dataEnd,
  isNew,
}: {
  rows: CampaignRow[];
  listings: ListingRow[];
  total: Metrics;
  threshold: number;
  endIso: string;
  dataEnd: string;
  isNew: (c: Campaign, endIso: string) => boolean;
}) {
  const [k, setK] = useState(1);

  const classified = rows.map((r) => {
    const adj = withIncrementality(r.m, k);
    return {
      ...r,
      be: adj.breakevenAcos,
      profit: adj.profitAfterAds,
      ended: !!r.campaign.endDate && r.campaign.endDate < dataEnd,
      action: budgetAction(r.m.acos, adj.breakevenAcos, threshold),
    };
  });
  const losing = classified.filter((r) => r.action === "cut");
  const spendCut = losing.reduce((s, r) => s + r.m.spend, 0);
  const lossCut = losing.reduce((s, r) => s + r.profit, 0);
  const spendScale = classified.filter((r) => r.action === "scale").reduce((s, r) => s + r.m.spend, 0);
  const misconfigured = classified.filter((r) => r.be !== null && r.campaign.targetAcos > r.be);
  const losingListings = listings
    .map((r) => ({ ...r, be: r.listing.breakevenAcos * k, profit: withIncrementality(r.m, k).profitAfterAds }))
    .filter((r) => r.m.spend > 0 && r.profit < 0);

  const raw = classified
    .filter((r) => r.action !== null && r.be !== null && r.be > 0)
    .map((r) => ({
      id: r.campaign.id,
      name: r.campaign.name,
      label: shortName(r.campaign.name),
      spend: Math.round(r.m.spend),
      ratio: Math.round((r.m.acos! / r.be!) * 1000) / 10,
      acos: r.m.acos,
      be: r.be,
      action: r.action as BudgetAction,
    }));
  // Round axis: 4–5 ticks at 1/2/5 x 10^n steps, with headroom for labels.
  const rawMax = Math.max(1, ...raw.map((p) => p.spend)) * 1.08;
  const magnitude = 10 ** Math.floor(Math.log10(rawMax / 4));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((v) => rawMax / v <= 5)!;
  const xMax = Math.ceil(rawMax / step) * step;
  const xTicks = Array.from({ length: Math.round(xMax / step) + 1 }, (_, n) => n * step);
  const yMax = Math.max(200, Math.ceil(Math.max(0, ...raw.map((p) => p.ratio)) / 50) * 50 + 25);
  const sides = placeLabels(raw.map((p) => ({ x: p.spend, y: p.ratio, text: p.label })), xMax, yMax);
  const points = raw.map((p, n) => ({ ...p, side: sides[n] }));
  const yTicks = [0, 50, threshold * 100, 100, 150, 200, 250, 300].filter((t) => t <= yMax);

  const columns: Column<(typeof classified)[number]>[] = [
    {
      key: "name", label: "Campaña", value: (r) => r.campaign.name,
      render: (r) => (
        <div className="min-w-48">
          <div className="font-semibold text-ml-text">{r.campaign.name}</div>
          {r.ended && <div className="text-xs text-ml-muted">Finalizada</div>}
          {isNew(r.campaign, endIso) && <div className="text-xs text-ml-blue-text">Nueva: todavía en aprendizaje</div>}
        </div>
      ),
    },
    {
      key: "action", label: "Estado", value: (r) => (r.action ? ["scale", "keep", "cut"].indexOf(r.action) : null),
      render: (r) => (
        <div className="flex flex-col items-start gap-1">
          {r.action && <Pill tone={ACTION[r.action].tone}>{ACTION[r.action].label}</Pill>}
          {r.be !== null && r.campaign.targetAcos > r.be && !r.ended && <Pill tone="negative">Objetivo &gt; equilibrio</Pill>}
        </div>
      ),
    },
    { key: "advice", label: "Qué hacer", render: (r) => <span className="block min-w-[280px] max-w-sm whitespace-normal text-ml-text">{advice(r, r.action, threshold)}</span>, className: "whitespace-normal" },
    {
      key: "profit", label: "Ganancia después de ads", numeric: true, value: (r) => r.profit,
      render: (r) => <span className={cx("font-semibold", r.profit < 0 ? "text-ml-red-text" : "text-ml-green-text")}>{money(r.profit)}</span>,
    },
    { key: "acos", label: "ACoS", numeric: true, value: (r) => r.m.acos, render: (r) => percent(r.m.acos) },
    { key: "be", label: "Equilibrio", numeric: true, value: (r) => r.be, render: (r) => breakeven(r.be) },
    {
      key: "target", label: "ACoS objetivo", numeric: true, value: (r) => r.campaign.targetAcos,
      render: (r) => <span className={cx(r.be !== null && r.campaign.targetAcos > r.be && "font-semibold text-ml-red-text")}>{percent(r.campaign.targetAcos)}</span>,
    },
    { key: "spend", label: "Inversión", numeric: true, value: (r) => r.m.spend, render: (r) => money(r.m.spend) },
  ];

  const listingColumns: Column<(typeof losingListings)[number]>[] = [
    { key: "sku", label: "Publicación", value: (r) => r.listing.title, render: (r) => <div><div className="font-semibold text-ml-text">{r.listing.title}</div><div className="text-xs text-ml-muted">{r.listing.sku}</div></div> },
    { key: "profit", label: "Pérdida", numeric: true, value: (r) => r.profit, render: (r) => <span className="font-semibold text-ml-red-text">{money(r.profit)}</span> },
    { key: "acos", label: "ACoS", numeric: true, value: (r) => r.m.acos, render: (r) => percent(r.m.acos) },
    { key: "be", label: "Equilibrio", numeric: true, value: (r) => r.be, render: (r) => breakeven(r.be) },
    { key: "spend", label: "Inversión", numeric: true, value: (r) => r.m.spend, render: (r) => money(r.m.spend) },
    { key: "cost", label: "Origen del costo", value: (r) => r.listing.costSource, render: (r) => (r.listing.costSource === "seller" ? <Pill tone="neutral">Vendedor</Pill> : <Pill tone="warning">Default</Pill>) },
  ];

  const kpi = (label: string, value: string, sub: string, tone?: "bad") => (
    <Panel className="p-4">
      <p className="text-sm text-ml-muted">{label}</p>
      <p className={cx("tabular mt-1 text-[28px] font-semibold leading-tight", tone === "bad" ? "text-ml-red-text" : "text-ml-text")}>{value}</p>
      <p className="mt-1 text-xs text-ml-muted">{sub}</p>
    </Panel>
  );

  return (
    <>
      <Panel className="border-l-4 border-l-ml-blue">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold text-ml-text">¿Cuántas de estas ventas pasarían igual sin ads?</h2>
            <p className="mt-1 text-sm text-ml-muted">
              Atribuido no es lo mismo que incremental. k es la parte de las ventas atribuidas que los ads causaron de verdad. Con k = 1 (el supuesto de la v1)
              todo cuenta; con k menor, el equilibrio baja y más campañas pierden plata. En producción, k se estima con experimentos de holdout.
            </p>
          </div>
          <div className="w-full shrink-0 md:w-72">
            <label htmlFor="k" className="flex items-baseline justify-between text-sm text-ml-muted">
              Incrementalidad (k)
              <span className="tabular text-lg font-semibold text-ml-text">{k.toFixed(2).replace(".", ",")}</span>
            </label>
            <input id="k" type="range" min={0.3} max={1} step={0.05} value={k} onChange={(e) => setK(Number(e.target.value))}
              className="mt-2 w-full accent-ml-blue" aria-describedby="k-summary" />
            <p id="k-summary" className="mt-1 text-xs text-ml-muted">
              Con k = {k.toFixed(2).replace(".", ",")}, <span className="font-semibold text-ml-text">{losing.length} de {classified.length}</span> campañas pierden plata.
            </p>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpi("Inversión por encima del equilibrio", percent(total.spend ? spendCut / total.spend : null), `${money(spendCut)} en ${losing.length} campañas para recortar`, "bad")}
        {kpi("Resultado de esas campañas", money(lossCut), "Ganancia después de ads", lossCut < 0 ? "bad" : undefined)}
        {kpi("Inversión en campañas para escalar", money(spendScale), `ACoS ≤ ${percent0(threshold)} de su equilibrio`)}
        {kpi("ACoS objetivo mal configurado", `${misconfigured.length} de ${classified.length}`, "Campañas con objetivo mayor al equilibrio")}
      </div>

      <Panel>
        <PanelTitle
          title="Dónde está cada campaña"
          subtitle="Eje vertical: ACoS como % de su equilibrio (100% = no gana ni pierde). Eje horizontal: inversión. En la zona roja, la campaña pierde plata."
        />
        <div className="h-96" role="img" aria-label="Gráfico de dispersión: inversión contra ACoS como porcentaje del equilibrio, por campaña">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 12, right: 92, bottom: 28, left: 0 }}>
              <CartesianGrid stroke="#F0F0F0" vertical={false} />
              <ReferenceArea y1={100} y2={yMax} fill="#F23D4F" fillOpacity={0.06} ifOverflow="hidden" />
              <XAxis type="number" dataKey="spend" name="Inversión" domain={[0, xMax]} ticks={xTicks} tickFormatter={compactMoney} tick={{ fontSize: 12, fill: "#666666" }} stroke="#E5E5E5" tickLine={false}
                label={{ value: "Inversión (USD)", position: "insideBottom", offset: -16, fontSize: 12, fill: "#666666" }} />
              <YAxis type="number" dataKey="ratio" name="ACoS / equilibrio" domain={[0, yMax]} ticks={yTicks} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12, fill: "#666666" }} axisLine={false} tickLine={false} width={52} />
              <ReferenceLine y={100} stroke={REFERENCE} strokeDasharray="5 4" label={{ value: "Equilibrio", position: "right", fontSize: 12, fill: REFERENCE, className: "max-md:hidden" }} />
              <ReferenceLine y={threshold * 100} stroke="#999999" strokeDasharray="2 4" label={{ value: `Escalar ≤ ${percent0(threshold)}`, position: "right", fontSize: 12, fill: "#666666", className: "max-md:hidden" }} />
              <Tooltip
                cursor={{ strokeDasharray: "3 3" }}
                content={({ payload }) => {
                  const p = payload?.[0]?.payload as (typeof points)[number] | undefined;
                  if (!p) return null;
                  return (
                    <div className="rounded-md border border-ml-border bg-white px-3 py-2 text-xs shadow-card">
                      <p className="font-semibold text-ml-text">{p.name}</p>
                      <p className="tabular text-ml-muted">Inversión {money(p.spend)} · ACoS {percent(p.acos)} · equilibrio {percent(p.be)}</p>
                      <p className="mt-0.5 font-medium text-ml-text">{ACTION[p.action].label}</p>
                    </div>
                  );
                }}
              />
              <Scatter data={points} isAnimationActive={false}>
                {points.map((p) => <Cell key={p.id} fill={ACTION[p.action].color} stroke="#FFFFFF" strokeWidth={1.5} />)}
                <LabelList
                  dataKey="label"
                  content={(props) => {
                    const { x, y, width, index, value } = props as { x: number; y: number; width: number; index: number; value: string };
                    const side = points[index]?.side ?? "right";
                    const cx0 = x + width / 2;
                    const pos = { right: { x: cx0 + 9, y: y + width / 2 + 4, a: "start" as const }, left: { x: cx0 - 9, y: y + width / 2 + 4, a: "end" as const }, top: { x: cx0, y: y - 6, a: "middle" as const }, bottom: { x: cx0, y: y + width + 14, a: "middle" as const } }[side];
                    return <text x={pos.x} y={pos.y} textAnchor={pos.a} fontSize={12} fill="#1A1A1A" className="max-md:hidden">{value}</text>;
                  }}
                />
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ml-muted">
          {(Object.keys(ACTION) as BudgetAction[]).map((a) => (
            <li key={a} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: ACTION[a].color }} />{ACTION[a].label}</li>
          ))}
          <li className="flex items-center gap-1.5"><span className="inline-block h-0 w-4 border-t-2 border-dashed border-ml-reference" />Equilibrio</li>
          <li className="md:hidden">Tocá un punto para ver la campaña.</li>
        </ul>
      </Panel>

      <Panel>
        <PanelTitle title="Recomendación por campaña" subtitle="Para la conversación con el vendedor: qué mover y por qué, con el período y los filtros elegidos." />
        <div className="hidden md:block">
          <SortableTable caption="Recomendación de presupuesto por campaña" rows={classified} rowKey={(r) => r.campaign.id} columns={columns} initialSort={{ key: "profit", desc: false }} stickyFirst />
        </div>
        <ul className="space-y-3 md:hidden">
          {[...classified].sort((a, b) => a.profit - b.profit).map((r) => (
            <li key={r.campaign.id} className="rounded-md border border-ml-border p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold text-ml-text">{r.campaign.name}</p>
                {r.action && <Pill tone={ACTION[r.action].tone}>{ACTION[r.action].label}</Pill>}
              </div>
              <p className={cx("tabular mt-2 text-2xl font-semibold", r.profit < 0 ? "text-ml-red-text" : "text-ml-green-text")}>{money(r.profit)}</p>
              <p className="tabular text-xs text-ml-muted">
                ACoS {percent(r.m.acos)} · equilibrio {breakeven(r.be)} · objetivo {percent(r.campaign.targetAcos)} · inversión {money(r.m.spend)}
              </p>
              {r.be !== null && r.campaign.targetAcos > r.be && !r.ended && <Pill tone="negative" className="mt-2">Objetivo &gt; equilibrio</Pill>}
              <p className="mt-2 text-sm text-ml-text">{advice(r, r.action, threshold)}</p>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel>
        <PanelTitle
          title="Publicaciones que pierden plata con ads"
          subtitle="Aunque la campaña esté en verde, estas publicaciones tienen ACoS por encima de su equilibrio. Candidatas a sacar de la campaña o a otra estrategia."
        />
        {losingListings.length ? (
          <>
            <div className="hidden md:block">
              <SortableTable caption="Publicaciones con ganancia negativa después de ads" rows={losingListings} rowKey={(r) => r.listing.id} columns={listingColumns} initialSort={{ key: "profit", desc: false }} stickyFirst />
            </div>
            <ul className="space-y-3 md:hidden">
              {[...losingListings].sort((a, b) => a.profit - b.profit).map((r) => (
                <li key={r.listing.id} className="rounded-md border border-ml-border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-ml-text">{r.listing.title}</p>
                      <p className="text-xs text-ml-muted">{r.listing.sku}</p>
                    </div>
                    {r.listing.costSource === "seller" ? <Pill tone="neutral">Vendedor</Pill> : <Pill tone="warning">Default</Pill>}
                  </div>
                  <p className="tabular mt-2 text-xl font-semibold text-ml-red-text">{money(r.profit)}</p>
                  <p className="tabular text-xs text-ml-muted">ACoS {percent(r.m.acos)} · equilibrio {breakeven(r.be)} · inversión {money(r.m.spend)}</p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-ml-muted">Ninguna publicación pierde plata en este período.</p>
        )}
      </Panel>

      <Panel>
        <p className="flex gap-2 text-sm text-ml-text">
          <RiInformationLine className="mt-0.5 size-4 shrink-0 text-ml-blue" aria-hidden />
          <span>
            <span className="font-semibold">Supuestos de esta vista. </span>
            Escalar si el ACoS es ≤ {percent0(threshold)} del equilibrio, mantener hasta el 100% y recortar por encima. El equilibrio usa el costo cargado por el
            vendedor o, si falta, un default de la categoría. Un equilibrio negativo (&quot;Sin margen&quot;) significa que la publicación pierde plata aun sin ads.
          </span>
        </p>
      </Panel>
    </>
  );
}
