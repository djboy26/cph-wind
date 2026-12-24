// src/app/parts.tsx
// The small pieces of the app's panels.

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { finder } from '../api/find';
import { searchPlaces, type Place } from '../api/geocode';
import type { ForecastStep } from '../api/weather';
import type { Track, TurnKind } from '../ride/nav';
import { meanHeadwind } from '../ride/nav';
import { clock, hourOf, NAME, num, type Lang, type Words } from './i18n';
import type { HourTime } from './ways';
import { covered, short, type Spot } from './places';
import { felt, windColour, type From } from './wind';

/** The name with the wind through it: the dot of the i has blown into an arrow. */
export function Logo() {
  return <span className="logo" role="img" aria-label={NAME}><span aria-hidden>Medv</span><span className="i" aria-hidden>ı<svg viewBox="0 0 30 19"><path d="M1 9.5H27M19 2l8.5 7.5L19 17" /></svg></span><span aria-hidden>nd</span></span>;
}

const D: Record<string, string> = {
  swap: 'M7 4v15M3.5 15.5L7 19l3.5-3.5M17 20V5M13.5 8.5L17 5l3.5 3.5', x: 'M6 6l12 12M18 6L6 18', gps: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', work: 'M4 8h16v12H4zM9 8V5h6v3', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2', pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  share: 'M12 15V4M7.5 8L12 3.5 16.5 8M5 13v7h14v-7', map: 'M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5v.1', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', go: 'M4 12.5L20 4l-7 16-2.5-6.5z', pause: 'M8.5 5v14M15.5 5v14', play: 'M8 5l11 7-11 7z',
};
export const I = ({ n, s = 20 }: { n: keyof typeof D | string; s?: number }) => <svg className="ic" viewBox="0 0 24 24" width={s} height={s} aria-hidden><path d={D[n]} /></svg>;

/** A place field: type, choose, or take one of the known places. */
export function Field({ kind, value, words: w, onPick, onClear, onHere, home, work, open, setOpen }: { kind: 'from' | 'to'; value: Spot | null; words: Words; onPick: (s: Spot) => void; onClear: () => void; onHere?: () => void; home: Spot | null; work: Spot | null; open: boolean; setOpen: (o: boolean) => void }) {
  const [text, setText] = useState<string | null>(null), [hits, setHits] = useState<Place[] | null>(null), [bad, setBad] = useState(false), [at, setAt] = useState(-1);
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), id = useId(), typing = text !== null && text.trim().length >= 2;
  useEffect(() => {
    if (!typing) return; const c = new AbortController(), t = setTimeout(() => { searchPlaces(text!, c.signal).then((p) => { setHits(p.filter(covered)); setBad(false); setAt(-1); }).catch((e: unknown) => { if ((e as Error).name !== 'AbortError') { setBad(true); setHits([]); } }); }, 40);
    return () => { clearTimeout(t); c.abort(); };
  }, [text, typing]);
  useEffect(() => { if (!open) return; const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setText(null); } }; addEventListener('pointerdown', off); return () => removeEventListener('pointerdown', off); }, [open, setOpen]);
  useEffect(() => { if (open) void finder().catch(() => {}); }, [open]); // the list is fetched while the first letter is typed
  type Row = { key: string; icon: string; a: string; b?: string; /** Missing for "my location", which has to be asked for. */ spot?: Spot };
  const known = (key: string, a: string, s: Spot | null): Row[] => (s ? [{ key, icon: key, a, b: short(s.label), spot: s }] : []);
  const rows: Row[] = typing ? (hits ?? []).map((p) => ({ key: p.key, icon: 'pin', a: p.primary, b: p.secondary, spot: { lat: p.lat, lon: p.lon, label: p.secondary ? `${p.primary}, ${p.secondary}` : p.primary } })) : [...(onHere ? [{ key: 'here', icon: 'gps', a: w.here }] : []), ...known('home', w.home, home), ...known('work', w.work, work)];
  const take = (r: Row) => { setText(null); setHits(null); setOpen(false); input.current?.blur(); if (r.spot) onPick(r.spot); else onHere?.(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); if (rows.length) setAt((a) => (a + (e.key === 'ArrowDown' ? 1 : rows.length + (a < 0 ? 0 : -1))) % rows.length); }
    if (e.key === 'Enter' && rows.length) { e.preventDefault(); take(rows[Math.max(0, at)]); } if (e.key === 'Escape') { setOpen(false); setText(null); input.current?.blur(); }
  };
  return (
    <div className={`field ${kind}`} ref={box}>
      <i className="dot" aria-hidden /><label htmlFor={id}>{w[kind]}</label>
      <input ref={input} id={id} role="combobox" aria-expanded={open && rows.length > 0} aria-controls={`${id}l`} aria-autocomplete="list" aria-activedescendant={at >= 0 ? `${id}${at}` : undefined} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" placeholder={kind === 'from' ? w.fromHint : w.toHint} value={text ?? (value ? short(value.label) : '')} onFocus={(e) => { setOpen(true); setAt(-1); e.target.select(); }} onChange={(e) => { setText(e.target.value); setOpen(true); }} onKeyDown={key} />
      {(value || text) && <button type="button" className="mini" aria-label={`${w.clear} ${w[kind].toLowerCase()}`} onClick={() => { setText(null); setHits(null); onClear(); input.current?.focus(); }}><I n="x" s={16} /></button>}
      {open && (rows.length > 0 || (typing && hits !== null)) && <ul className="hits" id={`${id}l`} role="listbox">{rows.map((r, k) => <li key={r.key} id={`${id}${k}`} role="option" aria-selected={k === at} className={k === at ? 'on' : ''} onPointerDown={(e) => e.preventDefault()} onClick={() => take(r)}><I n={r.icon} s={18} /><span><b>{r.a}</b>{r.b && <small>{r.b}</small>}</span></li>)}{typing && hits?.length === 0 && <li className="none">{bad ? w.searchDown : w.noHits}</li>}</ul>}
    </div>
  );
}

/** The wind along the way, start to finish. */
export function Strip({ track, at }: { track: Track; at?: number }) {
  const bg = useMemo(() => `linear-gradient(90deg, ${Array.from({ length: 41 }, (_, i) => `${windColour(meanHeadwind(track, Math.max(0, i / 40 - 0.018) * track.lengthM, Math.min(1, i / 40 + 0.018) * track.lengthM))} ${(i * 2.5).toFixed(1)}%`).join(',')})`, [track]);
  return <div className="strip" style={{ background: bg }}>{at !== undefined && <i style={{ left: `${(at / track.lengthM) * 100}%` }} />}</div>;
}

export function Dial({ deg, size = 44 }: { deg: number; size?: number }) {
  return <svg className="dial" viewBox="-22 -22 44 44" width={size} height={size} aria-hidden><circle r="20.5" /><g style={{ transform: `rotate(${deg}deg)` }}><path d="M0 11.5V-9M-6-3.5L0-11.5l6 8" /></g></svg>;
}

/** The day ahead for this very trip: up and red where the wind steals minutes, down and blue where it gives them. */
export function Hours({ steps, hours, at, set, words: w, lang }: { steps: ForecastStep[]; hours: HourTime[] | null; at: number; set: (k: number) => void; words: Words; lang: Lang }) {
  const n = steps.length, top = Math.max(90, ...(hours ?? []).map((h) => Math.abs(h.deltaS))), row = useRef<HTMLDivElement>(null);
  const go = (e: KeyboardEvent) => { const k = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1; if (k >= 0 && k < n) { e.preventDefault(); set(k); } };
  const pick = (x: number) => { const b = row.current!.getBoundingClientRect(); set(Math.max(0, Math.min(n - 1, Math.floor(((x - b.left) / b.width) * n)))); };
  if (n < 2) return null; const h = hours?.[at], say = clock(new Date(steps[at].time), lang);
  return (
    <div className={`hours ${hours ? '' : 'wait'}`} ref={row} role="slider" tabIndex={0} aria-label={w.hours} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at} aria-valuetext={`${at === 0 ? w.now : say}${h ? `, ${Math.round(h.timeS / 60)} min` : ''}`} onKeyDown={go} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e.clientX); }} onPointerMove={(e) => { if (e.buttons) pick(e.clientX); }}>
      <div className="bars" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>{steps.map((s, k) => { const q = hours?.[k], f = q ? Math.max(0.05, Math.abs(q.deltaS) / top) : 0.05, up = !q || q.deltaS >= 0, wet = (s.conditions.precipMm ?? 0) > 0.15; return <div key={s.time} className={`bar ${k === at ? 'on' : ''} ${up ? 'up' : 'down'}`}><i style={{ height: `${f * 50}%`, background: q ? windColour(q.headMs) : undefined }} />{wet && <u className={/snow|sleet/.test(s.conditions.symbolCode ?? '') ? 'snow' : ''} />}</div>; })}</div>
      <div className="ticks" aria-hidden style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>{steps.map((s, k) => { const H = hourOf(new Date(s.time)); return <span key={s.time} className={k === at ? 'on' : ''}>{k === at ? (k === 0 ? (lang === 'da' ? 'Nu' : 'Now') : String(H).padStart(2, '0')) : H % 3 === 0 && Math.abs(k - at) > 1 ? String(H).padStart(2, '0') : ''}</span>; })}</div>
    </div>
  );
}

const TURN: Record<TurnKind, string> = {
  straight: 'M12 21V4M6 10l6-6 6 6', left: 'M18 21v-8a4 4 0 0 0-4-4H4M9 4L4 9l5 5', right: 'M6 21v-8a4 4 0 0 1 4-4h10M15 4l5 5-5 5', 'slight-left': 'M15 21v-7L6 5M6 12V5h7', 'slight-right': 'M9 21v-7l9-9M18 12V5h-7', 'sharp-left': 'M17 21V7a3 3 0 0 0-5-2L5 13M5 6v7h7', 'sharp-right': 'M7 21V7a3 3 0 0 1 5-2l7 8M19 6v7h-7', arrive: 'M6 21V4M6 4h12l-3 4 3 4H6',
};
export const Turn = ({ kind }: { kind: TurnKind }) => <svg className="turnic" viewBox="0 0 24 24" aria-hidden><path d={TURN[kind]} /></svg>;

/** The air around the rider: the bike points up, the arrow is where the street's wind goes past it. */
export function Around({ deg, ms, from }: { deg: number; ms: number; from: From }) {
  const L = 14 + Math.min(20, ms * 4.2);
  return <svg className="around" viewBox="-50 -50 100 100" aria-hidden><circle r="46" /><path className="b" d="M0-14v28M-8-6h16" /><g style={{ transform: `rotate(${deg}deg)`, color: from === 'against' ? 'var(--red)' : from === 'behind' ? 'var(--blue)' : 'var(--dim)' }}><path className="a" d={`M0 ${L}V${-L + 4}M-10 ${-L + 13}L0 ${-L}l10 13`} /></g></svg>;
}

export const Big = ({ v, unit, label, tone }: { v: string; unit?: string; label: ReactNode; tone?: string }) => <div className="big"><b className={tone}>{v}{unit && <small> {unit}</small>}</b><span>{label}</span></div>;

/** The wind on the rider, as one number that says what it is: along the way when it pushes or holds back, across it when it comes from the side. */
export function Felt({ head, ms, w, lang }: { head: number; ms: number; w: Words; lang: Lang }) {
  const f = felt(head, ms);
  return <Big v={num(f.ms, 1, lang)} unit="m/s" tone={f.from === 'against' ? 'red' : f.from === 'behind' ? 'blue' : ''} label={{ against: w.againstYou, behind: w.behindYou, side: w.cross, still: w.still }[f.from]} />;
}
