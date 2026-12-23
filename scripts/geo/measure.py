#!/usr/bin/env python3
"""True heights for the city model, from the Danish height model (DHM, laser scanned from the air).

    python scripts/geo/measure.py built.pickle <geo dir> real.pickle

Takes what build.py kept (KEEP=built.pickle), and for every building reads the height of its eaves and
its roof off the scan instead of guessing; trees come from the scan too, each where it stands. The sky
each street sees is worked out again from the new heights. fetch.mjs makes the input.
"""
import glob, gzip, math, os, pickle, sys
from collections import Counter
import cv2
import numpy as np

K = pickle.load(open(sys.argv[1], "rb")); GEO, OUT = sys.argv[2], sys.argv[3]
LON0, LAT0, MLAT = 12.575, 55.679, 111320.0; MLON = MLAT * math.cos(math.radians(LAT0))


def utm(lon, lat):
    """Longitude and latitude to UTM zone 32 on GRS80 (the scan's own grid)."""
    a, f = 6378137.0, 1 / 298.257222101; n = f / (2 - f); A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64); e = math.sqrt(f * (2 - f))
    al = [n / 2 - 2 / 3 * n * n + 5 / 16 * n ** 3, 13 / 48 * n * n - 3 / 5 * n ** 3, 61 / 240 * n ** 3]
    p, l = np.radians(lat), np.radians(lon - 9); t = np.sinh(np.arctanh(np.sin(p)) - e * np.arctanh(e * np.sin(p)))
    xi, et = np.arctan2(t, np.cos(l)), np.arctanh(np.sin(l) / np.sqrt(1 + t * t)); x, y = et.copy(), xi.copy()
    for i, q in enumerate(al): j = 2 * (i + 1); x += q * np.cos(j * xi) * np.sinh(j * et); y += q * np.sin(j * xi) * np.cosh(j * et)
    return 5e5 + 0.9996 * A * x, 0.9996 * A * y


# ---------------------------------------------------------------- the scan, laid on the app's own metres
X0, Z0, W, H = -3200, -3840, 6400, 7360
cells = {tuple(map(int, os.path.basename(f)[:-3].split("_"))): f for f in glob.glob(f"{GEO}/height/*.gz")}
E0, N1 = min(c[0] for c in cells), max(c[1] for c in cells) + 1; cw, ch = max(c[0] for c in cells) - E0 + 1, N1 - min(c[1] for c in cells)
S = np.zeros((ch * 1000, cw * 1000), np.uint8); known = np.zeros((ch, cw), bool)
for (e, n), f in cells.items():
    b = np.frombuffer(gzip.decompress(open(f, "rb").read()), np.uint8); s = int(math.isqrt(b.size)); b = np.cumsum(b.reshape(s, s), axis=1, dtype=np.uint8)
    if s == 2000: b = b.reshape(1000, 2, 1000, 2).max((1, 3))
    S[(N1 - 1 - n) * 1000:(N1 - n) * 1000, (e - E0) * 1000:(e - E0 + 1) * 1000] = b; known[N1 - 1 - n, e - E0] = True
S = np.where(S <= 200, S * 0.2, S - 160.0).astype(np.float32)
D = np.zeros((H, W), np.float32); KN = np.zeros((H, W), bool); xs = X0 + np.arange(W) + .5
for r in range(0, H, 460):
    zz, xx = np.meshgrid(Z0 + np.arange(r, min(H, r + 460)) + .5, xs, indexing="ij"); e, n = utm(LON0 + xx / MLON, LAT0 - zz / MLAT); u, v = e - E0 * 1000 - .5, N1 * 1000 - n - .5
    D[r:r + 460] = cv2.remap(S, u.astype(np.float32), v.astype(np.float32), cv2.INTER_LINEAR); ce, cn = (u // 1000).astype(int), (v // 1000).astype(int); ok = (ce >= 0) & (cn >= 0) & (ce < cw) & (cn < ch); KN[r:r + 460] = np.where(ok, known[cn.clip(0, ch - 1), ce.clip(0, cw - 1)], False)
print("scan", D.shape, "known", round(KN.mean(), 3), "max", D.max())

# ---------------------------------------------------------------- buildings
SS = 4; stat = Counter(); was, now = [], []


def inset(rr, flags, d):
    """The outline pulled in by d on its free sides; None when it folds over itself. As in build.py."""
    from shapely.geometry import Polygon
    out = []
    for a, fl in zip(rr, flags):
        n = len(a); u = np.roll(a, -1, 0) - a; L = np.hypot(u[:, 0], u[:, 1])
        if (L < 1e-3).any(): return None
        u = u / L[:, None]; nin = np.stack([-u[:, 1], u[:, 0]], 1); w = np.where(np.asarray(fl) & 1, 0.0, d); q = np.zeros_like(a)
        for i in range(n):
            j = i - 1; cr = u[j, 0] * u[i, 1] - u[j, 1] * u[i, 0]
            if abs(cr) < 0.12: q[i] = a[i] + nin[i] * (w[i] if w[i] == w[j] else max(w[i], w[j])); continue
            p1, p2 = a[i] + nin[j] * w[j], a[i] + nin[i] * w[i]; s = ((p2 - p1)[0] * u[i, 1] - (p2 - p1)[1] * u[i, 0]) / cr; q[i] = p1 + u[j] * s
        v = np.roll(q, -1, 0) - q
        if ((v * u).sum(1) < -0.02).any() or np.hypot(*(q - a).T).max() > d * 3.2 + 0.01: return None
        out.append(q)
    try: P2 = Polygon(out[0], out[1:])
    except Exception: return None
    return out if P2.is_valid and P2.area > 0.3 else None


for b in K["B"]:
    b["old"] = b["h"] + b["rh"]; rr = [np.asarray(r) for r in b["rr"]]; (x0, z0), (x1, z1) = rr[0].min(0), rr[0].max(0); c0, r0, c1, r1 = int(x0 - X0) - 2, int(z0 - Z0) - 2, int(x1 - X0) + 4, int(z1 - Z0) + 4
    if c0 < 0 or r0 < 0 or c1 > W or r1 > H or not KN[(r0 + r1) // 2, (c0 + c1) // 2]: stat["outside the scan"] += 1; continue
    if b["mn"] > 0 or b["typ"] in (5, 6): stat["spire, dome or part above ground: kept"] += 1; continue
    # Where in the outline each square metre lies, in quarter metres, and how far from a free wall.
    w, h = (c1 - c0) * SS, (r1 - r0) * SS; m = np.zeros((h, w), np.uint8); org = np.array([X0 + c0, Z0 + r0], float)
    cv2.fillPoly(m, [np.round((a - org) * SS * 16 - 8).astype(np.int32) for a in rr], 1, shift=4); free = np.ones((h, w), np.uint8); shared = np.ones((h, w), np.uint8)
    for a, fl in zip(rr, b["fl"]):
        q = np.round((a - org) * SS * 16 - 8).astype(np.int32)
        for i in range(len(a)): cv2.line(shared if fl[i] & 1 else free, tuple(map(int, q[i])), tuple(map(int, q[(i + 1) % len(a)])), 0, 1, cv2.LINE_8, 4)
    d = cv2.distanceTransform(free, cv2.DIST_L2, 5)[SS // 2::SS, SS // 2::SS] / SS; s = cv2.distanceTransform(shared, cv2.DIST_L2, 5)[SS // 2::SS, SS // 2::SS] / SS; m = m[SS // 2::SS, SS // 2::SS] > 0; v = D[r0:r1, c0:c1]
    if d.min() > 50: d = s.copy()  # walled in on every side: any wall will do
    d = np.minimum(d, 99.0); core = m & (d > .8) & (s > .5)
    if core.sum() < 6: core = m & (d > .3)
    if core.sum() < 3: core = m
    if core.sum() < 1: stat["too small"] += 1; continue
    p = v[core]; dc = d[core]; top, mid = float(np.percentile(p, 90)), float(np.median(p))
    if top < 1.8: stat["not there when scanned: kept"] += 1; continue
    edge = p[dc < 2.2]; eave = float(np.percentile(edge, 40)) if edge.size >= 4 else mid; deep = float(dc.max())
    # A roof is pitched when it climbs away from the walls; a lift shaft on a flat roof does not count.
    inner = p[dc > max(2.2, deep * .6)]; ridge = float(np.median(inner)) if inner.size >= 4 else top; climb = ridge - eave
    b["ins"], b["rh"] = None, 0.0
    if climb > 1.3 and deep > 1.6 and top > 3:
        # How far in the slope runs: where the climb is four fifths done.
        run = deep
        for q in np.arange(1.5, deep, .5):
            t = p[(dc >= q - .5) & (dc < q + .5)]
            if t.size > 3 and np.median(t) > eave + .85 * climb: run = q; break
        slope = climb / max(run - 1.2, .8); wall = max(2.2, eave - slope * 1.2)  # the eave itself, one metre further out than the band read above
        for k in (1, .85, .7, .55, .4):
            i_ = inset(rr, b["fl"], min(run * k, deep * .94))
            if i_ is not None: b["ins"] = i_; break
        if b["ins"] is not None: b["h"] = min(wall, ridge - .6); b["rh"] = ridge - b["h"]; b["typ"] = 1 if b["typ"] == 0 and slope < 1.3 else b["typ"] or 2; stat["pitched"] += 1
        else: b["h"], b["typ"] = (eave + ridge) / 2, 0; stat["pitched, drawn flat"] += 1
    else: b["h"], b["typ"] = mid, 0; stat["flat"] += 1
    b["real"] = True; was.append(b["old"]); now.append(b["h"] + b["rh"])
was, now = np.array(was), np.array(now); e = now - was
print(dict(stat)); print(f"{len(now)} of {len(K['B'])} buildings measured; old heights off by {np.abs(e).mean():.1f} m on average, {np.median(np.abs(e)):.1f} m median, {100 * np.mean(np.abs(e) > 3):.0f} % by more than 3 m, bias {e.mean():+.1f} m")
big = np.array([b["area"] > 120 for b in K["B"] if b.get("real")]); print(f"over 120 m2: {big.sum()}, off by {np.abs(e[big]).mean():.1f} m, {100 * np.mean(np.abs(e[big]) > 3):.0f} % by more than 3 m")

# ---------------------------------------------------------------- trees, each where it stands
B1 = np.zeros((H, W), np.uint8); cv2.fillPoly(B1, [np.round((np.asarray(r) - [X0, Z0]) * 16 - 8).astype(np.int32) for b in K["B"] for r in b["rr"][:1]], 1, shift=4); near_b = cv2.dilate(B1, np.ones((3, 3), np.uint8))
from shapely.ops import unary_union
wet = np.zeros((H, W), np.uint8)
for g in getattr(K["water"], "geoms", [K["water"]]):
    a = g.bounds
    if a[2] < X0 or a[0] > X0 + W or a[3] < Z0 or a[1] > Z0 + H: continue
    one = np.zeros((H, W), np.uint8); cv2.fillPoly(one, [np.round((np.clip(np.asarray(r.coords), -30000, 30000) - [X0, Z0]) * 16 - 8).astype(np.int32) for r in [g.exterior, *g.interiors]], 1, shift=4); wet |= one
V = np.where((near_b > 0) | (wet > 0), 0, D); V = cv2.GaussianBlur(V, (0, 0), 1.1); peak = (V == cv2.dilate(V, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))) & (V > 3.2) & KN
r, c = np.nonzero(peak); hh = D[np.clip(r[:, None] + np.array([0, 0, 1, -1]), 0, H - 1), np.clip(c[:, None] + np.array([1, -1, 0, 0]), 0, W - 1)].max(1)
ok = hh < 34; r, c, hh = r[ok], c[ok], hh[ok]  # cranes, masts and wind turbines are not trees
rng = np.random.default_rng(5); t = [(X0 + a + .5, Z0 + b + .5, float(q), 0) for a, b, q in zip(c, r, hh)]; out = [q for q in K["trees"] if not (X0 <= q[0] < X0 + W and Z0 <= q[1] < Z0 + H)]
print("trees", len(K["trees"]), "->", len(t) + len(out), "heights", np.percentile(hh, [10, 50, 90]).round(1)); K["trees"] = t + out

# ---------------------------------------------------------------- how much sky each spot sees, with the true heights (as in build.py)
PX = K["PX"]; nx0, nz0 = K["near"][:2]; H_, W_ = K["sky"].shape; hm = np.zeros((H_, W_), np.float32)
for b in sorted(K["B"], key=lambda q: q["h"]):
    if b["mn"] <= 4: cv2.fillPoly(hm, [np.round((np.asarray(a) - [nx0, nz0]) / PX * 16 - 8).astype(np.int32) for a in b["rr"]], float(b["h"] + b["rh"] * .5), shift=4)
acc = np.zeros_like(hm)
for k in range(16):
    a = 2 * math.pi * k / 16; best = np.zeros_like(hm)
    for d in (2, 4, 6, 9, 13, 18, 25, 34, 48, 70): np.maximum(best, cv2.warpAffine(hm, np.float32([[1, 0, -math.cos(a) * d / PX], [0, 1, -math.sin(a) * d / PX]]), (W_, H_)) / d, out=best)
    acc += 1 / (1 + best * best)
sky = cv2.GaussianBlur(acc / 16, (0, 0), .8); ins = (hm > 0).astype(np.uint8); sky[ins > 0] = 0; w_ = cv2.blur((1 - ins).astype(np.float32), (7, 7)); f_ = cv2.blur(sky, (7, 7)) / np.maximum(w_, 1e-3)
new = np.where((ins > 0) & (w_ > .01), f_, np.where(ins > 0, .5, sky)); print("sky", K["sky"].mean().round(3), "->", new.mean().round(3)); K["sky"], K["hm"] = new.astype(np.float32), hm
K["real"] = True; pickle.dump(K, open(OUT, "wb"), protocol=5); np.save(os.path.join(GEO, "house.npy"), cv2.dilate(B1, np.ones((3, 3), np.uint8))); np.save(os.path.join(GEO, "ndsm.npy"), (D * 5).round().clip(0, 65535).astype(np.uint16)); print("wrote", OUT)
