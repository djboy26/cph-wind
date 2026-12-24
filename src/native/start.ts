// src/native/start.ts
// The phone apps (Android and iPhone). The same page as on the web, carried inside the app with the
// whole city, so only the forecast needs a signal. Here the phone's own GPS, share sheet, back button
// and screen lock take the place of the browser's. Built by scripts/native.mjs, never part of the web build.

import { App } from '@capacitor/app';
import { Capacitor, CapacitorHttp, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { host } from '../host';
import { trim } from './forecast';

const WEB = 'https://cph-wind.vercel.app/', KEPT = 'medvind.forecast', AGENT = 'Medvind/1.0 (+https://github.com/djboy26/cph-wind)';

// ---- the forecast: our own service first, MET Norway itself if that is down, else the last one that came through
async function ask(url: string): Promise<unknown> {
  const r = await CapacitorHttp.get({ url, headers: { 'User-Agent': AGENT, Accept: 'application/json' }, connectTimeout: 7000, readTimeout: 9000 });
  if (r.status !== 200) throw new Error(`HTTP ${r.status}`); return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
}
host.wind = async (query) => {
  for (const url of [`${WEB}api/wind?${query}`, `https://api.met.no/weatherapi/locationforecast/2.0/compact?${query}`]) {
    try { const d = await ask(url); if (!trim(d, Date.now())) throw new Error('no forecast in the answer'); try { localStorage.setItem(KEPT, JSON.stringify(d)); } catch { /* full */ } return d; } catch (e) { console.warn('forecast', url.split('?')[0], e); }
  }
  let old: unknown = null; try { old = trim(JSON.parse(localStorage.getItem(KEPT) ?? 'null'), Date.now()); } catch { /* unreadable */ }
  if (old) return old; throw new Error('No forecast and none kept');
};

// ---- links and sharing
host.base = () => WEB; host.flatMap = null;
// Where the page reaches behind the clock its own panel is the background; an older Android WebView stops short of it, and there the strip is painted to match.
const Strip = registerPlugin<{ paint: (o: { color: string }) => Promise<void> }>('Strip');
host.tone = (dark) => { void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).then(() => (Capacitor.getPlatform() === 'android' ? Strip.paint({ color: dark ? '#0f1820' : '#ffffff' }) : undefined)); };
host.share = async (m) => { await Share.share({ ...m, dialogTitle: m.title }); };
void App.addListener('appUrlOpen', ({ url }) => { const i = url.indexOf('#'); if (i >= 0) host.open(url.slice(i)); });
void App.addListener('backButton', () => { if (!host.back()) void App.minimizeApp(); });

// ---- the phone's own GPS, in the shape the browser's has
type Fix = { coords: { latitude: number; longitude: number; accuracy: number; speed: number | null; heading: number | null; altitude: number | null; altitudeAccuracy: number | null | undefined }; timestamp: number };
const pos = (p: Fix) => p as unknown as GeolocationPosition, no = (e: unknown, code: 1 | 2) => ({ code, message: String(e), PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }) as GeolocationPositionError;
/** Asks for leave where it is missing. With location switched off the phone answers with an error instead; then the call itself follows, and Android offers to switch it on. */
const allowed = async () => { let p; try { p = await Geolocation.checkPermissions(); } catch { return true; } if (p.location !== 'granted' && p.coarseLocation !== 'granted') p = await Geolocation.requestPermissions({ permissions: ['location'] }); return p.location === 'granted' || p.coarseLocation === 'granted'; };
/** The plugin's own codes: 0003 is a no from the person, the rest is a phone that cannot tell. */
const why = (e: unknown) => no(e, /0003$/.test(String((e as { code?: string } | null)?.code)) ? 1 : 2);
interface Watch { id: string | null; over: boolean; again?: ReturnType<typeof setTimeout> }
let next = 1; const watches = new Map<number, Watch>();
const gps: Geolocation_ = {
  getCurrentPosition(ok, fail, o) { void (async () => { try { if (!(await allowed())) { fail?.(no('denied', 1)); return; } ok(pos(await Geolocation.getCurrentPosition({ enableHighAccuracy: o?.enableHighAccuracy, timeout: o?.timeout }))); } catch (e) { fail?.(why(e)); } })(); },
  watchPosition(ok, fail, o) {
    const id = next++, w: Watch = { id: null, over: false }; watches.set(id, w);
    const stop = () => { if (w.id) void Geolocation.clearWatch({ id: w.id }).catch(() => { /* gone already */ }); w.id = null; };
    // A watch that failed is over. Look quietly every few seconds whether location is back on, and start another.
    const failed = (e: unknown) => { if (w.over) return; const err = why(e); fail?.(err); stop(); if (err.code !== 1) { clearTimeout(w.again); w.again = setTimeout(look, 3000); } };
    const look = () => { void Geolocation.checkPermissions().then(start, () => { if (!w.over) w.again = setTimeout(look, 3000); }); };
    const start = () => { if (!w.over) void Geolocation.watchPosition({ enableHighAccuracy: true, timeout: o?.timeout, maximumAge: o?.maximumAge, minimumUpdateInterval: 1000 }, (p, e) => { if (w.over) return; if (p) ok(pos(p)); else failed(e); }).then((q) => { if (w.over) void Geolocation.clearWatch({ id: q }); else w.id = q; }, failed); };
    void allowed().then((yes) => { if (yes) start(); else fail?.(no('denied', 1)); }, failed); return id;
  },
  clearWatch(id) { const w = watches.get(id); if (!w) return; w.over = true; clearTimeout(w.again); if (w.id) void Geolocation.clearWatch({ id: w.id }); watches.delete(id); },
};
type Geolocation_ = Pick<globalThis.Geolocation, 'getCurrentPosition' | 'watchPosition' | 'clearWatch'>;
Object.defineProperty(navigator, 'geolocation', { value: gps, configurable: true });

// ---- the screen stays on while riding
const lock = { request: async () => { await KeepAwake.keepAwake(); return { release: () => KeepAwake.allowSleep() } as unknown as WakeLockSentinel; } };
Object.defineProperty(navigator, 'wakeLock', { value: lock, configurable: true });

/** Takes the start picture away once the page has something of its own to show. */
export const shown = () => { requestAnimationFrame(() => requestAnimationFrame(() => { void SplashScreen.hide({ fadeOutDuration: 200 }); })); };
