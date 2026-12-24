import { describe, expect, it } from 'vitest';
import { moonAt, sunAt } from './celestial';
import { sunTimes } from '../cyclist/solar';

const LAT = 55.676, LON = 12.568;

describe('sun and moon over Copenhagen', () => {
  it('puts the sun on the horizon at the app\'s own sunrise and sunset', () => {
    for (const day of ['2026-03-20', '2026-06-21', '2026-10-01', '2026-12-23']) {
      const { sunrise, sunset } = sunTimes(new Date(`${day}T12:00:00Z`), LAT, LON);
      expect(sunAt(sunrise!, LAT, LON).altitudeDeg).toBeCloseTo(-0.83, 0);
      expect(sunAt(sunset!, LAT, LON).altitudeDeg).toBeCloseTo(-0.83, 0);
    }
  });
  it('stands due south at noon: 57.8 degrees up at midsummer, 10.9 at midwinter', () => {
    const noon = (day: string) => { let best = { altitudeDeg: -90, azimuthDeg: 0 }; for (let m = 0; m < 180; m++) { const s = sunAt(new Date(Date.parse(`${day}T10:00:00Z`) + m * 60_000), LAT, LON); if (s.altitudeDeg > best.altitudeDeg) best = s; } return best; };
    expect(noon('2026-06-21').altitudeDeg).toBeCloseTo(57.76, 0); expect(noon('2026-12-21').altitudeDeg).toBeCloseTo(10.89, 0);
    expect(noon('2026-12-21').azimuthDeg).toBeCloseTo(180, 0);
  });
  it('follows the moon through a month', () => {
    const lit = Array.from({ length: 60 }, (_, i) => moonAt(new Date(Date.UTC(2026, 10, 1) + i * 43_200_000), LAT, LON).lit);
    expect(Math.max(...lit)).toBeGreaterThan(0.97); expect(Math.min(...lit)).toBeLessThan(0.03);
    // A full moon stands opposite the sun.
    const t = new Date(Date.UTC(2026, 10, 1) + lit.indexOf(Math.max(...lit)) * 43_200_000), m = moonAt(t, LAT, LON), s = sunAt(t, LAT, LON);
    expect(Math.sign(m.altitudeDeg)).toBe(-Math.sign(s.altitudeDeg));
  });
});
