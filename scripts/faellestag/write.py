"""Hour by hour: what a public roof makes, what its own building uses, and how much of the rest the nearest homes can use.

  python3 scripts/faellestag/write.py <work folder with sites.pkl> <Tagsol's cache folder> [solar.txt]     -> public/data/faellestag/

The hours, the prices and the sun are Tagsol's (scripts/tagsol/money.py): one year, 20 December 2025 to 19 December 2026.
solar.txt, if given: one line a solar plant on the map, "lon lat ..."; a roof that already has one says so.
"""
import datetime as D, glob, json, os, pickle, re, sys, unicodedata
from collections import defaultdict
import numpy as np, pandas as pd
from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'tagsol')); work, cache = sys.argv[1:3]
import roofs as T
sys.argv = [sys.argv[0], cache] + sys.argv[3:]
import money as M
from demandlib import bdew
OUT = os.path.join(HERE, '..', '..', 'public', 'data', 'faellestag')

LASTING = .952        # panels fade 0.4 % a year: the average of 25 years (src/tagsol/money.ts)
FLAT, FLAT_M2 = 2000, 82  # kWh a year, and m2 of ground times floors, per home (Tagsol's)
BIG, REACH, MOST = 30, 400, 2500  # kW a roof must hold to be here; metres to a home; homes at most
# kWh a year per m2 of floor. School, daycare, office: KORA 2015, median of Danish municipal buildings. The rest is Claude's guess*.
USE = dict(school=19, daycare=29, office=42, sport=40, pool=150, care=45, culture=50, campus=90, hospital=110)
ONE_FLOOR = {'sport', 'pool'}
# Danish public holidays and Copenhagen's school holidays in the year counted: a school then uses what it uses on a Sunday.
days = lambda a, b: [D.date.fromisoformat(a) + D.timedelta(k) for k in range((D.date.fromisoformat(b) - D.date.fromisoformat(a)).days + 1)]
FREE = days('2025-12-24', '2025-12-26') + days('2025-12-31', '2026-01-01') + days('2026-04-02', '2026-04-06') + days('2026-05-14', '2026-05-14') + days('2026-05-25', '2026-05-25')
SCHOOL = FREE + days('2025-12-20', '2026-01-04') + days('2026-02-07', '2026-02-15') + days('2026-03-28', '2026-04-06') + days('2026-05-15', '2026-05-15') + days('2026-06-27', '2026-08-09') + days('2026-10-10', '2026-10-18')

def shape(free):
    use = {}
    for y in (2025, 2026): s = bdew.G25(pd.date_range(f'{y}-01-01', f'{y + 1}-01-01', freq='15min', inclusive='left'), holidays=[d for d in free if d.year == y]).resample('h').mean(); use.update({k.isoformat()[:13]: float(v) for k, v in s.items()})
    a = np.array([use[M.local[h][:13]] for h in M.H]); return a / a.sum()
SUN, HOME, SPOT = M.S, M.U, M.P; FULL = M.FULL / M.VAT  # a public owner gets its VAT back
WORK, CLASS, FLATLINE = shape(FREE), shape(SCHOOL), np.full(len(SUN), 1 / len(SUN))
SHAPE = dict(school=CLASS, daycare=WORK, office=WORK, culture=WORK, campus=.7 * WORK + .3 * FLATLINE, sport=.5 * WORK + .5 * HOME, pool=.5 * WORK + .5 * FLATLINE, care=.5 * HOME + .5 * FLATLINE, hospital=.5 * WORK + .5 * FLATLINE)

def floors(p): return p['t'].get('building:levels') and re.fullmatch(r'\d+(\.\d+)?', p['t']['building:levels']) and float(p['t']['building:levels']) or (1 if p['use'] in ONE_FLOOR else max(1, round(((p['rec'] or {}).get('top', 4) - 1) / 3.7)))
def homes_in(h):
    if h['k'] in ('house', 'detached', 'semidetached_house', 'terrace', 'bungalow'): return 1
    f = h['lv'] or max(1, round((h['top'] - 2.2) / 3))
    if h['k'] == 'yes' and (f < 3 or h['named']): return 0  # Tagsol's rule: untagged and low or named is no housing block
    return max(1, round(h['area'] * f / FLAT_M2))
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', s.lower().replace('æ', 'ae').replace('ø', 'oe').replace('å', 'aa')).encode('ascii', 'ignore').decode()).strip('-')
def plane(utm): lo, la = T.GEO.transform(*utm); return (lo - T.LON0) * T.KX, -(la - T.LAT0) * T.KZ

def main():
    d = pickle.load(open(os.path.join(work, 'sites.pkl'), 'rb')); homes = [dict(h, n=homes_in(h), g=Polygon(h['utm'][0], h['utm'][1:]).buffer(0)) for h in d['homes']]; homes = [h for h in homes if h['n']]; print(len(homes), 'buildings with', sum(h['n'] for h in homes), 'homes*')
    tree = STRtree([h['g'] for h in homes]); st = [T.UTM.transform(x, y) for t, x, y in d['sub'] if t.get('substation') == 'minor_distribution']; stations = STRtree([Point(p) for p in st]); print(len(st), 'transformer stations')
    near_station = lambda g: int(stations.nearest(g.centroid)); sun = [Point(*T.UTM.transform(*map(float, l.replace('n ', '', 1).split()[:2]))) for l in open(sys.argv[2])] if len(sys.argv) > 2 else []
    os.makedirs(OUT, exist_ok=True); [os.remove(f) for f in glob.glob(os.path.join(OUT, '*'))]; sites, near, same, dist, used, tot = [], [], [], [], {}, defaultdict(float); prn, pring, ptop = [], [], []
    for s in sorted(d['sites'], key=lambda s: -sum(len(p['rec']['mods']) for p in s['L'] if p['rec'])):
        L = [p for p in s['L'] if p['rec'] and len(p['rec']['mods'])]; n = sum(len(p['rec']['mods']) for p in L); kw = n * T.KWP
        if kw < BIG: continue
        made = sum(m[3] for p in L for m in p['rec']['mods']) * T.KWP * LASTING; need = np.zeros(len(SUN)); m2 = 0
        for p in s['L']: f = floors(p); m2 += p['area'] * f; need += SHAPE[p['use']] * USE[p['use']] * p['area'] * f
        make = SUN * made; own = np.minimum(make, need); left = make - own
        J = sorted((homes[j]['g'].distance(s['geom']), int(j)) for j in tree.query(s['geom'], predicate='dwithin', distance=REACH)); at = near_station(s['L'][0]['uni'] if 'uni' in s['L'][0] else Polygon(s['L'][0]['utm'][0])); k = c = same_n = 0
        for dd, j in J:
            if c >= MOST: break
            c += homes[j]['n']; k += 1; q = near_station(homes[j]['g']) == at; same_n += homes[j]['n'] * q; near.append(used.setdefault(j, len(used))); same.append(q); dist.append(round(dd))
        grid = [g for g in (1, 2, 5, 10, 15, 20, 30, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 400, 500, 650, 800, 1000, 1250, 1500, 2000) if g < c] + ([c] if c else []); curve = []
        for g in grid: hit = np.minimum(left, HOME * FLAT * g); curve.append([g, round(hit.sum()), round(float((hit * SPOT).sum()) * M.VAT)])
        x, z = plane(s['geom'].centroid.coords[0]); id_ = slug(s['at']); assert id_ not in {q['id'] for q in sites}, id_
        i, j = int(x // T.SQ), int(z // T.SQ); T.square_pack(id_, i, j, [(dict(p['rec'], floors=min(40, floors(p))), dict(ll=p['ll'], utm=p['utm'], at=[], kind='yes'), 0, 0) for p in L], OUT)
        for p in s['L']: ptop.append(round((p['rec'] or {}).get('top', 4) * 10)); q = np.array(p['ll'][0][:-1]); prn.append(len(q)); pring.append(np.round(np.c_[(q[:, 0] - T.LON0) * T.KX, -(q[:, 1] - T.LAT0) * T.KZ] * 4).astype('i2').ravel())
        sites.append(dict(id=id_, name=s['name'], at=s['at'], use=s['use'], owner=s['owner'], x=round(x), z=round(z), sq=f'{i}_{j}', n=n, kw=round(kw, 1), m2=round(m2), need=round(need.sum()), made=round(made), own=round(own.sum()), saved=round(float((own * FULL).sum())), left=round(left.sum()), sold=round(float((left * SPOT).sum())), homes=c, same=same_n, near=k, parts=len(s['L']), has=any(s['geom'].buffer(6).contains(q) for q in sun), curve=curve))
        [tot.__setitem__((s['owner'], a), tot[(s['owner'], a)] + v) for a, v in dict(kw=kw, made=made, left=left.sum(), sold=float((left * SPOT).sum()), n=1).items()]
    ids = sorted(used, key=used.get); hr = [np.array(homes[j]['ll'][0][:-1]) for j in ids]; ring = [np.round(np.c_[(q[:, 0] - T.LON0) * T.KX, -(q[:, 1] - T.LAT0) * T.KZ] * 4).astype('i2').ravel() for q in hr]
    T.pack(os.path.join(OUT, 'homes.bin.gz'), dict(rn=np.array([len(q) for q in hr], 'u2'), ring=np.concatenate(ring), n=np.array([homes[j]['n'] for j in ids], 'u2'), top=np.array([round(homes[j]['top'] * 10) for j in ids], 'u2'), near=np.array(near, 'u2'), same=np.array(same, 'u1'), dist=np.array(dist, 'u2'), prn=np.array(prn, 'u2'), pring=np.concatenate(pring), ptop=np.array(ptop, 'u2')), {})
    json.dump(dict(square=T.SQ, reach=0, kwp=T.KWP, unit=T.YU, metres=REACH, flat=FLAT, sites=sites), open(os.path.join(OUT, 'index.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
    print(len(sites), 'sites,', len(ids), 'home buildings near them,', sum(os.path.getsize(f) for f in glob.glob(os.path.join(OUT, '*'))) // 1000, 'kB'); print({k: round(v) for k, v in tot.items() if isinstance(k, tuple)})
    for q in sites:
        f = next((c for c in q['curve'] if c[1] >= .8 * q['left']), q['curve'][-1]) if q['curve'] else [0, 0, 0]
        print(f"{q['kw']:6.0f} kW made {q['made'] / 1000:5.0f} need {q['need'] / 1000:6.0f} own {q['own'] / q['made']:4.0%} left {q['left'] / 1000:5.0f} MWh | homes {q['homes']:5} same {q['same']:4} | 80%: {f[0]:5} homes {f[2] / max(1, f[0]):4.0f} kr each | {q['owner']:6} {q['use']:8} {'HAS ' if q['has'] else ''}{q['name'] or '-'}, {q['at']}")
if __name__ == '__main__': main()
