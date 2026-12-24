// src/ride/celestial.ts
// Where the sun and the moon stand over Copenhagen at an instant. Low-precision series (after
// Vladimir Agafonkin's SunCalc, the source of src/cyclist/solar.ts too): good to a fraction of a
// degree, which is far finer than anyone can see in the light of a street.

const RAD = Math.PI / 180, J2000 = 2_451_545;
const days = (t: Date) => t.getTime() / 86_400_000 - 0.5 + 2_440_588 - J2000;
const E = RAD * 23.4397;

export interface SkyBody { /** Degrees above the horizon. */ altitudeDeg: number; /** Compass azimuth, degrees. */ azimuthDeg: number }

const ra = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(l));
const dec = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(l));

function horizontal(d: number, lat: number, lon: number, r: number, dc: number): SkyBody {
  const H = RAD * (280.16 + 360.9856235 * d) + RAD * lon - r, phi = RAD * lat;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dc) + Math.cos(phi) * Math.cos(dc) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dc) * Math.cos(phi)); // from south, westward
  return { altitudeDeg: alt / RAD, azimuthDeg: (az / RAD + 180 + 360) % 360 };
}

function sunLongitude(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  return M + RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + RAD * 102.9372 + Math.PI;
}

export function sunAt(t: Date, lat: number, lon: number): SkyBody {
  const d = days(t), L = sunLongitude(d);
  return horizontal(d, lat, lon, ra(L, 0), dec(L, 0));
}

/** The moon, and how much of its disc is lit (0 new, 1 full). */
export function moonAt(t: Date, lat: number, lon: number): SkyBody & { lit: number } {
  const d = days(t), L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M), b = RAD * 5.128 * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
  const S = sunLongitude(d), rs = ra(S, 0), ds = dec(S, 0), rm = ra(l, b), dm = dec(l, b), sun = 149_598_000;
  const phi = Math.acos(Math.sin(ds) * Math.sin(dm) + Math.cos(ds) * Math.cos(dm) * Math.cos(rs - rm));
  const inc = Math.atan2(sun * Math.sin(phi), dist - sun * Math.cos(phi));
  return { ...horizontal(d, lat, lon, rm, dm), lit: (1 + Math.cos(inc)) / 2 };
}
