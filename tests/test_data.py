"""Data and SQL checks: determinism, scenario stories, and BigQuery portability."""

import sys
import unittest
from pathlib import Path

import duckdb
import sqlglot

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scripts.generate_data import END, START, generate  # noqa: E402

DB = ROOT / "data" / "mercado_ads.duckdb"


class SqlPortability(unittest.TestCase):
    def test_models_parse_as_bigquery(self):
        for model in sorted((ROOT / "sql" / "models").glob("*.sql")):
            with self.subTest(model=model.name):
                statements = sqlglot.parse(model.read_text(), read="bigquery")
                self.assertEqual(len([s for s in statements if s]), 1)

    def test_models_avoid_duckdb_only_syntax(self):
        banned = ["::", "date_trunc('", "ilike", "qualify", "list_", "struct_pack", "strftime"]
        for model in sorted((ROOT / "sql" / "models").glob("*.sql")):
            text = model.read_text().lower()
            for token in banned:
                self.assertNotIn(token, text, f"{token} in {model.name}")


class Generator(unittest.TestCase):
    def test_same_seed_same_data(self):
        a = generate(7, START, END)["fact_ads_daily"][:500]
        b = generate(7, START, END)["fact_ads_daily"][:500]
        self.assertEqual(a, b)


@unittest.skipUnless(DB.exists(), "run scripts/generate_data.py first")
class Scenario(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.conn = duckdb.connect(str(DB), read_only=True)

    @classmethod
    def tearDownClass(cls):
        cls.conn.close()

    def one(self, sql):
        return self.conn.execute(sql).fetchone()

    def test_grain_is_unique(self):
        dupes = self.one("SELECT COUNT(*) FROM (SELECT date_day, campaign_id, item_id FROM raw.fact_ads_daily GROUP BY 1, 2, 3 HAVING COUNT(*) > 1)")[0]
        self.assertEqual(dupes, 0)

    def test_funnel_is_consistent(self):
        bad = self.one("SELECT COUNT(*) FROM marts.ads_daily WHERE clicks > impressions OR attributed_orders > clicks OR spend_usd < 0")[0]
        self.assertEqual(bad, 0)

    def test_total_sales_include_attributed_sales(self):
        bad = self.one("""
            SELECT COUNT(*) FROM (
              SELECT a.date_day, a.item_id, SUM(a.attributed_revenue_usd) AS attr, MAX(s.revenue_usd) AS total
              FROM marts.ads_daily a LEFT JOIN raw.fact_listing_sales_daily s USING (date_day, item_id)
              GROUP BY 1, 2) WHERE attr > COALESCE(total, 0) + 0.01""")[0]
        self.assertEqual(bad, 0)

    def test_stories(self):
        actions = dict(self.conn.execute("SELECT campaign_id, budget_action FROM marts.campaign_performance").fetchall())
        self.assertEqual(actions["C01"], "scale")
        self.assertEqual(actions["C02"], "scale")
        self.assertEqual(actions["C03"], "cut")
        self.assertEqual(actions["C04"], "cut")
        roas_c03 = self.one("SELECT roas FROM marts.campaign_performance WHERE campaign_id = 'C03'")[0]
        self.assertGreater(roas_c03, 5)  # good-looking ROAS that still loses money
        self.assertTrue(self.one("SELECT target_misconfigured FROM marts.campaign_performance WHERE campaign_id = 'C05'")[0])
        defaults = self.one("SELECT COUNT(*) FROM marts.listing_unit_economics WHERE cost_source = 'category_default'")[0]
        self.assertEqual(defaults, 5)


if __name__ == "__main__":
    unittest.main()
