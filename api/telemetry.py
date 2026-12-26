"""Public SatNOGS engineering samples. Only fixed channels are queried."""
from http.server import BaseHTTPRequestHandler
from urllib.request import Request, urlopen
from http.client import HTTPException
import json
import math
import time

URL = 'https://dashboard.satnogs.org'
# (field, display label, unit, multiplier, offset) from the linked dashboards.
MISSIONS = {
    '62394': ('CroCube', 't8z2xsIHz/crocube', [
        ('psu_battery', 'Battery voltage', 'V', .001, 0),
        ('psu_temp_bat', 'Battery temperature', '°C', .01, 0),
        ('psu_cur_in', 'Current in', 'mA', 1, 0),
        ('psu_cur_out', 'Current out', 'mA', 1, 0)]),
    '57175': ('CubeBel-2', 'dnpcsk94k/cubebel-2', [
        ('beacon_vbus', 'Battery bus', 'V', .001, 0),
        ('tlm_trx_tmp75_temp', 'Radio TMP75', '°C', 1, 0),
        ('tlm_mb_battpack_0_element_0_current', 'Cell 0 current', 'mA', .8, 0),
        ('tlm_trx_ds600_temp', 'Radio DS600', '°C', 1, 0)]),
    '60237': ('GRBBeta', 'VvLqAFjSz/grbbeta', [
        ('psu_bat_volt', 'Battery voltage', 'V', 1/2048, 0),
        ('psu_bat_temp_kelvin', 'Battery temperature', '°C', 1/128, -273.15),
        ('psu_bat_amp_charge', 'Charge current', 'mA', 1000/2048, 0),
        ('psu_bat_amp_discharge', 'Discharge current', 'mA', 1000/2048, 0)])
}
TTL = 900
_cache = {}


def channels():
    for number, (_, _, fields) in MISSIONS.items():
        for index, field in enumerate(fields):
            yield f'S{number}_{index}', number, field


def query():
    queries = []
    for ref, number, (field, *_) in channels():
        queries.append(dict(refId=ref, datasource=dict(type='influxdb',uid='000000001'),
                            rawQuery=True, resultFormat='time_series', intervalMs=60000,
                            maxDataPoints=256, query=f'SELECT "{field}" FROM "{number}" '
                            'WHERE $timeFilter ORDER BY time DESC LIMIT 256'))
    body = json.dumps({'from':'now-30d','to':'now','queries':queries}).encode()
    req = Request(URL+'/api/ds/query', body, {'Content-Type':'application/json',
                                            'User-Agent':'Space-Debris-Dashboard/1.0'})
    with urlopen(req, timeout=10) as res:
        return json.load(res)['results']


def decode(results, now):
    missions = {n:dict(name=name, source=URL+'/d/'+slug, readings=[])
                for n,(name,slug,_) in MISSIONS.items()}
    for ref, number, (field,label,unit,scale,offset) in channels():
        samples = []
        item = results.get(ref, {})
        for frame in item.get('frames',[]) if item.get('status') == 200 else []:
            schema = frame.get('schema',{})
            if schema.get('name') != number+'.'+field:
                continue
            columns = frame.get('data',{}).get('values',[])
            if len(columns)!=2:
                continue
            for stamp,value in zip(*columns):
                if (type(stamp) is int and now-30*86400000 <= stamp <= now
                        and type(value) in (int,float) and math.isfinite(value)):
                    samples.append((stamp,value))
        if samples:
            # Keep the last observation per UTC quarter-hour. Never interpolate gaps.
            buckets = {}
            for stamp,raw in sorted(samples):
                buckets[stamp//900000] = [stamp,round(raw*scale+offset,3)]
            history = list(buckets.values())[-48:]
            stamp,value = history[-1]
            missions[number]['readings'].append(dict(label=label,unit=unit,
                value=value,received=stamp,history=history))
    return missions


def telemetry():
    now = int(time.time()*1000)
    if now - _cache.get('checked',0) >= TTL*1000:
        try:
            missions = decode(query(),int(time.time()*1000))
            if not any(m['readings'] for m in missions.values()):
                raise ValueError('No usable channels')
            _cache.update(missions=missions,checked=now,offline=False)
        except (OSError,HTTPException,ValueError,KeyError,TypeError,AttributeError,OverflowError):
            _cache.update(checked=now,offline=True)
    return dict(missions=_cache.get('missions') or decode({},now),offline=_cache['offline'])


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        data=telemetry()
        body=json.dumps(data,allow_nan=False).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','public, max-age=60, s-maxage=900')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
