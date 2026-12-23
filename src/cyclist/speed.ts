// src/cyclist/speed.ts
// How fast a rider goes in a given headwind: the exact solution of the power balance, for every
// bike type. A rider holds power, not speed, so v solves
//
//   P = [ 1/2 rho CdA |v + h|(v + h) + Crr m g ] v          h = headwind, + against
//
// with P set by the speed in still air. The straight line used before (0.5 m/s lost per m/s of
// headwind) is this curve's slope near calm; at 12 m/s of wind it made a 19 km ride 93 minutes
// where the balance gives 65. The solve is tabulated once per bike, 0.125 m/s apart, because the
// router asks a few hundred thousand times per search.

import { CITY_RIDER, powerFor, steadySpeed, type Rider } from '../ride/physics';
import type { CyclingParams } from '../routing/windRoute';

/** What an e-bike's motor may give, W, until the EU limit cuts it. */
export const ASSIST_W = 250;
/** What its rider adds, W. */
const EBIKE_LEGS_W = 75;

const H0 = -20, STEP = 0.125, N = 321;
const tables = new Map<string, Float64Array>();

/** Unclamped speed for one headwind, m/s. */
export function solveSpeed(headwindMs: number, p: Pick<CyclingParams, 'baseSpeedMs' | 'cdA' | 'assisted'>): number {
  const r: Rider = { ...CITY_RIDER, cdA: p.cdA };
  if (!p.assisted) return steadySpeed(powerFor(p.baseSpeedMs, 0, r), headwindMs, r);
  // The motor holds the cruising speed as long as 250 W is enough; past it, only the legs and the wind push.
  return Math.max(Math.min(p.baseSpeedMs, steadySpeed(EBIKE_LEGS_W + ASSIST_W, headwindMs, r)), steadySpeed(EBIKE_LEGS_W, headwindMs, r));
}

function table(p: CyclingParams): Float64Array {
  const key = `${p.baseSpeedMs}|${p.cdA}|${p.assisted}`;
  let t = tables.get(key);
  if (!t) { t = Float64Array.from({ length: N }, (_, i) => solveSpeed(H0 + i * STEP, p)); tables.set(key, t); }
  return t;
}

/** Cycling speed into a given headwind, m/s: the power balance, clamped to walking pace below and the bike's safe top speed above. */
export function effectiveSpeed(headwindMs: number, p: CyclingParams): number {
  const t = table(p), q = Math.max(0, Math.min(N - 1.0001, (headwindMs - H0) / STEP)), i = Math.floor(q), v = t[i] + (t[i + 1] - t[i]) * (q - i);
  return Math.max(p.minSpeedMs, Math.min(p.maxSpeedMs, v));
}
