import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DeckGL from '@deck.gl/react';
import { MapView } from '@deck.gl/core';
import { LineLayer, PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { bytes, json } from '../shared/load';
import { calm, tell, useNarrow } from '../shared/hooks';
import { Notes } from '../shared/Notes';
import { line, nearest, PACE, pieces, reach, readStreets, shortestLeash, walk, type Streets, type Walk } from './ways';
import { notes } from './notes';
import { heights, inside, over, sheet } from './ground';
import { Surface } from '../shared/Surface';

type Toilet = [number, number, number, string, string, number];
interface City { names: string[]; toilets: Toilet[]; water: [number, number][][][]; green: [number, number][][][]; city: [number, number][][]; places: [string, number, number, string][] }
const HILL = 38, LIFT = 22, CAP = 22; // metres of height per minute, how far a walk floats over its street, minutes at which the hills stop
const FROM: [number, number] = [12.5436, 55.6667], TO: [number, number] = [12.5742, 55.6996];
const LABELS = new Set(['Vanløse', 'Christianshavn', 'Nørrebro', 'Østerbro', 'Vesterbro', 'Bispebjerg', 'Brønshøj', 'Husum', 'Valby', 'Sydhavnen', 'Indre By', 'Ørestad', 'Nordhavn', 'Islands Brygge', 'Amagerbro', 'Sundbyøster', 'Tingbjerg', 'Refshaleøen', 'Emdrup', 'Vigerslev']);
const RAMP = [[196, 208, 232], [146, 168, 216], [88, 118, 192], [42, 72, 160], [18, 38, 112], [12, 20, 66]];
function blue(min: number): [number, number, number] { const t = Math.min(4.999, (min / 16) * 5), i = Math.floor(t), f = t - i; return [0, 1, 2].map((k) => RAMP[i][k] + (RAMP[i + 1][k] - RAMP[i][k]) * f) as [number, number, number]; }
const mins = (m: number) => Math.round(m / PACE), km = (m: number) => (m / 1000).toFixed(1);

export default function App() {
  const narrow = useNarrow(), [data, setData] = useState<{ s: Streets; c: City } | null>(null), [bad, setBad] = useState(false);
  const [wheels, setWheels] = useState(false), [leash, setLeash] = useState(8), [ends, setEnds] = useState<[[number, number], [number, number]]>([FROM, TO]), [turn, setTurn] = useState<0 | 1>(1), [notesOpen, setNotes] = useState(false);
  const [view, setView] = useState({ longitude: 12.566, latitude: narrow ? 55.662 : 55.676, zoom: narrow ? 11.45 : 12.3, pitch: 54, bearing: -24, minZoom: 10.5, maxZoom: 17, maxPitch: 75 });
  useEffect(() => { Promise.all([bytes('relief/streets.bin.gz'), json<City>('relief/city.json')]).then(([b, c]) => setData({ s: readStreets(b), c })).catch(() => setBad(true)); }, []);

  const draw = useMemo(() => data && pieces(data.s), [data]);
  const under = useMemo(() => data && { wet: inside(data.c.water), green: inside(data.c.green) }, [data]);
  const open = useMemo(() => data?.c.toilets.filter((t) => !wheels || t[2]) ?? [], [data, wheels]);
  const far = useMemo(() => data && reach(data.s, open.map((t) => nearest(data.s, t[0], t[1]))), [data, open]);

  // The hills rise and fall when the set of toilets changes.
  const [hills, setHills] = useState<{ p: Float32Array; q: Float32Array; col: Uint8Array; z: Float32Array } | null>(null), was = useRef<{ up: Float32Array; z: Float32Array } | null>(null);
  useEffect(() => {
    if (!data || !draw || !far || !under) return;
    const { s } = data, { n } = draw, goal = new Float32Array(n * 2), col = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { const e = draw.edge[i], L = s.len[e], a = far[s.a[e]], b = far[s.b[e]]; const z0 = Math.min(a + draw.r0[i], b + Math.max(0, L - draw.r0[i])) / PACE, z1 = Math.min(a + draw.r1[i], b + Math.max(0, L - draw.r1[i])) / PACE; goal[2 * i] = Math.min(CAP, z0) * HILL; goal[2 * i + 1] = Math.min(CAP, z1) * HILL; col.set(blue((z0 + z1) / 2), 4 * i); col[4 * i + 3] = 255; }
    const zGoal = heights(s, (i) => Math.min(CAP, far[i] / PACE) * HILL, under.wet), start = was.current?.up ?? new Float32Array(n * 2), zStart = was.current?.z ?? new Float32Array(zGoal.length), t0 = performance.now(), span = calm() ? 1 : was.current ? 900 : 1500; let raf = 0;
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / span), k = 1 - (1 - t) ** 3, p = new Float32Array(n * 3), q = new Float32Array(n * 3), now = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { now[2 * i] = start[2 * i] + (goal[2 * i] - start[2 * i]) * k; now[2 * i + 1] = start[2 * i + 1] + (goal[2 * i + 1] - start[2 * i + 1]) * k; p[3 * i] = draw.p[2 * i]; p[3 * i + 1] = draw.p[2 * i + 1]; p[3 * i + 2] = now[2 * i]; q[3 * i] = draw.q[2 * i]; q[3 * i + 1] = draw.q[2 * i + 1]; q[3 * i + 2] = now[2 * i + 1]; }
      const z = zGoal.map((v, i) => zStart[i] + (v - zStart[i]) * k); was.current = { up: now, z }; setHills({ p, q, col, z }); if (t < 1) raf = requestAnimationFrame(step); else tell({ settled: true, pieces: n });
    };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [data, draw, far, under]);

  const plan = useMemo(() => {
    if (!data || !far) return null; const { s } = data, a = nearest(s, ...ends[0]), b = nearest(s, ...ends[1]); if (a === b) return null;
    const plain = walk(s, far, a, b); if (!plain) return null; const kept = plain.worst <= leash * PACE ? plain : walk(s, far, a, b, leash * PACE);
    return { a, b, plain, kept, least: kept ? 0 : shortestLeash(s, far, a, b) };
  }, [data, far, ends, leash]);
  const street = useCallback((n: number) => { if (!data) return ''; const { s, c } = data; for (let i = s.first[n]; i < s.first[n + 1]; i++) { const m = c.names[s.name[s.next[i]]]; if (m) return m; } let best = '', d = Infinity; for (const p of c.places) { const q = Math.hypot(p[1] - s.nx[n], (p[2] - s.ny[n]) * 1.77); if (q < d) { d = q; best = p[0]; } } return `${best}`; }, [data]);
  useEffect(() => { if (plan) tell({ plan: { plain: plan.plain.metres, worst: plan.plain.worst, kept: plan.kept?.metres ?? null, least: plan.least } }); }, [plan]);

  const layers = useMemo(() => {
    if (!data || !hills || !draw || !far || !under) return []; const { s, c } = data;
    const lift = (w: Walk) => { const l = line(s, far, w); return l.path.map((p, i) => [p[0], p[1], Math.min(CAP, l.far[i] / PACE) * HILL + LIFT] as [number, number, number]); };
    const stray: [number, number, number][][] = []; let calmWalk: [number, number, number][] | null = null, plainWalk: [number, number, number][] | null = null;
    if (plan) { const l = line(s, far, plan.plain), z = lift(plan.plain); let run: [number, number, number][] = []; z.forEach((p, i) => { if (l.far[i] > leash * PACE) run.push(p); else { if (run.length > 1) stray.push(run); run = []; } }); if (run.length > 1) stray.push(run); plainWalk = z; if (plan.kept) calmWalk = lift(plan.kept); }
    const pins = plan ? [plan.a, plan.b].map((n, i) => ({ p: [s.nx[n], s.ny[n], Math.min(CAP, far[n] / PACE) * HILL + LIFT] as [number, number, number], g: [s.nx[n], s.ny[n], 0] as [number, number, number], t: i ? 'To' : 'From' })) : [];
    return [
      new Surface({ id: 'ground', sheet: sheet(hills.z, under.green) }),
      new PolygonLayer({ id: 'water', data: c.water, getPolygon: (d) => d, getFillColor: [214, 225, 236], stroked: false }),
      new LineLayer({ id: 'streets', data: { length: draw.n, attributes: { getSourcePosition: { value: hills.p, size: 3 }, getTargetPosition: { value: hills.q, size: 3 }, getColor: { value: hills.col, size: 4, normalized: true } } }, getWidth: 1.1, widthUnits: 'pixels' }),
      new ScatterplotLayer<Toilet>({ id: 'toilets', data: open, getPosition: (t) => [t[0], t[1], 40], getRadius: 34, radiusMinPixels: 2.6, radiusMaxPixels: 8, getFillColor: [255, 255, 255], getLineColor: [18, 38, 112], stroked: true, lineWidthMinPixels: 1.6, billboard: true, pickable: true }),
      ...(plainWalk ? [new PathLayer({ id: 'plain', data: [plainWalk], getPath: (d) => d, getColor: [86, 96, 112], getWidth: 3, widthUnits: 'pixels', capRounded: true, jointRounded: true, billboard: true, parameters: { depthCompare: 'always' } })] : []),
      new PathLayer({ id: 'stray', data: stray, getPath: (d) => d, getColor: [194, 20, 74], getWidth: 5, widthUnits: 'pixels', capRounded: true, jointRounded: true, billboard: true, parameters: { depthCompare: 'always' } }),
      ...(calmWalk ? [new PathLayer({ id: 'calm', data: [calmWalk], getPath: (d) => d, getColor: [0, 128, 112], getWidth: 5.5, widthUnits: 'pixels', capRounded: true, jointRounded: true, billboard: true, parameters: { depthCompare: 'always' } })] : []),
      new LineLayer({ id: 'stalks', data: pins, getSourcePosition: (d) => d.g, getTargetPosition: (d) => d.p, getColor: [10, 18, 40], getWidth: 1.5 }),
      new ScatterplotLayer({ id: 'ends', data: pins, getPosition: (d) => d.p, getRadius: 8, radiusUnits: 'pixels', getFillColor: [10, 18, 40], getLineColor: [255, 255, 255], stroked: true, lineWidthMinPixels: 2.5, billboard: true, parameters: { depthCompare: 'always' } }),
      new TextLayer({ id: 'names', data: view.zoom < 11 ? [] : c.places.filter((p) => LABELS.has(p[0])), getPosition: (p) => [p[1], p[2], over(hills.z, p[1], p[2]) + 60], getText: (p) => p[0], getSize: narrow ? 13 : 14, getColor: [14, 24, 62], fontFamily: 'Figtree Variable', fontWeight: 650, characterSet: 'auto', fontSettings: { fontSize: 72, buffer: 8 }, background: true, getBackgroundColor: [248, 250, 252, 225], backgroundPadding: [5, 1, 5, 1], parameters: { depthCompare: 'always' } }),
      new TextLayer({ id: 'endnames', data: pins, getPosition: (d) => d.p, getText: (d) => d.t, getSize: 16, getPixelOffset: [0, -22], getColor: [10, 18, 40], fontFamily: 'Figtree Variable', fontWeight: 700, fontSettings: { fontSize: 72, buffer: 8 }, background: true, getBackgroundColor: [248, 250, 252, 225], backgroundPadding: [5, 1, 5, 1], parameters: { depthCompare: 'always' } }),
    ];
  }, [data, hills, draw, far, under, open, plan, leash, narrow, view.zoom]);

  const list = useMemo(() => { if (!data) return new Map<string, [number, number]>(); const m = new Map<string, [number, number]>(), best = new Map<string, number>(), { s, c } = data; for (let e = 0; e < s.edges; e++) { const n = c.names[s.name[e]]; if (!n) continue; const i = (s.from[e] + s.from[e + 1]) >> 1, d = Math.hypot(s.x[i] - 12.572, (s.y[i] - 55.677) * 1.77); if (d < (best.get(n) ?? 9)) { best.set(n, d); m.set(n, [s.x[i], s.y[i]]); } } return m; }, [data]);
  const put = (i: 0 | 1, p: [number, number]) => { setEnds((e) => (i ? [e[0], p] : [p, e[1]])); };
  const near = far ? open.length : 0;

  let say = <>Loading the streets of Copenhagen…</>, sub = <></>;
  if (bad) say = <>The map did not load. Check the connection and open the page again.</>;
  else if (plan) {
    const p = plan.plain, k = plan.kept;
    if (k === p) { say = <>The shortest way already works.</>; sub = <>{km(p.metres)} km, about {mins(p.metres)} min*, and never more than {mins(p.worst)} min* from a toilet.</>; }
    else if (k) { const more = k.metres - p.metres; say = <>{more < 60 ? 'Hardly any detour' : `${Math.round(more / 10) * 10} m more`} keeps a toilet within {leash} min*.</>; sub = <><i className="key calm" />{km(k.metres)} km, about {mins(k.metres)} min*. <i className="key stray" />The shortest way is {km(p.metres)} km and gets {mins(p.worst)} min* away from one.</>; }
    else { say = <>No walk here stays within {leash} min* of a toilet.</>; sub = <>The closest you can keep is {Math.ceil(plan.least / PACE)} min*. <button className="link" onClick={() => setLeash(Math.ceil(plan.least / PACE))}>Show that walk</button></>; }
  }

  return (
    <main className={`page relief${narrow ? ' narrow' : ''}`}>
      <div className="stage"><DeckGL views={new MapView({ repeat: false })} viewState={view} controller={{ touchRotate: true, doubleClickZoom: false }} onViewStateChange={(e) => setView(e.viewState as typeof view)} layers={layers} getCursor={({ isDragging }) => (isDragging ? 'grabbing' : 'crosshair')}
        onClick={(i) => { if (i.layer?.id === 'toilets') return; if (i.coordinate) { put(turn, [i.coordinate[0], i.coordinate[1]]); setTurn(turn ? 0 : 1); } }}
        getTooltip={({ object, layer }) => (layer?.id === 'toilets' && object ? { text: [object[3] || 'Toilet', object[2] ? 'Wheelchair accessible' : '', object[4] ? `Open ${object[4]}` : 'Opening hours not recorded', object[5] ? 'Costs money' : ''].filter(Boolean).join('\n'), style: { background: '#0a1228', color: '#fff', font: '14px/1.45 Figtree Variable, sans-serif', padding: '10px 12px' } } : null)} /></div>
      <header><h1>Relief</h1><p>Copenhagen as minutes from a toilet. The higher the street, the farther you are from one.</p><button className="link" onClick={() => setNotes(true)}>Why this map</button></header>
      <section className="desk" aria-label="Plan a walk">
        <div className="ends">{([0, 1] as const).map((i) => (
          <label key={i} className={turn === i ? 'next' : ''}><span>{i ? 'To' : 'From'}</span>
            <input list="streets" key={plan ? `${plan.a}-${plan.b}` : 'x'} defaultValue={plan ? street(i ? plan.b : plan.a) : ''} placeholder="Street, or tap the map" onFocus={(e) => { setTurn(i); e.target.select(); }} onChange={(e) => { const p = list.get(e.target.value); if (p) { put(i, p); e.target.blur(); } }} /></label>))}
          <datalist id="streets">{[...list.keys()].sort((a, b) => a.localeCompare(b, 'da')).map((n) => <option key={n} value={n} />)}</datalist></div>
        <div className="leash"><label htmlFor="leash">Never farther than <b>{leash} min*</b> from a toilet</label><input id="leash" type="range" min={3} max={15} value={leash} onChange={(e) => setLeash(+e.target.value)} />
          <label className="tick"><input type="checkbox" checked={wheels} onChange={(e) => setWheels(e.target.checked)} />Only wheelchair accessible</label></div>
        <div className="answer" aria-live="polite"><h2>{say}</h2><p>{sub}</p></div>
      </section>
      <footer>{near ? `${near} toilets. ` : ''}Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors. * estimated</footer>
      <Notes open={notesOpen} onClose={() => setNotes(false)} text={notes} />
    </main>
  );
}
