// src/app/planWorker.ts
// Keeps the street network off the main thread: loads it, finds the ways (ways.ts), answers.

import { dataUrl } from '../data/base';
import { readPack } from '../ride/pack';
import { unpackGraph, type PackedNetwork } from '../routing/packedGraph';
import { findWays, hourTimes, type Ask, type HourTime, type Way } from './ways';

export type PlanIn = Ask & { type: 'plan'; id: number };
export type PlanOut = { type: 'ready' } | { type: 'failed' } | { type: 'ways'; id: number; ways: Way[] } | { type: 'hours'; id: number; hours: HourTime[] };

const ctx = self as unknown as Worker, say = (m: PlanOut) => ctx.postMessage(m);
let net: PackedNetwork | null = null, waiting: PlanIn | null = null;

function plan(m: PlanIn) {
  const { found, ways, s, e } = findWays(net!, m); say({ type: 'ways', id: m.id, ways });
  if (found.length && m.hours.length) say({ type: 'hours', id: m.id, hours: hourTimes(net!, found, s, e, m) });
}

ctx.onmessage = (e: MessageEvent<PlanIn>) => { if (net) plan(e.data); else waiting = e.data; };
void (async () => {
  try { net = unpackGraph(await readPack(dataUrl('app/graph.bin.gz'))); say({ type: 'ready' }); if (waiting) plan(waiting); waiting = null; } catch (err) { console.warn('streets', err); say({ type: 'failed' }); }
})();

