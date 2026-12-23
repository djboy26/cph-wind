// src/routing/packedGraph.ts
// The same network buildGraph() makes, from a file that is already joined up
// (scripts/ride/pack_app.py). 1.6 MB instead of 14 MB of text, and no string keys to hash, so a
// phone has routes about a second after the file arrives. Node order, edge order and canyon
// pieces are those of buildGraph(); packedGraph.test.ts compares the two on the real city.

import { bearing, type CanyonGeometry } from '../math';
import { labelComponents, metersBetween, type Edge, type RoutingGraph } from './graph';
import type { Pack } from '../ride/pack';

const undelta = (a: ArrayLike<number>) => { const o = new Int32Array(a.length); let s = 0; for (let i = 0; i < a.length; i++) o[i] = s += a[i]; return o; };

export interface PackedNetwork { graph: RoutingGraph; /** Street name of a way, '' when OSM has none. */ nameOf: Map<string, string> }

export function unpackGraph(p: Pack): PackedNetwork {
  const { classes, names } = p.meta as { classes: string[]; names: string[] };
  const lon = undelta(p.get('lon')), lat = undelta(p.get('lat')), chain = undelta(p.get('chain')), way = undelta(p.get('way'));
  const count = p.get('count'), cls = p.get('cls'), name = p.get('name'), pc = p.get('pc'), ps = p.get('ps'), ph = p.get('ph'), pw = p.get('pw');
  const n = lon.length, nodeLon = new Float64Array(n), nodeLat = new Float64Array(n);
  for (let i = 0; i < n; i++) { nodeLon[i] = lon[i] / 1e7; nodeLat[i] = lat[i] / 1e7; }
  const adj: Edge[][] = Array.from({ length: n }, () => []), nameOf = new Map<string, string>();
  let edgeCount = 0, canyonEdges = 0;
  for (let w = 0, c = 0, q = 0; w < count.length; w++) {
    const wayId = way[w], highway = classes[cls[w]], pieces = pc[w], geom: CanyonGeometry[] = [];
    if (name[w]) nameOf.set(String(wayId), names[name[w]]);
    for (let k = 0; k < pieces; k++) geom.push({ heightM: ph[q + k] / 10, widthM: pw[q + k] / 10 });
    for (let i = 0, along = 0, pi = 0; i + 1 < count[w]; i++) {
      const a = chain[c + i], b = chain[c + i + 1];
      if (a === b) continue;
      const A = { lon: nodeLon[a], lat: nodeLat[a] }, B = { lon: nodeLon[b], lat: nodeLat[b] }, lengthM = metersBetween(A, B), fwd = bearing(A, B);
      let canyon: CanyonGeometry | undefined;
      if (pieces) { const mid = along + lengthM / 2; while (pi + 1 < pieces && ps[q + pi + 1] / 10 <= mid) pi++; canyon = geom[pi]; canyonEdges += 2; }
      along += lengthM;
      adj[a].push({ to: b, lengthM, bearingDeg: fwd, wayId, highway, canyon });
      adj[b].push({ to: a, lengthM, bearingDeg: (fwd + 180) % 360, wayId, highway, canyon });
      edgeCount += 2;
    }
    c += count[w]; q += pieces;
  }
  return { graph: { nodeLon, nodeLat, nodeCount: n, adj, edgeCount, canyonEdges, ...labelComponents(adj) }, nameOf };
}
