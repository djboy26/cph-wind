// src/ride/physics.ts
// What the wind does to the rider. A person holds power, not speed, so the bike is
// integrated from a power balance and the speed is whatever the wind leaves:
//
//   m v' = P/v - 1/2 rho CdA |v + h|(v + h) - Crr m g          h = headwind, + against
//
// The constants are the router's (src/cyclist/bikeTypes.ts: CdA 0.40 m2, 90 kg, 18 km/h in
// still air), so a street that is slow on the map is slow under the wheels. The steady state
// is pinned in physics.test.ts against the exact constant-power solve.

export const RHO = 1.225; // kg/m3
export const G = 9.81; // m/s2

export interface Rider {
  /** Drag area, m2. */
  cdA: number;
  /** Rider and bike, kg. */
  massKg: number;
  /** Rolling resistance coefficient. */
  crr: number;
}

export const CITY_RIDER: Rider = { cdA: 0.4, massKg: 90, crr: 0.005 };
/** The router's city pace in still air, m/s (18 km/h). */
export const CITY_PACE_MS = 5;

/** Drag and rolling force against the rider, N. A tailwind faster than the bike pushes. */
export function resistN(v: number, headwindMs: number, r: Rider = CITY_RIDER): number {
  const air = v + headwindMs;
  const roll = v > 0.01 ? r.crr * r.massKg * G : 0;
  return 0.5 * RHO * r.cdA * air * Math.abs(air) + roll;
}

/** Power at the wheel to hold speed v against headwind h, W. */
export function powerFor(v: number, headwindMs = 0, r: Rider = CITY_RIDER): number {
  return resistN(v, headwindMs, r) * v;
}

/** The speed a rider holding P watts settles at, m/s (bisection on a monotone balance). */
export function steadySpeed(powerW: number, headwindMs: number, r: Rider = CITY_RIDER): number {
  let lo = 0.01, hi = 30;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (powerFor(mid, headwindMs, r) > powerW) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The gradient that would cost the same extra power in still air, as a fraction: the hill
 * that isn't there. Negative with a tailwind.
 */
export function equivalentGrade(v: number, headwindMs: number, r: Rider = CITY_RIDER): number {
  if (v < 0.5) return 0;
  return (resistN(v, headwindMs, r) - resistN(v, 0, r)) / (r.massKg * G);
}

export interface Controls {
  /** Pedal power, W (0 = coasting). */
  powerW: number;
  /** Brake, 0..1. */
  brake: number;
}

const MAX_PEDAL_N = 190; // standing start: force is limited by leg and grip, not by power
const MAX_BRAKE_MS2 = 4.2;

/** One step of the bike's speed, m/s. dt is split so a slow frame stays stable. */
export function stepSpeed(v: number, c: Controls, headwindMs: number, dt: number, r: Rider = CITY_RIDER): number {
  const n = Math.max(1, Math.ceil(dt / 0.02));
  const h = dt / n;
  let u = v;
  for (let i = 0; i < n; i++) {
    const drive = c.powerW > 0 ? Math.min(MAX_PEDAL_N, c.powerW / Math.max(u, 0.3)) : 0;
    const a = (drive - resistN(u, headwindMs, r)) / r.massKg - c.brake * MAX_BRAKE_MS2;
    u = Math.max(0, u + a * h);
  }
  return u;
}
