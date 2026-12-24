// src/app/ways.ts
// Which ways there to show, and what every hour of the forecast does to the trip. Runs in planWorker.ts.

import { nearestRoutableNode } from '../routing/graph';
import type { PackedNetwork } from '../routing/packedGraph';
import { aStar } from '../routing/pathfind';
import { edgeTimeS, planRoutes, rankRoutes, routeMetrics, type CyclingParams, type RouteOption } from '../routing/windRoute';
import type { Wind } from '../math';

export interface LL { lat: number; lon: number }
/** One way there: the planner's option plus what a rider reads on its card. */
export interface Way extends RouteOption { /** The street that sets it apart. */ via: string; /** Street name per edge. */ streets: string[]; shortest: boolean }
export interface HourTime { timeS: number; deltaS: number; headMs: number }
export interface Ask { start: LL; end: LL; wind: Wind; hours: Wind[]; params: CyclingParams }

/** The street that carries most of what this way does not share with the others; its longest street when they share everything. */
export function viaOf(all: RouteOption[], k: number, nameOf: Map<string, string>): string {
  const key = (r: RouteOption, i: number) => `${Math.min(r.path.nodes[i], r.path.nodes[i + 1])}-${Math.max(r.path.nodes[i], r.path.nodes[i + 1])}`, others = new Set(all.flatMap((r, q) => (q === k ? [] : r.path.edges.map((_, i) => key(r, i)))));
  const own = new Map<string, number>(), any = new Map<string, number>(); all[k].path.edges.forEach((e, i) => { const n = nameOf.get(String(e.wayId)); if (!n) return; any.set(n, (any.get(n) ?? 0) + e.lengthM); if (!others.has(key(all[k], i))) own.set(n, (own.get(n) ?? 0) + e.lengthM); });
  const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0]; const o = top(own), a = top(any); return o && o[1] > 120 ? o[0] : a?.[0] ?? '';
}

/** Two ways that share four fifths of their length are one way with a detour round a block: nobody needs both. */
function alike(a: RouteOption, b: RouteOption) {
  const seen = new Set(a.path.nodes); let both = 0; b.path.edges.forEach((e, i) => { if (seen.has(b.path.nodes[i]) && seen.has(b.path.nodes[i + 1])) both += e.lengthM; }); return both / Math.min(a.metrics.distanceM, b.metrics.distanceM) > 0.8;
}

/** At most three ways from one place to another, the lightest first, and none that is just another with a detour. */
export function findWays({ graph: g, nameOf }: PackedNetwork, m: Ask): { found: RouteOption[]; ways: Way[]; s: number; e: number } {
  const s = nearestRoutableNode(g, m.start.lon, m.start.lat), e = nearestRoutableNode(g, m.end.lon, m.end.lat), found = planRoutes(g, s, e, m.wind, m.params), short = found.reduce<RouteOption | null>((a, r) => (!a || r.metrics.distanceM < a.metrics.distanceM ? r : a), null);
  // At most three, and none that is both longer and slower than another by a wide margin.
  const ranked = rankRoutes(found, 'recommended').sorted, best = ranked[0], keep: RouteOption[] = [], near = (r: RouteOption) => !!short && r.metrics.distanceM < short.metrics.distanceM + 60;
  for (const r of ranked) if (keep.length < 3 && (r === best || near(r) || r.metrics.timeS < best.metrics.timeS * 1.22) && !keep.some((q) => alike(q, r))) keep.push(r);
  if (short && !keep.some(near)) { if (keep.length > 2) keep.pop(); keep.push(short); } // the shortest way is always there to compare with
  return { found, s, e, ways: keep.map((r, k) => ({ ...r, via: viaOf(keep, k, nameOf), streets: r.path.edges.map((q) => nameOf.get(String(q.wayId)) ?? ''), shortest: near(r) })) };
}

/** The best way at each hour, among today's ways and the wind-fastest ones of a few other hours. */
export function hourTimes({ graph: g }: PackedNetwork, found: RouteOption[], s: number, e: number, m: Ask): HourTime[] {
  const pool = found.map((r) => r.path), n = m.hours.length; for (const q of [0.3, 0.6, 0.95]) { const w = m.hours[Math.floor((n - 1) * q)], p = aStar(g, s, e, (d) => edgeTimeS(d, w, m.params), 1 / m.params.maxSpeedMs); if (p) pool.push(p); }
  return m.hours.map((w) => pool.map((p) => routeMetrics(p, w, m.params)).reduce((a, b) => (b.timeS < a.timeS ? b : a))).map((r) => ({ timeS: r.timeS, deltaS: r.windDeltaS, headMs: r.avgHeadwindMs }));
}
