// src/ride/modelMesh.ts
// The whole city as a light model: every building near the centre as walls and a roof on its real
// outline, everything further out as one box per building, trees as places to put a tree. Pure and
// DOM-free (it runs in modelWorker.ts and in tests). The rich street-level tiles replace it where
// somebody rides.

import earcut from 'earcut';
import type { Pack } from './pack';

/** One square of buildings. Positions are in 1/32 m around the middle of the square. */
export interface PieceMesh { x: number; z: number; r: number; top: number; pos: Int16Array; nor: Int8Array; col: Uint8Array; tag: Uint8Array; index: Uint32Array }
export interface Boxes { x: number; z: number; r: number; m: Float32Array; col: Uint8Array }
export interface Trees { x: number; z: number; r: number; /** x, z from the middle, height, 0..1. */ at: Float32Array }

export const UNIT = 32;
export const ROOF = 7;

export interface ModelMeta { tiles: [number, number][]; grid: [number, number, number, number]; runs: [number, number, number][]; chunk: number; tile: number; near: [number, number, number, number]; wide: [number, number, number, number]; trees: [number, number, number][] }

export function meshModel(p: Pack): PieceMesh[] {
  const meta = p.meta as unknown as ModelMeta, h = p.get('h'), s = p.get('s'), t = p.get('t'), rn = p.get('rn'), bp = p.get('bp'), bf = p.get('bf'), biU = p.get('bi'), bi = new Int8Array(biU.buffer, biU.byteOffset, biU.length);
  const [gi, gj] = meta.grid, out: PieceMesh[] = [];
  let b = 0, ring = 0, c = 0, ins = 0; // building, ring, corner, inset corner
  for (const [cx, cz, n] of meta.runs) {
    const X = (cx + 0.5) * meta.chunk, Z = (cz + 0.5) * meta.chunk, P: number[] = [], N: number[] = [], C: number[] = [], T: number[] = [], I: number[] = []; let r2 = 0, top = 0;
    for (let q = 0; q < n; q++, b++) {
      const H = h[b * 3] / 10, lo = h[b * 3 + 1] / 10, rh = h[b * 3 + 2] / 10, o = b * 10, style = s[o], typ = s[o + 1], wall = [s[o + 2], s[o + 3], s[o + 4]], roof = [s[o + 5], s[o + 6], s[o + 7]], rings = s[o + 8], inset = s[o + 9];
      const ti = t[b * 2] - gi, tj = t[b * 2 + 1] - gj, id = (b * 97) & 255;
      const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, col: number[], kind: number) => {
        const px = x - X, pz = z - Z; r2 = Math.max(r2, px * px + pz * pz); top = Math.max(top, y);
        P.push(Math.round(px * UNIT), Math.round(y * UNIT), Math.round(pz * UNIT), 0); N.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127), 0); C.push(col[0], col[1], col[2], kind); T.push(ti, tj, id, Math.min(255, Math.round(H * 4)));
        return P.length / 4 - 1;
      };
      const flat: number[] = [], up: number[] = [], holes: number[] = [];
      for (let k = 0; k < rings; k++, ring++) {
        const m = rn[ring], xs = new Float64Array(m), zs = new Float64Array(m), ix = new Float64Array(m), iz = new Float64Array(m);
        for (let i = 0, x = 0, z = 0; i < m; i++) {
          x += bp[(c + i) * 2]; z += bp[(c + i) * 2 + 1]; xs[i] = x / 4; zs[i] = z / 4;
          if (inset) { ix[i] = xs[i] + bi[ins * 2] / 4; iz[i] = zs[i] + bi[ins * 2 + 1] / 4; ins++; } else { ix[i] = xs[i]; iz[i] = zs[i]; }
        }
        if (k) holes.push(flat.length / 2);
        for (let i = 0; i < m; i++) { flat.push(xs[i], zs[i]); up.push(ix[i], iz[i]); }
        for (let i = 0; i < m; i++) {
          const j = (i + 1) % m, dx = xs[j] - xs[i], dz = zs[j] - zs[i], L = Math.hypot(dx, dz); if (L < 0.05) continue;
          const nx = dz / L, nz = -dx / L;
          if (!bf[c + i]) { const v = vert(xs[i], lo, zs[i], nx, 0, nz, wall, style); vert(xs[i], H, zs[i], nx, 0, nz, wall, style); vert(xs[j], H, zs[j], nx, 0, nz, wall, style); vert(xs[j], lo, zs[j], nx, 0, nz, wall, style); I.push(v, v + 1, v + 2, v, v + 2, v + 3); }
          if (inset) { // the slope between the eaves and the ridge
            const wx = ix[i] - xs[i], wz = iz[i] - zs[i], ax = nx * rh, ay = Math.max(0.3, -(wx * nx + wz * nz)), az = nz * rh, l = Math.hypot(ax, ay, az) || 1;
            const v = vert(xs[i], H, zs[i], ax / l, ay / l, az / l, roof, ROOF); vert(ix[i], H + rh, iz[i], ax / l, ay / l, az / l, roof, ROOF); vert(ix[j], H + rh, iz[j], ax / l, ay / l, az / l, roof, ROOF); vert(xs[j], H, zs[j], ax / l, ay / l, az / l, roof, ROOF); I.push(v, v + 1, v + 2, v, v + 2, v + 3);
          }
        }
        c += m;
      }
      if (typ >= 5) { // a dome or a spire on the outer ring
        const m = holes[0] ?? flat.length / 2; let mx = 0, mz = 0; for (let i = 0; i < m; i++) { mx += flat[i * 2] / m; mz += flat[i * 2 + 1] / m; }
        const levels = typ === 5 ? [[1, 0], [0.92, 0.38], [0.71, 0.71], [0.38, 0.92], [0.02, 1]] : [[1, 0], [0.02, 1]];
        for (let e = 0; e + 1 < levels.length; e++) for (let i = 0; i < m; i++) {
          const j = (i + 1) % m, [r0, y0] = levels[e], [r1, y1] = levels[e + 1], at = (k: number, r: number, y: number) => { const dx = flat[k * 2] - mx, dz = flat[k * 2 + 1] - mz, R = Math.hypot(dx, dz) || 1, ny = typ === 5 ? y + 0.05 : 0.35, w = typ === 5 ? r : 0.94; return vert(mx + dx * r, H + rh * y, mz + dz * r, (dx / R) * w, ny, (dz / R) * w, roof, ROOF); };
          const v = at(i, r0, y0); at(i, r1, y1); at(j, r1, y1); at(j, r0, y0); I.push(v, v + 1, v + 2, v, v + 2, v + 3);
        }
      } else {
        const src = inset ? up : flat, tri = earcut(src, holes), o0 = P.length / 4, y = inset ? H + rh : H;
        for (let i = 0; i < src.length; i += 2) vert(src[i], y, src[i + 1], 0, 1, 0, roof, ROOF);
        for (let i = 0; i < tri.length; i += 3) {
          const [a, d, e] = [tri[i], tri[i + 1], tri[i + 2]], cr = (src[d * 2] - src[a * 2]) * (src[e * 2 + 1] - src[a * 2 + 1]) - (src[d * 2 + 1] - src[a * 2 + 1]) * (src[e * 2] - src[a * 2]);
          if (cr < 0) I.push(o0 + a, o0 + d, o0 + e); else I.push(o0 + a, o0 + e, o0 + d);
        }
      }
    }
    out.push({ x: X, z: Z, r: Math.sqrt(r2), top, pos: Int16Array.from(P), nor: Int8Array.from(N), col: Uint8Array.from(C), tag: Uint8Array.from(T), index: Uint32Array.from(I) });
  }
  return out;
}

export function treePlaces(p: Pack): Trees[] {
  const meta = p.meta as unknown as ModelMeta, tp = p.get('tp'), th = p.get('th'), out: Trees[] = [];
  let k = 0;
  for (const [cx, cz, n] of meta.trees) {
    const X = (cx + 0.5) * meta.chunk, Z = (cz + 0.5) * meta.chunk, at = new Float32Array(n * 4); let r = 0;
    for (let q = 0; q < n; q++, k++) { const x = tp[k * 2] / 2 - X, z = tp[k * 2 + 1] / 2 - Z, f = Math.abs(Math.sin(tp[k * 2] * 12.9 + tp[k * 2 + 1] * 78.2) * 43758.5) % 1; at.set([x, z, th[k] / 8, f], q * 4); r = Math.max(r, Math.hypot(x, z)); }
    out.push({ x: X, z: Z, r: r + 12, at });
  }
  return out;
}

/** Everything outside the detail: an upright box per building, the biggest of each square first. */
export function farBoxes(p: Pack): Boxes[] {
  const { runs, chunk } = p.meta as unknown as ModelMeta, P = p.get('p'), d = p.get('d'), a = p.get('a'), out: Boxes[] = [];
  let k = 0;
  for (const [cx, cz, n] of runs) {
    const X = (cx + 0.5) * chunk, Z = (cz + 0.5) * chunk, m = new Float32Array(n * 16), col = new Uint8Array(n * 4); let r = 0;
    for (let q = 0; q < n; q++, k++) {
      const x = P[k * 2] / 2 - X, z = P[k * 2 + 1] / 2 - Z, w = d[k * 2] / 10, l = d[k * 2 + 1] / 10, h = a[k * 5 + 1] / 2, t = -(a[k * 5] / 255) * Math.PI, co = Math.cos(t), si = Math.sin(t), o = q * 16;
      m[o] = co * w; m[o + 2] = -si * w; m[o + 5] = h; m[o + 8] = si * l; m[o + 10] = co * l; m[o + 12] = x; m[o + 14] = z; m[o + 15] = 1;
      col.set([a[k * 5 + 2], a[k * 5 + 3], a[k * 5 + 4], 255], q * 4); r = Math.max(r, Math.hypot(x, z) + Math.max(w, l));
    }
    out.push({ x: X, z: Z, r, m, col });
  }
  return out;
}
