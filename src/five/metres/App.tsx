import { useEffect, useMemo, useState } from 'react';
import DeckGL from '@deck.gl/react';
import { OrthographicView, type PickingInfo } from '@deck.gl/core';
import { PathLayer, PolygonLayer, TextLayer } from '@deck.gl/layers';
import { json } from '../shared/load';
import { tell, useNarrow } from '../shared/hooks';
import { flat, frame, type XY } from '../shared/project';
import { Notes } from '../shared/Notes';
import { budget, JOBS, metres, pay, type Place } from './afford';
import { Plan } from './Plan';
import { notes } from './notes';

type Kind = 'flat' | 'house';
interface Spot { i: number; at: XY; rings: XY[][][]; big: boolean }
const put = flat(10.6, 56), INSET = 4; // the capital is drawn this many times larger, beside Zealand
const NEAR = new Set('Albertslund Ballerup Brøndby Dragør Egedal Frederiksberg Furesø Gentofte Gladsaxe Glostrup Greve Herlev Hvidovre Hørsholm Høje-Taastrup Ishøj København Lyngby-Taarbæk Rudersdal Rødovre Tårnby Vallensbæk'.split(' '));
const HOME = put(12.42, 55.73), BESIDE: XY = [226, 108], FRAME = [-88, -93, 88, 98]; // where the enlarged capital sits, in kilometres
const spots = (places: Place[]): Spot[] => { const out: Spot[] = []; places.forEach((p, i) => { const here = ([x, y]: XY) => put(x, y), big = ([x, y]: XY): XY => { const q = put(x, y); return [(q[0] - HOME[0]) * INSET + BESIDE[0], (q[1] - HOME[1]) * INSET + BESIDE[1]]; }; out.push({ i, at: here(p.at), rings: p.shape.map((g) => g.map((r) => r.map(here))), big: false }); if (NEAR.has(p.name)) out.push({ i, at: big(p.at), rings: p.shape.map((g) => g.map((r) => r.map(big))), big: true }); }); return out; };
const say = (n: string) => (n === 'København' ? 'Copenhagen' : n);
const fit = (narrow: boolean) => frame([-172, -172, 316, 216], innerWidth, innerHeight, narrow ? { left: 4, right: 4, top: 112, bottom: Math.max(446, innerHeight - 112 - innerWidth * 0.8) } : { left: Math.min(520, innerWidth * 0.37), right: 24, top: 20, bottom: 40 });
const dkk = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million kr.` : `${Math.round(n / 1000)},000 kr.`), box = (c: XY, a: number, k: number): XY[] => { const s = (Math.sqrt(Math.min(a, 250)) * k) / 2; return [[c[0] - s, c[1] - s], [c[0] + s, c[1] - s], [c[0] + s, c[1] + s], [c[0] - s, c[1] + s]]; };

interface Kit { places: Place[]; all: Spot[] }
function draw({ places, all }: Kit, price: number, kind: Kind, need: number, at: string, narrow: boolean) {
  const m = places.map((p) => metres(price, p[kind])), ok = (s: Spot) => (m[s.i] ?? 0) >= need, faces = all.flatMap((s) => s.rings.map((rings) => ({ s, rings }))), boxes = all.filter((s) => m[s.i] !== null && (s.big || !NEAR.has(places[s.i].name))), k = kind === 'flat' ? 1.8 : 1.25, name = (s: Spot) => places[s.i].name;
  return [
    new PolygonLayer<{ s: Spot; rings: XY[][] }>({ id: 'land', data: faces, getPolygon: (d) => d.rings, getFillColor: (d) => (name(d.s) === at ? [184, 199, 224] : [214, 222, 235]), getLineColor: [238, 242, 248], getLineWidth: 1.1, lineWidthUnits: 'pixels', pickable: true, updateTriggers: { getFillColor: [at] } }),
    new PolygonLayer<Spot>({ id: 'boxes', data: boxes, getPolygon: (s) => box(s.at, m[s.i]!, k), getFillColor: (s) => (ok(s) ? [22, 72, 190, 232] : [255, 255, 255, 225]), getLineColor: (s) => (name(s) === at ? [8, 18, 48] : ok(s) ? [255, 255, 255] : [22, 40, 92]), getLineWidth: (s) => (name(s) === at ? 3 : 1.2), lineWidthUnits: 'pixels', pickable: true, updateTriggers: { getPolygon: [price, kind], getFillColor: [price, kind, need], getLineColor: [price, kind, need, at], getLineWidth: [at] } }),
    new TextLayer<Spot>({ id: 'sizes', data: boxes.filter((s) => m[s.i]! >= 20), getPosition: (s) => s.at, getText: (s) => String(Math.round(m[s.i]!)), getSize: (s) => 0.46 * k * Math.sqrt(Math.min(250, m[s.i]!)), sizeUnits: 'common', sizeMinPixels: narrow ? 6 : 9, sizeMaxPixels: 30, getColor: (s) => (ok(s) ? [255, 255, 255] : [22, 40, 92]), fontFamily: 'Hedvig Letters Sans', fontSettings: { fontSize: 72, buffer: 8 }, updateTriggers: { getColor: [price, kind, need], getText: [price, kind], getSize: [price, kind] } }),
    new TextLayer<{ t: string; p: XY }>({ id: 'names', data: [{ t: `Copenhagen area, ${INSET} times larger`, p: [BESIDE[0] + FRAME[2], BESIDE[1] + FRAME[3] + 7] }], getPosition: (d) => d.p, getText: (d) => d.t, getTextAnchor: 'end', getSize: narrow ? 11 : 13.5, getColor: [52, 68, 108], fontFamily: 'Hedvig Letters Sans', fontSettings: { fontSize: 72, buffer: 8 } }),
    new PathLayer<XY[]>({ id: 'frame', data: [[[0, 1], [2, 1], [2, 3], [0, 3], [0, 1]].map(([x, y]): XY => [BESIDE[0] + FRAME[x], BESIDE[1] + FRAME[y]])], getPath: (d) => d, getColor: [120, 138, 176], getWidth: 1, widthUnits: 'pixels' }),
  ];
}

export default function App() {
  const narrow = useNarrow(820), [kit, setKit] = useState<Kit | null>(null), [bad, setBad] = useState(false), [a, setA] = useState(5), [b, setB] = useState(-1), [own, setOwn] = useState<number | null>(null), [saved, setSaved] = useState(150), [need, setNeed] = useState(60), [kind, setKind] = useState<Kind>('flat'), [at, setAt] = useState('København'), [open, setOpen] = useState(false), [view, setView] = useState(() => fit(innerWidth < 820));
  useEffect(() => { json<Place[]>('metres/homes.json').then((places) => setKit({ places, all: spots(places) })).catch(() => setBad(true)); }, []);
  useEffect(() => { const f = () => setView(fit(innerWidth < 820)); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const monthly = own ?? pay(JOBS[a][1]) + (b < 0 ? 0 : pay(JOBS[b][1])), price = Math.round(budget(monthly, saved * 1000).price), held = budget(monthly, saved * 1000).held;
  const layers = useMemo(() => (kit ? draw(kit, price, kind, need, at, narrow) : []), [kit, price, kind, need, at, narrow]);
  const places = kit?.places, room = (i: number) => (places ? metres(price, places[i][kind]) : null);
  const enough = places ? places.filter((_, i) => (room(i) ?? 0) >= need).length : 0, known = places ? places.filter((p) => p[kind]).length : 0, here = places?.findIndex((p) => p.name === at) ?? -1, m2 = here >= 0 ? room(here) : null;
  useEffect(() => { if (kit) tell({ settled: true, enough }); }, [kit, enough]);


  const job = (v: number, set: (n: number) => void, label: string, none: boolean) => <label><span>{label}</span><select value={v} onChange={(e) => { set(+e.target.value); setOwn(null); }}>{none && <option value={-1}>Nobody, buying alone</option>}{JOBS.map(([n], i) => <option key={n} value={i}>{n}</option>)}</select></label>;
  const who = own ? 'This household' : b < 0 ? `${/^[AEIOU]/.test(JOBS[a][0]) ? 'An' : 'A'} ${JOBS[a][0].toLowerCase()} alone` : a === b ? `Two ${JOBS[a][0].toLowerCase()}s` : `${JOBS[a][0]} and ${JOBS[b][0].toLowerCase()}`;
  return (
    <main className={`page metres${narrow ? ' narrow' : ''}`}>
      <div className="stage"><DeckGL views={new OrthographicView({ flipY: false })} viewState={view} controller={{ doubleClickZoom: false }} onViewStateChange={(e) => setView({ ...view, ...(e.viewState as unknown as typeof view) })} layers={layers} onClick={(i: PickingInfo) => { const o = i.object as { s?: Spot; i?: number } | undefined, k = o?.s?.i ?? o?.i; if (places && k !== undefined) setAt(places[k].name); }} getCursor={({ isDragging, isHovering }) => (isDragging ? 'grabbing' : isHovering ? 'pointer' : 'grab')} getTooltip={({ object }) => { const o = object as { s?: Spot; i?: number } | undefined, k = o?.s?.i ?? o?.i; if (!places || k === undefined) return null; const m = room(k); return { text: `${places[k].name}\n${m ? `${Math.round(m)} m²*` : `Too few ${kind}s sold`}`, style: { background: '#0f1c42', color: '#fff', font: '14px/1.4 "Hedvig Letters Sans", sans-serif', padding: '8px 11px' } }; }} /></div>
      <div className="side">
        <h1>Square metres</h1>
        <p className="say" aria-live="polite">{bad ? 'The map did not load. Check the connection and open the page again.' : !places ? 'Measuring up…' : m2 ? <>{who} can buy {Math.round(m2)} m²* in {say(at)}.</> : <>Too few {kind}s were sold in {say(at)} to say.</>}</p>
        {m2 && <Plan area={m2} need={need} />}
        <div className="set">
          <div className="two">{job(a, setA, 'First buyer', false)}{job(b, setB, 'Second buyer', true)}</div>
          <div className="two"><label><span>Pay before tax, a month</span><input type="number" inputMode="numeric" min={0} step={500} value={monthly} onChange={(e) => setOwn(Math.max(0, +e.target.value))} /></label><label><span>Savings, thousand kr.</span><input type="number" inputMode="numeric" min={0} step={10} value={saved} onChange={(e) => setSaved(Math.max(0, +e.target.value))} /></label></div>
          <label className="need" htmlFor="need"><span>Space needed</span><output>{need} m²</output></label><input id="need" type="range" min={20} max={160} step={5} value={need} onChange={(e) => setNeed(+e.target.value)} />
          <div className="kind" role="group" aria-label="Kind of home"><button aria-pressed={kind === 'flat'} onClick={() => setKind('flat')}>Flats</button><button aria-pressed={kind === 'house'} onClick={() => setKind('house')}>Houses</button></div>
        </div>
        {places && <p className="fact">Highest price {dkk(price)}*, held back by {held}. That buys {need} m² in {enough} of {known} municipalities.</p>}
        <button className="link" onClick={() => setOpen(true)}>Why this map, and what is estimated</button>
        <footer>Prices: Finans Danmark, sales in the third quarter of 2026. Pay: Statistics Denmark, 2025. Borders © OpenStreetMap contributors, Overture Maps. * estimated</footer>
      </div>
      <Notes open={open} onClose={() => setOpen(false)} text={notes} />
    </main>
  );
}
