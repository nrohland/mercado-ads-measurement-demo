#!/usr/bin/env python3
"""Build a local DuckDB database: raw tables from Parquet, then the SQL models in order."""

from __future__ import annotations

import argparse
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "sql" / "models"


def build_database(parquet_dir: Path, database_path: Path) -> None:
    database_path = database_path.resolve()
    database_path.parent.mkdir(parents=True, exist_ok=True)
    if database_path.exists():
        database_path.unlink()
    conn = duckdb.connect(str(database_path))
    try:
        conn.execute("CREATE SCHEMA raw")
        conn.execute("CREATE SCHEMA marts")
        for path in sorted(parquet_dir.resolve().glob("*.parquet")):
            source = path.as_posix().replace("'", "''")
            conn.execute(f"CREATE TABLE raw.{path.stem} AS SELECT * FROM read_parquet('{source}')")
        for model in sorted(MODELS_DIR.glob("*.sql")):
            conn.execute(model.read_text(encoding="utf-8"))
    finally:
        conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parquet-dir", type=Path, default=ROOT / "data" / "generated")
    parser.add_argument("--database", type=Path, default=ROOT / "data" / "mercado_ads.duckdb")
    args = parser.parse_args()
    build_database(args.parquet_dir, args.database)
    print(f"Built {args.database}")


if __name__ == "__main__":
    main()
