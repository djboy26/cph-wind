// src/app/places.ts
// Places, trips and choices the app remembers, on this device only.

export interface Spot { lat: number; lon: number; label: string }
export interface Trip { start: Spot; end: Spot }

/** What the map covers: the street network of Copenhagen and its surroundings. */
const AREA = { minLon: 12.385, maxLon: 12.745, minLat: 55.584, maxLat: 55.782 };
export const covered = (p: { lat: number; lon: number }) => p.lon > AREA.minLon && p.lon < AREA.maxLon && p.lat > AREA.minLat && p.lat < AREA.maxLat;

const KEY = 'medvind.';
export function recall<T>(k: string, ok: (v: unknown) => boolean, otherwise: T): T { try { const v: unknown = JSON.parse(localStorage.getItem(KEY + k) ?? 'null'); return ok(v) ? (v as T) : otherwise; } catch { return otherwise; } }
export function keep(k: string, v: unknown) { try { if (v === null) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* private window: nothing is remembered */ } }

export const isSpot = (v: unknown): v is Spot => { const s = v as Spot | null; return !!s && Number.isFinite(s.lat) && Number.isFinite(s.lon) && typeof s.label === 'string'; };
export const isTrips = (v: unknown): v is Trip[] => Array.isArray(v) && v.every((t) => isSpot((t as Trip)?.start) && isSpot((t as Trip)?.end));
const near = (a: Spot, b: Spot) => Math.abs(a.lat - b.lat) < 4e-4 && Math.abs(a.lon - b.lon) < 6e-4;
/** The newest first, no trip twice, four at most. */
export const remember = (list: Trip[], t: Trip) => [t, ...list.filter((q) => !(near(q.start, t.start) && near(q.end, t.end)))].slice(0, 4);
export const short = (label: string) => label.split(',')[0];

export const TRY: Trip[] = [
  { start: { lat: 55.70012, lon: 12.53815, label: 'Nørrebro St.' }, end: { lat: 55.67230, lon: 12.59120, label: 'Christianshavn' } },
  { start: { lat: 55.69929, lon: 12.57729, label: 'Trianglen' }, end: { lat: 55.66716, lon: 12.54600, label: 'Enghave Plads' } },
  { start: { lat: 55.69060, lon: 12.56076, label: 'Sankt Hans Torv' }, end: { lat: 55.64850, lon: 12.64420, label: 'Amager Strand' } },
];

/** #s=lat,lon,label&e=lat,lon,label */
/** The trip in a link, and whether the link asks to see the ride at once. */
export function readHash(hash: string): Partial<Trip> & { play: boolean } {
  const q = new URLSearchParams(hash.replace(/^#/, '')), get = (k: string): Spot | undefined => { const [a, b, ...l] = (q.get(k) ?? '').split(','), s = { lat: +a, lon: +b, label: l.join(',').slice(0, 80) }; return a && b && Number.isFinite(s.lat) && Number.isFinite(s.lon) && covered(s) ? { ...s, label: s.label || `${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}` } : undefined; };
  return { start: get('s'), end: get('e'), play: q.get('play') === '1' };
}
export const writeHash = (t: Trip) => { const f = (s: Spot) => `${s.lat.toFixed(5)},${s.lon.toFixed(5)},${short(s.label)}`; return `#${new URLSearchParams({ s: f(t.start), e: f(t.end) })}`; };
