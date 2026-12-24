// src/host.ts
// What the page needs from whatever it runs in. A browser is the default; the phone apps swap in
// the phone's own ways of doing the same things (src/native/start.ts) before the app is drawn.

export interface Host {
  /** The forecast, exactly as MET Norway writes it. */
  wind: (query: string, signal?: AbortSignal) => Promise<unknown>;
  /** The address a shared trip opens at, without the trip. */
  base: () => string;
  /** Hands a trip to someone. True when the phone's own sheet took it, false to copy the link instead. */
  share: ((m: { title: string; text: string; url: string }) => Promise<void>) | null;
  /** The flat map, where this host has one. */
  flatMap: string | null;
  /** Tells the phone whether the top of the screen is dark, so the clock up there stays readable. */
  tone: (dark: boolean) => void;
  /** Set by the app: goes one step back. False when there is nothing left to go back from. */
  back: () => boolean;
  /** Set by the app: opens the trip in a link's hash. */
  open: (hash: string) => void;
}

export const host: Host = {
  wind: async (query, signal) => {
    const r = await fetch(`/api/wind?${query}`, { signal });
    if (!r.ok) throw new Error(`Wind service returned ${r.status}: ${await r.text()}`);
    return r.json();
  },
  base: () => location.origin + location.pathname,
  share: null,
  flatMap: '/map.html',
  tone: () => {},
  back: () => false,
  open: () => {},
};
