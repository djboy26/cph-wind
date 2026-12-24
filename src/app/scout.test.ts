import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { paramsFor } from '../cyclist/bikeTypes';
import { effectiveSpeed } from '../cyclist/speed';
import { buildTrack, clockOn, shareDone, turnAt } from '../ride/nav';
import { parsePack } from '../ride/pack';
import { unpackGraph, type PackedNetwork } from '../routing/packedGraph';
import { routeMetrics } from '../routing/windRoute';
import { scout, weigh } from './scout';
import { findWays, type Way } from './ways';

const F = 'public/data/app/graph.bin.gz', wind = (speedMs: number, directionDeg: number) => ({ speedMs, directionDeg }), params = paramsFor('commuter');

describe.runIf(existsSync(F))('an easier way from here, on the real streets', () => {
  // Christianshavn to Bispebjerg, set out in a southwesterly that turns northwest and freshens.
  const before = wind(10, 200), after = wind(13, 290); let net: PackedNetwork, way: Way;
  beforeAll(async () => { const b = gunzipSync(readFileSync(F)); net = unpackGraph(await parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)); way = findWays(net, { start: { lat: 55.6723, lon: 12.5912 }, end: { lat: 55.713, lon: 12.54 }, wind: before, hours: [], params }).ways[0]; });
  const at = (atM: number, w = after) => scout(net, { path: way.path, atM, leadM: 80, wind: w, params });

  it('has nothing to say while the wind is the one the way was chosen in', () => { for (const d of [0, 900, 2500, 4500]) expect(at(d, before).gainS).toBeLessThan(15); });
  it('finds one when the wind has turned, and the saving is the real difference between the two', () => {
    const r = at(900); expect(r.gainS).toBeGreaterThan(60); expect(routeMetrics(way.path, after, params).timeS - routeMetrics(r.way!.path, after, params).timeS).toBeCloseTo(r.gainS, 3);
  });
  it('starts from the rider: the same way until they part, and that is ahead with room to answer', () => {
    const r = at(900), p = r.way!.path; let d = 0, i = 0; while (p.nodes[i + 1] === way.path.nodes[i + 1]) d += p.edges[i++].lengthM;
    expect(d).toBeCloseTo(r.partM, 6); expect(r.partM).toBeGreaterThanOrEqual(980); expect(p.nodes[p.nodes.length - 1]).toBe(way.path.nodes[way.path.nodes.length - 1]);
    p.edges.forEach((e, k) => expect(e.to).toBe(p.nodes[k + 1])); expect(p.edges.reduce((s, e) => s + e.lengthM, 0)).toBeCloseTo(p.distanceM, 6);
  });
  it('never sends anybody straight back where they came from', () => { for (let d = 0; d < way.path.distanceM; d += 350) { const r = at(d); if (r.way) r.way.path.nodes.forEach((n, i, a) => { if (i > 1) expect(n).not.toBe(a[i - 2]); }); } });
  it('is quiet at the end of the ride', () => { expect(at(way.path.distanceM - 40).way).toBeNull(); expect(at(way.path.distanceM + 500).way).toBeNull(); });
  it('names the turn where the ways part', () => { const r = at(900), t = buildTrack(r.way!, after, (id) => net.nameOf.get(id) ?? ''), q = turnAt(t, r.partM); expect(q.street).not.toBe(''); expect(q.kind).not.toBe('arrive'); });
  it('the clock on the line agrees with the planner, so the arrival moves by what was promised', () => {
    const r = at(900), left = (w: Way) => { const t = buildTrack(w, after, () => ''), c = clockOn(t, (h) => effectiveSpeed(h, params)); return routeMetrics(w.path, after, params).timeS * (1 - shareDone(t, c, 900)); };
    expect(Math.abs(left(way) - left(r.way!) - r.gainS)).toBeLessThan(3);
  });
});

describe('when to ask', () => {
  it('takes the first answer as what the rider chose knowingly', () => { expect(weigh(180, null)).toEqual({ ask: false, known: 180 }); });
  it('asks for a minute more than that, not for less', () => { expect(weigh(239, 180).ask).toBe(false); expect(weigh(240, 180)).toEqual({ ask: true, known: 180 }); });
  it('forgets a chance that has gone by', () => { const a = weigh(20, 180); expect(a).toEqual({ ask: false, known: 20 }); expect(weigh(95, a.known).ask).toBe(true); });
  it('does not ask again about the same saving after a no', () => { expect(weigh(150, 150).ask).toBe(false); expect(weigh(140, 150).ask).toBe(false); });
});
