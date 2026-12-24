// src/app/App.tsx
// The app: say where you are going, see what the wind does to each way there and to each hour of
// the day, then look at the ride or take it with you.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reverseGeocode } from '../api/geocode';
import { BIKE_TYPES, DEFAULT_BIKE, isBikeType, paramsFor, specFor, type BikeType } from '../cyclist/bikeTypes';
import { useCurrentWind } from '../hooks/useCurrentWind';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { Wind } from '../math';
import { AppEngine } from '../ride/appEngine';
import { lightAt } from '../ride/atmosphere';
import type { RideState } from '../ride/engine';
import { toLonLat, toXZ } from '../ride/geo';
import { buildTrack, clockOn, nextManeuver, shareDone, smoothTrack, turnAt, type Track } from '../ride/nav';
import { effectiveSpeed } from '../cyclist/speed';
import { routeMetrics } from '../routing/windRoute';
import { clock, compass, firstLang, metres, NAME, num, skyWord, spell, WORDS, type Lang } from './i18n';
import { Around, Big, Dial, Felt, Field, Hours, I, Logo, Strip, Turn } from './parts';
import { host as shell } from '../host';
import { covered, isSpot, isTrips, keep, readHash, recall, remember, short, TRY, writeHash, type Spot, type Trip } from './places';
import type { PlanIn, PlanOut } from './planWorker';
import { putOn, useFollow } from './useFollow';
import { useScout } from './useScout';
import type { HourTime, Way } from './ways';
import { felt, windWord } from './wind';
import './app.css';

/** Shown only when the live forecast cannot be reached, and labelled as an example. */
const EXAMPLE: Wind = { speedMs: 6, directionDeg: 225, gustMs: 10 };
const isLang = (v: unknown) => v === 'da' || v === 'en';
const isBool = (v: unknown) => typeof v === 'boolean';
const phoneNow = () => matchMedia('(max-width: 760px)').matches;

/** A way as a line to ride, under one wind. */
const lineOf = (r: Way, wind: Wind) => { const names = new Map(r.path.edges.map((e, i) => [String(e.wayId), r.streets[i]])); return smoothTrack(buildTrack(r, wind, (id) => names.get(id) ?? '')); };

export default function App() {
  const host = useRef<HTMLDivElement>(null), engine = useRef<AppEngine | null>(null), pinA = useRef<HTMLDivElement>(null), pinB = useRef<HTMLDivElement>(null), pinC = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null), sheet = useRef<HTMLElement>(null);
  const still = useReducedMotion(), [finest, setFinest] = useState(() => recall<boolean>('best', isBool, false)), made = `${still} ${finest}`, framed = useRef(''); // `made`: which engine this is, for what has to be told to a new one
  const [lang, setLang] = useState<Lang>(() => firstLang(recall<string | null>('lang', isLang, null), navigator.languages ?? [navigator.language])), w = WORDS[lang];
  const [phone, setPhone] = useState(phoneNow), [failed, setFailed] = useState(false), [ready, setReady] = useState(0), [st, setSt] = useState<RideState | null>(null);
  const [first] = useState(() => readHash(location.hash)), [start, setStart] = useState<Spot | null>(first.start ?? null), [end, setEnd] = useState<Spot | null>(first.end ?? null), [play, setPlay] = useState(first.play);
  const [home, setHome] = useState(() => recall<Spot | null>('home', isSpot, null)), [work, setWork] = useState(() => recall<Spot | null>('work', isSpot, null)), [bike, setBike] = useState<BikeType>(() => recall<BikeType>('bike', isBikeType, DEFAULT_BIKE));
  const [tap, setTap] = useState<Spot | null>(null), [note, setNote] = useState<string | null>(null), [about, setAbout] = useState(false), [tech, setTech] = useState<AppEngine['thisPhone'] | null>(null), [openField, setOpenField] = useState<'from' | 'to' | null>(null), [editing, setEditing] = useState(false);
  const [riding, setRiding] = useState<null | 'preview' | 'live'>(null), [paused, setPaused] = useState(false), [pace, setPace] = useState(2);

  useEffect(() => { document.documentElement.lang = lang; document.title = `${NAME} · ${w.tagline}`; keep('lang', lang); }, [lang, w]);
  useEffect(() => { const m = matchMedia('(max-width: 760px)'), f = () => setPhone(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 5200); return () => clearTimeout(t); }, [note]);

  // ---- the wind, hour by hour
  const { data, error } = useCurrentWind(55.6761, 12.5683), [hour, setHour] = useState(0), steps = useMemo(() => data?.forecast ?? [], [data]), k = Math.min(hour, Math.max(0, steps.length - 1)), step = steps[k], example = !data && !!error;
  const wind = step?.wind ?? data?.wind ?? (example ? EXAMPLE : null), cond = step?.conditions ?? data?.conditions, leave = k > 0 && step ? new Date(step.time) : null, stepTime = k > 0 ? step?.time : undefined;
  const sky = useMemo(() => {
    const code = cond?.symbolCode ?? '', at = stepTime ? new Date(stepTime) : new Date(), guess = /clearsky/.test(code) ? 0.05 : /fair/.test(code) ? 0.25 : /partly/.test(code) ? 0.5 : code ? 0.95 : 0.5;
    return { at, cloud: cond?.cloudPct !== undefined ? cond.cloudPct / 100 : guess, precipMm: cond?.precipMm ?? 0, tempC: cond?.tempC ?? 8, humidity: cond?.humidityPct ?? 75, fog: /fog/.test(code), snow: /snow/.test(code) };
  }, [cond, stepTime]);
  const dark = useMemo(() => lightAt(sky).isDark, [sky]);

  // ---- the city
  useEffect(() => {
    if (!host.current) return; let e: AppEngine; const cores = navigator.hardwareConcurrency || 4, small = Math.min(innerWidth, innerHeight) < 600;
    try { e = new AppEngine(host.current, { quality: finest ? 'best' : small || cores < 6 ? 'low' : 'high', reducedMotion: still }); } catch (err) { console.warn('3D', err); queueMicrotask(() => setFailed(true)); return; }
    framed.current = ''; engine.current = e; e.onState = setSt; e.onReady = setReady; (window as unknown as { __ride: AppEngine }).__ride = e;
    return () => { e.dispose(); engine.current = null; };
  }, [still, finest]);
  useEffect(() => { engine.current?.setWeather(sky); }, [sky, made]);
  useEffect(() => { if (wind) engine.current?.setWind(wind); }, [wind, made]);
  useEffect(() => { if (engine.current) engine.current.cruiseMs = specFor(bike).baseSpeedMs; keep('bike', bike); }, [bike, made]);

  // ---- the ways there
  const worker = useRef<Worker | null>(null), asked = useRef(0), [streets, setStreets] = useState<'loading' | 'ready' | 'failed'>('loading'), [round, setRound] = useState(0);
  const [found, setFound] = useState<{ id: number; ways: Way[]; wind: Wind; key: string } | null>(null), [hours, setHours] = useState<{ key: string; h: HourTime[] } | null>(null), [picked, setPicked] = useState<string | null>(null);
  const tripKey = start && end ? `${start.lat},${start.lon},${end.lat},${end.lon},${bike}` : '';
  /** The way somebody is riding for real. It stays theirs: a new forecast changes its wind, never its streets. */
  const [taken, setTaken] = useState<{ key: string; way: Way; known: number | null } | null>(null), live = riding === 'live', params = useMemo(() => paramsFor(bike), [bike]), settled = live && (taken?.key === tripKey || found?.key === tripKey);
  useEffect(() => { const q = new Worker(new URL('./planWorker.ts', import.meta.url), { type: 'module' }); worker.current = q; return () => { q.terminate(); worker.current = null; }; }, [round]);
  useEffect(() => {
    const q = worker.current; if (!q) return; const id = ++asked.current; let live = true;
    q.onmessage = (e: MessageEvent<PlanOut>) => { const m = e.data; if (m.type === 'ready' || m.type === 'failed') setStreets(m.type); if (!live) return; if (m.type === 'ways' && m.id === id && wind) setFound({ id, ways: m.ways, wind, key: tripKey }); if (m.type === 'hours' && m.id === id) setHours({ key: tripKey, h: m.hours }); };
    if (!start || !end || !wind || riding === 'preview' || settled) return () => { live = false; };
    const t = setTimeout(() => q.postMessage({ type: 'plan', id, start, end, wind, hours: steps.map((s) => s.wind), params } satisfies PlanIn), 60); return () => { live = false; clearTimeout(t); };
  }, [start, end, wind, params, steps, tripKey, round, riding, settled]);
  const here = found && found.key === tripKey ? found : null, ways = useMemo(() => here?.ways ?? [], [here]);
  const tracks = useMemo(() => ways.map((r) => lineOf(r, here!.wind)), [ways, here]), on = Math.max(0, ways.findIndex((r) => r.via === picked)), shortest = ways.find((r) => r.shortest);
  const mine = live ? (taken && (taken.key === tripKey || !here) ? taken.way : ways[on]) as Way | undefined : undefined, ridden = useMemo(() => (mine && wind ? { ...mine, metrics: routeMetrics(mine.path, wind, params) } : mine), [mine, wind, params]), line = useMemo(() => (mine && wind ? lineOf(mine, wind) : null), [mine, wind]);
  const way = live ? ridden : (ways[on] as Way | undefined), track = live ? line : ((tracks[on] ?? null) as Track | null), pace0 = useMemo(() => (track ? clockOn(track, (h) => effectiveSpeed(h, params)) : null), [track, params]);
  useEffect(() => { const e = engine.current; if (!e || riding) return; e.setRoutes(tracks, on); if (tracks.length && framed.current !== tripKey) { e.frameRoute(framed.current === '' && ready < 1); framed.current = tripKey; } if (!tracks.length && !tripKey) framed.current = ''; }, [tracks, on, tripKey, riding, made]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (here?.ways.length && start && end) { const t = remember(recall<Trip[]>('trips', isTrips, []), { start, end }); keep('trips', t); history.replaceState(null, '', writeHash({ start, end })); } }, [here, start, end]);
  useEffect(() => { if (!start && !end && location.hash) history.replaceState(null, '', location.pathname); }, [start, end]);
  const trips = useMemo(() => (start && end ? [] : recall<Trip[]>('trips', isTrips, [])), [start, end]);

  // ---- places
  const set = useCallback((which: 'from' | 'to', s: Spot) => { if (!covered(s)) { setNote(w.outside); return; } setTap(null); setPicked(null); setEditing(false); (which === 'from' ? setStart : setEnd)(s); const x = toXZ(s.lon, s.lat), other = which === 'from' ? end : start; if (!other) engine.current?.framePlaces([{ x: x[0], z: x[1] }]); }, [w, start, end]);
  const locate = useCallback((then: (s: Spot) => void) => { if (!navigator.geolocation) { setNote(w.gpsNo); return; } navigator.geolocation.getCurrentPosition((g) => { const s = { lat: g.coords.latitude, lon: g.coords.longitude, label: w.here }; if (!covered(s)) setNote(w.outside); else then(s); }, (e) => setNote(e.code === e.PERMISSION_DENIED ? w.gpsNo : `${w.gpsOff}. ${w.gpsOffHint}`), { timeout: 9000, enableHighAccuracy: true }); }, [w]);
  useEffect(() => {
    const e = engine.current; if (!e) return;
    e.taps = { onRoute: (q) => setPicked(ways[q]?.via ?? null), onPick: ({ x, z }) => { setOpenField(null); setEditing(false); const [lon, lat] = toLonLat(x, z), s = { lat, lon, label: `${lat.toFixed(4)}, ${lon.toFixed(4)}` }; if (!covered(s)) return; setTap(s); void reverseGeocode(lat, lon).then((l) => { if (l) setTap((t) => (t && t.lat === lat && t.lon === lon ? { ...t, label: l } : t)); }); } };
  }, [ways, made]);
  useEffect(() => { const l = []; if (start && pinA.current) l.push({ ...start, el: pinA.current, y: 26 }); if (end && pinB.current) l.push({ ...end, el: pinB.current, y: 26 }); if (tap && pinC.current) l.push({ ...tap, el: pinC.current, y: 4 }); engine.current?.setPins(l); }, [start, end, tap, made]);

  // The panels cover part of the picture; the engine centres its subject in the rest.
  useEffect(() => {
    const fit = () => { const e = engine.current; if (!e) return; if (riding) { e.insetTop = phone ? 90 : 0; e.setInsets({ left: 0, bottom: phone ? 150 : 96 }); } else if (phone) { e.insetTop = (panel.current?.offsetHeight ?? 130) + 62; e.setInsets({ left: 0, bottom: (sheet.current?.offsetHeight ?? 0) + (innerHeight > 700 ? 44 : 8) }); } /* room for the name tags above and the hint below */ else { e.insetTop = 40; e.setInsets({ left: 400, bottom: 0 }); } if (!riding && !e.moved && tracks.length) e.frameRoute(); };
    fit(); const o = new ResizeObserver(fit); if (panel.current) o.observe(panel.current); if (sheet.current) o.observe(sheet.current); addEventListener('resize', fit); return () => { o.disconnect(); removeEventListener('resize', fit); };
  }, [phone, riding, made, tracks]);

  // ---- riding
  const follow = useFollow({ on: riding === 'live', track, engine, onLost: (s) => { setPicked(null); setStart({ ...s, label: w.here }); }, onDenied: () => { setNote(w.gpsNo); setRiding(null); engine.current?.setMode('overview'); } });
  const { offer, stay } = useScout({ on: live && follow.state === 'on', worker, engine, path: mine?.path, lineM: track?.lengthM ?? 0, wind, params, known: taken && taken.way === mine ? taken.known : null });
  const other = useMemo(() => (offer && wind ? lineOf(offer.way, wind) : null), [offer, wind]);
  useEffect(() => { if (live && track) engine.current?.changeLine(other ? [track, other] : [track], 0, (t, x, z) => putOn(t, x, z, null).d); }, [live, track, other, made]);
  const openAbout = () => { setTech(engine.current?.thisPhone ?? null); setAbout(true); };
  const begin = useCallback((how: 'preview' | 'live') => { const e = engine.current; if (!e || !track) return; setTap(null); setPaused(false); e.paused = false; e.live = how === 'live' ? { d: 0, v: 0 } : null; e.pace = how === 'live' ? 1 : 2; setPace(2); e.arm(how === 'preview'); if (how === 'live') { setTaken({ key: tripKey, way: ways[on], known: hour > 0 ? 0 : null }); setHour(0); } setRiding(how); const land = (n: number) => { if (how === 'live' || e.streetsReady >= 1 || n > 24) e.setMode('ride'); else setTimeout(() => land(n + 1), 100); }; land(0); }, [track, tripKey, ways, on, hour]);
  const stop = useCallback(() => { const e = engine.current; setRiding(null); if (e) { e.live = null; e.arm(false); e.setMode('overview'); } }, []);
  const hold = useCallback(() => setPaused((p) => { if (engine.current) engine.current.paused = !p; return !p; }), []);
  useEffect(() => { if (engine.current && riding === 'preview') engine.current.pace = pace; }, [pace, riding]);
  useEffect(() => { if (!riding) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') stop(); if (e.key === ' ' && riding === 'preview') { e.preventDefault(); hold(); } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [riding, stop, hold]);

  // A phone's back button undoes one thing at a time; a link that opens the app brings its trip along.
  useEffect(() => {
    shell.back = () => { if (about) setAbout(false); else if (riding) stop(); else if (openField) setOpenField(null); else if (tap) setTap(null); else if (editing) setEditing(false); else if (start || end) { setStart(null); setEnd(null); setPicked(null); } else return false; return true; };
    shell.open = (hash) => { const t = readHash(hash); if (!t.start || !t.end) return; if (riding) stop(); setAbout(false); setTap(null); setPicked(null); setEditing(false); setOpenField(null); setStart(t.start); setEnd(t.end); setPlay(t.play); };
  });
  useEffect(() => { shell.tone(dark); }, [dark]);
  useEffect(() => { if (play && track && ready >= 1 && !riding) { const t = setTimeout(() => { setPlay(false); begin('preview'); }, 1500); return () => clearTimeout(t); } }, [play, track, ready, riding, begin]);

  const share = async () => { if (!start || !end) return; const url = shell.base() + writeHash({ start, end }), text = `${short(start.label)} → ${short(end.label)}`; try { if (shell.share) await shell.share({ title: NAME, text, url }); else if (phone && navigator.share) await navigator.share({ title: NAME, text, url }); else { await navigator.clipboard.writeText(url); setNote(w.copied); } } catch { /* closed */ } };

  if (failed) return <main className="nope"><Logo /><p>{w.no3d}</p>{shell.flatMap && <a href={shell.flatMap}>{w.openMap}</a>}</main>;

  const hs = hours && hours.key === tripKey && hours.h.length === steps.length ? hours.h : null, nowT = way?.metrics.timeS, best = hs && nowT ? hs.slice(0, 14).reduce((b, h, i) => (h.timeS < hs[b].timeS - 1 ? i : b), k) : k, gain = hs && nowT ? nowT - hs[best].timeS : 0;
  const delta = way?.metrics.windDeltaS ?? 0, arrive = way && step ? new Date((leave ?? new Date()).getTime() + way.metrics.timeS * 1000) : null, next = riding && track && st ? nextManeuver(track, st.distM) : null, street = track && st ? track.street[Math.max(0, track.s.findIndex((q) => q > st.distM) - 1)] : '';
  const leftS = way && track && pace0 && st ? way.metrics.timeS * Math.max(0, 1 - shareDone(track, pace0, st.distM)) : 0;
  const partM = offer && track ? (offer.partM / offer.on.distanceM) * track.lengthM : 0, turn = offer && other ? turnAt(other, (offer.partM / offer.way.path.distanceM) * other.lengthM) : null;

  const fields = <div className="fields">
    <Field kind="from" value={start} words={w} onPick={(s) => set('from', s)} onClear={() => setStart(null)} onHere={() => locate((s) => set('from', s))} home={home} work={work} open={openField === 'from'} setOpen={(o) => setOpenField(o ? 'from' : null)} />
    <Field kind="to" value={end} words={w} onPick={(s) => set('to', s)} onClear={() => setEnd(null)} home={home} work={work} open={openField === 'to'} setOpen={(o) => setOpenField(o ? 'to' : null)} />
    {(start || end) && <button type="button" className="swap" aria-label={w.swap} onClick={() => { setStart(end); setEnd(start); setPicked(null); }}><I n="swap" s={18} /></button>}
  </div>;
  const ideas = trips.length ? trips : TRY, idle = !start || !end, brief = phone && !idle && !editing && !openField;
  const suggest = <div className="ideas"><h2>{trips.length ? w.recent : w.tryOne}</h2>{ideas.slice(0, 3).map((t) => <button type="button" key={`${t.start.label}${t.end.label}`} onClick={() => { setPicked(null); setStart(t.start); setEnd(t.end); }}><span>{short(t.start.label)}</span><svg viewBox="0 0 30 12" aria-hidden><path d="M1 6H27M22 1.5l5.5 4.5-5.5 4.5" /></svg><span>{short(t.end.label)}</span></button>)}</div>;
  const plan = <>
    <div className="when"><div><b>{leave ? w.at(clock(leave, lang)) : w.now}</b><span>{!way ? (streets === 'loading' ? w.streetsLoading : w.planning) : Math.abs(delta) < 12 ? w.windEven : delta > 0 ? w.windCosts(spell(delta)) : w.windSaves(spell(delta))}</span></div>{arrive && <div className="arr"><b>{clock(arrive, lang)}</b><span>{w.arrival}</span></div>}</div>
    <Hours steps={steps} hours={hs} at={k} set={setHour} words={w} lang={lang} />
    {gain >= 60 && best !== k && steps[best] ? <button type="button" className="tip" onClick={() => setHour(best)}>{w.better(clock(new Date(steps[best].time), lang), spell(gain))}</button> : null}
    <div className="ways" role="radiogroup" aria-label={w.via}>
      {ways.map((r, i) => { const t = tracks[i], m = r.metrics, tag = [i === 0 && ways.length > 1 ? w.lightest : '', r.shortest && ways.length > 1 ? w.shortest : ''].filter(Boolean).join(', '); return (
        <button type="button" key={r.id + r.via} role="radio" aria-checked={i === on} className={`way ${i === on ? 'on' : ''}`} onClick={() => setPicked(r.via)}>
          <span className="a"><b>{Math.round(m.timeS / 60)} min</b><em>{metres(m.distanceM, lang)}</em><u className={i === 0 ? 'best' : ''}>{tag}</u></span><span className="b"><span>{r.via ? `${w.via} ${r.via}` : ''}</span><span className={Math.abs(m.avgHeadwindMs) < 0.25 ? '' : m.avgHeadwindMs > 0 ? 'red' : 'blue'}>{windWord(m.avgHeadwindMs, w, lang)}</span></span><Strip track={t} />
        </button>); })}
      {!ways.length && streets !== 'failed' && (here ? <p className="msg">{w.noRoute}</p> : [0, 1].map((q) => <div key={q} className="way ghost" />))}
      {streets === 'failed' && <p className="msg">{w.failed} <button type="button" onClick={() => { setStreets('loading'); setRound((q) => q + 1); }}>{w.again}</button></p>}
    </div>
    {way && shortest && way !== shortest && shortest.metrics.timeS - way.metrics.timeS > 45 && way.metrics.distanceM - shortest.metrics.distanceM > 60 && <p className="why">{w.longerFaster(metres(way.metrics.distanceM - shortest.metrics.distanceM, lang), spell(shortest.metrics.timeS - way.metrics.timeS))}</p>}
    <div className="acts"><button type="button" className="go" disabled={!track} onClick={() => begin(phone ? 'live' : 'preview')}>{phone ? w.go : w.preview}</button><button type="button" className="alt" disabled={!track} onClick={() => begin(phone ? 'preview' : 'live')}>{phone ? w.preview : w.goGps}</button><button type="button" className="alt" disabled={!track} onClick={() => void share()}>{w.share}</button></div>
  </>;

  const foot = <div className="foot">
    <aside className="legend" aria-label={w.arrows}><span>{w.back}</span><i className="g" /><span>{w.against}</span></aside>
    <nav className="more"><select aria-label={w.bike} value={bike} onChange={(e) => setBike(e.target.value as BikeType)}>{BIKE_TYPES.map((b) => <option key={b.key} value={b.key}>{w.bikes[b.key]}</option>)}</select><button type="button" onClick={openAbout}>{w.about}</button>{shell.flatMap && <a href={shell.flatMap}>{w.map}</a>}<button type="button" lang={lang === 'da' ? 'en' : 'da'} onClick={() => setLang(lang === 'da' ? 'en' : 'da')}>{w.lang}</button></nav>
  </div>;

  return (
    <main className={`app ${dark ? 'dark' : ''} ${phone ? 'phone' : ''} ${riding ? 'riding' : ''}`}>
      <div ref={host} className="stage" style={{ opacity: ready >= 1 ? 1 : 0 }} />
      {ready < 1 && <div className="hello"><Logo /><div className="bar"><i style={{ transform: `scaleX(${0.08 + ready * 0.92})` }} /></div></div>}
      <div className="pins"><div ref={pinA} className="pin a" hidden={!start}><b>{start && short(start.label)}</b></div><div ref={pinB} className="pin b" hidden={!end}><b>{end && short(end.label)}</b></div>
        <div ref={pinC} className="pin c" hidden={!tap || !!riding}>{tap && <div className="pop"><b>{short(tap.label)}</b><div><button type="button" onClick={() => set('from', tap)}>{w.startHere}</button><button type="button" className="k" onClick={() => set('to', tap)}>{w.goHere}</button></div><div className="sm"><button type="button" onClick={() => { setHome(tap); keep('home', tap); setTap(null); }}><I n="home" s={15} />{w.saveHome}</button><button type="button" onClick={() => { setWork(tap); keep('work', tap); setTap(null); }}><I n="work" s={15} />{w.saveWork}</button></div></div>}</div></div>

      {!riding && <section className="panel side" ref={panel} aria-label={w.where}>
        <header>{brief ? <button type="button" className="brief" onClick={() => setEditing(true)}><span>{short(start.label)}</span><svg viewBox="0 0 30 12" aria-hidden><path d="M1 6H27M22 1.5l5.5 4.5-5.5 4.5" /></svg><span>{short(end.label)}</span></button> : <Logo />}{wind && <button type="button" className="air" onClick={openAbout} aria-label={`${w.windFrom(num(wind.speedMs, 0, lang), compass(wind.directionDeg, w))}. ${w.about}`}><span hidden={brief}>{cond?.tempC !== undefined && `${Math.round(cond.tempC).toString().replace('-', '−')}°, `}{skyWord(cond?.symbolCode, w)}</span><Dial deg={wind.directionDeg + 180 - (st?.upDeg ?? 0)} size={34} /><b>{num(wind.speedMs, 0, lang)}<small> m/s</small></b></button>}</header>
        {!phone && <h1>{w.where}</h1>}{!brief && fields}
        {example && <p className="msg">{w.noWind}</p>}{!phone && (idle ? suggest : plan)}
        {!phone && foot}
      </section>}
      {!riding && phone && <section className="panel sheet" ref={sheet}><small className="credit">{w.credit}</small>{idle ? suggest : plan}</section>}


      {riding && track && st && <>
        <div className="signs"><section className="panel turn" aria-live="polite">{follow.state === 'wait' ? <><I n="gps" s={34} /><div><b>{w.gpsWait}</b></div></> : follow.state === 'blind' ? <><I n="gps" s={34} /><div><b>{w.gpsOff}</b><span>{w.gpsOffHint}</span></div></> : follow.state === 'far' ? <><I n="pin" s={34} /><div><b>{w.farOff}</b></div></> : follow.state === 'lost' ? <><I n="swap" s={34} /><div><b>{w.offRoute}</b></div></> : st.arrived ? <><Turn kind="arrive" /><div><b>{w.there}</b><span>{end && short(end.label)}</span></div></>
          : next && (next.inM > 320 ? <><Turn kind="straight" /><div><b>{w.straightFor(metres(next.inM, lang))}</b><span>{street || w.unnamed}</span></div></> : <><Turn kind={next.m.kind} /><div><b>{w.turn[next.m.kind]} {w.in(metres(next.inM, lang))}</b><span>{next.m.kind === 'arrive' ? end && short(end.label) : next.m.street || w.unnamed}</span></div></>)}</section>
          {offer && turn && partM - st.distM > 0 && <section className="panel offer" role="status"><div><b>{w.saves(spell(offer.gainS))}</b><span>{w.turn[turn.kind]}{turn.street && w.onto(turn.street)} {w.in(metres(partM - st.distM, lang))}</span></div><button type="button" className="yes" onClick={() => setTaken({ key: tripKey, way: offer.way, known: null })}>{w.change}</button><button type="button" onClick={stay}>{w.stay}</button></section>}</div>
        <section className="panel dash"><Around deg={st.airDeg} ms={st.streetWindMs} from={felt(st.headwindMs, st.streetWindMs).from} />
          <Felt head={st.headwindMs} ms={st.streetWindMs} w={w} lang={lang} /><Big v={(st.speedMs * 3.6).toFixed(0)} unit={w.kmh} label={w.speed} /><Big v={clock(new Date((riding === 'preview' ? (leave ?? new Date()).getTime() + way!.metrics.timeS * 1000 : new Date().getTime() + leftS * 1000)), lang)} label={w.arrival} />
          <div className="ctl">{riding === 'preview' && <><button type="button" onClick={hold} aria-label={paused ? w.resume : w.pause}><I n={paused ? 'play' : 'pause'} /></button><button type="button" onClick={() => setPace(pace === 1 ? 2 : pace === 2 ? 4 : pace === 4 ? 8 : 1)} aria-label={w.faster}>{pace}×</button></>}<button type="button" onClick={stop}>{w.end}</button></div><div className="prog"><Strip track={track} at={st.distM} />{riding === 'preview' && <input type="range" min={0} max={Math.round(track.lengthM)} value={Math.round(st.distM)} onChange={(e) => engine.current?.seek(+e.target.value)} aria-label={w.left} aria-valuetext={metres(track.lengthM - st.distM, lang)} />}</div></section>
      </>}

      {about && <div className="veil" onClick={() => setAbout(false)}><section className="panel about" role="dialog" aria-modal="true" aria-label={w.about} onClick={(e) => e.stopPropagation()}><Logo /><p className="tag">{w.tagline}</p>{wind && <p className="lead"><Dial deg={wind.directionDeg + 180} />{w.windFrom(num(wind.speedMs, 1, lang), compass(wind.directionDeg, w))}{wind.gustMs ? `, ${w.gusts(num(wind.gustMs, 0, lang))}` : ''}</p>}{phone && <div className="opts"><label>{w.bike}<select value={bike} onChange={(e) => setBike(e.target.value as BikeType)}>{BIKE_TYPES.map((b) => <option key={b.key} value={b.key}>{w.bikes[b.key]}</option>)}</select></label><button type="button" onClick={() => setLang(lang === 'da' ? 'en' : 'da')}>{w.lang}</button></div>}<div className="opts"><label>{w.picture}<select value={finest ? 'best' : 'auto'} onChange={(e) => { const b = e.target.value === 'best'; setFinest(b); keep('best', b); setTech(null); }}><option value="auto">{w.pictureAuto}</option><option value="best">{w.pictureBest}</option></select></label></div>{finest && <p className="hint">{w.pictureHint}</p>}{tech && <p className="tech">{w.thisPhone}: {[w.opened(num(tech.openS, 1, lang)), tech.fps ? w.perS(tech.fps) : '', w.level(tech.step, tech.of), tech.chip.replace(/^ANGLE \(|, OpenGL.*$/g, ''), `${innerWidth} × ${innerHeight} @ ${num(devicePixelRatio, 1, lang)}`].filter(Boolean).join(', ')}</p>}{w.aboutText.map((t) => <p key={t}>{t}</p>)}<div className="row"><button type="button" className="go" autoFocus onClick={() => setAbout(false)}>{w.close}</button>{shell.flatMap && <a href={shell.flatMap}>{w.openMap}</a>}</div></section></div>}
      {note && <div className="toast" role="status">{note}</div>}
      <footer>{w.credit}</footer>
    </main>
  );
}
