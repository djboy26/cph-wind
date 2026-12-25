// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parsePack } from '../ride/pack';
import { bestSize, FLAT_KWH, homesIn, ownShare, priceOf, sums, valueOf, YEARS } from './money';
import { away, inside, PANEL_KW, readRoofs, type Roof } from './roofs';
import { round, WORDS } from './words';
import worth from './worth.json';

const dir = resolve(import.meta.dirname, '../../public/data/tagsol');
const some = async (key: string) => { const b = readFileSync(`${dir}/${key}.bin.gz`); return readRoofs(await parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), key, JSON.parse(readFileSync(`${dir}/index.json`, 'utf8'))); };
const flat = (n: number, yearly: number) => ({ n, made: new Float32Array(n).fill(yearly) });

describe('money', () => {
  it('works out a plain block by hand', () => {
    const c = { homes: 30, subsidy: false }, s = sums(flat(114, 950), 114, c), kw = 114 * PANEL_KW, kwh = kw * 950, made = kwh * 0.952;
    expect(s.kw).toBeCloseTo(50.16, 5); expect(s.kwh).toBeCloseTo(kwh, 3); expect(s.price).toBeCloseTo(355_000 + (10.16 / 20) * 152_500, 0);
    const ratio = made / (30 * FLAT_KWH); expect(s.net).toBeCloseTo(made * valueOf(ratio) - s.price * 0.01, 3); expect(s.perHome).toBeCloseTo(s.net / 30, 6); expect(s.payback).toBeCloseTo(s.price / s.net, 6);
    // 5 % over 20 years: 802.43 a year per 10,000 borrowed.
    expect(s.perHome - s.withLoan).toBeCloseTo((s.price / 10_000) * 802.4259 / 30, 1); expect(s.verdict).toBe('yes');
  });
  it('counts a used kWh above a sold one, and less is used in the block the bigger the plant', () => {
    let last = 2; for (const [r, own, value] of worth.curve) { expect(own).toBeLessThanOrEqual(last); last = own; expect(value).toBeGreaterThanOrEqual(worth.sold); expect(value).toBeLessThan(worth.bought); expect(ownShare(r)).toBeCloseTo(own, 6); }
    expect(ownShare(0)).toBeGreaterThan(0.95); expect(valueOf(99)).toBeCloseTo(worth.curve.at(-1)![2], 6);
  });
  it('says no when it is not earned back while the panels last, and never pretends below nothing', () => {
    expect(sums(flat(8, 420), 8, { homes: 6, subsidy: false }).payback).toBeLessThan(sums(flat(8, 420), 8, { homes: 6, subsidy: false, offer: 900_000 }).payback);
    const dear = sums(flat(40, 900), 40, { homes: 20, subsidy: false, offer: 900_000 }); expect(dear.payback).toBeGreaterThan(YEARS); expect(dear.verdict).toBe('no');
    expect(sums(flat(4, 100), 4, { homes: 6, subsidy: false, offer: 100_000 }).payback).toBe(Infinity);
  });
  it('gives the subsidy by its rules: from 15 kW, 4,000 kr a kW, at most a million', () => {
    const f = flat(700, 900), c = { homes: 100, subsidy: true }; expect(sums(f, 34, c).subsidy).toBe(0); expect(sums(f, 35, c).subsidy).toBeCloseTo(35 * PANEL_KW * 4000, 6); expect(sums(f, 700, c).subsidy).toBe(1_000_000);
    expect(sums(f, 100, c).payback).toBeLessThan(sums(f, 100, { ...c, subsidy: false }).payback);
  });
  it('suggests a size no other size beats', () => {
    const made = Float32Array.from({ length: 300 }, (_, i) => 1000 - i * 1.5), f = { n: 300, made }, c = { homes: 24, subsidy: false }, b = bestSize(f, c), top = sums(f, b, c).withLoan;
    for (let n = 1; n <= 300; n++) expect(sums(f, n, c).withLoan).toBeLessThanOrEqual(top + 1e-9);
    expect(bestSize(flat(0, 0), c)).toBe(0);
  });
  it('prices only rise, and homes come from floors and ground', () => { let last = 0; for (let k = 1; k < 200; k++) { expect(priceOf(k)).toBeGreaterThan(last); last = priceOf(k); } expect(homesIn({ foot: 500, floors: 5 })).toBe(30); });
});

describe.skipIf(!existsSync(`${dir}/index.json`))('roofs', () => {
  it('reads a square: outlines, sun and panels that lie on the roof', async () => {
    const index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8')) as { squares: string[] }; let seen = 0, off = 0, all = 0;
    for (const key of index.squares.filter((_, i) => i % 37 === 5)) for (const r of await some(key)) {
      seen++; expect(r.floors).toBeGreaterThanOrEqual(1); expect(r.top).toBeGreaterThan(3); expect(r.sun.length).toBe(r.w * r.h); expect(r.n * PANEL_KW).toBeLessThan(r.foot * 0.25);
      for (let i = 0; i < r.n; i++) { all++; if (!inside(r.rings, r.at[i * 2], r.at[i * 2 + 1])) off++; expect(r.made[i]).toBeGreaterThanOrEqual(495); expect(r.made[i]).toBeLessThan(1150); expect(r.plane[i]).toBeLessThan(r.planes.length); }
      if (r.n) expect(r.made[0]).toBeGreaterThanOrEqual(r.made[r.n - 1] - 40);
    }
    expect(seen).toBeGreaterThan(20); expect(off / all).toBeLessThan(0.02);
  });
  it('measures the way to an outline', () => { const r = { rings: [new Float32Array([0, 0, 10, 0, 10, 10, 0, 10])] } as Roof; expect(away(r, 5, 5)).toBe(0); expect(away(r, 13, 14)).toBeCloseTo(5, 6); });
});

describe('words', () => {
  it('keeps a star beside every worked-out number, in both languages', () => { for (const w of Object.values(WORDS)) for (const t of [w.yes('1,300'), w.slow('300'), w.loan('400'), w.loanShort('90'), w.own('44'), w.subsidyNote('200,000'), w.back('9', '12,000')]) expect(t).toMatch(/\*/); });
  it('rounds to what an estimate can carry', () => { expect(round(1357)).toBe(1350); expect(round(94)).toBe(90); expect(round(46_812)).toBe(46_800); expect(round(-233)).toBe(-230); });
});
