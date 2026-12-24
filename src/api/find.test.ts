// src/api/find.test.ts
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { parsePack } from '../ride/pack';
import { Finder, fold } from './find';

const load = async (n: string) => { const b = gunzipSync(readFileSync(`public/data/app/${n}.bin.gz`)); return parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
let f: Finder;
beforeAll(async () => { f = new Finder(await load('find')); f.addNumbers(await load('numbers')); });
const first = (q: string) => f.search(q)[0]?.primary;

describe('search over the map\'s own places', () => {
  it('spells the Danish letters every way people type them', () => {
    expect(fold('Åboulevard')).toBe(fold('aaboulevard')); expect(fold('Nørrebro')).toBe(fold('noerrebro')); expect(fold('Sankt Hans Torv')).toBe(fold('skt. hans torv')); expect(fold('Rådhus')).toBe('radhus');
    for (const q of ['nørrebrogade', 'norrebrogade', 'Noerrebrogade', 'NØRREBROG']) expect(first(q)).toBe('Nørrebrogade');
  });
  it('finds what people ride to', () => {
    const want: Record<string, string> = { nyhavn: 'Nyhavn', tivoli: 'Tivoli', rigshosp: 'Rigshospitalet', christianshavn: 'Christianshavn', 'nørreport st': 'Nørreport St.', refshaleøen: 'Refshaleøen', 'dronning louises bro': 'Dronning Louises Bro', fælledparken: 'Fælledparken', østerbro: 'Østerbro' };
    for (const [q, name] of Object.entries(want)) expect(f.search(q).slice(0, 2).map((p) => p.primary), q).toContain(name);
  });
  it('lists one place once, though the map has it as a street and a square', () => { for (const q of ['nyhavn', 'kongens nytorv', 'langebro']) { const n = f.search(q).map((p) => p.primary); expect(n.filter((x) => x === n[0])).toHaveLength(1); } });
  it('knows every house', () => {
    const [p] = f.search('Nørrebrogade 45'); expect(p.primary).toMatch(/^Nørrebrogade 45/); expect(p.secondary).toBe('2200 København N'); expect(Math.hypot((p.lat - 55.6892) * 111320, (p.lon - 12.5575) * 62750)).toBeLessThan(700);
    expect(f.search('strandvejen 100, 2900')[0].secondary).toMatch(/^2900/); expect(first('vesterbrogade 3')).toBe('Vesterbrogade 3');
  });
  it('forgives a slip', () => { expect(first('nørrebogade')).toBe('Nørrebrogade'); expect(f.search('christanshavn').map((p) => p.primary)).toContain('Christianshavn'); });
  it('names a point by its address, there and back', () => { for (const q of ['Nørrebrogade 45', 'Istedgade 20', 'Amagerbrogade 100']) { const [p] = f.search(q); expect(f.at(p.lat, p.lon)?.secondary).toBe(p.secondary); expect(f.at(p.lat, p.lon)?.primary.split(' ')[0]).toBe(p.primary.split(' ')[0]); } });
  it('has nothing for nonsense, and answers within a frame', () => { expect(f.search('xqzvkj')).toEqual([]); expect(f.search('a')).toEqual([]); const t = performance.now(); for (const q of ['no', 'chr', 'vesterb', 'nørrebrogade 1', 'xqzvkjw']) f.search(q); expect((performance.now() - t) / 5).toBeLessThan(60); });
});
