// src/faellestag/sites.ts
// The public roofs scripts/faellestag/write.py worked out: one record a site, its buildings' roofs in Tagsol's own
// format, and the homes within 400 m, the nearest first. Metres on the app's plane (src/ride/geo.ts).

import { dataUrl } from '../data/base';
import { readPack, type Pack } from '../ride/pack';
import { away, readRoofs, type Roof } from '../tagsol/roofs';

export type Use = 'school' | 'daycare' | 'office' | 'sport' | 'pool' | 'care' | 'culture' | 'campus' | 'hospital';
export interface Site {
  id: string; /** Empty where the map has no name for it. */ name: string; at: string; use: Use; owner: 'city' | 'region' | 'state'; x: number; z: number; sq: string;
  /** Panels, their kW, the building's floors in m2. */ n: number; kw: number; m2: number;
  /** kWh in an average year: what the building needs, what the roof makes, what of that the building uses itself, what is left. */ need: number; made: number; own: number; left: number;
  /** kr a year without VAT: what its own use saves the owner, and what selling all the rest would bring. */ saved: number; sold: number;
  /** Homes within reach, and how many of them stand nearest to the same transformer station. */ homes: number; same: number; near: number; parts: number; /** The map shows solar panels here already. */ has: boolean;
  /** Homes sharing, the kWh of the rest they can use at the hour it is made, and what that saves them in kr with VAT. */ curve: [number, number, number][];
}
export interface Building { rings: Float32Array[]; box: Roof['box']; top: number; /** Homes in it. */ n: number }
export interface Place extends Building { site: Site }
/** One building near a site: its number in `homes`, its distance, and how many homes are nearer. */
export interface Near { b: number; m: number; before: number }

/** Metres from a roof to a home that may share it. */
const REACH = 400;

interface Index { square: number; reach: number; kwp: number; unit: number; roofs: number; squares: string[]; sites: Site[] }

const outlines = (p: Pack, count: string, ring: string, top: string): Building[] => {
  const rn = p.get(count), xy = p.get(ring), h = p.get(top), n = count === 'rn' ? p.get('n') : null; let c = 0;
  return Array.from(rn, (k, i) => { const a = new Float32Array(k * 2), box: Roof['box'] = [1e9, 1e9, -1e9, -1e9]; for (let v = 0; v < k; v++, c++) { const x = (a[v * 2] = xy[c * 2] / 4), z = (a[v * 2 + 1] = xy[c * 2 + 1] / 4); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); } return { rings: [a], box, top: h[i] / 10, n: n ? n[i] : 0 }; });
};

/** Everything but the roofs themselves, read once. */
export class City {
  readonly sites: Site[]; readonly homes: Building[]; readonly places: Place[]; private readonly o: Index; private readonly near: Near[][]; private readonly got = new Map<string, Promise<Roof[]>>();
  constructor(o: Index, p: Pack) {
    this.o = o; this.sites = o.sites; this.homes = outlines(p, 'rn', 'ring', 'top'); const near = p.get('near'), dist = p.get('dist'); let q = 0, k = 0;
    this.near = o.sites.map((s) => { let before = 0; return Array.from({ length: s.near }, () => { const b = near[q], r = { b, m: dist[q], before }; before += this.homes[b].n; q++; return r; }); });
    const pub = outlines(p, 'prn', 'pring', 'ptop'); this.places = o.sites.flatMap((site) => Array.from({ length: site.parts }, () => ({ ...pub[k++], site })));
  }
  static async load(): Promise<City> { const [o, p] = await Promise.all([fetch(dataUrl('faellestag/index.json')).then((r) => { if (!r.ok) throw new Error(`sites: HTTP ${r.status}`); return r.json() as Promise<Index>; }), readPack(dataUrl('faellestag/homes.bin.gz'))]); return new City(o, p); }
  /** A site's homes, the nearest building first. */
  around(s: Site): Near[] { return this.near[this.sites.indexOf(s)]; }
  roofs(s: Site): Promise<Roof[]> { let p = this.got.get(s.id); if (!p) { p = readPack(dataUrl(`faellestag/${s.id}.bin.gz`)).then((f) => readRoofs(f, s.sq, this.o)); p.catch(() => this.got.delete(s.id)); this.got.set(s.id, p); } return p; }
  /** The building of homes at a point: an address stands at its door. */
  home(x: number, z: number, most = 14): number { let best = -1, d = most; this.homes.forEach((h, i) => { if (x < h.box[0] - most || x > h.box[2] + most || z < h.box[1] - most || z > h.box[3] + most) return; const e = away(h, x, z); if (e < d) { d = e; best = i; } }); return best; }
  /** The sites within reach of a point, the nearest first; and how the building there stands in each one's row of homes, if it is in it. */
  reaching(x: number, z: number, b: number): { site: Site; m: number; near: Near | null }[] {
    const by = new Map<Site, number>(); for (const p of this.places) if (Math.hypot(p.site.x - x, p.site.z - z) < 1500) { const m = away(p, x, z); if (m <= REACH && m < (by.get(p.site) ?? Infinity)) by.set(p.site, m); }
    return [...by].map(([site, m]) => ({ site, m, near: (b >= 0 && this.around(site).find((q) => q.b === b)) || null })).sort((p, q) => p.m - q.m);
  }
}
