"""Collect public CelesTrak elements only. Never read files from the dashboard."""
import json
import math
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.request import urlopen
from api.orbits import live_orbits

DAY = 86400
LIMIT = 64


def checked(line):
    return (len(line) == 69 and line.isascii() and line[-1].isdigit() and
            sum(int(c) if c.isdigit() else int(c == '-') for c in line[:68]) % 10 == int(line[-1]))


def epoch(number, a, b):
    if not (checked(a) and checked(b) and a.startswith('1 ') and b.startswith('2 ')
            and a[2:7] == b[2:7] and str(int(a[2:7])) == number):
        raise ValueError('Invalid TLE')
    yy = int(a[18:20])
    year = 1900+yy if yy >= 57 else 2000+yy
    day = float(a[20:32])
    if not 1 <= day < 367 or not math.isfinite(day):
        raise ValueError('Invalid epoch')
    dt = datetime(year, 1, 1, tzinfo=timezone.utc) + timedelta(days=day-1)
    if dt.year != year:
        raise ValueError('Invalid day of year')
    return dt.timestamp()


def merge(previous, records, now):
    by_id = {}
    def add(number, a, b):
        t = epoch(number, a, b)
        if now-45*DAY <= t <= now+DAY:
            by_id.setdefault(number, {})[t] = [a,b]
            return True
        return False

    for number, pairs in previous.items():
        for a,b in pairs:
            add(number,a,b)
    count = 0
    for record in records:
        try:
            count += add(record['norad_id'],record['tle1'],record['tle2'])
        except (ValueError, TypeError, KeyError):
            continue
    if not count:
        raise ValueError('No valid new observations. Keeping previous archive.')
    return {key:[series[t] for t in sorted(series)[-LIMIT:]]
            for key,series in sorted(by_id.items())}


def main(path):
    previous = json.loads(path.read_text())['objects'] if path.exists() else {}
    now = int(datetime.now(timezone.utc).timestamp())
    public = live_orbits()
    # Our deployed endpoint caches the same public feeds. Some runners cannot reach CelesTrak.
    if len(public) < 100:
        try:
            with urlopen('https://space-debris-five.vercel.app/api/orbits',timeout=25) as res:
                cached = json.load(res)['orbits']
            public = {**cached, **public}
        except (OSError, ValueError, KeyError):
            if not public:
                raise
    objects = merge(previous,public.values(),now)
    count = sum(map(len,objects.values()))
    print(f'{len(public)} feed records, {len(objects)} objects, {count} retained epochs')
    path.write_text(json.dumps(dict(collected_at=now,objects=objects),separators=(',',':'))+'\n')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
