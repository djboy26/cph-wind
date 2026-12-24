// src/ride/nav.ts
// Turns a route from the app's planner (src/routing) into something a rider can follow:
// a smooth line in metres, the wind on every stretch, and the turns with what comes after them.

import { canyonModifiedWind, type Wind } from '../math';
import { edgeHeadwind, type RouteOption } from '../routing/windRoute';
import { impactLabel, routeImpact } from '../cyclist/windCategory';
import { toXZ } from './geo';

export type TurnKind = 'left' | 'right' | 'slight-left' | 'slight-right' | 'sharp-left' | 'sharp-right' | 'straight' | 'arrive';

export interface Maneuver {
  /** Distance from the start, m. */
  atM: number;
  kind: TurnKind;
  /** Street ridden after it; '' when OSM has no name. */
  street: string;
  /** Mean headwind until the next manoeuvre, m/s (+ against). */
  headwindMs: number;
  /** Distance until the next manoeuvre, m. */
  lengthM: number;
}

export interface Track {
  /** x, z pairs, metres. */
  pts: Float32Array;
  /** Distance from the start at each point, m. */
  s: Float32Array;
  /** Headwind on the stretch that starts at each point, m/s (+ against). */
  head: Float32Array;
  /** Street-level air velocity on the stretch that starts at each point, x and z, m/s. The dial, the speed and `head` all come from it. */
  air: Float32Array;
  /** Street name on the stretch that starts at each point. */
  street: string[];
  lengthM: number;
  maneuvers: Maneuver[];
}

const wrap = (deg: number) => ((deg + 540) % 360) - 180;

export function turnKind(deltaDeg: number): TurnKind {
  const a = Math.abs(deltaDeg), right = deltaDeg > 0;
  if (a < 25) return 'straight';
  if (a < 50) return right ? 'slight-right' : 'slight-left';
  if (a < 125) return right ? 'right' : 'left';
  return right ? 'sharp-right' : 'sharp-left';
}

export const TURN_TEXT: Record<TurnKind, string> = {
  left: 'Turn left', right: 'Turn right', 'slight-left': 'Keep left', 'slight-right': 'Keep right',
  'sharp-left': 'Sharp left', 'sharp-right': 'Sharp right', straight: 'Continue', arrive: 'Arrive',
};

/** Compass bearing of the track over a window starting at s, ignoring jogs shorter than it. */
function bearingOver(t: Pick<Track, 'pts' | 's' | 'lengthM'>, from: number, to: number): number {
  const a = pointAt(t, from), b = pointAt(t, to);
  return (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI;
}

export interface TrackPoint { x: number; z: number; /** Unit direction of travel. */ dx: number; dz: number; index: number }

/** Position and direction at distance d along the track. */
export function pointAt(t: Pick<Track, 'pts' | 's' | 'lengthM'>, d: number): TrackPoint {
  const n = t.s.length, q = Math.max(0, Math.min(t.lengthM, d));
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t.s[m] <= q) lo = m; else hi = m; }
  const L = Math.max(1e-6, t.s[hi] - t.s[lo]), f = (q - t.s[lo]) / L;
  const ax = t.pts[lo * 2], az = t.pts[lo * 2 + 1], bx = t.pts[hi * 2], bz = t.pts[hi * 2 + 1];
  return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, dx: (bx - ax) / L, dz: (bz - az) / L, index: lo };
}

/** The track of a planned route under one wind. nameOf maps an OSM way id to its street name. */
export function buildTrack(route: RouteOption, wind: Wind, nameOf: (wayId: string) => string): Track {
  const pts: number[] = [], s: number[] = [], head: number[] = [], air: number[] = [], street: string[] = [];
  let d = 0;
  route.coords.forEach(([lon, lat], i) => {
    const [x, z] = toXZ(lon, lat);
    if (i > 0) {
      const L = Math.hypot(x - pts[pts.length - 2], z - pts[pts.length - 1]);
      if (L < 0.05) return;
      d += L;
    }
    const e = route.path.edges[Math.min(i, route.path.edges.length - 1)];
    pts.push(x, z); s.push(d);
    head.push(edgeHeadwind(e, wind));
    const w = canyonModifiedWind(e.bearingDeg, e.canyon ?? { heightM: 0, widthM: 20 }, wind), to = ((w.directionDeg + 180) * Math.PI) / 180;
    air.push(Math.sin(to) * w.speedMs, -Math.cos(to) * w.speedMs);
    street.push(nameOf(String(e.wayId)));
  });
  const t: Track = { pts: Float32Array.from(pts), s: Float32Array.from(s), head: Float32Array.from(head), air: Float32Array.from(air), street, lengthM: d, maneuvers: [] };
  t.maneuvers = findManeuvers(t);
  return t;
}

/** Mean headwind between two distances, weighted by length. */
export function meanHeadwind(t: Pick<Track, 's' | 'head'>, from: number, to: number): number {
  let sum = 0, len = 0, i = 0;
  for (let hi = t.s.length - 1; hi - i > 1;) { const m = (i + hi) >> 1; if (t.s[m] <= from) i = m; else hi = m; }
  for (; i + 1 < t.s.length && t.s[i] < to; i++) {
    const L = Math.min(to, t.s[i + 1]) - Math.max(from, t.s[i]);
    if (L > 0) { sum += t.head[i] * L; len += L; }
  }
  return len > 0 ? sum / len : 0;
}

/** Seconds ridden at each point of a track, for a rider whose speed follows the wind on it. */
export function clockOn(t: Pick<Track, 's' | 'head'>, speed: (headwindMs: number) => number): Float32Array {
  const o = new Float32Array(t.s.length); for (let i = 1; i < o.length; i++) o[i] = o[i - 1] + (t.s[i] - t.s[i - 1]) / speed(t.head[i - 1]); return o;
}

/** The share of a ride's time that is behind the rider at distance d, 0 to 1. */
export function shareDone(t: Pick<Track, 'pts' | 's' | 'lengthM'>, clock: Float32Array, d: number): number {
  const i = pointAt(t, d).index, j = Math.min(i + 1, clock.length - 1), L = t.s[j] - t.s[i], f = L > 0 ? Math.max(0, Math.min(1, (d - t.s[i]) / L)) : 0;
  return (clock[i] + (clock[j] - clock[i]) * f) / Math.max(1e-6, clock[clock.length - 1]);
}

/** The turn a rider makes at distance d, when there is one within 30 m; else straight on, with the street after it. */
export function turnAt(t: Track, d: number): { kind: TurnKind; street: string } {
  const m = t.maneuvers.filter((q) => q.kind !== 'arrive' && q.atM > 0 && Math.abs(q.atM - d) < 30).sort((a, b) => Math.abs(a.atM - d) - Math.abs(b.atM - d))[0];
  return m ? { kind: m.kind, street: m.street } : { kind: 'straight', street: streetAfter(t, d + 2, d + 120) };
}

const WINDOW_M = 14; // turns are judged on 14 m either side, so kerb jogs and mapping noise do not count
const MERGE_M = 18; // two bends closer than this are one manoeuvre

/** The street carrying most of [from, to]; short unnamed links do not hide the name behind them. */
function streetAfter(t: Track, from: number, to: number): string {
  const by = new Map<string, number>();
  for (let i = 0; i + 1 < t.s.length; i++) {
    const L = Math.min(to, t.s[i + 1]) - Math.max(from, t.s[i]);
    if (L > 0 && t.street[i]) by.set(t.street[i], (by.get(t.street[i]) ?? 0) + L);
  }
  let best = '', most = 0;
  for (const [k, v] of by) if (v > most) { best = k; most = v; }
  return best;
}

function findManeuvers(t: Track): Maneuver[] {
  const raw: { atM: number; delta: number }[] = [];
  for (let i = 1; i + 1 < t.s.length; i++) {
    const at = t.s[i];
    if (at < 6 || at > t.lengthM - 6) continue;
    const delta = wrap(bearingOver(t, at, at + WINDOW_M) - bearingOver(t, at - WINDOW_M, at));
    if (Math.abs(delta) < 32) continue;
    const last = raw[raw.length - 1];
    if (last && at - last.atM < MERGE_M) { if (Math.abs(delta) > Math.abs(last.delta)) { last.atM = at; last.delta = delta; } }
    else raw.push({ atM: at, delta });
  }
  const at = [0, ...raw.map((r) => r.atM), t.lengthM];
  const out: Maneuver[] = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const to = at[i + 1];
    out.push({
      atM: at[i], kind: i === 0 ? 'straight' : turnKind(raw[i - 1].delta),
      street: streetAfter(t, at[i] + 2, Math.min(to, at[i] + 120)), headwindMs: meanHeadwind(t, at[i], to), lengthM: to - at[i],
    });
  }
  out.push({ atM: t.lengthM, kind: 'arrive', street: '', headwindMs: 0, lengthM: 0 });
  return out;
}

/** The next manoeuvre from distance d, and how far it is. */
export function nextManeuver(t: Track, d: number): { m: Maneuver; inM: number } {
  const m = t.maneuvers.find((q) => q.atM > d + 3) ?? t.maneuvers[t.maneuvers.length - 1];
  return { m, inM: Math.max(0, m.atM - d) };
}

/** "Headwind for 420 m", said the way the map's bands say it. */
export function windPhrase(headwindMs: number, lengthM: number): string {
  const label = impactLabel(routeImpact(headwindMs), headwindMs).replace('Neutral / crosswind', 'Little wind along the street');
  return `${label} for ${roundM(lengthM)}`;
}

/** Distances the way a rider reads them: 30 m, 120 m, 1.4 km. */
export function roundM(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.max(0, m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10)} m`;
}

/**
 * Corners as a rider takes them: each interior corner is cut by a short curve, so the bike and
 * the camera turn instead of snapping. Distances and winds are carried over from the source.
 */
export function smoothTrack(t: Track, cutM = 5): Track {
  const n = t.s.length;
  if (n < 3) return t;
  const pts: number[] = [], head: number[] = [], air: number[] = [], street: string[] = [];
  const push = (x: number, z: number, i: number) => { pts.push(x, z); head.push(t.head[i]); air.push(t.air[i * 2], t.air[i * 2 + 1]); street.push(t.street[i]); };
  push(t.pts[0], t.pts[1], 0);
  for (let i = 1; i + 1 < n; i++) {
    const [ax, az, bx, bz, cx, cz] = [t.pts[i * 2 - 2], t.pts[i * 2 - 1], t.pts[i * 2], t.pts[i * 2 + 1], t.pts[i * 2 + 2], t.pts[i * 2 + 3]];
    const la = Math.hypot(ax - bx, az - bz), lc = Math.hypot(cx - bx, cz - bz);
    const k = Math.min(cutM, la * 0.45, lc * 0.45);
    const p0 = [bx + ((ax - bx) / la) * k, bz + ((az - bz) / la) * k], p2 = [bx + ((cx - bx) / lc) * k, bz + ((cz - bz) / lc) * k];
    for (let q = 0; q <= 4; q++) {
      const u = q / 4, v = 1 - u;
      push(v * v * p0[0] + 2 * u * v * bx + u * u * p2[0], v * v * p0[1] + 2 * u * v * bz + u * u * p2[1], q < 2 ? i - 1 : i);
    }
  }
  push(t.pts[n * 2 - 2], t.pts[n * 2 - 1], n - 1);
  const s = [0];
  for (let i = 1; i < head.length; i++) s.push(s[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]));
  const lengthM = s[s.length - 1], f = lengthM / Math.max(1e-6, t.lengthM);
  return { pts: Float32Array.from(pts), s: Float32Array.from(s), head: Float32Array.from(head), air: Float32Array.from(air), street, lengthM, maneuvers: t.maneuvers.map((m) => ({ ...m, atM: m.atM * f, lengthM: m.lengthM * f })) };
}
