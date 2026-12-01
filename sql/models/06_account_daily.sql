-- Account-level daily trend: ad metrics plus total sales for TACoS.
CREATE OR REPLACE VIEW marts.account_daily AS
WITH ads AS (
  SELECT
    date_day,
    SUM(impressions) AS impressions,
    SUM(clicks) AS clicks,
    SUM(spend_usd) AS spend_usd,
    SUM(attributed_orders) AS attributed_orders,
    SUM(attributed_revenue_usd) AS attributed_revenue_usd
  FROM marts.ads_daily
  GROUP BY date_day
), sales AS (
  SELECT date_day, SUM(revenue_usd) AS total_revenue_usd
  FROM raw.fact_listing_sales_daily
  GROUP BY date_day
)
SELECT
  s.date_day,
  COALESCE(a.impressions, 0) AS impressions,
  COALESCE(a.clicks, 0) AS clicks,
  COALESCE(a.spend_usd, 0) AS spend_usd,
  COALESCE(a.attributed_orders, 0) AS attributed_orders,
  COALESCE(a.attributed_revenue_usd, 0) AS attributed_revenue_usd,
  s.total_revenue_usd,
  a.attributed_revenue_usd / NULLIF(a.spend_usd, 0) AS roas,
  a.spend_usd / NULLIF(a.attributed_revenue_usd, 0) AS acos,
  a.spend_usd / NULLIF(s.total_revenue_usd, 0) AS tacos,
  a.spend_usd / NULLIF(a.clicks, 0) AS cpc_usd,
  a.clicks / NULLIF(a.impressions, 0) AS ctr,
  a.attributed_orders / NULLIF(a.clicks, 0) AS cvr
FROM sales AS s
LEFT JOIN ads AS a ON a.date_day = s.date_day;
