// src/lae/spots.ts
// The pavement spots and the skyline round each of them (scripts/lae/horizon.py), and what follows from
// it: is the sun on this spot at this minute, and until when.

import { sunAt } from '../ride/celestial';
import type { Pack } from '../ride/pack';

export const LAT = 55.679, LON = 12.575;
/** Below this the sun is behind something beyond the edge of the scan, wherever one stands. */
const LOWEST = 1;

export class Spots {
  readonly n: number;
  /** Row of public/data/app/wind.bin.gz the spot belongs to. */
  readonly piece: Int32Array;
  /** Metres right of the street's middle line, left is negative. */
  readonly off: Float32Array;
  /** Share of the sky it sees. */
  readonly open: Float32Array;
  private readonly rows: Uint8Array; private readonly from: number; private readonly step: number; private readonly count: number; private readonly per: number;

  constructor(p: Pack) {
    const d = p.get('piece'), m = p.meta as { from: number; step: number; count: number; per: number }; this.n = d.length; this.piece = new Int32Array(this.n); for (let i = 0, s = 0; i < this.n; i++) this.piece[i] = s += d[i];
    this.off = Float32Array.from(p.get('off'), (v) => v / 10); this.open = Float32Array.from(p.get('svf'), (v) => v / 255); this.rows = p.get('sky') as Uint8Array; this.from = m.from; this.step = m.step; this.count = m.count; this.per = m.per;
  }

  /** Height of the skyline in a compass direction, degrees. */
  skyline(i: number, azimuthDeg: number): number { const k = Math.round((azimuthDeg - this.from) / this.step); return k < 0 || k >= this.count ? 90 : this.rows[k * this.n + i] / this.per; }

  sunny(i: number, sun: { azimuthDeg: number; altitudeDeg: number }): boolean { return sun.altitudeDeg > LOWEST && sun.altitudeDeg > this.skyline(i, sun.azimuthDeg); }
}

const MIN = 60_000, STEP_MIN = 5;
export const sunOn = (at: number) => sunAt(new Date(at), LAT, LON);

/** The sun over a stretch of time in five-minute steps, once for all spots. */
export function sunPath(from: number, to: number) { const out: { at: number; azimuthDeg: number; altitudeDeg: number }[] = []; for (let t = from; t <= to; t += STEP_MIN * MIN) out.push({ at: t, ...sunOn(t) }); return out; }

export type SunSpell = { kind: 'until'; at: number } | { kind: 'from'; at: number } | { kind: 'none' };

/** When the sun leaves a spot that has it, or reaches one that has not. A chimney's shadow, one step long, does not count. */
export function sunSpell(s: Spots, i: number, path: ReturnType<typeof sunPath>): SunSpell {
  const on = path.map((q) => s.sunny(i, q)), now = on[0]; if (now) { for (let k = 1; k < on.length; k++) if (!on[k] && !on[k + 1]) return { kind: 'until', at: path[k].at }; return { kind: 'until', at: path[path.length - 1].at }; }
  for (let k = 1; k < on.length; k++) if (on[k] && on[k + 1]) return { kind: 'from', at: path[k].at }; return { kind: 'none' };
}

const DAY = 86_400_000;
/** The daylight of the day `at` falls on in Copenhagen: first and last minute the sun is over the horizon (-0.83 deg, refraction and its own radius). */
export function daylight(at: number): { rise: number; set: number } {
  const d = new Date(at).toLocaleDateString('en-CA', { timeZone: 'Europe/Copenhagen' }), noon = Date.parse(`${d}T11:10:00Z`); // the sun is highest within 17 minutes of this
  const edge = (dir: 1 | -1) => { let a = noon, b = noon + (dir * DAY) / 2; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (sunOn(m).altitudeDeg > -0.83) a = m; else b = m; } return a; };
  return { rise: edge(-1), set: edge(1) };
}
