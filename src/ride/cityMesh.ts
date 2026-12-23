// src/ride/cityMesh.ts
// One detail tile's arrays into two meshes: the ground (streets, kerbs, quays, parks) and the
// buildings (walls, roofs). Pure and DOM-free, so it runs in a worker and in tests.

import earcut from 'earcut';
import type { Pack } from './pack';

export interface MeshData {
  position: Float32Array;
  normal: Int8Array;
  /** Four bytes a vertex. Ground: surface index. Buildings: rgb and facade style (7 = roof tile, 8 = other roof). */
  color: Uint8Array;
  /** Buildings only: window grid (bays, floors), 0 where there are no windows. */
  bay?: Float32Array;
  index: Uint32Array;
}
export interface TileMesh { ground: MeshData; buildings: MeshData; trees: Float32Array; lamps: Float32Array; /** Parked bicycles: x, z, heading. */ parked: Float32Array; /** One byte a square metre: 1 on a cycle track. Row by row from the tile's north-west corner. */ track: Uint8Array }

/** Surfaces in the order build.py numbers them, then the ones made here. */
export const SURFACES = ['asphalt', 'track', 'walk', 'cobble', 'ground', 'grass', 'gravel', 'pier', 'sand', 'pitch', 'kerb', 'quay', 'rail', 'paint'] as const;
const KERB = 10, QUAY = 11, RAIL = 12, PAINT = 13;
export const ROOF_TILE = 7, ROOF_OTHER = 8;
/** Modelled detail (rich tiles): a window in its opening, stone trim, sheet metal. */
export const PANE = 9, TRIM = 10, METAL = 11;
const LAYER_Y = [0, 0.07, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12];
export const WATER_Y = -1.6;

class Builder {
  p: number[] = []; n: number[] = []; c: number[] = []; b: number[] = []; i: number[] = [];
  get count() { return this.p.length / 3; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: ArrayLike<number>, u = 0, v = 0) {
    this.p.push(x, y, z); this.n.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127));
    this.c.push(c[0], c[1], c[2], c[3] ?? 0); this.b.push(u, v);
  }
  /** A quad a-b-c-d facing n, whichever way round its corners come. */
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], col: ArrayLike<number>, uv?: number[]) {
    const o = this.count;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const f = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0;
    [a, b, c, d].forEach((q, k) => this.vert(q[0], q[1], q[2], n[0], n[1], n[2], col, uv?.[k * 2], uv?.[k * 2 + 1]));
    if (f) this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); else this.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  /** Flat polygon with holes at height y, facing up. */
  cap(rings: number[][], y: number, col: ArrayLike<number>) {
    const flat: number[] = [], holes: number[] = [];
    rings.forEach((r, k) => { if (k) holes.push(flat.length / 2); for (const q of r) flat.push(q); });
    const o = this.count, t = earcut(flat, holes);
    for (let k = 0; k < flat.length; k += 2) this.vert(flat[k], y, flat[k + 1], 0, 1, 0, col);
    for (let k = 0; k < t.length; k += 3) this.up(o + t[k], o + t[k + 1], o + t[k + 2]);
  }
  up(a: number, b: number, c: number) {
    const P = this.p;
    const cr = (P[b * 3] - P[a * 3]) * (P[c * 3 + 2] - P[a * 3 + 2]) - (P[b * 3 + 2] - P[a * 3 + 2]) * (P[c * 3] - P[a * 3]);
    if (cr < 0) this.i.push(a, b, c); else this.i.push(a, c, b);
  }
  done(withBay: boolean): MeshData {
    return { position: Float32Array.from(this.p), normal: Int8Array.from(this.n), color: Uint8Array.from(this.c), bay: withBay ? Float32Array.from(this.b) : undefined, index: Uint32Array.from(this.i) };
  }
}

function ground(t: Pack): MeshData {
  const B = new Builder();
  for (let l = 0; l < 10; l++) {
    const v = t.get(`p${l}`), ix = t.get(`i${l}`), o = B.count, c = [l, 0, 0];
    for (let k = 0; k < v.length; k += 2) B.vert(v[k] / 100, LAYER_Y[l], v[k + 1] / 100, 0, 1, 0, c);
    for (let k = 0; k < ix.length; k += 3) B.up(o + ix[k], o + ix[k + 1], o + ix[k + 2]);
  }
  const line = (a: ArrayLike<number>, k: number) => {
    const x0 = a[k] / 100, z0 = a[k + 1] / 100, x1 = a[k + 2] / 100, z1 = a[k + 3] / 100, L = Math.hypot(x1 - x0, z1 - z0) || 1;
    return { x0, z0, x1, z1, L, ox: (z1 - z0) / L, oz: -(x1 - x0) / L }; // o: away from the surface the edge belongs to
  };
  const kerb = t.get('kerb'), kh = t.get('kerbh');
  for (let k = 0, j = 0; k < kerb.length; k += 4, j += 2) {
    const e = line(kerb, k), y0 = kh[j] / 100, y1 = kh[j + 1] / 100, c = [KERB, 0, 0], w = 0.2;
    B.quad([e.x0, y0, e.z0], [e.x1, y0, e.z1], [e.x1, y1, e.z1], [e.x0, y1, e.z0], [-e.ox, 0, -e.oz], c);
    B.quad([e.x0, y1 + 0.006, e.z0], [e.x1, y1 + 0.006, e.z1], [e.x1 + e.ox * w, y1 + 0.006, e.z1 + e.oz * w], [e.x0 + e.ox * w, y1 + 0.006, e.z0 + e.oz * w], [0, 1, 0], c);
  }
  const mark = t.get('mark');
  for (let k = 0; k < mark.length; k += 5) {
    const x = mark[k] / 100, z = mark[k + 1] / 100, l = mark[k + 2] / 100, w = mark[k + 3] / 100, a = mark[k + 4] / 5000, cx = Math.cos(a), sz = Math.sin(a);
    const at = (i: number, j: number) => [x + cx * l * i - sz * w * j, 0.012, z + sz * l * i + cx * w * j];
    B.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), [0, 1, 0], [PAINT, 0, 0]);
  }
  const quay = t.get('quay');
  for (let k = 0; k < quay.length; k += 4) {
    const e = line(quay, k), c = [QUAY, 0, 0], w = 0.5;
    B.quad([e.x0, 0.12, e.z0], [e.x1, 0.12, e.z1], [e.x1, WATER_Y - 0.6, e.z1], [e.x0, WATER_Y - 0.6, e.z0], [e.ox, 0, e.oz], c);
    B.quad([e.x0, 0.13, e.z0], [e.x1, 0.13, e.z1], [e.x1 - e.ox * w, 0.13, e.z1 - e.oz * w], [e.x0 - e.ox * w, 0.13, e.z0 - e.oz * w], [0, 1, 0], c);
  }
  const rail = t.get('rail');
  for (let k = 0; k < rail.length; k += 4) {
    const e = line(rail, k), c = [RAIL, 0, 0];
    B.quad([e.x0, 0.12, e.z0], [e.x1, 0.12, e.z1], [e.x1, -0.7, e.z1], [e.x0, -0.7, e.z0], [e.ox, 0, e.oz], [QUAY, 0, 0]);
    for (const s of [1, -1]) {
      B.quad([e.x0, 1.0, e.z0], [e.x1, 1.0, e.z1], [e.x1, 1.1, e.z1], [e.x0, 1.1, e.z0], [e.ox * s, 0, e.oz * s], c);
      const n = Math.max(1, Math.round(e.L / 1.6));
      for (let q = 0; q < n; q++) {
        const f = (q + 0.5) / n, x = e.x0 + (e.x1 - e.x0) * f, z = e.z0 + (e.z1 - e.z0) * f, tx = -e.oz * 0.03, tz = e.ox * 0.03;
        B.quad([x - tx, 0.12, z - tz], [x + tx, 0.12, z + tz], [x + tx, 1.02, z + tz], [x - tx, 1.02, z - tz], [e.ox * s, 0, e.oz * s], c);
      }
    }
  }
  return B.done(false);
}

const PARTY = 1;
const BAY_M = [2.5, 2.7, 2.7, 3.2, 0, 3.0, 3.0]; // by facade style; 0 = no windows
const FLOOR_M = 3.15;

type RGBA = ArrayLike<number>;
const rnd = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** One street front with its openings cut out: reveals, sills, panes set back, a cornice, shopfronts, a downpipe. */
function facade(B: Builder, x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, base: number, H: number, bays: number, floors: number, style: number, wall: RGBA, seed: number) {
  const L = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / L, tz = (z1 - z0) / L, bw = L / bays, fh = (H - base) / floors;
  const P = (u: number, y: number, o: number) => [x0 + tx * u + nx * o, y, z0 + tz * u + nz * o];
  const N = [nx, 0, nz], T = [tx, 0, tz], T_ = [-tx, 0, -tz], UP = [0, 1, 0], DN = [0, -1, 0];
  const flat = (u0: number, u1: number, y0: number, y1: number, o: number, c: RGBA, n = N) => { if (u1 - u0 > 0.004 && y1 - y0 > 0.004) B.quad(P(u0, y0, o), P(u1, y0, o), P(u1, y1, o), P(u0, y1, o), n, c); };
  /** A ledge standing proud of the wall between two heights. */
  const ledge = (u0: number, u1: number, y0: number, y1: number, d: number, c: RGBA) => {
    flat(u0, u1, y0, y1, d, c); B.quad(P(u0, y1, 0), P(u1, y1, 0), P(u1, y1, d), P(u0, y1, d), UP, c); B.quad(P(u0, y0, 0), P(u1, y0, 0), P(u1, y0, d), P(u0, y0, d), DN, c);
    B.quad(P(u0, y0, 0), P(u0, y0, d), P(u0, y1, d), P(u0, y1, 0), T_, c); B.quad(P(u1, y0, 0), P(u1, y0, d), P(u1, y1, d), P(u1, y1, 0), T, c);
  };
  const pale = 150 + rnd(seed, 1) * 45, trim: RGBA = [pale, pale * 0.97, pale * 0.91, TRIM], modern = style === 3, brick = style === 1 || style === 2 || style === 6;
  const shop = !modern && style !== 6 && floors > 2 && L > 5 && rnd(seed, 2) > 0.42, tall = !modern && rnd(seed, 3) > 0.35;
  const deep = modern ? 0.10 : 0.17, shopHue = [[46, 52, 50], [30, 44, 40], [58, 40, 36], [70, 70, 66], [32, 36, 44]][Math.floor(rnd(seed, 4) * 5)];
  for (let f = 0; f < floors; f++) {
    const y0 = base + f * fh, ground = f === 0, front = ground && shop;
    const hw = Math.min(bw * 0.5 - 0.16, modern ? bw * 0.42 : front ? bw * 0.41 : tall ? 0.54 : 0.60);
    let lo = modern ? 0.62 : front ? 0.55 : tall ? 0.68 : 0.86, hi = fh - (modern ? 0.36 : front ? 0.55 : 0.52); if (hi - lo < 0.7) { lo = fh * 0.25; hi = fh * 0.86; }
    const c: RGBA = front ? [...shopHue, TRIM] : wall;
    const door = ground ? Math.floor(rnd(seed, 5) * bays) : -1;
    flat(0, L, y0 + hi, y0 + fh, 0, wall);
    for (let b = 0; b <= bays; b++) flat(b ? (b - 0.5) * bw + hw : 0, b < bays ? (b + 0.5) * bw - hw : L, y0, y0 + hi, 0, c); // piers
    for (let b = 0; b < bays; b++) {
      const u = (b + 0.5) * bw, isDoor = b === door, l = isDoor ? 0.06 : lo, dw = isDoor ? Math.min(hw, 0.62) : hw;
      if (isDoor && dw < hw) { flat(u - hw, u - dw, y0, y0 + hi, 0, c); flat(u + dw, u + hw, y0, y0 + hi, 0, c); }
      const a0 = u - dw, a1 = u + dw, b0 = y0 + l, b1 = y0 + hi; flat(a0, a1, y0, b0, 0, c);
      B.quad(P(a0, b0, 0), P(a0, b0, -deep), P(a0, b1, -deep), P(a0, b1, 0), T, c); B.quad(P(a1, b0, 0), P(a1, b0, -deep), P(a1, b1, -deep), P(a1, b1, 0), T_, c);
      B.quad(P(a0, b1, 0), P(a1, b1, 0), P(a1, b1, -deep), P(a0, b1, -deep), DN, c); B.quad(P(a0, b0, 0), P(a1, b0, 0), P(a1, b0, -deep), P(a0, b0, -deep), UP, c);
      const h2 = (b1 - b0) / 2, kind = isDoor ? 2 : front ? 1 : modern ? 3 : 0;
      B.quad(P(a0, b0, -deep), P(a1, b0, -deep), P(a1, b1, -deep), P(a0, b1, -deep), N, [Math.round(dw * 100), Math.round(h2 * 100), Math.floor(rnd(seed + b, f + 9) * 63) * 4 + kind, PANE], [-dw, -h2, dw, -h2, dw, h2, -dw, h2]);
      if (!modern && !isDoor) ledge(a0 - 0.07, a1 + 0.07, b0 - 0.09, b0, 0.07, front ? c : trim);
      if (!modern && !front && !brick && f > 0) { ledge(a0 - 0.13, a0, b0, b1 + 0.13, 0.035, trim); ledge(a1, a1 + 0.13, b0, b1 + 0.13, 0.035, trim); ledge(a0, a1, b1, b1 + 0.13, 0.035, trim); if (f === 1 && tall) ledge(a0 - 0.2, a1 + 0.2, b1 + 0.24, b1 + 0.36, 0.16, trim); }
    }
  }
  if (floors > 1 && !modern) ledge(0, L, base + fh - 0.14, base + fh + 0.04, 0.06, trim);
  if (H - base > 5) { ledge(0, L, H - 0.34, H - 0.16, 0.12, trim); ledge(0, L, H - 0.16, H + 0.02, 0.26, trim); }
  if (H - base > 5 && L > 5) { const m: RGBA = [92, 95, 96, METAL]; ledge(0.12, 0.23, base + 0.1, H - 0.3, 0.13, m); }
}

/** A dormer standing in a roof slope that rises R over `run` from an eave at height H. */
function dormer(B: Builder, x: number, z: number, nx: number, nz: number, H: number, R: number, run: number, roof: RGBA, seed: number) {
  const s = R / run, back = 0.55, w = 0.68, y0 = H + back * s, y1 = Math.min(y0 + 1.75, H + R - 0.25); if (y1 - y0 < 1.1) return;
  const deep = (y1 - H) / s, tx = -nz, tz = nx, P = (u: number, y: number, i: number) => [x + tx * u - nx * i, y, z + tz * u - nz * i], m: RGBA = [104, 108, 110, METAL], N = [nx, 0, nz], h2 = (y1 - y0) / 2;
  B.quad(P(-w, y0, back), P(w, y0, back), P(w, y1, back), P(-w, y1, back), N, [w * 100, Math.round(h2 * 100), Math.floor(rnd(seed, 3) * 63) * 4, PANE], [-w, -h2, w, -h2, w, h2, -w, h2]);
  for (const g of [-1, 1]) { const o = B.count; for (const q of [P(w * g, y0, back), P(w * g, y1, back), P(w * g, y1, deep)]) B.vert(q[0], q[1], q[2], tx * g, 0, tz * g, m); if ((g > 0)) B.i.push(o, o + 1, o + 2); else B.i.push(o, o + 2, o + 1); }
  B.quad(P(-w - 0.1, y1, back - 0.14), P(w + 0.1, y1, back - 0.14), P(w + 0.1, y1 + 0.12, deep + 0.1), P(-w - 0.1, y1 + 0.12, deep + 0.1), [0, 1, 0], m);
  B.quad(P(-w - 0.1, y1 - 0.12, back - 0.14), P(w + 0.1, y1 - 0.12, back - 0.14), P(w + 0.1, y1, back - 0.14), P(-w - 0.1, y1, back - 0.14), N, m);
  void roof;
}

function block(B: Builder, x: number, z: number, tx: number, tz: number, a: number, b: number, y0: number, y1: number, c: RGBA) {
  const nx = tz, nz = -tx, P = (i: number, j: number, y: number) => [x + tx * a * i + nx * b * j, y, z + tz * a * i + nz * b * j];
  B.quad(P(-1, 1, y0), P(1, 1, y0), P(1, 1, y1), P(-1, 1, y1), [nx, 0, nz], c); B.quad(P(-1, -1, y0), P(1, -1, y0), P(1, -1, y1), P(-1, -1, y1), [-nx, 0, -nz], c);
  B.quad(P(1, -1, y0), P(1, 1, y0), P(1, 1, y1), P(1, -1, y1), [tx, 0, tz], c); B.quad(P(-1, -1, y0), P(-1, 1, y0), P(-1, 1, y1), P(-1, -1, y1), [-tx, 0, -tz], c);
  B.quad(P(-1, -1, y1), P(1, -1, y1), P(1, 1, y1), P(-1, 1, y1), [0, 1, 0], c);
}

/** What stands on a flat roof: plant rooms, ducts, rooflights. */
function plant(B: Builder, A: number[], y: number, seed: number) {
  let area = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const n = A.length / 2, inside = (x: number, z: number) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) if (A[i * 2 + 1] > z !== A[j * 2 + 1] > z && x < ((A[j * 2] - A[i * 2]) * (z - A[i * 2 + 1])) / (A[j * 2 + 1] - A[i * 2 + 1]) + A[i * 2]) c = !c; return c; };
  let lx = 1, lz = 0, L = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = A[j * 2] - A[i * 2], dz = A[j * 2 + 1] - A[i * 2 + 1], l = Math.hypot(dx, dz); area += A[i * 2] * A[j * 2 + 1] - A[j * 2] * A[i * 2 + 1]; if (l > L) { L = l; lx = dx / l; lz = dz / l; } x0 = Math.min(x0, A[i * 2]); x1 = Math.max(x1, A[i * 2]); z0 = Math.min(z0, A[i * 2 + 1]); z1 = Math.max(z1, A[i * 2 + 1]); }
  area = Math.abs(area) / 2; if (area < 90) return;
  for (let q = 0, m = Math.min(26, 2 + Math.floor(area / 90)); q < m; q++) {
    const x = x0 + (x1 - x0) * rnd(seed + q, 11), z = z0 + (z1 - z0) * rnd(seed + q, 23), r = rnd(seed + q, 31), big = area > 500 && r > 0.8, a = big ? 1.6 + r * 2 : 0.4 + rnd(q, seed) * 0.7, b = big ? 1.4 + r : 0.35 + rnd(q, seed + 2) * 0.5, h = big ? 2.2 : 0.35 + r * 0.9;
    if (![[a, b], [-a, b], [a, -b], [-a, -b]].every(([i, j]) => inside(x + lx * i * 1.5 + lz * j * 1.5, z + lz * i * 1.5 - lx * j * 1.5))) continue;
    const g = 120 + rnd(q, 5) * 70; block(B, x, z, lx, lz, a, b, y - 0.05, y + h, [g, g + 2, g + 3, METAL]);
  }
}

function buildings(t: Pack, rich: boolean, way?: Float32Array): MeshData {
  const B = new Builder();
  /** Windows are modelled only on walls a rider passes; without a way, everywhere (the film). */
  const passed = (x: number, z: number) => { if (!way) return true; for (let i = 0; i < way.length; i += 2) if (Math.abs(way[i] - x) < 38 && Math.abs(way[i + 1] - z) < 38) return true; return false; };
  const h = t.get('bh'), s = t.get('bs'), rn = t.get('brn'), bp = t.get('bp'), bf = t.get('bf'), bi = t.get('bi');
  let ring = 0, pt = 0, ip = 0;
  for (let k = 0, o = 0; o < s.length; k++, o += 11) {
    const H = h[k * 3] / 10, Y0 = h[k * 3 + 1] / 10, R = h[k * 3 + 2] / 10;
    const style = s[o], typ = s[o + 1], wall = [s[o + 3], s[o + 4], s[o + 5], style], roof = [s[o + 6], s[o + 7], s[o + 8], typ === 1 ? ROOF_TILE : ROOF_OTHER], nr = s[o + 9], hasIns = s[o + 10] === 1;
    const base = Y0 > 0 ? Y0 : 0;
    const outer: number[][] = [], inner: number[][] = [];
    const floors = Math.max(1, Math.round((H - base) / FLOOR_M)), bayM = BAY_M[style] ?? 0;
    for (let r = 0; r < nr; r++) {
      const n = rn[ring++], A: number[] = [], Q: number[] = [];
      for (let q = 0; q < n; q++) {
        A.push(bp[(pt + q) * 2] / 100, bp[(pt + q) * 2 + 1] / 100);
        if (hasIns) Q.push(bi[(ip + q) * 2] / 100, bi[(ip + q) * 2 + 1] / 100);
      }
      for (let q = 0; q < n; q++) {
        const j = (q + 1) % n, x0 = A[q * 2], z0 = A[q * 2 + 1], x1 = A[j * 2], z1 = A[j * 2 + 1], L = Math.hypot(x1 - x0, z1 - z0);
        if (L < 0.02) continue;
        const nx = (z1 - z0) / L, nz = -(x1 - x0) / L, party = (bf[pt + q] & PARTY) === 1;
        const bays = party || !bayM || H - base < 2.6 || L < 1.7 ? 0 : Math.max(1, Math.round(L / bayM));
        const seed = k * 7.13 + q * 1.7 + H, model = rich && bays > 0 && L / bays > 1.5 && passed((x0 + x1) / 2, (z0 + z1) / 2);
        if (model) facade(B, x0, z0, x1, z1, nx, nz, base, H, bays, floors, style, wall, k * 3.77 + H);
        else B.quad([x0, base, z0], [x1, base, z1], [x1, H, z1], [x0, H, z0], [nx, 0, nz], wall, bays ? [0, 0, bays, 0, bays, floors, 0, floors] : undefined);
        if (hasIns) {
          const a = [Q[q * 2], H + R, Q[q * 2 + 1]], b = [Q[j * 2], H + R, Q[j * 2 + 1]];
          if (party) {
            B.quad([x0, H, z0], [x1, H, z1], b, a, [nx, 0, nz], wall);
            if (rich && L > 5 && R > 1.5) block(B, (a[0] + b[0]) / 2 - nx * 0.45, (a[2] + b[2]) / 2 - nz * 0.45, (x1 - x0) / L, (z1 - z0) / L, 0.3 + rnd(k, 5) * 0.5, 0.3, H + R * 0.6, H + R + 0.9 + rnd(k, 6) * 0.9, [132, 78, 60, 1]);
          }
          else {
            const run = Math.max(0.05, Math.abs((a[0] - x0) * nx + (a[2] - z0) * nz)), l = Math.hypot(run, R);
            // The eaves stand 25 cm proud of the wall: one thin line of shadow that says "roof".
            const e = 0.25, d = (e * R) / run;
            B.quad([x0 + nx * e, H - d * 0.4, z0 + nz * e], [x1 + nx * e, H - d * 0.4, z1 + nz * e], b, a, [(nx * R) / l, run / l, (nz * R) / l], roof);
            if (model && R > 2 && R / run > 0.62 && L > 4 && run < 9 && rnd(k, 8) > 0.25) for (let b2 = 1; b2 < bays - 0.5; b2 += 2) { const g = (b2 + 0.5) / bays; dormer(B, x0 + (x1 - x0) * g, z0 + (z1 - z0) * g, nx, nz, H, R, run, roof, seed + b2); }
          }
        }
      }
      pt += n; if (hasIns) ip += n;
      outer.push(A); inner.push(Q);
    }
    if (typ === 5 || typ === 6) {
      const A = outer[0], n = A.length / 2;
      let cx = 0, cz = 0; for (let q = 0; q < n; q++) { cx += A[q * 2] / n; cz += A[q * 2 + 1] / n; }
      const steps = typ === 5 ? 7 : 1;
      const at = (k2: number) => (typ === 5 ? [Math.cos((k2 / steps) * Math.PI / 2), Math.sin((k2 / steps) * Math.PI / 2)] : [1 - k2, k2]);
      for (let k2 = 0; k2 < steps; k2++) {
        const [r0, y0] = at(k2), [r1, y1] = at(k2 + 1);
        for (let q = 0; q < n; q++) {
          const j = (q + 1) % n, P = (i: number, r: number, y: number) => [cx + (A[i * 2] - cx) * r, H + y * R, cz + (A[i * 2 + 1] - cz) * r];
          const m = [(A[q * 2] + A[j * 2]) / 2 - cx, (A[q * 2 + 1] + A[j * 2 + 1]) / 2 - cz], ml = Math.hypot(m[0], m[1]) || 1;
          const dy = (y1 - y0) * R, dr = (r0 - r1) * ml, l = Math.hypot(dy, dr) || 1;
          B.quad(P(q, r0, y0), P(j, r0, y0), P(j, r1, y1), P(q, r1, y1), [(m[0] / ml) * (dy / l), dr / l, (m[1] / ml) * (dy / l)], roof);
        }
      }
    } else {
      B.cap(hasIns ? inner : outer, hasIns ? H + R : H, roof);
      if (rich) plant(B, (hasIns ? inner : outer)[0], hasIns ? H + R : H, k);
    }
  }
  return B.done(true);
}

const SIDE = 320;
/** One surface as a picture with `per` pixels to the metre. 1 is the cycle tracks. */
function surfaceMap(t: Pack, which: number, per = 1): Uint8Array {
  const N = SIDE * per, m = new Uint8Array(N * N), v = t.get(`p${which}`), ix = t.get(`i${which}`);
  for (let k = 0; k < ix.length; k += 3) {
    const [ax, az, bx, bz, cx, cz] = [0, 1, 2].flatMap((q) => [(v[ix[k + q] * 2] / 100 + SIDE / 2) * per, (v[ix[k + q] * 2 + 1] / 100 + SIDE / 2) * per]), D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (Math.abs(D) < 1e-6) continue;
    for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= Math.min(N - 1, Math.max(az, bz, cz)); j++) for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= Math.min(N - 1, Math.max(ax, bx, cx)); i++) {
      const x = i + 0.5 - ax, z = j + 0.5 - az, u = (x * (cz - az) - z * (cx - ax)) / D, w = ((bx - ax) * z - (bz - az) * x) / D; if (u >= -0.05 && w >= -0.05 && u + w <= 1.05) m[j * N + i] = 1;
    }
  }
  return m;
}

export function meshTile(t: Pack, rich = false, way?: Float32Array): TileMesh {
  const tr = t.get('tree'), trees = new Float32Array((tr.length / 4) * 4);
  for (let k = 0; k < tr.length; k += 4) { trees[k] = tr[k] / 100; trees[k + 1] = tr[k + 1] / 100; trees[k + 2] = tr[k + 2] / 100; trees[k + 3] = tr[k + 3]; }
  const lamps = Float32Array.from(t.get('lamp'), (v) => v / 100);
  const track = surfaceMap(t, 1), wheels = rich ? [surfaceMap(t, 0, 2), surfaceMap(t, 1, 2)] : [], inWay = (x: number, z: number) => { const i = Math.floor((x + SIDE / 2) * 2), j = Math.floor((z + SIDE / 2) * 2); return i >= 0 && j >= 0 && i < SIDE * 2 && j < SIDE * 2 && wheels.some((m) => m[j * SIDE * 2 + i] === 1); };
  const parked: number[] = [], kerb = t.get('kerb'), kerbH = t.get('kerbh');
  if (rich) for (let k = 0; k < kerb.length; k += 4) {
    const x0 = kerb[k] / 100, z0 = kerb[k + 1] / 100, x1 = kerb[k + 2] / 100, z1 = kerb[k + 3] / 100, L = Math.hypot(x1 - x0, z1 - z0); if (L < 9 || kerbH[k / 2 + 1] < 11) continue; // on the pavement, never on the cycle track
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L, r = rnd(x0, z0); let at = 3 + r * 5;
    while (at < L - 5) {
      const n = 4 + Math.floor(rnd(at, x0) * 11);
      if (rnd(at, z0) > 0.52) for (let q = 0; q < n && at + q * 0.52 < L - 3; q++) if (rnd(q + at, x1) > 0.12) {
        const d = at + q * 0.52, j = rnd(q, at) - 0.5, out = 1.15 + j * 0.18, off = (o: number) => !inWay(x0 + ux * d + uz * o, z0 + uz * d - ux * o);
        if (off(0.4) && off(1.15) && off(1.9)) parked.push(x0 + ux * d + uz * out, z0 + uz * d - ux * out, Math.atan2(ux, uz) + (rnd(k, 3) > 0.5 ? Math.PI : 0) + 0.18 * j); // both wheels off the road and the cycle track
      }
      at += n * 0.52 + 6 + rnd(at, 4) * 22;
    }
  }
  return { track, parked: Float32Array.from(parked), ground: ground(t), buildings: buildings(t, rich, way), trees, lamps };
}
