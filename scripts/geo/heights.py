#!/usr/bin/env python3
"""Heights for every building the wind model uses (data/raw/cph-buildings.json): measured where the scan
reaches, learnt from the measured ones everywhere else.

    python scripts/geo/heights.py <geo dir> [buildings.json as fetched, with the map's own heights]

Measured (hSrc "dhm"): the median of the scan inside the outline, a metre in from the walls, which is the
roof's middle height. The scan covers 8 by 9 km (72 squares), more than the app's detailed box.
Learnt (hSrc "learnt"): from the outline, the neighbours and any height the map gives, by a model fitted to the
measured buildings. Tested on whole 1.6 km areas it had not seen, and by fitting on the inner city alone and
predicting the ring around it; both are printed. The old rule was 9 m for nearly everything.
Then: node scripts/compute-cross-sections.mjs, tile-segments.mjs, canyon-by-way.mjs, slim-buildings.mjs and
python scripts/ride/pack_app.py.
"""
import glob, gzip, json, math, os, sys
from collections import Counter
os.environ.setdefault("OMP_NUM_THREADS", "1")
import cv2
import numpy as np
from scipy.ndimage import maximum_filter, uniform_filter
from scipy.spatial import cKDTree
from sklearn.ensemble import HistGradientBoostingRegressor

GEO, F = sys.argv[1], "data/raw/cph-buildings.json"; SRC = sys.argv[2] if len(sys.argv) > 2 else F
LON0, LAT0, M = 12.575, 55.679, 111320.0; K = M * math.cos(math.radians(LAT0))


def utm(lon, lat):
    """Longitude and latitude to UTM zone 32 on GRS80 (the scan's own grid)."""
    a, f = 6378137.0, 1 / 298.257222101; n = f / (2 - f); A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64); e = math.sqrt(f * (2 - f))
    al = [n / 2 - 2 / 3 * n * n + 5 / 16 * n ** 3, 13 / 48 * n * n - 3 / 5 * n ** 3, 61 / 240 * n ** 3]
    p, l = np.radians(lat), np.radians(lon - 9); t = np.sinh(np.arctanh(np.sin(p)) - e * np.arctanh(e * np.sin(p)))
    xi, et = np.arctan2(t, np.cos(l)), np.arctanh(np.sin(l) / np.sqrt(1 + t * t)); x, y = et.copy(), xi.copy()
    for i, q in enumerate(al): j = 2 * (i + 1); x += q * np.cos(j * xi) * np.sinh(j * et); y += q * np.sin(j * xi) * np.cosh(j * et)
    return 5e5 + 0.9996 * A * x, 0.9996 * A * y


cells = {tuple(map(int, os.path.basename(f)[:-3].split("_"))): f for f in glob.glob(f"{GEO}/height/*.gz")}
E0, N1 = min(c[0] for c in cells), max(c[1] for c in cells) + 1; cw, ch = max(c[0] for c in cells) - E0 + 1, N1 - min(c[1] for c in cells); S = np.zeros((ch * 1000, cw * 1000), np.float32)
for (e, n), f in cells.items():
    b = np.frombuffer(gzip.decompress(open(f, "rb").read()), np.uint8); s = int(math.isqrt(b.size)); b = np.cumsum(b.reshape(s, s), axis=1, dtype=np.uint8)
    if s == 2000: b = b.reshape(1000, 2, 1000, 2).max((1, 3))
    S[(N1 - 1 - n) * 1000:(N1 - n) * 1000, (e - E0) * 1000:(e - E0 + 1) * 1000] = np.where(b <= 200, b * .2, b - 160.)

g = json.load(open(SRC)); N = len(g["features"]); old, tag, h = np.full(N, np.nan), np.full(N, np.nan), np.full(N, np.nan); X = np.zeros((N, 6)); at = np.zeros((N, 2))
for k, f in enumerate(g["features"]):
    P, q = f["properties"], f["geometry"]["coordinates"]; polys = [q] if f["geometry"]["type"] == "Polygon" else q; a = [np.asarray(r, float) for p in polys for r in p]; o = a[0]
    old[k] = P["heightM"]; tag[k] = P.get("tagM", P["heightM"] if P["hSrc"] in ("height", "levels") else np.nan)
    c = [np.stack([u - E0 * 1000, N1 * 1000 - v], 1) for u, v in (utm(r[:, 0], r[:, 1]) for r in a)]; d = np.roll(c[0], -1, 0) - c[0]; l = np.hypot(d[:, 0], d[:, 1]); area = abs((c[0][:, 0] * np.roll(c[0][:, 1], -1) - np.roll(c[0][:, 0], -1) * c[0][:, 1]).sum()) / 2
    X[k] = area, l.sum(), l.sum() ** 2 / max(area, 1), len(o), l.max(), min(area / max(l.max(), 1), 200); at[k] = (o[:, 0].mean() - LON0) * K, (LAT0 - o[:, 1].mean()) * M; (x0, y0), (x1, y1) = c[0].min(0), c[0].max(0)
    if x0 > 2 and y0 > 2 and x1 < S.shape[1] - 2 and y1 < S.shape[0] - 2:
        c0, r0 = int(x0) - 1, int(y0) - 1; w, t_ = int(x1) - c0 + 2, int(y1) - r0 + 2; m = np.zeros((t_ * 4, w * 4), np.uint8); cv2.fillPoly(m, [np.round((p - [c0, r0]) * 64 - 8).astype(np.int32) for p in c], 1, shift=4)
        t = cv2.distanceTransform(m, cv2.DIST_L2, 3)[2::4, 2::4] / 4; v = S[r0:r0 + t_, c0:c0 + w]; s = v[t > 1]; s = s if s.size >= 6 else v[t > .2]
        if s.size >= 2 and np.median(s) >= 1.8: h[k] = np.median(s)
ax, az, area = at[:, 0], at[:, 1], X[:, 0]; T = cKDTree(at); G = 20; gi, gj = (np.floor(ax / G) - np.floor(ax.min() / G)).astype(int) + 12, (np.floor(az / G) - np.floor(az.min() / G)).astype(int) + 12; sh = (gj.max() + 13, gi.max() + 13)
ga, gn, gm = np.zeros(sh), np.zeros(sh), np.zeros(sh); np.add.at(ga, (gj, gi), area); np.add.at(gn, (gj, gi), 1); np.maximum.at(gm, (gj, gi), area)
around = lambda k: np.column_stack([uniform_filter(ga, k)[gj, gi] / G ** 2, uniform_filter(gn, k)[gj, gi] * k * k, maximum_filter(gm, k)[gj, gi]])  # how built up it is within 70 m and 190 m
good = np.isfinite(tag) & (area > 60); dd, ii = cKDTree(at[good]).query(at, k=6); w = (dd > .1) * (dd < 250) / (dd + 15); near = np.where(w.sum(1) > 0, (tag[good][ii] * w).sum(1) / np.maximum(w.sum(1), 1e-9), np.nan)
X = np.column_stack([X, T.query(at, k=2)[0][:, 1], around(7), around(19), np.hypot(ax, az), tag, near]).astype(np.float32); m = np.isfinite(h); W = np.sqrt(np.minimum(area, 2000)); no = ~np.isfinite(tag)
fit = lambda s: HistGradientBoostingRegressor(loss="absolute_error", max_iter=220, learning_rate=.08, max_leaf_nodes=24, min_samples_leaf=40, l2_regularization=1., random_state=0).fit(X[s], h[s], W[s])


def say(name, s, p): a, b = np.abs(old[s] - h[s]), np.abs(p[s] - h[s]); print(f"{name:44s} {s.sum():6d}  before {a.mean():.1f} m, {100 * (a > 3).mean():.0f} % off by 3 m   now {b.mean():.1f} m, {100 * (b > 3).mean():.0f} %")


if SRC != F or not any(f["properties"]["hSrc"] in ("dhm", "learnt") for f in g["features"][:5000]):
    z = np.floor(ax / 1600).astype(int) * 31 + np.floor(az / 1600).astype(int); u = np.unique(z[m]); np.random.default_rng(1).shuffle(u); fold = dict(zip(u, np.arange(len(u)) % 5)); fo = np.array([fold.get(q, -1) for q in z]); p = np.full(N, np.nan)
    for q in range(5): s = m & (fo == q); p[s] = fit(m & (fo != q)).predict(X[s])
    say("areas held out, no height on the map", m & no, p); say("areas held out, height on the map", m & ~no, p); inn = (np.abs(ax) < 3200) & (az > -3840) & (az < 3520); s = m & ~inn; p[s] = fit(m & inn).predict(X[s]); say("inner city only -> ring around it, no height", s & no, p)
p = fit(m).predict(X).clip(2, 60); n = Counter()
for k, f in enumerate(g["features"]):
    P = f["properties"]
    if np.isfinite(tag[k]): P["tagM"] = round(float(tag[k]), 1)
    if m[k]: P["heightM"], P["hSrc"] = round(float(h[k]), 1), "dhm"
    elif not (tag[k] > 24): P["heightM"], P["hSrc"] = round(float(p[k]), 1), "learnt"  # the map is right about towers, which are too few to learn
    n[P["hSrc"]] += 1
json.dump(g, open(F, "w"), separators=(",", ":"), ensure_ascii=False); print(dict(n))
