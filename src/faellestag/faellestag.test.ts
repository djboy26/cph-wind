import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parsePack } from '../ride/pack';
import { inside, readRoofs } from '../tagsol/roofs';
import { costOf, matched, mostHomes, share, someHomes, worthIt } from './money';
import { City, type Site } from './sites';

const at = (f: string) => `public/data/faellestag/${f}`, bytes = (f: string) => { const b = new Uint8Array(gunzipSync(readFileSync(at(f)))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const index = JSON.parse(readFileSync(at('index.json'), 'utf8')) as ConstructorParameters<typeof City>[0], city = new City(index, await parsePack(bytes('homes.bin.gz')));
const hall = city.sites.find((s) => s.id === 'bragesgade-5')!, hospital = city.sites.find((s) => s.id === 'inge-lehmanns-vej-7')!;

describe('sharing', () => {
  it('adds up: every kWh made is used by the building, shared, or sold', () => {
    for (const s of city.sites) { expect(Math.abs(s.own + s.left - s.made)).toBeLessThanOrEqual(1); expect(s.own).toBeLessThanOrEqual(s.need + 1); if (!worthIt(s)) continue; const S = share(s, someHomes(s)); expect(S.used + S.rest).toBeCloseTo(s.left, 6); expect(S.rest).toBeGreaterThanOrEqual(-1); }
  });
  it('gives more homes more in all and less each', () => {
    let all = 0, each = Infinity; for (let n = 1; n <= mostHomes(hall); n += 37) { const S = share(hall, n); expect(S.all).toBeGreaterThan(all); expect(S.each).toBeLessThanOrEqual(each + 0.6); all = S.all; each = S.each; }
  });
  it('never gives a home more than it uses', () => { for (const s of city.sites) for (const [n, kwh] of s.curve) { expect(kwh).toBeLessThanOrEqual(n * 2000); expect(kwh).toBeLessThanOrEqual(s.left + 1); } });
  it('reads between the counted points on a straight line', () => { const s = { curve: [[10, 100, 80], [20, 160, 120]] as Site['curve'] }; expect(matched(s, 15)).toEqual([130, 100]); expect(matched(s, 5)).toEqual([50, 40]); expect(matched(s, 99)).toEqual([160, 120]); });
  it('takes the homes’ saving from the owner, less the VAT', () => { const S = share(hall, 500); expect(S.givesUp).toBeCloseTo(S.all * 0.8, 6); expect(S.give).toBeGreaterThan(S.sell); expect(S.sell).toBeCloseTo(S.cost / (hall.saved + hall.sold - S.cost * 0.01), 6); expect(costOf(80)).toBe(528_000); });
  it('says so when a building needs all its power itself', () => { expect(worthIt(hospital)).toBe(false); expect(worthIt(hall)).toBe(true); expect(someHomes(hall)).toBeLessThanOrEqual(mostHomes(hall)); });
});

describe('the city', () => {
  it('lists each roof’s homes from the nearest outwards', () => { for (const s of city.sites) { const l = city.around(s); let m = 0, n = 0; for (const q of l) { expect(q.m).toBeGreaterThanOrEqual(m); expect(q.m).toBeLessThanOrEqual(400); expect(q.before).toBe(n); m = q.m; n += city.homes[q.b].n; } expect(n).toBe(s.homes); } });
  it('finds a building of homes at a point and the roofs that reach it', () => { const q = city.around(hall)[0], h = city.homes[q.b], x = (h.box[0] + h.box[2]) / 2, z = (h.box[1] + h.box[3]) / 2; const b = city.home(x, z, 40); expect(b).toBeGreaterThanOrEqual(0); const l = city.reaching(x, z, q.b); expect(l.some((r) => r.site === hall && r.near?.before === 0)).toBe(true); for (let i = 1; i < l.length; i++) expect(l[i].m).toBeGreaterThanOrEqual(l[i - 1].m); expect(city.reaching(1e5, 1e5, -1)).toEqual([]); expect(city.home(1e5, 1e5)).toBe(-1); });
  it('keeps the roofs where the outlines are, with the panels it counts', async () => {
    for (const s of [hall, hospital]) { const r = readRoofs(await parsePack(bytes(`${s.id}.bin.gz`)), s.sq, index), n = r.reduce((a, q) => a + q.n, 0); expect(n).toBe(s.n); expect(r.reduce((a, q) => a + q.made.reduce((x, y) => x + y, 0) * 0.44 * 0.952, 0) / s.made).toBeCloseTo(1, 1); let on = 0; for (const q of r) for (let i = 0; i < q.n; i++) if (inside(q.rings, q.at[i * 2], q.at[i * 2 + 1])) on++; expect(on / n).toBeGreaterThan(0.99); for (const q of r) expect(city.places.some((p) => p.site === s && Math.abs(p.box[0] - q.box[0]) < 0.5 && Math.abs(p.box[1] - q.box[1]) < 0.5)).toBe(true); }
  });
});
