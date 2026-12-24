"""The two tables the app thinks with, as numbers instead of text:
  public/data/app/wind.bin.gz    every street piece of public/data/segtiles (the wind model's input)
  public/data/app/graph.bin.gz   the cycling network of cph-roads.json + canyon-by-way.json, already joined up
Read by src/ride/windWorker.ts and src/routing/packedGraph.ts; src/routing/packedGraph.test.ts checks the second
against buildGraph() on the original files."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from packs import pack

D, OUT = "public/data", "public/data/app"
os.makedirs(OUT, exist_ok=True)

# ---- street pieces
idx = json.load(open(f"{D}/segtiles/index.json")); rows = []
for t in idx["tiles"]: rows += json.load(open(f"{D}/segtiles/{t}.json"))
rows.sort(key=lambda r: (int(r[9]), r[10]))
A = np.array([[r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], int(r[9]), r[10], r[11]] for r in rows], np.float64)
q = lambda v, k, t: (np.round(v * k)).astype(t)
d = lambda v: np.diff(v, prepend=0).astype(np.int32)
assert A[:, 3:8].max() * 10 < 65535 and A[:, 10].max() * 10 < 65535 and A[:, 9].max() < 2**31
for c, k in ((2, 10), (3, 10), (4, 10), (5, 10), (6, 10), (7, 10), (10, 10)):
    e = np.abs(A[:, c] * k - np.round(A[:, c] * k)).max(); assert e < 1e-6, (c, e)
n = pack(f"{OUT}/wind.bin.gz", {
    "lon": d(q(A[:, 0], 1e6, np.int64)), "lat": d(q(A[:, 1], 1e6, np.int64)), "deg": q(A[:, 2], 10, np.uint16), "len": q(A[:, 3], 10, np.uint16),
    "dist": q(A[:, 4:6], 10, np.uint16).T.ravel(), "h": q(A[:, 6:8], 10, np.uint16).T.ravel(), "src": A[:, 8].astype(np.uint8), "way": d(A[:, 9].astype(np.int64)),
    "start": q(A[:, 10], 10, np.uint16), "rank": A[:, 11].astype(np.uint8)})
print("wind", len(rows), "pieces", n // 1000, "kB")

# ---- network: one chain of nodes per way, in the order buildGraph() reads them
EXCLUDED = {"motorway", "motorway_link", "trunk", "trunk_link", "construction"}
roads = json.load(open(f"{D}/cph-roads.json"))["features"]; canyon = json.load(open(f"{D}/canyon-by-way.json"))
ids, lon, lat, chain, count, way, cls, name, names, classes, pc, pv = {}, [], [], [], [], [], [], [], {"": 0}, {}, [], []
for f in roads:
    p, c = f["properties"], f["geometry"]["coordinates"]; hw = p.get("highway") or "unclassified"
    if hw in EXCLUDED: continue
    ch = []
    for x, y in c:
        key = f"{x:.6f},{y:.6f}"
        if key not in ids: ids[key] = len(lon); lon.append(round(x * 1e7)); lat.append(round(y * 1e7))
        ch.append(ids[key])
    ps = canyon.get(str(p["id"]), [])
    chain += ch; count.append(len(ch)); way.append(p["id"]); cls.append(classes.setdefault(hw, len(classes))); name.append(names.setdefault(p.get("name") or "", len(names)))
    pc.append(len(ps)); pv += ps
P = np.array(pv); assert P[:, 0].max() * 10 < 65535 and len(names) < 65536 and max(count) < 65536 and max(pc) < 65536
for c in range(3): assert np.abs(P[:, c] * 10 - np.round(P[:, c] * 10)).max() < 1e-6
n = pack(f"{OUT}/graph.bin.gz", {
    "lon": d(np.array(lon)), "lat": d(np.array(lat)), "chain": d(np.array(chain)), "count": np.array(count, np.uint16), "way": d(np.array(way)), "cls": np.array(cls, np.uint8),
    "name": np.array(name, np.uint16), "pc": np.array(pc, np.uint16), "ps": q(P[:, 0], 10, np.uint16), "ph": q(P[:, 1], 10, np.uint16), "pw": q(P[:, 2], 10, np.uint16)},
    {"classes": list(classes), "names": list(names)})
print("graph", len(lon), "nodes", len(count), "ways", n // 1000, "kB")
