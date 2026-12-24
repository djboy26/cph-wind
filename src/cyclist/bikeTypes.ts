// src/cyclist/bikeTypes.ts
// The bike-type picker's table (PLAN.md step 6). Each type is a cruising speed in still air, the
// drag area the wind works on and a safe top speed; cyclist/speed.ts turns those into the speed at
// any headwind by solving the power balance. Drag areas are typical values, not measurements: an
// upright city bike catches more wind than a rider bent over a road bike.
//
// E-bike is its own row for a physical reason: the motor holds the cruising speed into a headwind
// until its 250 W run out, so wind costs battery rather than legs, and since the EU limit cuts it
// at 25 km/h a tailwind adds little.
//
// There is deliberately no rider-weight input. Mass enters only through rolling
// resistance, which is wind-independent, so it cancels out of the extra power a
// headwind costs entirely: a 70 kg and a 110 kg rider both lose 91.9 W to a 5 m/s
// headwind at 18 km/h.

import { DEFAULT_PARAMS, type CyclingParams } from "../routing/windRoute";

export type BikeType = "city" | "commuter" | "road" | "ebike";

export interface BikeTypeSpec {
  key: BikeType;
  label: string;
  /** Calm-air cruising speed, m/s. */
  baseSpeedMs: number;
  /** Drag area of rider and bike, m². */
  cdA: number;
  assisted: boolean;
  /** Ceiling on effective speed, m/s — bounds the tailwind gain. */
  maxSpeedMs: number;
}

export const BIKE_TYPES: readonly BikeTypeSpec[] = [
  { key: "city", label: "City bike", baseSpeedMs: 4.2, cdA: 0.46, assisted: false, maxSpeedMs: 7.0 },
  { key: "commuter", label: "Commuter", baseSpeedMs: 5.0, cdA: 0.4, assisted: false, maxSpeedMs: 8.5 },
  { key: "road", label: "Road bike", baseSpeedMs: 7.2, cdA: 0.32, assisted: false, maxSpeedMs: 11.0 },
  { key: "ebike", label: "E-bike", baseSpeedMs: 6.7, cdA: 0.42, assisted: true, maxSpeedMs: 7.0 },
];

/** Default first, adjust later. Also what an unknown stored value falls back to. */
export const DEFAULT_BIKE: BikeType = "commuter";

export function isBikeType(v: unknown): v is BikeType {
  return typeof v === "string" && BIKE_TYPES.some((b) => b.key === v);
}

export function specFor(key: BikeType): BikeTypeSpec {
  return BIKE_TYPES.find((b) => b.key === key) ?? BIKE_TYPES.find((b) => b.key === DEFAULT_BIKE)!;
}

/** The routing params for a bike type: DEFAULT_PARAMS with the per-type fields swapped. */
export function paramsFor(key: BikeType): CyclingParams {
  const b = specFor(key);
  return {
    ...DEFAULT_PARAMS,
    baseSpeedMs: b.baseSpeedMs,
    cdA: b.cdA,
    assisted: b.assisted,
    maxSpeedMs: b.maxSpeedMs,
  };
}

/** Cruising speed in whole km/h, for the footer control: 15, 18, 26, 24. */
export function kmhFor(key: BikeType): number {
  return Math.round(specFor(key).baseSpeedMs * 3.6);
}
