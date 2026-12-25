// The ten places where a new hospital would bring most people within two hours, one after the other (public/five/hours/best.json).
//   npx rolldown scripts/five/best.ts -o /tmp/best.mjs --platform node && node /tmp/best.mjs foot|bike|car
import { gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { cellAt, gain, H, latOf, lonOf, onRoad, readGrid, solid, spread, W, within, type Way } from '../../src/five/hours/reach';
const dir = 'public/five/hours/', b = gunzipSync(readFileSync(dir + 'grid.bin.gz')), g = readGrid(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer), all = JSON.parse(readFileSync(dir + 'hospitals.json', 'utf8')) as [string, string, string, number, number][];
const way = process.argv[2] as Way, step = { foot: 4, bike: 6, car: 24 }[way], MOST = 120, out: Record<string, number[][]> = {};
for (const who of ['all', 'gov']) {
  const time = new Float32Array(W * H).fill(Infinity); spread(g, way, all.filter((h) => who === 'all' || h[2] === 'Gov').map((h) => solid(g, cellAt(h[3], h[4]))), time);
  console.log(way, who, (100 * within(g, time, MOST) / g.total).toFixed(1), g.total);
  // Lazy greedy: a gain can only shrink as places are added, so only the top of the list is ever worked out again.
  const list: [number, number][] = []; for (let y = step >> 1; y < H; y += step) for (let x = step >> 1; x < W; x += step) { let c = -1; for (let j = -2; j <= 2 && c < 0; j++) for (let i = -2; i <= 2; i++) { const q = (y + j) * W + x + i; if (q >= 0 && q < W * H && g.speed.foot[q] && onRoad(g, q)) { c = q; break; } } if (c >= 0) { const n = gain(g, way, time, c, MOST); if (n > 3000) list.push([n, c]); } }
  list.sort((p, q) => q[0] - p[0]); const best: number[][] = [];
  while (best.length < 10 && list.length) {
    let [n, c] = list.shift()!; const now = gain(g, way, time, c, MOST); if (list.length && now < list[0][0]) { n = now; if (n > 3000) { let i = list.findIndex((l) => l[0] < n); if (i < 0) i = list.length; list.splice(i, 0, [n, c]); } continue; }
    // Then shuffle it to the best spot close by.
    let top = now; for (const r of [Math.max(1, step >> 1), 1]) for (let moved = true, guard = 0; moved && guard < 6; guard++) { moved = false; for (const d of [-W, W, -1, 1, -W - 1, -W + 1, W - 1, W + 1]) { const q = c + d * r; if (g.speed.foot[q] && onRoad(g, q)) { const m = gain(g, way, time, q, MOST); if (m > top) { top = m; c = q; moved = true; } } } }
    spread(g, way, [c], time, MOST); best.push([+lonOf(c).toFixed(4), +latOf(c).toFixed(4), top]);
  }
  out[who] = best; console.log(best.map((x) => x[2]).join(' '), (100 * within(g, time, MOST) / g.total).toFixed(1));
}
writeFileSync(`/tmp/w/best_${way}.json`, JSON.stringify(out));
