import { describe, expect, it } from 'vitest';
import { CITY_PACE_MS, equivalentGrade, powerFor, resistN, steadySpeed, stepSpeed } from './physics';
import { bearingToXZ, toLonLat, toXZ, xzToBearing } from './geo';
import { bearing } from '../math';

const cityPower = powerFor(CITY_PACE_MS);

describe('rider physics', () => {
  it('reproduces the exact constant-power solve recorded for the router', () => {
    expect(steadySpeed(cityPower, 0)).toBeCloseTo(5, 3);
    expect(steadySpeed(cityPower, 3)).toBeCloseTo(3.54, 1);
    expect(steadySpeed(cityPower, -3)).toBeCloseTo(6.73, 1);
    expect(steadySpeed(cityPower, 6)).toBeCloseTo(2.42, 1);
  });

  it('settles at the steady speed when integrated', () => {
    for (const h of [-4, 0, 3, 6]) {
      let v = 5;
      for (let i = 0; i < 60 * 900; i++) v = stepSpeed(v, { powerW: cityPower, brake: 0 }, h, 1 / 60);
      expect(v).toBeCloseTo(steadySpeed(cityPower, h), 2);
    }
  });

  it('gives the same answer at 15 and 120 frames a second', () => {
    const run = (fps: number) => {
      let v = 0;
      for (let i = 0; i < 10 * fps; i++) v = stepSpeed(v, { powerW: 120, brake: 0 }, 2, 1 / fps);
      return v;
    };
    expect(run(15)).toBeCloseTo(run(120), 1);
  });

  it('lets a tailwind faster than the bike push it', () => {
    expect(resistN(2, -8)).toBeLessThan(0);
    expect(equivalentGrade(5, -3)).toBeLessThan(0);
    // 5 m/s into 6 m/s of wind: the milestone document's 2.66 % climb.
    expect(equivalentGrade(5, 6) * 100).toBeCloseTo(2.66, 1);
  });

  it('stops under the brake and never rolls backwards', () => {
    let v = 6;
    for (let i = 0; i < 120; i++) v = stepSpeed(v, { powerW: 0, brake: 1 }, 5, 1 / 60);
    expect(v).toBe(0);
  });
});

describe('ride plane', () => {
  it('round-trips coordinates and keeps the map model\'s bearings', () => {
    const [x, z] = toXZ(12.59, 55.69);
    const [lon, lat] = toLonLat(x, z);
    expect(lon).toBeCloseTo(12.59, 9);
    expect(lat).toBeCloseTo(55.69, 9);
    const a = { lon: 12.58, lat: 55.68 }, b = { lon: 12.583, lat: 55.6815 };
    const [ax, az] = toXZ(a.lon, a.lat), [bx, bz] = toXZ(b.lon, b.lat);
    expect(xzToBearing(bx - ax, bz - az)).toBeCloseTo(bearing(a, b), 1);
    const [ux, uz] = bearingToXZ(90);
    expect(ux).toBeCloseTo(1); expect(uz).toBeCloseTo(0);
  });
});
