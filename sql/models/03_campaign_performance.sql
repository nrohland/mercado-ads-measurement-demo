-- Campaign metrics for the full period, plus the "where to move budget" classification.
-- Campaign breakeven ACoS = attributed contribution / attributed revenue (revenue-weighted across its listings).
-- Rules: scale if ACoS <= 70% of breakeven; keep if <= breakeven; cut if above.
-- target_misconfigured flags a target ACoS above breakeven (the campaign is allowed to lose money).
CREATE OR REPLACE VIEW marts.campaign_performance AS
WITH agg AS (
  SELECT
    campaign_id,
    MIN(date_day) AS first_day,
    MAX(date_day) AS last_day,
    SUM(impressions) AS impressions,
    SUM(clicks) AS clicks,
    SUM(spend_usd) AS spend_usd,
    SUM(attributed_orders) AS attributed_orders,
    SUM(direct_revenue_usd) AS direct_revenue_usd,
    SUM(indirect_revenue_usd) AS indirect_revenue_usd,
    SUM(attributed_revenue_usd) AS attributed_revenue_usd,
    SUM(attributed_contribution_usd) AS attributed_contribution_usd
  FROM marts.ads_daily
  GROUP BY campaign_id
), metrics AS (
  SELECT
    c.campaign_id,
    c.campaign_name,
    c.strategy,
    c.daily_budget_usd,
    c.target_acos,
    a.first_day,
    a.last_day,
    a.impressions,
    a.clicks,
    a.spend_usd,
    a.attributed_orders,
    a.direct_revenue_usd,
    a.indirect_revenue_usd,
    a.attributed_revenue_usd,
    a.attributed_contribution_usd,
    a.attributed_contribution_usd - a.spend_usd AS profit_after_ads_usd,
    a.attributed_revenue_usd / NULLIF(a.spend_usd, 0) AS roas,
    a.spend_usd / NULLIF(a.attributed_revenue_usd, 0) AS acos,
    a.spend_usd / NULLIF(a.clicks, 0) AS cpc_usd,
    a.clicks / NULLIF(a.impressions, 0) AS ctr,
    a.attributed_orders / NULLIF(a.clicks, 0) AS cvr,
    a.attributed_contribution_usd / NULLIF(a.attributed_revenue_usd, 0) AS breakeven_acos
  FROM raw.dim_campaign AS c
  JOIN agg AS a ON a.campaign_id = c.campaign_id
)
SELECT
  *,
  acos / NULLIF(breakeven_acos, 0) AS acos_to_breakeven,
  CASE
    WHEN acos <= 0.70 * breakeven_acos THEN 'scale'
    WHEN acos <= breakeven_acos THEN 'keep'
    ELSE 'cut'
  END AS budget_action,
  target_acos > breakeven_acos AS target_misconfigured
FROM metrics;
