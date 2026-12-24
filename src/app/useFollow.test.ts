import { describe, expect, it } from 'vitest';
import { putOn } from './useFollow';

// Out along one street and back along the next, 20 m apart: the case that fools a plain nearest-point search.
const t = { pts: Float32Array.from([0, 0, 500, 0, 500, 20, 0, 20]), s: Float32Array.from([0, 500, 520, 1020]), lengthM: 1020 };

describe('putting the rider on the way', () => {
  it('finds the distance along and beside it', () => { const p = putOn(t, 120, -6, null); expect(p.d).toBeCloseTo(120, 3); expect(p.off).toBeCloseTo(6, 3); });
  it('does not jump to the way back when the position wavers towards it', () => { expect(putOn(t, 200, 13, 190).d).toBeCloseTo(200, 3); });
  it('follows round the corner and home', () => { expect(putOn(t, 480, 21, 515).d).toBeCloseTo(540, 3); });
  it('finds a rider who joined further on', () => { expect(putOn(t, 30, 22, 100).off).toBeLessThan(40); expect(putOn(t, 30, 60, null).off).toBeCloseTo(40, 3); });
});
