// src/app/planWorker.ts
// Keeps the street network off the main thread: loads it, finds the ways (ways.ts), looks for an
// easier one during a ride (scout.ts), answers.

import { dataUrl } from '../data/base';
import { readPack } from '../ride/pack';
import { unpackGraph, type PackedNetwork } from '../routing/packedGraph';
import { scout, type ScoutAsk, type Scouted } from './scout';
import { findWays, hourTimes, type Ask, type HourTime, type Way } from './ways';

export type PlanIn = Ask & { type: 'plan'; id: number };
export type ScoutIn = ScoutAsk & { type: 'scout'; id: number };
export type PlanOut = { type: 'ready' } | { type: 'failed' } | { type: 'ways'; id: number; ways: Way[] } | { type: 'hours'; id: number; hours: HourTime[] } | ({ type: 'scouted'; id: number } & Scouted);

const ctx = self as unknown as Worker, say = (m: PlanOut) => ctx.postMessage(m);
let net: PackedNetwork | null = null, waiting: PlanIn | null = null;

function plan(m: PlanIn) {
  const { found, ways, s, e } = findWays(net!, m); say({ type: 'ways', id: m.id, ways });
  if (found.length && m.hours.length) say({ type: 'hours', id: m.id, hours: hourTimes(net!, found, s, e, m) });
}

ctx.onmessage = ({ data: m }: MessageEvent<PlanIn | ScoutIn>) => { if (m.type === 'scout') { if (net) say({ type: 'scouted', id: m.id, ...scout(net, m) }); } else if (net) plan(m); else waiting = m; };
void (async () => {
  try { net = unpackGraph(await readPack(dataUrl('app/graph.bin.gz'))); say({ type: 'ready' }); if (waiting) plan(waiting); waiting = null; } catch (err) { console.warn('streets', err); say({ type: 'failed' }); }
})();

