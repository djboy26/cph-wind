// src/ride/geo.ts
// Ride mode works in metres on a flat plane: +x east, +y up, -z north, origin at ORIGIN.
// Over the 7 km the ride covers, the equirectangular plane is within 1e-3 of true distances.

export const ORIGIN = { lon: 12.575, lat: 55.679 };
const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((ORIGIN.lat * Math.PI) / 180);

/** Side of a detail tile, metres. The same constant is in scripts/ride/build.py. */
export const TILE_M = 320;

export function toXZ(lon: number, lat: number): [number, number] {
  return [(lon - ORIGIN.lon) * M_PER_DEG_LON, -(lat - ORIGIN.lat) * M_PER_DEG_LAT];
}

export function toLonLat(x: number, z: number): [number, number] {
  return [ORIGIN.lon + x / M_PER_DEG_LON, ORIGIN.lat - z / M_PER_DEG_LAT];
}

/** Compass bearing (deg clockwise from north) to a unit vector on the plane. */
export function bearingToXZ(deg: number): [number, number] {
  const r = (deg * Math.PI) / 180;
  return [Math.sin(r), -Math.cos(r)];
}

/** Compass bearing of a plane vector, [0, 360). */
export function xzToBearing(x: number, z: number): number {
  return ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
}
