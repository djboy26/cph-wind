#!/usr/bin/env python3
"""Every address, street and named place on the map, so that search needs nobody else's server.

    python scripts/ride/places.py Copenhagen.osm.pbf public/data/app

The extract is the one extract.py reads. Writes
  find.bin.gz     streets and places: names (in the header), kind, weight, where, postcode
  numbers.bin.gz  every house number: street by street, odd side then even side, each a small step from the last
Positions are metres on the ride plane (src/ride/geo.ts). Read by src/api/find.ts.
Needs: pip install osmium numpy
"""
import collections, json, math, os, re, sys
import numpy as np
import osmium

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from packs import pack

LON0, LAT0 = 12.575, 55.679
MLAT = 111320.0
MLON = MLAT * math.cos(math.radians(LAT0))
AREA = (12.385, 55.584, 12.745, 55.782)  # src/app/places.ts, AREA

# What a place is, by its tags, and how likely it is to be where somebody is going. First match wins.
STREET, STATION, AREA_K, SIGHT, SPOT, SHOP = range(6)
KINDS = [
    (SIGHT, 88, lambda t: t.get("aeroway") in ("aerodrome", "terminal")),
    (STATION, 88, lambda t: t.get("railway") in ("station", "halt") or t.get("public_transport") == "station" and t.get("bus") != "yes"),
    (AREA_K, 86, lambda t: t.get("place") in ("city", "town", "suburb", "quarter", "village", "island")),
    (AREA_K, 78, lambda t: t.get("place") in ("neighbourhood", "hamlet", "archipelago")),
    (SIGHT, 80, lambda t: t.get("tourism") in ("attraction", "museum", "zoo", "aquarium", "theme_park") or t.get("natural") == "beach" or t.get("leisure") in ("stadium", "beach_resort", "bathing_place", "swimming_area")),
    (SIGHT, 76, lambda t: t.get("amenity") in ("hospital", "university", "library", "theatre", "townhall", "concert_hall", "marketplace", "ferry_terminal") or t.get("leisure") in ("park", "nature_reserve", "marina") or t.get("place") == "square" or t.get("historic") in ("castle", "fort", "monument") or t.get("man_made") == "bridge"),
    (SPOT, 62, lambda t: t.get("amenity") in ("school", "college", "cinema", "arts_centre", "community_centre", "events_venue", "conference_centre", "place_of_worship", "clinic", "police", "fire_station", "courthouse", "music_venue", "exhibition_centre") or t.get("leisure") in ("sports_centre", "sports_hall", "swimming_pool", "ice_rink", "garden", "water_park", "golf_course") or t.get("tourism") in ("hotel", "hostel", "gallery", "viewpoint", "camp_site", "guest_house") or t.get("shop") in ("mall", "department_store")),
    (SPOT, 50, lambda t: t.get("place") in ("allotments", "islet", "locality") or t.get("landuse") in ("cemetery", "industrial", "commercial") or t.get("office") in ("diplomatic", "government") or t.get("amenity") in ("kindergarten", "childcare", "social_facility", "post_office", "doctors", "dentist", "pharmacy", "bank", "nightclub") or t.get("leisure") in ("fitness_centre", "sauna", "escape_game") or "healthcare" in t),
    (SHOP, 42, lambda t: t.get("amenity") in ("restaurant", "cafe", "bar", "pub", "biergarten", "ice_cream", "food_court") or t.get("shop") in ("supermarket", "bicycle", "books", "bakery", "doityourself", "furniture", "electronics", "garden_centre", "wine")),
    (SHOP, 32, lambda t: "shop" in t or t.get("amenity") in ("fast_food", "fuel") or "craft" in t or "office" in t),
    (SPOT, 34, lambda t: "building" in t or "historic" in t),
]


def main(src, out):
    addr, found, ways = collections.defaultdict(list), [], collections.defaultdict(list)
    xz = lambda lon, lat: ((lon - LON0) * MLON, -(lat - LAT0) * MLAT)
    inside = lambda lon, lat: AREA[0] < lon < AREA[2] and AREA[1] < lat < AREA[3]
    for o in osmium.FileProcessor(src).with_locations().with_areas():
        t = o.tags
        if len(t) == 0: continue
        size = 0
        if o.is_node(): lon, lat = o.location.lon, o.location.lat
        elif o.is_area():
            ring = [(n.lon, n.lat) for r in o.outer_rings() for n in r]
            if not ring: continue
            xs, ys = [q[0] for q in ring], [q[1] for q in ring]
            lon, lat, size = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (max(xs) - min(xs)) * MLON * (max(ys) - min(ys)) * MLAT
        elif o.is_way():
            if "highway" in t and ("name" in t or "bridge:name" in t):
                for n in o.nodes:
                    if n.location.valid() and inside(n.location.lon, n.location.lat): ways[t.get("bridge:name") or t["name"]].append(xz(n.location.lon, n.location.lat))
            continue
        else: continue
        if not inside(lon, lat): continue
        x, z = xz(lon, lat)
        m = re.match(r"^(\d{1,3})([A-Za-z]?)$", t.get("addr:housenumber", "").replace(" ", ""))
        if m and "addr:street" in t and t.get("addr:postcode"): addr[(t["addr:street"], t["addr:postcode"] + " " + t.get("addr:city", ""))].append((int(m[1]), m[2].upper(), x, z))
        if "name" not in t or len(t["name"]) > 70: continue
        tags = {q.k: q.v for q in t}
        for kind, w, ok in KINDS:
            if ok(tags):
                found.append(dict(name=t["name"].strip(), kind=kind, w=w + (6 if "wikidata" in tags else 0) + min(4, size / 4e4), x=x, z=z, also=[tags[k] for k in ("short_name", "alt_name", "name:da", "official_name") if w >= 50 and tags.get(k, t["name"]) != t["name"] and len(tags[k]) < 50])); break

    post = sorted({p for _, p in addr}); at = {p: i for i, p in enumerate(post)}

    # Streets, with the houses along them: odd side, then even side.
    streets = []
    for (name, p), hs in sorted(addr.items()):
        hs = sorted(set((n % 2 == 0, n, c, round(x), round(z)) for n, c, x, z in hs)); seen, keep = set(), []
        for h in hs:
            if h[:3] not in seen: seen.add(h[:3]); keep.append(h)
        mx, mz = np.median([h[3] for h in keep]), np.median([h[4] for h in keep]); mid = min(keep, key=lambda h: (h[3] - mx) ** 2 + (h[4] - mz) ** 2)
        streets.append(dict(name=name, kind=STREET, w=56 + 5 * math.log10(len(keep)), x=mid[3], z=mid[4], p=at[p], houses=keep))
    have = {s["name"] for s in streets}

    # A grid over the houses, to give every other place an address of its own.
    grid = collections.defaultdict(list)
    for i, s in enumerate(streets):
        for h in s["houses"]: grid[(h[3] // 100, h[4] // 100)].append((h[3], h[4], i, h))
    def nearest(x, z):
        best = None
        for r in range(0, 6):
            for i in range(int(x // 100) - r, int(x // 100) + r + 1):
                for j in range(int(z // 100) - r, int(z // 100) + r + 1):
                    for q in grid.get((i, j), ()):
                        d = math.hypot(q[0] - x, q[1] - z)
                        if best is None or d < best[0]: best = (d, q[2], q[3])
            if best and best[0] < r * 100: break
        return best

    # Bridges, paths and squares nobody lives on.
    for name, pts in ways.items():
        if name in have or len(name) > 60: continue
        mx, mz = np.median([p[0] for p in pts]), np.median([p[1] for p in pts]); mid = min(pts, key=lambda p: (p[0] - mx) ** 2 + (p[1] - mz) ** 2)
        found.append(dict(name=name, kind=STREET, w=57, x=mid[0], z=mid[1], also=[]))

    # One entry for one thing: a metro and an S-train station of one name, a school and its building.
    places, by = [], collections.defaultdict(list)
    for f in found:
        if f["kind"] == STATION and not re.search(r"\b(St\.|Station|Lufthavn|Airport)", f["name"]): f["name"] += " St."
    for f in sorted(found, key=lambda f: -f["w"]):
        near = 900 if f["kind"] in (AREA_K, STREET) else 450 if f["kind"] in (STATION, SIGHT) else 160
        if any(math.hypot(f["x"] - q["x"], f["z"] - q["z"]) < max(near, q["near"]) for q in by[f["name"].lower()]): continue
        f["near"] = near; by[f["name"].lower()].append(f); places.append(f)
    for f in places:
        n = nearest(f["x"], f["z"]); f["p"] = streets[n[1]]["p"] if n else 0
        f["s"], f["h"] = (n[1], f"{n[2][1]}{n[2][2]}") if n and n[0] < 90 and f["kind"] in (SIGHT, SPOT, SHOP) else (65535, "")
    places.sort(key=lambda f: (f["kind"], f["name"]))

    everything = streets + places
    column = lambda k, d: np.array([round(e[k]) for e in everything], d)
    a = pack(f"{out}/find.bin.gz", {"x": column("x", np.int16), "z": column("z", np.int16), "kind": column("kind", np.uint8), "w": column("w", np.uint8), "post": column("p", np.uint16),
             "by": np.array([f["s"] for f in places], np.uint16)}, dict(names="\n".join(e["name"] for e in everything), post=post, nr="\n".join(f["h"] for f in places), streets=len(streets),
                                                                             also=[[len(streets) + i, a] for i, f in enumerate(places) for q in f["also"] for a in q.split(";")]))
    num, let, dx, dz = [], [], [], []
    for s in streets:
        n = 0; px, pz = s["x"], s["z"]
        for _, k, c, x, z in s["houses"]:
            num.append(k - n); let.append(ord(c) - 64 if c else 0); dx.append(x - px); dz.append(z - pz); n, px, pz = k, x, z
    b = pack(f"{out}/numbers.bin.gz", {"count": np.array([len(s["houses"]) for s in streets], np.uint16), "num": np.array(num, np.int16), "letter": np.array(let, np.uint8), "dx": np.array(dx, np.int16), "dz": np.array(dz, np.int16)})
    print(len(streets), "streets", len(num), "addresses", len(places), "places", collections.Counter(f["kind"] for f in places), a, b)


if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
