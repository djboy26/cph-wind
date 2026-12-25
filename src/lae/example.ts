// src/lae/example.ts
// A made-up day for when the forecast is away, and for showing spring at Christmas. Always labelled as an example.

import type { ForecastStep } from '../api/weather';

/** 10:00 in Copenhagen on 14 May 2026. */
export const MAY = Date.parse('2026-05-14T08:00:00Z');

/** Made-up, ordinary weather: a fair day with a west wind of 5 m/s, warmest at three. */
export function exampleSteps(from: number): ForecastStep[] {
  const spring = new Date(from).getUTCMonth(), warm = spring >= 4 && spring <= 8 ? 12 : spring === 3 || spring === 9 ? 8 : 3, t0 = Math.floor(from / 3_600_000) * 3_600_000;
  return Array.from({ length: 36 }, (_, i) => { const at = t0 + i * 3_600_000, h = (at / 3_600_000 + 1) % 24, swing = Math.cos(((h - 15) / 12) * Math.PI); return { time: new Date(at).toISOString(), wind: { speedMs: 5, directionDeg: 260 }, conditions: { tempC: warm + 2.5 * swing, humidityPct: 65 - 10 * swing, cloudPct: 25, precipMm: 0, symbolCode: 'fair_day' } }; });
}
