export type XY = [number, number];
/** Lambert's equal-area projection about one point, on a sphere, in kilometres. A square kilometre is as large in Norway as in Sicily. */
export function flat(lon0: number, lat0: number) {
  const d = Math.PI / 180, s0 = Math.sin(lat0 * d), c0 = Math.cos(lat0 * d);
  return (lon: number, lat: number): XY => { const l = (lon - lon0) * d, s = Math.sin(lat * d), c = Math.cos(lat * d), k = 6371 * Math.sqrt(2 / (1 + s0 * s + c0 * c * Math.cos(l))); return [k * c * Math.sin(l), k * (c0 * s - s0 * c * Math.cos(l))]; };
}
export interface Look { target: [number, number, number]; zoom: number; minZoom: number; maxZoom: number }
/** The view that fits a box of kilometres into what the panels leave free. */
export function frame([w, s, e, n]: [number, number, number, number], width: number, height: number, pad: { left: number; right: number; top: number; bottom: number }): Look {
  const across = Math.max(80, width - pad.left - pad.right), up = Math.max(80, height - pad.top - pad.bottom), zoom = Math.log2(Math.min(across / (e - w), up / (n - s))), k = 2 ** zoom;
  return { target: [(w + e) / 2 - (pad.left - pad.right) / 2 / k, (s + n) / 2 + (pad.top - pad.bottom) / 2 / k, 0], zoom, minZoom: zoom - 0.8, maxZoom: zoom + 5 };
}
