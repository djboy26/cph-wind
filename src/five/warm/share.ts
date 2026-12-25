import type { Region } from '../europe/land';

export const EU = new Set('AT BE BG CY CZ DE DK EE EL ES FI FR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' '));
export const COST = 1200, KEPT = 0.8; // euros for one kilowatt of panels on a large roof; share of the sunlight's worth that reaches the meter
/** Homes whose people say they cannot keep them warm. */
export const homes = (r: Region) => (r.pop && r.cold !== null && r.size && EU.has(r.c) ? (r.pop * r.cold) / 100 / r.size : 0);
/** Kilowatt-hours a year from one kilowatt of panels at the best tilt. A panel is rated at 1,000 W of light, and `sun` is the mean light on it in W/m². */
export const kwh = (r: Region) => ((r.sun * 8766) / 1000) * KEPT;
/** Euros a year one kilowatt takes off the bill. Only the price of the energy itself: grid fees and taxes are still paid. */
export const worth = (r: Region) => kwh(r) * (r.price ?? 0);

export type Order = 'saving' | 'cold';
export interface Plan { lit: number[]; homes: number; spent: number; saved: number }
/** Hands each cold home `kw` kilowatts, region by region, until the money is gone. First where a euro saves most, or where most homes are cold. */
export function plan(regions: Region[], budget: number, kw: number, order: Order = 'saving'): Plan {
  const lit = regions.map(() => 0), by = (i: number) => (order === 'saving' ? worth(regions[i]) : regions[i].cold!); let left = budget, n = 0, saved = 0;
  for (const i of regions.map((_, k) => k).filter((k) => homes(regions[k]) && worth(regions[k])).sort((a, b) => by(b) - by(a))) { const h = homes(regions[i]), can = Math.min(h, left / (COST * kw)); if (can <= 0) break; lit[i] = can / h; left -= can * COST * kw; n += can; saved += can * kw * worth(regions[i]); }
  return { lit, homes: n, spent: budget - left, saved };
}
