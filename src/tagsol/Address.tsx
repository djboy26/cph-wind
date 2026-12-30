// src/tagsol/Address.tsx
// The address field, for Tagsol and for Fællestag.

import { useRef, useState } from 'react';
import { finder, type Found } from '../api/find';
import type { Words } from './words';

/** The address field with its list. Every address is searched in the browser; none is sent anywhere. */
export function Address({ w, onPick }: { w: Pick<Words, 'ask' | 'hint' | 'streets' | 'noHit'>; onPick(f: Found): void }) {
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
