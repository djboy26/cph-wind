import { describe, expect, it } from 'vitest';
import { nearest, reach, readStreets, shortestLeash, walk } from './ways';

/** Corners 0..3 in a row, 100 m apart, and a way round from 0 to 3 through 4 and 5, 150 m apart. The only toilet is at corner 4. */
function town() {
  const xy = [[0, 0], [1, 0], [2, 0], [3, 0], [1, 1], [2, 1]], ed: [number, number, number][] = [[0, 1, 100], [1, 2, 100], [2, 3, 100], [0, 4, 150], [4, 5, 150], [5, 3, 150]], n = ed.length;
  const buf = new ArrayBuffer(12 + n * 8 + n * 6 + n * 2 * 4), head = new Uint32Array(buf, 0, 3); head.set([6, n, n * 2]);
  new Uint32Array(buf, 12, n).set(ed.map((e) => e[0])); new Uint32Array(buf, 12 + 4 * n, n).set(ed.map((e) => e[1])); let o = 12 + 8 * n;
  const u2 = (v: number[]) => { new Uint16Array(buf, o, v.length).set(v); o += v.length * 2; };
  u2(ed.map((e) => e[2] * 10)); u2(ed.map(() => 0)); u2(ed.map(() => 2)); u2(ed.flatMap((e) => [xy[e[0]][0] * 9000, xy[e[1]][0] * 9000])); u2(ed.flatMap((e) => [xy[e[0]][1] * 9000, xy[e[1]][1] * 9000]));
  return readStreets(buf);
}
describe('walks on a leash', () => {
  const s = town(), far = reach(s, [4]);
  it('measures the way to a toilet along the streets', () => expect([...far].map(Math.round)).toEqual([150, 250, 350, 300, 0, 150]));
  it('takes the shortest way when nothing holds it', () => { const w = walk(s, far, 0, 3)!; expect(w.metres).toBe(300); expect(w.worst).toBe(375); });
  it('goes round when the leash is shorter', () => { const w = walk(s, far, 0, 3, 310)!; expect(w.nodes).toEqual([0, 4, 5, 3]); expect(w.metres).toBe(450); expect(w.worst).toBe(300); });
  it('says when no walk exists, and the shortest leash that would do', () => { expect(walk(s, far, 0, 3, 290)).toBeNull(); expect(shortestLeash(s, far, 0, 3)).toBe(300); expect(walk(s, far, 0, 3, 300)).not.toBeNull(); });
  it('finds the corner under a finger', () => expect(nearest(s, s.nx[5] + 1e-4, s.ny[5])).toBe(5));
});
