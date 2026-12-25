"""Denmark's 98 municipalities: shape (Overture Maps divisions) joined to price per square metre (metres.csv).
usage: python metres.py dk_div.parquet"""
import csv, json, os, re, sys
import pyarrow.parquet as pq
import shapely
from shapely import wkb
from shapely.geometry import mapping
HERE = os.path.dirname(__file__)
T = pq.read_table(sys.argv[1]).to_pylist()
shape = {}
for r in T:
    n = r['names']; n = n['primary'] if isinstance(n, dict) else (r.get('name') or n)
    if r.get('class') == 'maritime' or not n: continue
    if not n.endswith('ommune'): continue
    n = re.sub(r'(s)? (Regionsk|K)ommune$', '', n) if n.startswith('Bornholm') else re.sub(r' Kommune$', '', n)
    g = r['geometry']; g = wkb.loads(g) if isinstance(g, (bytes, bytearray)) else g
    shape[n] = shape[n].union(g) if n in shape else g
rows = [r for r in csv.reader(open(f'{HERE}/metres.csv', encoding='utf8'), delimiter=';') if r]
if 'Københavns' in shape: shape['København'] = shape.pop('Københavns')
missing = [r[0] for r in rows if r[0] not in shape]
print('in table, no shape:', missing, '| shape, not in table:', [k for k in shape if k not in {r[0] for r in rows}])
names = [r[0] for r in rows if r[0] in shape]
simple = shapely.coverage_simplify([shape[n] for n in names], 0.006)
out = []
for r in rows:
    if r[0] not in names: continue
    g = simple[names.index(r[0])]; polys = [g] if g.geom_type == 'Polygon' else sorted(g.geoms, key=lambda p: -p.area)
    keep = [p for i, p in enumerate(polys) if i == 0 or p.area > 0.0012]
    c = keep[0].representative_point() if not keep[0].contains(keep[0].centroid) else keep[0].centroid
    out.append({'name': r[0], 'flat': int(r[1]) if r[1] else None, 'house': int(r[2]) if r[2] else None, 'at': [round(c.x, 3), round(c.y, 3)], 'shape': [[[[round(x, 3), round(y, 3)] for x, y in ring.coords] for ring in [p.exterior, *p.interiors]] for p in keep]})
p = 'public/five/metres/homes.json'; json.dump(out, open(p, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), os.path.getsize(p), 'B')
