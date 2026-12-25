// src/lae/walk.ts
// How far it is to walk: along the streets, not through the houses or across the water.

import type { RoutingGraph } from '../routing/graph';

/** An easy walk, 4.8 km/h. */
export const WALK_M_PER_MIN = 80;

export interface Reach { /** Metres to every node within reach. */ dist: Map<number, number>; /** Metres from the place asked about to the nearest street. */ gap: number }

/** Every street corner within `limitM` of a place, by distance on foot. */
export function reach(g: RoutingGraph, lat: number, lon: number, limitM: number): Reach {
  const M = 111_320, K = M * Math.cos((lat * Math.PI) / 180), dist = new Map<number, number>(); let near = -1, gap = Infinity;
  for (let i = 0; i < g.nodeCount; i++) { if (!g.adj[i].length) continue; const d = Math.hypot((g.nodeLon[i] - lon) * K, (g.nodeLat[i] - lat) * M); if (d < gap) { gap = d; near = i; } }
  if (near < 0 || gap > limitM) return { dist, gap };
  // Buckets of ten metres: the reach is a few hundred metres, so a heap would be more machinery than walk.
  const B: number[][] = [[near]]; dist.set(near, gap);
  for (let b = 0; b < B.length; b++) for (let k = 0; k < (B[b]?.length ?? 0); k++) {
    const u = B[b][k], d = dist.get(u)!; if (Math.floor((d - gap) / 10) !== b) continue;
    for (const e of g.adj[u]) { const t = d + e.lengthM; if (t <= limitM && t < (dist.get(e.to) ?? Infinity) - 1e-6) { dist.set(e.to, t); const q = Math.floor((t - gap) / 10); (B[q] ??= []).push(e.to); } }
  }
  return { dist, gap };
}
