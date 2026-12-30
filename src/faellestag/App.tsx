// src/faellestag/App.tsx
// Fællestag, one screen: the big public roofs of inner Copenhagen, what each could make, and how many homes nearby
// could share what its own building cannot use. A trial: every number with a star is worked out.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Found } from '../api/find';
import { toXZ } from '../ride/geo';
import { Address } from '../tagsol/Address';
import { rampCss } from '../tagsol/ramp';
import type { Roof } from '../tagsol/roofs';
import { num, round, type Lang } from '../tagsol/words';
import { MARK, OFF, ON, OWN, REST } from './colours';
import { mostHomes, share, someHomes, worthIt } from './money';
import { SharedEngine } from './SharedEngine';
import { City, type Site } from './sites';
import { WORDS, type Words } from './words';
import '../tagsol/tagsol.css';
import './faellestag.css';

/** Shown until somebody asks for their own. */
const EXAMPLE = 'bragesgade-5', FIRST = 6;
const narrow = () => matchMedia('(max-width: 760px)').matches;
const savedLang = (): Lang => { try { const l = localStorage.getItem('tagsol.lang'); if (l === 'da' || l === 'en') return l; } catch { /* not kept here */ } return (navigator.language || '').startsWith('da') ? 'da' : 'en'; };
const called = (s: Site, w: Words) => s.name || `${w.use[s.use]}, ${s.at}`;

export default function App() {
  const host = useRef<HTMLDivElement>(null), engine = useRef<SharedEngine | null>(null), panel = useRef<HTMLElement>(null), roll = useRef<HTMLDivElement>(null);
  const [lang, setLang] = useState<Lang>(savedLang), w = WORDS[lang], [phone, setPhone] = useState(narrow), [failed, setFailed] = useState(false), [ready, setReady] = useState(0), [made, setMade] = useState(0);
  const [city, setCity] = useState<City | null>(null), [site, setSite] = useState<Site | null>(null), [set, setN] = useState<number | null>(null), [mine, setMine] = useState<{ x: number; z: number; b: number } | null>(null), [own, setOwn] = useState(false), [say, setSay] = useState<string | null>(null), [lost, setLost] = useState(false);
  useEffect(() => { document.documentElement.lang = lang; document.title = w.title; try { localStorage.setItem('tagsol.lang', lang); } catch { /* not kept here */ } }, [lang, w]);
  useEffect(() => { const m = matchMedia('(max-width: 760px)'), f = () => setPhone(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  useEffect(() => { let live = true; City.load().then((c) => { if (!live) return; const q = c.sites.find((s) => s.id === location.hash.slice(1)); setCity(c); setOwn(!!q); setSite(q ?? c.sites.find((s) => s.id === EXAMPLE) ?? c.sites[0]); }).catch((e) => { console.warn('sites', e); if (live) setLost(true); }); return () => { live = false; }; }, []);

  useEffect(() => {
    if (!host.current) return; let e: SharedEngine; const small = Math.min(innerWidth, innerHeight) < 600, cores = navigator.hardwareConcurrency || 4;
    try { e = new SharedEngine(host.current, { quality: small || cores < 6 ? 'low' : 'high' }); } catch (err) { console.warn('3D', err); queueMicrotask(() => setFailed(true)); return; }
    e.quick = matchMedia('(prefers-reduced-motion: reduce)').matches; engine.current = e; e.onReady = setReady; (window as unknown as { __ride: SharedEngine }).__ride = e; queueMicrotask(() => setMade((n) => n + 1)); return () => { e.dispose(); engine.current = null; };
  }, []);

  const pick = useCallback((s: Site) => { setSay(null); setOwn(true); setN(null); setSite(s); history.replaceState(null, '', `#${s.id}`); roll.current?.scrollTo({ top: 0 }); }, []);
  /** Somebody's own place: the nearest roof that has something for it, or the nearest at all. */
  const settle = useCallback((x: number, z: number, b: number, at: string | null) => { if (!city) return; const l = at === null && b < 0 ? [] : city.reaching(x, z, b), some = l.filter((q) => worthIt(q.site)), best = some.find((q) => q.near && q.near.before < mostHomes(q.site)) ?? some[0] ?? l[0]; if (!best) { setSay(at ?? ''); return; } setMine({ x, z, b }); pick(best.site); }, [city, pick]);
  const go = (f: Found) => { const [x, z] = toXZ(f.lon, f.lat); if (city) settle(x, z, city.home(x, z), f.primary); };

  const good = !!site && worthIt(site), n = !site || !good ? 0 : Math.min(set ?? someHomes(site), mostHomes(site)), seen = useRef(false);
  useEffect(() => { // the city shows the site, and the homes that would share it from the start
    const e = engine.current; if (!e || !site || !city) return; let live = true; e.setCity(city);
    city.roofs(site).then((r: Roof[]) => { if (!live) return; const near = worthIt(site) ? city.around(site) : [], some = near.length ? someHomes(site) : 0; e.open(site, r, near); e.see(site, r, near, some, !seen.current); seen.current = true; }).catch((err) => { console.warn('roof', err); if (live) setLost(true); }); return () => { live = false; };
  }, [site, city, made, phone]);
  useEffect(() => { engine.current?.setHomes(n); }, [n, made]);
  useEffect(() => { engine.current?.setMine(mine?.b ?? -1); }, [mine, made]);
  useEffect(() => { const e = engine.current; if (e && city) e.taps = { onRoute: () => {}, onPick: ({ x, z }) => { const p = e.touched2(city.places, x, z); if (p) { pick(p.site); return; } const h = e.touched2(city.homes, x, z); settle(h ? (h.box[0] + h.box[2]) / 2 : x, h ? (h.box[1] + h.box[3]) / 2 : z, h ? city.homes.indexOf(h) : -1, null); } }; }, [city, pick, settle, made]);
  useEffect(() => { // the panel covers part of the picture; the engine centres its subject in the rest
    const e = engine.current, el = panel.current; if (!e || !el) return; const fit = () => { e.insetTop = 0; e.setInsets(phone ? { left: 0, bottom: el.offsetHeight } : { left: el.offsetWidth, bottom: 0 }); };
    fit(); const o = new ResizeObserver(fit); o.observe(el); addEventListener('resize', fit); return () => { o.disconnect(); removeEventListener('resize', fit); };
  }, [phone, made]);

  const near = useMemo(() => (city && mine ? city.reaching(mine.x, mine.z, mine.b) : []), [city, mine]), me = near.find((q) => q.site === site);
  return (
    <div className={phone ? 'sol fae phone' : 'sol fae'}>
      <div ref={host} className="city" style={{ opacity: ready >= 1 ? 1 : 0 }} />
      {ready < 1 && !failed && <div className="wait"><span>{w.loading}</span><div><i style={{ transform: `scaleX(${ready})` }} /></div></div>}
      {failed && <div className="wait"><span>{w.failed}</span></div>}
      <div className="scale"><span className="dot" style={{ '--c': ON } as React.CSSProperties}>{w.key.on}</span><span className="dot" style={{ '--c': OFF } as React.CSSProperties}>{w.key.off}</span><span className="dot" style={{ '--c': MARK } as React.CSSProperties}>{w.key.mark}</span><span className="sun">{w.sun}<em>{w.little}</em><i style={{ background: rampCss }} /><em>{w.much}</em></span></div>
      <p className="credit">{w.credit}</p>

      <main ref={panel} className="panel"><div className="roll" ref={roll}>
        <header><h1 className="mark" title={w.gloss}>{w.name}</h1><button type="button" className="tongue" lang={lang === 'en' ? 'da' : 'en'} onClick={() => setLang(lang === 'en' ? 'da' : 'en')}>{lang === 'en' ? 'Dansk' : 'English'}</button></header>
        <Address w={w} onPick={go} />
        {lost && <p className="say" role="alert">{w.dataFailed}</p>}
        {say !== null && <p className="say" role="alert">{say ? w.none(say) : w.there}</p>}
        {site && <Answer site={site} n={n} good={good} setN={setN} w={w} lang={lang} mine={own} before={good && me?.near ? me.near.before : null} />}
        {near.length > 1 && <Rows title={w.yours} rows={near.slice(0, 5).map((q) => ({ s: q.site, v: w.away(num(Math.round(q.m), lang)) }))} on={site} pick={pick} w={w} />}
        {city && <Best city={city} on={site} pick={pick} w={w} lang={lang} />}
        <footer>
          <details><summary>{w.sure}</summary><ul>{w.sureList.map((s) => <li key={s}>{s}</li>)}</ul></details>
          <p>{w.star}</p>
        </footer>
      </div></main>
    </div>
  );
}

function Answer({ site: s, n, good, setN, w, lang, mine, before }: { site: Site; n: number; good: boolean; setN(n: number | null): void; w: Words; lang: Lang; mine: boolean; /** Homes nearer to the roof than the visitor's. */ before: number | null }) {
  const N = (v: number) => num(v, lang), S = share(s, Math.max(1, n)), most = mostHomes(s), fit = someHomes(s), years = (v: number) => (v < 100 ? N(Math.round(v)) : `${N(100)}+`), used = good ? S.used : 0, part = (v: number) => N(Math.round((v / s.made) * 100));
  const bars = [{ k: w.own, v: s.own, c: OWN }, { k: w.shared, v: used, c: ON }, { k: w.rest, v: s.left - used, c: REST }];
  return (
    <section className="answer">
      <div className="block"><h2>{called(s, w)}</h2><span>{s.name ? `${w.use[s.use]}, ${w.owner[s.owner]}` : w.owner[s.owner]}</span></div>
      {!mine && <p className="example">{w.example}</p>}
      <p className="verdict" aria-live="polite">{!good ? w.no : n === 1 ? w.one(N(round(S.each))) : w.yes(N(n), N(round(S.each)))}</p>
      <p className="why">{good ? w.why(N(Math.round(S.part * 100)), w.gives[s.owner], N(round(S.givesUp))) : w.noWhy(part(s.own))}</p>
      {good && <p className="law">{w.law}</p>}

      <div className="split"><b>{w.made(N(round(s.made)))}</b>
        <div aria-hidden="true">{bars.map((b) => <i key={b.k} style={{ flexGrow: Math.max(0, b.v), background: b.c }} />)}</div>
        <ul>{bars.map((b) => <li key={b.k} className="dot" style={{ '--c': b.c } as React.CSSProperties}>{b.k}<em>{part(b.v)}&nbsp;%*</em></li>)}</ul></div>

      {good && <div className="size">
        <div><label htmlFor="homes">{w.homes}</label><b>{w.of(N(n), N(most))}</b>{n !== fit && <button type="button" className="link" onClick={() => setN(null)}>{w.best}</button>}</div>
        <input id="homes" type="range" min={1} max={most} value={n} onChange={(e) => setN(+e.target.value)} style={{ '--at': `${most > 1 ? ((n - 1) / (most - 1)) * 100 : 100}%` } as React.CSSProperties} />
        <p>{before === null || before < n ? w.slide : before < most ? <>{w.yoursNote(N(before + 1))} <button type="button" className="link" onClick={() => setN(before + 1)}>{w.join}</button></> : w.crowded(N(before))}</p>
      </div>}

      <dl>
        <div><dt>{w.plant}<span>{w.plantNote(N(Math.round(s.kw)), N(round(S.cost)))}{s.has ? ` ${w.has}` : ''}</span></dt><dd>{w.plantV(N(s.n))}</dd></div>
        <div><dt>{w.back}{good && <span>{w.backNote}</span>}</dt><dd>{good ? w.years(years(S.sell), years(S.give)) : w.year(years(S.sell))}</dd></div>
        {good && <div><dt>{w.station}<span>{w.stationNote}</span></dt><dd>{N(s.same)}*</dd></div>}
      </dl>
    </section>
  );
}

function Rows({ title, note, rows, on, pick, w, children }: { title: string; note?: string; rows: { s: Site; v: string }[]; on: Site | null; pick(s: Site): void; w: Words; children?: React.ReactNode }) {
  return <section className="rows"><h3>{title}</h3>{children}{note && <p>{note}</p>}<ol>{rows.map(({ s, v }) => <li key={s.id}><button type="button" aria-current={s === on} onClick={() => pick(s)}><span><b>{called(s, w)}</b>{s.name ? w.use[s.use] : s.at}</span><em>{v}</em></button></li>)}</ol></section>;
}

/** Every roof with something to share, the one that would save the homes around it most first. */
function Best({ city, on, pick, w, lang }: { city: City; on: Site | null; pick(s: Site): void; w: Words; lang: Lang }) {
  const [mun, setMun] = useState(true), [all, setAll] = useState(false), list = useMemo(() => city.sites.filter(worthIt).map((s) => ({ s, kr: share(s, someHomes(s)).all })).sort((a, b) => b.kr - a.kr), [city]);
  const mineOnly = list.filter(({ s }) => (s.owner === 'city') === mun), rows = (all ? mineOnly : mineOnly.slice(0, FIRST)).map(({ s, kr }) => ({ s, v: w.save(num(round(kr), lang)) }));
  return <Rows title={w.list} note={w.listNote} rows={rows} on={on} pick={pick} w={w}>
    <div className="tabs" role="group" aria-label={w.list}>{[true, false].map((k) => <button key={String(k)} type="button" aria-pressed={mun === k} onClick={() => { setMun(k); setAll(false); }}>{k ? w.city : w.others}</button>)}{mineOnly.length > FIRST && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? w.fewer : w.all(num(mineOnly.length, lang))}</button>}</div>
  </Rows>;
}
