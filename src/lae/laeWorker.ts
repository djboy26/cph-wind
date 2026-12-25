// src/lae/laeWorker.ts
// The model off the main thread, so dragging the slider never waits for 16,912 sums.

import { dataUrl } from '../data/base';
import { readPack } from '../ride/pack';
import type { Moment } from './hours';
import { Model, type Nearby } from './model';
import type { Towers } from './shelter';
import { sunOn } from './spots';

export type LaeIn =
  | { type: 'load'; leaf: boolean }
  | { type: 'felt'; id: number; m: Moment }
  | { type: 'near'; id: number; lat: number; lon: number; ms: Moment[]; dayEnd: number };
/** Where every spot is: `off` metres right of its street's middle line, on a piece `len` long running at compass bearing `deg`. */
export interface Places { x: Float32Array; z: Float32Array; deg: Float32Array; len: Float32Array; off: Float32Array }
/** `t` is NaN where there is no result. `lo` and `hi` are the ends of the colour scale, deg C. `inSun` is a share, 0..1. */
export interface FeltNow { t: Float32Array; lo: number; hi: number; inSun: number; sunUp: boolean }
export type LaeOut = { type: 'ready'; places: Places } | { type: 'failed'; why: string } | ({ type: 'felt'; id: number } & FeltNow) | { type: 'near'; id: number; r: Nearby };

/** The scale never gets narrower than this, or a grey day would be painted as if its half degrees mattered. */
const NARROWEST = 5;
const out = (m: LaeOut, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);
let model: Promise<Model> | null = null;

function scale(t: Float32Array): [number, number] {
  const s = t.filter((v) => !Number.isNaN(v)).sort(), at = (q: number) => s[Math.round(q * (s.length - 1))]; let lo = at(0.03), hi = at(0.97); const m = (lo + hi) / 2;
  if (hi - lo < NARROWEST) { lo = m - NARROWEST / 2; hi = m + NARROWEST / 2; } return [Math.round(lo), Math.max(Math.round(lo) + NARROWEST, Math.round(hi))];
}

self.onmessage = async (e: MessageEvent<LaeIn>) => {
  const q = e.data;
  if (q.type === 'load') {
    const load = async () => { const tall = fetch(dataUrl('lae/towers.json')).then((r) => { if (!r.ok) throw new Error(`towers ${r.status}`); return r.json() as Promise<Towers>; }), [w, s, g] = await Promise.all(['app/wind.bin.gz', q.leaf ? 'lae/spots-leaf.bin.gz' : 'lae/spots.bin.gz', 'app/graph.bin.gz'].map((f) => readPack(dataUrl(f)))); return new Model(w, s, g, await tall); };
    model = load(); try { const m = await model; out({ type: 'ready', places: { x: m.x, z: m.z, deg: m.deg, len: m.len, off: m.spots.off } }); } catch (err) { out({ type: 'failed', why: String(err) }); } return;
  }
  const m = await model?.catch(() => null); if (!m) return;
  if (q.type === 'felt') { const t = m.felt(q.m), [lo, hi] = scale(t), sun = sunOn(q.m.at); let n = 0; for (const i of m.known) if (m.spots.sunny(i, sun)) n++; out({ type: 'felt', id: q.id, t, lo, hi, inSun: n / m.known.length, sunUp: sun.altitudeDeg > 0 }, [t.buffer]); }
  if (q.type === 'near') out({ type: 'near', id: q.id, r: m.near(q.lat, q.lon, q.ms, q.dayEnd) });
};
