// src/tagsol/money.ts
// What the panels cost and bring, for a whole block. Every constant has its source here and in docs/tagsol.md.
// kr are today's kr, VAT included; nothing is assumed about future prices.

import worth from './worth.json';
import { PANEL_KW, type Roof } from './roofs';

/** Installers' own published prices for a finished plant, VAT included, kW and kr (energisparer.dk Nov 2026 for 4 and 10 kW, smartsolar.dk Oct 2026 for 25 to 80 kW, the middle of each range). */
const PRICE: [number, number][] = [[4, 53_000], [10, 130_000], [25, 235_000], [40, 355_000], [60, 507_500], [80, 660_000]];
/** Share of the price each year for service, insurance and a new inverter once. */
export const UPKEEP = 0.01;
export const YEARS = 25;
/** Panels lose about 0.4 % a year: the average year of 25. */
const LASTING = 1 - 0.004 * ((YEARS - 1) / 2);
/** What a flat uses in a year without electric heating or an electric car. */
export const FLAT_KWH = 2000;
/** Ground covered times floors, per flat: stairs and walls included. */
const FLAT_M2 = 82;
export const LOAN = { rate: 0.05, years: 20 };
const ANNUITY = LOAN.rate / (1 - (1 + LOAN.rate) ** -LOAN.years);
/** The state's subsidy for solar on blocks of flats: per kW, from 15 kW, at most a million (sparenergi.dk, Dec 2026). */
export const SUBSIDY = { perKw: 4000, fromKw: 15, most: 1_000_000 };

function along(t: [number, number][], x: number): number {
  let i = 1; while (i < t.length - 1 && x > t[i][0]) i++; const [a, p] = t[i - 1], [b, q] = t[i]; return p + ((q - p) * (x - a)) / (b - a);
}
export const priceOf = (kw: number) => (kw <= PRICE[0][0] ? (kw * PRICE[0][1]) / PRICE[0][0] : along(PRICE, kw));
/** Share of the power used in the block at the hour it is made, and what an average kWh is worth, by yearly output over yearly use. */
const OWN = worth.curve.map((r) => [r[0], r[1]] as [number, number]), VALUE = worth.curve.map((r) => [r[0], r[2]] as [number, number]), LAST = worth.curve[worth.curve.length - 1][0];
export const ownShare = (ratio: number) => along(OWN, Math.min(ratio, LAST)), valueOf = (ratio: number) => along(VALUE, Math.min(ratio, LAST));

export const homesIn = (r: Pick<Roof, 'foot' | 'floors'>) => Math.max(1, Math.round((r.foot * r.floors) / FLAT_M2));

export type Verdict = 'yes' | 'slow' | 'no';
export interface Sums {
  n: number; kw: number; /** The first full year. */ kwh: number; own: number; price: number; subsidy: number; /** Left each year after upkeep, average of 25 years. */ net: number; perHome: number; /** What each home pays in. */ share: number; payback: number; /** The same, less a year's payment on a 20-year loan. */ withLoan: number; verdict: Verdict;
}
export interface Choice { homes: number; subsidy: boolean; /** The installer's own offer for the whole plant, kr. */ offer?: number | null }

const sum = (kwh: number, n: number, c: Choice): Sums => {
  const kw = n * PANEL_KW, price = c.offer ?? priceOf(kw), subsidy = c.subsidy && kw >= SUBSIDY.fromKw ? Math.min(SUBSIDY.most, kw * SUBSIDY.perKw, price) : 0, made = kwh * LASTING, ratio = made / (c.homes * FLAT_KWH);
  const net = made * valueOf(ratio) - price * UPKEEP, cost = price - subsidy, payback = net > 0 ? cost / net : Infinity, withLoan = net - cost * ANNUITY;
  return { n, kw, kwh, own: ownShare(ratio), price, subsidy, net, perHome: net / c.homes, share: cost / c.homes, payback, withLoan: withLoan / c.homes, verdict: payback > YEARS ? 'no' : withLoan >= 0 ? 'yes' : 'slow' };
};
const upTo = (r: Pick<Roof, 'made'>, n: number) => { let s = 0; for (let i = 0; i < n; i++) s += r.made[i]; return s * PANEL_KW; };
export const sums = (r: Pick<Roof, 'made' | 'n'>, n: number, c: Choice): Sums => sum(upTo(r, Math.min(n, r.n)), Math.min(n, r.n), c);

/** The number of panels that leaves most after the loan; if none leaves anything, the one that leaves most over the years they last without one. */
export function bestSize(r: Pick<Roof, 'made' | 'n'>, c: Choice): number {
  let kwh = 0, best = 0, most = 0, paid = 0, left = 0, soon = 1, least = Infinity; const d = { ...c, offer: null };
  for (let n = 1; n <= r.n; n++) { kwh += r.made[n - 1] * PANEL_KW; const s = sum(kwh, n, d); if (s.withLoan > most) { most = s.withLoan; best = n; } const l = s.net - (s.price - s.subsidy) / YEARS; if (l > left) { left = l; paid = n; } if (s.payback < least) { least = s.payback; soon = n; } }
  return best || paid || Math.min(soon, r.n);
}
