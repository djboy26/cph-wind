"""Replaces missing sunlight (a coast cell with no reading) by the nearest region's, so the file is plain JSON."""
import json, math
P = 'public/five/europe/regions.json'
R = json.load(open(P))
for r in R:
    for k, v in r.items():
        if isinstance(v, float) and math.isnan(v):
            near = min((q for q in R if not (isinstance(q[k], float) and math.isnan(q[k])) and q[k] is not None), key=lambda q: ((q['at'][0] - r['at'][0]) * math.cos(math.radians(r['at'][1]))) ** 2 + (q['at'][1] - r['at'][1]) ** 2)
            print(r['id'], r['name'], k, '<-', near['name'], near[k]); r[k] = near[k]
json.dump(R, open(P, 'w'), ensure_ascii=False, separators=(',', ':'), allow_nan=False)
