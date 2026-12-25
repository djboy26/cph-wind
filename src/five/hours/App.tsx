import { useEffect, useMemo, useState } from 'react';
import DeckGL from '@deck.gl/react';
import { MapView, WebMercatorViewport } from '@deck.gl/core';
import { BitmapLayer, PathLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { bytes, file, json } from '../shared/load';
import { tell, useNarrow } from '../shared/hooks';
import { Notes } from '../shared/Notes';
import { cellAt, gain, H, latOf, lonOf, readGrid, solid, spread, STEP, W, within, type Grid, type Way } from './reach';
import { notes } from './notes';

type Box = [number, number, number, number];
type Hospital = [name: string, kind: string, owner: string, lon: number, lat: number, note: string];
type Place = [string, number, number];
interface Kit { g: Grid; dots: { at: Float32Array; cell: Uint32Array; n: number }; hospitals: Hospital[]; best: Record<Way, Record<'all' | 'gov', [number, number, number][]>>; places: Place[]; map: { bounds: Box; around: Box; outline: [number, number][][] } }
const MOST = 120, EACH = 500; // minutes, people per dot
const WAYS: [Way, string, string][] = [['foot', 'On foot', 'walk'], ['bike', 'By bicycle', 'cycle'], ['car', 'By vehicle', 'be driven']];
const TOWNS: Place[] = [['Lilongwe', 33.787, -13.963], ['Blantyre', 35.005, -15.786], ['Mzuzu', 34.02, -11.46], ['Zomba', 35.32, -15.385], ['Karonga', 33.93, -9.93], ['Kasungu', 33.48, -13.03], ['Mangochi', 35.26, -14.48], ['Nsanje', 35.26, -16.92]];
const kept = new Map<string, Float32Array>();
const people = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e4 ? `${Math.round(n / 1e3)},000` : `${Math.max(0, Math.round(n / 100) * 100).toLocaleString('en-GB')}`);

/** One dot for every 500 people, set at random inside the cell they live in. The same every time. */
function scatter(g: Grid) {
  let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const at: number[] = [], cell: number[] = [];
  for (let c = 0; c < W * H; c++) { const q = g.people[c] / EACH; if (!q) continue; let k = Math.floor(q); if (rnd() < q - k) k++; const wide = k > 6 ? 1.5 : 1; while (k--) { at.push(lonOf(c) + (rnd() - 0.5) * STEP * wide, latOf(c) + (rnd() - 0.5) * STEP * wide); cell.push(c); } }
  return { at: Float32Array.from(at), cell: Uint32Array.from(cell), n: cell.length };
}
const fit = (b: Box, w: number, h: number, narrow: boolean) => { const { longitude, latitude, zoom } = new WebMercatorViewport({ width: w, height: h }).fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: narrow ? { left: 70, right: 10, top: 14, bottom: 392 } : { left: Math.min(560, w * 0.42), right: 40, top: 26, bottom: 26 } }); return { longitude, latitude, zoom }; };

export default function App() {
  const narrow = useNarrow(820), [kit, setKit] = useState<Kit | null>(null), [bad, setBad] = useState(false), [way, setWay] = useState<Way>('bike'), [gov, setGov] = useState(false), [mine, setMine] = useState<{ cell: number }[]>([]), [note, setNote] = useState(''), [open, setOpen] = useState(false);
  const [view, setView] = useState(() => ({ ...fit([32.67, -17.13, 35.92, -9.37], innerWidth, innerHeight, innerWidth < 820), minZoom: 4.6, maxZoom: 12, pitch: 0, bearing: 0 }));
  useEffect(() => {
    Promise.all([bytes('hours/grid.bin.gz'), json<Hospital[]>('hours/hospitals.json'), json<Kit['best']>('hours/best.json'), json<Place[]>('hours/places.json'), json<Kit['map']>('hours/map.json')])
      .then(([b, hospitals, best, places, map]) => { const g = readGrid(b); setKit({ g, dots: scatter(g), hospitals, best, places, map }); }).catch(() => setBad(true));
  }, []);

  // Minutes to a hospital that stands today, worked out once for each way of getting there.
  const today = useMemo(() => {
    if (!kit) return null; const out = {} as Record<Way, { time: Float32Array; in: number }>;
    for (const [w] of WAYS) { const key = `${w}${gov}`; let time = kept.get(key); if (!time) { time = new Float32Array(W * H).fill(Infinity); spread(kit.g, w, kit.hospitals.filter((h) => !gov || h[2] === 'Gov').map((h) => solid(kit.g, cellAt(h[3], h[4]))), time); kept.set(key, time); } out[w] = { time, in: within(kit.g, time, MOST) }; }
    return out;
  }, [kit, gov]);
  const now = useMemo(() => {
    if (!kit || !today) return null; const base = today[way], time = base.time.slice(), each: number[] = [];
    for (const m of mine) { let n = 0; spread(kit.g, way, [m.cell], time, MOST, (c, before) => { if (before > MOST) n += kit.g.people[c]; }); each.push(n); }
    const { dots } = kit, colour = new Uint8Array(dots.n * 4); for (let i = 0; i < dots.n; i++) { const c = dots.cell[i], t = time[c]; colour.set(t > MOST ? [142, 12, 84, 255] : base.time[c] > MOST ? [0, 92, 84, 255] : [96, 150, 142, 200], 4 * i); }
    return { time, each, colour, added: each.reduce((a, b) => a + b, 0) };
  }, [kit, today, way, mine]);
  useEffect(() => { if (now) tell({ settled: true, added: now.added }); }, [now]);

  const near = (c: number) => { let best = '', d = Infinity; for (const p of kit?.places ?? []) { const q = (p[1] - lonOf(c)) ** 2 + (p[2] - latOf(c)) ** 2; if (q < d) { d = q; best = p[0]; } } return best; };
  const add = (c: number) => { setMine((m) => (m.length < 10 ? [...m, { cell: c }] : m)); setNote(mine.length < 10 ? '' : 'Ten is the most this page can hold. Remove one first.'); };
  const suggest = () => { if (!kit || !now) return; let top = 0, at = -1; for (const p of kit.best[way][gov ? 'gov' : 'all']) { const c = solid(kit.g, cellAt(p[0], p[1])), n = gain(kit.g, way, now.time, c, MOST); if (n > top) { top = n; at = c; } } if (at >= 0) add(at); else setNote('No single place would now bring many more people within two hours.'); };

  const layers = useMemo(() => {
    if (!kit || !now) return []; const { map, dots } = kit;
    return [
      new BitmapLayer({ id: 'around', image: file('hours/around.webp'), bounds: map.around }),
      new BitmapLayer({ id: 'relief', image: file('hours/relief.webp'), bounds: map.bounds }),
      new PathLayer({ id: 'border', data: map.outline, getPath: (d) => d, getColor: [40, 58, 60, 150], getWidth: 1.2, widthUnits: 'pixels' }),
      new ScatterplotLayer({ id: 'people', data: { length: dots.n, attributes: { getPosition: { value: dots.at, size: 2 }, getFillColor: { value: now.colour, size: 4, normalized: true } } }, getRadius: 260, radiusMinPixels: narrow ? 0.75 : 0.95, radiusMaxPixels: 4 }),
      new ScatterplotLayer<Hospital>({ id: 'hospitals', data: kit.hospitals.filter((h) => !gov || h[2] === 'Gov'), getPosition: (h) => [h[3], h[4]], getRadius: (h) => (h[1] === 'central' ? 6 : 4.2), radiusUnits: 'pixels', getFillColor: [255, 255, 255], getLineColor: [16, 34, 38], stroked: true, getLineWidth: 1.8, lineWidthUnits: 'pixels', pickable: true }),
      new ScatterplotLayer({ id: 'mine', data: mine, getPosition: (m) => [lonOf(m.cell), latOf(m.cell)], getRadius: 11, radiusUnits: 'pixels', getFillColor: [0, 92, 84], getLineColor: [255, 255, 255], stroked: true, getLineWidth: 2.4, lineWidthUnits: 'pixels' }),
      new TextLayer({ id: 'count', data: mine.map((m, i) => ({ ...m, i })), getPosition: (m) => [lonOf(m.cell), latOf(m.cell)], getText: (m) => String(m.i + 1), getSize: 14, getColor: [255, 255, 255], fontFamily: 'Familjen', fontWeight: 700, fontSettings: { fontSize: 64 } }),
      new TextLayer<Place>({ id: 'towns', data: TOWNS, getPosition: (t) => [t[1], t[2]], getText: (t) => t[0], getSize: narrow ? 13 : 15, getPixelOffset: (t: Place) => (t[1] > 34.5 ? [11, 0] : [-11, 0]), getTextAnchor: (t) => (t[1] > 34.5 ? 'start' : 'end'), getColor: [16, 34, 38], fontFamily: 'Familjen', fontWeight: 650, fontSettings: { fontSize: 72, buffer: 8 }, background: true, getBackgroundColor: [236, 239, 236, 215], backgroundPadding: [4, 1, 4, 1] }),
    ];
  }, [kit, now, mine, gov, narrow]);

  const share = (w: Way) => (today && kit ? Math.round((100 * (today[w].in + (w === way && now ? now.added : 0))) / kit.g.total) : 0), left = kit && today && now ? kit.g.total - today[way].in - now.added : 0, verb = WAYS.find((w) => w[0] === way)![2];
  return (
    <main className={`page hours${narrow ? ' narrow' : ''}`}>
      <div className="stage"><DeckGL views={new MapView({ repeat: false })} viewState={view} controller={{ dragRotate: false, touchRotate: false, doubleClickZoom: false }} onViewStateChange={(e) => setView(e.viewState as typeof view)} layers={layers} getCursor={({ isDragging }) => (isDragging ? 'grabbing' : 'crosshair')}
        onClick={(i) => { if (!kit || !i.coordinate) return; const c = solid(kit.g, cellAt(i.coordinate[0], i.coordinate[1])); if (c < 0) setNote('That spot is outside Malawi or in the lake. Pick a spot on land inside the border.'); else add(c); }}
        getTooltip={({ object, layer }) => (layer?.id === 'hospitals' && object ? { text: `${object[0]}\n${object[2] === 'Gov' ? 'Government' : 'Church-run (CHAM)'}${object[5] ? '\nPosition approximate*' : ''}`, style: { background: '#102226', color: '#fff', font: '14px/1.4 Familjen, sans-serif', padding: '9px 12px' } } : null)} /></div>
      <div className="side">
        <header><h1>Two hours</h1></header>
        <section aria-live="polite" className="answer">{bad ? <p>The map did not load. Check the connection and open the page again.</p> : !today ? <p>Counting 19 million people…</p> : <>
          <p className="big">{people(left)} people in Malawi cannot {verb} to a hospital within two hours*.</p>
          {!narrow && !!mine.length && now && <p className="new">Your {mine.length === 1 ? 'hospital reaches' : `${mine.length} hospitals reach`} {people(now.added)} people* who are out of reach today.</p>}</>}
        </section>
        <div className="ways" role="radiogroup" aria-label="How people get there">{WAYS.map(([w, label]) => <button key={w} role="radio" aria-checked={way === w} onClick={() => { setWay(w); setNote(''); }}><span>{label}</span><i><b style={{ width: `${share(w)}%` }} /></i><em>{today ? `${share(w)} %*` : ''}</em></button>)}</div>
        <p className="cap">Share of people within two hours of a hospital</p>
        <div className="act"><button className="go" disabled={!now} onClick={suggest}>Add a hospital where it helps most</button>{(note || !narrow || !mine.length) && <p>{note || 'Or tap the map to place one yourself.'}</p>}</div>
        {!!mine.length && now && <ol className="scroll">{mine.map((m, i) => <li key={`${m.cell}-${i}`}><b>{i + 1}</b><span>Near {near(m.cell)}</span><span>+{people(now.each[i])}*</span><button aria-label={`Remove hospital ${i + 1}`} onClick={() => { setMine(mine.filter((_, k) => k !== i)); setNote(''); }}>Remove</button></li>)}</ol>}
        <label className="tick"><input type="checkbox" checked={gov} onChange={(e) => setGov(e.target.checked)} />Count government hospitals only</label>
        <div className="legend"><span><i className="out" />Beyond two hours</span><span><i className="in" />Within two hours</span><span>One dot, {EACH} people*</span></div>
        <button className="link" onClick={() => setOpen(true)}>Why this map, and what is estimated</button>
        <footer>People: Meta, CIESIN. Roads © OpenStreetMap contributors, Overture Maps. Terrain: Mapzen. * estimated</footer>
      </div>
      <Notes open={open} onClose={() => setOpen(false)} text={notes} />
    </main>
  );
}
