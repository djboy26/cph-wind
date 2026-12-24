#!/usr/bin/env python3
"""Step 3: the city as seen from above, light enough for a phone.

    KEEP=built.pickle python scripts/ride/build.py data/raw/ride/ride.pickle public/data/ride
    python scripts/ride/model.py built.pickle public/data/app            (drawn from the map)
    python scripts/ride/model.py real.pickle public/data/app <geo dir>   (true heights and the aerial photo: scripts/geo)

build.py makes the streets you ride in, 320 m at a time. From a kilometre up all of that is under a
pixel, so this step keeps what still shows: every building as walls and a roof on its real outline
(model.bin.gz), and the ground as one picture seen from straight above (ground.webp, 2 m a pixel,
transparent where there is water), with how much sky each spot sees (sky.webp) and where the street
lamps shine (lamps.webp) baked beside it. Beyond the detailed area: far.bin.gz (boxes) and wide.webp.
The -s pictures are the same at half the size, for phones.
Needs: pip install shapely numpy opencv-python-headless cairocffi
"""
import glob, json, math, os, pickle, sys
from collections import defaultdict
import cairocffi as cairo
import cv2
import numpy as np
from scipy.spatial import cKDTree
from shapely import STRtree
from shapely.geometry import Point, Polygon

sys.path.insert(0, os.path.dirname(__file__))
from packs import pack

K = pickle.load(open(sys.argv[1], "rb")); OUT = sys.argv[2]; GEO = sys.argv[3] if len(sys.argv) > 3 else None; os.makedirs(OUT, exist_ok=True)
T, CH = 320.0, 960.0  # detail tile (as in build.py) and the piece the model is drawn in
Q = 4.0  # quarter metres

# ---------------------------------------------------------------- buildings
def thin(ring, tol):
    """Indices of the corners that matter: Douglas-Peucker on a closed ring."""
    n = len(ring)
    if n <= 4: return list(range(n))
    a = 0; b = int(np.argmax(((ring - ring[0]) ** 2).sum(1))); keep = {a, b}
    stack = [(a, b), (b, a + n)]
    while stack:
        i, j = stack.pop()
        if j - i < 2: continue
        p, q = ring[i % n], ring[j % n]; d = q - p; L = max(np.hypot(*d), 1e-6)
        s = np.array([ring[k % n] for k in range(i + 1, j)]); off = np.abs((s[:, 0] - p[0]) * d[1] - (s[:, 1] - p[1]) * d[0]) / L
        k = int(off.argmax())
        if off[k] > tol: keep.add((i + 1 + k) % n); stack += [(i, i + 1 + k), (i + 1 + k, j)]
    return sorted(keep) if len(keep) >= 3 else list(range(n))


P_ = [Polygon(b["rr"][0]) for b in K["B"]]; tree = STRtree(P_); H_ = np.array([b["h"] for b in K["B"]])


def hidden(bi, a, z, out):
    """Is the wall from a to z behind a neighbour at least as tall?"""
    n = 0
    for f in (.25, .5, .75):
        q = tree.query(Point(*(a + (z - a) * f + out * .35)), predicate="within"); n += any(H_[k] >= H_[bi] - .4 for k in q if k != bi)
    return n >= 2


rows = defaultdict(list); dropped = 0
for bi, b in enumerate(K["B"]):
    if b["area"] < 22 and b["h"] < 5 or b["mn"] > 12 and b["area"] < 60: dropped += 1; continue
    rings, ins, fl = [], [], []
    for k, r in enumerate(b["rr"]):
        r = np.asarray(r)
        if k and abs(Polygon(r).area) < 25: continue
        i = thin(r, 0.55 if b["area"] < 2500 else 0.9); rings.append(r[i])
        f = np.asarray(b["fl"][k]); L = np.hypot(*(np.roll(r, -1, 0) - r).T)
        # A wall is shared when most of the stretch between two kept corners is.
        w = []
        for a, z in zip(i, i[1:] + [i[0] + len(r)]):
            ks = [q % len(r) for q in range(a, z)]; A_, Z_ = r[a], r[z % len(r)]; d = Z_ - A_; o_ = np.array([d[1], -d[0]]) / max(np.hypot(*d), 1e-6)
            w.append(1 if sum(L[q] for q in ks if f[q] & 1) > 0.6 * sum(L[q] for q in ks) and hidden(bi, A_, Z_, o_) else 0)
        fl.append(np.array(w, np.uint8))
        if b["ins"] is not None: ins.append(np.asarray(b["ins"][k])[i])
    rows[(math.floor(b["x"] / CH), math.floor(b["z"] / CH))].append((b, rings, ins if b["ins"] is not None else None, fl))

order = sorted(rows); h, s, t, rn, bp, bin_, bf, runs = [], [], [], [], [], [], [], []
verts = 0
for c in order:
    runs.append([*c, len(rows[c])])
    for b, rings, ins, fl in rows[c]:
        h.append([b["h"] * 10, b["mn"] * 10, b["rh"] * 10]); s.append([b["style"], b["typ"], *b["col"], *b["rc"], len(rings), 1 if ins is not None else 0])
        t.append([math.floor(b["x"] / T), math.floor(b["z"] / T)])
        for k, r in enumerate(rings):
            q = np.round(r * Q).astype(int); d = np.diff(q, axis=0, prepend=[[0, 0]]); rn.append(len(r)); bp.append(d); bf.append(fl[k]); verts += len(r)
            if ins is not None: bin_.append(np.round(ins[k] * Q).astype(int) - q)
A = {"h": np.array(h).round().astype(np.uint16).reshape(-1), "s": np.array(s, np.uint8).reshape(-1), "t": np.array(t, np.int16).reshape(-1), "rn": np.array(rn, np.uint16),
     "bp": np.concatenate(bp).astype(np.int16).reshape(-1), "bf": np.concatenate(bf), "bi": np.concatenate(bin_).clip(-127, 127).astype(np.int8).view(np.uint8).reshape(-1)}
x0, z0, x1, z1 = K["near"]; H, W = K["sky"].shape
i0, i1, j0, j1 = math.floor(x0 / T), math.floor(x1 / T), math.floor(z0 / T), math.floor(z1 / T)
have = sorted([int(v) for v in os.path.basename(f).split(".")[0].split("_")] for f in glob.glob(f"{OUT}/a/*.webp" if GEO else "public/data/ride/t/*.bin.gz"))
meta = {"tiles": have, "grid": [i0, j0, i1 - i0 + 1, j1 - j0 + 1], "runs": runs, "chunk": CH, "tile": T, "near": [round(x0, 2), round(z0, 2), W * K["PX"], H * K["PX"]]}
print("buildings", len(h), "dropped", dropped, "corners", verts, "pieces", len(runs))

# ---------------------------------------------------------------- the ground from straight above
C = dict(asphalt="#535352", track="#5f5f5e", walk="#8d8a84", cobble="#7e7a73", ground="#85807a", grass="#59663a", gravel="#9a8c74", pier="#7d6a56", sand="#b5a585", pitch="#4d6b48")
rgb = lambda v: tuple(int(v[i:i + 2], 16) / 255 for i in (1, 3, 5))


def plate(w, h_, ox, oz, px, bg):
    sf = cairo.ImageSurface(cairo.FORMAT_RGB24, w, h_); c = cairo.Context(sf); c.set_source_rgb(*rgb(bg)); c.paint(); c.scale(1 / px, 1 / px); c.translate(-ox, -oz); return sf, c


def draw(c, g, col):
    c.set_source_rgb(*rgb(col)); c.set_fill_rule(cairo.FILL_RULE_EVEN_ODD); n = 0
    for p in ([g] if g.geom_type == "Polygon" else getattr(g, "geoms", [])):
        if p.geom_type != "Polygon": continue
        for r in [p.exterior, *p.interiors]:
            q = np.asarray(r.coords); c.move_to(*q[0])
            for a in q[1:]: c.line_to(*a)
            c.close_path()
        c.fill()


def image(sf):
    a = np.frombuffer(sf.get_data(), np.uint8).reshape(sf.get_height(), sf.get_stride() // 4, 4); return a[:, :sf.get_width(), :3].copy()  # BGR


PX = K["PX"]
sf, c = plate(W, H, x0, z0, PX, C["ground"])
for n in ("ground", "pier", "sand", "grass", "gravel", "pitch", "walk", "cobble", "track", "asphalt"): draw(c, K["L"][n], C[n])
g = image(sf).astype(np.float32)
# Trees from above: a round crown, lit from the north-west so it still reads as a crown at two metres a pixel.
rng = np.random.default_rng(4)
sh, sc = plate(W, H, x0, z0, PX, "#000000")
for x, z, ht, _ in K["trees"]: sc.set_source_rgb(1, 1, 1); sc.arc(x + ht * .10, z + ht * .10, ht * .32, 0, 6.2832); sc.fill()
g *= 1 - .30 * cv2.GaussianBlur(image(sh)[:, :, :1].astype(np.float32) / 255, (0, 0), .8)[:, :, None]
crown, cc = plate(W, H, x0, z0, PX, "#000000"); cover, cv = plate(W, H, x0, z0, PX, "#000000")
for x, z, ht, _ in sorted(K["trees"], key=lambda q: q[2]):
    r = ht * .33; k = .86 + .28 * rng.random(); cc.set_source_rgb(.235 * k, .305 * k, .150 * k); cc.arc(x, z, r, 0, 6.2832); cc.fill()
    cc.set_source_rgb(.33 * k, .41 * k, .20 * k); cc.arc(x - r * .22, z - r * .22, r * .55, 0, 6.2832); cc.fill(); cv.set_source_rgb(1, 1, 1); cv.arc(x, z, r, 0, 6.2832); cv.fill()
m = image(cover)[:, :, :1].astype(np.float32) / 255; g = g * (1 - m) + image(crown).astype(np.float32) * m
# Worn asphalt and uneven grass, so large areas are not one flat colour.
no = sum(cv2.resize(rng.normal(0, 1, (H // d + 2, W // d + 2)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC) * a for d, a in ((3, .35), (12, .4), (60, .45)))
g *= (1 + .045 * no)[:, :, None]
land, lc = plate(W, H, x0, z0, PX, "#000000")
for n in K["L"]: draw(lc, K["L"][n], "#ffffff")
al = image(land)[:, :, 0]
al = np.maximum(al, cv2.morphologyEx(al, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)))  # no hairlines between surfaces


def webp(name, a, q, small=True):
    for suf, im in ((("", a), ("-s", cv2.resize(a, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA))) if small else (("", a),)):
        cv2.imwrite(f"{OUT}/{name}{suf}.webp", im, [cv2.IMWRITE_WEBP_QUALITY, q]); print("  ", name + suf, im.shape, round(os.path.getsize(f"{OUT}/{name}{suf}.webp") / 1e3), "kB")


# Under the water the picture goes on, so no dark rim shows where it ends.
g = np.where((al > 40)[:, :, None], g, 0); w_ = cv2.blur((al > 40).astype(np.float32), (9, 9)); f_ = cv2.blur(g, (9, 9)) / np.maximum(w_, 1e-3)[:, :, None]
g = np.where((al > 40)[:, :, None], g, np.where((w_ > .02)[:, :, None], f_, 110)).clip(0, 255).astype(np.uint8)
if GEO:  # the photo, 2.5 m a pixel
    b_ = cv2.imread(f"{GEO}/base.png"); s_ = 2.5; w_, h_ = int(W * PX / s_), int(H * PX / s_); b_ = cv2.GaussianBlur(b_, (0, 0), .9)
    g = cv2.warpAffine(b_, np.float32([[s_, 0, x0 + 3200 + s_ / 2 - .5], [0, s_, z0 + 3840 + s_ / 2 - .5]]), (w_, h_), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
webp("ground", g, 58 if GEO else 72); webp("land", al, 80); webp("sky", (K["sky"] * 255).clip(0, 255).astype(np.uint8), 68)
webp("lamps", (np.clip(cv2.GaussianBlur(K["lm"], (0, 0), .6) / 1.4, 0, 1) * 255).astype(np.uint8), 62)

# ---------------------------------------------------------------- everything around it
WX = 12.0; a0, b0, a1, b1 = K["wide"]; w, hh = int((a1 - a0) / WX), int((b1 - b0) / WX); meta["wide"] = [round(a0, 2), round(b0, 2), w * WX, hh * WX]
sf, c = plate(w * 3, hh * 3, a0, b0, WX / 3, "#807b73")
draw(c, K["farmW"], "#7f7850"); draw(c, K["greenW"], "#59633a"); draw(c, K["roadW"], "#5b5b5c")
far = [f for f in K["far"] if f[9] == 999]
# Heights from the wind model's own list (scripts/geo/heights.py): measured where the scan reaches, learnt elsewhere.
bl_ = json.load(open("data/raw/cph-buildings.json"))["features"]; ring = lambda q: q["coordinates"][0] if q["type"] == "Polygon" else q["coordinates"][0][0]
bc_ = np.array([np.mean(ring(f["geometry"]), 0) for f in bl_]); bc_ = np.c_[(bc_[:, 0] - 12.575) * 111320 * math.cos(math.radians(55.679)), (55.679 - bc_[:, 1]) * 111320]
d_, i_ = cKDTree(bc_).query(np.array([f[:2] for f in far])); far = [(*f[:5], bl_[i]["properties"]["heightM"] if d < 9 else f[5], *f[6:]) for f, d, i in zip(far, d_, i_)]; print("far heights matched", round(float((d_ < 9).mean()), 3))
for x, z, a, b, an, ht, r, gg, bb, *_ in far:
    u, v = np.array([math.cos(an), math.sin(an)]) * a / 2, np.array([-math.sin(an), math.cos(an)]) * b / 2; o = np.array([x, z]); c.set_source_rgb(r / 255 * .8, gg / 255 * .8, bb / 255 * .8)
    for k, q in enumerate((o + u + v, o + u - v, o - u - v, o - u + v)): (c.line_to if k else c.move_to)(*q)
    c.fill()
wide = cv2.resize(image(sf), (w, hh), interpolation=cv2.INTER_AREA)
sf, c = plate(w * 3, hh * 3, a0, b0, WX / 3, "#000000"); draw(c, K["roadW"], "#ffffff"); webp("wideroad", cv2.resize(image(sf)[:, :, 0], (w, hh), interpolation=cv2.INTER_AREA), 45, False)
sf, c = plate(w * 3, hh * 3, a0, b0, WX / 3, "#000000"); draw(c, K["landW"], "#ffffff"); lw = cv2.resize(image(sf)[:, :, 0], (w, hh), interpolation=cv2.INTER_AREA)
if GEO:
    r_ = cv2.imread(f"{GEO}/region.png"); u_, v_ = (np.array([[f[0], f[1]] for f in far]) - [-14749.87, -15696.12]).T / 8; r5 = cv2.medianBlur(r_, 3); px_ = r5[v_.astype(int).clip(0, r_.shape[0] - 1), u_.astype(int).clip(0, r_.shape[1] - 1)][:, ::-1]
    far = [(*f[:6], *map(int, p), *f[9:]) for f, p in zip(far, px_)]; wide = cv2.resize(r_, (w, hh), interpolation=cv2.INTER_AREA)
webp("wide", wide, 60 if GEO else 70, False); webp("wideland", lw, 80, False)

FC = 2400.0; fr = defaultdict(list)
for f in far:
    if f[2] * f[3] >= 90: fr[(math.floor(f[0] / FC), math.floor(f[1] / FC))].append(f)
out, runs = [], []
for k in sorted(fr): v = sorted(fr[k], key=lambda f: -f[2] * f[3] * math.sqrt(f[5])); runs.append([*k, len(v)]); out += v
fa = np.array([f[:9] for f in out], float)
pack(f"{OUT}/far.bin.gz", {"p": np.round(fa[:, :2] * 2).clip(-32767, 32767).astype(np.int16).reshape(-1), "d": np.round(fa[:, 2:4] * 10).clip(5, 65535).astype(np.uint16).reshape(-1),
                           "a": np.c_[np.round(fa[:, 4] / math.pi * 255), np.round(fa[:, 5] * 2).clip(1, 255), fa[:, 6:9]].astype(np.uint8).reshape(-1)}, {"runs": runs, "chunk": FC})
print("far boxes", len(out), "of", len(far), round(os.path.getsize(f"{OUT}/far.bin.gz") / 1e3), "kB")

# Trees as seen from a few hundred metres: only those tall enough to stand out.
tr = np.array([q[:3] for q in K["trees"] if q[2] >= 6.5]); ck = np.floor(tr[:, :2] / CH).astype(int); o = np.lexsort((ck[:, 1], ck[:, 0])); tr, ck = tr[o], ck[o]
u, n = np.unique(ck, axis=0, return_counts=True); meta["trees"] = [[int(a), int(b), int(k)] for (a, b), k in zip(u, n)]
A["tp"] = np.round(tr[:, :2] * 2).astype(np.int16).reshape(-1); A["th"] = np.round(tr[:, 2] * 8).clip(0, 255).astype(np.uint8)
print("trees", len(tr)); print("model", round(pack(f"{OUT}/model.bin.gz", A, meta) / 1e3), "kB")
