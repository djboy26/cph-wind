// The sums behind Læ, against things known from elsewhere, and on the real city.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { ForecastStep } from '../api/weather';
import { parsePack } from '../ride/pack';
import { feltFor, radiantFor, sunlight, TO_10M } from './comfort';
import { momentAt, spanFor, type Moment } from './hours';
import { Model } from './model';
import { daylight, sunOn, sunPath, sunSpell } from './spots';
import { utciFor } from './utci';

const file = (f: string) => { const b = gunzipSync(readFileSync(`public/data/${f}`)); return parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const hm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Copenhagen' });
const day = (at: string, o: Partial<{ cloud: number; tempC: number; speedMs: number; directionDeg: number }> = {}): Moment => ({ at: Date.parse(at), air: { tempC: o.tempC ?? 12, humidityPct: 60, cloud: o.cloud ?? 0.1 }, wind: { speedMs: o.speedMs ?? 6, directionDeg: o.directionDeg ?? 260 }, precipMm: 0, symbol: '' });

describe('utci', () => {
  // [Ta, Tmrt - Ta, wind at 10 m, humidity, UTCI], from pythermalcomfort 4.9.1
  const CASES: number[][] = [[-3.7, -8.8, 6.2, 44, -25.7043], [-10.7, -13.8, 8.5, 62, -40.2162], [23.4, 30.9, 3.7, 93, 30.0202], [2.3, 31.8, 12.5, 58, -16.4112], [-4.7, 40.6, 12.5, 58, -25.9682], [23.4, -3.4, 5.0, 72, 18.1916], [-10.8, 21.4, 10.2, 89, -36.1347], [-3.1, -0.2, 4.6, 95, -16.9229], [25.3, -14.6, 4.7, 64, 17.8725], [25.7, 15.5, 6.5, 61, 24.4959], [5.7, -5.3, 4.9, 30, -8.8198], [-11.1, 12.8, 15.0, 91, -49.0306], [10.7, 13.3, 5.5, 50, 3.6408], [-11.8, 39.8, 9.7, 81, -31.1993], [-1.7, 6.3, 11.3, 66, -28.7802], [15.5, -3.1, 5.2, 32, 4.9234], [19.0, 1.6, 8.9, 55, 8.5112], [-9.1, 41.1, 4.7, 28, -12.5472], [-12.9, 26.8, 13.5, 61, -44.5522], [20.3, 42.6, 0.8, 61, 32.7464], [0.4, -5.8, 10.0, 34, -26.8617], [-0.9, -3.5, 6.9, 42, -22.142], [-3.0, 20.9, 2.8, 98, -2.5439], [-14.5, -12.3, 3.0, 71, -28.1012], [32.9, 19.3, 6.9, 51, 35.0077], [5.3, -2.5, 1.4, 32, 2.3108], [20.4, 20.7, 14.6, 30, 9.424], [11.2, 20.0, 5.2, 29, 6.4948], [-9.1, 16.8, 11.7, 77, -38.0379], [16.3, -3.0, 3.4, 81, 11.3013], [4.7, -12.8, 6.6, 56, -15.6348], [16.1, 10.7, 3.6, 49, 13.7888], [-13.5, 0.3, 4.0, 51, -27.9732], [22.1, 10.0, 4.3, 66, 20.5176], [-12.5, 40.7, 8.7, 97, -29.5085], [4.3, 39.1, 10.0, 30, -6.6158], [8.7, -9.4, 3.6, 98, -0.8421], [28.2, 40.5, 5.4, 85, 35.9892], [23.4, 23.5, 12.3, 92, 21.5837], [-4.7, 33.1, 12.1, 68, -27.3781]];
  it('gives what the reference library gives', () => { for (const [t, tr, v, rh, u] of CASES) expect(utciFor(t, rh)(v, tr)).toBeCloseTo(u, 2); });
});

describe('sun and radiation', () => {
  it('knows sunrise and sunset in Copenhagen', () => { // timeanddate.com: 25 Dec 08:38 to 15:41, 21 Jun 04:25 to 21:57
    const w = daylight(Date.parse('2026-12-25T09:00:00Z')), s = daylight(Date.parse('2026-06-21T09:00:00Z'));
    for (const [t, want] of [[w.rise, 8 * 60 + 38], [w.set, 15 * 60 + 41], [s.rise, 4 * 60 + 25], [s.set, 21 * 60 + 57]]) { const [h, m] = hm(t).split(':').map(Number); expect(Math.abs(h * 60 + m - want)).toBeLessThanOrEqual(3); }
  });
  it('gives less sun under cloud, and none of it as a beam from a closed deck', () => { const c = sunlight(40, 0), o = sunlight(40, 1); expect(c.beam + c.diffuse).toBeCloseTo(910 * Math.sin((40 * Math.PI) / 180) - 30, 5); expect(o.beam).toBeCloseTo(0, 6); expect(o.diffuse).toBeLessThan(c.beam); });
  it('sun on a clear spring day radiates 20 to 45 K above the air, shade between houses about nothing', () => { const r = radiantFor({ tempC: 12, humidityPct: 60, cloud: 0.1 }, 45); expect(r(0.5, true)).toBeGreaterThan(20); expect(r(0.5, true)).toBeLessThan(45); expect(Math.abs(r(0.5, false))).toBeLessThan(8); });
  it('feels warmer in the sun and colder in the wind', () => { const f = feltFor({ tempC: 12, humidityPct: 60, cloud: 0.1 }, 45); expect(f(1, 0.5, true) - f(1, 0.5, false)).toBeGreaterThan(4); expect(f(1, 0.5, true)).toBeGreaterThan(f(3, 0.5, true)); expect(TO_10M).toBeCloseTo(1.379, 3); });
});

describe('the slider', () => {
  const steps: ForecastStep[] = [0, 1, 2].map((h) => ({ time: new Date(Date.parse('2026-05-10T10:00:00Z') + h * 3600e3).toISOString(), wind: { speedMs: 4 + h, directionDeg: h ? 10 : 350 }, conditions: { tempC: 10 + h, humidityPct: 60, cloudPct: 50 * h } }));
  it('reads between the hours, the wind round the compass', () => { const m = momentAt(steps, Date.parse('2026-05-10T10:30:00Z'))!; expect(m.air.tempC).toBeCloseTo(10.5); expect(m.air.cloud).toBeCloseTo(0.25); expect(m.wind.speedMs).toBeCloseTo(4.5); expect(Math.min(m.wind.directionDeg, 360 - m.wind.directionDeg)).toBeLessThan(2); expect(momentAt(steps, Date.parse('2026-05-10T14:00:00Z'))).toBeNull(); });
  it('covers the rest of today, the coming day before sunrise, and tomorrow after dark', () => {
    const far = Date.parse('2027-01-01T00:00:00Z'), a = spanFor(Date.parse('2026-12-25T11:07:00Z'), far), b = spanFor(Date.parse('2026-12-25T00:10:00Z'), far), c = spanFor(Date.parse('2026-12-25T19:00:00Z'), far);
    expect([a.now, a.tomorrow, hm(a.from)]).toEqual([true, false, '12:07']); expect([b.now, b.tomorrow]).toEqual([false, false]); expect(new Date(b.from).getUTCDate()).toBe(25); expect([c.now, c.tomorrow]).toEqual([false, true]); expect(new Date(c.from).getUTCDate()).toBe(26);
  });
});

describe('the real city', async () => {
  const model = new Model(await file('app/wind.bin.gz'), await file('lae/spots.bin.gz'), await file('app/graph.bin.gz')), at = { lat: 55.6786, lon: 12.5723 }; // by Gammeltorv
  it('has a spot on the pavements of the inner city', () => { expect(model.spots.n).toBeGreaterThan(15000); expect(Math.max(...model.x) - Math.min(...model.x)).toBeLessThan(6500); });
  it('puts the sun on the north side of an east-west street at noon in April, and not on the south side', () => {
    const sun = sunOn(Date.parse('2026-04-15T11:10:00Z')); let n = 0, s = 0, N = 0, S = 0;
    for (let i = 0; i < model.spots.n; i++) { if (Math.abs(((model.deg[i] % 180) + 180) % 180 - 90) > 12) continue; const north = Math.abs((((model.deg[i] + (model.spots.off[i] < 0 ? 270 : 90)) % 360) + 180) % 360 - 180) < 30; if (north) { N++; if (model.spots.sunny(i, sun)) n++; } else { S++; if (model.spots.sunny(i, sun)) s++; } }
    expect(N).toBeGreaterThan(200); expect(n / N).toBeGreaterThan(0.5); expect(s / S).toBeLessThan(0.15);
  });
  it('finds three different places within a five-minute walk, the best first', () => {
    const ms = [0, 15, 30].map((q) => day(new Date(Date.parse('2026-04-15T11:00:00Z') + q * 60e3).toISOString())), r = model.near(at.lat, at.lon, ms, Date.parse('2026-04-15T18:00:00Z'));
    expect(r.picks).toHaveLength(3); expect(r.of).toBeGreaterThan(50); for (const p of r.picks) { expect(p.walkM).toBeLessThanOrEqual(400); expect(p.street).not.toBe(''); expect(p.sunny).toBe(true); expect(p.feltC).toBeGreaterThan(r.typicalC); expect(p.spell.kind).toBe('until'); }
    expect(Math.hypot(r.picks[0].x - r.picks[1].x, r.picks[0].z - r.picks[1].z)).toBeGreaterThan(80);
  });
  it('does not walk on water: nothing across the harbour from the end of Nyhavn', () => { const { at: got } = model.within(55.6789, 12.5945); for (const i of got.keys()) expect(model.x[i]).toBeLessThan(1500); });
  it('says when the sun leaves, and it has left by then', () => { const t0 = Date.parse('2026-04-15T11:00:00Z'), path = sunPath(t0, t0 + 8 * 3600e3); let k = 0; for (let i = 0; i < model.spots.n && k < 200; i += 37) { const s = sunSpell(model.spots, i, path); if (s.kind !== 'until') continue; k++; expect(model.spots.sunny(i, sunOn(t0))).toBe(true); if (s.at < path[path.length - 1].at) expect(model.spots.sunny(i, sunOn(s.at))).toBe(false); } expect(k).toBeGreaterThan(50); });
  it('knows a street is outside the map', () => { expect(model.near(55.40, 10.38, [day('2026-04-15T11:00:00Z')], Date.parse('2026-04-15T18:00:00Z')).picks).toHaveLength(0); });
});
