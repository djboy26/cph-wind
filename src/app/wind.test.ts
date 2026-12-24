// src/app/wind.test.ts
import { describe, expect, it } from 'vitest';
import { felt } from './wind';

describe('the wind a rider feels', () => {
  it('says how hard it blows across, not the little that is left along the way', () => { const f = felt(0.1, 4); expect(f.from).toBe('side'); expect(f.ms).toBeCloseTo(4, 2); });
  it('names head and tail wind by their part along the way', () => { expect(felt(3, 5)).toEqual({ ms: 3, from: 'against' }); expect(felt(-3, 3)).toEqual({ ms: 3, from: 'behind' }); });
  it('turns to the side at 70 degrees', () => { const at = (d: number) => felt(4 * Math.cos((d * Math.PI) / 180), 4).from; expect(at(69)).toBe('against'); expect(at(71)).toBe('side'); expect(at(109)).toBe('side'); expect(at(111)).toBe('behind'); });
  it('calls almost nothing still', () => expect(felt(-0.2, 0.3).from).toBe('still'));
});
