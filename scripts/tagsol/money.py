"""What a kWh from the roof is worth to a housing block, by how big the plant is against what the homes use.

  python3 scripts/tagsol/money.py <cache folder>      -> src/tagsol/worth.json (and <cache>/radiation.json for roofs.py)

Hour by hour over one year of real sun and real prices: what the homes use at that hour saves the whole price of a kWh
(spot, Radius' tariff, Energinet's two, electricity tax, VAT); the rest is sold at spot, without VAT. Homes follow the
BDEW H25 load profile (German smart meters, 2025), the nearest open one for flats without electric heating.
"""
import collections, datetime as D, json, os, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd

C = sys.argv[1]; os.makedirs(C, exist_ok=True); EDS = 'https://api.energidataservice.dk/dataset/'; DMI = 'https://opendataapi.dmi.dk/v2/metObs/collections/observation/items?'
START, END = '2025-12-20', '2026-12-20'; VAT, TRANSMISSION, SYSTEM, TAX = 1.25, .043, .072, .008

def get(u):
    for k in range(6):
        try: return json.load(urllib.request.urlopen(u, timeout=90))
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
            time.sleep(20)
def kept(name, make):
    p = os.path.join(C, name)
    if not os.path.exists(p): json.dump(make(), open(p, 'w'))
    return json.load(open(p))
def month(q):
    s = D.datetime(q[0], q[1], 1); e = (s + D.timedelta(days=32)).replace(day=1) - D.timedelta(seconds=1)
    return [(x['properties']['observed'], x['properties']['value']) for x in get(DMI + urllib.parse.urlencode(dict(stationId='06188', parameterId='radia_glob_past1h', datetime=f'{s.isoformat()}Z/{e.isoformat()}Z', limit=10000)))['features']]
def sun(a, b):
    with ThreadPoolExecutor(6) as ex: return sorted({k: v for L in ex.map(month, [(y, m) for y in range(a, b + 1) for m in range(1, 13)]) for k, v in L}.items())

kept('radiation.json', lambda: sun(2016, 2025)); g = kept('radiation-now.json', lambda: sun(2025, 2026))
p = kept('prices.json', lambda: get(EDS + 'DayAheadPrices?' + urllib.parse.urlencode({'limit': 0, 'start': START, 'end': END, 'filter': '{"PriceArea":"DK2"}', 'columns': 'TimeUTC,TimeDK,DayAheadPriceDKK'}))['records'])
t = kept('tariff.json', lambda: get(EDS + 'DatahubPricelist?' + urllib.parse.urlencode({'limit': 40, 'start': '2025-10-01', 'end': END, 'filter': '{"ChargeOwner":["Radius Elnet A/S"],"ChargeTypeCode":["DT_C_01"]}', 'sort': 'ValidFrom'}))['records'])
print([(x['ValidFrom'][:10], (x['ValidTo'] or '')[:10], x['Price1'], x['Price13'], x['Price18']) for x in t])

spot, local = collections.defaultdict(list), {}
for x in p: h = x['TimeUTC'][:13]; spot[h].append(x['DayAheadPriceDKK'] / 1000); local[h] = x['TimeDK']
from demandlib import bdew
use = {}
for y in (2025, 2026): s = bdew.H25(pd.date_range(f'{y}-01-01', f'{y + 1}-01-01', freq='15min', inclusive='left')).resample('h').mean(); use.update({k.isoformat()[:13]: float(v) for k, v in s.items()})
def net(dk):
    """Radius' tariff for that hour. A list that starts later stands in for the same season of the year before."""
    d, H = dk[:10], int(dk[11:13]); hit = [x for x in t if x['ValidFrom'][:10] <= d < ((x['ValidTo'] or '9999')[:10])]
    if not hit: summer = 4 <= int(d[5:7]) <= 9; hit = [x for x in t if (4 <= int(x['ValidFrom'][5:7]) <= 9) == summer]
    x = hit[-1]; return x[f'Price{H + 1}'] if x.get(f'Price{H + 1}') is not None else x['Price1']
sun_at = {(D.datetime.fromisoformat(k[:19]) - D.timedelta(hours=1)).isoformat()[:13]: max(0, v) for k, v in g}; H = [h for h in spot if h in sun_at]
S = np.array([sun_at[h] for h in H]); S = S / S.sum(); U = np.array([use[local[h][:13]] for h in H]); U = U / U.sum(); P = np.array([np.mean(spot[h]) for h in H]); FULL = (P + np.array([net(local[h]) for h in H]) + TRANSMISSION + SYSTEM + TAX) * VAT
rows = []
for r in (0, .1, .2, .3, .4, .5, .6, .8, 1, 1.25, 1.5, 2, 3, 4, 6, 10):
    made = S * max(r, 1e-6); own = np.minimum(made, U); sold = made - own; rows.append([r, round(own.sum() / made.sum(), 3), round(float((own * FULL).sum() / made.sum() + (sold * P).sum() / made.sum()), 3)])
print(len(H), 'hours; bought', round(float((U * FULL).sum()), 3), 'sun-weighted sale', round(float((S * P).sum()), 3), 'sun-weighted saving', round(float((S * FULL).sum()), 3)); print(rows)
json.dump({'from': START, 'to': END, 'hours': len(H), 'bought': round(float((U * FULL).sum()), 3), 'sold': round(float((S * P).sum()), 3), 'curve': rows}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'tagsol', 'worth.json'), 'w'), separators=(',', ':'))
