-- One row per day x campaign x listing. Additive measures only; ratios are computed after aggregation.
-- attributed = direct + indirect, as Product Ads reports them.
-- attributed_contribution_usd = attributed revenue x the listing's margin before ads (= breakeven ACoS).
CREATE OR REPLACE VIEW marts.ads_daily AS
SELECT
  f.date_day,
  f.campaign_id,
  cp.campaign_name,
  f.item_id,
  u.sku,
  u.category_id,
  u.category_name,
  f.impressions,
  f.clicks,
  f.spend_usd,
  f.direct_orders,
  f.indirect_orders,
  f.direct_orders + f.indirect_orders AS attributed_orders,
  f.direct_revenue_usd,
  f.indirect_revenue_usd,
  f.direct_revenue_usd + f.indirect_revenue_usd AS attributed_revenue_usd,
  (f.direct_revenue_usd + f.indirect_revenue_usd) * u.breakeven_acos AS attributed_contribution_usd
FROM raw.fact_ads_daily AS f
JOIN raw.dim_campaign AS cp ON cp.campaign_id = f.campaign_id
JOIN marts.listing_unit_economics AS u ON u.item_id = f.item_id;
