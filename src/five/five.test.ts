import { describe, expect, it } from 'vitest';
import type { Region } from './europe/land';
import { sprinkle } from './europe/land';
import { budget, floor, metres, pay } from './metres/afford';
import { crowd, kind, pick, split } from './milder/pick';
import { flat, frame } from './shared/project';
import { COST, homes, kwh, plan, worth } from './warm/share';

const region = (o: Partial<Region>): Region => ({ id: 'X', name: 'X', c: 'IT', at: [0, 0], pop: 1e6, high: Array(12).fill(22), hot: Array(12).fill(0), wet: Array(12).fill(5), nights: Array(12).fill(20000), cold: 10, coldYear: '2025', coldFrom: 'region', sun: 200, price: 0.18, size: 2, ...o });

describe('the equal-area projection', () => {
  const put = flat(10, 52), area = (lon: number, lat: number) => { const d = 0.05, p = [put(lon, lat), put(lon + d, lat), put(lon + d, lat + d), put(lon, lat + d)]; let a = 0; p.forEach((q, i) => { const n = p[(i + 1) % 4]; a += q[0] * n[1] - n[0] * q[1]; }); return Math.abs(a / 2); };
  const real = (lat: number) => { const d = 0.05, r = Math.PI / 180; return 6371 ** 2 * d * r * (Math.sin((lat + d) * r) - Math.sin(lat * r)); };
  it('keeps areas true from Sicily to the North Cape', () => { for (const [lon, lat] of [[14, 37], [25, 71], [-9, 38], [33, 35]]) expect(area(lon, lat) / real(lat)).toBeCloseTo(1, 4); });
  it('puts its centre at nought and north up', () => { expect(put(10, 52)).toEqual([0, 0]); expect(put(10, 53)[1]).toBeCloseTo(111.19, 1); });
  it('frames a box inside what the panels leave free', () => { const v = frame([0, 0, 100, 100], 1000, 800, { left: 400, right: 0, top: 0, bottom: 0 }), k = 2 ** v.zoom; expect(k).toBeCloseTo(6); expect((0 - v.target[0]) * k + 500).toBeCloseTo(400); });
});
describe('somewhere milder', () => {
  it('sorts a month into cool, mild and hot', () => { expect([17.9, 18, 26, 26.1].map((h) => kind(h, 22))).toEqual(['cool', 'mild', 'mild', 'hot']); });
  it('counts guests for every 100 residents, and says when nobody counts', () => { expect(crowd(region({}), 0)).toBe(2); expect(crowd(region({ nights: Array(12).fill(null) }), 0)).toBeNull(); });
  it('leaves out the hot, the crowded and the uncounted, and puts the driest first', () => { const r = [region({ wet: Array(12).fill(6) }), region({ high: Array(12).fill(31) }), region({ nights: Array(12).fill(90000) }), region({ nights: Array(12).fill(null) }), region({ wet: Array(12).fill(1) })]; expect(pick(r, 7, 22, 5)).toEqual([4, 0]); });
  it('loses no guests when it splits them', () => { const s = split([region({}), region({ high: Array(12).fill(31) })], 22)[3]; expect(s).toEqual({ cool: 0, mild: 20000, hot: 20000 }); });
});
describe('warm', () => {
  const a = region({}), b = region({ sun: 120, price: 0.08, cold: 30 });
  it('turns people into homes, only in the EU', () => { expect(homes(a)).toBe(50000); expect(homes(region({ c: 'CH' }))).toBe(0); });
  it('works out a year of sunshine and its worth', () => { expect(kwh(a)).toBeCloseTo(1402.6, 1); expect(worth(a)).toBeCloseTo(252.5, 1); });
  it('spends all of a small budget where a euro saves most', () => { const p = plan([b, a], 25000 * COST, 1); expect(p.lit).toEqual([0, 0.5]); expect(p.spent).toBe(25000 * COST); expect(p.saved).toBeCloseTo(25000 * worth(a)); });
  it('can start where most homes are cold', () => { expect(plan([b, a], 25000 * COST, 1, 'cold').lit[1]).toBe(0); });
  it('never spends more than every home needs', () => { const p = plan([b, a], 1e12, 2); expect(p.homes).toBe(200000); expect(p.spent).toBe(200000 * COST * 2); });
});
describe('square metres', () => {
  it('is held back by pay or by savings, whichever is lower', () => { expect(budget(45000, 150000)).toEqual({ price: 2310000, held: 'pay' }); expect(budget(45000, 50000)).toEqual({ price: 1000000, held: 'savings' }); });
  it('takes the pension off the published pay', () => { expect(pay(51754)).toBe(45000); });
  it('has no answer where too few homes were sold', () => { expect(metres(2e6, null)).toBeNull(); expect(metres(2e6, 40000)).toBe(50); });
  it('draws plans of exactly the area, with every room inside and none too thin to use', () => { for (let a = 10; a <= 160; a++) { const { w, h, rooms } = floor(a); expect(w * h).toBeCloseTo(a); expect(rooms.reduce((s, r) => s + r.w * r.h, 0)).toBeCloseTo(a); for (const r of rooms) { expect(Math.min(r.w, r.h), `${r.name} in ${a} m²`).toBeGreaterThan(0.75); expect(r.x + r.w).toBeLessThan(w + 1e-6); expect(r.y + r.h).toBeLessThan(h + 1e-6); } } });
});
it('sprinkles points inside a region, never in its hole', () => { const pts = sprinkle([[[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]]], 400, 3); expect(pts).toHaveLength(400); expect(pts.some(([x, y]) => x > 4 && x < 6 && y > 4 && y < 6)).toBe(false); });
