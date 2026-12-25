// src/lae/comfort.ts
// How warm a pavement feels: the hour's air, the wind of the street, and whether the sun reaches it.
// Everything here is worked out, nothing is measured on the pavement, so every number that comes out of
// it is shown with an asterisk.
//
// Radiation, step by step:
//   clear sky    G0 = 910 sin h - 30 W/m2 on the flat                     (Kasten & Czeplak 1980)
//   cloud N      G = G0 (1 - 0.75 N^3.4), of which D = G (0.3 + 0.7 N^2) is diffuse     (the same)
//   body         Tmrt from beam, sky, walls and ground, half the view up and half down  (VDI 3787-2)
// Walls and ground are taken as warm as the air. A wall that has stood in the sun all day is warmer, so
// sunny spots are, if anything, a little better than said.

import { utciFor } from './utci';

const RAD = Math.PI / 180, SIGMA = 5.670374e-8, ABSORBS = 0.7, EMITS = 0.97, WALL_ALBEDO = 0.25, GROUND_ALBEDO = 0.15, ZERO_C = 273.15;

/**
 * The street model gives the wind where a person is (about 1.5 m up); UTCI wants the 10 m wind of an open field that
 * would give as much. With UTCI's own profile, ln(z / 0.01), that is a factor 1.38.
 */
export const TO_10M = Math.log(10 / 0.01) / Math.log(1.5 / 0.01);

export interface Air { tempC: number; humidityPct: number; /** 0..1 */ cloud: number }

/** Sunlight on flat open ground, W/m2: the beam, and what the sky spreads. */
export function sunlight(altitudeDeg: number, cloud: number): { beam: number; diffuse: number } {
  const s = Math.sin(altitudeDeg * RAD), G = Math.max(0, 910 * s - 30) * (1 - 0.75 * Math.pow(cloud, 3.4)), D = Math.min(G, G * (0.3 + 0.7 * cloud * cloud));
  return { beam: G - D, diffuse: D };
}

/** Share of a standing body's surface that the beam falls on. VDI 3787-2. */
const facing = (altitudeDeg: number) => 0.308 * Math.cos(altitudeDeg * (0.998 - (altitudeDeg * altitudeDeg) / 50000) * RAD);

/** Mean radiant temperature less the air's, K, for a spot that sees `sky` (0..1) of the sky, in the sun or not. */
export function radiantFor(air: Air, altitudeDeg: number): (sky: number, sunny: boolean) => number {
  const { beam, diffuse } = sunlight(altitudeDeg, air.cloud), Ta = air.tempC + ZERO_C, black = SIGMA * Ta ** 4, sinH = Math.sin(Math.max(altitudeDeg, 0.5) * RAD), straight = Math.min(1100, beam / sinH);
  const e = 6.112 * Math.exp((17.62 * air.tempC) / (243.12 + air.tempC)) * (air.humidityPct / 100), emits = Math.min(1, (0.82 - 0.25 * Math.pow(10, -0.0945 * e)) * (1 + 0.21 * Math.pow(air.cloud, 2.5)));
  return (sky, sunny) => {
    // Between houses the walls see about half of what an open field gets, and the ground its own share of sky and, in the sun, the beam.
    const walls = WALL_ALBEDO * 0.5 * (beam + diffuse) * sky, ground = GROUND_ALBEDO * (diffuse * sky + (sunny ? beam : 0));
    const long = 0.5 * (sky * emits + (1 - sky)) * black + 0.5 * black, short = 0.5 * (sky * diffuse + (1 - sky) * walls) + 0.5 * ground + (sunny ? facing(altitudeDeg) * straight : 0);
    return Math.pow((long + (ABSORBS / EMITS) * short) / SIGMA, 0.25) - Ta;
  };
}

/** Felt temperature, deg C, under one hour's air and sun, asked spot by spot: its wind (m/s, at the person), the sky it sees, sun or not. */
export function feltFor(air: Air, altitudeDeg: number): (windMs: number, sky: number, sunny: boolean) => number {
  const u = utciFor(air.tempC, air.humidityPct), r = radiantFor(air, altitudeDeg);
  return (windMs, sky, sunny) => u(windMs * TO_10M, r(sky, sunny));
}
