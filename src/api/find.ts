// src/api/find.ts
// Search over every address, street and named place on the map, in the browser: no server is asked,
// so it answers at once, works with a poor signal, and nobody learns where the rider is going.
// The files come from scripts/ride/places.py (OpenStreetMap).

import { toLonLat, toXZ } from '../ride/geo';
import { readPack, type Pack } from '../ride/pack';

export interface Found { lat: number; lon: number; primary: string; secondary: string; key: string }

/** Kinds, as places.py numbers them. */
const STATION = 1, AREA = 2;

/**
 * One spelling for the many: case, accents and the ways to write æ, ø and å without a Danish keyboard, and the
 * short forms on street signs. Done to the names and to what is typed alike.
 */
export function fold(s: string): string {
  return s.toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/oe/g, 'o').replace(/aa/g, 'a').replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b(sankt|sct)\b/g, 'skt').replace(/\bgammel\b/g, 'gl').replace(/\bkongens\b/g, 'kgs').replace(/\bstation(en)?\b/g, 'st').replace(/\bdoktor\b/g, 'dr');
}

/** How many slips `a` is from the start of `b`; more than `most` is only told as that. A slip is a letter wrong, missing, extra, or two swapped. */
function slips(a: string, b: string, most: number): number {
  const n = a.length, m = Math.min(b.length, n + most); let p2: number[] = [], p = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const c = [i]; let low = i;
    for (let j = 1; j <= m; j++) { let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c.push(v); low = Math.min(low, v); }
    if (low > most) return most + 1; p2 = p; p = c;
  }
  return Math.min(...p);
}

export class Finder {
  readonly names: string[]; private folded: string[]; private post: string[]; private nr: string[]; /** Other names a place goes by. */ private also = new Map<number, string[]>(); readonly streets: number;
  private x: ArrayLike<number>; private z: ArrayLike<number>; private kind: ArrayLike<number>; private w: ArrayLike<number>; private p: ArrayLike<number>; private by: ArrayLike<number>;
  /** House numbers, once they are here: where each street's begin, and each one's number, letter and place. */
  private houses: { from: Uint32Array; num: Uint16Array; letter: ArrayLike<number>; x: Int16Array; z: Int16Array } | null = null;

  constructor(f: Pack) {
    const m = f.meta as { names: string; post: string[]; nr: string; streets: number; also: [number, string][] };
    this.names = m.names.split('\n'); this.folded = this.names.map(fold); this.post = m.post; this.nr = m.nr.split('\n'); this.streets = m.streets;
    for (const [i, a] of m.also) this.also.set(i, [...(this.also.get(i) ?? []), fold(a)]);
    this.x = f.get('x'); this.z = f.get('z'); this.kind = f.get('kind'); this.w = f.get('w'); this.p = f.get('post'); this.by = f.get('by');
  }

  addNumbers(f: Pack) {
    const count = f.get('count'), dn = f.get('num'), dx = f.get('dx'), dz = f.get('dz'), n = dn.length, from = new Uint32Array(count.length + 1), num = new Uint16Array(n), x = new Int16Array(n), z = new Int16Array(n);
    for (let s = 0, i = 0; s < count.length; s++) { let k = 0, px = this.x[s], pz = this.z[s]; for (const end = i + count[s]; i < end; i++) { num[i] = k += dn[i]; x[i] = px += dx[i]; z[i] = pz += dz[i]; } from[s + 1] = i; }
    this.houses = { from, num, letter: f.get('letter'), x, z };
  }

  private make(x: number, z: number, primary: string, secondary: string, key: string): Found { const [lon, lat] = toLonLat(x, z); return { lat, lon, primary, secondary, key }; }
  private entry(i: number): Found {
    const post = this.post[this.p[i]] ?? '', s = i < this.streets ? 65535 : this.by[i - this.streets];
    return this.make(this.x[i], this.z[i], this.names[i], this.kind[i] === AREA && post.endsWith(` ${this.names[i]}`) ? '' : s < 65535 ? `${this.names[s]} ${this.nr[i - this.streets]}, ${post}` : post, `f${i}`);
  }
  private house(s: number, i: number): Found { const h = this.houses!; return this.make(h.x[i], h.z[i], `${this.names[s]} ${h.num[i]}${h.letter[i] ? String.fromCharCode(64 + h.letter[i]) : ''}`, this.post[this.p[s]], `h${i}`); }

  /** How well name `i` answers the words: 0 for not at all. The last word may be unfinished. */
  private fit(i: number, q: string, words: string[]): number { let s = this.match(this.folded[i], q, words); for (const a of this.also.get(i) ?? []) s = Math.max(s, this.match(a, q, words) - 6); return s; }
  private match(n: string, q: string, words: string[]): number {
    if (n === q) return 130; if (n.startsWith(q)) return n[q.length] === ' ' ? 112 : 96;
    let s = 92; const have = n.split(' ');
    for (let k = 0; k < words.length; k++) {
      const w = words[k], at = have.findIndex((h) => h.startsWith(w)); if (at === k) continue;
      if (at >= 0) s = Math.min(s, w.length > 2 ? 76 : 50); else if (w.length > 2 && n.includes(w)) s = Math.min(s, 48); else return 0;
    }
    return s;
  }

  search(query: string, most = 6): Found[] {
    const raw = fold(query).split(' ').filter(Boolean); if (raw.join('').length < 2) return [];
    // "Nørrebrogade 45b, 2200": a house number, and a postcode to keep to.
    let code = '', no = 0, letter = 0; const words: string[] = [];
    raw.forEach((w, k) => { const m = /^(\d{1,3})([a-z]?)$/.exec(w); if (k > 0 && /^\d{4}$/.test(w)) code = w; else if (k > 0 && m && !no) { no = +m[1]; letter = m[2] ? m[2].charCodeAt(0) - 96 : 0; } else if (no && !letter && /^[a-z]$/.test(w) && k === raw.length - 1) letter = w.charCodeAt(0) - 96; else words.push(w); });
    const run = (words: string[], q: string, fit: (i: number) => number, only = this.names.length) => {
      const hits: [number, number][] = [];
      for (let i = 0; i < only; i++) { if (code && !this.post[this.p[i]]?.startsWith(code)) continue; const s = words.length ? fit(i) : 0; if (s) hits.push([s + this.w[i] * 0.75 - Math.min(20, this.folded[i].length - q.length) * 0.35 - Math.hypot(this.x[i], this.z[i]) / 1500, i]); }
      return hits.sort((a, b) => b[0] - a[0]);
    };
    const out: Found[] = [], seen = new Map<string, number>(), add = (f: Found) => { const k = f.primary.toLowerCase(), n = seen.get(k) ?? 0; if (n < 3 && out.length < most && !out.some((o) => o.primary === f.primary && Math.hypot((o.lat - f.lat) * 111320, (o.lon - f.lon) * 62760) < 400)) { seen.set(k, n + 1); out.push(f); } };
    if (no && this.houses && words.length) {
      const q = words.join(' '), h = this.houses; let hits = run(words, q, (i) => this.fit(i, q, words), this.streets); if (!hits.length) hits = this.near(words, q, run, this.streets);
      const best = hits.length ? hits[0][0] : 0, next: Found[] = [];
      for (const [s, i] of hits) {
        if (s < best - 40 || out.length >= most) break; const at: number[] = []; let by = -1, gap = 1e9;
        for (let k = h.from[i]; k < h.from[i + 1]; k++) { const d = Math.abs(h.num[k] - no) + (h.num[k] % 2 === no % 2 ? 0 : 0.5); if (d === 0) at.push(k); if (d < gap) { gap = d; by = k; } }
        if (at.length) { at.sort((a, b) => +(h.letter[b] === letter) - +(h.letter[a] === letter) || h.letter[a] - h.letter[b]); at.slice(0, hits.length > 1 && hits[1][0] > best - 6 ? 2 : 4).forEach((k) => add(this.house(i, k))); } else if (gap <= 8) next.push(this.house(i, by)); // no such house: the one beside it, unless another street has it
      }
      if (!out.length) next.forEach(add);
      if (out.length) return out;
    }
    const all = raw.filter((w) => w !== code), q = all.join(' '); let hits = run(all, q, (i) => this.fit(i, q, all));
    if (!hits.length && no) { const q1 = words.join(' '); hits = run(words, q1, (i) => this.fit(i, q1, words)); }
    if (hits.length < 3) hits = [...hits, ...this.near(all, q, run).filter(([, i]) => !hits.some((o) => o[1] === i))];
    for (const [, i] of hits) { if (out.length >= most) break; add(this.entry(i)); }
    return out;
  }
  /** A slip of the finger or two still finds the place. */
  private near(words: string[], q: string, run: (w: string[], q: string, fit: (i: number) => number, only?: number) => [number, number][], only?: number) {
    if (q.length < 4) return []; const most = q.length < 8 ? 1 : 2;
    return run(words, q, (i) => { const n = this.folded[i], d = n[0] === q[0] || n[1] === q[1] ? slips(q, n, most) : 9; return d <= most ? 50 - d * 18 : 0; }, only);
  }

  /** The address at a point, or the nearest place with a name out where nobody lives. */
  at(lat: number, lon: number): Found | null {
    const [x, z] = toXZ(lon, lat), h = this.houses; let best = 60 * 60, by = -1;
    if (h) { for (let i = 0; i < h.num.length; i++) { const dx = h.x[i] - x, dz = h.z[i] - z, d = dx * dx + dz * dz; if (d < best) { best = d; by = i; } } }
    if (h && by >= 0) { let a = 0, b = this.streets; while (b - a > 1) { const m = (a + b) >> 1; if (h.from[m] <= by) a = m; else b = m; } return this.house(a, by); }
    best = 300 * 300; for (let i = 0; i < this.names.length; i++) { const dx = this.x[i] - x, dz = this.z[i] - z, d = (dx * dx + dz * dz) * (this.kind[i] > STATION && this.w[i] > 60 ? 1 : 3); if (d < best) { best = d; by = i; } }
    return by >= 0 ? this.entry(by) : null;
  }
}

let loading: Promise<{ f: Finder; whole: Promise<void> }> | null = null;
/** The names, and `whole` when the house numbers are in too. Fetched once, when somebody is about to search. */
export function finder() {
  loading ??= (async () => { const numbers = readPack('/data/app/numbers.bin.gz'); numbers.catch(() => {}); const f = new Finder(await readPack('/data/app/find.bin.gz')); return { f, whole: numbers.then((b) => f.addNumbers(b)) }; })().catch((e: unknown) => { loading = null; throw e; });
  return loading;
}
