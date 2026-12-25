import { Heap } from '../shared/heap';

/** The walking streets as a graph. Distances in metres, positions in degrees. */
export interface Streets { nodes: number; edges: number; a: Uint32Array; b: Uint32Array; len: Float32Array; name: Uint16Array; from: Uint32Array; x: Float32Array; y: Float32Array; nx: Float32Array; ny: Float32Array; first: Uint32Array; next: Uint32Array }
export const BOX = { w: 12.44, s: 55.6, e: 12.68, n: 55.735 };
/** An easy pace: 4 km an hour. Older adults commonly walk slower than the 5 km an hour that route planners use. */
export const PACE = 4000 / 60;
const KX = 111320 * Math.cos((55.67 * Math.PI) / 180), KY = 111320;

export function readStreets(buf: ArrayBuffer): Streets {
  const [nodes, edges, pts] = new Uint32Array(buf, 0, 3); let o = 12;
  const u4 = (n: number) => { const r = new Uint32Array(buf.slice(o, o + n * 4)); o += n * 4; return r; }, u2 = (n: number) => { const r = new Uint16Array(buf.slice(o, o + n * 2)); o += n * 2; return r; };
  const a = u4(edges), b = u4(edges), dm = u2(edges), name = u2(edges), cnt = u2(edges), qx = u2(pts), qy = u2(pts);
  const from = new Uint32Array(edges + 1), x = new Float32Array(pts), y = new Float32Array(pts), len = Float32Array.from(dm, (v) => v / 10), nx = new Float32Array(nodes), ny = new Float32Array(nodes), first = new Uint32Array(nodes + 1), next = new Uint32Array(edges * 2);
  for (let i = 0; i < pts; i++) { x[i] = BOX.w + (qx[i] / 65535) * (BOX.e - BOX.w); y[i] = BOX.s + (qy[i] / 65535) * (BOX.n - BOX.s); }
  for (let e = 0; e < edges; e++) { from[e + 1] = from[e] + cnt[e]; const p = from[e], q = from[e + 1] - 1; nx[a[e]] = x[p]; ny[a[e]] = y[p]; nx[b[e]] = x[q]; ny[b[e]] = y[q]; first[a[e] + 1]++; first[b[e] + 1]++; }
  for (let i = 0; i < nodes; i++) first[i + 1] += first[i];
  const at = first.slice(); for (let e = 0; e < edges; e++) { next[at[a[e]]++] = e; next[at[b[e]]++] = e; }
  return { nodes, edges, a, b, len, name, from, x, y, nx, ny, first, next };
}

export function nearest(s: Streets, lon: number, lat: number): number {
  let best = 0, d = Infinity;
  for (let i = 0; i < s.nodes; i++) { const u = (s.nx[i] - lon) * KX, v = (s.ny[i] - lat) * KY, q = u * u + v * v; if (q < d) { d = q; best = i; } }
  return best;
}

/** Metres from every corner to the closest of `sources`, along the streets. */
export function reach(s: Streets, sources: number[]): Float32Array {
  const d = new Float32Array(s.nodes).fill(Infinity), h = new Heap();
  for (const n of sources) { d[n] = 0; h.push(0, n); }
  while (h.size) { const n = h.pop(), c = h.cost; if (c > d[n]) continue; for (let i = s.first[n]; i < s.first[n + 1]; i++) { const e = s.next[i], m = s.a[e] === n ? s.b[e] : s.a[e], q = Math.fround(c + s.len[e]); if (q < d[m]) { d[m] = q; h.push(q, m); } } }
  return d;
}

/** The farthest any point of a street piece is from a toilet, in metres. */
export const worst = (s: Streets, far: Float32Array, e: number) => (far[s.a[e]] + far[s.b[e]] + s.len[e]) / 2;

export interface Walk { edges: number[]; nodes: number[]; metres: number; worst: number }
/** Shortest walk from one corner to another that never gets farther than `leash` metres from a toilet; null when there is none. */
export function walk(s: Streets, far: Float32Array, from: number, to: number, leash = Infinity): Walk | null {
  const d = new Float32Array(s.nodes).fill(Infinity), by = new Int32Array(s.nodes).fill(-1), h = new Heap(); d[from] = 0; h.push(0, from);
  while (h.size) {
    const n = h.pop(), c = h.cost; if (n === to) break; if (c > d[n]) continue;
    for (let i = s.first[n]; i < s.first[n + 1]; i++) { const e = s.next[i]; if (worst(s, far, e) > leash) continue; const m = s.a[e] === n ? s.b[e] : s.a[e], q = Math.fround(c + s.len[e]); if (q < d[m]) { d[m] = q; by[m] = e; h.push(q, m); } }
  }
  if (d[to] === Infinity) return null;
  const edges: number[] = [], nodes = [to]; let n = to, w = far[to];
  while (n !== from) { const e = by[n]; edges.push(e); w = Math.max(w, worst(s, far, e)); n = s.a[e] === n ? s.b[e] : s.a[e]; nodes.push(n); }
  return { edges: edges.reverse(), nodes: nodes.reverse(), metres: d[to], worst: w };
}

/** The shortest leash, in metres, on which the two corners can be joined at all: the walk whose worst moment is mildest. */
export function shortestLeash(s: Streets, far: Float32Array, from: number, to: number): number {
  const d = new Float32Array(s.nodes).fill(Infinity), h = new Heap(); d[from] = far[from]; h.push(far[from], from);
  while (h.size) { const n = h.pop(), c = h.cost; if (n === to) return c; if (c > d[n]) continue; for (let i = s.first[n]; i < s.first[n + 1]; i++) { const e = s.next[i], m = s.a[e] === n ? s.b[e] : s.a[e], q = Math.fround(Math.max(c, worst(s, far, e))); if (q < d[m]) { d[m] = q; h.push(q, m); } } }
  return Infinity;
}

/** A walk as a line, each point with its own distance to a toilet. */
export function line(s: Streets, far: Float32Array, w: Walk): { path: [number, number][]; far: number[] } {
  const path: [number, number][] = [], f: number[] = [];
  w.edges.forEach((e, k) => {
    const back = s.a[e] !== w.nodes[k], p = s.from[e], q = s.from[e + 1], fa = far[back ? s.b[e] : s.a[e]], fb = far[back ? s.a[e] : s.b[e]]; let run = 0;
    for (let i = 0; i < q - p; i++) {
      const j = back ? q - 1 - i : p + i; if (i) { const l = back ? j + 1 : j - 1; run += Math.hypot((s.x[j] - s.x[l]) * KX, (s.y[j] - s.y[l]) * KY); }
      if (k && !i) continue; path.push([s.x[j], s.y[j]]); f.push(Math.min(fa + run, fb + Math.max(0, s.len[e] - run)));
    }
  });
  return { path, far: f };
}

/** Ends of every straight piece of street with their distances, ready for drawing. */
export function pieces(s: Streets) {
  let n = 0; for (let e = 0; e < s.edges; e++) n += s.from[e + 1] - s.from[e] - 1;
  const p = new Float32Array(n * 2), q = new Float32Array(n * 2), edge = new Uint32Array(n), r0 = new Float32Array(n), r1 = new Float32Array(n); let k = 0;
  for (let e = 0; e < s.edges; e++) { let run = 0; for (let i = s.from[e] + 1; i < s.from[e + 1]; i++, k++) { p[2 * k] = s.x[i - 1]; p[2 * k + 1] = s.y[i - 1]; q[2 * k] = s.x[i]; q[2 * k + 1] = s.y[i]; edge[k] = e; r0[k] = run; run += Math.hypot((s.x[i] - s.x[i - 1]) * KX, (s.y[i] - s.y[i - 1]) * KY); r1[k] = run; } }
  return { n, p, q, edge, r0, r1 };
}
