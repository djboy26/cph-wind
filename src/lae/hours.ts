// src/lae/hours.ts
// The forecast between its hours, and which stretch of day the slider covers.

import type { ForecastStep } from '../api/weather';
import type { Wind } from '../math';
import type { Air } from './comfort';
import { daylight } from './spots';

export interface Moment { at: number; air: Air; wind: Wind; precipMm: number; symbol: string }

const cloudOf = (s: ForecastStep) => { const c = s.conditions, k = c.symbolCode ?? ''; return c.cloudPct !== undefined ? c.cloudPct / 100 : /clearsky/.test(k) ? 0.05 : /fair/.test(k) ? 0.25 : /partly/.test(k) ? 0.5 : 0.95; };

/** The forecast at any minute, on a straight line between the two hours round it; null further than an hour from any. */
export function momentAt(steps: ForecastStep[], at: number): Moment | null {
  const T = steps.map((s) => Date.parse(s.time)); let i = T.findIndex((t) => t > at); if (i < 0) i = steps.length; const a = steps[Math.max(0, i - 1)], b = steps[Math.min(steps.length - 1, i)];
  if (!a || !b) return null; const ta = Date.parse(a.time), tb = Date.parse(b.time); if (at < ta - 3_600_000 || at > tb + 3_600_000) return null;
  const u = tb > ta ? Math.min(1, Math.max(0, (at - ta) / (tb - ta))) : 0, mix = (p: number, q: number) => p + (q - p) * u, R = Math.PI / 180;
  // The wind as an arrow, so half way between 350 and 10 degrees is north and not south.
  const vx = mix(a.wind.speedMs * Math.sin(a.wind.directionDeg * R), b.wind.speedMs * Math.sin(b.wind.directionDeg * R)), vy = mix(a.wind.speedMs * Math.cos(a.wind.directionDeg * R), b.wind.speedMs * Math.cos(b.wind.directionDeg * R)), hour = u < 1 ? a : b;
  return { at, air: { tempC: mix(a.conditions.tempC ?? 8, b.conditions.tempC ?? 8), humidityPct: mix(a.conditions.humidityPct ?? 75, b.conditions.humidityPct ?? 75), cloud: mix(cloudOf(a), cloudOf(b)) },
    wind: { speedMs: mix(a.wind.speedMs, b.wind.speedMs), directionDeg: ((Math.atan2(vx, vy) / R) + 360) % 360 }, precipMm: hour.conditions.precipMm ?? 0, symbol: hour.conditions.symbolCode ?? '' };
}

export const QUARTER = 15 * 60_000;
export interface Span { from: number; to: number; /** The first moment is this very minute. */ now: boolean; tomorrow: boolean }

/** From now to sunset; before sunrise the whole coming day, and in the last half hour of light tomorrow's. */
export function spanFor(now: number, lastStep: number): Span {
  let d = daylight(now), tomorrow = false; if (now > d.set - 2 * QUARTER) { d = daylight(now + 86_400_000); tomorrow = true; }
  const now_ = now > d.rise, from = now_ ? now : Math.ceil(d.rise / QUARTER) * QUARTER; return { from, to: Math.max(from, Math.min(d.set, lastStep)), now: now_, tomorrow };
}
