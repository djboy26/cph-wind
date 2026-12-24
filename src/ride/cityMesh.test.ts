import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { meshTile, SURFACES, WATER_Y, type MeshData } from './cityMesh';
import { readPack } from './pack';

afterEach(() => vi.unstubAllGlobals());
/** The Nyhavn tile, as the browser gets it from a server that has already unpacked it. */
async function tile(name: string) {
  const b = gunzipSync(readFileSync(`public/data/ride/t/${name}.bin.gz`));
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }));
  return readPack('x');
}
const checks = (m: MeshData) => {
  const n = m.position.length / 3;
  expect(m.normal.length).toBe(m.position.length); expect(m.color.length).toBe((m.position.length / 3) * 4); expect(m.index.length % 3).toBe(0);
  expect(m.position.every(Number.isFinite)).toBe(true); expect(m.index.every((i) => i < n)).toBe(true);
};

describe('3D city tiles', () => {
  it('meshes a real tile into valid ground and buildings', async () => {
    const t = meshTile(await tile('2_-1'));
    checks(t.ground); checks(t.buildings);
    expect(t.buildings.index.length / 3).toBeGreaterThan(2000);
    let top = 0; for (let i = 1; i < t.buildings.position.length; i += 3) top = Math.max(top, t.buildings.position[i]);
    expect(top).toBeGreaterThan(12); expect(top).toBeLessThan(130);
    for (let i = 1; i < t.ground.position.length; i += 3) { expect(t.ground.position[i]).toBeGreaterThanOrEqual(WATER_Y - 0.61); expect(t.ground.position[i]).toBeLessThanOrEqual(1.11); }
    for (let i = 0; i < t.ground.color.length; i += 4) expect(t.ground.color[i]).toBeLessThan(SURFACES.length);
  });

  it('parks no bicycle on the road or a cycle track', async () => {
    let n = 0, on = 0;
    for (const name of ['2_-1', '2_0']) {
      const p = await tile(name), { parked } = meshTile(p, true); n += parked.length / 3;
      for (const layer of [0, 1]) { // the road, the cycle tracks
        const v = p.get(`p${layer}`), ix = p.get(`i${layer}`), at = (q: number) => [v[ix[q] * 2] / 100, v[ix[q] * 2 + 1] / 100];
        for (let k = 0; k < ix.length; k += 3) {
          const [ax, az] = at(k), [bx, bz] = at(k + 1), [cx, cz] = at(k + 2), D = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (Math.abs(D) < 0.5) continue;
          for (let i = 0; i < parked.length; i += 3) { const x = parked[i] - ax, z = parked[i + 1] - az, u = (x * (cz - az) - z * (cx - ax)) / D, w = ((bx - ax) * z - (bz - az) * x) / D; if (u > 0.1 && w > 0.1 && u + w < 0.9) on++; }
        }
      }
    }
    expect(n).toBeGreaterThan(40); expect(on).toBe(0);
  });

  it('winds every triangle to face the way its normal says', async () => {
    const { ground, buildings } = meshTile(await tile('2_-1'));
    for (const m of [ground, buildings]) {
      const P = m.position, N = m.normal; let wrong = 0;
      for (let k = 0; k < m.index.length; k += 3) {
        const [a, b, c] = [m.index[k] * 3, m.index[k + 1] * 3, m.index[k + 2] * 3];
        const u = [0, 1, 2].map((i) => P[b + i] - P[a + i]), v = [0, 1, 2].map((i) => P[c + i] - P[a + i]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], area = Math.hypot(...n);
        if (area > 0.02 && n[0] * N[a] + n[1] * N[a + 1] + n[2] * N[a + 2] < 0) wrong++;
      }
      expect(wrong / (m.index.length / 3)).toBeLessThan(0.002);
    }
  });
});
