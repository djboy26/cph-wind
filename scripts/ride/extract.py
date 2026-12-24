#!/usr/bin/env python3
"""Ride mode, step 1: pull what the 3D city needs out of an OpenStreetMap extract.

    python scripts/ride/extract.py Copenhagen.osm.pbf data/raw/ride.pickle

The extract is BBBike's Copenhagen file
(https://download.bbbike.org/osm/bbbike/Copenhagen/Copenhagen.osm.pbf, about 33 MB).
Everything is projected to the ride plane in metres: x east, z south (src/ride/geo.ts).
Needs: pip install osmium shapely numpy
"""
import math, pickle, sys
import osmium

LON0, LAT0 = 12.575, 55.679
MLAT = 111320.0
MLON = MLAT * math.cos(math.radians(LAT0))
# Detail area (lon/lat), and the wider area the opening view looks over.
NEAR = (12.505, 55.643, 12.645, 55.722)
WIDE = (12.34, 55.54, 12.80, 55.82)


def xz(lon, lat):
    return ((lon - LON0) * MLON, -(lat - LAT0) * MLAT)


def inside(b, lon, lat):
    return b[0] <= lon <= b[2] and b[1] <= lat <= b[3]


def main(src, out):
    F = {k: [] for k in ("buildings", "parts", "areas", "ways", "coast", "points", "far")}
    fp = osmium.FileProcessor(src).with_locations().with_areas()
    for o in fp:
        t = o.tags
        if o.is_node():
            if len(t) == 0 or not inside(NEAR, o.location.lon, o.location.lat):
                continue
            kind = None
            if t.get("natural") == "tree": kind = "tree"
            elif t.get("highway") in ("street_lamp", "crossing", "traffic_signals"): kind = t.get("highway")
            elif t.get("man_made") in ("flagpole", "chimney", "tower", "mast", "crane"): kind = t.get("man_made")
            elif t.get("amenity") in ("bicycle_parking", "bench", "fountain"): kind = t.get("amenity")
            elif t.get("historic") in ("monument", "memorial"): kind = "monument"
            if kind:
                F["points"].append((kind, xz(o.location.lon, o.location.lat), dict((k.k, k.v) for k in t)))
        elif o.is_way():
            hw, rw = t.get("highway"), t.get("railway")
            coast = t.get("natural") == "coastline"
            row = t.get("natural") == "tree_row"
            if not (hw or rw or coast or row):
                continue
            try:
                pts = [(n.lon, n.lat) for n in o.nodes]
            except osmium.InvalidLocationError:
                continue
            if len(pts) < 2: continue
            tags = dict((k.k, k.v) for k in t)
            line = [xz(*p) for p in pts]
            if coast:
                F["coast"].append(line); continue
            near = any(inside(NEAR, *p) for p in pts)
            if row:
                if near: F["ways"].append((o.id, "tree_row", line, tags))
            elif near or (hw in ("motorway", "trunk", "primary", "secondary") and any(inside(WIDE, *p) for p in pts)):
                F["ways"].append((o.id, hw or "rail_" + rw, line, tags))
        elif o.is_area():
            b, part = t.get("building"), t.get("building:part")
            kind = None
            if b and b != "no": kind = "building"
            elif part and part != "no": kind = "part"
            else:
                for k in ("natural", "waterway", "leisure", "landuse", "man_made", "place", "highway", "amenity"):
                    v = t.get(k)
                    if v and v in KINDS[k]: kind = f"{k}={v}"; break
            if not kind: continue
            polys = []
            for outer in o.outer_rings():
                ring = [(n.lon, n.lat) for n in outer]
                holes = [[xz(n.lon, n.lat) for n in inner] for inner in o.inner_rings(outer)]
                polys.append((ring, holes))
            near = any(inside(NEAR, *r[0]) or inside(NEAR, *r[len(r) // 2]) for r, _ in polys)
            tags = dict((k.k, k.v) for k in t)
            for ring, holes in polys:
                rec = (o.orig_id(), [xz(*p) for p in ring], holes, tags)
                if kind == "building":
                    if near: F["buildings"].append(rec)
                    else: F["far"].append(rec[1:3] + (tags,))
                elif kind == "part":
                    if near: F["parts"].append(rec)
                else:
                    F["areas"].append((kind, near) + rec[1:])
    for k, v in F.items(): print(f"{k:10s} {len(v)}")
    with open(out, "wb") as f: pickle.dump(F, f, protocol=5)


KINDS = {
    "natural": {"water", "beach", "sand", "wood", "scrub", "grassland", "heath", "wetland"},
    "waterway": {"dock", "riverbank"},
    "leisure": {"park", "garden", "pitch", "playground", "golf_course", "dog_park", "nature_reserve"},
    "landuse": {"grass", "forest", "cemetery", "meadow", "recreation_ground", "allotments", "village_green", "flowerbed", "farmland"},
    "man_made": {"pier", "breakwater", "bridge", "quay"},
    "place": {"square"},
    "highway": {"pedestrian", "footway"},
    "amenity": {"parking"},
}

if __name__ == "__main__":
    main(*sys.argv[1:3])
