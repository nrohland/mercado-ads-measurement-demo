#!/usr/bin/env python3
"""Generate a seeded, synthetic Mercado Ads (Product Ads) dataset for one seller.

All data is invented. Nothing here comes from Mercado Libre or any real seller.
Output: one Parquet file per table in data/generated/, plus a DuckDB database
with the raw tables and the SQL models in sql/models/.
"""

from __future__ import annotations

import argparse
import csv
import math
import random
import sys
import tempfile
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import duckdb  # noqa: E402

from src.analytics.build_database import build_database  # noqa: E402

DEFAULT_SEED = 20260101
START = date(2026, 1, 1)
END = date(2026, 11, 30)

# category_id, name, commission_rate, default_cost_ratio, tax_rate
CATEGORIES = [
    ("CAT-HOG", "Hogar y Cocina", 0.140, 0.42, 0.040),
    ("CAT-ELE", "Electrónica y Audio", 0.130, 0.66, 0.040),
    ("CAT-DEP", "Deportes y Fitness", 0.145, 0.47, 0.040),
    ("CAT-BEB", "Bebés", 0.135, 0.45, 0.040),
]

# item_id, sku, title, category_id, price_usd, unit_cost_usd (None = not loaded by seller),
# shipping_cost_usd paid by the seller, organic orders per day at baseline, launch_date
LISTINGS = [
    ("ITEM-H01", "HOG-SAR-24", "Set de sartenes antiadherentes x3", "CAT-HOG", 64.0, 25.0, 6.5, 3.2, None),
    ("ITEM-H02", "HOG-CUC-16", "Set de cuchillos de acero 6 piezas", "CAT-HOG", 48.0, 18.5, 5.5, 2.6, None),
    ("ITEM-H03", "HOG-TER-1L", "Termo de acero 1 litro", "CAT-HOG", 32.0, 11.0, 5.5, 4.1, None),
    ("ITEM-H04", "HOG-ORG-06", "Organizadores de placard x6", "CAT-HOG", 29.0, 11.5, 5.5, 2.2, None),
    ("ITEM-H05", "HOG-LAM-01", "Lámpara de pie nórdica", "CAT-HOG", 89.0, 39.0, 9.0, 0.9, None),
    ("ITEM-H06", "HOG-ESP-60", "Espejo redondo 60 cm", "CAT-HOG", 72.0, 31.0, 9.0, 1.1, None),
    ("ITEM-H07", "HOG-FRE-5L", "Freidora de aire 5 litros", "CAT-HOG", 119.0, 58.0, 9.0, 2.4, date(2026, 10, 15)),
    ("ITEM-H08", "HOG-TAB-03", "Tablas de picar de bambú x3", "CAT-HOG", 26.0, None, 5.5, 2.0, None),
    ("ITEM-H09", "HOG-VAS-12", "Vasos de vidrio x12", "CAT-HOG", 34.0, None, 6.5, 1.6, None),
    ("ITEM-E01", "ELE-AUR-BT1", "Auriculares bluetooth in-ear", "CAT-ELE", 59.0, 37.0, 5.5, 4.5, None),
    ("ITEM-E02", "ELE-AUR-NC2", "Auriculares over-ear con cancelación", "CAT-ELE", 139.0, 92.0, 6.5, 1.8, None),
    ("ITEM-E03", "ELE-AUR-DEP", "Auriculares deportivos resistentes al agua", "CAT-ELE", 45.0, 28.0, 5.5, 2.7, None),
    ("ITEM-E04", "ELE-PAR-20W", "Parlante portátil 20 W", "CAT-ELE", 79.0, 47.0, 6.5, 2.2, None),
    ("ITEM-E05", "ELE-SMA-PLG", "Enchufe inteligente wifi x2", "CAT-ELE", 35.0, 18.5, 5.5, 2.4, None),
    ("ITEM-E06", "ELE-CAM-360", "Cámara de seguridad wifi 360", "CAT-ELE", 69.0, 39.0, 6.5, 1.9, None),
    ("ITEM-E07", "ELE-CAR-65W", "Cargador rápido 65 W", "CAT-ELE", 39.0, 23.0, 5.5, 3.0, None),
    ("ITEM-E08", "ELE-CAB-USC", "Cable USB-C reforzado x2", "CAT-ELE", 18.0, None, 4.5, 3.6, None),
    ("ITEM-E09", "ELE-SOP-MON", "Soporte articulado para monitor", "CAT-ELE", 55.0, 30.0, 9.0, 1.2, None),
    ("ITEM-D01", "DEP-ZAP-RUN", "Zapatillas de running livianas", "CAT-DEP", 95.0, 42.0, 7.0, 2.6, None),
    ("ITEM-D02", "DEP-REL-GPS", "Reloj deportivo con GPS", "CAT-DEP", 149.0, 72.0, 6.5, 1.1, None),
    ("ITEM-D03", "DEP-CAM-DRY", "Remera técnica dry-fit", "CAT-DEP", 24.0, 9.0, 4.5, 3.8, None),
    ("ITEM-D04", "DEP-MAN-YOG", "Mat de yoga 6 mm", "CAT-DEP", 34.0, 14.5, 6.5, 2.5, None),
    ("ITEM-D05", "DEP-MAN-10K", "Mancuernas ajustables 10 kg", "CAT-DEP", 79.0, 38.0, 9.0, 1.6, None),
    ("ITEM-D06", "DEP-BAN-ELA", "Bandas elásticas x5", "CAT-DEP", 22.0, 8.0, 4.5, 3.1, None),
    ("ITEM-D07", "DEP-BOT-750", "Botella térmica deportiva", "CAT-DEP", 21.0, None, 4.5, 2.8, None),
    ("ITEM-D08", "DEP-SOG-SAL", "Soga para saltar con contador", "CAT-DEP", 16.0, 6.0, 4.5, 2.2, None),
    ("ITEM-B01", "BEB-MOC-ERG", "Mochila portabebé ergonómica", "CAT-BEB", 69.0, 30.0, 6.5, 1.4, None),
    ("ITEM-B02", "BEB-MON-WIF", "Monitor de bebé con cámara", "CAT-BEB", 85.0, 46.0, 6.5, 1.0, None),
    ("ITEM-B03", "BEB-SIL-COM", "Silla de comer plegable", "CAT-BEB", 58.0, 26.0, 9.0, 1.3, None),
    ("ITEM-B04", "BEB-SET-BAN", "Set de baño para bebé", "CAT-BEB", 27.0, 11.0, 5.5, 1.9, None),
    ("ITEM-B05", "BEB-MAN-MUS", "Mantas de muselina x3", "CAT-BEB", 24.0, 9.5, 4.5, 2.1, None),
    ("ITEM-B06", "BEB-JUE-DID", "Juego didáctico de encastre", "CAT-BEB", 19.0, None, 4.5, 2.3, None),
]

# campaign_id, name, strategy, daily_budget, target_acos, start, end,
# base daily spend, cpc, ctr, true ACoS, item_ids, notes
CAMPAIGNS = [
    ("C01", "Hogar · Cocina best sellers", "Rentabilidad", 140.0, 0.15, START, None,
     85.0, 0.28, 0.0085, 0.10, ["ITEM-H01", "ITEM-H02", "ITEM-H03"], "Ganadora: ACoS muy por debajo del equilibrio"),
    ("C02", "Deportes · Running", "Rentabilidad", 110.0, 0.18, START, None,
     70.0, 0.31, 0.0080, 0.12, ["ITEM-D01", "ITEM-D02", "ITEM-D03"], "Ganadora con margen para escalar"),
    ("C03", "Electrónica · Auriculares", "Crecimiento", 160.0, 0.20, START, None,
     110.0, 0.36, 0.0095, 0.17, ["ITEM-E01", "ITEM-E02", "ITEM-E03"], "ROAS cercano a 6, pero pierde plata por margen bajo"),
    ("C04", "Electrónica · Parlantes y smart home", "Crecimiento", 120.0, 0.25, START, None,
     75.0, 0.34, 0.0090, 0.24, ["ITEM-E04", "ITEM-E05", "ITEM-E06"], "Perdedora: ACoS casi el doble del equilibrio"),
    ("C05", "Hogar · Organización y deco", "Visibilidad", 90.0, 0.40, START, None,
     45.0, 0.25, 0.0070, 0.20, ["ITEM-H04", "ITEM-H05", "ITEM-H06"], "Hoy rinde, pero el ACoS objetivo permite perder plata"),
    ("C06", "Hot Sale · Bebés", "Crecimiento", 320.0, 0.20, date(2026, 5, 4), date(2026, 5, 17),
     210.0, 0.29, 0.0105, 0.13, ["ITEM-B01", "ITEM-B02", "ITEM-B03"], "Campaña estacional de dos semanas"),
    ("C07", "Bebés · Siempre activa", "Rentabilidad", 80.0, 0.22, START, None,
     45.0, 0.27, 0.0080, 0.19, ["ITEM-B01", "ITEM-B02", "ITEM-B03", "ITEM-B04"], "Estable, cerca del equilibrio"),
    ("C08", "Deportes · Fitness en casa", "Rentabilidad", 70.0, 0.22, START, None,
     40.0, 0.24, 0.0078, 0.21, ["ITEM-D04", "ITEM-D05", "ITEM-D06"], "Estable, cerca del equilibrio"),
    ("C09", "Lanzamiento · Freidora de aire", "Crecimiento", 100.0, 0.30, date(2026, 10, 15), None,
     70.0, 0.33, 0.0090, 0.24, ["ITEM-H07"], "Nueva: el ACoS baja a medida que aprende"),
    ("C10", "Catálogo · Resto de publicaciones", "Rentabilidad", 90.0, 0.25, START, None,
     55.0, 0.22, 0.0060, 0.10, ["ITEM-H08", "ITEM-H09", "ITEM-E07", "ITEM-E08", "ITEM-E09",
                                "ITEM-D07", "ITEM-D08", "ITEM-B05", "ITEM-B06"], "Mezcla: algunas publicaciones de electrónica pierden plata"),
]

# Approximate 2026 dates for Argentine retail events. Synthetic: used only to shape demand.
EVENTS = [
    ("EV01", date(2026, 5, 11), date(2026, 5, 13), "Hot Sale", {"*": 2.2, "CAT-BEB": 2.5, "CAT-ELE": 2.5}),
    ("EV02", date(2026, 6, 10), date(2026, 6, 20), "Día del Padre", {"CAT-ELE": 1.6, "CAT-DEP": 1.6}),
    ("EV03", date(2026, 8, 5), date(2026, 8, 15), "Día del Niño", {"CAT-BEB": 1.8}),
    ("EV04", date(2026, 10, 7), date(2026, 10, 17), "Día de la Madre", {"CAT-HOG": 1.6}),
    ("EV05", date(2026, 11, 2), date(2026, 11, 4), "CyberMonday", {"*": 2.3}),
    ("EV06", date(2026, 11, 27), date(2026, 11, 30), "Black Friday", {"*": 1.8}),
]

MONTHLY = {
    "CAT-HOG": [0.88, 0.90, 1.00, 1.00, 1.02, 0.98, 1.00, 1.00, 1.02, 1.06, 1.10, 1.15],
    "CAT-ELE": [0.85, 0.88, 0.95, 0.98, 1.00, 1.05, 1.08, 1.00, 1.00, 1.02, 1.12, 1.20],
    "CAT-DEP": [1.22, 1.05, 1.10, 1.00, 0.92, 0.88, 0.86, 0.90, 1.05, 1.10, 1.12, 1.10],
    "CAT-BEB": [0.95, 0.95, 1.00, 1.00, 1.00, 1.00, 1.02, 1.05, 1.00, 1.00, 1.02, 1.05],
}
WEEKDAY = [1.12, 1.08, 1.02, 1.00, 0.95, 0.88, 0.92]  # Monday..Sunday
DIRECT_SHARE = 0.82

TABLE_SCHEMAS = {
    "dim_category": "category_id VARCHAR, category_name VARCHAR, commission_rate DOUBLE, default_cost_ratio DOUBLE, tax_rate DOUBLE",
    "dim_listing": "item_id VARCHAR, sku VARCHAR, title VARCHAR, category_id VARCHAR, price_usd DOUBLE, unit_cost_usd DOUBLE, shipping_cost_usd DOUBLE, launch_date DATE",
    "dim_campaign": "campaign_id VARCHAR, campaign_name VARCHAR, strategy VARCHAR, daily_budget_usd DOUBLE, target_acos DOUBLE, start_date DATE, end_date DATE, notes VARCHAR",
    "dim_campaign_listing": "campaign_id VARCHAR, item_id VARCHAR",
    "dim_event": "event_id VARCHAR, event_name VARCHAR, start_date DATE, end_date DATE",
    "fact_ads_daily": "date_day DATE, campaign_id VARCHAR, item_id VARCHAR, impressions BIGINT, clicks BIGINT, spend_usd DOUBLE, direct_orders BIGINT, indirect_orders BIGINT, direct_revenue_usd DOUBLE, indirect_revenue_usd DOUBLE",
    "fact_listing_sales_daily": "date_day DATE, item_id VARCHAR, orders BIGINT, revenue_usd DOUBLE",
}


def days(start: date, end: date):
    d = start
    while d <= end:
        yield d
        d += timedelta(days=1)


def poisson(rng: random.Random, lam: float) -> int:
    if lam <= 0:
        return 0
    if lam > 60:
        return max(0, round(rng.gauss(lam, math.sqrt(lam))))
    limit, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rng.random()
        if p <= limit:
            return k
        k += 1


def binomial(rng: random.Random, n: int, p: float) -> int:
    if n > 200:
        return max(0, min(n, round(rng.gauss(n * p, math.sqrt(n * p * (1 - p))))))
    return sum(rng.random() < p for _ in range(n))


def demand_factor(category_id: str, d: date) -> float:
    factor = MONTHLY[category_id][d.month - 1] * WEEKDAY[d.weekday()]
    factor *= 1 + 0.012 * (d.month - 1)  # slow account growth through the year
    for _, start, end, _, lift in EVENTS:
        if start <= d <= end:
            factor *= lift.get(category_id, lift.get("*", 1.0))
        elif lift.get("*") and start - timedelta(days=6) <= d < start:
            factor *= 0.88  # buyers wait for the big sale
    return factor


def event_on(d: date) -> bool:
    return any(start <= d <= end for _, start, end, _, _ in EVENTS)


def generate(seed: int, start: date, end: date) -> dict[str, list[tuple]]:
    rng = random.Random(seed)
    listings = {row[0]: row for row in LISTINGS}
    category = {row[0]: row for row in CATEGORIES}
    ads_rows, sales_rows = [], []
    attributed = {}  # (date, item) -> (orders, revenue)

    for (cid, _, _, budget, _, c_start, c_end, base_spend, cpc, ctr, true_acos, items, _) in CAMPAIGNS:
        weights = {i: rng.uniform(0.7, 1.3) * listings[i][7] for i in items}
        total_w = sum(weights.values())
        for d in days(max(start, c_start), min(end, c_end or end)):
            planned = []
            for item_id in items:
                launch = listings[item_id][8]
                if launch and d < launch:
                    continue
                cat_id = listings[item_id][3]
                spend = base_spend * weights[item_id] / total_w * demand_factor(cat_id, d)
                spend *= rng.lognormvariate(0, 0.18)
                planned.append([item_id, spend])
            total = sum(s for _, s in planned)
            if total > budget:  # budget cap: impressions are lost when demand spikes
                for row in planned:
                    row[1] *= budget / total
            for item_id, spend in planned:
                price = listings[item_id][4]
                day_cpc = cpc * rng.lognormvariate(0, 0.08) * (1.15 if event_on(d) else 1.0)
                clicks = max(0, round(spend / day_cpc))
                if clicks == 0:
                    continue
                impressions = round(clicks / (ctr * rng.lognormvariate(0, 0.10)))
                acos = true_acos * (0.82 if event_on(d) else 1.0)
                if cid == "C09":  # learning phase: ACoS falls over the first weeks
                    age = (d - c_start).days
                    acos = true_acos * (1 + 1.1 * math.exp(-age / 14))
                acos *= rng.lognormvariate(0, 0.12)
                orders = poisson(rng, clicks * day_cpc / acos / price)
                direct = binomial(rng, orders, DIRECT_SHARE)
                indirect = orders - direct
                spend_usd = round(clicks * day_cpc, 2)
                ads_rows.append((d, cid, item_id, impressions, clicks, spend_usd, direct, indirect,
                                 round(direct * price, 2), round(indirect * price, 2)))
                o, r = attributed.get((d, item_id), (0, 0.0))
                attributed[(d, item_id)] = (o + orders, r + orders * price)

    for item_id, sku, title, cat_id, price, cost, ship, organic_base, launch in LISTINGS:
        for d in days(max(start, launch or start), end):
            organic = poisson(rng, organic_base * demand_factor(cat_id, d))
            ad_orders, ad_revenue = attributed.get((d, item_id), (0, 0.0))
            orders = organic + ad_orders
            if orders:
                sales_rows.append((d, item_id, orders, round(organic * price + ad_revenue, 2)))

    return {
        "dim_category": CATEGORIES,
        "dim_listing": [(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[8]) for r in LISTINGS],
        "dim_campaign": [(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[12]) for c in CAMPAIGNS],
        "dim_campaign_listing": [(c[0], i) for c in CAMPAIGNS for i in c[11]],
        "dim_event": [(e[0], e[3], e[1], e[2]) for e in EVENTS],
        "fact_ads_daily": ads_rows,
        "fact_listing_sales_daily": sales_rows,
    }


def write_parquet(tables: dict[str, list[tuple]], output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    conn = duckdb.connect()
    with tempfile.TemporaryDirectory() as tmp:
        for name, rows in tables.items():
            csv_path = Path(tmp) / f"{name}.csv"
            with csv_path.open("w", newline="", encoding="utf-8") as handle:
                csv.writer(handle).writerows(["" if v is None else v for v in row] for row in rows)
            columns = ", ".join(f"'{col.split()[0]}': '{col.split()[1]}'"
                                for col in TABLE_SCHEMAS[name].split(", "))
            target = (output_dir / f"{name}.parquet").as_posix()
            conn.execute(
                f"COPY (SELECT * FROM read_csv('{csv_path.as_posix()}', header=false, columns={{{columns}}}, nullstr='')) "
                f"TO '{target}' (FORMAT parquet)"
            )
    conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "data" / "generated")
    parser.add_argument("--database", type=Path, default=ROOT / "data" / "mercado_ads.duckdb")
    args = parser.parse_args()
    tables = generate(args.seed, START, END)
    write_parquet(tables, args.output_dir)
    build_database(args.output_dir, args.database)
    print(f"Generated {len(tables['fact_ads_daily'])} ad rows and "
          f"{len(tables['fact_listing_sales_daily'])} sales rows (seed {args.seed})")


if __name__ == "__main__":
    main()
