// src/app/useScout.ts
// During a ride with GPS: asks the plan worker every minute, and as soon as the forecast changes,
// whether there is an easier way from here (scout.ts), and holds the offer until the rider answers
// or the place where the ways part has gone by. Nothing changes on the rider without a yes.

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Wind } from '../math';
import type { AppEngine } from '../ride/appEngine';
import type { RoutePath } from '../routing/pathfind';
import type { CyclingParams } from '../routing/windRoute';
import type { PlanOut, ScoutIn } from './planWorker';
import { weigh } from './scout';
import type { Way } from './ways';

export interface Offer { /** The way it was found on. */ on: RoutePath; way: Way; gainS: number; /** Where the ways part, m along `on`. */ partM: number }

const EVERY_S = 60, LEAD_M = 80, LEAD_S = 15;
/** Closer than this to the turn there is no time left to answer, m. */
export const TOO_LATE_M = 25;

export function useScout(o: { on: boolean; worker: RefObject<Worker | null>; engine: RefObject<AppEngine | null>; path: RoutePath | undefined; /** Length of the line the engine rides, which cuts the corners. */ lineM: number; wind: Wind | null; params: CyclingParams; /** What the rider has already turned down, s; null: take the first answer for that. */ known: number | null }) {
  const [offer, setOffer] = useState<Offer | null>(null), held = useRef<Offer | null>(null), known = useRef<number | null>(null), ids = useRef(0);
  const { on, worker, engine, path, lineM, wind, params } = o, put = useCallback((q: Offer | null) => { held.current = q; setOffer(q); }, []);
  const stay = useCallback(() => { if (held.current) known.current = held.current.gainS; put(null); }, [put]);
  useEffect(() => { known.current = o.known; held.current = null; }, [path, o.known]);
  useEffect(() => {
    const q = worker.current; if (!on || !q || !path || !wind) return; const f = path.distanceM / Math.max(1, lineM);
    const look = () => { const l = engine.current?.live; if (l) q.postMessage({ type: 'scout', id: ++ids.current, path, atM: l.d * f, leadM: Math.max(LEAD_M, l.v * LEAD_S), wind, params } satisfies ScoutIn); };
    const hear = ({ data: m }: MessageEvent<PlanOut>) => { if (m.type !== 'scouted' || m.id !== ids.current) return; const r = weigh(m.gainS, known.current); known.current = r.known; put(r.ask && m.way ? { on: path, way: m.way, gainS: m.gainS, partM: m.partM } : null); };
    let s = 0; q.addEventListener('message', hear); look();
    const t = setInterval(() => { const h = held.current, l = engine.current?.live; if (h && l && l.d * f > h.partM - TOO_LATE_M) stay(); if (++s % EVERY_S === 0 && !held.current) look(); }, 1000);
    return () => { q.removeEventListener('message', hear); clearInterval(t); };
  }, [on, worker, engine, path, lineM, wind, params, put, stay]);
  return { offer: on && offer?.on === path ? offer : null, stay };
}
