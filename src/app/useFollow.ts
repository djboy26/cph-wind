// src/app/useFollow.ts
// Rides along for real: the phone's position is put on the planned way, the screen stays awake, and
// when the rider has clearly left the way a new one is asked for from where they are.

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { AppEngine } from '../ride/appEngine';
import { toXZ } from '../ride/geo';
import type { Track } from '../ride/nav';

export interface OnTrack { /** Distance along the way, m. */ d: number; /** Distance from it, m. */ off: number }

/** The nearest place on the way, looking first around where the rider was: a way that crosses itself must not throw them ahead. */
export function putOn(t: Pick<Track, 'pts' | 's' | 'lengthM'>, x: number, z: number, was: number | null): OnTrack {
  const seek = (from: number, to: number): OnTrack => {
    let best: OnTrack = { d: 0, off: Infinity };
    for (let i = 0; i + 1 < t.s.length; i++) {
      if (t.s[i + 1] < from || t.s[i] > to) continue; const ax = t.pts[i * 2], az = t.pts[i * 2 + 1], dx = t.pts[i * 2 + 2] - ax, dz = t.pts[i * 2 + 3] - az, L2 = dx * dx + dz * dz || 1e-9, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), off = Math.hypot(x - ax - dx * u, z - az - dz * u);
      if (off < best.off) best = { d: t.s[i] + (t.s[i + 1] - t.s[i]) * u, off };
    }
    return best;
  };
  if (was !== null) { const near = seek(was - 60, was + 260); if (near.off < 40) return near; }
  return seek(0, t.lengthM);
}

const OFF_M = 45, OFF_FIXES = 4, FAR_M = 600;

export function useFollow(o: { on: boolean; track: Track | null; engine: RefObject<AppEngine | null>; onLost: (s: { lat: number; lon: number }) => void; onDenied: () => void }) {
  const [state, setState] = useState<'off' | 'wait' | 'blind' | 'on' | 'lost' | 'far'>('off'), latest = useRef(o), was = useRef<number | null>(null), off = useRef(0);
  useEffect(() => { latest.current = o; });
  useEffect(() => { was.current = null; off.current = 0; }, [o.track]);
  useEffect(() => {
    if (!o.on) return; queueMicrotask(() => setState('wait')); let lock: WakeLockSentinel | null = null, gone = false; const awake = () => { if (document.visibilityState === 'visible') void navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => { /* low battery */ }); }; awake(); document.addEventListener('visibilitychange', awake);
    let last: { x: number; z: number; t: number } | null = null, v = 0;
    const id = navigator.geolocation?.watchPosition((g) => {
      const { track, engine, onLost } = latest.current, e = engine.current; if (!track || !e) return; const [x, z] = toXZ(g.coords.longitude, g.coords.latitude), t = g.timestamp / 1000;
      const seen = g.coords.speed ?? (last && t > last.t ? Math.hypot(x - last.x, z - last.z) / (t - last.t) : 0); v += (Math.min(14, Math.max(0, seen)) - v) * 0.5; last = { x, z, t };
      const p = putOn(track, x, z, was.current); if (p.off > FAR_M && was.current === null) { setState('far'); return; }
      if (p.off > OFF_M + g.coords.accuracy * 0.5) { if (++off.current >= OFF_FIXES) { off.current = 0; setState('lost'); onLost({ lat: g.coords.latitude, lon: g.coords.longitude }); } return; }
      off.current = 0; if (was.current === null) e.seek(p.d); was.current = p.d; e.live = { d: p.d, v }; setState('on');
    }, (err) => { if (err.code === err.PERMISSION_DENIED) latest.current.onDenied(); else if (was.current === null) setState('blind'); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    if (id === undefined) latest.current.onDenied();
    return () => { gone = true; if (id !== undefined) navigator.geolocation.clearWatch(id); document.removeEventListener('visibilitychange', awake); void lock?.release(); setState('off'); };
  }, [o.on]);
  return { state };
}
