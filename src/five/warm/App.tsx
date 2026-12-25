import { useEffect, useMemo, useState } from 'react';
import DeckGL from '@deck.gl/react';
import { OrthographicView, type PickingInfo } from '@deck.gl/core';
import { IconLayer, PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { country, english, loadLand, sprinkle, type Land, type Ring } from '../europe/land';
import { tell, useNarrow } from '../shared/hooks';
import { frame, type XY } from '../shared/project';
import { Notes } from '../shared/Notes';
import { COST, homes, kwh, plan, worth, type Order } from './share';
import { notes } from './notes';

const EACH = 5000, FUND = 86.7e9;
interface Window { at: XY; r: number; turn: number }
const fit = (narrow: boolean) => frame([-1750, -1870, 2050, 1500], innerWidth, innerHeight, narrow ? { left: 0, right: 0, top: 128, bottom: Math.max(330, innerHeight - 128 - innerWidth * 0.93) } : { left: Math.min(470, innerWidth * 0.36), right: 10, top: 20, bottom: 40 });
/** A window with four panes, white on nothing, so each can be given its own colour. */
const pane = (() => { let url = ''; return () => { if (url) return url; const c = document.createElement('canvas'); c.width = 48; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#fff'; for (const [x, y] of [[3, 3], [26, 3], [3, 34], [26, 34]]) g.fillRect(x, y, 19, 27); return (url = c.toDataURL()); }; })();
const euro = (n: number) => (n >= 9.95e9 ? `€${Math.round(n / 1e9)} billion` : n >= 1e9 ? `€${(n / 1e9).toFixed(1)}\u00a0billion` : `€${Math.round(n / 1e7) * 10} million`), many = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}\u00a0million` : n >= 1e4 ? `${Math.round(n / 1e3)},000` : (Math.round(n / 100) * 100).toLocaleString('en-GB'));

export default function App() {
  const narrow = useNarrow(820), [land, setLand] = useState<Land | null>(null), [bad, setBad] = useState(false), [push, setPush] = useState(34), [kw, setKw] = useState(1), [order, setOrder] = useState<Order>('saving'), [chosen, setChosen] = useState<number | null>(null), [open, setOpen] = useState(false), [view, setView] = useState(() => fit(innerWidth < 820));
  useEffect(() => { loadLand().then(setLand).catch(() => setBad(true)); }, []);
  useEffect(() => { const f = () => setView(fit(innerWidth < 820)); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const windows = useMemo(() => { if (!land) return null; const out: Window[] = []; land.regions.forEach((r, i) => { const n = Math.round(homes(r) / EACH); if (n) sprinkle(land.shapes[i], n, i + 1).forEach((at, turn) => out.push({ at, r: i, turn: turn / n })); }); return out; }, [land]);
  const all = useMemo(() => (land ? land.regions.reduce((a, r) => a + homes(r), 0) : 0), [land]), budget = all * kw * COST * (push / 100) ** 2;
  const done = useMemo(() => (land ? plan(land.regions, budget, kw, order) : null), [land, budget, kw, order]);
  const lands = useMemo(() => { if (!land || !done) return []; const by = new Map<string, { n: number; all: number; eur: number }>(); land.regions.forEach((r, i) => { const h = homes(r); if (!h) return; const o = by.get(r.c) ?? { n: 0, all: 0, eur: 0 }; o.n += h * done.lit[i]; o.all += h; o.eur += h * done.lit[i] * worth(r) * kw; by.set(r.c, o); }); return [...by].filter(([, o]) => o.n > 500).sort((a, b) => b[1].n - a[1].n); }, [land, done, kw]);
  useEffect(() => { if (done) tell({ settled: true, homes: done.homes }); }, [done]);

  const layers = useMemo(() => {
    if (!land || !windows || !done) return []; const { regions } = land, on = (w: Window) => w.turn < done.lit[w.r];
    return [
      new PolygonLayer<Ring[]>({ id: 'around', data: land.around, getPolygon: (d) => d, getFillColor: [29, 63, 118], stroked: false }),
      new PolygonLayer<Land['faces'][number]>({ id: 'regions', data: land.faces, getPolygon: (d) => d.rings, getFillColor: (d) => (homes(regions[d.r]) ? [39, 82, 148] : [29, 63, 118]), getLineColor: [30, 66, 124], getLineWidth: 0.6, lineWidthUnits: 'pixels', pickable: true }),
      new PathLayer<Ring>({ id: 'borders', data: land.borders, getPath: (d) => d, getColor: [96, 138, 200], getWidth: 1, widthUnits: 'pixels' }),
      new ScatterplotLayer<Window>({ id: 'glow', data: windows, getPosition: (w) => w.at, getRadius: (w) => (on(w) ? 1 : 0), radiusScale: 34, radiusUnits: 'common', getFillColor: [255, 240, 196, 20], updateTriggers: { getRadius: [done] }, transitions: { getRadius: 350 }, parameters: { blendColorSrcFactor: 'src-alpha', blendColorDstFactor: 'one', blendAlphaSrcFactor: 'one', blendAlphaDstFactor: 'one' } }),
      new IconLayer<Window>({ id: 'windows', data: windows, iconAtlas: pane(), iconMapping: { w: { x: 0, y: 0, width: 48, height: 64, mask: true } }, getIcon: () => 'w', getPosition: (w) => w.at, getSize: 25, sizeUnits: 'common', sizeMinPixels: 5.6, sizeMaxPixels: 26, getColor: (w) => (on(w) ? [255, 248, 222] : [112, 150, 206, 190]), updateTriggers: { getColor: [done] }, transitions: { getColor: 350 } }),
      ...(chosen === null ? [] : [new PathLayer<Ring>({ id: 'chosen', data: land.shapes[chosen].map((p) => p[0]), getPath: (d) => d, getColor: [255, 255, 255], getWidth: 2.2, widthUnits: 'pixels' }), new TextLayer<number>({ id: 'name', data: [chosen], getPosition: (i) => regions[i].at, getText: (i) => english(regions[i]), getSize: narrow ? 14 : 16, getColor: [16, 38, 76], characterSet: 'auto', fontFamily: 'Hanken Grotesk Variable', fontWeight: 700, fontSettings: { fontSize: 72, buffer: 8 }, background: true, getBackgroundColor: [255, 255, 255], backgroundPadding: [7, 3, 7, 4] })]),
    ];
  }, [land, windows, done, chosen, narrow]);

  const r = land && chosen !== null ? land.regions[chosen] : null, each = done?.homes ? done.saved / done.homes : 0;
  return (
    <main className={`page warm${narrow ? ' narrow' : ''}`}>
      <div className="stage"><DeckGL views={new OrthographicView({ flipY: false })} viewState={view} controller={{ doubleClickZoom: false }} onViewStateChange={(e) => setView({ ...view, ...(e.viewState as unknown as typeof view) })} layers={layers} onClick={(i: PickingInfo) => { const k = i.object && i.layer?.id === 'regions' ? (i.object as { r: number }).r : null; setChosen(k !== null && land && homes(land.regions[k]) ? k : null); }} getCursor={({ isDragging, isHovering }) => (isDragging ? 'grabbing' : isHovering ? 'pointer' : 'grab')} /></div>
      <div className="side">
        <h1>Warm</h1>
        <p className="say" aria-live="polite">{bad ? 'The map did not load. Check the connection and open the page again.' : !done ? 'Counting cold homes…' : done.homes < 1000 ? `${many(all)} homes* in the EU cannot keep warm. Each window is ${EACH.toLocaleString('en-GB')} of them.` : <>{euro(done.spent)}* of shared solar panels takes €{Math.round(each)}* a year off the bill of {many(done.homes)} cold homes*.</>}</p>
        <div className="set">
          <label htmlFor="money">Money to spend <output>{euro(budget)}*</output></label><input id="money" type="range" min={0} max={100} value={push} style={{ ['--v' as string]: `${push}%` }} onChange={(e) => setPush(+e.target.value)} />
          <div className="pair"><div role="group" aria-label="Panels for each home"><span>Panels for each home</span>{[0.5, 1, 2].map((k) => <button key={k} aria-pressed={k === kw} onClick={() => setKw(k)}>{k} kW</button>)}</div><div role="group" aria-label="Start"><span>Start</span><button aria-pressed={order === 'saving'} onClick={() => setOrder('saving')}>where it saves most</button><button aria-pressed={order === 'cold'} onClick={() => setOrder('cold')}>where most are cold</button></div></div>
        </div>
        {done && !narrow && done.homes >= 1000 && <p className="fact">Paid back in about {(done.spent / done.saved).toFixed(done.spent / done.saved < 10 ? 1 : 0)} years*. It equals {done.spent / FUND < 0.01 ? 'under 1' : Math.round((100 * done.spent) / FUND)} % of the EU’s Social Climate Fund.</p>}
        {r ? <dl className="one"><div className="top"><dt>{english(r)}, {country(r.c)}</dt><dd><button onClick={() => setChosen(null)}>Close</button></dd></div><div><dt>Cannot keep the home warm, {r.coldYear}{r.coldFrom === 'country' ? ', whole country' : ''}</dt><dd>{r.cold} %</dd></div><div><dt>Homes like that</dt><dd>{many(homes(r))}*</dd></div><div><dt>Power from 1 kW of panels a year</dt><dd>{Math.round(kwh(r) / 10) * 10} kWh*</dd></div><div><dt>Price of the energy alone</dt><dd>€{r.price!.toFixed(2)} per kWh</dd></div><div><dt>Off the bill a year, {kw} kW</dt><dd>€{Math.round(worth(r) * kw)}*</dd></div><div><dt>Paid back in</dt><dd>{Math.round(COST / worth(r))} years*</dd></div></dl>
          : !!lands.length && <table><thead><tr><th>Country</th><th>Homes reached*</th><th>Saved a year each*</th></tr></thead><tbody>{lands.slice(0, narrow ? 2 : 6).map(([c, o]) => <tr key={c}><td>{country(c)}</td><td>{many(o.n)}<i style={{ ['--w' as string]: `${(100 * o.n) / o.all}%` }} /></td><td>€{Math.round(o.eur / o.n)}</td></tr>)}</tbody></table>}
        <button className="link" onClick={() => setOpen(true)}>Why this map, and what is estimated</button>
        <footer>Cold homes, prices © Eurostat. Regions © EuroGeographics. Sunlight: NASA POWER, CERES. * estimated</footer>
      </div>
      <Notes open={open} onClose={() => setOpen(false)} text={notes} />
    </main>
  );
}
