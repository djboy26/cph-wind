import type { Region } from '../europe/land';

export const SPAN = 4; // degrees either side of the high you like
/** Visitors staying on an average night for every 100 people who live there; null where nobody publishes it. */
export const crowd = (r: Region, m: number) => { const n = r.nights[m]; return n === null || !r.pop ? null : (100 * n) / r.pop; };
export type Kind = 'cool' | 'mild' | 'hot';
export const kind = (high: number, ideal: number): Kind => (high < ideal - SPAN ? 'cool' : high > ideal + SPAN ? 'hot' : 'mild');
export const quiet = (r: Region, m: number, most: number) => { const c = crowd(r, m); return c !== null && c <= most; };
/** Regions that are mild and not crowded, fewest rain days first; the one closer to the high you like wins a tie. */
export function pick(regions: Region[], m: number, ideal: number, most: number): number[] {
  return regions.map((_, i) => i).filter((i) => kind(regions[i].high[m], ideal) === 'mild' && quiet(regions[i], m, most)).sort((a, b) => regions[a].wet[m] - regions[b].wet[m] || Math.abs(regions[a].high[m] - ideal) - Math.abs(regions[b].high[m] - ideal));
}
/** Guests on an average night of each month, split by how the weather suits you. */
export function split(regions: Region[], ideal: number) {
  return Array.from({ length: 12 }, (_, m) => { const o = { cool: 0, mild: 0, hot: 0 }; for (const r of regions) o[kind(r.high[m], ideal)] += r.nights[m] ?? 0; return o; });
}
