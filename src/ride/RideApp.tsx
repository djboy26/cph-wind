// src/ride/RideApp.tsx
// Plan a ride in the 3D city, see the wind on it, then ride it with directions.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureCollection } from 'geojson';
import { reverseGeocode } from '../api/geocode';
import LocationSearch from '../components/LocationSearch';
import { Icon } from '../components/Icon';
import { WIND_BANDS } from '../cyclist/windCategory';
import { DEFAULT_BIKE, paramsFor, specFor } from '../cyclist/bikeTypes';
import { dataUrl } from '../data/base';
import { useCurrentWind } from '../hooks/useCurrentWind';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { applyLookToDocument, LOOKS } from '../looks/looks';
import type { CanyonByWay } from '../routing/graph';
import type { OutMsg } from '../routing/routingWorker';
import { rankRoutes, type RouteOption } from '../routing/windRoute';
import type { Wind } from '../math';
import { RideEngine, type RideState } from './engine';
import { lightAt } from './atmosphere';
import { palette } from './palette';
import { buildTrack, nextManeuver, roundM, smoothTrack, TURN_TEXT, windPhrase, type Track, type TurnKind } from './nav';
import { equivalentGrade } from './physics';
import { ROUTE_IMPACTS, routeImpact } from '../cyclist/windCategory';
import './ride.css';

interface Place { lat: number; lon: number; label: string }
const NYHAVN: Place = { lat: 55.68005, lon: 12.58745, label: 'Nyhavn' };
const LAKES: Place = { lat: 55.68745, lon: 12.56235, label: 'Dronning Louises Bro' };
/** Where the 3D detail is (scripts/ride/build.py DETAIL); places outside it cannot be ridden here. */
const AREA = { minLon: 12.530, maxLon: 12.623, minLat: 55.651, maxLat: 55.710 };
const inArea = (p: { lat: number; lon: number }) => p.lon > AREA.minLon && p.lon < AREA.maxLon && p.lat > AREA.minLat && p.lat < AREA.maxLat;
/** Shown only when the live forecast cannot be reached, and labelled as an example. */
const EXAMPLE: Wind = { speedMs: 6, directionDeg: 240, gustMs: 10 };

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (d: number) => COMPASS[Math.round(d / 22.5) % 16];
const mins = (s: number) => Math.max(1, Math.round(s / 60));

function hashPlace(k: string): Place | null {
  const [lat, lon] = (new URLSearchParams(location.hash.slice(1)).get(k) ?? '').split(',').map(Number);
  return Number.isFinite(lat) && Number.isFinite(lon) && inArea({ lat, lon }) ? { lat, lon, label: k === 's' ? 'Shared start' : 'Shared destination' } : null;
}

/** The wind along a route, start to finish, in the route's own colours. */
function WindStrip({ track, dark, at }: { track: Track; dark: boolean; at?: number }) {
  const bg = useMemo(() => {
    const c = palette(dark).route, stops: string[] = []; let last = '';
    for (let i = 0; i + 1 < track.s.length; i++) {
      const k = c[ROUTE_IMPACTS.indexOf(routeImpact(track.head[i]))]; if (k === last) continue;
      const q = ((track.s[i] / track.lengthM) * 100).toFixed(2); if (last) stops.push(`${last} ${q}%`); stops.push(`${k} ${q}%`); last = k;
    }
    stops.push(`${last} 100%`); return `linear-gradient(90deg, ${stops.join(',')})`;
  }, [track, dark]);
  return <div className="strip" style={{ background: bg }}>{at !== undefined && <i style={{ left: `${(at / track.lengthM) * 100}%` }} />}</div>;
}

function TurnIcon({ kind }: { kind: TurnKind }) {
  const turn: Record<TurnKind, string> = {
    straight: 'M12 21V4M6 10l6-6 6 6', left: 'M18 21v-8a4 4 0 0 0-4-4H4M9 4L4 9l5 5', right: 'M6 21v-8a4 4 0 0 1 4-4h10M15 4l5 5-5 5',
    'slight-left': 'M15 21v-7L6 5M6 12V5h7', 'slight-right': 'M9 21v-7l9-9M18 12V5h-7',
    'sharp-left': 'M17 21V7a3 3 0 0 0-5-2L5 13M5 6v7h7', 'sharp-right': 'M7 21V7a3 3 0 0 1 5-2l7 8M19 6v7h-7', arrive: 'M6 21V4M6 4h12l-3 4 3 4H6',
  };
  return <svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={turn[kind]} /></svg>;
}

/** Wind around the rider: the bike points up, the arrow is the street's air moving past. */
function WindAround({ relDeg, ms, color }: { relDeg: number; ms: number; color: string }) {
  const L = 12 + Math.min(26, ms * 6);
  return (
    <svg viewBox="-50 -50 100 100" className="around" role="img" aria-label="Wind direction relative to the bike">
      <circle r="44" className="ring" /><path d="M0-44v7M44 0h-7M0 44v-7M-44 0h7" className="tick" />
      <path d="M0-15v30M-8-7h16M-4 14h8" className="bike" />
      <g transform={`rotate(${relDeg})`} style={{ color }}><path d={`M0 ${L}V${-L + 7}M-8 ${-L + 11}L0 ${-L}l8 11`} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></g>
    </svg>
  );
}

export default function RideApp() {
  const host = useRef<HTMLDivElement>(null), engine = useRef<RideEngine | null>(null);
  const pinA = useRef<HTMLDivElement>(null), pinB = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const [st, setSt] = useState<RideState | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [riding, setRiding] = useState(false), [paused, setPaused] = useState(false), [pace, setPace] = useState(1);
  const [start, setStart] = useState<Place | null>(() => hashPlace('s') ?? NYHAVN), [end, setEnd] = useState<Place | null>(() => hashPlace('e') ?? LAKES);
  const [note, setNote] = useState<string | null>(null);

  // ---- wind: live, hour by hour
  const { data, error } = useCurrentWind(55.6761, 12.5683);
  const [hour, setHour] = useState(0);
  const steps = data?.forecast ?? [];
  const step = steps[Math.min(hour, steps.length - 1)];
  const example = !data && !!error;
  const cond = step?.conditions ?? data?.conditions;
  const [asked, ask] = useState<Wind | null>(null); useEffect(() => { (window as unknown as { __replan: unknown }).__replan = ask; }, []); // the film script plans the same ride in another wind
  const wind = asked ?? step?.wind ?? data?.wind ?? (example ? EXAMPLE : null);

  // ---- the light: this hour's sun or moon, this hour's weather
  const stepTime = hour > 0 ? step?.time : undefined;
  const sky = useMemo(() => {
    const code = cond?.symbolCode ?? '', at = stepTime ? new Date(stepTime) : new Date();
    const guess = /clearsky/.test(code) ? 0.05 : /fair/.test(code) ? 0.25 : /partly/.test(code) ? 0.5 : code ? 0.95 : 0.6;
    return { at, cloud: cond?.cloudPct !== undefined ? cond.cloudPct / 100 : guess, precipMm: cond?.precipMm ?? 0, tempC: cond?.tempC ?? 8, humidity: cond?.humidityPct ?? 75, fog: /fog/.test(code), snow: /snow/.test(code) };
  }, [cond, stepTime]);
  const dark = useMemo(() => lightAt(sky).isDark, [sky]);

  // ---- 3D view
  useEffect(() => {
    if (!host.current) return;
    let e: RideEngine;
    const cores = navigator.hardwareConcurrency || 4, phone = Math.min(innerWidth, innerHeight) < 600;
    try { e = new RideEngine(host.current, { quality: phone || cores < 6 ? 'low' : 'high', reducedMotion }); }
    catch { queueMicrotask(() => setFailed('This browser cannot draw the 3D city. The map works everywhere.')); return; }
    engine.current = e; e.onState = setSt; e.cruiseMs = specFor(DEFAULT_BIKE).baseSpeedMs;
    (window as unknown as { __ride: RideEngine }).__ride = e;
    return () => { e.dispose(); engine.current = null; };
  }, [reducedMotion]);
  useEffect(() => { engine.current?.setWeather(sky); }, [sky, reducedMotion]);
  useEffect(() => { applyLookToDocument(dark ? LOOKS.night : LOOKS.morning); }, [dark]);
  useEffect(() => { if (wind) engine.current?.setWind(wind); }, [wind, reducedMotion]);

  // ---- routes, from the app's own planner
  const worker = useRef<Worker | null>(null), req = useRef(0);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [planner, setPlanner] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [routes, setRoutes] = useState<{ options: RouteOption[]; wind: Wind } | null>(null), [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const w = new Worker(new URL('../routing/routingWorker.ts', import.meta.url), { type: 'module' }); worker.current = w;
    w.onmessage = (e: MessageEvent<OutMsg>) => { if (e.data.type === 'ready') setPlanner('ready'); };
    void (async () => {
      try {
        const roads = await (await fetch(dataUrl('cph-roads.json'))).json() as FeatureCollection;
        const canyon = await fetch(dataUrl('canyon-by-way.json')).then((r) => r.json() as Promise<CanyonByWay>).catch(() => undefined);
        if (!live) return;
        setNames(new Map(roads.features.filter((f) => f.properties?.name).map((f) => [String(f.properties!.id), f.properties!.name as string])));
        w.postMessage({ type: 'init', roads, canyon });
      } catch { if (live) setPlanner('failed'); }
    })();
    return () => { live = false; w.terminate(); };
  }, []);
  useEffect(() => {
    const w = worker.current; if (planner !== 'ready' || !w || !start || !end || !wind || riding) return;
    const id = ++req.current;
    const on = (e: MessageEvent<OutMsg>) => { if (e.data.type === 'routes' && e.data.reqId === id) { setRoutes({ options: e.data.options, wind }); w.removeEventListener('message', on); } };
    w.addEventListener('message', on);
    const t = setTimeout(() => w.postMessage({ type: 'plan', reqId: id, start, end, wind, params: paramsFor(DEFAULT_BIKE) }), 120);
    return () => { clearTimeout(t); w.removeEventListener('message', on); };
  }, [planner, start, end, wind, riding]);

  const ranked = useMemo(() => (routes ? rankRoutes(routes.options, 'recommended').sorted.slice(0, 3) : []), [routes]);
  const pick = ranked.find((r) => r.id === chosen) ?? ranked[0] ?? null;
  const tracks = useMemo(() => new Map(ranked.map((r) => [r.id, smoothTrack(buildTrack(r, routes!.wind, (w) => names.get(w) ?? ''))])), [ranked, routes, names]);
  const track = pick ? tracks.get(pick.id) ?? null : null;
  useEffect(() => {
    const all = routes ? rankRoutes(routes.options, 'recommended').sorted : [];
    (window as unknown as { __plan: unknown }).__plan = { options: all, tracks: all.map((r) => smoothTrack(buildTrack(r, routes!.wind, (w) => names.get(w) ?? ''))), wind: routes?.wind, track: (r: RouteOption, w: Wind) => smoothTrack(buildTrack(r, w, (q) => names.get(q) ?? '')) };
  }, [routes, names]); // read by the film script
  const framed = useRef('');
  useEffect(() => {
    const e = engine.current; if (!e || riding) return;
    e.setRoute(track);
    const k = track && start && end ? `${start.lat},${start.lon},${end.lat},${end.lon}` : '';
    if (track && k !== framed.current) { e.frameRoute(framed.current === ''); framed.current = k; }
  }, [track, start, end, riding]);
  useEffect(() => {
    const l = []; if (start && pinA.current) l.push({ ...start, el: pinA.current }); if (end && pinB.current) l.push({ ...end, el: pinB.current }); engine.current?.setPins(l);
  }, [start, end, reducedMotion]);

  const place = (set: (p: Place | null) => void) => (p: Place) => { if (inArea(p)) { setNote(null); setChosen(null); set(p); } else setNote(`${p.label.split(',')[0]} is outside the 3D area, which covers central Copenhagen.`); };
  const [gps, setGps] = useState(false);
  const here = () => {
    setGps(true);
    navigator.geolocation?.getCurrentPosition(async (g) => { const q = { lat: g.coords.latitude, lon: g.coords.longitude }; setGps(false); place(setStart)({ ...q, label: (await reverseGeocode(q.lat, q.lon)) ?? 'My location' }); }, () => { setGps(false); setNote('Your location is not available.'); }, { timeout: 8000 });
  };

  // Panels cover part of the view; the engine centres its subject in the rest.
  useEffect(() => {
    const set = () => { const small = innerWidth <= 820; engine.current?.setInsets(riding ? { left: 0, bottom: small ? 170 : 50 } : small ? { left: 0, bottom: 330 } : { left: 330, bottom: 0 }); };
    set(); addEventListener('resize', set); return () => removeEventListener('resize', set);
  }, [riding, reducedMotion]);

  // ---- riding
  const ride = useCallback(() => { const e = engine.current; if (!e || !track) return; e.paused = false; setPaused(false); setRiding(true); e.setMode('ride'); }, [track]);
  const stop = useCallback(() => { setRiding(false); engine.current?.setMode('overview'); }, []);
  const pause = useCallback(() => setPaused((p) => { if (engine.current) engine.current.paused = !p; return !p; }), []);
  useEffect(() => { if (engine.current) engine.current.pace = pace; }, [pace]);
  useEffect(() => {
    if (!riding) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') stop(); if (e.key === ' ') { e.preventDefault(); pause(); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [riding, stop, pause]);

  const next = riding && track && st ? nextManeuver(track, st.distM) : null;
  const then = next && track ? track.maneuvers[track.maneuvers.indexOf(next.m)] : null;
  const imp = st ? routeImpact(st.headwindMs) : null, impColor = imp ? palette(dark).route[ROUTE_IMPACTS.indexOf(imp)] : '#fff';
  const nowStreet = track && st ? track.street[Math.max(0, track.s.findIndex((q) => q > st.distM) - 1)] : '';
  const grade = st ? equivalentGrade(5, st.headwindMs) * 100 : 0;

  if (failed) return <main className="ride-fail"><p>{failed}</p><a href="/">Open the map</a></main>;
  return (
    <main className={`ride ${dark ? 'dark' : ''}`}>
      <div ref={host} className="stage" />
      <div className="pins" aria-hidden><div ref={pinA} className="pin a">{start?.label.split(',')[0]}</div><div ref={pinB} className="pin b">{end?.label.split(',')[0]}</div></div>

      <header className="top">
        <section className="panel wind" aria-label="Wind now">
          {wind ? <>
            <svg viewBox="-20 -20 40 40" width="44" height="44" aria-hidden><circle r="18" className="ring" /><g transform={`rotate(${wind.directionDeg + 180})`}><path d="M0 11V-8M-5.5-3.5L0-11l5.5 7.5" className="needle" /></g></svg>
            <div><strong>{wind.speedMs.toFixed(1)} m/s</strong> <span>from {compass(wind.directionDeg)}{wind.gustMs ? <i>, gusts {wind.gustMs.toFixed(0)}</i> : null}{cond?.tempC !== undefined ? <>, {Math.round(cond.tempC)}°</> : null}</span>
              <label className="hours"><input type="range" min={0} max={Math.max(0, steps.length - 1)} value={hour} disabled={steps.length < 2 || riding} onChange={(e) => setHour(+e.target.value)} aria-label="Forecast hour" />
                <span>{example ? 'Example wind, live forecast unreachable' : hour === 0 ? 'Now' : new Date(step.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Copenhagen' })}</span></label></div>
          </> : <span>Reading the wind</span>}
        </section>
        {next && then && !st?.arrived && (
          <section className="panel turn" aria-live="polite">
            <TurnIcon kind={next.m.kind} />
            <div><strong>{next.m.kind === 'arrive' ? `Arrive in ${roundM(next.inM)}` : `${TURN_TEXT[next.m.kind]} in ${roundM(next.inM)}`}</strong>
              <span>{next.m.kind === 'arrive' ? end?.label.split(',')[0] : next.m.street || 'Unnamed path'}</span>
              {next.m.kind !== 'arrive' && <em>Then: {windPhrase(then.headwindMs, then.lengthM).toLowerCase()}</em>}</div>
          </section>
        )}
        {st?.arrived && riding && <section className="panel turn"><TurnIcon kind="arrive" /><div><strong>You are there</strong><span>{end?.label.split(',')[0]}</span></div></section>}
        <nav className="panel tools">
          <a href="/" aria-label="Back to the map"><Icon name="compass" size={18} /><span>Map</span></a>
        </nav>
      </header>

      {!riding && (
        <section className="panel plan" aria-label="Plan a ride">
          <LocationSearch kind="start" placeholder="From" value={start?.label ?? null} onPick={place(setStart)} onClear={() => setStart(null)} onGps={here} gpsLoading={gps} />
          <LocationSearch kind="end" placeholder="To" value={end?.label ?? null} onPick={place(setEnd)} onClear={() => setEnd(null)} />
          {note && <p className="note" role="status">{note}</p>}
          {planner === 'failed' && <p className="note">The street network did not load. Reload to plan a ride.</p>}
          {ranked.map((r, i) => {
            const m = r.metrics, d = Math.round(m.windDeltaS), t = tracks.get(r.id)!;
            return (
              <button key={r.id} className={`option ${pick === r ? 'on' : ''}`} onClick={() => setChosen(r.id)} aria-pressed={pick === r}>
                <b>{mins(m.timeS)} min</b><span>{roundM(m.distanceM)}{i === 0 ? ', best today' : ''}</span>
                <em className={d > 0 ? 'bad' : 'good'}>{Math.abs(d) < 5 ? 'wind costs nothing' : d > 0 ? `wind costs ${d} s` : `wind saves ${-d} s`}</em>
                <WindStrip track={t} dark={dark} />
              </button>
            );
          })}
          {start && end && routes && !ranked.length && <p className="note">No route between these two places.</p>}
          <button className="go" disabled={!track} onClick={ride}>{track ? 'Ride it' : planner === 'loading' ? 'Loading the streets' : 'Pick two places'}</button>
        </section>
      )}

      {riding && track && st && (<>
        <section className="panel dash" aria-label="Ride">
          <WindAround relDeg={st.airDeg} ms={st.streetWindMs} color={Math.abs(st.headwindMs) > 0.5 && imp?.key !== 'neutral' ? impColor : 'var(--c-text)'} />
          <div className="read"><strong>{(st.speedMs * 3.6).toFixed(0)}<small> km/h</small></strong><span>{nowStreet || 'Unnamed path'}</span></div>
          <div className="read"><strong className={st.headwindMs > 0.5 ? 'bad' : st.headwindMs < -0.5 ? 'good' : ''}>{Math.abs(st.headwindMs).toFixed(1)}<small> m/s</small></strong><span>{st.headwindMs > 0.5 ? 'against you' : st.headwindMs < -0.5 ? 'behind you' : 'along the street'}</span></div>
          <div className="read wide"><strong>{Math.abs(grade).toFixed(1)}<small> %</small></strong><span>{grade >= 0.05 ? 'like riding uphill' : grade <= -0.05 ? 'like riding downhill' : 'flat'}</span></div>
          <div className="prog"><WindStrip track={track} dark={dark} at={st.distM} /><input type="range" min={0} max={Math.round(track.lengthM)} value={Math.round(st.distM)} onChange={(e) => engine.current?.seek(+e.target.value)} aria-label="Place along the ride" aria-valuetext={`${roundM(st.distM)} of ${roundM(track.lengthM)}`} /></div>
        </section>
        <section className="panel ctl" aria-label="Ride controls">
            <button onClick={pause} aria-label={paused ? 'Continue' : 'Pause'}>{paused ? '▶' : '❚❚'}</button>
            <button onClick={() => setPace(pace === 1 ? 2 : pace === 2 ? 4 : 1)} aria-label="Playback speed">{pace}×</button>
            <button onClick={stop}>End</button>
        </section></>
      )}

      {!riding && <aside className="panel key" aria-label="Arrow colours">
        <div className="bands">{WIND_BANDS.map((b, i) => <i key={b.key} style={{ background: palette(dark).bands[i] }} title={`${b.label}. ${b.blurb}`} />)}</div>
        <div className="ends"><span>Sheltered street</span><span>Wind funnelled</span></div>
        <div className="bands">{palette(dark).route.map((c, i) => <i key={c} style={{ background: c }} title={ROUTE_IMPACTS[i].label} />)}</div>
        <div className="ends"><span>Route: tailwind</span><span>Headwind</span></div>
      </aside>}
      {st && st.ready < 1 && <div className="load" style={{ transform: `scaleX(${st.ready})` }} />}
      <footer className="credit">© OpenStreetMap contributors · Wind: MET Norway · Many building heights are estimates</footer>
    </main>
  );
}
