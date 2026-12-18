"""Download CAISO locational marginal prices (LMP) for the SP15 trading hub from OASIS.

Two markets:
  dam  Day-ahead market, hourly        (OASIS query PRC_LMP,       market DAM)
  rtm  Real-time market, 5-minute RTD  (OASIS query PRC_INTVL_LMP, market RTM)

The 2025 day-ahead files were first fetched for the PPA Risk Engine with this same query and are reused
unchanged. OASIS rejects long queries and throttles rapid ones, so the year is pulled in 7-day
windows with a pause between calls. Raw CSVs are saved unchanged in data/raw/lmp/<market>/ so the
processing step can be audited.

Usage:  python pipeline/fetch_lmp.py --market rtm --year 2025
"""
from __future__ import annotations

import argparse
import io
import time
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

OASIS = "https://oasis.caiso.com/oasisapi/SingleZip"
NODE = "TH_SP15_GEN-APND"
ROOT = Path(__file__).resolve().parents[1]
QUERY = {
    "dam": {"queryname": "PRC_LMP", "version": "12", "market_run_id": "DAM"},
    "rtm": {"queryname": "PRC_INTVL_LMP", "version": "3", "market_run_id": "RTM"},
}


def windows(year: int, days: int = 7):
    """Yield (start, end) UTC datetimes covering the Pacific-time year, with an hour to spare at each end.

    07:00 UTC is midnight Pacific standard time. Processing trims to the exact local year.
    """
    start = datetime(year, 1, 1, 7, tzinfo=timezone.utc)
    stop = datetime(year + 1, 1, 1, 9, tzinfo=timezone.utc)
    while start < stop:
        end = min(start + timedelta(days=days), stop)
        yield start, end
        start = end


def fetch(market: str, start: datetime, end: datetime, retries: int = 6) -> bytes:
    params = {
        **QUERY[market],
        "startdatetime": start.strftime("%Y%m%dT%H:%M-0000"),
        "enddatetime": end.strftime("%Y%m%dT%H:%M-0000"),
        "node": NODE,
        "resultformat": "6",  # CSV
    }
    for attempt in range(retries):
        try:
            r = requests.get(OASIS, params=params, timeout=180, headers={"User-Agent": "grid-dispatch-study"})
            if r.ok and r.content[:2] == b"PK":
                z = zipfile.ZipFile(io.BytesIO(r.content))
                name = z.namelist()[0]
                if name.endswith(".csv"):
                    return z.read(name)
        except requests.RequestException:
            pass
        time.sleep(20 * (attempt + 1))
    raise RuntimeError(f"OASIS {market} request failed for the window starting {start:%Y-%m-%d}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--market", choices=sorted(QUERY), required=True)
    ap.add_argument("--year", type=int, default=2025)
    args = ap.parse_args()
    out_dir = ROOT / "data" / "raw" / "lmp" / args.market
    out_dir.mkdir(parents=True, exist_ok=True)
    for start, end in windows(args.year):
        out = out_dir / f"prc_lmp_{args.market}_{start:%Y%m%d}.csv"
        if out.exists():
            print(f"skip {out.name}", flush=True)
            continue
        out.write_bytes(fetch(args.market, start, end))
        print(f"saved {out.name}", flush=True)
        time.sleep(12)


if __name__ == "__main__":
    main()
