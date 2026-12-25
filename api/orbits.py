"""Vercel endpoint that provides fresh public TLEs for catalogued objects.

Only rows with a specific NORAD catalog number are requested. Generic debris
cloud labels intentionally have no live TLE: assigning one arbitrarily would
misrepresent the fragment's real position.
"""
import csv
from concurrent.futures import ThreadPoolExecutor
import json
import time
from pathlib import Path
from http.server import BaseHTTPRequestHandler
from urllib.request import Request, urlopen

DATA = Path(__file__).parent.parent / "data" / "sample_events.csv"
CACHE_SECONDS = 2 * 60 * 60
_cache = {"at": 0, "data": {}}


def catalog_rows():
    with DATA.open(encoding="utf-8") as file:
        return [row for row in csv.DictReader(file) if row.get("norad_id")]


def parse_feed(lines, group=None):
    for idx, first in enumerate(lines[:-1]):
        second = lines[idx+1]
        if not first.startswith("1 ") or not second.startswith("2 "):
            continue
        number = first[2:7].strip()
        if not number.isdecimal() or number != second[2:7].strip():
            continue
        name = lines[idx-1] if idx and not lines[idx-1].startswith("2 ") else ""
        yield dict(norad_id=str(int(number)), tle1=first, tle2=second,
                   name=name[:48], group=group, retrieved_at=int(time.time()))


def fetch_feed(query):
    url = "https://celestrak.org/NORAD/elements/gp.php?" + query + "&FORMAT=TLE"
    request = Request(url, headers={"User-Agent": "OrbitalGuard-Demo/1.0"})
    with urlopen(request, timeout=8) as response:
        lines = response.read().decode("utf-8").splitlines()
    group = query[6:] if query.startswith("GROUP=") else None
    return list(parse_feed([line.strip() for line in lines if line.strip()], group))


def live_orbits():
    if time.time() - _cache["at"] < CACHE_SECONDS:
        return _cache["data"]
    rows = catalog_rows()
    results = {}
    seen = set()
    # Limit the size of the interactive 24-hour search on modest laptops.
    queries = ["CATNR="+row["norad_id"] for row in rows]
    queries += ["GROUP=weather", "GROUP=iridium-33-debris"]
    with ThreadPoolExecutor(max_workers=7) as pool:
        jobs = [pool.submit(fetch_feed,q) for q in queries]
        for i,job in enumerate(jobs):
            try:
                feed = job.result()
            except (OSError, ValueError):
                continue
            count = 0
            for record in feed:
                number = record["norad_id"]
                if number in seen:
                    continue
                if i < len(rows):
                    if number != rows[i]["norad_id"]:
                        continue
                    key = rows[i]["event_id"]
                else:
                    key = "NORAD-" + number
                results[key] = record
                seen.add(number)
                count += 1
                if count >= 10:
                    break
    if results:
        _cache.update({"at": time.time(), "data": results})
    return results


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({
            "orbits": live_orbits(),
            "source": "CelesTrak public GP/TLE data",
            "refresh_seconds": CACHE_SECONDS,
            "note": "Only objects with an exact NORAD ID have live propagated positions."
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "public, max-age=300")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
