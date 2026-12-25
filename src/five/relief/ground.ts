import { BOX, type Streets } from './ways';
import type { Sheet } from '../shared/Surface';

const W = 200, H = 200, KX = 111320 * Math.cos((55.67 * Math.PI) / 180), KY = 111320, DX = ((BOX.e - BOX.w) * KX) / W, DY = ((BOX.n - BOX.s) * KY) / H;
const col = (lon: number) => Math.min(W, Math.max(0, Math.round(((lon - BOX.w) / (BOX.e - BOX.w)) * W))), row = (lat: number) => Math.min(H, Math.max(0, Math.round(((lat - BOX.s) / (BOX.n - BOX.s)) * H)));

/** Which corners of the sheet lie inside any of the shapes (even-odd rule, holes included). */
export function inside(shapes: [number, number][][][]): Uint8Array {
  const out = new Uint8Array((W + 1) * (H + 1));
  for (const rings of shapes) for (let j = 0; j <= H; j++) {
    const lat = BOX.s + (j / H) * (BOX.n - BOX.s), cuts: number[] = [];
    for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) if (r[i][1] > lat !== r[k][1] > lat) cuts.push(r[i][0] + ((lat - r[i][1]) / (r[k][1] - r[i][1])) * (r[k][0] - r[i][0]));
    cuts.sort((a, b) => a - b); for (let c = 0; c + 1 < cuts.length; c += 2) for (let i = Math.ceil(((cuts[c] - BOX.w) / (BOX.e - BOX.w)) * W); i <= Math.floor(((cuts[c + 1] - BOX.w) / (BOX.e - BOX.w)) * W); i++) if (i >= 0 && i <= W) out[j * (W + 1) + i] = 1;
  }
  return out;
}

/** The land under the streets: as low as the lowest street near each corner, and falling to nothing where there are none. */
export function heights(s: Streets, up: (n: number) => number, wet: Uint8Array): Float32Array {
  const n = (W + 1) * (H + 1), z = new Float32Array(n).fill(-1);
  for (let i = 0; i < s.nodes; i++) { const c = row(s.ny[i]) * (W + 1) + col(s.nx[i]), h = up(i); if (z[c] < 0 || h < z[c]) z[c] = h; }
  const known = z.slice(); for (let i = 0; i < n; i++) if (wet[i] && known[i] < 0) z[i] = known[i] = 0;
  for (let pass = 0; pass < 14; pass++) { const p = z.slice(); for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) { const c = j * (W + 1) + i; if (known[c] >= 0) continue; let sum = 0, k = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const a = i + u, b = j + v; if (a < 0 || b < 0 || a > W || b > H) continue; const q = p[b * (W + 1) + a]; if (q >= 0) { sum += q; k++; } } if (k) z[c] = (sum / k) * 0.94; } }
  let out = z.map((v) => Math.max(0, v)); for (let pass = 0; pass < 2; pass++) { const p = out, q = new Float32Array(n); for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) { let low = Infinity, sum = 0, k = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const a = i + u, b = j + v; if (a < 0 || b < 0 || a > W || b > H) continue; const t = p[b * (W + 1) + a]; low = Math.min(low, t); sum += t; k++; } q[j * (W + 1) + i] = pass ? sum / k : (low + sum / k) / 2; } out = q; }
  return out.map((v, i) => (wet[i] ? 0 : v));
}

const index = (() => { const t = new Uint32Array(W * H * 6); let k = 0; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, d = c + 1; t[k++] = a; t[k++] = b; t[k++] = d; t[k++] = a; t[k++] = d; t[k++] = c; } return t; })();
/** White glaze, lit from the north-west as maps are, a breath of green over parks. */
export function sheet(z: Float32Array, green: Uint8Array): Sheet {
  const n = z.length, at = new Float32Array(n * 3), tint = new Float32Array(n * 3);
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
    const c = j * (W + 1) + i, gx = (z[j * (W + 1) + Math.min(W, i + 1)] - z[j * (W + 1) + Math.max(0, i - 1)]) / (2 * DX), gy = (z[Math.min(H, j + 1) * (W + 1) + i] - z[Math.max(0, j - 1) * (W + 1) + i]) / (2 * DY), l = Math.hypot(gx, gy, 1), light = (gx * 0.5 - gy * 0.5 + 0.72) / l, k = Math.min(1.03, 0.62 + 0.52 * Math.max(0, light));
    at[3 * c] = BOX.w + (i / W) * (BOX.e - BOX.w); at[3 * c + 1] = BOX.s + (j / H) * (BOX.n - BOX.s); at[3 * c + 2] = z[c] - 7;
    const base = green[c] ? [0.925, 0.955, 0.94] : [0.958, 0.968, 0.98]; tint[3 * c] = base[0] * k; tint[3 * c + 1] = base[1] * (k + (1 - k) * 0.12); tint[3 * c + 2] = base[2] * (k + (1 - k) * 0.34);
  }
  return { at, tint, index };
}
/** Height of the sheet under a point, for placing names on it. */
export const over = (z: Float32Array, lon: number, lat: number) => z[row(lat) * (W + 1) + col(lon)];
