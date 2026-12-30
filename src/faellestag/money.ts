// src/faellestag/money.ts
// What sharing a public roof's spare power is worth, to the homes and to the owner. The hours are already counted
// (scripts/faellestag/write.py); this reads between its points. Sources: docs/faellestag.md.

import { FLAT_KWH, priceOf, UPKEEP } from '../tagsol/money';
import type { Site } from './sites';

const VAT = 1.25;
/** A public owner gets its VAT back. */
export const costOf = (kw: number) => priceOf(kw) / VAT;

/** kWh and kr of the spare power that `n` homes can use in the hour it is made. */
export function matched(s: Pick<Site, 'curve'>, n: number): [number, number] {
  let a: [number, number, number] = [0, 0, 0]; for (const b of s.curve) { if (n <= b[0]) { const t = (n - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; } a = b; } return [a[1], a[2]];
}
/** The fewest homes that use this share of the spare power, or all within reach. */
function toUse(s: Pick<Site, 'curve' | 'left' | 'homes'>, share: number): number {
  const goal = s.left * share; let a: [number, number, number] = [0, 0, 0]; for (const b of s.curve) { if (b[1] >= goal) return Math.max(1, Math.ceil(a[0] + ((b[0] - a[0]) * (goal - a[1])) / (b[1] - a[1] || 1))); a = b; } return s.homes;
}
const neat = (n: number) => { const s = n < 20 ? 1 : n < 100 ? 5 : n < 1000 ? 10 : 50; return Math.max(1, Math.round(n / s) * s); };
/** Where the slider ends, and where it starts: four fifths of the spare power used. */
export const mostHomes = (s: Site) => Math.min(s.homes, neat(toUse(s, 0.95))), someHomes = (s: Site) => Math.min(mostHomes(s), neat(toUse(s, 0.8)));

export interface Share {
  n: number; /** Spare kWh the homes use, and the kWh nobody near can use. */ used: number; rest: number; /** kr a year. */ all: number; each: number; /** Of a flat's own use. */ part: number;
  /** What the owner would have been paid for the power it gives away. */ givesUp: number; cost: number; /** Years until the owner has its money back: spare power sold, or the homes' part given away. */ sell: number; give: number;
}
export function share(s: Site, n: number): Share {
  const [used, all] = matched(s, n), givesUp = all / VAT, cost = costOf(s.kw), net = s.saved + s.sold - cost * UPKEEP, back = (v: number) => (v > 0 ? cost / v : Infinity);
  return { n, used, rest: s.left - used, all, each: all / n, part: used / n / FLAT_KWH, givesUp, cost, sell: back(net), give: back(net - givesUp) };
}
/** Less than this and there is nothing to share out: under 5,000 kWh a year, or under 25 kr for each home. */
export const worthIt = (s: Site) => { if (s.left < 5000 || !s.homes) return false; const n = someHomes(s); return share(s, n).each >= 25; };
