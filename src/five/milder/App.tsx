import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DeckGL from '@deck.gl/react';
import { OrthographicView, type PickingInfo } from '@deck.gl/core';
import { PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { country, english, loadLand, sprinkle, type Land, type Ring } from '../europe/land';
import { calm, tell, useNarrow } from '../shared/hooks';
import { frame } from '../shared/project';
import { Notes } from '../shared/Notes';
import { crowd, pick, quiet, SPAN, split } from './pick';
import { notes } from './notes';

type RGB = [number, number, number];
const EACH = 2000, MONTHS = 'January February March April May June July August September October November December'.split(' ');
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * Math.min(1, Math.max(0, t)))) as RGB;
const MILD: RGB = [38, 160, 110], FULL: RGB = [172, 219, 193], NONE: RGB = [221, 226, 226];
const paint = (high: number, ideal: number, ok: boolean): RGB => { const d = high - ideal; return d < -SPAN ? mix([203, 224, 239], [126, 166, 201], (-SPAN - d) / 18) : d > SPAN ? mix([240, 160, 186], [150, 22, 88], (d - SPAN) / 9) : ok ? MILD : FULL; };
const between = (v: (number | null)[], at: number) => { const a = Math.floor(at) % 12, b = (a + 1) % 12, t = at - Math.floor(at), x = v[a], y = v[b]; return x === null || y === null ? null : x + (y - x) * t; };
const fit = (narrow: boolean) => frame([-1700, -1850, 1950, 1500], innerWidth, innerHeight, narrow ? { left: 0, right: 0, top: 104, bottom: innerHeight - 66 - innerWidth * 0.95 } : { left: Math.min(440, innerWidth * 0.34), right: 20, top: 20, bottom: 150 });

/** Guests as points: for each region as many as its busiest month needs, switched on in turn. */
function people(land: Land) {
  const at: number[] = [], region: number[] = [], turn: number[] = [];
  land.regions.forEach((r, i) => { const most = Math.max(...r.nights.map((n) => n ?? 0)) / EACH, n = Math.ceil(most); if (n) sprinkle(land.shapes[i], n, i + 1).forEach(([x, y], k) => { at.push(x, y); region.push(i); turn.push(k); }); });
  return { n: region.length, at: Float32Array.from(at), region, turn };
}

export default function App() {
  const narrow = useNarrow(820), [land, setLand] = useState<Land | null>(null), [bad, setBad] = useState(false), [ideal, setIdeal] = useState(22), [most, setMost] = useState(5), [at, setAt] = useState(7), [playing, setPlaying] = useState(false), [chosen, setChosen] = useState<number | null>(null), [open, setOpen] = useState(false), [view, setView] = useState(() => fit(innerWidth < 820));
  const now = useRef(7), going = useRef(0), m = Math.round(at) % 12;
  useEffect(() => { loadLand().then(setLand).catch(() => setBad(true)); }, []);
  useEffect(() => { const f = () => setView(fit(innerWidth < 820)); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const move = useCallback((v: number) => { now.current = ((v % 12) + 12) % 12; setAt(now.current); }, []);
  const go = useCallback((to: number) => {
    cancelAnimationFrame(going.current); setPlaying(false); const from = now.current, way = ((to - from + 18) % 12) - 6, t0 = performance.now(); if (calm() || !way) return move(to);
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 520), e = k * k * (3 - 2 * k); move(k === 1 ? to : from + way * e); if (k < 1) going.current = requestAnimationFrame(step); }; going.current = requestAnimationFrame(step);
  }, [move]);
  useEffect(() => { if (!playing) return; let id = 0, last = performance.now(); const step = (t: number) => { move(now.current + (t - last) / 1300); last = t; id = requestAnimationFrame(step); }; id = requestAnimationFrame(step); return () => cancelAnimationFrame(id); }, [playing, move]);

  const dots = useMemo(() => (land ? people(land) : null), [land]), months = useMemo(() => (land ? split(land.regions, ideal) : null), [land, ideal]);
  const good = useMemo(() => (land ? pick(land.regions, m, ideal, most) : []), [land, m, ideal, most]), top = good.slice(0, narrow ? 2 : chosen === null ? 6 : 4);
  useEffect(() => { if (land) tell({ settled: true, month: m, good: good.length }); }, [land, m, good]);

  const layers = useMemo(() => {
    if (!land || !dots) return []; const { regions } = land;
    const fill = regions.map((r) => { const high = between(r.high, at)!, c = crowd(r, m); return c === null ? NONE : paint(high, ideal, quiet(r, m, most)); });
    const radius = new Float32Array(dots.n), wanted = regions.map((r) => (between(r.nights, at) ?? 0) / EACH); for (let i = 0; i < dots.n; i++) radius[i] = Math.min(1, Math.max(0, wanted[dots.region[i]] - dots.turn[i]));
    const tags = chosen !== null ? [chosen] : top.reduce<number[]>((a, i) => (a.length < (narrow ? 1 : 3) && a.every((k) => Math.hypot(regions[k].at[0] - regions[i].at[0], regions[k].at[1] - regions[i].at[1]) > 420) ? [...a, i] : a), []);
    return [
      new PolygonLayer<Ring[]>({ id: 'around', data: land.around, getPolygon: (d) => d, getFillColor: [208, 216, 217], stroked: false }),
      new PolygonLayer<Land['faces'][number]>({ id: 'regions', data: land.faces, getPolygon: (d) => d.rings, getFillColor: (d) => fill[d.r], getLineColor: [255, 255, 255, 120], getLineWidth: 0.6, lineWidthUnits: 'pixels', pickable: true, updateTriggers: { getFillColor: [at, ideal, most] } }),
      new PathLayer<Ring>({ id: 'borders', data: land.borders, getPath: (d) => d, getColor: [255, 255, 255, 235], getWidth: 1.3, widthUnits: 'pixels' }),
      new ScatterplotLayer({ id: 'guests', data: { length: dots.n, attributes: { getPosition: { value: dots.at, size: 2 }, getRadius: { value: radius, size: 1 } } }, radiusScale: 5.2, radiusUnits: 'common', radiusMaxPixels: 3.4, getFillColor: [16, 26, 38, 205] }),
      ...(chosen === null ? [] : [new PathLayer<Ring>({ id: 'chosen', data: land.shapes[chosen].map((p) => p[0]), getPath: (d) => d, getColor: [16, 26, 38], getWidth: 2.6, widthUnits: 'pixels' })]),
      new TextLayer<number>({ id: 'names', data: tags, getPosition: (i) => regions[i].at, getText: (i) => english(regions[i]), getPixelOffset: [0, -20], getTextAnchor: (i) => (regions[i].at[0] < -1100 ? 'start' : regions[i].at[0] > 1500 ? 'end' : 'middle'), getSize: narrow ? 14 : 16, getColor: [16, 26, 38], characterSet: 'auto', fontFamily: 'Schibsted', fontWeight: 700, fontSettings: { fontSize: 72, buffer: 8 }, background: true, getBackgroundColor: [255, 255, 255, 240], backgroundPadding: [7, 3, 7, 4] }),
    ];
  }, [land, dots, at, m, ideal, most, chosen, top, narrow]);

  const sum = months?.[m], total = sum ? sum.cool + sum.mild + sum.hot : 1, peak = months ? Math.max(...months.map((x) => x.cool + x.mild + x.hot)) : 1, share = sum ? Math.round((100 * sum.hot) / total) : 0, r = land && chosen !== null ? land.regions[chosen] : null;
  const row = (i: number) => { const q = land!.regions[i], c = crowd(q, m), is = i === chosen; return <li key={q.id}><button aria-expanded={is} onClick={() => setChosen(is ? null : i)}><b>{english(q)}</b><i>{country(q.c)}</i><span>{q.high[m].toFixed(0)} °C</span><span>{q.wet[m]} rain days</span><span>{c === null ? 'no count' : `${c.toFixed(1)} per 100`}</span></button></li>; };
  return (
    <main className={`page milder${narrow ? ' narrow' : ''}`}>
      <div className="stage"><DeckGL views={new OrthographicView({ flipY: false })} viewState={view} controller={{ doubleClickZoom: false }} onViewStateChange={(e) => setView({ ...view, ...(e.viewState as unknown as typeof view) })} layers={layers} pickingRadius={2} onClick={(i: PickingInfo) => setChosen(i.object && i.layer?.id === 'regions' ? (i.object as { r: number }).r : null)} getCursor={({ isDragging, isHovering }) => (isDragging ? 'grabbing' : isHovering ? 'pointer' : 'grab')} /></div>
      <div className="side">
        <h1>Somewhere milder</h1>
        <p className="say" aria-live="polite">{bad ? 'The map did not load. Check the connection and open the page again.' : !land ? 'Reading ten summers of weather…' : share >= 1 ? <>In {MONTHS[m]}, {share} % of guests in Europe stay where the usual high is above {ideal + SPAN} °C*.</> : <>In {MONTHS[m]}, hardly anyone in Europe stays where the usual high is above {ideal + SPAN} °C*.</>}</p>
        <div className="set">
          <label htmlFor="ideal">Highs I like <output>{ideal - SPAN} to {ideal + SPAN} °C</output></label><input id="ideal" type="range" min={12} max={30} value={ideal} onChange={(e) => setIdeal(+e.target.value)} />
          <label htmlFor="most">Most guests for every 100 residents <output>{most}</output></label><input id="most" type="range" min={1} max={20} value={most} onChange={(e) => setMost(+e.target.value)} />
        </div>
        {land && <div className="found"><h2>{good.length ? `${good.length} regions fit in ${MONTHS[m]}, driest first` : `No region fits in ${MONTHS[m]}. Allow more guests or move the temperature.`}</h2><ol>{top.map(row)}</ol></div>}
        {r && chosen !== null && <div className="one">{!top.includes(chosen) && <ol>{row(chosen)}</ol>}<div className="year" aria-label={`The year in ${english(r)}`}>{MONTHS.map((n, i) => { const [a, b, c] = crowd(r, i) === null ? NONE : paint(r.high[i], ideal, quiet(r, i, most)); return <button key={n} aria-label={`${n}, ${r.high[i].toFixed(0)} degrees`} aria-pressed={i === m} style={{ background: `rgb(${a} ${b} ${c})` }} onClick={() => go(i)}><span>{n[0]}</span><b>{r.high[i].toFixed(0)}</b></button>; })}</div><p>{r.hot[m] >= 0.5 ? `About ${Math.round(r.hot[m])} days in ${MONTHS[m]} reach 30 °C*.` : `It hardly ever reaches 30 °C in ${MONTHS[m]}*.`}</p></div>}
        <button className="link" onClick={() => setOpen(true)}>Why this map, and what is estimated</button>
      </div>
      <div className="strip">
        <button className="play" onClick={() => { cancelAnimationFrame(going.current); if (playing) go(Math.round(now.current) % 12); else setPlaying(true); }}>{playing ? 'Pause' : 'Play the year'}</button>
        <div className="months" role="group" aria-label="Month">{months?.map((x, i) => <button key={i} aria-pressed={i === m} aria-label={MONTHS[i]} onClick={() => go(i)}><span className="bar">{(['hot', 'mild', 'cool'] as const).map((k) => <i key={k} className={k} style={{ height: `${(100 * x[k]) / peak}%` }} />)}</span><em>{narrow ? MONTHS[i][0] : MONTHS[i].slice(0, 3)}</em></button>)}</div>
        <div className="key"><span><i className="cool" />Cooler</span><span><i className="mild" />As you like it</span><span><i className="full" />Mild but crowded</span><span><i className="hot" />Hotter</span><span><i className="none" />No count</span><span>One dot, 2,000 guests* a night</span></div>
      </div>
      <footer>Guests, people © Eurostat, 2024 and 2025. Regions © EuroGeographics. Weather: NASA POWER, 2016 to 2025. * estimated</footer>
      <Notes open={open} onClose={() => setOpen(false)} text={notes} />
    </main>
  );
}
