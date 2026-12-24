import { describe, expect, it } from 'vitest';
import { buildTrack, meanHeadwind, nextManeuver, pointAt, roundM, smoothTrack, turnKind, windPhrase } from './nav';
import { toLonLat } from './geo';
import { bearing } from '../math';
import { edgeHeadwind, type RouteOption } from '../routing/windRoute';

// 200 m north on A, right for 150 m east on B, left for 100 m north on C.
const XZ: [number, number][] = [[0, 0], [0, -100], [0, -200], [150, -200], [150, -300]];
const WAYS = ['1', '1', '2', '3'];
const coords = XZ.map(([x, z]) => toLonLat(x, z));
const edges = WAYS.map((wayId, i) => {
  const [a, b] = [coords[i], coords[i + 1]];
  return { to: i + 1, lengthM: Math.hypot(XZ[i + 1][0] - XZ[i][0], XZ[i + 1][1] - XZ[i][1]), bearingDeg: bearing({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }), wayId, highway: 'residential' };
});
const route = { id: 'r', kind: 'shortest', coords, path: { nodes: [0, 1, 2, 3, 4], edges, distanceM: 450 }, metrics: {} } as unknown as RouteOption;
const names: Record<string, string> = { 1: 'A', 2: 'B', 3: 'C' };
const north = { speedMs: 5, directionDeg: 0 };
const t = buildTrack(route, north, (id) => names[id] ?? '');

describe('navigation', () => {
  it('finds the turns, their side, their street and their distance', () => {
    expect(t.lengthM).toBeCloseTo(450, 0);
    expect(t.maneuvers.map((m) => [m.kind, m.street, Math.round(m.atM)])).toEqual([
      ['straight', 'A', 0], ['right', 'B', 200], ['left', 'C', 350], ['arrive', '', 450],
    ]);
  });

  it('puts the planner\'s own wind on every stretch', () => {
    edges.forEach((e, i) => expect(t.head[i]).toBeCloseTo(edgeHeadwind(e as never, north), 6));
    expect(t.maneuvers[0].headwindMs).toBeCloseTo(3, 2); // north into a 5 m/s northerly, 0.6 at rider height
    expect(Math.abs(t.maneuvers[1].headwindMs)).toBeLessThan(0.05); // east: pure crosswind
    expect(meanHeadwind(t, 100, 300)).toBeCloseTo(1.5, 1);
  });

  it('gives one air velocity that explains the headwind on every stretch', () => {
    for (const dir of [0, 70, 160, 245, 330]) {
      const canyon = { heightM: 18, widthM: 16 };
      const r = { ...route, path: { ...route.path, edges: edges.map((e) => ({ ...e, canyon })) } } as unknown as RouteOption;
      const q = buildTrack(r, { speedMs: 7, directionDeg: dir }, () => '');
      for (let i = 0; i + 1 < q.s.length; i++) {
        const p = pointAt(q, q.s[i] + 1);
        expect(-(q.air[i * 2] * p.dx + q.air[i * 2 + 1] * p.dz)).toBeCloseTo(q.head[i], 1);
      }
    }
  });

  it('counts down to the next turn', () => {
    expect(nextManeuver(t, 150)).toMatchObject({ m: { kind: 'right' } });
    expect(nextManeuver(t, 150).inM).toBeCloseTo(50, 0);
    expect(nextManeuver(t, 449).m.kind).toBe('arrive');
  });

  it('walks the line and rounds corners without losing its length', () => {
    const p = pointAt(t, 250);
    expect([p.x, p.z]).toEqual([expect.closeTo(50, 0), expect.closeTo(-200, 0)]);
    const q = smoothTrack(t);
    expect(q.lengthM).toBeGreaterThan(440); expect(q.lengthM).toBeLessThan(450);
    for (let d = 0; d < q.lengthM - 1; d += 1) {
      const a = pointAt(q, d), b = pointAt(q, d + 1);
      expect(a.dx * b.dx + a.dz * b.dz).toBeGreaterThan(0.75); // never more than about 40 degrees in a metre
    }
  });

  it('names turns and distances plainly', () => {
    expect([10, 40, 90, 150, -40, -90, -150].map(turnKind)).toEqual(['straight', 'slight-right', 'right', 'sharp-right', 'slight-left', 'left', 'sharp-left']);
    expect([3, 47, 123, 1440].map(roundM)).toEqual(['5 m', '45 m', '120 m', '1.4 km']);
    expect(windPhrase(3, 420)).toBe('Headwind for 420 m');
    expect(windPhrase(0.1, 80)).toBe('Little wind along the street for 80 m');
  });
});
