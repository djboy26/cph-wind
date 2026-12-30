// src/tagsol/roofs.ts
// The roofs scripts/tagsol/roofs.py worked out, one 500 m square at a time: outline, yearly sun per square metre,
// and every panel that fits, the best first. Metres on the app's plane (src/ride/geo.ts).

import { dataUrl } from '../data/base';
import { readPack, type Pack } from '../ride/pack';

/** One panel: 1.134 x 1.762 m. */
export const PANEL_KW = 0.44;

export interface Plane { /** Which way it looks, degrees clockwise from north. */ asp: number; tilt: number; /** Size seen from above, along the eaves and down the slope. */ u: number; v: number }
export interface Roof {
  key: string; name: string; /** Its addresses: "Tomsgårdsvej 83", in capitals. */ doors: Set<string>; /** The map says people live here; otherwise it only looks that way. */ home: boolean; rings: Float32Array[]; box: [number, number, number, number]; floors: number; /** Middle height of the roof over the ground, and the ground it covers. */ top: number; foot: number;
  /** The scan's own grid: column c and row r lie at x = g[0] + c g[2] + r g[4], z = g[1] + c g[3] + r g[5]. */
  grid: number[]; w: number; h: number; /** kWh a year per kW of panel, in steps of 5; 0 is no roof. */ sun: Uint8Array;
  n: number; at: Float32Array; made: Float32Array; plane: Uint8Array; planes: Plane[];
}
interface Index { square: number; reach: number; kwp: number; unit: number; roofs: number; squares: string[] }

export function readRoofs(p: Pack, key: string, o: Index): Roof[] {
  const [i, j] = key.split('_').map(Number), ox = (i + 0.5) * o.square, oz = (j + 0.5) * o.square, names = p.meta.names as string[], doors = p.meta.doors as string[], g = (n: string) => p.get(n);
  const rings = g('rings'), rn = g('rn'), ring = g('ring'), grid = g('grid'), size = g('size'), sun = g('sun') as Uint8Array, mods = g('mods'), m = g('m'), my = g('my'), mp = g('mp') as Uint8Array, planes = g('planes'), pl = g('p');
  let r = 0, c = 0, s = 0, q = 0, k = 0;
  return names.map((name, b) => {
    const outline: Float32Array[] = [], box: Roof['box'] = [1e9, 1e9, -1e9, -1e9];
    for (let e = 0; e < rings[b]; e++, r++) { const a = new Float32Array(rn[r] * 2); for (let v = 0; v < rn[r]; v++, c++) { const x = (a[v * 2] = ox + ring[c * 2] / 20), z = (a[v * 2 + 1] = oz + ring[c * 2 + 1] / 20); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); } outline.push(a); }
    const G = [...grid.slice(b * 6, b * 6 + 6)]; G[0] += ox; G[1] += oz; const w = size[b * 2], h = size[b * 2 + 1], n = mods[b], at = new Float32Array(n * 2), made = new Float32Array(n);
    for (let v = 0; v < n; v++) { const a = m[(q + v) * 2] / 20, d = m[(q + v) * 2 + 1] / 20; at[v * 2] = G[0] + a * G[2] + d * G[4]; at[v * 2 + 1] = G[1] + a * G[3] + d * G[5]; made[v] = my[q + v] * o.unit; }
    // The scan's north is turned a little against the app's; the planes turn with it.
    const turn = (Math.atan2(G[3], G[2]) * 180) / Math.PI, list: Plane[] = Array.from({ length: planes[b] }, (_, v) => ({ asp: (((pl[(k + v) * 4] * 180) / Math.PI + turn) % 360 + 360) % 360, tilt: pl[(k + v) * 4 + 1], u: pl[(k + v) * 4 + 2], v: pl[(k + v) * 4 + 3] }));
    const out: Roof = { key: `${key}.${b}`, name, doors: new Set(doors[b].split(';').flatMap((d) => { const e = d.lastIndexOf(' '), s = d.slice(0, e).toUpperCase(); return d.slice(e + 1).split(',').map((n) => `${s} ${n}`); })), home: g('home')[b] === 1, rings: outline, box, floors: g('floors')[b], top: g('top')[b] / 10, foot: g('foot')[b], grid: G, w, h, sun: sun.subarray(s, s + w * h), n, at, made, plane: mp.slice(q, q + n), planes: list };
    s += w * h; q += n; k += planes[b]; return out;
  });
}

export function inside(rings: Float32Array[], x: number, z: number): boolean {
  let on = false; for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) on = !on; return on;
}
/** Metres from a point to the roof's outline, 0 inside. */
export function away(r: Pick<Roof, 'rings'>, x: number, z: number): number {
  if (inside(r.rings, x, z)) return 0; let best = 1e9; const a = r.rings[0];
  for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) { const dx = a[i] - a[j], dz = a[i + 1] - a[j + 1], t = Math.max(0, Math.min(1, ((x - a[j]) * dx + (z - a[j + 1]) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(a[j] + dx * t - x, a[j + 1] + dz * t - z)); } return best;
}

/** An address stands at its door, never far from its own wall. */
const NEAR = 14;

export class Roofs {
  private index: Promise<Index> | null = null; private readonly got = new Map<string, Promise<Roof[]>>();
  private meta() { return (this.index ??= fetch(dataUrl('tagsol/index.json')).then((r) => { if (!r.ok) throw new Error(`roofs: HTTP ${r.status}`); return r.json() as Promise<Index>; }).catch((e: unknown) => { this.index = null; throw e; })); }
  /** Every roof that may touch a circle. */
  async around(x: number, z: number, r: number): Promise<Roof[]> {
    const o = await this.meta(), R = r + o.reach, have = new Set(o.squares), want: Promise<Roof[]>[] = [];
    for (let i = Math.floor((x - R) / o.square); i <= Math.floor((x + R) / o.square); i++) for (let j = Math.floor((z - R) / o.square); j <= Math.floor((z + R) / o.square); j++) {
      const k = `${i}_${j}`; if (!have.has(k)) continue; let p = this.got.get(k); if (!p) { p = readPack(dataUrl(`tagsol/${k}.bin.gz`)).then((f) => readRoofs(f, k, o)); p.catch(() => this.got.delete(k)); this.got.set(k, p); } want.push(p);
    }
    return (await Promise.all(want)).flat().filter((q) => q.box[0] < x + r && q.box[2] > x - r && q.box[1] < z + r && q.box[3] > z - r);
  }
  async at(x: number, z: number, door?: string): Promise<Roof | null> {
    // An address belongs to its own building. The neighbour's roof is no answer, however near.
    if (door) { const d = door.toUpperCase(); return (await this.around(x, z, 40)).filter((r) => r.doors.has(d)).sort((a, b) => away(a, x, z) - away(b, x, z))[0] ?? null; }
    let best: Roof | null = null, d = NEAR; for (const q of await this.around(x, z, NEAR)) { const e = away(q, x, z); if (e < d) { d = e; best = q; } } return best;
  }
}
