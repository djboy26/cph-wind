// src/api/geocode.ts
// Place search and the name of a point, from the map's own list (find.ts). Until December 2026 this asked
// photon.komoot.io, which turned out to refuse the app's preview addresses and to cut off a busy network.

import { finder, type Found } from "./find";

export type Place = Found;

/** Type-ahead place search. Returns [] for queries shorter than 2 letters. */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  if (query.trim().length < 2) return [];
  const { f, whole } = await finder();
  if (/\d/.test(query)) await whole.catch(() => {}); // without the numbers there is still the street
  signal?.throwIfAborted();
  return f.search(query);
}

/** Nearest address to a coordinate (for labelling a tapped/located point). */
export async function reverseGeocode(lat: number, lon: number, signal?: AbortSignal): Promise<string | null> {
  try {
    const { f, whole } = await finder(); await whole.catch(() => {});
    if (signal?.aborted) return null;
    const p = f.at(lat, lon); return p && (p.secondary ? `${p.primary}, ${p.secondary}` : p.primary);
  } catch {
    return null;
  }
}
