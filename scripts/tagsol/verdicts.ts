// scripts/tagsol/verdicts.ts
// The answer for every roof on file: how many blocks would earn, how much, and which are good to look at.
//   VITE_NATIVE=1 npx vite build --ssr scripts/tagsol/verdicts.ts --outDir <tmp> && node <tmp>/verdicts.js public/data/tagsol
import { readFileSync } from 'node:fs';
import { parsePack } from '../../src/ride/pack';
import { toLonLat } from '../../src/ride/geo';
import { bestSize, homesIn, sums } from '../../src/tagsol/money';
import { readRoofs } from '../../src/tagsol/roofs';

const dir = process.argv[2], index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8')), rows: { home: boolean; name: string; v: string; homes: number; perHome: number; payback: number; kw: number; back: number; v2: string; perHome2: number; at: string }[] = [];
for (const key of index.squares as string[]) {
  const b = readFileSync(`${dir}/${key}.bin.gz`); for (const r of readRoofs(await parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), key, index)) {
    const homes = homesIn(r), [lon, lat] = toLonLat((r.box[0] + r.box[2]) / 2, (r.box[1] + r.box[3]) / 2), at = `${lat.toFixed(5)},${lon.toFixed(5)}`; if (!r.n) { rows.push({ home: r.home, name: r.name, v: 'none', homes, perHome: 0, payback: Infinity, kw: 0, back: 0, v2: 'none', perHome2: 0, at }); continue; }
    const home = r.home, c = { homes, subsidy: false }, s = sums(r, bestSize(r, c), c), d = { homes, subsidy: true }, t = sums(r, bestSize(r, d), d); rows.push({ home, name: r.name, v: s.verdict, homes, perHome: s.perHome, payback: s.payback, kw: s.kw, back: s.share, v2: t.verdict, perHome2: t.perHome, at });
  }
}
rows.splice(0, rows.length, ...rows.filter((r) => r.home)); // only where the map says people live
const pc = (l: number[], ...q: number[]) => { const s = [...l].sort((a, b) => a - b); return q.map((p) => Math.round(s[Math.floor(p * (s.length - 1))] * 10) / 10).join(' / '); }, total = rows.reduce((s, r) => s + r.homes, 0);
for (const k of ['v', 'v2'] as const) for (const v of ['yes', 'slow', 'no', 'none']) { const l = rows.filter((r) => r[k] === v); console.log(k === 'v' ? 'no subsidy' : 'subsidy   ', v, l.length, `${((l.length / rows.length) * 100).toFixed(0)} % of roofs, ${((l.reduce((s, r) => s + r.homes, 0) / total) * 100).toFixed(0)} % of homes`); }
const y = rows.filter((r) => r.v === 'yes'); console.log('of those that pay, quarter/middle/three quarters: kr per home', pc(y.map((r) => r.perHome), 0.25, 0.5, 0.75), 'payback', pc(y.map((r) => r.payback), 0.25, 0.5, 0.75), 'kW', pc(y.map((r) => r.kw), 0.25, 0.5, 0.75), 'homes', pc(y.map((r) => r.homes), 0.25, 0.5, 0.75));
console.log('roofs', rows.length, 'homes', total);
if (process.argv[3]) for (const r of y.filter((q) => new RegExp(process.argv[3]).test(q.name)).sort((a, b) => b.kw - a.kw).slice(0, +(process.argv[4] ?? 12))) console.log(r.name, r.at, r.homes, 'homes', Math.round(r.perHome), 'kr', r.payback.toFixed(1), 'y', Math.round(r.kw), 'kW');
