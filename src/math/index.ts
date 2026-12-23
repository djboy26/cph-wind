// src/math/index.ts
// Pure functions for wind resistance calculations.
// No side effects, no dependencies. All angles in degrees CW from north.

export interface LonLat {
  lon: number;
  lat: number;
}

export interface Wind {
  /** Wind speed at 10m height in m/s (Open-Meteo's reported value). */
  speedMs: number;
  /** Meteorological direction in degrees: the direction the wind blows FROM. */
  directionDeg: number;
  /** Optional gust speed in m/s. */
  gustMs?: number;
}

export interface SegmentResistance {
  /**
   * Wind component along the street A→B direction, in m/s.
   * Positive = cyclist faces headwind. Negative = tailwind.
   */
  headwindMs: number;
  /** Unsigned wind component perpendicular to the street, in m/s. */
  crosswindMs: number;
}

export interface AlongStreet {
  /** Compass direction (deg CW from N) the wind flows along this street segment. */
  angleDeg: number;
  /** Magnitude of wind component along the street, m/s (always ≥ 0). */
  magnitudeMs: number;
}

export interface CanyonGeometry {
  /** Mean adjacent building height, meters. 0 = no buildings nearby. */
  heightM: number;
  /** Street width between flanking buildings, meters. */
  widthM: number;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

/** 0 below a, 1 above b, C¹-smooth cubic between. */
function smoothstep(a: number, b: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
const URBAN_BL_CORRECTION = 0.6;

/**
 * Bearing from point A to point B, degrees CW from north, range [0, 360).
 * Applies cos(meanLat) correction for meridian convergence.
 */
export function bearing(a: LonLat, b: LonLat): number {
  const meanLat = ((a.lat + b.lat) / 2) * DEG;
  const dx = (b.lon - a.lon) * Math.cos(meanLat);
  const dy = b.lat - a.lat;
  let theta = Math.atan2(dx, dy) * RAD;
  if (theta < 0) theta += 360;
  return theta;
}

/** Componentwise midpoint of two coordinates. */
export function midpoint(a: LonLat, b: LonLat): LonLat {
  return {
    lon: (a.lon + b.lon) / 2,
    lat: (a.lat + b.lat) / 2,
  };
}

/** Convert 10m wind speed to approximate street-level wind (open-area assumption). */
export function streetLevelWind(speed10m: number): number {
  return speed10m * URBAN_BL_CORRECTION;
}

/**
 * Decompose wind into headwind (signed, along A→B) and crosswind (unsigned, perpendicular)
 * components for a cyclist travelling A→B.
 */
export function resistance(streetBearingDeg: number, wind: Wind): SegmentResistance {
  const v = streetLevelWind(wind.speedMs);
  const thetaTravel = ((wind.directionDeg + 180) % 360) * DEG;
  const Wx = v * Math.sin(thetaTravel);
  const Wy = v * Math.cos(thetaTravel);

  const thetaStreet = streetBearingDeg * DEG;
  const Sx = Math.sin(thetaStreet);
  const Sy = Math.cos(thetaStreet);

  const headwindMs = -(Wx * Sx + Wy * Sy);
  const crosswindMs = Math.abs(Wx * Sy - Wy * Sx);
  return { headwindMs, crosswindMs };
}

/**
 * Project wind onto street axis. Returns the compass direction wind flows
 * along the street and its scalar magnitude. Cyclist interpretation:
 * travelling in `angleDeg` direction yields a tailwind of `magnitudeMs`.
 */
export function alongStreetWind(streetBearingDeg: number, wind: Wind): AlongStreet {
  const v = streetLevelWind(wind.speedMs);
  const thetaTravel = ((wind.directionDeg + 180) % 360) * DEG;
  const Wx = v * Math.sin(thetaTravel);
  const Wy = v * Math.cos(thetaTravel);

  const thetaStreet = streetBearingDeg * DEG;
  const Sx = Math.sin(thetaStreet);
  const Sy = Math.cos(thetaStreet);

  const alongAB = Wx * Sx + Wy * Sy;
  if (alongAB >= 0) {
    return { angleDeg: streetBearingDeg, magnitudeMs: alongAB };
  }
  return {
    angleDeg: (streetBearingDeg + 180) % 360,
    magnitudeMs: -alongAB,
  };
}

/**
 * How a street with walls on both sides changes the open-air wind at rider height. λ = H/W.
 *
 * Along the street the wind gets weaker the deeper the street is: 1 with no walls, 0.54 at λ 0.5,
 * 0.40 at λ 1, about a third in the narrow lanes. Until December 2026 this factor grew with depth
 * (1 + 0.3 λ), which put as much wind in a lane as over the roofs. Three independent things say
 * otherwise (docs/decisions.md D8, scripts/wind/): the street speed OSPM uses for exactly these
 * streets, field measurements of street against roof wind, and an airflow simulation of single
 * streets and of three Copenhagen neighbourhoods from the laser scan. "Channelling" is about
 * direction: the wind follows the street. It is not a gain in speed.
 */
export function alongFactor(lambda: number): number {
  return 0.35 + 0.65 * Math.exp(-2.5 * Math.max(0, lambda));
}

/**
 * The part of the wind that blows across the street. Walls block it, and from about λ 0.4 the roof
 * wind drives a roller in the street, so at the ground the air comes back the other way (negative).
 * The roller reaches the ground best in streets about twice as wide as the houses are high and dies
 * out in deep lanes.
 */
export function crossFactor(lambda: number): number {
  const l = Math.max(0, lambda), t = smoothstep(0.3, 0.6, l);
  return (1 - t) * Math.exp(-2.5 * l) - t * 0.35 * Math.exp(-0.9 * Math.max(0, l - 0.5));
}

/**
 * The wind in one street, at rider height, from the forecast's 10 m wind.
 *
 * The forecast is brought down to rider height by streetLevelWind() first, so both factors are
 * relative to what blows over open ground (a bridge, the harbour front). The result is split along
 * and across the street, each part gets its factor, and the two are put together again: the wind
 * turns towards the street's axis and never gets stronger than in the open.
 */
export function canyonModifiedWind(
  streetBearingDeg: number,
  canyon: CanyonGeometry,
  ambientWind: Wind,
): Wind {
  const lambda = canyon.widthM > 0 ? canyon.heightM / canyon.widthM : 0;

  // The single point where the 10 m → rider-height reduction is applied on the
  // canyon path. resistance() and alongStreetWind() each apply it themselves and
  // neither of them calls this function, so it lands exactly once per code path.
  // Anything that starts routing through canyonModifiedWind must drop its own
  // streetLevelWind() call or the wind ends up at 0.36 × ambient.
  const v = streetLevelWind(ambientWind.speedMs);

  if (lambda <= 0 || ambientWind.speedMs <= 0) {
    return {
      speedMs: v,
      directionDeg: ambientWind.directionDeg,
      gustMs: ambientWind.gustMs !== undefined ? streetLevelWind(ambientWind.gustMs) : undefined,
    };
  }

  const thetaTravel = ((ambientWind.directionDeg + 180) % 360) * DEG;
  const Wx = v * Math.sin(thetaTravel);
  const Wy = v * Math.cos(thetaTravel);

  const thetaStreet = streetBearingDeg * DEG;
  const Sx = Math.sin(thetaStreet);
  const Sy = Math.cos(thetaStreet);

  const wAlong = Wx * Sx + Wy * Sy;
  const wCrossX = Wx - wAlong * Sx;
  const wCrossY = Wy - wAlong * Sy;
  const along = alongFactor(lambda), across = crossFactor(lambda);

  const modX = wAlong * along * Sx + wCrossX * across;
  const modY = wAlong * along * Sy + wCrossY * across;

  const speedMs = Math.sqrt(modX * modX + modY * modY);
  if (speedMs < 1e-6) {
    return { speedMs: 0, directionDeg: ambientWind.directionDeg, gustMs: ambientWind.gustMs };
  }

  const travelDeg = (Math.atan2(modX, modY) * RAD + 360) % 360;
  const directionDeg = (travelDeg + 180) % 360;
  const gustScale = speedMs / ambientWind.speedMs;

  return {
    speedMs,
    directionDeg,
    gustMs: ambientWind.gustMs !== undefined ? ambientWind.gustMs * gustScale : undefined,
  };
}

export type GeometrySource = 'measured' | 'partial' | 'fallback';

export interface StreetCrossSection {
  widthM: number;
  leftDistM: number;
  rightDistM: number;
  leftHeightM: number;
  rightHeightM: number;
  laneOffsetsM: number[];
}

export interface LaneWind {
  offsetM: number;
  speedMs: number;
  /** Compass direction (deg CW from N) the wind flows at this lane. */
  flowDeg: number;
  /** Canyon-scaled gust speed at this lane, m/s (undefined if no gust reported). */
  gustMs?: number;
}

export interface SegmentInput {
  lon: number;
  lat: number;
  bearingDeg: number;
  segmentLengthM: number;
  widthM: number;
  leftDistM: number;
  rightDistM: number;
  leftHeightM: number;
  rightHeightM: number;
  canyonH: number;
  canyonW: number;
  laneOffsetsM: number[];
  geometrySource: GeometrySource;
}

const MPER_DEG_LAT = 111_000;

/** Lateral offset in meters (+ = right of travel) from midpoint lon/lat. */
export function offsetLonLat(mid: LonLat, bearingDeg: number, offsetM: number): LonLat {
  const brgRad = bearingDeg * DEG;
  const mPerDegLon = MPER_DEG_LAT * Math.cos(mid.lat * DEG);
  const eastM = offsetM * Math.cos(brgRad);
  const northM = -offsetM * Math.sin(brgRad);
  return {
    lon: mid.lon + eastM / mPerDegLon,
    lat: mid.lat + northM / MPER_DEG_LAT,
  };
}

/** Offset along street bearing from midpoint (for flow animation). */
export function offsetAlongBearing(mid: LonLat, bearingDeg: number, alongM: number): LonLat {
  const brgRad = bearingDeg * DEG;
  const mPerDegLon = MPER_DEG_LAT * Math.cos(mid.lat * DEG);
  const eastM = Math.sin(brgRad) * alongM;
  const northM = Math.cos(brgRad) * alongM;
  return {
    lon: mid.lon + eastM / mPerDegLon,
    lat: mid.lat + northM / MPER_DEG_LAT,
  };
}

function wallHeightAtOffset(cross: StreetCrossSection, offsetM: number): number {
  const span = cross.leftDistM + cross.rightDistM;
  if (span <= 0) return (cross.leftHeightM + cross.rightHeightM) / 2;
  const t = (offsetM + cross.leftDistM) / span;
  const clamped = Math.max(0, Math.min(1, t));
  return cross.leftHeightM * (1 - clamped) + cross.rightHeightM * clamped;
}

function laneLocalCanyon(cross: StreetCrossSection, offsetM: number): CanyonGeometry {
  const distLeft = cross.leftDistM + offsetM;
  const distRight = cross.rightDistM - offsetM;
  const localWidth = Math.max(distLeft, 0.5) + Math.max(distRight, 0.5);
  const heightM = wallHeightAtOffset(cross, offsetM);
  return { heightM, widthM: localWidth };
}

function windToFlowDeg(wind: Wind): number {
  return (wind.directionDeg + 180) % 360;
}

/**
 * Compute modified wind at a single lateral lane position using lane-local
 * canyon geometry (asymmetric walls, position-dependent width and height).
 */
export function asymmetricCanyonWindAtLane(
  streetBearingDeg: number,
  cross: StreetCrossSection,
  offsetM: number,
  ambientWind: Wind,
): LaneWind {
  const canyon = laneLocalCanyon(cross, offsetM);
  const modified = canyonModifiedWind(streetBearingDeg, canyon, ambientWind);
  return {
    offsetM,
    speedMs: modified.speedMs,
    flowDeg: windToFlowDeg(modified),
    gustMs: modified.gustMs,
  };
}

/** Compute wind vectors for all lane sample points on a segment. */
export function computeSegmentLanes(
  segment: SegmentInput,
  ambientWind: Wind,
): LaneWind[] {
  const cross: StreetCrossSection = {
    widthM: segment.widthM,
    leftDistM: segment.leftDistM,
    rightDistM: segment.rightDistM,
    leftHeightM: segment.leftHeightM,
    rightHeightM: segment.rightHeightM,
    laneOffsetsM: segment.laneOffsetsM,
  };
  return segment.laneOffsetsM.map((offsetM) =>
    asymmetricCanyonWindAtLane(segment.bearingDeg, cross, offsetM, ambientWind),
  );
}

/** Center-lane wind (lane index 2) for summary / single-arrow mode. */
export function computeSegmentCenterWind(segment: SegmentInput, ambientWind: Wind): LaneWind {
  const centerOffset = segment.laneOffsetsM[2] ?? 0;
  const cross: StreetCrossSection = {
    widthM: segment.widthM,
    leftDistM: segment.leftDistM,
    rightDistM: segment.rightDistM,
    leftHeightM: segment.leftHeightM,
    rightHeightM: segment.rightHeightM,
    laneOffsetsM: segment.laneOffsetsM,
  };
  return asymmetricCanyonWindAtLane(segment.bearingDeg, cross, centerOffset, ambientWind);
}