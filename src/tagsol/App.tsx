// src/tagsol/App.tsx
// Tagsol, one screen: a housing block types its address, sees its own roof coloured by a year's sun, and reads
// what each home would earn on panels, or that they do not pay. A trial: every number with a star is worked out.

import { useCallback, useEffect, useRef, useState } from 'react';
import { finder, type Found } from '../api/find';
import { reverseGeocode } from '../api/geocode';
import { toLonLat, toXZ } from '../ride/geo';
import { bestSize, homesIn, sums } from './money';
import { rampCss } from './ramp';
import { Roofs, type Roof } from './roofs';
import { TagsolEngine } from './TagsolEngine';
import { num, round, WORDS, type Lang, type Words } from './words';
import './tagsol.css';

/** Shown until somebody asks for their own. */
const EXAMPLE: [number, number] = [55.70705, 12.58232];
const RULES = 'https://sparenergi.dk/privat/tilskudspuljen-solceller-paa-etageejendomme';
const narrow = () => matchMedia('(max-width: 760px)').matches;
const savedLang = (): Lang => { try { const l = localStorage.getItem('tagsol.lang'); if (l === 'da' || l === 'en') return l; } catch { /* not kept here */ } return (navigator.language || '').startsWith('da') ? 'da' : 'en'; };
/** A roof's own link: #lat,lon. */
const inLink = (): [number, number] | null => { const m = /^#(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(location.hash); return m ? [+m[1], +m[2]] : null; };
const roofs = new Roofs();

export default function App() {
  const host = useRef<HTMLDivElement>(null), engine = useRef<TagsolEngine | null>(null), panel = useRef<HTMLElement>(null);
  const [lang, setLang] = useState<Lang>(savedLang), w = WORDS[lang], [phone, setPhone] = useState(narrow), [failed, setFailed] = useState(false), [ready, setReady] = useState(0), [made, setMade] = useState(0);
  const [roof, setRoof] = useState<Roof | null>(null), [own, setOwn] = useState(() => !!inLink()), [say, setSay] = useState<{ at: string | null } | null>(null), [lost, setLost] = useState(false);
  useEffect(() => { document.documentElement.lang = lang; document.title = w.title; try { localStorage.setItem('tagsol.lang', lang); } catch { /* not kept here */ } }, [lang, w]);
  useEffect(() => { const m = matchMedia('(max-width: 760px)'), f = () => setPhone(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);

  useEffect(() => {
    if (!host.current) return; let e: TagsolEngine; const small = Math.min(innerWidth, innerHeight) < 600, cores = navigator.hardwareConcurrency || 4;
    try { e = new TagsolEngine(host.current, { quality: small || cores < 6 ? 'low' : 'high' }); } catch (err) { console.warn('3D', err); queueMicrotask(() => setFailed(true)); return; }
    e.quick = matchMedia('(prefers-reduced-motion: reduce)').matches; engine.current = e; e.onReady = setReady; (window as unknown as { __ride: TagsolEngine }).__ride = e; queueMicrotask(() => setMade((n) => n + 1)); return () => { e.dispose(); engine.current = null; };
  }, []);

  const pick = useCallback((r: Roof) => { setSay(null); setOwn(true); setRoof(r); const [lon, lat] = toLonLat((r.box[0] + r.box[2]) / 2, (r.box[1] + r.box[3]) / 2); history.replaceState(null, '', `#${lat.toFixed(5)},${lon.toFixed(5)}`); }, []);
  useEffect(() => { // the roof in the link, or the example
    let live = true; const open = async () => { const q = inLink(), [lat, lon] = q ?? EXAMPLE, [x, z] = toXZ(lon, lat); try { let r = await roofs.at(x, z); if (!r && q) { const [X, Z] = toXZ(EXAMPLE[1], EXAMPLE[0]); r = await roofs.at(X, Z); if (live) { setSay({ at: null }); setOwn(false); } } if (live && r) setRoof(r); } catch (e) { console.warn('roofs', e); if (live) setLost(true); } };
    void open(); return () => { live = false; };
  }, []);
  const go = async (f: Found) => { const [x, z] = toXZ(f.lon, f.lat); try { const r = await roofs.at(x, z, f.primary); if (r) pick(r); else setSay({ at: f.primary }); } catch { setLost(true); } };

  const seen = useRef<string | null>(null);
  useEffect(() => { const e = engine.current; if (!e || !roof) return; e.show(roof); e.visit(roof, seen.current === null); seen.current = roof.key; }, [roof, made, phone]);
  useEffect(() => { const e = engine.current; if (e) e.taps = { onRoute: () => {}, onPick: ({ x, z }) => { void roofs.around(x, z, 120).then((l) => { const r = e.touched2(l, x, z); if (r) pick(r); else setSay({ at: null }); }).catch(() => setLost(true)); } }; }, [pick, made]);
  // The panel covers part of the picture; the engine centres its subject in the rest.
  useEffect(() => {
    const e = engine.current, el = panel.current; if (!e || !el) return; const fit = () => { e.insetTop = 0; e.setInsets(phone ? { left: 0, bottom: el.offsetHeight } : { left: el.offsetWidth, bottom: 0 }); };
    fit(); const o = new ResizeObserver(fit); o.observe(el); addEventListener('resize', fit); return () => { o.disconnect(); removeEventListener('resize', fit); };
  }, [phone, made]);
  const lay = useCallback((n: number) => engine.current?.setPanels(n), []);

  const scale = <div className="scale"><span>{w.scale}</span><em>{w.little}</em><i style={{ background: rampCss }} /><em>{w.much}</em></div>;
  return (
    <div className={phone ? 'sol phone' : 'sol'}>
      <div ref={host} className="city" style={{ opacity: ready >= 1 ? 1 : 0 }} />
      {ready < 1 && !failed && <div className="wait"><span>{w.loading}</span><div><i style={{ transform: `scaleX(${ready})` }} /></div></div>}
      {failed && <div className="wait"><span>{w.failed}</span></div>}
      {scale}<p className="credit">{w.credit}</p>

      <main ref={panel} className="panel"><div className="roll">
        <header><h1 className="mark" title={w.gloss}>{w.name}</h1><button type="button" className="tongue" lang={lang === 'en' ? 'da' : 'en'} onClick={() => setLang(lang === 'en' ? 'da' : 'en')}>{lang === 'en' ? 'Dansk' : 'English'}</button></header>
        <Address w={w} onPick={(f) => void go(f)} />
        {lost && <p className="say" role="alert">{w.dataFailed}</p>}
        {say && <p className="say" role="alert">{say.at ? w.none(say.at) : w.there}</p>}
        {roof && <Answer key={roof.key} roof={roof} mine={own} w={w} lang={lang} lay={lay} made={made} />}
        <footer>
          <details><summary>{w.sure}</summary><ul>{w.sureList.map((s) => <li key={s}>{s}</li>)}</ul></details>
          <p>{w.star}</p>
        </footer>
      </div></main>
    </div>
  );
}

/** The address field with its list. Every address is searched in the browser; none is sent anywhere. */
function Address({ w, onPick }: { w: Words; onPick(f: Found): void }) {
  const [q, setQ] = useState(''), [list, setList] = useState<Found[]>([]), [on, setOn] = useState(0), [state, setState] = useState<'shut' | 'open' | 'none'>('shut'), field = useRef<HTMLInputElement>(null), asked = useRef(0);
  const look = async (t: string) => { setQ(t); const id = ++asked.current; if (t.trim().length < 2) { setState('shut'); return; } try { const { f, whole } = await finder(); if (/\d/.test(t)) await whole; if (id !== asked.current) return; const l = f.search(t, 6); setList(l); setOn(0); setState(l.length ? 'open' : 'none'); } catch { if (id === asked.current) setState('none'); } };
  // A street alone is not a block yet: it goes into the field, and the number is asked for.
  const take = (f: Found) => { asked.current++; if (f.key[0] === 'h') { setQ(f.primary); setState('shut'); field.current?.blur(); onPick(f); } else { void look(`${f.primary} `); field.current?.focus(); } };
  const keys = (e: React.KeyboardEvent) => { if (state !== 'open') return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOn((on + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length); } if (e.key === 'Enter') { e.preventDefault(); take(list[on]); } if (e.key === 'Escape') setState('shut'); };
  return (
    <div className="ask" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setState('shut'); }}>
      <label htmlFor="address">{w.ask}</label>
      <input ref={field} id="address" type="text" value={q} placeholder={w.hint} autoComplete="off" spellCheck={false} role="combobox" aria-expanded={state === 'open'} aria-controls="addresses" aria-activedescendant={state === 'open' ? `address-${on}` : undefined} onFocus={(e) => { void finder().catch(() => {}); e.target.select(); }} onChange={(e) => void look(e.target.value)} onKeyDown={keys} />
      {state === 'open' && <ul id="addresses" role="listbox" aria-label={w.streets}>{list.map((f, i) => <li key={f.key} id={`address-${i}`} role="option" aria-selected={i === on} onMouseDown={(e) => e.preventDefault()} onClick={() => take(f)} onMouseEnter={() => setOn(i)}><b>{f.primary}</b><span>{f.secondary}</span></li>)}</ul>}
      {state === 'none' && <p className="nohit" role="status">{w.noHit}</p>}
    </div>
  );
}

function Answer({ roof, mine, w, lang, lay, made }: { roof: Roof; mine: boolean; w: Words; lang: Lang; lay(n: number): void; made: number }) {
  const guess = homesIn(roof), [homes, setHomes] = useState(guess), [offer, setOffer] = useState<number | null>(null), [subsidy, setSubsidy] = useState(false), [set, setN] = useState<number | null>(null), name = useName(roof) ?? w.unnamed;
  const best = bestSize(roof, { homes, subsidy }), aid = sums(roof, set ?? bestSize(roof, { homes, subsidy: true }), { homes, subsidy: true, offer }).subsidy, n = set ?? best, s = sums(roof, n, { homes, subsidy, offer }), N = (v: number, d = 0) => num(v, lang, d);
  const shown = useGrow(n); useEffect(() => { lay(shown); }, [shown, lay, made]);
  const years = s.payback < 100 ? N(Math.round(s.payback)) : `${N(100)}+`, share = N(round(s.share)), carry = N(Math.abs(round(s.withLoan)));
  return (
    <section className="answer">
      <div className="block"><h2>{name}</h2><span>{w.block(roof.floors)}</span></div>
      {!mine && <p className="example">{w.example}</p>}
      {roof.n === 0 ? <p className="verdict">{w.tiny}</p> : <>
        <p className="verdict" aria-live="polite">{s.verdict === 'no' ? w.no : w[s.verdict](N(round(s.perHome)))}</p>
        <p className="why">{s.verdict !== 'no' ? w.back(years, share) : s.net > 0 ? w.never(years, share) : w.forever} {s.verdict === 'yes' ? w.loan(carry) : s.verdict === 'slow' ? w.loanShort(carry) : ''}</p>

        <div className="size">
          <div><label htmlFor="panels">{w.panels}</label><b>{w.of(N(n), N(roof.n))}</b>{n !== best && <button type="button" className="link" onClick={() => setN(null)}>{w.best}</button>}</div>
          <input id="panels" type="range" min={1} max={roof.n} value={n} onChange={(e) => setN(+e.target.value)} style={{ '--at': `${roof.n > 1 ? ((n - 1) / (roof.n - 1)) * 100 : 100}%`, '--best': roof.n > 1 ? (best - 1) / (roof.n - 1) : 1 } as React.CSSProperties} />
          <p>{w.output(N(s.kw, s.kw < 10 ? 1 : 0), N(round(s.kwh)))}. {w.own(N(Math.round(s.own * 100)))}. {w.meter}</p>
        </div>

        <dl>
          <div><dt><label htmlFor="homes">{w.homes}</label><span>{homes === guess ? w.homesNote : <>{w.homesSet}. <button type="button" className="link" onClick={() => setHomes(guess)}>{w.reset}</button></>}</span></dt>
            <dd className="step"><button type="button" aria-label={w.fewer} onClick={() => setHomes(Math.max(1, homes - 1))}>−</button><Digits id="homes" value={homes} most={999} onSet={(v) => setHomes(v ?? guess)} show={N} /><button type="button" aria-label={w.more} onClick={() => setHomes(Math.min(999, homes + 1))}>+</button></dd></div>
          <div><dt><label htmlFor="price">{w.price}</label><span>{offer === null ? w.priceNote : <>{w.priceSet}. <button type="button" className="link" onClick={() => setOffer(null)}>{w.reset}</button></>}</span></dt>
            <dd className="kr"><Digits id="price" value={offer ?? round(s.price)} most={99_999_999} onSet={(v) => setOffer(v)} show={N} /><span>kr{offer === null ? '*' : ''}</span></dd></div>
          <div className="help"><dt><label htmlFor="subsidy">{w.subsidy}</label><span>{aid ? w.subsidyNote(N(round(aid))) : w.subsidySmall} <a href={RULES} target="_blank" rel="noreferrer">{w.apply}</a></span></dt>
            <dd><input id="subsidy" type="checkbox" role="switch" checked={subsidy} onChange={(e) => setSubsidy(e.target.checked)} /></dd></div>
        </dl>
      </>}
    </section>
  );
}

/** A number one can type over. Empty means "back to the estimate". */
function Digits({ id, value, most, onSet, show }: { id: string; value: number; most: number; onSet(v: number | null): void; show(v: number): string }) {
  const [t, setT] = useState<string | null>(null), done = () => { if (t === null) return; const v = +t.replace(/\D/g, ''); setT(null); if (show(value) !== t) onSet(v > 0 ? Math.min(most, v) : null); };
  return <input id={id} type="text" inputMode="numeric" value={t ?? show(value)} onFocus={(e) => { setT(show(value)); const el = e.target; requestAnimationFrame(() => el.select()); }} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

/** The roof's own addresses, or the nearest one. */
function useName(r: Roof): string | null {
  const [near, setNear] = useState<string | null>(null);
  useEffect(() => { if (r.name) return; let live = true; const [lon, lat] = toLonLat((r.box[0] + r.box[2]) / 2, (r.box[1] + r.box[3]) / 2); void reverseGeocode(lat, lon).then((a) => { if (live && a) setNear(a.split(',')[0]); }); return () => { live = false; }; }, [r]);
  return r.name || near;
}

/** When a roof opens its panels go on one after another, the best places first; after that they follow the slider at once. */
function useGrow(n: number): number {
  const [k, setK] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0));
  useEffect(() => { if (k >= 1) return; const t0 = performance.now() + 1100; let id = 0; const step = () => { const q = Math.max(0, Math.min(1, (performance.now() - t0) / 1300)); setK(q); if (q < 1) id = window.setTimeout(step, 45); }; id = window.setTimeout(step, 45); return () => clearTimeout(id); // eslint-disable-next-line react-hooks/exhaustive-deps -- once a roof
  }, []);
  return Math.round(n * k);
}
