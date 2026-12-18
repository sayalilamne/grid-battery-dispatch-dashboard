"""Download CAISO "Today's Outlook" daily history files for each day of the year.

  fuelsource.csv  5-minute supply by fuel, including Batteries (positive = discharging, negative = charging)
  demand.csv      5-minute actual demand plus CAISO's day-ahead and hour-ahead demand forecasts

These are the same public files that the GridStatus library reads. Times are Pacific prevailing time.
Raw files are saved unchanged in data/raw/outlook/<kind>/.

Usage:  python pipeline/fetch_outlook.py --year 2025
"""
from __future__ import annotations

import argparse
import time
from datetime import date, timedelta
from pathlib import Path

import requests

URL = "https://www.caiso.com/outlook/history/{day:%Y%m%d}/{kind}.csv"
KINDS = ["fuelsource", "demand"]
ROOT = Path(__file__).resolve().parents[1]


def fetch(url: str, retries: int = 5) -> bytes:
    for attempt in range(retries):
        try:
            r = requests.get(url, timeout=60, headers={"User-Agent": "grid-dispatch-study"})
            if r.ok and r.content.startswith(b"Time,"):
                return r.content
        except requests.RequestException:
            pass
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"failed: {url}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--year", type=int, default=2025)
    args = ap.parse_args()
    day, end = date(args.year, 1, 1), date(args.year + 1, 1, 1)
    while day < end:
        for kind in KINDS:
            out = ROOT / "data" / "raw" / "outlook" / kind / f"{kind}_{day:%Y%m%d}.csv"
            out.parent.mkdir(parents=True, exist_ok=True)
            if not out.exists():
                out.write_bytes(fetch(URL.format(day=day, kind=kind)))
                time.sleep(0.5)
        day += timedelta(days=1)
    print("done", flush=True)


if __name__ == "__main__":
    main()
