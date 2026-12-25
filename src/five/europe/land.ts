import { json } from '../shared/load';
import { flat, type XY } from '../shared/project';

/** One Eurostat region (NUTS 2). Lists of twelve run January to December. */
export interface Region { id: string; name: string; c: string; at: XY; pop: number | null; high: number[]; hot: number[]; wet: number[]; nights: (number | null)[]; cold: number | null; coldYear: string | null; coldFrom: string; sun: number; price: number | null; size: number | null }
export type Ring = XY[];
export interface Land { regions: Region[]; shapes: Ring[][][]; around: Ring[][]; borders: Ring[]; faces: { r: number; rings: Ring[] }[] }
/** The map file stops at 45° east and 27° north. These boxes carry the land on beyond the edge of the screen; the notch is the Caspian Sea. */
const BEYOND: [number, number, number, number][] = [[42.6, 47.4, 80, 65.6], [44.6, 65.5, 80, 68], [43.4, 36.5, 49, 47.5], [43.4, 30, 80, 36.6], [-9, 15, 32, 28.8], [32, 15, 80, 27.2]];
const sheet = ([w, s, e, n]: [number, number, number, number]): Ring => { const o: Ring = [], k = 24; for (let i = 0; i <= k; i++) o.push([w + ((e - w) * i) / k, s]); for (let i = 1; i <= k; i++) o.push([e, s + ((n - s) * i) / k]); for (let i = 1; i <= k; i++) o.push([e - ((e - w) * i) / k, n]); for (let i = 1; i <= k; i++) o.push([w, n - ((n - s) * i) / k]); return o; };
const put = flat(10, 52), ring = (r: Ring) => r.map(([x, y]) => put(x, y));
/** The regions and their outlines, laid flat so that equal areas stay equal. France's overseas regions are left out. */
export async function loadLand(): Promise<Land> {
  const [all, s] = await Promise.all([json<Region[]>('europe/regions.json'), json<{ shapes: Ring[][][]; around: Ring[][]; borders: Ring[] }>('europe/shapes.json')]);
  const keep = all.map((_, i) => i).filter((i) => !all[i].id.startsWith('FRY')), shapes = keep.map((i) => s.shapes[i].map((p) => p.map(ring)));
  return { regions: keep.map((i) => ({ ...all[i], at: put(...all[i].at) })), shapes, around: [...s.around, ...BEYOND.map((b) => [sheet(b)])].map((p) => p.map(ring)), borders: s.borders.filter((b) => b[0][0] > -40 && b[0][0] < 50).map(ring), faces: shapes.flatMap((polys, r) => polys.map((rings) => ({ r, rings }))) };
}
const NAMES = new Intl.DisplayNames('en', { type: 'region' });
export const country = (c: string) => (c === 'EL' ? 'Greece' : c === 'TR' ? 'Turkey' : NAMES.of(c) ?? c);
const ENGLISH: Record<string, string> = { Attiki: 'Athens and Attica', 'Grande Lisboa': 'Greater Lisbon', Sicilia: 'Sicily', Sardegna: 'Sardinia', Toscana: 'Tuscany', Bretagne: 'Brittany', 'Ile-de-France': 'Paris region', Andalucía: 'Andalusia', Cataluña: 'Catalonia', 'Illes Balears': 'Balearic Islands', Canarias: 'Canary Islands', Kriti: 'Crete', 'Notio Aigaio': 'South Aegean', 'Voreio Aigaio': 'North Aegean', 'Ionia Nisia': 'Ionian Islands', 'Dytiki Elláda': 'Western Greece', 'Kentriki Makedonia': 'Central Macedonia', Puglia: 'Apulia', Lombardia: 'Lombardy', Piemonte: 'Piedmont', Hovedstaden: 'Copenhagen region', Wien: 'Vienna', Praha: 'Prague', Kýpros: 'Cyprus', 'Região Autónoma dos Açores': 'Azores', 'Região Autónoma da Madeira': 'Madeira', 'Principado de Asturias': 'Asturias', 'Región de Murcia': 'Murcia', 'Comunidad de Madrid': 'Madrid', 'Ciudad de Melilla': 'Melilla', 'Ciudad de Ceuta': 'Ceuta', 'Jadranska Hrvatska': 'Adriatic Croatia', 'Pays de la Loire': 'Loire coast', 'Basse-Normandie': 'Lower Normandy', 'Haute-Normandie': 'Upper Normandy', Ísland: 'Iceland', Sjælland: 'Zealand', Syddanmark: 'Southern Denmark', Midtjylland: 'Central Jutland', Nordjylland: 'North Jutland', 'Peloponnisos': 'Peloponnese', 'Sterea Elláda': 'Central Greece', 'Yugozapaden': 'Sofia and the south-west', 'Yugoiztochen': 'Burgas and the south-east', 'Severoiztochen': 'Varna and the north-east', Corse: 'Corsica', Bayern: 'Bavaria', Liguria: 'Liguria', País_Vasco: 'Basque Country', 'País Vasco': 'Basque Country', 'Anatoliki Makedonia, Thraki': 'Eastern Macedonia and Thrace', Thessalia: 'Thessaly', Ipeiros: 'Epirus' };
export const english = (r: Region) => ENGLISH[r.name] ?? r.name;

const inside = (x: number, y: number, rings: Ring[]) => { let is = false; for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) if (r[i][1] > y !== r[k][1] > y && x < r[i][0] + ((y - r[i][1]) / (r[k][1] - r[i][1])) * (r[k][0] - r[i][0])) is = !is; return is; };
const size = (r: Ring) => { let a = 0; for (let i = 0, k = r.length - 1; i < r.length; k = i++) a += r[k][0] * r[i][1] - r[i][0] * r[k][1]; return Math.abs(a / 2); };
/** `n` points spread at random over a region, the same ones every time, larger parts getting more. */
export function sprinkle(polys: Ring[][], n: number, seed: number): XY[] {
  let s = (seed * 2654435761) >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const area = polys.map((p) => size(p[0])), all = area.reduce((a, b) => a + b, 0), out: XY[] = [];
  const box = polys.map((p) => { let w = Infinity, e = -Infinity, l = Infinity, h = -Infinity; for (const [x, y] of p[0]) { w = Math.min(w, x); e = Math.max(e, x); l = Math.min(l, y); h = Math.max(h, y); } return [w, e, l, h]; });
  while (out.length < n) { let t = rnd() * all, i = 0; while (i < area.length - 1 && t > area[i]) t -= area[i++]; const [w, e, l, h] = box[i]; for (let k = 0; k < 80; k++) { const x = w + rnd() * (e - w), y = l + rnd() * (h - l); if (inside(x, y, polys[i])) { out.push([x, y]); break; } if (k === 79) out.push(polys[i][0][0]); } }
  return out;
}
