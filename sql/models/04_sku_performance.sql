-- Listing (SKU) metrics. TACoS uses total sales of the listing (ads + organic).
CREATE OR REPLACE VIEW marts.sku_performance AS
WITH ads AS (
  SELECT
    item_id,
    SUM(impressions) AS impressions,
    SUM(clicks) AS clicks,
    SUM(spend_usd) AS spend_usd,
    SUM(attributed_orders) AS attributed_orders,
    SUM(attributed_revenue_usd) AS attributed_revenue_usd,
    SUM(attributed_contribution_usd) AS attributed_contribution_usd
  FROM marts.ads_daily
  GROUP BY item_id
), sales AS (
  SELECT item_id, SUM(orders) AS total_orders, SUM(revenue_usd) AS total_revenue_usd
  FROM raw.fact_listing_sales_daily
  GROUP BY item_id
)
SELECT
  u.item_id,
  u.sku,
  u.title,
  u.category_id,
  u.category_name,
  u.price_usd,
  u.unit_cost_usd,
  u.cost_source,
  u.contribution_before_ads_usd,
  u.breakeven_acos,
  COALESCE(a.impressions, 0) AS impressions,
  COALESCE(a.clicks, 0) AS clicks,
  COALESCE(a.spend_usd, 0) AS spend_usd,
  COALESCE(a.attributed_orders, 0) AS attributed_orders,
  COALESCE(a.attributed_revenue_usd, 0) AS attributed_revenue_usd,
  COALESCE(s.total_orders, 0) AS total_orders,
  COALESCE(s.total_revenue_usd, 0) AS total_revenue_usd,
  COALESCE(a.attributed_contribution_usd, 0) - COALESCE(a.spend_usd, 0) AS profit_after_ads_usd,
  a.attributed_revenue_usd / NULLIF(a.spend_usd, 0) AS roas,
  a.spend_usd / NULLIF(a.attributed_revenue_usd, 0) AS acos,
  a.spend_usd / NULLIF(s.total_revenue_usd, 0) AS tacos,
  a.spend_usd / NULLIF(a.clicks, 0) AS cpc_usd,
  a.clicks / NULLIF(a.impressions, 0) AS ctr,
  a.attributed_orders / NULLIF(a.clicks, 0) AS cvr
FROM marts.listing_unit_economics AS u
LEFT JOIN ads AS a ON a.item_id = u.item_id
LEFT JOIN sales AS s ON s.item_id = u.item_id;
