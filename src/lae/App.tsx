// src/lae/App.tsx
// Læ, one screen: the city now with its pavements coloured by how warm they feel, the best three within
// five minutes' walk, and the rest of the day on a slider. A trial: nothing on it has been measured in a street.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reverseGeocode } from '../api/geocode';
import { toLonLat, toXZ } from '../ride/geo';
import { seasonOf } from '../ride/trees';
import { Horizon } from './Horizon';
import { momentAt, QUARTER, type Moment } from './hours';
import { LaeEngine } from './LaeEngine';
import type { FeltNow, LaeIn, LaeOut, Places } from './laeWorker';
import type { Felt, Nearby, Pick } from './model';
import { rampCss } from './ramp';
import { daylight, sunPath } from './spots';
import { useDay } from './useDay';
import { clock, eighth, num, WORDS, type Lang, type Words } from './words';
import './lae.css';

const NORREPORT = { lat: 55.68325, lon: 12.57145 };
/** Forecast cloud that hides the sun, 0..1. */
const COVERED = 0.85;
/** Metres from the nearest street the map knows; further off and "near" would be a guess. */
const TOO_FAR = 150;
type From = { lat: number; lon: number; mine: boolean };
type Gps = 'idle' | 'finding' | 'denied';

const narrow = () => matchMedia('(max-width: 760px)').matches;
const savedLang = (): Lang => { try { const l = localStorage.getItem('lae.lang'); if (l === 'da' || l === 'en') return l; } catch { /* not kept here */ } return (navigator.language || '').startsWith('da') ? 'da' : 'en'; };
const share = (v: number, l: Lang) => `${v > 0 && v < 0.01 ? '<1' : num(v * 100, 0, l)} %`;
/** A range, because the wind of a single street is not known well: 17–20°, or −2 to 1°. */
const degrees = (f: Felt, w: Words, l: Lang) => { const a = num(f.lo, 0, l), b = num(f.hi, 0, l); return a === b ? `${a}°` : `${a}${f.lo < 0 ? ` ${w.to} ` : '–'}${b}°`; };

export default function App() {
  const host = useRef<HTMLDivElement>(null), engine = useRef<LaeEngine | null>(null), worker = useRef<Worker | null>(null), panel = useRef<HTMLElement>(null), pins = useRef<HTMLDivElement>(null);
  const [lang, setLang] = useState<Lang>(savedLang), w = WORDS[lang], [phone, setPhone] = useState(narrow), [failed, setFailed] = useState(false), [ready, setReady] = useState(0), [made, setMade] = useState(0);
  useEffect(() => { document.documentElement.lang = lang; document.title = w.title; try { localStorage.setItem('lae.lang', lang); } catch { /* not kept here */ } }, [lang, w]);
  useEffect(() => { const m = matchMedia('(max-width: 760px)'), f = () => setPhone(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);

  // ---- the day and its weather
  const { may, flip, lost, span, times, k, at, moment, steps, choose } = useDay();

  // ---- the city, made anew for the example day because its trees are in leaf
  useEffect(() => {
    if (!host.current) return; let e: LaeEngine; const small = Math.min(innerWidth, innerHeight) < 600, cores = navigator.hardwareConcurrency || 4;
    LaeEngine.season = may ? 'leaf' : null;
    try { e = new LaeEngine(host.current, { quality: small || cores < 6 ? 'low' : 'high' }); } catch (err) { console.warn('3D', err); queueMicrotask(() => setFailed(true)); return; }
    engine.current = e; e.onReady = setReady; (window as unknown as { __ride: LaeEngine }).__ride = e; queueMicrotask(() => setMade((n) => n + 1)); return () => { e.dispose(); engine.current = null; };
  }, [may]);
  const [felt, setFelt] = useState<FeltNow | null>(null), [places, setPlaces] = useState<Places | null>(null), [near, setNear] = useState<{ key: string; r: Nearby } | null>(null), [broken, setBroken] = useState(false), [from, setFrom] = useState<From | null>(null), [gps, setGps] = useState<Gps>('idle'), [open, setOpen] = useState(0);
  const leaf = at ? seasonOf(new Date(at).getMonth(), new Date(at).getDate()) !== 'bare' : null, asked = useRef(0), key = from ? `${from.lat},${from.lon}` : '';
  useEffect(() => {
    if (leaf === null) return; const q = new Worker(new URL('./laeWorker.ts', import.meta.url), { type: 'module' }); worker.current = q;
    q.onmessage = (e: MessageEvent<LaeOut>) => { const m = e.data; if (m.type === 'ready') setPlaces(m.places); if (m.type === 'failed') { console.warn('pavements', m.why); setBroken(true); } if (m.type === 'felt' && m.id === asked.current) setFelt(m); };
    q.postMessage({ type: 'load', leaf } satisfies LaeIn); return () => { q.terminate(); worker.current = null; setPlaces(null); };
  }, [leaf]);
  useEffect(() => { if (places) engine.current?.setPlaces(places); }, [places, made]);
  useEffect(() => { if (felt) engine.current?.setFelt(felt); }, [felt, places, made]);
  useEffect(() => { if (moment && places) worker.current?.postMessage({ type: 'felt', id: ++asked.current, m: moment } satisfies LaeIn); }, [moment, places]);
  useEffect(() => { // the sky takes longer than the colours, so it waits until the slider rests
    if (!moment) return; const t = setTimeout(() => { const e = engine.current, s = moment.symbol; if (!e) return; e.setWind(moment.wind); e.setWeather({ at: new Date(moment.at), cloud: moment.air.cloud, precipMm: moment.precipMm, tempC: moment.air.tempC, humidity: moment.air.humidityPct, fog: /fog/.test(s), snow: /snow/.test(s) }); }, 130); return () => clearTimeout(t);
  }, [moment, made]);

  // ---- the best near someone
  useEffect(() => {
    const q = worker.current; if (!q || !from || !moment || !places) return;
    const on = (e: MessageEvent<LaeOut>) => { if (e.data.type === 'near' && e.data.id === moment.at) setNear({ key, r: e.data.r }); }; q.addEventListener('message', on);
    const ms = [0, 1, 2, 3, 4].map((n) => momentAt(steps, moment.at + n * QUARTER)).filter((m): m is Moment => !!m), t = setTimeout(() => q.postMessage({ type: 'near', id: moment.at, lat: from.lat, lon: from.lon, ms, dayEnd: daylight(moment.at).set } satisfies LaeIn), 60);
    return () => { clearTimeout(t); q.removeEventListener('message', on); };
  }, [from, moment, places, steps, key]);
  const r = near && near.key === key ? near.r : null, outside = !!r && (r.gap > TOO_FAR || !r.picks.length), picks = useMemo(() => (r && !outside ? r.picks : []), [r, outside]), framed = useRef('');
  const numbers = useHouseNumbers(picks);
  const three = picks.map((p) => p.i).join();
  useEffect(() => { // a new start is framed at once; another hour can bring other spots, and those wait until the slider rests
    if (!picks.length || !from) return; const all = [xz(from), ...picks]; if (framed.current !== key) { framed.current = key; engine.current?.framePlaces(all); return; }
    const t = setTimeout(() => engine.current?.keep(all), 600); return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `three` stands for the picks: the same spots at another hour must not move the view
  }, [three, key]);
  const begin = useCallback((f: From) => { setGps('idle'); setOpen(0); setFrom(f); }, []);
  const locate = () => { if (!navigator.geolocation) { setGps('denied'); return; } setGps('finding'); navigator.geolocation.getCurrentPosition((g) => begin({ lat: g.coords.latitude, lon: g.coords.longitude, mine: true }), () => setGps('denied'), { timeout: 9000, enableHighAccuracy: true, maximumAge: 60_000 }); };
  useEffect(() => { const e = engine.current; if (e) e.taps = { onRoute: () => {}, onPick: ({ x, z }) => { const [lon, lat] = toLonLat(x, z); begin({ lat, lon, mine: false }); } }; }, [begin, made]);
  useEffect(() => { // the three numbered flags first, then where the walk starts
    const el = [...(pins.current?.children ?? [])] as HTMLElement[], l = picks.map((p, i) => ({ lat: p.lat, lon: p.lon, el: el[i], y: 3 })); if (from && el[3]) l.push({ lat: from.lat, lon: from.lon, el: el[3], y: 1 }); engine.current?.setPins(l);
  }, [picks, from, made]);
  const show = (i: number) => { setOpen(i); const p = picks[i]; if (p) engine.current?.visit(p.x, p.z); };

  // The panels cover part of the picture; the engine centres its subject in the rest.
  useEffect(() => {
    const e = engine.current, el = panel.current; if (!e || !el) return; let first = true;
    const fit = () => { e.insetTop = 0; e.setInsets(phone ? { left: 0, bottom: el.offsetHeight } : { left: el.offsetWidth, bottom: 88 }); if (first) { first = false; e.home(phone ? 780 : 1500); } };
    fit(); const o = new ResizeObserver(fit); o.observe(el); addEventListener('resize', fit); return () => { o.disconnect(); removeEventListener('resize', fit); };
  }, [phone, made]);

  const path = useMemo(() => { if (!at) return []; const d = daylight(at); return sunPath(d.rise, d.set); }, [at]);
  const grey = !!moment && moment.air.cloud >= COVERED, ordinary = picks.length ? r!.typical : null;
  const winter = !may && at > 0 && [9, 10, 11, 0, 1].includes(new Date(at).getMonth());

  const nearMe = <button type="button" className={picks.length ? 'near small' : 'near'} onClick={locate} disabled={gps === 'finding' || !places}>{gps === 'finding' ? `${w.finding} …` : w.near}</button>;
  const timeBar = (
    <section className="when" aria-label={w.time}>
      <div className="hour"><b>{at ? clock(at, lang) : '--:--'}</b><span>{!span ? '' : may ? w.example : span.tomorrow ? w.tomorrow : span.now && k === 0 ? w.now : w.today}</span></div>
      <div className="drag"><input type="range" min={0} max={Math.max(1, times.length - 1)} value={k} disabled={times.length < 2} onChange={(e) => choose(+e.target.value)} aria-label={w.time} aria-valuetext={at ? clock(at, lang) : ''} />
        <div className="ends"><span>{times.length ? clock(times[0], lang) : ''}</span><span>{moment ? airLine(moment, w, lang) : ''}</span><span>{times.length ? clock(times[times.length - 1], lang) : ''}</span></div></div>
      <div className="scale"><i style={{ background: rampCss }} /><div>{felt ? <><span>{num(felt.lo, 0, lang)}°</span><em>{w.open}</em><span>{num(felt.hi, 0, lang)}°</span></> : <em>{w.open}</em>}</div></div>
    </section>
  );

  return (
    <div className={phone ? 'lae phone' : 'lae'}>
      <div ref={host} className="city" style={{ opacity: ready >= 1 ? 1 : 0 }} />
      {ready < 1 && !failed && <div className="wait"><span>{w.loading}</span><div><i style={{ transform: `scaleX(${ready})` }} /></div></div>}
      {failed && <div className="wait"><span>{w.failed}</span></div>}
      <div ref={pins} className="pins" hidden={ready < 1}>
        {[0, 1, 2].map((i) => <div key={i} className={i === open ? 'pin on' : 'pin'} hidden={!picks[i]}><button type="button" onClick={() => show(i)} aria-label={`${i + 1}. ${picks[i]?.street ?? ''}`}>{i + 1}</button></div>)}
        <div className="pin me" hidden={!from}><b>{from?.mine ? w.you : w.start}</b></div>
      </div>
      {!phone && timeBar}
      <p className="credit">{w.credit}</p>

      <main ref={panel} className="panel"><div className="roll">
        {phone && timeBar}
        <header><h1 className="mark" title={w.gloss}>{w.name}</h1>{phone && picks.length > 0 && nearMe}<button type="button" className="tongue" lang={lang === 'en' ? 'da' : 'en'} onClick={() => setLang(lang === 'en' ? 'da' : 'en')}>{lang === 'en' ? 'Dansk' : 'English'}</button></header>
        {(may || lost) && <div className="banner" role="status"><p>{may ? w.exampleOn : w.noForecast}</p>{may && <button type="button" onClick={() => flip(false)}>{w.back}</button>}</div>}
        {broken && <p className="say" role="alert">{w.dataFailed}</p>}

        {!picks.length && <><h2>{w.ask}</h2>{!(gps === 'denied' || outside) && <p className="lead">{w.lead}</p>}</>}
        {(gps === 'denied' || outside) && <div className="say" role="alert"><p>{outside ? w.outside : w.denied}</p><button type="button" onClick={() => begin({ ...NORREPORT, mine: false })}>{w.fromNorreport}</button></div>}
        {!(phone && picks.length) && nearMe}
        {!picks.length && <p className="or">{w.orTap}</p>}

        {picks.length > 0 && <>
          <div className="sum"><h2>{w.within(r!.of, span?.now && k === 0 ? '' : clock(at, lang), clock(at + 4 * QUARTER, lang))}</h2>{ordinary && <p>{w.typical(degrees(ordinary, w, lang))}</p>}{ordinary && picks[0].felt.mid <= ordinary.hi && <p className="flat">{w.close}</p>}</div>
          <ol className="picks">{picks.map((p, i) => (
            <li key={p.i} className={i === open ? 'on' : ''}><button type="button" onClick={() => show(i)}>
              <span className="no">{i + 1}</span>
              <span className="place"><b>{p.street ? `${p.street}${numbers[p.i] ? ` ${numbers[p.i]}` : ''}` : w.unnamed}</b><span>{w.sides[eighth(p.sideDeg)]}, {w.walk(Math.max(1, Math.round(p.walkM / 80)))}</span></span>
              <span className="feel"><b>{degrees(p.felt, w, lang)}*</b><span>{w.feels}</span></span>
              <span className="facts"><span>{sunLine(p, grey, w, lang)}</span><span>{w.shelter[p.shelter]}</span></span>
              {(!phone || i === open) && <Horizon skyline={p.skyline} path={path} at={at} lang={lang} label={`${w.strip}. ${sunLine(p, grey, w, lang)}`} />}
            </button></li>))}</ol>
        </>}

        <footer>
          {felt && <p>{grey ? w.greyShare : felt.inSun ? w.sunShare(share(felt.inSun, lang)) : w.noneYet}</p>}
          {winter && <button type="button" className="link" onClick={() => flip(true)}>{w.seeMay}</button>}
          <details><summary>{w.sure}</summary><ul>{w.sureList.map((s) => <li key={s}>{s}</li>)}</ul></details>
          <p className="star">{w.star}</p>
        </footer>
      </div></main>
    </div>
  );
}

const xz = (f: From) => { const [x, z] = toXZ(f.lon, f.lat); return { x, z }; };

function sunLine(p: Pick, grey: boolean, w: Words, l: Lang): string {
  const s = p.spell; if (s.kind === 'none') return w.noSun; const t = clock(s.at, l); return s.kind === 'until' ? (grey ? w.clearUntil(t) : w.sunUntil(t)) : grey ? w.clearFrom(t) : w.sunFrom(t);
}

function airLine(m: Moment, w: Words, l: Lang): string {
  const fall = /snow|sleet/.test(m.symbol) ? w.snow : m.precipMm >= 0.1 ? w.rain : m.air.cloud >= COVERED ? w.sky.cloud : m.air.cloud >= 0.3 ? w.sky.partly : w.sky.clear;
  return `${num(m.air.tempC, 0, l)}°, ${fall}, ${w.windFrom(num(m.wind.speedMs, 0, l), w.from[eighth(m.wind.directionDeg)])}`;
}

/** The nearest house number, where the nearest address is on the same street. */
function useHouseNumbers(picks: Pick[]): Record<number, string> {
  const [found, setFound] = useState<Record<number, string>>({});
  useEffect(() => { let live = true; for (const p of picks) if (p.street) void reverseGeocode(p.lat, p.lon).then((a) => { const no = a?.startsWith(`${p.street} `) ? /^\d+\s?[A-ZÆØÅ]?(?=,|$)/i.exec(a.slice(p.street.length + 1))?.[0] : undefined; if (live && no) setFound((f) => ({ ...f, [p.i]: no })); }); return () => { live = false; }; }, [picks]);
  return found;
}
