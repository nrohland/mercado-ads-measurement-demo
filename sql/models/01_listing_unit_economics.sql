-- Unit economics and breakeven ACoS by listing (SKU).
-- breakeven_acos = contribution before ads / price. Above it, each attributed sale loses money.
-- Unit cost comes from the seller; if missing, the category default cost ratio is used.
CREATE OR REPLACE VIEW marts.listing_unit_economics AS
WITH costs AS (
  SELECT
    l.item_id,
    l.sku,
    l.title,
    l.category_id,
    c.category_name,
    l.launch_date,
    l.price_usd,
    COALESCE(l.unit_cost_usd, l.price_usd * c.default_cost_ratio) AS unit_cost_usd,
    CASE WHEN l.unit_cost_usd IS NULL THEN 'category_default' ELSE 'seller' END AS cost_source,
    l.price_usd * c.commission_rate AS commission_usd,
    l.shipping_cost_usd,
    l.price_usd * c.tax_rate AS tax_usd
  FROM raw.dim_listing AS l
  JOIN raw.dim_category AS c ON c.category_id = l.category_id
)
SELECT
  *,
  price_usd - unit_cost_usd - commission_usd - shipping_cost_usd - tax_usd AS contribution_before_ads_usd,
  (price_usd - unit_cost_usd - commission_usd - shipping_cost_usd - tax_usd) / NULLIF(price_usd, 0) AS breakeven_acos
FROM costs;
