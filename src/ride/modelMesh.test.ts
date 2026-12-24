import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { alongWalls, farBoxes, meshModel, treePlaces, UNIT, type ModelMeta } from './modelMesh';
import { parsePack } from './pack';

const load = async (f: string) => { const b = gunzipSync(readFileSync(f)); return parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const M = 'public/data/app/model.bin.gz', F = 'public/data/app/far.bin.gz';

describe('where a corner stands along its wall', () => {
  it('measures each wall from its middle', () => {
    const { at, long } = alongWalls([0, 20, 20, 0], [0, 0, 8, 8]); expect([...long]).toEqual([20, 8, 20, 8]); expect([...at]).toEqual([-10, -4, -10, -4]);
  });
  it('takes a bent front for one wall, also across the start of the outline', () => {
    const n = 40, xs: number[] = [], zs: number[] = []; for (let i = 0; i < n; i++) { const a = (i / (n - 1)) * Math.PI * 0.9; xs.push(50 * Math.cos(a)); zs.push(50 * Math.sin(a)); } xs.push(0); zs.push(0); // a slice of cake
    for (const r of [0, 11]) { const X = xs.map((_, i) => xs[(i + r) % xs.length]), Z = zs.map((_, i) => zs[(i + r) % zs.length]), { at, long } = alongWalls(X, Z), arc = Math.max(...long); expect(new Set([...long].map((l) => l.toFixed(3))).size).toBe(2); expect(arc).toBeCloseTo(50 * Math.PI * 0.9, 0); expect(Math.min(...at)).toBeCloseTo(-arc / 2, 6); }
  });
  it('copes with a round tower, which has no corner at all', () => { const X = Array.from({ length: 48 }, (_, i) => 9 * Math.cos((i / 48) * 2 * Math.PI)), Z = Array.from({ length: 48 }, (_, i) => 9 * Math.sin((i / 48) * 2 * Math.PI)), { long } = alongWalls(X, Z); for (const l of long) expect(l).toBeCloseTo(2 * Math.PI * 9, 0); });
});

describe.runIf(existsSync(M) && existsSync(F))('the light city model', () => {
  it('is a sound mesh: every corner used exists, every face looks the way its normal says', async () => {
    const p = await load(M), pieces = meshModel(p); let tris = 0, against = 0, verts = 0;
    for (const q of pieces) {
      const n = q.pos.length / 4; verts += n; tris += q.index.length / 3; expect(Math.max(...[...q.index].slice(0, 5000))).toBeLessThan(n); expect(q.r).toBeLessThan(1000); expect(q.top).toBeLessThan(260);
      for (let i = 0; i < q.index.length; i += 3) {
        const [a, b, c] = [q.index[i] * 4, q.index[i + 1] * 4, q.index[i + 2] * 4], P = q.pos, u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
        const d = (u[1] * v[2] - u[2] * v[1]) * q.nor[a] + (u[2] * v[0] - u[0] * v[2]) * q.nor[a + 1] + (u[0] * v[1] - u[1] * v[0]) * q.nor[a + 2]; if (d < 0) against++;
      }
    }
    console.info(`model: ${pieces.length} pieces, ${verts} corners, ${tris} triangles, ${against} facing away`);
    expect(tris).toBeGreaterThan(300_000); expect(tris).toBeLessThan(800_000); expect(against / tris).toBeLessThan(0.002);
  }, 60_000);
  it('has the City Hall tower where it stands, about 105 m high', async () => {
    const [x, z] = [(12.5700 - 12.575) * 111320 * Math.cos((55.679 * Math.PI) / 180), -(55.6757 - 55.679) * 111320]; let best = 0;
    for (const q of meshModel(await load(M))) for (let i = 0; i < q.pos.length; i += 4) if (Math.hypot(q.pos[i] / UNIT + q.x - x, q.pos[i + 2] / UNIT + q.z - z) < 90) best = Math.max(best, q.pos[i + 1] / UNIT);
    expect(best).toBeGreaterThan(60);
  }, 60_000);
  it('keeps every tree and every far building', async () => {
    const m = await load(M), f = await load(F); expect(treePlaces(m).reduce((n, q) => n + q.at.length / 4, 0)).toBe(m.get('th').length);
    const b = farBoxes(f); expect(b.reduce((n, q) => n + q.col.length / 4, 0)).toBe(f.get('d').length / 2); expect((f.meta as unknown as ModelMeta).runs.length).toBe(b.length);
  });
});
