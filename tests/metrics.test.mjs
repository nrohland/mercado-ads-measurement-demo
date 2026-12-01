// Checks that the front-end metric layer (lib/metrics.ts) matches the SQL models
// exported in public/data/dashboard.json -> reference. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { aggregate, budgetAction, createModel, toMetrics } from "../lib/metrics.ts";

const data = JSON.parse(await readFile(new URL("../public/data/dashboard.json", import.meta.url), "utf8"));
const model = createModel(data);
const all = { start: 0, end: data.days.length - 1, campaigns: [], categories: [] };
const result = aggregate(model, all);

const close = (actual, expected, label) => {
  if (expected === null) return assert.equal(actual, null, label);
  const tolerance = Math.max(1e-6, Math.abs(expected) * 1e-6) + 0.02;
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected}`);
};

test("campaign metrics match marts.campaign_performance", () => {
  for (const ref of data.reference.campaigns) {
    const m = toMetrics(result.byCampaign[model.campaignIndex.get(ref.campaign_id)]);
    const label = ref.campaign_id;
    close(m.spend, ref.spend_usd, `${label} spend`);
    close(m.attributedRevenue, ref.attributed_revenue_usd, `${label} revenue`);
    for (const [key, col] of [["roas", "roas"], ["acos", "acos"], ["cpc", "cpc_usd"], ["ctr", "ctr"], ["cvr", "cvr"], ["breakevenAcos", "breakeven_acos"]]) {
      close(m[key], ref[col], `${label} ${key}`);
    }
    close(m.profitAfterAds, ref.profit_after_ads_usd, `${label} profit`);
    assert.equal(budgetAction(m.acos, m.breakevenAcos, data.meta.scaleThreshold), ref.budget_action, `${label} action`);
  }
});

test("SKU metrics match marts.sku_performance, including TACoS", () => {
  for (const ref of data.reference.skus) {
    const m = toMetrics(result.byListing[model.listingIndex.get(ref.item_id)]);
    close(m.spend, ref.spend_usd, `${ref.sku} spend`);
    close(m.totalRevenue, ref.total_revenue_usd, `${ref.sku} total revenue`);
    close(m.acos, ref.acos, `${ref.sku} acos`);
    close(m.tacos, ref.tacos, `${ref.sku} tacos`);
    close(m.profitAfterAds, ref.profit_after_ads_usd, `${ref.sku} profit`);
  }
});

test("category and account metrics match the SQL models", () => {
  for (const ref of data.reference.categories) {
    const m = toMetrics(result.byCategory.get(ref.category_id));
    close(m.acos, ref.acos, `${ref.category_name} acos`);
    close(m.tacos, ref.tacos, `${ref.category_name} tacos`);
    close(m.breakevenAcos, ref.breakeven_acos, `${ref.category_name} breakeven`);
  }
  const m = toMetrics(result.total);
  close(m.spend, data.reference.account.spend_usd, "account spend");
  close(m.tacos, data.reference.account.tacos, "account tacos");
});

test("filters narrow the totals", () => {
  const one = aggregate(model, { ...all, campaigns: ["C01"] });
  close(one.total.spend, data.reference.campaigns.find((c) => c.campaign_id === "C01").spend_usd, "C01 only");
  const cat = aggregate(model, { ...all, categories: ["CAT-ELE"] });
  close(cat.total.spend, data.reference.categories.find((c) => c.category_id === "CAT-ELE").spend_usd, "Electronics only");
  const firstWeek = aggregate(model, { ...all, end: 6 });
  assert.ok(firstWeek.total.spend < result.total.spend / 20);
});

test("budget rule boundaries", () => {
  assert.equal(budgetAction(0.06, 0.10, 0.7), "scale");
  assert.equal(budgetAction(0.10, 0.10, 0.7), "keep");
  assert.equal(budgetAction(0.11, 0.10, 0.7), "cut");
  assert.equal(budgetAction(null, 0.10, 0.7), null);
});

test("incrementality k = 1 leaves results unchanged and lower k is stricter", async () => {
  const { withIncrementality } = await import("../lib/metrics.ts");
  const m = toMetrics(result.total);
  assert.equal(withIncrementality(m, 1).profitAfterAds, m.profitAfterAds);
  assert.ok(withIncrementality(m, 0.5).profitAfterAds < m.profitAfterAds);
  close(withIncrementality(m, 0.5).breakevenAcos, m.breakevenAcos / 2, "half breakeven");
});
