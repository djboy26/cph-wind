import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { beforeTone, lightAt, transmittance, windowsLit, type Weather } from './atmosphere';

const w = (at: string, o: Partial<Weather> = {}): Weather => ({ at: new Date(at), cloud: 0.2, precipMm: 0, tempC: 6, humidity: 75, fog: false, snow: false, ...o });

describe('light of the moment', () => {
  it('has lamps at night and shadows by day', () => {
    const night = lightAt(w('2026-12-23T00:30:00Z')), noon = lightAt(w('2026-12-23T11:00:00Z'));
    expect(night.lamps).toBe(1); expect(night.isDark).toBe(true); expect(night.strength).toBeLessThan(0.1);
    expect(noon.lamps).toBe(0); expect(noon.isDark).toBe(false); expect(noon.strength).toBeGreaterThan(15);
  });
  it('loses its shadows under a closed cloud deck', () => {
    expect(lightAt(w('2026-06-21T11:00:00Z', { cloud: 1 })).strength).toBeLessThan(0.5);
    expect(lightAt(w('2026-06-21T11:00:00Z', { cloud: 0.3 })).strength).toBeGreaterThan(18);
  });
  it('reddens and dims a low sun', () => {
    const hi = transmittance(55), lo = transmittance(2);
    expect(lo.r / lo.b).toBeGreaterThan(3 * (hi.r / hi.b)); expect(lo.g).toBeLessThan(hi.g * 0.5); expect(transmittance(-3).r).toBe(0);
  });
  it('wets the street in rain and whitens it in frost', () => {
    expect(lightAt(w('2026-12-23T11:00:00Z', { precipMm: 1.5, cloud: 1 })).wet).toBeGreaterThan(0.9);
    const s = lightAt(w('2026-12-23T11:00:00Z', { precipMm: 1, cloud: 1, tempC: -2 })); expect(s.snow).toBeGreaterThan(0.5);
    expect(lightAt(w('2026-12-23T11:00:00Z')).wet).toBe(0);
  });
  it('lights windows in the evening, not at noon', () => {
    expect(windowsLit(19, -20)).toBeGreaterThan(0.5); expect(windowsLit(2, -40)).toBeLessThan(0.07); expect(windowsLit(12, 30)).toBe(0);
  });
  it('keeps overlay colours fixed through any exposure', () => {
    const aces = (c: THREE.Color, e: number) => { const v = [c.r, c.g, c.b].map((q) => (q * e) / 0.6), m = (M: number[][], q: number[]) => M.map((r) => r[0] * q[0] + r[1] * q[1] + r[2] * q[2]); const a = m([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]], v).map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081)); return m([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]], a); };
    for (const hex of ['#8fb3d9', '#c9dcee', '#b9465f']) for (const e of [0.17, 3, 40]) { const want = new THREE.Color(hex), got = aces(beforeTone(hex, e), e); [want.r, want.g, want.b].forEach((q, i) => expect(got[i]).toBeCloseTo(q, 1)); }
  });
});
