import { describe, expect, it } from 'vitest';
import { wantTiles } from './aerial';
import { TILE_M } from './geo';

const all = () => true, px = (2 * Math.tan((35 * Math.PI) / 360)) / 900; // metres a pixel per metre away, 35° on 900 px

describe('wantTiles', () => {
  it('asks for nothing from where half a metre cannot be seen', () => {
    expect(wantTiles({ x: 0, y: 5000, z: 0 }, { x: 0, z: -1 }, px, all, 34)).toEqual([]);
  });
  it('takes the tile under the eye first when looking straight down', () => {
    const w = wantTiles({ x: 100, y: 400, z: 500 }, { x: 0, z: 0 }, px, all, 34);
    expect(w[0]).toEqual([0, 1]); expect(w.length).toBe(34);
  });
  it('looks ahead, not behind', () => {
    const w = wantTiles({ x: 160, y: 350, z: 160 }, { x: 0, z: -1 }, px, all, 34);
    expect(w.every(([, j]) => (j + 0.5) * TILE_M <= 160 + TILE_M * 0.8)).toBe(true); expect(w.some(([, j]) => j <= -3)).toBe(true);
  });
  it('keeps to tiles that exist', () => {
    const w = wantTiles({ x: 0, y: 300, z: 0 }, { x: 1, z: 0 }, px, (i, j) => i === 1 && j === 0, 34); expect(w).toEqual([[1, 0]]);
  });
});
