"""Public roofs in the detailed part of the city, one record a site: its buildings, what panels on them would make, and who lives nearby.

  python3 scripts/faellestag/sites.py <folder with the unpacked height scan> <Copenhagen.osm.pbf> <radiation.json> <work folder>

Sun, shade and the laying of panels are Tagsol's (scripts/tagsol/roofs.py), used as they are. What is new here: which buildings are
public (OpenStreetMap's tags and names, read by the rules below, not the land register), which belong together, and the homes and
transformer stations around them. Leaves sites.pkl in the work folder for write.py. Method and limits: docs/faellestag.md.
"""
import os, pickle, re, sys
from collections import defaultdict
from multiprocessing import Pool
import numpy as np
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tagsol'))
import roofs as T

KEYS = ('amenity', 'building', 'name', 'operator', 'operator:type', 'leisure', 'healthcare', 'office', 'building:levels', 'tourism', 'shop', 'abandoned', 'disused')
SMALL = {'house', 'detached', 'semidetached_house', 'terrace', 'bungalow'}  # one home each
FLATS = {'apartments', 'residential', 'dormitory'}

# What a building is used for, first rule that fits. The type decides how much of its power it uses itself (src/faellestag/money.ts).
def use(t):
    a, b, l = t.get('amenity'), t.get('building'), t.get('leisure'); n = t.get('name', '')
    if re.search(r'svømmehal|badene|bad & hal|bad og hal', n, re.I) or a == 'public_bath' or l == 'swimming_pool': return 'pool'
    if b == 'sports_hall' or l in ('sports_hall', 'sports_centre', 'ice_rink') or b == 'sports_centre' or re.search(r'hallen$|multihal|idrætshus', n, re.I): return 'sport'
    if a in ('kindergarten', 'childcare') or b == 'kindergarten' or re.search(r'^(børnehus|vuggestue|børnehave|børneby)|daginstitution', n, re.I): return 'daycare'
    if a == 'hospital' or b == 'hospital' or t.get('healthcare') == 'hospital': return 'hospital'
    if a in ('university', 'college') or b in ('university', 'college'): return 'campus'
    if a == 'school' or b == 'school': return 'school'
    if re.search(r'plejecent|plejebolig|plejehjem|bispebjerghjemmet|de gamles by', n, re.I): return 'care'
    if a in ('library', 'theatre', 'arts_centre', 'community_centre') or t.get('tourism') == 'museum' or re.search(r'museum|nationalmuseet|statens museum', n, re.I): return 'culture'
    if a in ('fire_station', 'police', 'townhall', 'courthouse', 'prison') or b in ('fire_station', 'government', 'public', 'civic', 'prison') or t.get('office') == 'government': return 'office'
    return None

# Private, church, club, embassy, listed ruin, power station or a flat above a tenant: not a public roof, whatever it looks like.
NOT = re.compile(r"""fitness|parken|paintball|bison|international school|niels steensen|prins henrik|zahle|joseph|krebs|kofoed|sankt annæ skole|st\. petri|steiner|friskole|privatskole|classenske|dansk franske|ingrid jespersen|jakobskolen|
 sputnik|døttreskole|vajsenhus|lille skole|efterskole|vartov|frimurer|tivoli|glassalen|cirkus|ny teater|nørrebro teater|betty nansen|aveny|glyptotek|dieselhouse|enigma|absalon$|folkehuset absalon|grønlandske|ambassad|danske regioner|dgi byen|
 niels\ brock|copenhagen\ business\ college|mogens\ dahl|dannerhus|deborah|bådlaug|roklub|kajak|kløvermarken|gokart|sjakket|bc37|boldklub|kb\ tennis|amagerværk|varmecentral|hofor|blodbank|sognegård|kirke|union$|operaen\|community|
 lille\ mølle|bolsjefabrik|osramhuset|den\ frie|østre\ gasværk|revolver|kollegium|collegium|universet$|studenterhuset|nikolaj\ kunsthal|magneten|trafiktårnet|x-hall|remisen|john\ winther|beboerhuset|danske\ regioner|kærbo|terrible|øksnehallen|museumstog|carlsberg\ museum|zeppelinerhallen|østerbrohuset|bispebjerghjemmet|sølund|husets\ teater|wonderland|^storm|pantomimeteatret|study\ abroad|school\ of\ brewing|statens\ serum|kvarteret|illutron|padel|boulder""".replace('\n', '').replace('|\ ', '|').replace('| ', '|'), re.I)
STATE = re.compile(r'universitet|university|university of|niels bohr|panum|geocenter|biocenter|zoologisk|landbohøj|akademi|museum for kunst|nationalmuseet|krigsmuseet|naturhistoriske|botanisk|designmuseum|kongelige|skuespilhuset|operaen|dr koncert|politi|fængsel|sønderbro|domhuset|ret(ten)? på|ministeri|finanstilsyn|filmskole|scenekunst|professionshøjskole|next|erhvervsakademi|sosu|gymnasi|musikkonserv|medie- og journalist|energistyr|kvuc|elektricitetshuset|ørsted inst|august krogh|datalogisk|mærsk tårn|kub |kunstakademi|dyrehospital|bygning \d|klagenævn|artilleristok|stjernestok|magasinbygning|cobis|green lighthouse|thorvald kortbæk|hirschsprung', re.I)
REGION = re.compile(r'hospital|region h|teilum|psykiatri', re.I)
# Looked at one by one, by the address the site gets: private or nobody's known school (None), or its name and use put right.
JUDGED = {'Møllegade 26': None, 'Nansensgade 19': None, 'Stenosgade 4B': None, 'Stockholmsgade 5': None, 'Frederiksberg Allé 22B': None, 'Værnedamsvej 13B': None, 'Hollændervej 3': None, 'Præstøgade 17B': None, 'Leifsgade 33': None, 'Hovmestervej 30': None, 'Krausesvej 7': None, 'Frankrigsgade 4': None,
          'Vesterbrogade 137D': None, 'Thorvaldsensvej 57': None, 'Otto Busses Vej 43': None, 'Nordre Digevej 6': None, 'Sionsgade 1': None, 'Sionsgade 5D': None, 'Ryesgade 101A': ('Sortedamskolen, indskolingen', 'school', 'city'), 'Artillerivej 130': ('Skolen på Islands Brygge, udskolingen', 'school', 'city'), 'Papirøen 45': None,
          # The scan sees a flat roof; one is clear plastic, the other a grass slope people sit on.
          'Holmbladsgade 71': None, 'Korsgade 29': None, 'Randersgade 71': ('Vibenshus Skole', 'school', 'city'),
          'Humletorvet 12': ('Københavns Professionshøjskole, Campus Carlsberg', 'campus', 'state'), 'Parmagade 2B': ('Sundbyøster Hal II', 'sport', 'city'), 'Krausesvej 8': ('De Gamles By, Slottet', 'care', 'city'), 'Sundholmsvej 42': ('Sønderbro', 'care', 'city'), 'Matthæusgade 33': ('Tove Ditlevsens Skole', 'school', 'city')}
CIVIC_ZONE = {'school', 'kindergarten', 'childcare', 'university', 'college', 'hospital', 'prison', 'police', 'fire_station', 'social_facility', 'nursing_home', 'library', 'townhall'}

SCAN = None
def read(path, cache):
    if os.path.exists(cache): return pickle.load(open(cache, 'rb'))
    import osmium; x0, z0, w, d = T.BOX; lo0, lo1, la0, la1 = T.LON0 + x0 / T.KX, T.LON0 + (x0 + w) / T.KX, T.LAT0 - (z0 + d) / T.KZ, T.LAT0 - z0 / T.KZ; areas, poi, adr, sub = [], [], [], []
    pick = lambda t: {k: t[k] for k in KEYS if k in t}; box = lambda x, y: lo0 < x < lo1 and la0 < y < la1
    class H(osmium.SimpleHandler):
        def node(self, n):
            t, x, y = n.tags, n.location.lon, n.location.lat
            if not box(x, y): return
            if 'addr:street' in t and 'addr:housenumber' in t: adr.append((t['addr:street'], t['addr:housenumber'], x, y))
            if t.get('power') == 'substation': sub.append((dict(t), x, y))
            elif 'amenity' in t or 'office' in t or 'leisure' in t: poi.append((pick(t), x, y))
        def area(self, a):
            t = a.tags
            if not any(k in t for k in ('building', 'amenity', 'leisure', 'healthcare', 'office', 'power')): return
            try:
                for o in a.outer_rings():
                    r = [(p.lon, p.lat) for p in o]
                    if not box(*r[0]): continue
                    if t.get('power') == 'substation': sub.append((dict(t), sum(p[0] for p in r[:-1]) / (len(r) - 1), sum(p[1] for p in r[:-1]) / (len(r) - 1)))
                    areas.append((pick(t), r, [[(p.lon, p.lat) for p in i] for i in a.inner_rings(o)]))
            except Exception: pass
    H().apply_file(path, locations=True); pickle.dump((areas, poi, adr, sub), open(cache, 'wb')); return areas, poi, adr, sub

ring = lambda r: np.c_[T.UTM.transform([p[0] for p in r], [p[1] for p in r])][:-1]
lev = lambda t: float(t['building:levels']) if re.fullmatch(r'\d+(\.\d+)?', t.get('building:levels', '')) else 0

def find(osm):
    """Public buildings grouped to sites, and everybody's homes."""
    areas, poi, adr, sub = osm; B, Z = [], []
    for t, o, inn in areas:
        if len(o) < 4: continue
        utm = [ring(o)] + [ring(i) for i in inn if len(i) > 3]; g = Polygon(utm[0], utm[1:]).buffer(0)
        if 'building' in t and t['building'] not in ('roof', 'bridge', 'construction', 'greenhouse', 'train_station', 'storage_tank', 'silo', 'boat', 'houseboat'): B.append(dict(t=t, utm=utm, ll=[o] + inn, g=g))
        elif 'building' not in t and t.get('amenity') in CIVIC_ZONE and g.area < 400000: Z.append((t, g))
    tree = STRtree([b['g'] for b in B]); zone = {}
    for t, g in sorted(Z, key=lambda z: -z[1].area):  # the smaller area inside the larger has the last word
        for i in tree.query(g):
            if B[i]['g'].intersection(g).area > .6 * B[i]['g'].area: zone[i] = t
    inside = defaultdict(list)
    for t, x, y in poi:
        q = Point(*T.UTM.transform(x, y))
        for i in tree.query(q):
            if B[i]['g'].contains(q): inside[i].append(t)
    pub = []
    for i, b in enumerate(B):
        t, z = b['t'], zone.get(i); kind = t['building']
        if b['g'].area < 200 or kind in FLATS | SMALL and use({k: v for k, v in t.items() if k != 'building'}) != 'care' or kind in ('retail', 'shed', 'industrial', 'church', 'service', 'hotel', 'garage', 'garages', 'parking'): continue
        u = use(t) or (z and use(z)) or None
        if not u: continue
        # A named tenant inside gives an unnamed school or kindergarten its name, but never makes a building public.
        ten = next((p['name'] for p in inside[i] if p.get('name') and use(p) == u), ''); name = (z or {}).get('name') if z and use(z) in (u, 'school', 'campus', 'hospital') and z.get('name') else t.get('name') or ten or ''
        whole = ' / '.join(filter(None, [name, t.get('name', ''), t.get('operator', ''), (z or {}).get('operator', '')])) + '|' + str(t.get('amenity', ''))
        if NOT.search(whole.rsplit('|', 1)[0]) or whole.endswith('Operaen|community_centre') or 'private' in (t.get('operator:type'), (z or {}).get('operator:type')): continue
        if u in ('culture', 'sport', 'office') and not (t.get('name') or ten): continue  # an unnamed "public" building may be anybody's
        owner = 'region' if REGION.search(whole) and not re.search('dyrehospital|universitet', whole, re.I) else 'state' if STATE.search(whole) or u == 'campus' else 'city'
        if u == 'hospital' and owner == 'city': owner = 'region'
        pub.append(dict(b, i=i, use=u, name=name, owner=owner))
    # Same name within 250 m, or no name and within 45 m of its own kind: one site.
    P = [p['g'] for p in pub]; pt = STRtree(P); up = list(range(len(pub)))
    def root(a):
        while up[a] != a: a = up[a]
        return a
    for a, p in enumerate(pub):
        for b in pt.query(P[a].buffer(250)):
            if b <= a: continue
            q, d = pub[b], P[a].distance(P[b])
            if p['name'] and p['name'] == q['name'] and d < 250 or (not p['name'] or not q['name']) and p['use'] == q['use'] and p['owner'] == q['owner'] and d < 45: up[root(b)] = root(a)
    S = defaultdict(list); [S[root(a)].append(p) for a, p in enumerate(pub)]
    taken = {p['i'] for p in pub}; ap = np.c_[T.UTM.transform([a[2] for a in adr], [a[3] for a in adr])]; at = STRtree([Point(q) for q in ap]); homes = []
    for i, b in enumerate(B):
        k, g, t = b['t']['building'], b['g'], b['t']
        if i in taken or i in zone or k not in FLATS | SMALL | {'yes'}: continue
        near = at.query(g, predicate='dwithin', distance=4)
        if not len(near): continue
        homes.append(dict(k=k, named='name' in t or 'office' in t or 'shop' in t or 'amenity' in t, lv=lev(t), utm=b['utm'], ll=b['ll'], area=g.area, g=g, inside=[p.get('office') or p.get('amenity') for p in inside[i]]))
    return list(S.values()), homes, adr, ap, sub

def height(h):
    P = h['utm'][0]; import cv2; e0, n1 = int(P[:, 0].min()), int(P[:, 1].max()) + 1; w, d = int(P[:, 0].max()) + 1 - e0, n1 - int(P[:, 1].min()); m = np.zeros((d, w), 'u1'); cv2.fillPoly(m, [np.round(np.c_[r[:, 0] - e0 - .5, n1 - r[:, 1] - .5] * 16).astype('i4') for r in h['utm']], 1, shift=4)
    H = T.window(e0, n1, w, d); on = (m > 0) & (H > 2); return float(np.median(H[on])) if on.sum() > 10 else 0.

def main():
    scan, pbf, rad, work = sys.argv[1:5]; osm = read(pbf, os.path.join(work, 'faellestag-osm.pkl')); S, homes, adr, ap, sub = find(osm); print(len(S), 'sites', sum(map(len, S)), 'buildings;', len(homes), 'buildings that may hold homes')
    jobs = [dict(id=(s, k), utm=p['utm'], levels=lev(p['t'])) for s, L in enumerate(S) for k, p in enumerate(L)]; sun = T.sky(rad)
    with Pool(os.cpu_count(), T.init, (scan, sun)) as pool: rec = {r['b']: r for r in pool.imap_unordered(T.one, sorted(jobs, key=lambda j: -Polygon(j['utm'][0]).area), chunksize=1) if r}; H = pool.map(height, homes, chunksize=100)
    for h, t in zip(homes, H): h['top'] = t; del h['g']
    out = []
    for s, L in enumerate(S):
        for k, p in enumerate(L): p['uni'] = p.pop('g'); p['k'] = k; p['area'] = p['uni'].area
        U = unary_union([p['uni'] for p in L]); d = np.hypot(*(ap - np.array(U.centroid.coords[0])).T); near = [j for j in np.argsort(d)[:40]]; near.sort(key=lambda j: U.distance(Point(ap[j]))); a = adr[near[0]]; at = f'{a[0]} {a[1]}'
        if at in JUDGED and JUDGED[at] is None: continue
        # The largest building speaks for the site.
        L = sorted(L, key=lambda p: -p['area']); by = defaultdict(float); [by.__setitem__(p['use'], by[p['use']] + p['area']) for p in L]; said = JUDGED.get(at) or (next((p['name'] for p in L if len(p['name']) > 1), ''), max(by, key=by.get), L[0]['owner'])
        out.append(dict(L=[{**{k: v for k, v in p.items() if k != 'uni'}, 'rec': rec.get((s, p['k']))} for p in L], at=at, name=said[0], use=said[1], owner=said[2], geom=U))
    pickle.dump(dict(sites=out, homes=homes, sub=sub), open(os.path.join(work, 'sites.pkl'), 'wb'))
    for o in sorted(out, key=lambda o: -sum(len(p['rec']['mods']) for p in o['L'] if p['rec'])):
        n = sum(len(p['rec']['mods']) for p in o['L'] if p['rec']); y = sum(m[3] for p in o['L'] if p['rec'] for m in p['rec']['mods']) * T.KWP
        print(f"{n * T.KWP:6.0f} kW {y / 1000:6.0f} MWh {o['owner']:6} {o['use']:8} {len(o['L']):2} {round(o['geom'].area):6} | {o['name'] or '-'} | {o['at']}")

if __name__ == '__main__': main()
