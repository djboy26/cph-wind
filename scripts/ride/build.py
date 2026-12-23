#!/usr/bin/env python3
"""Ride mode, step 2: turn the OSM pull into tiles the browser can stream.

    python scripts/ride/build.py data/raw/ride.pickle public/data/ride

Writes city.bin.gz (whole-city overview), t/<i>_<j>.bin.gz (320 m detail tiles) and sky.png (sky
view shading). Each .bin is a small container: u32 header length, JSON header
{name: [dtype, offset, count]}, data (src/ride/pack.ts reads it).
This is scenery only. The wind in Ride mode comes from public/data/segtiles, the map's own tiles;
nothing here feeds it. Heights: OSM's where tagged, else a guess from the building's kind, size
and neighbours (about three in four), which is why the page says many heights are estimates.
Needs: pip install shapely numpy mapbox_earcut
"""
import gzip, json, math, os, pickle, random, struct, sys
from collections import Counter, defaultdict
import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import linemerge, polygonize, unary_union
import mapbox_earcut as earcut

sys.path.insert(0, os.path.dirname(__file__))
from extract import LAT0, LON0, MLAT, MLON, NEAR, WIDE, xz

T = 320.0
Y_ROAD, Y_TRACK, Y_WALK = 0, 7, 12  # cm
LAYERS = ["asphalt", "track", "walk", "cobble", "ground", "grass", "gravel", "pier", "sand", "pitch"]


def boxof(b):
    x0, z1 = xz(b[0], b[1]); x1, z0 = xz(b[2], b[3])
    return box(x0, z0, x1, z1)


# Streets, kerbs, roofs and trees in full: Nordhavn to Sydhavn, Frederiksberg's edge to Refshaleøen.
DETAIL = (12.528, 55.649, 12.625, 55.712)
NEARB, WIDEB = boxof(DETAIL), boxof(WIDE)


def pack(path, arrays, extra=None):
    head, off, blobs = {}, 0, []
    for k, a in arrays.items():
        a = np.ascontiguousarray(a)
        if a.size == 0: continue
        pad = (-off) % 4
        blobs.append(b"\0" * pad); off += pad
        head[k] = [a.dtype.str[1:], off, int(a.size)]
        b = a.tobytes(); blobs.append(b); off += len(b)
    if extra: head["_"] = extra
    h = json.dumps(head, separators=(",", ":")).encode()
    h += b" " * ((-(len(h) + 4)) % 4)
    raw = struct.pack("<I", len(h)) + h + b"".join(blobs)
    with open(path, "wb") as f: f.write(gzip.compress(raw, 9, mtime=0))
    return os.path.getsize(path)


def polys(g):
    if g is None or g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    if hasattr(g, "geoms"): return [p for q in g.geoms for p in polys(q)]
    return []


def valid(ring, holes=()):
    if len(ring) < 4: return None
    p = Polygon(ring, [h for h in holes if len(h) >= 4])
    if not p.is_valid: p = shapely.make_valid(p)
    ps = polys(p)
    return max(ps, key=lambda q: q.area) if ps else None


def tri(ps, ox, oz, scale=100.0):
    V, I, n = [], [], 0
    for p in ps:
        rings = [np.asarray(p.exterior.coords)[:-1]] + [np.asarray(r.coords)[:-1] for r in p.interiors]
        v = np.concatenate(rings); ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
        idx = earcut.triangulate_float64(v, ends)
        if len(idx) == 0: continue
        V.append(v); I.append(idx + n); n += len(v)
    if not V: return np.zeros(0, np.int16), np.zeros(0, np.uint16)
    v = np.round((np.concatenate(V) - [ox, oz]) * scale).clip(-32767, 32767).astype(np.int16)
    i = np.concatenate(I)
    return v.reshape(-1), i.astype(np.uint16 if n < 65536 else np.uint32)


def num(v, d=None):
    try: return float(str(v).replace(",", ".").replace("m", "").strip())
    except (TypeError, ValueError): return d


# ---------------------------------------------------------------- load
F = pickle.load(open(sys.argv[1], "rb"))
OUT = sys.argv[2]
os.makedirs(OUT + "/t", exist_ok=True)
rnd = random.Random(7)

# ---------------------------------------------------------------- land and water
print("land")
coast = [LineString(l).intersection(WIDEB) for l in F["coast"]]
coast = [c for c in coast if not c.is_empty]
cells = list(polygonize(unary_union(coast + [WIDEB.boundary])))
votes = np.zeros((len(cells), 2), int)
ct = STRtree(cells)
P, side = [], []
for l in F["coast"]:
    a = np.asarray(l); d = np.diff(a, axis=0); L = np.hypot(d[:, 0], d[:, 1])
    ok = L > 2
    m = ((a[:-1] + a[1:]) / 2)[ok]; u = (d / np.maximum(L, 1e-6)[:, None])[ok]
    # OSM keeps land on the left of the way. On this plane z points south, so left is (z, -x).
    n = np.stack([u[:, 1], -u[:, 0]], 1)
    P += [m + n * 0.5, m - n * 0.5]; side += [np.zeros(len(m), int), np.ones(len(m), int)]
P, side = np.concatenate(P), np.concatenate(side)
qi, ci = ct.query(shapely.points(P), predicate="within")
np.add.at(votes, (ci, side[qi]), 1)
sea = unary_union([c for c, v in zip(cells, votes) if v[1] > v[0]])
water_areas = [valid(r, h) for k, near, r, h, t in F["areas"] if k in ("natural=water", "waterway=dock", "waterway=riverbank")]
water = unary_union([sea] + [w for w in water_areas if w is not None and w.area > 30]).buffer(0)
piers = unary_union([valid(r, h) for k, near, r, h, t in F["areas"] if k in ("man_made=pier", "man_made=breakwater", "man_made=quay")] or [Polygon()])
print("  sea km2", sea.area / 1e6, "water", water.area / 1e6)
waterN = water.intersection(NEARB)
landN = NEARB.difference(waterN)

# ---------------------------------------------------------------- wind segments, exactly the map's
print("wind segments")
segs = []
sdir = "public/data/segtiles"
for f in os.listdir(sdir):
    if not f[0].isdigit(): continue
    for s in json.load(open(f"{sdir}/{f}")):
        x, z = xz(s[0], s[1])
        if NEARB.contains(Point(x, z)): segs.append((x, z) + tuple(s[2:]))
print("  ", len(segs))
canyon_of = defaultdict(list)
for s in segs: canyon_of[str(s[9])].append(s[4] + s[5])

# ---------------------------------------------------------------- roads
print("roads")
road_lines, nodeuse = [], Counter()  # (line, rank, width, tags) and how many ways meet at a point
RANK = {"motorway": 0, "trunk": 0, "primary": 0, "secondary": 1, "tertiary": 2, "residential": 3, "unclassified": 3,
        "living_street": 3, "busway": 3, "service": 5}
CLASS_W = [13, 11, 9, 7, 3.5, 4]
W_TRACK, W_WALK = 2.3, 3.0
carr, track, walk, cobble, gravel, rails, bridges = [], [], [], [], [], [], []
for wid, kind, line, t in F["ways"]:
    base = kind.replace("_link", "")
    if t.get("tunnel") in ("yes", "building_passage") or t.get("area") == "yes" or num(t.get("layer"), 0) < 0: continue
    L = LineString(line)
    if L.length < 1: continue
    if kind.startswith("rail_"):
        if kind == "rail_rail" and t.get("service") is None: rails.append(L)
        continue
    br = t.get("bridge") not in (None, "no")
    if base in RANK:
        r = RANK[base]
        one = t.get("oneway") == "yes"
        w = num(t.get("width"))
        if not w or w < 2.5 or w > 30:
            n = num(t.get("lanes"))
            w = n * 3.25 + (1 if n < 3 else 0) if n else CLASS_W[r] * (0.62 if one and r < 3 else 1)
            if r == 3 and one: w = 5.5
        c = canyon_of.get(str(wid))
        if c: w = min(w, max(2.8, float(np.median(c)) - 2.6))
        cyc = " ".join(str(t.get(k)) for k in ("cycleway", "cycleway:both", "cycleway:left", "cycleway:right"))
        trk = "track" in cyc or "separate" in cyc and False
        carr.append((L, w, br)); road_lines.append((L, r, w, t))
        for p in (line[0], line[-1]): nodeuse[(round(p[0], 1), round(p[1], 1))] += 1
        for p in line[1:-1]: nodeuse[(round(p[0], 1), round(p[1], 1))] += 2
        if trk: track.append((L, w + 2 * W_TRACK, br))
        if r != 5 and base not in ("motorway", "trunk"):
            walk.append((L, w + (2 * W_TRACK if trk else 0) + 2 * (W_WALK if r < 3 else 2.4), br))
    elif base == "cycleway":
        track.append((L, min(num(t.get("width"), 2.4) or 2.4, 6), br))
    elif base == "pedestrian":
        cobble.append((L, num(t.get("width"), 8) or 8, br))
    elif base in ("footway", "path", "track", "bridleway", "steps"):
        if t.get("footway") == "crossing": continue
        w = num(t.get("width"), 2.0) or 2.0
        surf = t.get("surface", "")
        (walk if t.get("footway") == "sidewalk" or surf in ("paving_stones", "concrete", "asphalt", "sett") else gravel).append((L, min(w, 6), br))
    if br: bridges.append((L, (carr if base in RANK else track if base == "cycleway" else walk)[-1][1] if base in RANK or base == "cycleway" else 3.0, base))


def buf(items, extra=0.0, cap="round"):
    g = [L.buffer(w / 2 + extra, quad_segs=6, cap_style=cap, join_style="round") for L, w, *_ in items]
    return unary_union([p for p in g if p.intersects(NEARB)]).intersection(NEARB) if g else Polygon()


areas = defaultdict(list)
for k, near, r, h, t in F["areas"]:
    if not near: continue
    p = valid(r, h)
    if p is not None: areas[k].append((p, t))
U = lambda *ks: unary_union([p for k in ks for p, _ in areas.get(k, [])] or [Polygon()]).intersection(NEARB)

print("  unions")
C = buf(carr, cap="flat").union(unary_union([L.buffer(w / 2, quad_segs=6) for L, w, *_ in carr if w > 3])).intersection(NEARB)
C = C.buffer(1.6, quad_segs=3).buffer(-3.2, quad_segs=3).buffer(1.6, quad_segs=3).union(buf([c for c in carr if c[1] < 3.4])).simplify(0.06)  # rounded kerb corners
Tk = buf(track).difference(C).buffer(-0.15).buffer(0.15).simplify(0.06)
S = buf(walk).union(U("highway=footway"))
Pz = buf(cobble).union(U("highway=pedestrian", "place=square"))
Gv = buf(gravel)
grass = U("leisure=park", "leisure=garden", "leisure=golf_course", "leisure=dog_park", "landuse=grass", "landuse=forest", "landuse=cemetery",
          "landuse=meadow", "landuse=recreation_ground", "landuse=allotments", "landuse=village_green", "landuse=flowerbed", "natural=wood", "natural=scrub",
          "natural=grassland", "natural=heath", "natural=wetland")
sand = U("natural=beach", "natural=sand", "leisure=playground")
pitch = U("leisure=pitch")
bridgeU = unary_union([L.buffer(w / 2 + (2.6 if b in RANK else 0.4), cap_style="flat") for L, w, b in bridges] or [Polygon()]).intersection(NEARB)
deck = unary_union([bridgeU, U("man_made=bridge")])
dry = landN.union(deck).union(piers.intersection(NEARB)).buffer(0)

rest = dry
L_ = {}
for name, g in [("asphalt", C), ("track", Tk), ("cobble", Pz), ("walk", S), ("pitch", pitch), ("sand", sand), ("gravel", Gv), ("grass", grass), ("pier", piers), ("ground", dry)]:
    L_[name] = g.intersection(rest).buffer(0)
    rest = rest.difference(g).buffer(0)
    print("   ", name, round(L_[name].area / 1e4), "ha")

# ---------------------------------------------------------------- buildings
print("buildings")
parts = []
for pid, r, h, t in F["parts"]:
    p = valid(r, h)
    if p is not None and p.area > 0.5: parts.append((p, t, pid))
ptree = STRtree([p for p, _, _ in parts]) if parts else None

CSS = {"white": "#e9e5dc", "grey": "#9c9a96", "gray": "#9c9a96", "black": "#2c2c2e", "red": "#a8463a", "brown": "#7a4a35", "yellow": "#d9b04a", "beige": "#d8c8a8",
       "green": "#6e8f78", "blue": "#5f7f9e", "orange": "#c9753a", "silver": "#b9bcc0", "lightgrey": "#c4c2bd", "darkgrey": "#5d5c5b", "maroon": "#7a3730", "gold": "#c9a24a",
       "tan": "#c9aa80", "cream": "#e8dcc0", "darkred": "#7d2f28", "copper": "#6fa593", "teal": "#4f8a88", "pink": "#d9a5a0"}


def colour(v):
    if not v: return None
    v = str(v).strip().lower().replace(" ", "")
    v = CSS.get(v, v)
    if v.startswith("#") and len(v) == 4: v = "#" + "".join(c * 2 for c in v[1:])
    try: return tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) if v.startswith("#") and len(v) == 7 else None
    except ValueError: return None


hexs = lambda s: [colour(c) for c in s.split()]
PLASTER = hexs("#d8a24a #cf9a48 #dcb469 #c98a4a #b9654a #a9523f #c77f5c #e4d9c4 #ddd0b8 #e9e2d3 #cfc6b6 #b8b3a8 #a9aea6 #b7bfae #d9bfa0 #cfae8c #e0c9a4 #c2a58a")
RED = hexs("#8e4a37 #9a5240 #7f4233 #a05a44 #86473a #934c36 #a4614a")
YEL = hexs("#c4a673 #b99b6c #cdb183 #bfa27a #b08f62 #d0b98f")
MOD = hexs("#b9bcbd #8f9698 #d5d5d0 #6f7577 #a8a39a #c9c4ba #56595c #9fa9ae")
IND = hexs("#8f8a80 #a39c8e #7c7770 #6d5a50 #9a9a96")
NYH = hexs("#d9a13a #b8402f #3f6f94 #e3c15a #d97f3e #ece3d2 #8f3a34 #5d8a7a #d4b27a #c85a3c #f0e6c8 #496a8c")
RTILE = hexs("#a4513a #97482f #b05c42 #8e4632 #a85a3e")
SLATE = hexs("#45484d #3b3f45 #52545a #4b4a4c #35393f")
COPPER = hexs("#7fae9c #74a593 #8ab8a4")
FELT = hexs("#6b6a67 #7b7974 #5c5b5a #86837c")

centre = Point(*xz(12.5765, 55.6800))
NY = LineString([xz(12.5866, 55.6803), xz(12.5950, 55.6789)]).buffer(48)
SHED = {"garage", "garages", "shed", "carport", "hut", "kiosk", "service", "roof", "greenhouse", "container", "toilets", "bicycle_parking", "transformer_tower"}
INDS = {"industrial", "warehouse", "hangar", "retail", "supermarket", "depot", "manufacture", "sports_hall", "train_station", "transportation"}
CHUR = {"church", "cathedral", "chapel", "castle", "palace", "synagogue"}

raw, seen = [], set()
for bid, r, h, t in F["buildings"]:
    p = valid(r, h)
    if p is None or p.area < 4 or not NEARB.contains(p.centroid): continue
    if t.get("location") == "underground" or num(t.get("layer"), 0) < 0 and "levels" not in str(t): continue
    raw.append((p.simplify(0.12), t, bid, False))
# An outline whose parts are mapped is drawn by its parts (the OSM 3D rule), if they cover it.
keep = []
for p, t, bid, _ in raw:
    if ptree is not None:
        idx = ptree.query(p, predicate="intersects")
        if len(idx):
            cov = unary_union([parts[i][0] for i in idx]).intersection(p).area
            if cov > 0.7 * p.area: continue
    keep.append((p, t, bid, False))
for p, t, pid in parts:
    if NEARB.contains(p.centroid): keep.append((p.simplify(0.08), t, pid, True))
polysB = [k[0] for k in keep]
btree = STRtree(polysB)
print("  ", len(keep), "with", len(parts), "parts")

E_mid, E_n, E_len, E_b = [], [], [], []
rings_of = []
for bi, (p, *_ ) in enumerate(keep):
    p = orient(p, 1.0)
    rr = [np.asarray(p.exterior.coords)[:-1]] + [np.asarray(q.coords)[:-1] for q in p.interiors if Polygon(q).area > 6]
    rings_of.append(rr)
    for a in rr:
        b = np.roll(a, -1, 0); d = b - a; L = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)
        E_mid.append(np.stack([a, b], 1)); E_len.append(L); E_b.append(np.full(len(a), bi))
        E_n.append(np.stack([d[:, 1], -d[:, 0]], 1) / L[:, None])  # outward for a ccw ring
E_mid, E_n, E_len, E_b = map(np.concatenate, (E_mid, E_n, E_len, E_b))
hB = np.zeros(len(keep))


def at(f, off): return E_mid[:, 0] * (1 - f) + E_mid[:, 1] * f + E_n * off


def in_other(pts):
    q, b = btree.query(shapely.points(pts), predicate="within")
    m = np.zeros(len(pts), bool); m[q[b != E_b[q]]] = True
    return m


print("   edges", len(E_len))
party = (in_other(at(.2, .3)).astype(int) + in_other(at(.5, .3)) + in_other(at(.8, .3))) >= 2
street = np.zeros(len(E_len), bool); blocked = party.copy()
roadU = unary_union([C, Pz]); shapely.prepare(roadU)
for d in (1.5, 3.5, 6, 9, 13, 18):
    pt = at(.5, d)
    blocked |= in_other(pt)
    street |= ~blocked & shapely.contains_xy(roadU, pt[:, 0], pt[:, 1])
partyL = np.bincount(E_b, party * E_len, len(keep)); perim = np.bincount(E_b, E_len, len(keep))


def inset(rr, flags, d):
    out = []
    for a, fl in zip(rr, flags):
        n = len(a); b = np.roll(a, -1, 0); u = b - a; L = np.hypot(u[:, 0], u[:, 1])
        if (L < 1e-3).any(): return None
        u = u / L[:, None]; nin = np.stack([-u[:, 1], u[:, 0]], 1)
        w = np.where(fl & 1, 0.0, d)
        q = np.zeros_like(a)
        for i in range(n):
            j = i - 1
            cr = u[j, 0] * u[i, 1] - u[j, 1] * u[i, 0]
            if abs(cr) < 0.12:
                q[i] = a[i] + nin[i] * w[i] if w[i] == w[j] else a[i] + nin[i] * max(w[i], w[j])
                continue
            p1, p2 = a[i] + nin[j] * w[j], a[i] + nin[i] * w[i]
            s = ((p2 - p1)[0] * u[i, 1] - (p2 - p1)[1] * u[i, 0]) / cr
            q[i] = p1 + u[j] * s
        v = np.roll(q, -1, 0) - q
        if ((v * u).sum(1) < -0.02).any() or np.hypot(*(q - a).T).max() > d * 3.2 + 0.01: return None
        out.append(q)
    try: P2 = Polygon(out[0], out[1:])
    except Exception: return None
    return out if P2.is_valid and P2.area > 0.3 else None


B = []
eoff = 0
hsrc = Counter()
R = shapely.maximum_inscribed_circle(np.array(polysB, object), 0.4)
Rin = shapely.length(R)
for bi, (p, t, bid, ispart) in enumerate(keep):
    rr = rings_of[bi]; ne = sum(len(a) for a in rr)
    fl = (party[eoff:eoff + ne] * 1 | street[eoff:eoff + ne] * 2).astype(np.uint8)
    fls, o = [], 0
    for a in rr: fls.append(fl[o:o + len(a)]); o += len(a)
    eoff += ne
    rs = random.Random(int(bid) * 31 + bi % 7)
    area = p.area; kind = (t.get("building:part") if ispart else t.get("building")) or "yes"
    dist = p.centroid.distance(centre); pf = partyL[bi] / perim[bi]
    h, src = num(t.get("height")), "height"
    lv = num(t.get("building:levels")); rlv = num(t.get("roof:levels"), 0) or 0
    if not h and lv: h, src = lv * 3.1 + 0.8, "levels"
    pitched_total = h is not None and src == "height"
    if not h:
        src = "guess"
        if kind in SHED or area < 28: h = 2.8
        elif kind in ("house", "detached", "semidetached_house", "terrace", "bungalow", "allotment_house", "cabin"): h = 3.2 if area < 60 else 6.0
        elif kind in CHUR: h = 14
        elif kind in INDS: h = 8
        elif pf > 0.12 and area > 70 or area > 260: h = rs.choice([12.6, 13.2, 15.4, 16.2]) if dist < 900 else rs.choice([15.5, 16.4, 17.2, 17.8])
        else: h = 6.4 if area > 90 else 3.4
        if ispart: h = 12
    hsrc[src] += 1
    mn = num(t.get("min_height")) or (num(t.get("building:min_level"), 0) or 0) * 3.1
    # style
    if kind in SHED or area < 28 and not ispart: style = 4
    elif kind in CHUR or ispart and dist < 2500 and h > 24: style = 5
    elif kind in INDS: style = 4 if area > 900 and kind != "train_station" else 3
    elif kind in ("house", "detached", "semidetached_house", "terrace", "bungalow", "allotment_house", "cabin", "houseboat"): style = 6
    elif h > 26 or (area > 1500 and pf < 0.05) or num(str(t.get("start_date", "0"))[:4], 0) > 1965 or kind in ("office", "commercial", "university", "hospital", "hotel", "school") and pf < .1: style = 3
    else:
        q = rs.random()
        style = (0 if q < .74 else 2 if q < .84 else 1) if dist < 1050 else (1 if q < .5 else 2 if q < .78 else 0)
    ny = NY.contains(p.centroid) and style in (0, 1, 2)
    if ny: style = 0
    pal = [PLASTER, RED, YEL, MOD, IND, RED if rs.random() < .6 else YEL, RED + YEL + PLASTER][style]
    col = colour(t.get("building:colour") or t.get("building:facade:colour")) or (NYH if ny else pal)[rs.randrange(len(NYH if ny else pal))]
    # roof
    rsf = t.get("roof:shape"); rcol = colour(t.get("roof:colour")); rmat = str(t.get("roof:material", ""))
    typ, ins, rh = 0, None, 0.0
    if rsf in ("dome", "onion", "cone", "round") and ispart or rsf in ("dome", "onion"): typ = 5
    elif rsf in ("pyramidal", "spire") or rsf == "cone": typ = 6
    if typ in (5, 6):
        rh = num(t.get("roof:height")) or Rin[bi] * (1.0 if typ == 5 else 1.6)
        if rsf == "cone": typ = 6
        h = max(h - rh, mn + 0.2) if src == "height" else h
        rc = rcol or COPPER[rs.randrange(3)]
    else:
        flat = rsf == "flat" or style in (3, 4) and not rsf or h < 4 and style != 6 or ispart and not rsf
        if not flat:
            r_ = Rin[bi]
            want = min(r_ * 0.94, 5.6 if style != 5 else 9)
            for k in (1, .8, .6, .42):
                if want * k < 0.9: break
                ins = inset(rr, fls, want * k)
                if ins is not None: want *= k; break
            if ins is not None:
                typ = 1 if (style in (1, 6) or rs.random() < .52) and style != 5 else 2
                rh = num(t.get("roof:height")) or min(want * (1.0 if want > r_ * .85 else 1.35), 5.2 if style != 5 else 12)
                if rh > h: rh = h * .5
                if src == "height" and pitched_total: h = max(h - rh * .75, 2.4)
        rc = rcol or (RTILE if typ == 1 else SLATE if typ == 2 else FELT)[rs.randrange(4)]
        if "copper" in rmat or style == 5 and not rcol and typ == 2 and dist < 1500: rc = COPPER[rs.randrange(3)]
    c = p.centroid
    B.append(dict(x=c.x, z=c.y, h=h, mn=mn, rh=rh, style=style, typ=typ, col=col, rc=rc, seed=rs.randrange(65536), rr=rr, ins=ins, fl=fls,
                  p=p, shop=1 if dist < 1500 or rs.random() < .25 else 0))
print("  heights from", dict(hsrc), "styles", Counter(b["style"] for b in B), "roofs", Counter(b["typ"] for b in B))

# ---------------------------------------------------------------- points
print("points")
bu = unary_union(polysB)
shapely.prepare(bu); hard = unary_union([C, Tk]); shapely.prepare(hard); shapely.prepare(dry)
trees = []
for kind, q, t in F["points"]:
    if kind != "tree" or not NEARB.contains(Point(q)): continue
    trees.append((q[0], q[1], num(t.get("height"), 0) or rnd.uniform(8, 14), 1 if t.get("leaf_type") == "needleleaved" else 0))
for wid, kind, line, t in F["ways"]:
    if kind == "tree_row":
        L = LineString(line)
        for k in range(int(L.length // 9) + 1):
            q = L.interpolate(k * 9.0); trees.append((q.x, q.y, rnd.uniform(9, 14), 0))
tt = STRtree(shapely.points(np.array([(a, b) for a, b, *_ in trees])))
wild = [(p, 85) for k in ("natural=wood", "landuse=forest") for p, _ in areas[k]] + [(p, 420) for k in ("leisure=park", "landuse=cemetery") for p, _ in areas[k]] + [(p, 60) for p, _ in areas["natural=scrub"]]
nw = 0
for p, per in wild:
    p = p.intersection(NEARB)
    if p.is_empty: continue
    x0, z0, x1, z1 = p.bounds; shapely.prepare(p)
    n = int(p.area / per * ((x1 - x0) * (z1 - z0)) / max(p.area, 1))
    if n == 0: continue
    q = np.random.default_rng(int(p.area)).uniform([x0, z0], [x1, z1], (min(n, 60000), 2))
    ok = shapely.contains_xy(p, q[:, 0], q[:, 1]) & ~shapely.contains_xy(bu, q[:, 0], q[:, 1]) & ~shapely.contains_xy(water, q[:, 0], q[:, 1])
    q = q[ok]
    if len(q) == 0: continue
    near = np.unique(tt.query(shapely.points(q), predicate="dwithin", distance=6.0)[0])
    m = np.ones(len(q), bool); m[near] = False
    gm = shapely.contains_xy(L_["gravel"], q[:, 0], q[:, 1]) | shapely.contains_xy(hard, q[:, 0], q[:, 1]) | shapely.contains_xy(pitch, q[:, 0], q[:, 1])
    q = q[m & ~gm]; nw += len(q)
    trees += [(a, b, rnd.uniform(9, 16) if per > 60 else rnd.uniform(3, 6), 0) for a, b in q]
arr = np.array([(a, b) for a, b, *_ in trees])
ok = ~shapely.contains_xy(bu, arr[:, 0], arr[:, 1]) & ~shapely.contains_xy(C, arr[:, 0], arr[:, 1]) & shapely.contains_xy(dry, arr[:, 0], arr[:, 1])
trees = [t for t, o in zip(trees, ok) if o]
print("   trees", len(trees), "of which scattered in parks", nw)

print("markings and lamps")
junction = STRtree(shapely.points(np.array([k for k, v in nodeuse.items() if v >= 3])))
lamps = [(q[0], q[1], 0.0) for kind, q, t in F["points"] if kind == "street_lamp" and NEARB.contains(Point(q))]
lamp_t = STRtree(shapely.points(np.array([l[:2] for l in lamps] or [(1e9, 1e9)])))
marks = []  # x, z, half length, half width, angle
shapely.prepare(C)
for L, r, w, t in road_lines:
    if not L.intersects(NEARB) or r > 3: continue
    ang = lambda s: (lambda a, b: math.atan2(b.y - a.y, b.x - a.x))(L.interpolate(max(0, s - .5)), L.interpolate(min(L.length, s + .5)))
    n = int(L.length // 27)  # Copenhagen hangs its lights on wires over the street, about every 27 m
    for k in range(n):
        s_ = (k + .5) * L.length / n; q = L.interpolate(s_)
        if NEARB.contains(q) and not len(lamp_t.query(q, predicate="dwithin", distance=17)): lamps.append((q.x, q.y, ang(s_)))
    lanes = int(num(t.get("lanes"), 2) or 2); two = t.get("oneway") != "yes"
    if r <= 2 and w >= 6:
        s_ = 3.0
        while s_ < L.length - 3:
            q = L.interpolate(s_)
            if NEARB.contains(q) and not len(junction.query(q, predicate="dwithin", distance=10)):
                a_ = ang(s_)
                for o in ([0] if two and lanes < 3 else [(-w / 2 + w * i / lanes) for i in range(1, lanes)]):
                    marks.append((q.x - math.sin(a_) * o, q.y + math.cos(a_) * o, 1.5, .06, a_))
            s_ += 7.5
rt = STRtree([L for L, *_ in road_lines])
for kind, q, t in F["points"]:
    if kind != "crossing" or t.get("crossing") == "unmarked" or not NEARB.contains(Point(q)): continue
    pt, best = Point(q), None
    for i in rt.query(pt, predicate="dwithin", distance=1.0):
        L, r, w, _ = road_lines[i]
        if r <= 3 and (best is None or r < best[1]): best = (L, r, w)
    if not best: continue
    L, r, w = best; s_ = L.project(pt); a0, a1 = L.interpolate(max(0, s_ - 2)), L.interpolate(min(L.length, s_ + 2)); a_ = math.atan2(a1.y - a0.y, a1.x - a0.x)
    k = -w / 2 + .5
    while k < w / 2 - .2:
        x_, z_ = q[0] - math.sin(a_) * k, q[1] + math.cos(a_) * k
        if shapely.contains_xy(C, x_, z_): marks.append((x_, z_, 1.6, .25, a_))
        k += 1.0
print("   lamps", len(lamps), "marks", len(marks))

# ---------------------------------------------------------------- oriented lines between surfaces
def edges(g):
    """Boundary segments with the outside on a fixed side: exterior ccw, holes cw."""
    out = []
    for p in polys(g):
        p = orient(p, 1.0)
        for r in [p.exterior, *p.interiors]:
            a = np.asarray(r.coords); out.append(np.concatenate([a[:-1], a[1:]], 1))
    e = np.concatenate(out) if out else np.zeros((0, 4))
    return e[np.hypot(e[:, 2] - e[:, 0], e[:, 3] - e[:, 1]) > .02]


def mids(e, off=0.0):
    d = e[:, 2:4] - e[:, :2]; L = np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]
    return (e[:, :2] + e[:, 2:4]) / 2 + np.stack([d[:, 1], -d[:, 0]], 1) / L * off


print("kerbs and quays")
walkable = unary_union([L_[k] for k in ("walk", "cobble", "ground", "grass", "gravel", "pier", "sand", "pitch")])
for g in (walkable, L_["track"], waterN): shapely.prepare(g)
isin = lambda g, m: shapely.contains_xy(g, m[:, 0], m[:, 1])
ec = edges(L_["asphalt"]); m = mids(ec, .12)
k1, k2 = isin(walkable, m), isin(L_["track"], m)
et = edges(L_["track"]); k3 = isin(walkable, mids(et, .12))
kerb = np.concatenate([np.c_[ec[k1], np.zeros(k1.sum()), np.full(k1.sum(), Y_WALK)], np.c_[ec[k2], np.zeros(k2.sum()), np.full(k2.sum(), Y_TRACK)],
                       np.c_[et[k3], np.full(k3.sum(), Y_TRACK), np.full(k3.sum(), Y_WALK)]])
ed = edges(dry); md = mids(ed, .15)
wet = isin(waterN, md) & ~shapely.contains_xy(NEARB.boundary.buffer(1), md[:, 0], md[:, 1])
ed = ed[wet]
onb = isin(deck, mids(ed, -.3)) & ~isin(landN, mids(ed, -.3))
quay, rail = ed[~onb], ed[onb]
print("   kerb", len(kerb), "quay", len(quay), "rail", len(rail))

# ---------------------------------------------------------------- tiles
print("tiles")
nx0, nz0, nx1, nz1 = NEARB.bounds
I0, I1, J0, J1 = math.floor(nx0 / T), math.floor(nx1 / T), math.floor(nz0 / T), math.floor(nz1 / T)
key = lambda x, z: (math.floor(x / T), math.floor(z / T))


def group(items, xf=0, zf=1):
    d = defaultdict(list)
    for it in items: d[key(it[xf], it[zf])].append(it)
    return d


gB = defaultdict(list)
for b in B: gB[key(b["x"], b["z"])].append(b)
gT, gL, gM = group(trees), group(lamps), group(marks)
def gedge(e):
    d = defaultdict(list); m = mids(e) if len(e) else []
    for r, q in zip(e, m): d[key(*q)].append(r)
    return d
gK, gQ, gA = gedge(kerb), gedge(quay), gedge(rail)
YL = {"asphalt": 0, "track": 7}
total = 0; index = []
import cv2
for i in range(I0, I1 + 1):
    for j in range(J0, J1 + 1):
        ox, oz = (i + .5) * T, (j + .5) * T
        cell = box(i * T, j * T, (i + 1) * T, (j + 1) * T)
        A = {}
        cm = lambda a: np.round(np.asarray(a, float)).clip(-32767, 32767).astype(np.int16)
        occ = np.full((320, 320), 255, np.uint8)
        for li, name in enumerate(LAYERS):
            g = shapely.clip_by_rect(L_[name], *cell.bounds)
            ps = [p for p in polys(g if g.is_valid else shapely.make_valid(g)) if p.area > .02]
            v, ix = tri(ps, ox, oz)
            A[f"p{li}"], A[f"i{li}"] = v, ix
            for p in ps:
                rings = [np.round((np.asarray(r.coords) - [i * T, j * T]) * 16).astype(np.int32) for r in [p.exterior, *p.interiors]]
                cv2.fillPoly(occ, rings, int(li), shift=4)
        bs = gB.get((i, j), [])
        A["_occ"] = occ
        K = np.array(gK.get((i, j), [])).reshape(-1, 6)
        A["kerb"] = cm((K[:, :4] - [ox, oz, ox, oz]) * 100).reshape(-1); A["kerbh"] = K[:, 4:].astype(np.uint8).reshape(-1)
        for nm, G in (("quay", gQ), ("rail", gA)):
            q = np.array(G.get((i, j), [])).reshape(-1, 4); A[nm] = cm((q - [ox, oz, ox, oz]) * 100).reshape(-1)
        t_ = np.array(gT.get((i, j), [])).reshape(-1, 4)
        A["tree"] = cm(np.c_[(t_[:, :2] - [ox, oz]) * 100, t_[:, 2] * 100, t_[:, 3]]).reshape(-1)
        q = np.array(gL.get((i, j), [])).reshape(-1, 3); A["lamp"] = cm((q[:, :2] - [ox, oz]) * 100).reshape(-1)
        M = np.array(gM.get((i, j), [])).reshape(-1, 5); A["mark"] = cm(np.c_[(M[:, :2] - [ox, oz]) * 100, M[:, 2:4] * 100, M[:, 4] * 5000]).reshape(-1)
        if bs:
            A["bh"] = np.array([[b["h"] * 10, b["mn"] * 10, b["rh"] * 10] for b in bs]).round().astype(np.uint16).reshape(-1)
            A["bs"] = np.array([[b["style"], b["typ"], b["shop"], *b["col"], *b["rc"], len(b["rr"]), 1 if b["ins"] is not None else 0] for b in bs], np.uint8).reshape(-1)
            A["bseed"] = np.array([b["seed"] for b in bs], np.uint16)
            A["brn"] = np.array([len(a) for b in bs for a in b["rr"]], np.uint16)
            A["bp"] = cm((np.concatenate([a for b in bs for a in b["rr"]]) - [ox, oz]) * 100).reshape(-1)
            A["bf"] = np.concatenate([f for b in bs for f in b["fl"]]).astype(np.uint8)
            insl = [a for b in bs if b["ins"] is not None for a in b["ins"]]
            if insl: A["bi"] = cm((np.concatenate(insl) - [ox, oz]) * 100).reshape(-1)
        index.append((i, j, A))
# Footprints into the walkability grids: a building may cross tile edges.
grid = {(i, j): A["_occ"] for i, j, A in index}
for b in B:
    if b["mn"] > 2.5: continue
    x0, z0, x1, z1 = b["p"].bounds
    for ti in range(math.floor(x0 / T), math.floor(x1 / T) + 1):
        for tj in range(math.floor(z0 / T), math.floor(z1 / T) + 1):
            g = grid.get((ti, tj))
            if g is not None:
                cv2.fillPoly(g, [np.round((a - [ti * T, tj * T]) * 16 - 8).astype(np.int32) for a in b["rr"]], 100, shift=4)
present = []
for i, j, A in index:
    A["occ"] = A.pop("_occ").reshape(-1)
    n = pack(f"{OUT}/t/{i}_{j}.bin.gz", A, {"i": i, "j": j}); total += n; present.append([i, j])
print("   tiles", len(present), "MB", round(total / 1e6, 1), "mean kB", round(total / len(present) / 1e3))

# ---------------------------------------------------------------- how much sky each spot sees
# Sky view factor on a 2 m grid: in 16 directions, the highest roofline within 70 m. It darkens
# courtyards and narrow streets the way a real overcast sky does, and costs one texture.
print("sky view")
PX = 2.0
W_, H_ = int((nx1 - nx0) / PX), int((nz1 - nz0) / PX)
hm = np.zeros((H_, W_), np.float32)
for b in sorted(B, key=lambda b: b["h"]):
    if b["mn"] > 4: continue
    cv2.fillPoly(hm, [np.round((a - [nx0, nz0]) / PX * 16 - 8).astype(np.int32) for a in b["rr"]], float(b["h"] + b["rh"] * .5), shift=4)
acc = np.zeros_like(hm)
for k in range(16):
    t_ = 2 * math.pi * k / 16; best = np.zeros_like(hm)
    for d in (2, 4, 6, 9, 13, 18, 25, 34, 48, 70):
        M_ = np.float32([[1, 0, -math.cos(t_) * d / PX], [0, 1, -math.sin(t_) * d / PX]])
        np.maximum(best, cv2.warpAffine(hm, M_, (W_, H_)) / d, out=best)
    acc += 1 / (1 + best * best)  # cos^2 of the horizon angle
sky = cv2.GaussianBlur(acc / 16, (0, 0), 0.8)
# Under a roof the grid takes its value from the street beside it, so walls meet the ground evenly.
inside_ = (hm > 0).astype(np.uint8)
sky[inside_ > 0] = 0
w_ = cv2.blur((1 - inside_).astype(np.float32), (7, 7)); f_ = cv2.blur(sky, (7, 7)) / np.maximum(w_, 1e-3)
sky = np.where((inside_ > 0) & (w_ > .01), f_, np.where(inside_ > 0, .5, sky))
cv2.imwrite(f"{OUT}/sky.png", (sky * 255).clip(0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 9])
print("   ", W_, H_, round(os.path.getsize(f"{OUT}/sky.png") / 1e6, 2), "MB")

# Where lamplight falls: E = h^3 / (h^2 + d^2)^1.5 under each lamp, 1 straight below it, stopped by walls.
lm = np.zeros((H_, W_), np.float32); yy, xx = np.mgrid[-12:13, -12:13] * PX
kern = np.where(np.hypot(xx, yy) < 24, 6.5 ** 3 / (6.5 ** 2 + xx ** 2 + yy ** 2) ** 1.5, 0).astype(np.float32)
for x, z, _ in lamps:
    c_, r_ = int((x - nx0) / PX), int((z - nz0) / PX)
    if 13 < c_ < W_ - 13 and 13 < r_ < H_ - 13:
        open_ = (hm[r_ - 12:r_ + 13, c_ - 12:c_ + 13] < 4).astype(np.float32)
        lm[r_ - 12:r_ + 13, c_ - 12:c_ + 13] += kern * cv2.dilate(cv2.erode(open_, None), None, iterations=2)
cv2.imwrite(f"{OUT}/lamps.png", (np.clip(cv2.GaussianBlur(lm, (0, 0), .6) / 1.4, 0, 1) * 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 9])
print("   lamps.png", round(os.path.getsize(f"{OUT}/lamps.png") / 1e6, 2), "MB")

# ---------------------------------------------------------------- the whole city, for the opening view and the horizon
print("city")
far = []


def obb(ring):
    a = np.asarray(ring); hull = shapely.minimum_rotated_rectangle(Polygon(a))
    if hull.geom_type != "Polygon": return None
    q = np.asarray(hull.exterior.coords); e1, e2 = q[1] - q[0], q[2] - q[1]
    c = q[:4].mean(0)
    return c[0], c[1], np.hypot(*e1), np.hypot(*e2), math.atan2(e1[1], e1[0]) % math.pi


for b in B:
    if b["mn"] > 3 or b["p"].area < 25: continue
    o = obb(b["rr"][0])
    if o:
        fill = min(1, b["p"].area / max(o[2] * o[3], 1)); k = math.sqrt(fill)
        far.append((*o[:2], o[2] * k, o[3] * k, o[4], b["h"] + b["rh"] * .6, *b["rc"], *key(b["x"], b["z"])))
nn = len(far)
for hh, r in json.load(open("public/data/cph-buildings-slim.json")):
    r = [xz(*q) for q in r]
    if len(r) < 4 or NEARB.contains(Point(np.mean(r, 0))): continue
    ar = abs(Polygon(r).area)
    if ar < 60: continue
    o = obb(r)
    if not o: continue
    k = math.sqrt(min(1, ar / max(o[2] * o[3], 1)))
    rc = (RTILE if ar < 400 and rnd.random() < .55 else FELT + SLATE[:2])[rnd.randrange(4)]
    far.append((*o[:2], o[2] * k, o[3] * k, o[4], hh, *rc, 999, 999))
far.sort(key=lambda f: (f[9], f[10]))
fa = np.array(far, float)
C_ = {"fx": np.round(fa[:, :2] * 2).clip(-32767, 32767).astype(np.int16).reshape(-1), "fd": np.round(fa[:, 2:4] * 10).clip(5, 65535).astype(np.uint16).reshape(-1),
      "fa": np.c_[np.round(fa[:, 4] / math.pi * 255), np.round(fa[:, 5] * 2).clip(1, 255), fa[:, 6:9]].astype(np.uint8).reshape(-1)}
runs = []
for f in far:
    k = (int(f[9]), int(f[10]))
    if runs and runs[-1][0] == k: runs[-1][1] += 1
    else: runs.append([k, 1])
C_["fr"] = np.array([[*k, n & 65535, n >> 16] for k, n in runs], np.int32).reshape(-1)
landW = WIDEB.difference(water)
gsets = [valid(r, h) for k, near, r, h, t in F["areas"] if k in ("leisure=park", "leisure=golf_course", "landuse=forest", "landuse=cemetery", "natural=wood", "natural=heath", "natural=grassland",
         "landuse=meadow", "leisure=nature_reserve", "landuse=allotments", "landuse=recreation_ground")]
greenW = unary_union([g for g in gsets if g is not None and g.area > 1500]).intersection(landW)
farmW = unary_union([g for g in (valid(r, h) for k, near, r, h, t in F["areas"] if k == "landuse=farmland") if g is not None]).intersection(landW).difference(greenW)
rw = [LineString(l).buffer((CLASS_W[RANK[k.replace('_link', '')]] / 2 + 2.5), cap_style="flat", join_style="bevel", quad_segs=1) for w, k, l, t in F["ways"]
      if k.replace("_link", "") in RANK and RANK[k.replace("_link", "")] <= 3 and t.get("tunnel") != "yes" and len(l) > 1]
roadW = unary_union(rw).simplify(.8).intersection(WIDEB)
bigwater = [p for p in polys(water) if p.area > 900]
landW = WIDEB.difference(unary_union(bigwater).simplify(1.2))
for nm, g in (("land", landW), ("green", greenW.simplify(4)), ("farm", farmW.simplify(8)), ("road", roadW)):
    v, ix = tri([p for p in polys(g) if p.area > 60], 0, 0, 2.0)
    C_[nm + "p"], C_[nm + "i"] = v, ix
    print("   ", nm, len(v) // 2, "verts")
cs = edges(unary_union(bigwater).simplify(1.2)); mm = mids(cs)
cs = cs[~shapely.contains_xy(WIDEB.boundary.buffer(3), mm[:, 0], mm[:, 1])]
C_["shore"] = np.round(cs * 2).clip(-32767, 32767).astype(np.int16).reshape(-1)

sz = pack(f"{OUT}/city.bin.gz", C_, {"tiles": present, "bounds": [round(v) for v in NEARB.bounds], "near": nn, "sky": [round(nx0, 2), round(nz0, 2), W_ * PX, H_ * PX], "heights": dict(hsrc)})
print("   city MB", round(sz / 1e6, 2), "boxes", len(far))
