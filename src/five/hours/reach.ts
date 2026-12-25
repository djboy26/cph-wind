import { Heap } from '../shared/heap';

/** Malawi in cells of 1/240 degree (about 460 m): people, and how fast one gets through each cell on foot, by bicycle and by vehicle. */
export const W = 816, H = 1896, STEP = 1 / 240, WEST = 32.6, NORTH = -9.3;
const CELL = (111.32 * STEP * (1 + Math.cos((13.3 * Math.PI) / 180))) / 2; // km, the mean of the two sides
export type Way = 'foot' | 'bike' | 'car';
const SCALE: Record<Way, number> = { foot: 40, bike: 15, car: 3 };
export interface Grid { people: Uint16Array; total: number; speed: Record<Way, Uint8Array> }

export function readGrid(buf: ArrayBuffer): Grid {
  const n = W * H, people = new Uint16Array(buf, 0, n); let total = 0; for (let i = 0; i < n; i++) total += people[i];
  const part = (k: number) => new Uint8Array(buf, n * (2 + k), n);
  return { people, total, speed: { foot: part(0), bike: part(1), car: part(2) } };
}
export const cellAt = (lon: number, lat: number) => { const x = Math.floor((lon - WEST) / STEP), y = Math.floor((NORTH - lat) / STEP); return x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x; };
export const lonOf = (c: number) => WEST + ((c % W) + 0.5) * STEP;
export const latOf = (c: number) => NORTH - (Math.floor(c / W) + 0.5) * STEP;

/** The closest cell that can be crossed, at most `far` cells away; -1 when there is none. */
export function solid(g: Grid, c: number, far = 6): number {
  if (c < 0) return -1; if (g.speed.foot[c]) return c; const x = c % W, y = (c - x) / W; let best = -1, d = Infinity;
  for (let j = Math.max(0, y - far); j <= Math.min(H - 1, y + far); j++) for (let i = Math.max(0, x - far); i <= Math.min(W - 1, x + far); i++) { const q = (i - x) ** 2 + (j - y) ** 2; if (q < d && g.speed.foot[j * W + i]) { d = q; best = j * W + i; } }
  return best;
}

const heap = new Heap();
/** Lowers `time` (minutes to a hospital) wherever a hospital in one of `sources` is quicker to reach, out to `most` minutes. Calls `on` for every cell it improves. */
export function spread(g: Grid, way: Way, sources: number[], time: Float32Array, most = Infinity, on?: (cell: number, before: number) => void) {
  const v = g.speed[way], k = (60 * CELL * SCALE[way]) / 2; heap.size = 0;
  const seen = on && new Map<number, number>();
  for (const c of sources) if (c >= 0 && time[c] > 0) { if (seen && !seen.has(c)) seen.set(c, time[c]); time[c] = 0; heap.push(0, c); }
  while (heap.size) {
    const c = heap.pop(), t = heap.cost; if (t > time[c]) continue; const x = c % W, y = (c - x) / W, a = 1 / v[c];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if ((!i && !j) || x + i < 0 || x + i >= W || y + j < 0 || y + j >= H) continue; const n = c + j * W + i; if (!v[n]) continue;
      const q = Math.fround(t + k * (a + 1 / v[n]) * (i && j ? Math.SQRT2 : 1)); if (q > most || q >= time[n]) continue; if (seen && !seen.has(n)) seen.set(n, time[n]); time[n] = q; heap.push(q, n);
    }
  }
  if (on && seen) for (const [c, before] of seen) on(c, before);
}
export const within = (g: Grid, time: Float32Array, most: number) => { let n = 0; for (let i = 0; i < time.length; i++) if (g.people[i] && time[i] <= most) n += g.people[i]; return n; };

/** People who would newly be within `most` minutes if a hospital stood in cell `c`. Leaves `time` as it was. */
export function gain(g: Grid, way: Way, time: Float32Array, c: number, most: number): number {
  let n = 0; const undo: number[] = []; spread(g, way, [c], time, most, (i, before) => { if (before > most) n += g.people[i]; undo.push(i, before); });
  for (let i = 0; i < undo.length; i += 2) time[undo[i]] = undo[i + 1]; return n;
}
/** A road runs through the cell: a hospital needs one. */
export const onRoad = (g: Grid, c: number) => g.speed.car[c] >= 30 * SCALE.car;
