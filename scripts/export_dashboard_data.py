#!/usr/bin/env python3
"""Export the SQL models to one static JSON file for the dashboard.

The front end needs to filter by date, campaign and category without a server,
so the export holds additive daily measures (columnar, campaign x listing x day)
plus the SQL model outputs for the full period. The front end sums the measures
and computes ratios with the same formulas; tests/metrics.test.mjs checks that
its full-period totals match the SQL models.
"""

from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[1]


def rows(conn, sql: str) -> list[dict]:
    result = conn.execute(sql)
    columns = [c[0] for c in result.description]
    return [dict(zip(columns, r)) for r in result.fetchall()]


def clean(value):
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, float):
        return round(value, 10)
    return value


def export(database: Path, output: Path) -> None:
    conn = duckdb.connect(str(database), read_only=True)
    try:
        days = [r["date_day"] for r in rows(conn, "SELECT date_day FROM marts.account_daily ORDER BY date_day")]
        categories = rows(conn, "SELECT category_id AS id, category_name AS name FROM raw.dim_category ORDER BY category_name")
        listings = rows(conn, """
            SELECT item_id AS id, sku, title, category_id AS category, price_usd AS price,
                   unit_cost_usd AS unitCost, cost_source AS costSource,
                   commission_usd AS commission, shipping_cost_usd AS shipping, tax_usd AS tax,
                   contribution_before_ads_usd AS contribution, breakeven_acos AS breakevenAcos
            FROM marts.listing_unit_economics ORDER BY item_id""")
        campaigns = rows(conn, """
            SELECT campaign_id AS id, campaign_name AS name, strategy, daily_budget_usd AS dailyBudget,
                   target_acos AS targetAcos, start_date AS startDate, end_date AS endDate, notes
            FROM raw.dim_campaign ORDER BY campaign_id""")
        for campaign in campaigns:
            campaign["items"] = [r[0] for r in conn.execute(
                "SELECT item_id FROM raw.dim_campaign_listing WHERE campaign_id = ? ORDER BY item_id",
                [campaign["id"]]).fetchall()]
        events = rows(conn, "SELECT event_name AS name, start_date AS start, end_date AS \"end\" FROM raw.dim_event ORDER BY start_date")
        day_index = {d: n for n, d in enumerate(days)}
        camp_index = {c["id"]: n for n, c in enumerate(campaigns)}
        item_index = {l["id"]: n for n, l in enumerate(listings)}

        ads = {k: [] for k in ["d", "c", "i", "imp", "clk", "spend", "dOrd", "iOrd", "dRev", "iRev"]}
        for r in conn.execute("""
            SELECT date_day, campaign_id, item_id, impressions, clicks, spend_usd,
                   direct_orders, indirect_orders, direct_revenue_usd, indirect_revenue_usd
            FROM marts.ads_daily ORDER BY date_day, campaign_id, item_id""").fetchall():
            for key, value in zip(ads, [day_index[r[0]], camp_index[r[1]], item_index[r[2]], *r[3:]]):
                ads[key].append(round(value, 2) if isinstance(value, float) else value)

        sales = {k: [] for k in ["d", "i", "orders", "revenue"]}
        for r in conn.execute("""
            SELECT date_day, item_id, orders, revenue_usd
            FROM raw.fact_listing_sales_daily ORDER BY date_day, item_id""").fetchall():
            for key, value in zip(sales, [day_index[r[0]], item_index[r[1]], r[2], round(r[3], 2)]):
                sales[key].append(value)

        reference = {
            "campaigns": rows(conn, "SELECT * FROM marts.campaign_performance ORDER BY campaign_id"),
            "skus": rows(conn, "SELECT * FROM marts.sku_performance ORDER BY item_id"),
            "categories": rows(conn, "SELECT * FROM marts.category_performance ORDER BY category_id"),
            "account": rows(conn, """
                SELECT SUM(spend_usd) AS spend_usd, SUM(attributed_revenue_usd) AS attributed_revenue_usd,
                       SUM(total_revenue_usd) AS total_revenue_usd,
                       SUM(spend_usd) / NULLIF(SUM(total_revenue_usd), 0) AS tacos
                FROM marts.account_daily""")[0],
        }
    finally:
        conn.close()

    payload = {
        "meta": {
            "seller": "Vendedor demo (datos sintéticos)",
            "site": "Mercado Libre Argentina (simulado)",
            "currency": "USD",
            "start": days[0].isoformat(),
            "end": days[-1].isoformat(),
            "scaleThreshold": 0.70,
        },
        "days": days,
        "categories": categories,
        "listings": listings,
        "campaigns": campaigns,
        "events": events,
        "ads": ads,
        "sales": sales,
        "reference": reference,
    }
    text = json.dumps(payload, default=clean, ensure_ascii=False, separators=(",", ":"))
    # json.dumps does not call default() for floats; round them through a second pass.
    payload = json.loads(text, parse_float=lambda s: round(float(s), 10))
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Exported {output} ({output.stat().st_size // 1024} KB)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=ROOT / "data" / "mercado_ads.duckdb")
    parser.add_argument("--output", type=Path, default=ROOT / "public" / "data" / "dashboard.json")
    args = parser.parse_args()
    export(args.database, args.output)


if __name__ == "__main__":
    main()
