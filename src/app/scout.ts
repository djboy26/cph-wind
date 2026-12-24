// src/app/scout.ts
// While somebody is riding: is there an easier way from here? Runs in planWorker.ts.
//
// The rest of the way being ridden is set against the best way from a little ahead of the rider,
// both under the wind of this moment. The planner's times hold the rider's power constant, so the
// quicker of two ways is also the one that takes less work.

import { aStar, type RoutePath } from '../routing/pathfind';
import type { PackedNetwork } from '../routing/packedGraph';
import { edgeTimeS, routeMetrics, type CyclingParams } from '../routing/windRoute';
import type { Wind } from '../math';
import { viaOf, type Way } from './ways';

export interface ScoutAsk { path: RoutePath; /** How far along it the rider is, m. */ atM: number; /** Room to read, think and answer before the ways part, m. */ leadM: number; wind: Wind; params: CyclingParams }
export interface Scouted {
  /** Time saved by changing over, s; 0 when the way being ridden is as good as any. */
  gainS: number;
  /** The way with the change made: what has been ridden, on to where they part, then the easier way. Null when there is none. */
  way: Way | null;
  /** Where along both ways they part, m. */
  partM: number;
}

const NONE: Scouted = { gainS: 0, way: null, partM: 0 };

export function scout({ graph: g, nameOf }: PackedNetwork, m: ScoutAsk): Scouted {
  const { nodes, edges } = m.path, last = nodes.length - 1; let i = 0, along = 0;
  while (i < last && along < m.atM + m.leadM) along += edges[i++].lengthM;
  if (i >= last) return NONE;
  // Nobody is asked to turn round in the street: the step straight back is closed.
  const from = nodes[i], back = i > 0 ? nodes[i - 1] : -1, best = aStar(g, from, nodes[last], (e) => edgeTimeS(e, m.wind, m.params), 1 / m.params.maxSpeedMs, (n, e) => (n === from && e.to === back ? 1e6 : 1));
  if (!best) return NONE;
  let rest = 0; for (let k = i; k < last; k++) rest += edgeTimeS(edges[k], m.wind, m.params);
  let part = 0; while (part + 1 < best.nodes.length && i + part < last && best.nodes[part + 1] === nodes[i + part + 1]) part++;
  const gainS = rest - best.cost; if (gainS <= 0 || i + part >= last) return NONE;
  const path: RoutePath = { nodes: [...nodes.slice(0, i), ...best.nodes], edges: [...edges.slice(0, i), ...best.edges], cost: 0, distanceM: along + best.distanceM }, coords = path.nodes.map((n): [number, number] => [g.nodeLon[n], g.nodeLat[n]]);
  for (let k = 0; k < part; k++) along += best.edges[k].lengthM;
  const metrics = routeMetrics(path, m.wind, m.params), now = { id: 'now', kind: 'alternative' as const, path: m.path, metrics, coords: [] }, then = { id: 'easier', kind: 'wind-fastest' as const, path, metrics, coords };
  return { gainS, partM: along, way: { ...then, via: viaOf([now, then], 1, nameOf), streets: path.edges.map((e) => nameOf.get(String(e.wayId)) ?? ''), shortest: false } };
}

/** A minute is the least worth asking about. */
export const ASK_S = 60;

/**
 * What to do with an answer. `known` is the saving the rider has already said no to, by choosing
 * another way at the start or by staying when asked: only a minute on top of that is news. It
 * sinks as the chance passes, so a new one later on is not held back by an old one.
 */
export function weigh(gainS: number, known: number | null): { ask: boolean; known: number } {
  if (known === null) return { ask: false, known: gainS };
  const k = Math.min(known, gainS); return { ask: gainS - k >= ASK_S, known: k };
}
