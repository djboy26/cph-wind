// src/ride/windField.ts
// The street wind at any point of the plane, from the pieces the wind worker computed.

import { FIELD_STRIDE } from './windWorker';

const CELL = 48;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export interface LocalWind { /** Air velocity, m/s. */ vx: number; vz: number; speed: number; onStreet: boolean }

export class WindField {
  private grid = new Map<number, number[]>();
  private readonly data: Float32Array;
  /** Open-air fallback: 0.6 of the 10 m wind, as on a street without walls. */
  private readonly open: LocalWind;

  constructor(data: Float32Array, wind: { speedMs: number; directionDeg: number }) {
    this.data = data;
    const t = ((wind.directionDeg + 180) * Math.PI) / 180, v = wind.speedMs * 0.6;
    this.open = { vx: Math.sin(t) * v, vz: -Math.cos(t) * v, speed: v, onStreet: false };
    for (let k = 0; k < data.length; k += FIELD_STRIDE) {
      const r = data[k + 3] / 2 + 14, x = data[k], z = data[k + 1];
      for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
        for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
          const q = key(i, j), l = this.grid.get(q);
          if (l) l.push(k); else this.grid.set(q, [k]);
        }
    }
  }

  /** The wind of the street the point is on (nearest axis wins), else the open-air wind. */
  at(x: number, z: number): LocalWind {
    const near = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!near) return this.open;
    const d = this.data;
    let best = -1, bestD = Infinity;
    for (const k of near) {
      const s = Math.sin(d[k + 2]), c = -Math.cos(d[k + 2]), ox = x - d[k], oz = z - d[k + 1];
      if (Math.abs(ox * s + oz * c) > d[k + 3] / 2 + 2) continue;
      const cross = -ox * c + oz * s; // + to the right of the bearing
      if (cross > Math.min(d[k + 5], 14) || -cross > Math.min(d[k + 4], 14)) continue;
      if (Math.abs(cross) < bestD) { bestD = Math.abs(cross); best = k; }
    }
    if (best < 0) return this.open;
    const f = d[best + 6], v = d[best + 7];
    return { vx: Math.sin(f) * v, vz: -Math.cos(f) * v, speed: v, onStreet: true };
  }
}
