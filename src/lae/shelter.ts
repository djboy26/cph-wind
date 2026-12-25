// src/lae/shelter.ts
// What the street wind formula (src/math) is worth, and what Læ therefore makes of it. The formula itself is untouched.
//
// It was run on published wind-tunnel measurements of a low Japanese neighbourhood (Niigata, zenodo.org/records/15429018), 2026-12-25:
//   of two streets, the one it calls calmer was calmer in 76 % of pairs
//   its middle pair differs 0.46 : 1, the measured one 0.72 : 1, so it exaggerates
//   with a 60 m tower in the neighbourhood it was right in 47 % of pairs: a coin toss
// From the first two follow, if errors are even on a log scale: a real difference of 0.42 times the formula's (ln 0.72 / ln 0.46), and
// single streets straying from that by 0.33 (ln 0.72 / 0.71 standard deviations between two, / sqrt 2 for one). All of it borrowed from
// another city's tunnel, so everything here is an estimate too.

/** How much of the formula's difference between two streets, on a log scale, is real. */
export const REAL = 0.42;
/** One street strays from its estimate by this much, one standard deviation on a log scale. */
export const STRAY = 0.33;
/** Eight streets in ten have a wind between the estimate divided and multiplied by this. */
export const BAND = Math.exp(1.28 * STRAY);
/** A street is only called calmer or windier than those round it when that is right about three times in four: the formula says 0.6 : 1 or more. */
const CLEAR = 0.6;
/** Below this forecast, m/s, no street has wind worth comparing. */
const HARDLY = 2;

/** The wind to reckon with, m/s, where the formula says `v` and the middle street of the city gets `mid`. */
export const streetWind = (v: number, mid: number) => (mid > 0 ? mid * Math.pow(Math.max(v, 0.02 * mid) / mid, REAL) : 0);

export type Shelter = 'calmer' | 'same' | 'windier' | 'still';
export function shelterOf(v: number, around: number, forecastMs: number): Shelter { return forecastMs < HARDLY ? 'still' : v <= around * CLEAR ? 'calmer' : v * CLEAR >= around ? 'windier' : 'same'; }

export interface Tower { h: number; hull: number[][] }
/** Tall buildings and how far they upset the wind: `reach` times their height (scripts/lae/towers.py). */
export interface Towers { reach: number; towers: Tower[] }

/** Whether a point lies within reach of a tall building, metres of the app. */
export function byTower(x: number, z: number, t: Towers): boolean {
  return t.towers.some(({ h, hull }) => {
    const R = h * t.reach; let inside = hull.length > 2, sign = 0;
    for (let i = 0; i < hull.length; i++) {
      const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, u = l ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)) : 0; if (Math.hypot(x - ax - u * dx, z - az - u * dz) <= R) return true;
      const c = Math.sign(dx * (z - az) - dz * (x - ax)); if (c && sign && c !== sign) inside = false; if (c) sign = c;
    }
    return inside;
  });
}
