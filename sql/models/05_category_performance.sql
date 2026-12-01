-- Category metrics, rolled up from listings. Ratios are recomputed from summed components.
CREATE OR REPLACE VIEW marts.category_performance AS
SELECT
  category_id,
  category_name,
  SUM(impressions) AS impressions,
  SUM(clicks) AS clicks,
  SUM(spend_usd) AS spend_usd,
  SUM(attributed_orders) AS attributed_orders,
  SUM(attributed_revenue_usd) AS attributed_revenue_usd,
  SUM(total_revenue_usd) AS total_revenue_usd,
  SUM(profit_after_ads_usd) AS profit_after_ads_usd,
  SUM(attributed_revenue_usd) / NULLIF(SUM(spend_usd), 0) AS roas,
  SUM(spend_usd) / NULLIF(SUM(attributed_revenue_usd), 0) AS acos,
  SUM(spend_usd) / NULLIF(SUM(total_revenue_usd), 0) AS tacos,
  SUM(spend_usd) / NULLIF(SUM(clicks), 0) AS cpc_usd,
  SUM(clicks) / NULLIF(SUM(impressions), 0) AS ctr,
  SUM(attributed_orders) / NULLIF(SUM(clicks), 0) AS cvr,
  (SUM(profit_after_ads_usd) + SUM(spend_usd)) / NULLIF(SUM(attributed_revenue_usd), 0) AS breakeven_acos
FROM marts.sku_performance
GROUP BY category_id, category_name;
