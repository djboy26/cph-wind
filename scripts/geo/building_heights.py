#!/usr/bin/env python3
"""Measured heights for the wind model's buildings (data/raw/cph-buildings.json), where the scan reaches.

    python scripts/geo/building_heights.py <geo dir>

Run measure.py first. The height that shelters a street is taken as the median of the scan inside the
outline, a metre in from the walls: the roof's middle height, between eaves and ridge. Buildings outside
the scan, or not there when it was flown, keep the height they had (hSrc says which: dhm is measured).
Then: node scripts/compute-cross-sections.mjs, tile-segments.mjs, canyon-by-way.mjs, slim-buildings.mjs and
python scripts/ride/pack_app.py.
"""
import json, math, sys
from collections import Counter
import cv2
import numpy as np

D = np.load(f"{sys.argv[1]}/ndsm.npy").astype(np.float32) / 5; X0, Z0 = -3200, -3840; H, W = D.shape; F = "data/raw/cph-buildings.json"
LON0, LAT0, M = 12.575, 55.679, 111320.0; K = M * math.cos(math.radians(LAT0))
g = json.load(open(F)); n = Counter(); d_ = []
for f in g["features"]:
    q = f["geometry"]["coordinates"]; polys = [q] if f["geometry"]["type"] == "Polygon" else q; P = f["properties"]; was = P.get("heightM") if P.get("hSrc") != "dhm" else None
    P_ = [[np.stack([(np.asarray(r)[:, 0] - LON0) * K - X0, (LAT0 - np.asarray(r)[:, 1]) * M - Z0], 1) for r in p] for p in polys]; a = np.concatenate([p[0] for p in P_]); (x0, y0), (x1, y1) = a.min(0), a.max(0)
    if x0 < 2 or y0 < 2 or x1 > W - 2 or y1 > H - 2: n["outside the scan"] += 1; continue
    c, r = int(x0) - 1, int(y0) - 1; w, h = int(x1) - c + 2, int(y1) - r + 2; m = np.zeros((h * 4, w * 4), np.uint8)
    for p in P_: cv2.fillPoly(m, [np.round((v - [c, r]) * 64 - 8).astype(np.int32) for v in p], 1, shift=4)
    t = cv2.distanceTransform(m, cv2.DIST_L2, 3)[2::4, 2::4] / 4; v = D[r:r + h, c:c + w]; s = v[t > 1.0]
    if s.size < 6: s = v[t > .2]
    if s.size < 2: n["too small"] += 1; continue
    k = float(np.median(s))
    if k < 1.8: n["not there when scanned"] += 1; continue
    if was is not None: d_.append((was, k, s.size))
    P["heightM"], P["hSrc"] = round(k, 1), "dhm"; n["measured"] += 1
json.dump(g, open(F, "w"), separators=(",", ":"), ensure_ascii=False); print(dict(n))
if d_:
    e = np.array(d_); q = e[:, 1] - e[:, 0]; b = e[:, 2] > 90
    for name, k in (("all", slice(None)), ("large", b)): print(name, len(q[k]), f"mean error {np.abs(q[k]).mean():.1f} m, bias {q[k].mean():+.1f} m, over 3 m off {100 * np.mean(np.abs(q[k]) > 3):.0f} %")
