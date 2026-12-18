"""Download CAISO's Production and Curtailments Data workbooks for 2025.

Source: https://www.caiso.com/library/production-curtailments-data
  production-and-curtailments-data-2025.xlsx                 5-minute load, solar, wind, net load (full year);
                                                             curtailments January to May
  production-and-curtailments-data-june-december-2025.xlsx  5-minute curtailments, full year (one-time bulk upload)

All values are MW. Saved unchanged in data/raw/production/.

Usage:  python pipeline/fetch_production.py
"""
from __future__ import annotations

from pathlib import Path

import requests

BASE = "https://www.caiso.com/documents/"
FILES = [
    "production-and-curtailments-data-2025.xlsx",
    "production-and-curtailments-data-june-december-2025.xlsx",
]
OUT = Path(__file__).resolve().parents[1] / "data" / "raw" / "production"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        path = OUT / name
        if path.exists():
            print(f"skip {name}")
            continue
        r = requests.get(BASE + name, timeout=300, headers={"User-Agent": "grid-dispatch-study"})
        r.raise_for_status()
        path.write_bytes(r.content)
        print(f"saved {name} ({len(r.content) / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
