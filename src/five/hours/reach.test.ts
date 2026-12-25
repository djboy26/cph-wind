import { describe, expect, it } from 'vitest';
import { cellAt, gain, H, latOf, lonOf, spread, W, within, type Grid } from './reach';

/** Flat open country, 5 km/h everywhere, one person in every cell of one row. */
function plain(): Grid { const n = W * H, people = new Uint16Array(n), foot = new Uint8Array(n).fill(200); for (let x = 0; x < W; x++) people[900 * W + x] = 1; return { people, total: W, speed: { foot, bike: foot, car: foot } }; }
describe('minutes to a hospital', () => {
  const g = plain(), c = 900 * W + 400, km = (111.32 / 240) * (1 + Math.cos((13.3 * Math.PI) / 180)) / 2;
  it('is distance over speed in a straight line', () => { const t = new Float32Array(W * H).fill(Infinity); spread(g, 'foot', [c], t, 200); expect(t[c + 20]).toBeCloseTo((20 * km * 60) / 5, 2); expect(t[c + 20 * W + 20]).toBeCloseTo((20 * Math.SQRT2 * km * 60) / 5, 1); });
  it('counts the people it adds and puts everything back', () => { const t = new Float32Array(W * H).fill(Infinity), each = Math.floor(120 / ((km * 60) / 5)); expect(gain(g, 'foot', t, c, 120)).toBe(2 * each + 1); expect(t.every((v) => v === Infinity)).toBe(true); });
  it('gives a second hospital next door only what is new', () => { const t = new Float32Array(W * H).fill(Infinity); spread(g, 'foot', [c], t); const before = within(g, t, 120), n = gain(g, 'foot', t, c + 3, 120); expect(n).toBe(3); spread(g, 'foot', [c + 3], t); expect(within(g, t, 120)).toBe(before + 3); });
  it('finds a cell again from its middle', () => expect(cellAt(lonOf(c), latOf(c))).toBe(c));
});
