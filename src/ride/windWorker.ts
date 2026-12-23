// src/ride/windWorker.ts
// The map's own arrows, for the 3D view. Loads the same segment tiles, places them with the
// same lattice (src/layers/FlowLineLayer.ts) and gives them the same canyon wind and the same
// bands. Nothing about the wind is decided here.

import { dataUrl } from '../data/base';
import { buildLattice, colourLattice, type LatticePoint } from '../layers/lattice';
import type { RawSegment } from '../layers/buildWindArrows';
import { computeSegmentCenterWind, offsetAlongBearing, type GeometrySource, type Wind } from '../math';
import { shelterRatio, windBandIndex } from '../cyclist/windCategory';
import { toXZ } from './geo';
import { readPack } from './pack';

const GEOM: GeometrySource[] = ['measured', 'partial', 'fallback'];

/** [x, z, flowRad, band, alpha, phase] per arrow. */
export const ARROW_STRIDE = 6;
/** [x, z, bearingRad, length, left, right, flowRad, speed] per street piece. */
export const FIELD_STRIDE = 8;

export type WindIn =
  | { type: 'load'; box: [number, number, number, number]; /** Where the finer field (ribbons of air) is wanted; the whole box when left out. */ field?: [number, number, number, number] }
  | { type: 'wind'; wind: Wind }
  | { type: 'lattice'; id: string; pitch: number; box: [number, number, number, number]; /** Leaves out streets smaller than this class (0 arterial … 5 service). */ rank?: number; /** Only within so many metres of this line of x, z pairs. */ near?: { line: Float32Array; m: number } };
export type WindOut =
  | { type: 'loaded'; segments: number }
  | { type: 'field'; data: Float32Array }
  | { type: 'arrows'; id: string; pitch: number; data: Float32Array };

const ctx = self as unknown as Worker;
let segs: (RawSegment & { x: number; z: number })[] = [];
let wind: Wind | null = null, fieldBox: [number, number, number, number] | null = null;
const lattices = new Map<string, { pitch: number; pts: LatticePoint[] }>();

async function load(box: [number, number, number, number]) {
  const p = await readPack(dataUrl('app/wind.bin.gz')), lon = p.get('lon'), lat = p.get('lat'), way = p.get('way'), deg = p.get('deg'), len = p.get('len'), dist = p.get('dist'), h = p.get('h'), src = p.get('src'), start = p.get('start'), rank = p.get('rank'), n = lon.length;
  segs = [];
  for (let i = 0, a = 0, b = 0, w = 0; i < n; i++) {
    a += lon[i]; b += lat[i]; w += way[i]; const [x, z] = toXZ(a / 1e6, b / 1e6); if (x < box[0] || x > box[2] || z < box[1] || z > box[3]) continue;
    const leftDistM = dist[i] / 10, rightDistM = dist[n + i] / 10, leftHeightM = h[i] / 10, rightHeightM = h[n + i] / 10, widthM = leftDistM + rightDistM;
    segs.push({ x, z, lon: a / 1e6, lat: b / 1e6, bearingDeg: deg[i] / 10, segmentLengthM: len[i] / 10, leftDistM, rightDistM, leftHeightM, rightHeightM, widthM, canyonW: widthM, canyonH: (leftHeightM + rightHeightM) / 2, laneOffsetsM: [0, 0, 0, 0, 0], geometrySource: GEOM[src[i]] ?? 'fallback', wayId: w, startM: start[i] / 10, classRank: rank[i] });
  }
  ctx.postMessage({ type: 'loaded', segments: segs.length } satisfies WindOut);
}

const RAD = Math.PI / 180;

function field() {
  if (!wind) return;
  const [x0, z0, x1, z1] = fieldBox ?? [-1e9, -1e9, 1e9, 1e9], mine = segs.filter((q) => q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1), out = new Float32Array(mine.length * FIELD_STRIDE);
  mine.forEach((q, i) => {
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

/** Is a place within m metres of the line? Asked through a grid of 40 m squares. */
function corridor(line: Float32Array, m: number) {
  const G = 40, k = Math.ceil(m / G), set = new Set<number>(), key = (x: number, z: number) => (Math.floor(x / G) + 4096) * 8192 + Math.floor(z / G) + 4096;
  for (let i = 0; i < line.length; i += 2) for (let a = -k; a <= k; a++) for (let b = -k; b <= k; b++) if (Math.hypot(a, b) <= k) set.add(key(line[i] + a * G, line[i + 1] + b * G));
  return (x: number, z: number) => set.has(key(x, z));
}

ctx.onmessage = async (e: MessageEvent<WindIn>) => {
  const m = e.data;
  if (m.type === 'load') { fieldBox = m.field ?? null; await load(m.box); field(); }
  if (m.type === 'wind') { wind = m.wind; if (segs.length) { field(); for (const id of lattices.keys()) arrows(id); } }
  if (m.type === 'lattice') {
    const [x0, z0, x1, z1] = m.box;
    const close = m.near ? corridor(m.near.line, m.near.m) : null, top = m.rank ?? 9;
    lattices.set(m.id, { pitch: m.pitch, pts: buildLattice(segs.filter((q) => q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1 && ((q.classRank ?? 3) <= top || !!close?.(q.x, q.z))), m.pitch) });
    arrows(m.id);
  }
};
