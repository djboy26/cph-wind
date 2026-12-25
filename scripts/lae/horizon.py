#!/usr/bin/env python3
"""For every pavement spot of the inner city: how high the houses (and trees) stand against the sky, all the way round.

    python scripts/lae/horizon.py <geo dir>

Reads the street pieces the app draws its wind from (public/data/app/wind.bin.gz), puts one spot on the pavement on
each side of each street piece, and looks from there over the laser scan (<geo dir>/height, Danmarks Hoejdemodel, one
metre cells) in 180 directions. With that table "is this spot in the sun at 15:10 on 3 May" is one comparison: is the
sun higher than the skyline in its direction. Writes public/data/lae/spots.bin.gz (houses only, for bare trees),
spots-leaf.bin.gz (the skyline with tree crowns as if solid) and prints what it checked.

Which streets: inside the scanned box, houses measured on both sides, a name, at most 45 m from wall to wall and at least a
quarter as high as wide. The wind formula is made for such streets and for nothing else.
"""
import glob, gzip, json, math, os, struct, sys
import cv2
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ride"))
from packs import pack

GEO, OUT = sys.argv[1], "public/data/lae"; LON0, LAT0, M = 12.575, 55.679, 111320.0; K = M * math.cos(math.radians(LAT0))
EYE, STEP, WALL = 1.2, 2, 1.5  # metres up: the chest of someone sitting or standing; degrees between directions; metres from the wall
KINDS = {"residential", "primary", "secondary", "tertiary", "living_street", "unclassified", "pedestrian", "footway"}
os.makedirs(OUT, exist_ok=True)


def utm(lon, lat):
    """Longitude and latitude to UTM zone 32 on GRS80 (the scan's own grid). As in scripts/geo/measure.py."""
    a, f = 6378137.0, 1 / 298.257222101; n = f / (2 - f); A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64); e = math.sqrt(f * (2 - f))
    al = [n / 2 - 2 / 3 * n * n + 5 / 16 * n ** 3, 13 / 48 * n * n - 3 / 5 * n ** 3, 61 / 240 * n ** 3]
    p, l = np.radians(lat), np.radians(lon - 9); t = np.sinh(np.arctanh(np.sin(p)) - e * np.arctanh(e * np.sin(p)))
    xi, et = np.arctan2(t, np.cos(l)), np.arctanh(np.sin(l) / np.sqrt(1 + t * t)); x, y = et.copy(), xi.copy()
    for i, q in enumerate(al): j = 2 * (i + 1); x += q * np.cos(j * xi) * np.sinh(j * et); y += q * np.sin(j * xi) * np.cosh(j * et)
    return 5e5 + 0.9996 * A * x, 0.9996 * A * y


def unpack(f):
    b = gzip.decompress(open(f, "rb").read()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n])
    return {k: np.frombuffer(b, "<" + v[0], v[2], 4 + n + v[1]) for k, v in h.items() if k != "_"}, h.get("_", {})


# ---- the scan on the app's own metres, 700 m wider than the streets asked about: low sun throws long shadows
X0, Z0, W, H = -3900, -4540, 7800, 8760
cells = {tuple(map(int, os.path.basename(f)[:-3].split("_"))): f for f in glob.glob(f"{GEO}/height/*.gz")}
E0, N1 = min(c[0] for c in cells), max(c[1] for c in cells) + 1; cw, ch = max(c[0] for c in cells) - E0 + 1, N1 - min(c[1] for c in cells)
S = np.zeros((ch * 1000, cw * 1000), np.float32); known = np.zeros((ch, cw), bool)
for (e, n), f in cells.items():
    b = np.frombuffer(gzip.decompress(open(f, "rb").read()), np.uint8); s = int(math.isqrt(b.size)); b = np.cumsum(b.reshape(s, s), axis=1, dtype=np.uint8)
    if s == 2000: b = b.reshape(1000, 2, 1000, 2).max((1, 3))
    S[(N1 - 1 - n) * 1000:(N1 - n) * 1000, (e - E0) * 1000:(e - E0 + 1) * 1000] = np.where(b <= 200, b * .2, b - 160.); known[N1 - 1 - n, e - E0] = True
D = np.zeros((H, W), np.float32); KN = np.zeros((H, W), bool); xs = X0 + np.arange(W) + .5
for r in range(0, H, 460):
    zz, xx = np.meshgrid(Z0 + np.arange(r, min(H, r + 460)) + .5, xs, indexing="ij"); e, n = utm(LON0 + xx / K, LAT0 - zz / M); u, v = e - E0 * 1000 - .5, N1 * 1000 - n - .5
    D[r:r + 460] = cv2.remap(S, u.astype(np.float32), v.astype(np.float32), cv2.INTER_NEAREST); ce, cn = (u // 1000).astype(int), (v // 1000).astype(int); ok = (ce >= 0) & (cn >= 0) & (ce < cw) & (cn < ch); KN[r:r + 460] = np.where(ok, known[cn.clip(0, ch - 1), ce.clip(0, cw - 1)], False)
del S
# ---- houses apart from trees, by the outlines on the map
B = np.zeros((H, W), np.uint8); L = np.zeros((H, W), np.float32)
for f in json.load(open("data/raw/cph-buildings.json"))["features"]:
    q = f["geometry"]["coordinates"]
    for p in [q] if f["geometry"]["type"] == "Polygon" else q:
        a = [np.stack([((r := np.asarray(o, float))[:, 0] - LON0) * K - X0, (LAT0 - r[:, 1]) * M - Z0], 1) for o in p]
        if a[0][:, 0].max() < 0 or a[0][:, 1].max() < 0 or a[0][:, 0].min() > W or a[0][:, 1].min() > H: continue
        px = [np.round(o * 16 - 8).astype(np.int32) for o in a]; cv2.fillPoly(B, px, 1, shift=4); cv2.fillPoly(L, px, float(f["properties"]["heightM"]), shift=4)
near = cv2.dilate(B, np.ones((3, 3), np.uint8)); late = (B > 0) & (D < 1.8); print(f"scan known {KN.mean():.2f}, on the map as a house but flat in the scan {late.sum() / (B > 0).sum():.3f}: the map's height is used")
house = np.where(near > 0, D, 0); house[late] = L[late]; full = np.maximum(house, np.where(D > 2.2, D, 0))

# ---- the spots
w, _ = unpack("public/data/app/wind.bin.gz"); g, meta = unpack("public/data/app/graph.bin.gz"); n = len(w["lon"])
x, z = (np.cumsum(w["lon"], dtype=np.int64) / 1e6 - LON0) * K, (LAT0 - np.cumsum(w["lat"], dtype=np.int64) / 1e6) * M; way = np.cumsum(w["way"], dtype=np.int64); deg = np.radians(w["deg"] / 10)
dist, high = w["dist"].reshape(2, n) / 10, w["h"].reshape(2, n) / 10; gw = np.cumsum(g["way"], dtype=np.int64); cls = dict(zip(gw, (meta["classes"][c] for c in g["cls"]))); named = {q for q, c in zip(gw, g["name"]) if c}
wide = dist.sum(0); ok = (x > -3200) & (x < 3200) & (z > -3840) & (z < 3520) & (w["src"] == 0) & (wide <= 45) & (high.mean(0) >= .25 * wide) & np.array([cls.get(q, "") in KINDS and q in named for q in way])
print("street pieces", ok.sum(), "of", n); rows = []
at = lambda G, x, z: G[np.floor(z - Z0).astype(int).clip(0, H - 1), np.floor(x - X0).astype(int).clip(0, W - 1)]
clear = cv2.distanceTransform((house < 2).astype(np.uint8), cv2.DIST_L2, 5)  # metres to the nearest house
for side, sg in ((0, -1.0), (1, 1.0)):
    i = np.nonzero(ok)[0]; rx, rz = np.cos(deg[i]) * sg, np.sin(deg[i]) * sg; off = dist[side, i] - WALL; done = np.zeros(len(i), bool)
    for _ in range(9):  # the wall stands further out here and there: step back towards the street until there is a metre of room
        px, pz = x[i] + rx * off, z[i] + rz * off; free = (at(clear, px, pz) >= 1.2) & (off > .8); done |= free; off = np.where(done, off, off - .5)
    done &= at(KN, px, pz); rows.append(np.stack([i[done], np.full(done.sum(), side), off[done] * sg, px[done], pz[done]], 1))
R = np.concatenate(rows); R = R[np.lexsort((R[:, 1], R[:, 0]))]; piece, sx, sz = R[:, 0].astype(int), R[:, 3], R[:, 4]; N = len(R); print("spots", N)

# ---- the skyline round each spot
d = [.8]
while d[-1] < 650: d.append(d[-1] + max(.7, d[-1] * .025))
def skyline(G):
    out = np.zeros((N, 360 // STEP), np.float32)
    for k in range(360 // STEP):
        a = math.radians(k * STEP); s, c = math.sin(a), -math.cos(a); best = np.zeros(N)
        for q in d: np.maximum(best, (at(G, sx + s * q, sz + c * q) - EYE) / q, out=best)
        out[:, k] = np.degrees(np.arctan(best))
    return out
def write(name, G):
    h = skyline(G); svf = (np.cos(np.radians(h)) ** 2).mean(1)  # share of the light of an even sky that reaches the ground here
    lo, hi = 40 // STEP, 320 // STEP + 1; q = np.ceil(h[:, lo:hi] * 4).clip(0, 255).astype(np.uint8)  # the sun is never outside 40..320 degrees while it is up in Copenhagen
    bytes_ = pack(f"{OUT}/{name}.bin.gz", {"piece": np.diff(piece, prepend=0).astype(np.int32), "off": np.round(R[:, 2] * 10).astype(np.int16), "svf": np.round(svf * 255).astype(np.uint8), "sky": q.T.ravel()}, {"from": 40, "step": STEP, "count": hi - lo, "per": 4})
    print(name, bytes_ // 1000, "kB, sky seen", np.percentile(svf, [10, 50, 90]).round(2)); return h
bare = write("spots", house); leaf = write("spots-leaf", full); np.savez_compressed(os.path.join(GEO, "lae-check.npz"), sx=sx, sz=sz, bare=bare, leaf=leaf)

# ---- the same question asked another way: throw the shadow of the whole city for one sun, and see which spots lie in it
def shadow(G, az, alt):
    out = np.zeros((H, W), bool); s, c, t = math.sin(math.radians(az)), -math.cos(math.radians(az)), math.tan(math.radians(alt)); q = .5
    while q * t < 96 + EYE and q < 900:
        i, j = round(c * q), round(s * q); a = np.zeros_like(G); a[max(0, -i):H - max(0, i), max(0, -j):W - max(0, j)] = G[max(0, i):H + min(0, i), max(0, j):W + min(0, j)]; out |= a > EYE + q * t; q += 1
    return out
for az, alt in ((180, 11), (150, 25), (215, 40), (260, 20)):
    A = at(shadow(house, az, alt), sx, sz); b = bare[:, round(az / STEP)] > alt; print(f"sun at {az}, {alt} up: in shade {A.mean():.3f} by shadow, {b.mean():.3f} by skyline, the two agree on {(A == b).mean():.3f}")
