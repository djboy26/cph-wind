import { describe, expect, it } from 'vitest';
import { powerFor } from '../ride/physics';
import { BIKE_TYPES, paramsFor } from './bikeTypes';
import { effectiveSpeed, solveSpeed } from './speed';

describe('speed in the wind', () => {
  it('is the bike\'s own speed in still air, for every type', () => {
    for (const b of BIKE_TYPES) expect(effectiveSpeed(0, paramsFor(b.key)), b.key).toBeCloseTo(b.baseSpeedMs, 4);
  });
  it('holds the same power at every headwind', () => {
    const p = paramsFor('commuter'), P = powerFor(p.baseSpeedMs);
    for (const h of [-3, 1, 3, 6, 9]) expect(powerFor(effectiveSpeed(h, p), h) / P, `${h} m/s`).toBeCloseTo(1, 2);
  });
  it('the table is within 1 cm/s of the solve between its points', () => {
    for (const b of BIKE_TYPES) { const p = paramsFor(b.key); for (let h = -5; h < 12; h += 0.37) { const v = Math.max(p.minSpeedMs, Math.min(p.maxSpeedMs, solveSpeed(h, p))); expect(Math.abs(effectiveSpeed(h, p) - v)).toBeLessThan(0.01); } }
  });
  it('only ever slows as the headwind grows, down to walking pace', () => {
    for (const b of BIKE_TYPES) { const p = paramsFor(b.key); let last = Infinity; for (let h = -15; h <= 25; h += 0.5) { const v = effectiveSpeed(h, p); expect(v).toBeLessThanOrEqual(last + 1e-9); last = v; } }
    expect(effectiveSpeed(100, paramsFor('commuter'))).toBe(paramsFor('commuter').minSpeedMs);
  });
  it('an e-bike keeps its speed until 250 W runs out, and the law stops the motor from adding to a tailwind', () => {
    const p = paramsFor('ebike');
    expect(effectiveSpeed(4, p)).toBeCloseTo(p.baseSpeedMs, 6); expect(effectiveSpeed(12, p)).toBeLessThan(p.baseSpeedMs - 1);
    expect(effectiveSpeed(-2, p)).toBeLessThan(p.baseSpeedMs + 0.6);
  });
});
