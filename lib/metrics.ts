// Metric layer for the front end. Same formulas as sql/models/*.sql:
// sum additive measures first, then compute ratios. tests/metrics.test.mjs checks
// that full-period results match the SQL models.

export type Listing = {
  id: string;
  sku: string;
  title: string;
  category: string;
  price: number;
  unitCost: number;
  costSource: "seller" | "category_default";
  commission: number;
  shipping: number;
  tax: number;
  contribution: number;
  breakevenAcos: number;
};

export type Campaign = {
  id: string;
  name: string;
  strategy: string;
  dailyBudget: number;
  targetAcos: number;
  startDate: string;
  endDate: string | null;
  notes: string;
  items: string[];
};

export type DashboardData = {
  meta: { seller: string; site: string; currency: string; start: string; end: string; scaleThreshold: number };
  days: string[];
  categories: { id: string; name: string }[];
  listings: Listing[];
  campaigns: Campaign[];
  events: { name: string; start: string; end: string }[];
  ads: {
    d: number[]; c: number[]; i: number[]; imp: number[]; clk: number[]; spend: number[];
    dOrd: number[]; iOrd: number[]; dRev: number[]; iRev: number[];
  };
  sales: { d: number[]; i: number[]; orders: number[]; revenue: number[] };
};

export type Filters = {
  start: number; // index into days, inclusive
  end: number; // inclusive
  campaigns: string[]; // empty = all
  categories: string[]; // empty = all
};

export type Totals = {
  impressions: number;
  clicks: number;
  spend: number;
  directOrders: number;
  indirectOrders: number;
  directRevenue: number;
  indirectRevenue: number;
  attributedContribution: number;
  totalRevenue: number;
};

export type Metrics = Totals & {
  attributedOrders: number;
  attributedRevenue: number;
  roas: number | null;
  acos: number | null;
  tacos: number | null;
  cpc: number | null;
  ctr: number | null;
  cvr: number | null;
  breakevenAcos: number | null;
  profitAfterAds: number;
};

export type BudgetAction = "scale" | "keep" | "cut";

const div = (a: number, b: number): number | null => (b === 0 ? null : a / b);

export const emptyTotals = (): Totals => ({
  impressions: 0, clicks: 0, spend: 0, directOrders: 0, indirectOrders: 0,
  directRevenue: 0, indirectRevenue: 0, attributedContribution: 0, totalRevenue: 0,
});

/** ROAS = attributed revenue / spend; ACoS = spend / attributed revenue; TACoS = spend / total revenue;
 *  CPC = spend / clicks; CTR = clicks / impressions; CVR = attributed orders / clicks;
 *  breakeven ACoS = attributed contribution before ads / attributed revenue;
 *  profit after ads = attributed contribution - spend. */
export function toMetrics(t: Totals): Metrics {
  const attributedOrders = t.directOrders + t.indirectOrders;
  const attributedRevenue = t.directRevenue + t.indirectRevenue;
  return {
    ...t,
    attributedOrders,
    attributedRevenue,
    roas: div(attributedRevenue, t.spend),
    acos: div(t.spend, attributedRevenue),
    tacos: t.totalRevenue > 0 ? t.spend / t.totalRevenue : null,
    cpc: div(t.spend, t.clicks),
    ctr: div(t.clicks, t.impressions),
    cvr: div(attributedOrders, t.clicks),
    breakevenAcos: div(t.attributedContribution, attributedRevenue),
    profitAfterAds: t.attributedContribution - t.spend,
  };
}

/** Same rule as marts.campaign_performance.budget_action. */
export function budgetAction(acos: number | null, breakeven: number | null, threshold: number): BudgetAction | null {
  if (acos === null || breakeven === null) return null;
  if (acos <= threshold * breakeven) return "scale";
  if (acos <= breakeven) return "keep";
  return "cut";
}

export type Model = {
  data: DashboardData;
  listingIndex: Map<string, number>;
  campaignIndex: Map<string, number>;
};

export function createModel(data: DashboardData): Model {
  return {
    data,
    listingIndex: new Map(data.listings.map((l, n) => [l.id, n])),
    campaignIndex: new Map(data.campaigns.map((c, n) => [c.id, n])),
  };
}

/** Listings in scope: category filter, and (if set) only listings advertised by the selected campaigns. */
export function listingsInScope(model: Model, f: Filters): boolean[] {
  const { data } = model;
  const cats = new Set(f.categories);
  const fromCampaigns = new Set(
    data.campaigns.filter((c) => f.campaigns.includes(c.id)).flatMap((c) => c.items),
  );
  return data.listings.map(
    (l) => (cats.size === 0 || cats.has(l.category)) && (fromCampaigns.size === 0 || fromCampaigns.has(l.id)),
  );
}

export type Breakdowns = {
  total: Totals;
  byCampaign: Totals[];
  byListing: Totals[];
  byCategory: Map<string, Totals>;
  byDay: Totals[]; // indexed by day index
};

/** One pass over the ad rows and the sales rows, grouped every way the dashboard needs. */
export function aggregate(model: Model, f: Filters): Breakdowns {
  const { data } = model;
  const inScope = listingsInScope(model, f);
  const campaignSet = new Set(f.campaigns.map((id) => model.campaignIndex.get(id)));
  const byCampaign = data.campaigns.map(emptyTotals);
  const byListing = data.listings.map(emptyTotals);
  const byDay = data.days.map(emptyTotals);
  const byCategory = new Map(data.categories.map((c) => [c.id, emptyTotals()]));
  const total = emptyTotals();
  const a = data.ads;

  for (let r = 0; r < a.d.length; r++) {
    const day = a.d[r];
    if (day < f.start || day > f.end) continue;
    const item = a.i[r];
    if (!inScope[item]) continue;
    if (campaignSet.size > 0 && !campaignSet.has(a.c[r])) continue;
    const listing = data.listings[item];
    const contribution = (a.dRev[r] + a.iRev[r]) * listing.breakevenAcos;
    for (const t of [total, byCampaign[a.c[r]], byListing[item], byDay[day], byCategory.get(listing.category)!]) {
      t.impressions += a.imp[r];
      t.clicks += a.clk[r];
      t.spend += a.spend[r];
      t.directOrders += a.dOrd[r];
      t.indirectOrders += a.iOrd[r];
      t.directRevenue += a.dRev[r];
      t.indirectRevenue += a.iRev[r];
      t.attributedContribution += contribution;
    }
  }

  const s = data.sales;
  for (let r = 0; r < s.d.length; r++) {
    const day = s.d[r];
    if (day < f.start || day > f.end) continue;
    const item = s.i[r];
    if (!inScope[item]) continue;
    const revenue = s.revenue[r];
    total.totalRevenue += revenue;
    byListing[item].totalRevenue += revenue;
    byDay[day].totalRevenue += revenue;
    byCategory.get(data.listings[item].category)!.totalRevenue += revenue;
  }
  return { total, byCampaign, byListing, byCategory, byDay };
}

/** Sum totals over day buckets (daily or weekly) for trend charts. `days` is the bucket length (the last one can be partial). */
export function bucketDays(byDay: Totals[], start: number, end: number, size: number): { from: number; days: number; totals: Totals }[] {
  const out: { from: number; days: number; totals: Totals }[] = [];
  for (let from = start; from <= end; from += size) {
    const totals = emptyTotals();
    for (let d = from; d < Math.min(from + size, end + 1); d++) {
      const t = byDay[d];
      for (const key of Object.keys(totals) as (keyof Totals)[]) totals[key] += t[key];
    }
    out.push({ from, days: Math.min(from + size, end + 1) - from, totals });
  }
  return out;
}

/** Incrementality adjustment: k = share of attributed sales the ads actually caused (k = 1 means all).
 *  Effective breakeven ACoS = k x breakeven; profit after ads = k x attributed contribution - spend. */
export function withIncrementality(m: Metrics, k: number): { breakevenAcos: number | null; profitAfterAds: number } {
  return {
    breakevenAcos: m.breakevenAcos === null ? null : k * m.breakevenAcos,
    profitAfterAds: k * m.attributedContribution - m.spend,
  };
}
