// src/lae/model.ts
// Everything Læ knows, without a screen: how each pavement spot feels at a moment, and the best three
// within a five-minute walk. The wind is Medvind's street wind (src/math), taken for what it is worth (shelter.ts).

import { computeSegmentCenterWind, type SegmentInput } from '../math';
import { toLonLat, toXZ } from '../ride/geo';
import type { Pack } from '../ride/pack';
import { unpackGraph, type PackedNetwork } from '../routing/packedGraph';
import { feltFor } from './comfort';
import type { Moment } from './hours';
import { BAND, byTower, shelterOf, streetWind, type Shelter, type Towers } from './shelter';
import { Spots, sunOn, sunPath, sunSpell, type SunSpell } from './spots';
import { reach, WALK_M_PER_MIN } from './walk';

export const WALK_MIN = 5, PICKS = 3;
/** Picks stand at least this far apart, metres, or all three would be the same stretch of wall. */
const APART = 90;

/** Degrees C: the estimate, and the ends eight streets in ten would fall between for all that is not known of their wind. */
export interface Felt { mid: number; lo: number; hi: number }
export interface Pick {
  i: number; x: number; z: number; lat: number; lon: number; street: string;
  /** Which way from the middle of the street, compass degrees: 0 is the north side. */
  sideDeg: number;
  walkM: number; /** Mean over the time asked about, like the ranking. */ felt: Felt; shelter: Shelter; sunny: boolean; spell: SunSpell;
  /** The roofs round it from 40 to 320 degrees, one height every other degree. */
  skyline: number[];
}
export interface Nearby { picks: Pick[]; /** How many spots were compared. */ of: number; /** How many of them have the sun now. */ inSun: number; /** What the middle one of them feels like over the same time. */ typical: Felt | null; /** Metres to the nearest street the map knows. */ gap: number }

export class Model {
  readonly spots: Spots; readonly x: Float32Array; readonly z: Float32Array; readonly deg: Float32Array; readonly len: Float32Array;
  private readonly segs = new Map<number, SegmentInput>(); private readonly way: Int32Array; private readonly net: PackedNetwork; private readonly byWay = new Map<number, number[]>();

  /** The spots with a result: all but those within reach of a tall building, where the wind formula fails. */
  readonly known: number[] = []; private readonly tall: Uint8Array;

  constructor(wind: Pack, spots: Pack, graph: Pack, towers: Towers) {
    const s = (this.spots = new Spots(spots)); this.net = unpackGraph(graph);
    const lon = wind.get('lon'), lat = wind.get('lat'), way = wind.get('way'), deg = wind.get('deg'), len = wind.get('len'), dist = wind.get('dist'), h = wind.get('h'), n = lon.length, want = new Set(s.piece), ways = new Map<number, number>();
    for (let i = 0, a = 0, b = 0, w = 0; i < n; i++) {
      a += lon[i]; b += lat[i]; w += way[i]; if (!want.has(i)) continue; const leftDistM = dist[i] / 10, rightDistM = dist[n + i] / 10, leftHeightM = h[i] / 10, rightHeightM = h[n + i] / 10, widthM = leftDistM + rightDistM;
      this.segs.set(i, { lon: a / 1e6, lat: b / 1e6, bearingDeg: deg[i] / 10, segmentLengthM: len[i] / 10, leftDistM, rightDistM, leftHeightM, rightHeightM, widthM, canyonW: widthM, canyonH: (leftHeightM + rightHeightM) / 2, laneOffsetsM: [0, 0, 0, 0, 0], geometrySource: 'measured' }); ways.set(i, w);
    }
    this.x = new Float32Array(s.n); this.z = new Float32Array(s.n); this.deg = new Float32Array(s.n); this.len = new Float32Array(s.n); this.way = new Int32Array(s.n); this.tall = new Uint8Array(s.n);
    for (let i = 0; i < s.n; i++) {
      const q = this.segs.get(s.piece[i])!, [x, z] = toXZ(q.lon, q.lat), r = (q.bearingDeg * Math.PI) / 180; this.x[i] = x + Math.cos(r) * s.off[i]; this.z[i] = z + Math.sin(r) * s.off[i]; this.deg[i] = q.bearingDeg; this.len[i] = q.segmentLengthM;
      const w = (this.way[i] = ways.get(s.piece[i])!); const l = this.byWay.get(w); if (l) l.push(i); else this.byWay.set(w, [i]); if (byTower(this.x[i], this.z[i], towers)) this.tall[i] = 1; else this.known.push(i);
    }
  }

  /** The formula's wind along the street of every spot that has a result, m/s, and that of the middle one. */
  winds(m: Moment): { v: Float32Array; mid: number } {
    const key = `${m.at} ${m.wind.speedMs} ${m.wind.directionDeg}`, had = this.blown.get(key); if (had) return had; const out = new Float32Array(this.spots.n), done = new Map<number, number>();
    for (const i of this.known) { const p = this.spots.piece[i]; let v = done.get(p); if (v === undefined) done.set(p, (v = computeSegmentCenterWind(this.segs.get(p)!, m.wind).speedMs)); out[i] = v; }
    const s = Float32Array.from(this.known, (i) => out[i]).sort(), r = { v: out, mid: s[s.length >> 1] }; if (this.blown.size > 11) this.blown.delete(this.blown.keys().next().value!); this.blown.set(key, r); return r;
  }
  private readonly blown = new Map<string, { v: Float32Array; mid: number }>();

  /** What every spot feels like, deg C, with its wind `stray` times the estimate; NaN where there is no result. */
  felt(m: Moment, only: number[] = this.known, stray = 1): Float32Array {
    const s = this.spots, sun = sunOn(m.at), f = feltFor(m.air, sun.altitudeDeg), { v, mid } = this.winds(m), out = new Float32Array(s.n).fill(NaN);
    for (const i of only) out[i] = f(streetWind(v[i], mid) * stray, s.open[i], s.sunny(i, sun)); return out;
  }

  /** The spots a five-minute walk reaches, with metres on foot. */
  within(lat: number, lon: number, limitM = WALK_MIN * WALK_M_PER_MIN): { at: Map<number, number>; gap: number } {
    const g = this.net.graph, { dist, gap } = reach(g, lat, lon, limitM), at = new Map<number, number>();
    for (const [u, d] of dist) { const [x, z] = toXZ(g.nodeLon[u], g.nodeLat[u]); for (const w of new Set(g.adj[u].map((e) => Number(e.wayId)))) for (const i of this.byWay.get(w) ?? []) { if (this.tall[i]) continue; const t = d + Math.hypot(this.x[i] - x, this.z[i] - z); if (t <= limitM && t < (at.get(i) ?? Infinity)) at.set(i, t); } }
    return { at, gap };
  }

  /** The warmest-feeling spots within reach over the stretch of time `ms` covers, and what the ordinary one there feels like. */
  near(lat: number, lon: number, ms: Moment[], dayEnd: number): Nearby {
    const { at, gap } = this.within(lat, lon), list = [...at.keys()], sun = sunOn(ms[0].at), path = sunPath(ms[0].at, dayEnd), v = this.winds(ms[0]).v, around = list.map((i) => v[i]).sort((a, b) => a - b)[list.length >> 1];
    const mean = (over: number[], stray: number) => { const F = ms.map((m) => this.felt(m, over, stray)); return (i: number) => F.reduce((s, f) => s + f[i], 0) / F.length; }, score = mean(list, 1);
    const range = (i: number): Felt => { const a = mean([i], BAND)(i), b = mean([i], 1 / BAND)(i); return { mid: score(i), lo: Math.min(a, b), hi: Math.max(a, b) }; };
    const order = list.map((i) => [i, score(i)] as const).sort((a, b) => b[1] - a[1]), picks: Pick[] = [];
    for (const [i] of order) {
      if (picks.length === PICKS) break; if (picks.some((p) => Math.hypot(p.x - this.x[i], p.z - this.z[i]) < APART)) continue;
      const [lo, la] = toLonLat(this.x[i], this.z[i]), skyline: number[] = []; for (let a = 40; a <= 320; a += 2) skyline.push(this.spots.skyline(i, a));
      picks.push({ i, x: this.x[i], z: this.z[i], lat: la, lon: lo, street: this.net.nameOf.get(String(this.way[i])) ?? '', sideDeg: (this.deg[i] + (this.spots.off[i] < 0 ? 270 : 90)) % 360, walkM: at.get(i)!, felt: range(i), shelter: shelterOf(v[i], around, ms[0].wind.speedMs), sunny: this.spots.sunny(i, sun), spell: sunSpell(this.spots, i, path), skyline });
    }
    return { picks, of: list.length, inSun: list.filter((i) => this.spots.sunny(i, sun)).length, typical: order.length ? range(order[order.length >> 1][0]) : null, gap };
  }
}
