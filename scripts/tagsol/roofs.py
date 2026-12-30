"""Every roof over homes in the detailed part of the city: what a year of sun gives each square metre, and where panels fit.

  python3 scripts/tagsol/roofs.py <folder with the unpacked height scan> <Copenhagen.osm.pbf> <radiation.json> [--only "Street 1-9"]

Height scan: Danmarks Hoejdemodel at 1 m, packed by scripts/geo. radiation.json: DMI station 06188, ten years of hourly
global radiation (scripts/tagsol/money.py fetches it). Writes public/data/tagsol/<i>_<j>.bin.gz, 500 m squares, and index.json.
The method, its checks and its limits are in docs/tagsol.md.
"""
import datetime as D, gzip, json, math, os, pickle, re, struct, sys, tempfile
from collections import defaultdict
from multiprocessing import Pool
import cv2, numpy as np
from pyproj import Transformer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); OUT = os.path.join(ROOT, 'public', 'data', 'tagsol')
LON0, LAT0 = 12.575, 55.679; KZ = 111320.0; KX = KZ * math.cos(math.radians(LAT0)); SQ = 500
BOX = (-2949.97, -3673.56, 6088.0, 7012.0)  # what the 3D city shows in detail (model.bin.gz, "near")
UTM = Transformer.from_crs(4326, 25832, always_xy=True); GEO = Transformer.from_crs(25832, 4326, always_xy=True)
NB, PR, KWP, MOD_W, MOD_L, YU = 36, .85, .44, 1.134, 1.762, 5
HOMES = {'apartments', 'residential', 'dormitory', 'terrace', 'semidetached_house', 'yes'}


# ---- the scan
SCAN = None; TILES = {}
def tile(e, n):
    if (e, n) not in TILES:
        try: b = np.frombuffer(gzip.decompress(open(f'{SCAN}/{e}_{n}.gz', 'rb').read()), np.uint8)
        except FileNotFoundError: TILES[(e, n)] = None; return None
        s = int(math.isqrt(b.size)); b = np.cumsum(b.reshape(s, s), axis=1, dtype=np.uint8)
        if s == 2000: b = b.reshape(1000, 2, 1000, 2).max((1, 3))
        TILES[(e, n)] = np.where(b <= 200, b * .2, b - 160.).astype('f4')
    return TILES[(e, n)]

def window(e0, n1, w, h):
    """w x h metres of heights above ground; row 0 is the north edge n1, column 0 the west edge e0."""
    o = np.zeros((h, w), 'f4')
    for e in range(e0 // 1000, (e0 + w) // 1000 + 1):
        for n in range((n1 - h) // 1000, n1 // 1000 + 1):
            t = tile(e, n)
            if t is None: continue
            x0, y0 = e * 1000 - e0, n1 - (n + 1) * 1000; a0, a1, b0, b1 = max(0, x0), min(w, x0 + 1000), max(0, y0), min(h, y0 + 1000)
            if a1 > a0 and b1 > b0: o[b0:b1, a0:a1] = t[b0 - y0:b1 - y0, a0 - x0:a1 - x0]
    return o


# ---- the sun: measured hours, split into beam and sky light (Erbs 1982), gathered by where the sun stood
def sky(path):
    g = json.load(open(path)); T = [D.datetime.fromisoformat(k[:19]) - D.timedelta(minutes=30) for k, _ in g]; G = np.array([max(0., v) for _, v in g])
    # An average year: each month weighs as if none of its hours were missing.
    cnt = defaultdict(int); month = np.array([t.month for t in T]); days = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    for m in month: cnt[m] += 1
    W = np.array([days[m - 1] * 24 / cnt[m] for m in month])
    doy = np.array([t.timetuple().tm_yday for t in T]); h = np.array([t.hour + t.minute / 60 for t in T]); B = 2 * np.pi * (doy - 81) / 364
    eot = 9.87 * np.sin(2 * B) - 7.53 * np.cos(B) - 1.5 * np.sin(B); dec = np.radians(23.45) * np.sin(2 * np.pi * (284 + doy) / 365); H = np.radians(15 * (h + LON0 / 15 + eot / 60 - 12)); la = math.radians(LAT0)
    se = np.sin(la) * np.sin(dec) + np.cos(la) * np.cos(dec) * np.cos(H); el = np.arcsin(se); az = (np.arctan2(np.sin(H), np.cos(H) * np.sin(la) - np.tan(dec) * np.cos(la)) + np.pi) % (2 * np.pi)
    kt = np.clip(G / np.maximum(1367 * (1 + .033 * np.cos(2 * np.pi * doy / 365)) * np.maximum(se, 0), 1), 0, 1)
    fd = np.where(kt <= .22, 1 - .09 * kt, np.where(kt <= .8, .9511 - .1604 * kt + 4.388 * kt**2 - 16.638 * kt**3 + 12.336 * kt**4, .165))
    ok = (el > math.radians(2)) & (G > 0); bn = np.where(el > math.radians(3), G * (1 - fd) / np.maximum(se, .05), 0) * W / 1000; ok2 = ok & (bn > 0)
    key = (np.degrees(el) // 2).astype(int) * NB + (az / (2 * np.pi) * NB).astype(int) % NB; u, inv = np.unique(key[ok2], return_inverse=True); w = np.bincount(inv, bn[ok2])
    v = np.stack([np.bincount(inv, bn[ok2] * q[ok2]) / w for q in (np.cos(el) * np.sin(az), np.cos(el) * np.cos(az), np.sin(el))], 1)  # east, north, up
    return dict(beam=w, dir=v, el=np.arcsin(np.clip(v[:, 2], 0, 1)), sec=u % NB, diffuse=float((G * fd * W * ok).sum() / 1000), glob=float((G * W * ok).sum() / 1000))
SUN = None

DIST = np.r_[np.arange(2, 20), np.arange(20, 60, 2), np.arange(60, 120, 4), np.arange(120, 301, 12)]
REACH = 302

def yearly(tilt, asp, hor):
    """kWh a year per kWp for planes (radians, aspect clockwise from north) that see the sky above the horizon `hor` (n x NB)."""
    n = np.stack([np.sin(tilt) * np.sin(asp), np.sin(tilt) * np.cos(asp), np.cos(tilt)], 1); ci = np.maximum(n @ SUN['dir'].T, 0) * (SUN['el'][None] > hor[:, SUN['sec']])
    svf = (np.cos(np.maximum(hor, 0))**2).mean(1) * (1 + np.cos(tilt)) / 2
    return PR * (ci @ SUN['beam'] + SUN['diffuse'] * svf + SUN['glob'] * .2 * (1 - np.cos(tilt)) / 2)

def axis(rings):
    """The way the walls run, radians 0..pi/2, from the outline's sides by length."""
    e = np.concatenate([np.diff(np.r_[r, r[:1]], axis=0) for r in rings]); return (np.angle(np.sum(np.hypot(e[:, 0], e[:, 1]) * np.exp(4j * np.arctan2(e[:, 1], e[:, 0])))) / 4) % (np.pi / 2)

def walls(rings, step=.5):
    """The outline as points half a metre apart, with the way each wall faces (radians, either side): n x 3, in raster metres."""
    out = []
    for r in rings:
        for (x0, y0), (x1, y1) in zip(r, np.r_[r[1:], r[:1]]):
            d = math.hypot(x1 - x0, y1 - y0)
            if d >= 3: q = np.arange(step / 2, d, step) / d; out.append(np.c_[x0 + (x1 - x0) * q, y0 + (y1 - y0) * q, np.full(len(q), math.atan2(y1 - y0, x1 - x0))])
    return np.concatenate(out) if out else np.zeros((0, 3))

def square(a, near, period):
    """The aspect `a` turned to the wall it nearly faces: roofs run along their walls, and a scan of a rough roof does not say so to the degree."""
    d = (near - a + period / 2) % period - period / 2; d = d[np.abs(d) < math.radians(28)]
    if len(d) < 6: return a
    h, e = np.histogram(d, 14, (-math.radians(28), math.radians(28))); c = (e[h.argmax()] + e[h.argmax() + 1]) / 2; return a + d[np.abs(d - c) < math.radians(5)].mean()

def lay(good, tilt, asp, flat, th, y, wall):
    """Panels on the usable squares: rows along the eaves on a slope, low racks towards the south on a flat roof."""
    mods = []; planes = []; H, W = good.shape; lab = np.zeros((H, W), 'i4'); n = 0
    sect = np.where(flat, 8, np.round(((asp - th) % (2 * np.pi)) / (np.pi / 4)).astype(int) % 8)
    for s in range(9):
        k, l = cv2.connectedComponents(((sect == s) & good).astype('u1'), connectivity=4)
        for c in range(1, k):
            m = l == c
            if m.sum() < 8: continue
            yy, xx = np.where(m); by = cv2.dilate(m.astype('u1'), np.ones((13, 13), 'u1')) > 0; wx, wy = np.clip(wall[:, 0].astype(int), 0, W - 1), np.clip(wall[:, 1].astype(int), 0, H - 1); near = wall[by[wy, wx], 2]
            if s == 8: q0 = square(th, near, np.pi / 2); a = min((q0 + q * np.pi / 2 for q in range(4)), key=lambda q: abs(q % (2 * np.pi) - np.pi)) % (2 * np.pi); t = math.radians(10); mu, mv, pv = MOD_L, MOD_W * math.cos(t), 1.62
            else: a = float(square(np.angle(np.exp(1j * asp[m]).mean()), near, np.pi)) % (2 * np.pi); t = float(np.median(tilt[m])); mu, mv, pv = MOD_W, MOD_L * math.cos(t), MOD_L * math.cos(t) + .02
            dv = np.array([math.sin(a), -math.cos(a)]); du = np.array([math.cos(a), math.sin(a)])  # in (column, row): down the slope, and along the eaves
            p = np.c_[xx + .5, yy + .5]; U, V = p @ du, p @ dv; grown = cv2.dilate(m.astype('u1'), np.ones((3, 3), 'u1')) * good * ((sect == s) | ~flat) ; ok = grown > 0; pu = mu + .02; best = None
            for ou in np.arange(0, pu, pu / 4):
                for ov in np.arange(0, pv, pv / 4):
                    cu, cv_ = np.meshgrid(np.arange(U.min() + ou, U.max() + pu, pu), np.arange(V.min() + ov, V.max() + pv, pv)); cu, cv_ = cu.ravel(), cv_.ravel(); hit = np.ones(len(cu), bool); val = np.zeros(len(cu)); q = 0
                    for fu in (-.5, 0, .5):
                        for fv in (-.5, 0, .5):
                            w = (cu + fu * (mu + .2))[:, None] * du + (cv_ + fv * (mv + .2))[:, None] * dv; ci, ri = np.floor(w[:, 0]).astype(int), np.floor(w[:, 1]).astype(int); inn = (ci >= 0) & (ri >= 0) & (ci < W) & (ri < H); hit &= inn; ci, ri = np.clip(ci, 0, W - 1), np.clip(ri, 0, H - 1); hit &= ok[ri, ci]; val += y[ri, ci]; q += 1
                    if hit.any() and (best is None or hit.sum() > best[0]): best = (hit.sum(), cu[hit], cv_[hit], val[hit] / q)
            if best is None: continue
            _, cu, cv_, val = best; k_ = val >= 500; cu, cv_, val = cu[k_], cv_[k_], val[k_]
            if len(cu): iu, iv = np.round((cu - cu.min()) / pu).astype(int), np.round((cv_ - cv_.min()) / pv).astype(int); im = np.zeros((iv.max() + 1, iu.max() + 1), 'u1'); im[iv, iu] = 1; _, lb, st, _ = cv2.connectedComponentsWithStats(im, connectivity=4); k_ = st[lb[iv, iu], 4] >= 3; cu, cv_, val = cu[k_], cv_[k_], val[k_]  # nobody bolts up one or two on their own
            if not len(cu): continue
            w = cu[:, None] * du + cv_[:, None] * dv; id_ = len(planes); planes.append((a, math.degrees(t), mu, mv)); mods += [(w[i, 0], w[i, 1], id_, val[i], round(cv_[i] / pv), cu[i]) for i in range(len(cu))]
    return mods, planes

def one(b):
    """A building's outline in UTM -> its record, or None."""
    rings, lv = b['utm'], b['levels']; P = rings[0]; e0, e1, n0, n1 = int(P[:, 0].min()) - 2, int(P[:, 0].max()) + 3, int(P[:, 1].min()) - 2, int(P[:, 1].max()) + 3; w, h = e1 - e0, n1 - n0
    big = window(e0 - REACH, n1 + REACH, w + 2 * REACH, h + 2 * REACH); hs = cv2.medianBlur(big[REACH - 4:REACH + h + 4, REACH - 4:REACH + w + 4], 3)
    m = np.zeros((h, w), 'u1'); cv2.fillPoly(m, [np.round((np.c_[r[:, 0] - e0 - .5, n1 - r[:, 1] - .5]) * 16).astype('i4') for r in rings], 1, shift=4)
    gx, gy = cv2.Sobel(hs, cv2.CV_32F, 1, 0, ksize=3) / 8, cv2.Sobel(hs, cv2.CV_32F, 0, 1, ksize=3) / 8; rough = np.abs(big[REACH - 4:REACH + h + 4, REACH - 4:REACH + w + 4] - cv2.blur(hs, (3, 3))); c = np.s_[4:-4, 4:-4]
    tilt, asp, rough, H = np.arctan(np.hypot(gx, gy))[c], (np.arctan2(-gx, gy) % (2 * np.pi))[c], rough[c], big[REACH:REACH + h, REACH:REACH + w]
    on = (m > 0) & (H > 3); 
    if on.sum() < 40: return None
    top = float(np.median(H[on])); good = cv2.morphologyEx((on & (tilt < math.radians(60)) & (rough < .5)).astype('u1'), cv2.MORPH_OPEN, np.ones((3, 3), 'u1')) > 0
    Y, X = np.where(on); z = H[Y, X] + .3; hor = np.zeros((len(Y), NB), 'f4')
    for k in range(NB):
        a = 2 * np.pi * (k + .5) / NB; r = np.round(Y[:, None] + REACH - DIST * math.cos(a)).astype('i4'); q = np.round(X[:, None] + REACH + DIST * math.sin(a)).astype('i4'); hor[:, k] = np.maximum(0, np.arctan((big[r, q] - z[:, None]) / DIST).max(1))
    th = axis([np.c_[r[:, 0], -r[:, 1]] for r in rings]); south = min((th + q * np.pi / 2 for q in range(4)), key=lambda q: abs(q % (2 * np.pi) - np.pi)) % (2 * np.pi)
    ti, ap = tilt[Y, X], asp[Y, X]; fl = ti < math.radians(8); yv = yearly(np.where(fl, math.radians(10), np.minimum(ti, math.radians(75))), np.where(fl, south, ap), hor); y = np.zeros((h, w)); y[Y, X] = yv
    mods, planes = lay(good, tilt, asp, tilt < math.radians(8), th, y, walls([np.c_[r[:, 0] - e0, n1 - r[:, 1]] for r in rings]))
    return dict(b=b['id'], e0=e0, n1=n1, y=np.clip(np.round(y / YU), 0, 255).astype('u1') * on, mods=mods, planes=planes, top=top, area=float(m.sum()), usable=int(good.sum()))

def label(pts):
    """"Tomsgårdsvej 83–105" from the house numbers at the building, its longest street first."""
    by = defaultdict(set)
    for s, n in pts:
        q = re.match(r'(\d+)\s*([A-Za-z]?)', n)
        if q: by[s].add((int(q[1]), q[2].upper()))
    if not by: return ''
    s = max(by, key=lambda k: (len(by[k]), k)); v = sorted(by[s]); f = lambda q: f'{q[0]}{q[1]}'; return f'{s} {f(v[0])}' + (f'–{f(v[-1])}' if len(v) > 1 else '')

def doors(pts):
    """Every address of the building: "Tomsgårdsvej 83,85,87;Birkedommervej 2"."""
    by = defaultdict(set); [by[s].add(n.replace(' ', '').upper()) for s, n in pts]; return ';'.join(f'{s} {",".join(sorted(v))}' for s, v in sorted(by.items()))

def read_osm(path):
    cache = os.path.join(tempfile.gettempdir(), 'tagsol-osm.pkl')
    if os.path.exists(cache) and os.path.getmtime(cache) > os.path.getmtime(path): return pickle.load(open(cache, 'rb'))
    import osmium; pts, bs = [], []; x0, z0, w, d = BOX; lo0, lo1, la0, la1 = LON0 + (x0 - 50) / KX, LON0 + (x0 + w + 50) / KX, LAT0 - (z0 + d + 50) / KZ, LAT0 - (z0 - 50) / KZ
    class H(osmium.SimpleHandler):
        def node(self, n):
            t = n.tags
            if 'addr:street' in t and 'addr:housenumber' in t and lo0 < n.location.lon < lo1 and la0 < n.location.lat < la1: pts.append((t['addr:street'], t['addr:housenumber'], n.location.lon, n.location.lat))
        def area(self, a):
            if 'building' not in a.tags: return
            try:
                for o in a.outer_rings():
                    r = [(p.lon, p.lat) for p in o]
                    if lo0 < r[0][0] < lo1 and la0 < r[0][1] < la1: bs.append((a.tags['building'], a.tags.get('building:levels'), a.tags.get('name'), r, [[(p.lon, p.lat) for p in i] for i in a.inner_rings(o)], a.tags.get('building:flats')))
            except Exception: pass
    H().apply_file(path, locations=True); pickle.dump((pts, bs), open(cache, 'wb')); return pts, bs

def init(scan, sun):
    global SCAN, SUN; SCAN, SUN = scan, sun; cv2.setNumThreads(1)

def pack(path, arrays, meta):
    head, body, off = {'_': meta}, b'', 0
    for k, a in arrays.items():
        a = np.ascontiguousarray(a); pad = -off % 4; body += b'\0' * pad; off += pad; head[k] = [a.dtype.str[1:], off, a.size]; body += a.tobytes(); off += a.nbytes
    j = json.dumps(head, ensure_ascii=False, separators=(',', ':')).encode(); j += b' ' * (-(4 + len(j)) % 4); open(path, 'wb').write(gzip.compress(struct.pack('<I', len(j)) + j + body, 9, mtime=0))

def buildings(osm):
    """Outlines in UTM with their addresses. Homes, or an untagged building tall enough to hold several."""
    from shapely.geometry import Point, Polygon; from shapely.strtree import STRtree
    pts, bs = osm; ring = lambda r: np.c_[UTM.transform([p[0] for p in r], [p[1] for p in r])][:-1]; out = []
    for t, lv, name, o, inn, flats in bs:
        if t in HOMES and len(o) > 3: out.append(dict(id=len(out), kind=t, levels=float(lv) if lv and re.fullmatch(r'\d+(\.\d+)?', lv) else 0, name=name or '', utm=[ring(o)] + [ring(i) for i in inn if len(i) > 3], ll=[o] + inn, at=[]))
    G = [Polygon(b['utm'][0]).buffer(0) for b in out]; T = STRtree(G); xy = np.c_[UTM.transform([p[2] for p in pts], [p[3] for p in pts])]
    for (s, n, _, _), q in zip(pts, xy):
        q = Point(q); j = [i for i in T.query(q.buffer(12)) if G[i].distance(q) < 12]
        if j: out[min(j, key=lambda i: (round(G[i].distance(q), 1), -G[i].area))]['at'].append((s, n))
    return [b for b, g in zip(out, G) if g.area >= 90 and b['at']], G

def main():
    scan, pbf, rad = sys.argv[1:4]; sun = sky(rad); print('sun over the flat, kWh/m2 a year', round(sun['glob'])); osm = read_osm(pbf); bs, _ = buildings(osm); print(len(bs), 'buildings with an address')
    with Pool(os.cpu_count(), init, (scan, sun)) as pool: recs = [r for r in pool.imap(one, sorted(bs, key=lambda b: tuple(b['utm'][0][0] // 1000)), chunksize=60) if r]
    by = {b['id']: b for b in bs}; pickle.dump((recs, by), open(os.path.join(tempfile.gettempdir(), 'tagsol-recs.pkl'), 'wb')); print(len(recs), 'roofs')
    write(recs, by)

def square_pack(name, i, j, L, out=None):
    """The roofs of one square, in metres from its middle, to one file. How far the outlines reach past the square comes back."""
    ox, oz = (i + .5) * SQ, (j + .5) * SQ; A = defaultdict(list); names = []; numbers = []; reach = 0
    for r, b, x, z in L:
        for ringll in b['ll'][:1 + len(b['utm']) - 1]:
            p = np.array(ringll[:-1]); q = np.round(np.c_[(p[:, 0] - LON0) * KX - ox, -(p[:, 1] - LAT0) * KZ - oz] * 20).astype('i2'); A['rn'].append(len(q)); A['ring'].append(q.ravel()); reach = max(reach, np.abs(q / 20).max() - SQ / 2)
        A['rings'].append(len(b['utm'])); h, w = r['y'].shape
        # The scan's grid is turned 3 degrees against the app's: where its corner and its two sides lie in the app's metres.
        e, nn = np.array([r['e0'], r['e0'] + 100, r['e0']]), np.array([r['n1'], r['n1'], r['n1'] - 100]); lo, la = GEO.transform(e, nn); X, Z = (lo - LON0) * KX - ox, -(la - LAT0) * KZ - oz
        A['grid'] += [X[0], Z[0], (X[1] - X[0]) / 100, (Z[1] - Z[0]) / 100, (X[2] - X[0]) / 100, (Z[2] - Z[0]) / 100]; A['size'] += [w, h]; A['sun'].append(r['y'].ravel())
        m = sorted(r['mods'], key=lambda m: (-round(m[3] / 40), m[2], m[4], m[5])); A['mods'].append(len(m)); A['m'] += [v for q in m for v in (round(q[0] * 20), round(q[1] * 20))]; A['my'] += [min(255, round(q[3] / YU)) for q in m]; A['mp'] += [q[2] for q in m]
        A['planes'].append(len(r['planes'])); A['p'] += [v for q in r['planes'] for v in q]; A['floors'].append(min(255, round(r['floors']))); A['top'].append(round(r['top'] * 10)); A['foot'].append(round(r['area'])); names.append(label(b['at'])); numbers.append(doors(b['at'])); A['home'].append(int(b['kind'] != 'yes'))
    c = lambda k, t: (np.concatenate(A[k]) if A[k] and isinstance(A[k][0], np.ndarray) else np.array(A[k])).astype(t)
    pack(os.path.join(out or OUT, name + '.bin.gz'), dict(rings=c('rings', 'u1'), rn=c('rn', 'u2'), ring=c('ring', 'i2'), grid=c('grid', 'f4'), size=c('size', 'u2'), sun=c('sun', 'u1'), mods=c('mods', 'u2'), m=c('m', 'i2'), my=c('my', 'u1'), mp=c('mp', 'u1'), planes=c('planes', 'u1'), p=c('p', 'f4'), floors=c('floors', 'u1'), top=c('top', 'u2'), foot=c('foot', 'u2'), home=c('home', 'u1')), dict(names=names, doors=numbers))
    return reach

def write(recs, by):
    os.makedirs(OUT, exist_ok=True); [os.remove(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.bin.gz')]; sq = defaultdict(list); n = 0
    for r in recs:
        b = by[r['b']]; floors = b['levels'] or max(1, round((r['top'] - 2.2) / 3.0))
        if b['kind'] == 'yes' and b['name']: continue  # untagged and named: museums, palaces, schools, hotels
        if floors < 3 and b['kind'] == 'yes' or floors < 2.5 and b['kind'] != 'apartments': continue
        c = b['utm'][0].mean(0); lo, la = GEO.transform(*c); x, z = (lo - LON0) * KX, -(la - LAT0) * KZ; r['floors'] = floors; sq[(math.floor(x / SQ), math.floor(z / SQ))].append((r, b, x, z)); n += 1
    reach = 0; keys = []
    for (i, j), L in sorted(sq.items()):
        reach = max(reach, square_pack(f'{i}_{j}', i, j, L)); keys.append(f'{i}_{j}')
    json.dump(dict(square=SQ, reach=round(float(reach) + 1), kwp=KWP, unit=YU, roofs=n, squares=keys), open(os.path.join(OUT, 'index.json'), 'w'), separators=(',', ':')); print(n, 'roofs written in', len(keys), 'squares, reach', reach)

if __name__ == '__main__': main()
