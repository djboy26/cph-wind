import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { paramsFor } from '../cyclist/bikeTypes';
import { parsePack } from '../ride/pack';
import { unpackGraph, type PackedNetwork } from '../routing/packedGraph';
import { TRY } from './places';
import { findWays, hourTimes, type Ask } from './ways';

const F = 'public/data/app/graph.bin.gz', wind = (speedMs: number, directionDeg: number) => ({ speedMs, directionDeg });

describe.runIf(existsSync(F))('the ways there, on the real streets', () => {
  let net: PackedNetwork; beforeAll(async () => { const b = gunzipSync(readFileSync(F)); net = unpackGraph(await parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)); });
  const ask = (k: number, w = wind(9, 230)): Ask => ({ ...TRY[k], wind: w, hours: [w, wind(5, 90), wind(12, 300), wind(2, 0)], params: paramsFor('commuter') });

  it('shows one to three ways, the lightest first, each with a street to call it by', () => {
    for (const k of [0, 1, 2]) for (const d of [20, 110, 200, 290]) {
      const { ways } = findWays(net, ask(k, wind(9, d))); expect(ways.length).toBeGreaterThan(0); expect(ways.length).toBeLessThanOrEqual(3); expect(ways.some((r) => r.shortest)).toBe(true);
      expect(ways.every((r) => r.via && r.streets.length === r.path.edges.length)).toBe(true); expect(new Set(ways.map((r) => r.via)).size).toBe(ways.length);
      for (const r of ways) expect(r.metrics.timeS).toBeLessThan(ways[0].metrics.timeS * 1.4);
    }
  }, 60_000);
  it('the hour chart agrees with the cards about now, and never promises less than another hour can give', () => {
    const m = ask(0), { found, ways, s, e } = findWays(net, m), h = hourTimes(net, found, s, e, m); expect(h).toHaveLength(m.hours.length); expect(Math.abs(h[0].timeS - ways[0].metrics.timeS)).toBeLessThan(20);
    m.hours.forEach((w, i) => { const there = findWays(net, { ...m, wind: w }).ways[0].metrics.timeS; expect(there).toBeLessThan(h[i].timeS * 1.01); expect(h[i].timeS).toBeLessThan(there * 1.06); });
  }, 60_000);
  it('the way home into the wind takes longer than the way out with it', () => {
    const m = ask(0, wind(10, 320)), out = findWays(net, m).ways[0], back = findWays(net, { ...m, start: m.end, end: m.start }).ways[0]; expect(back.metrics.timeS).toBeGreaterThan(out.metrics.timeS * 1.15);
  }, 60_000);
});
