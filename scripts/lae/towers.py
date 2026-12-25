#!/usr/bin/env python3
"""Where the tall buildings stand, because the street wind formula fails round them.

    python scripts/lae/towers.py <geo dir>

A tall building pulls the wind of the upper air down to the pavement, and the formula knows nothing of that: run on a wind tunnel's
Japanese neighbourhood it picked the calmer of two streets 76 times in 100, and 47 times in 100 once a 60 m tower stood there. Wind
engineers look for a building's effect out to one to two times its height. So this lists everything in the laser scan
(<geo dir>/height) that stands 40 m or more, twice an ordinary inner-city house, over at least 150 m2 (a church spire is thinner), and
Læ gives no result within twice its height. Writes public/data/lae/towers.json: for each its height and the hull of its plan, in the app's metres.
"""
import glob, gzip, json, math, os, sys
import cv2
import numpy as np

GEO, OUT = sys.argv[1], "public/data/lae/towers.json"; LON0, LAT0, M = 12.575, 55.679, 111320.0; K = M * math.cos(math.radians(LAT0))
TALL, AREA, CELL = 40.0, 150.0, 2.0; X0, Z0, W, H = -3900, -4540, 7800, 8760  # the box of horizon.py


def utm(lon, lat):
    """As in scripts/geo/measure.py."""
    a, f = 6378137.0, 1 / 298.257222101; n = f / (2 - f); A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64); e = math.sqrt(f * (2 - f))
    al = [n / 2 - 2 / 3 * n * n + 5 / 16 * n ** 3, 13 / 48 * n * n - 3 / 5 * n ** 3, 61 / 240 * n ** 3]
    p, l = np.radians(lat), np.radians(lon - 9); t = np.sinh(np.arctanh(np.sin(p)) - e * np.arctanh(e * np.sin(p)))
    xi, et = np.arctan2(t, np.cos(l)), np.arctanh(np.sin(l) / np.sqrt(1 + t * t)); x, y = et.copy(), xi.copy()
    for i, q in enumerate(al): j = 2 * (i + 1); x += q * np.cos(j * xi) * np.sinh(j * et); y += q * np.sin(j * xi) * np.cosh(j * et)
    return 5e5 + 0.9996 * A * x, 0.9996 * A * y


zz, xx = np.meshgrid(Z0 + np.arange(0, H, CELL) + CELL / 2, X0 + np.arange(0, W, CELL) + CELL / 2, indexing="ij")
e, n = utm(LON0 + xx / K, LAT0 - zz / M); G = np.zeros(e.shape, np.float32); ce, cn = (e // 1000).astype(int), (n // 1000).astype(int)
for f in glob.glob(f"{GEO}/height/*.gz"):
    q = tuple(map(int, os.path.basename(f)[:-3].split("_"))); m = (ce == q[0]) & (cn == q[1])
    if not m.any(): continue
    b = np.frombuffer(gzip.decompress(open(f, "rb").read()), np.uint8); s = int(math.isqrt(b.size)); b = np.cumsum(b.reshape(s, s), axis=1, dtype=np.uint8); k = s / 1000
    v = b[np.clip(((q[1] + 1) * 1000 - n[m]) * k, 0, s - 1).astype(int), np.clip((e[m] - q[0] * 1000) * k, 0, s - 1).astype(int)]; G[m] = np.where(v <= 200, v * .2, v - 160.)
c, lab, st, _ = cv2.connectedComponentsWithStats((G >= TALL).astype(np.uint8), connectivity=8); out = []
for i in range(1, c):
    if st[i, cv2.CC_STAT_AREA] * CELL ** 2 < AREA: continue
    r, k = np.nonzero(lab == i); hull = cv2.convexHull(np.stack([k, r], 1).astype(np.int32))[:, 0]
    out.append({"h": round(float(np.percentile(G[r, k], 95))), "hull": [[round(X0 + (a + .5) * CELL), round(Z0 + (b + .5) * CELL)] for a, b in hull.tolist()]})
out.sort(key=lambda t: -t["h"]); json.dump({"reach": 2, "towers": out}, open(OUT, "w"), separators=(",", ":"))
print(len(out), "tall buildings;", os.path.getsize(OUT), "bytes")
for t in out: x, z = np.mean(t["hull"], 0); print(t["h"], "m at", round(LAT0 - z / M, 5), round(LON0 + x / K, 5))
