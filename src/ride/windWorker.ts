// src/ride/windWorker.ts
// The map's own arrows, for the 3D view. Loads the same segment tiles, places them with the
// same lattice (src/layers/FlowLineLayer.ts) and gives them the same canyon wind and the same
// bands. Nothing about the wind is decided here.

import { dataUrl } from '../data/base';
import { buildLattice, colourLattice, type LatticePoint } from '../layers/lattice';
import type { RawSegment } from '../layers/buildWindArrows';
import { computeSegmentCenterWind, offsetAlongBearing, type GeometrySource, type Wind } from '../math';
import { shelterRatio, windBandIndex } from '../cyclist/windCategory';
import { toLonLat, toXZ } from './geo';

type SegTuple = [number, number, number, number, number, number, number, number, number, string | number | null, number?, number?];
const GEOM: GeometrySource[] = ['measured', 'partial', 'fallback'];

/** [x, z, flowRad, band, alpha, phase] per arrow. */
export const ARROW_STRIDE = 6;
/** [x, z, bearingRad, length, left, right, flowRad, speed] per street piece. */
export const FIELD_STRIDE = 8;

export type WindIn =
  | { type: 'load'; box: [number, number, number, number] }
  | { type: 'wind'; wind: Wind }
  | { type: 'lattice'; id: string; pitch: number; box: [number, number, number, number] };
export type WindOut =
  | { type: 'loaded'; segments: number }
  | { type: 'field'; data: Float32Array }
  | { type: 'arrows'; id: string; pitch: number; data: Float32Array };

const ctx = self as unknown as Worker;
let segs: (RawSegment & { x: number; z: number })[] = [];
let wind: Wind | null = null;
const lattices = new Map<string, { pitch: number; pts: LatticePoint[] }>();

function decode(t: SegTuple): RawSegment & { x: number; z: number } {
  const [lon, lat, bearingDeg, segmentLengthM, leftDistM, rightDistM, leftHeightM, rightHeightM, src, wayId, startM, classRank] = t;
  const [x, z] = toXZ(lon, lat), widthM = leftDistM + rightDistM;
  return { x, z, lon, lat, bearingDeg, segmentLengthM, leftDistM, rightDistM, leftHeightM, rightHeightM, widthM, canyonW: widthM, canyonH: (leftHeightM + rightHeightM) / 2, laneOffsetsM: [0, 0, 0, 0, 0], geometrySource: GEOM[src] ?? 'fallback', wayId: wayId ?? undefined, startM: startM ?? 0, classRank: classRank ?? 3 };
}

async function load(box: [number, number, number, number]) {
  const idx = await (await fetch(dataUrl('segtiles/index.json'))).json() as { tileDeg: number; minLon: number; minLat: number; tiles: string[] };
  const have = new Set(idx.tiles);
  const [w, n] = toLonLat(box[0], box[1]), [e, s] = toLonLat(box[2], box[3]);
  const col = (v: number) => Math.floor((v - idx.minLon) / idx.tileDeg), row = (v: number) => Math.floor((v - idx.minLat) / idx.tileDeg);
  const keys: string[] = [];
  for (let c = col(w); c <= col(e); c++) for (let r = row(s); r <= row(n); r++) if (have.has(`${c}_${r}`)) keys.push(`${c}_${r}`);
  const got = await Promise.all(keys.map(async (k) => (await (await fetch(dataUrl(`segtiles/${k}.json`))).json() as SegTuple[]).map(decode)));
  segs = got.flat().filter((q) => q.x > box[0] && q.x < box[2] && q.z > box[1] && q.z < box[3]);
  ctx.postMessage({ type: 'loaded', segments: segs.length } satisfies WindOut);
}

const RAD = Math.PI / 180;

function field() {
  if (!wind) return;
  const out = new Float32Array(segs.length * FIELD_STRIDE);
  segs.forEach((q, i) => {
    const c = computeSegmentCenterWind(q, wind!);
    out.set([q.x, q.z, q.bearingDeg * RAD, q.segmentLengthM, q.leftDistM, q.rightDistM, c.flowDeg * RAD, c.speedMs], i * FIELD_STRIDE);
  });
  ctx.postMessage({ type: 'field', data: out } satisfies WindOut, [out.buffer]);
}

function arrows(id: string) {
  const l = lattices.get(id);
  if (!l || !wind) return;
  const ambient = wind.speedMs;
  const lines = colourLattice(l.pts, wind, l.pitch, 1);
  const out = new Float32Array(lines.length * ARROW_STRIDE);
  lines.forEach((a, i) => {
    let p = offsetAlongBearing({ lon: a.lon, lat: a.lat }, a.bearingDeg, a.baseAlongM);
    if (a.baseCrossM) p = offsetAlongBearing(p, a.bearingDeg + 90, a.baseCrossM);
    const [x, z] = toXZ(p.lon, p.lat);
    out.set([x, z, a.flowDeg * RAD, windBandIndex(shelterRatio(a.speedMs, ambient)), a.alpha, a.phase], i * ARROW_STRIDE);
  });
  ctx.postMessage({ type: 'arrows', id, pitch: l.pitch, data: out } satisfies WindOut, [out.buffer]);
}

ctx.onmessage = async (e: MessageEvent<WindIn>) => {
  const m = e.data;
  if (m.type === 'load') { await load(m.box); field(); }
  if (m.type === 'wind') { wind = m.wind; if (segs.length) { field(); for (const id of lattices.keys()) arrows(id); } }
  if (m.type === 'lattice') {
    const [x0, z0, x1, z1] = m.box;
    lattices.set(m.id, { pitch: m.pitch, pts: buildLattice(segs.filter((q) => q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1), m.pitch) });
    arrows(m.id);
  }
};
