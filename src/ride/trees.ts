// src/ride/trees.ts
// One street lime, grown by rule: a trunk that forks and forks again. In winter it is that and
// its twigs; in leaf the same twigs carry leaves. Far away the tree is a picture of itself.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Season = 'bare' | 'leaf' | 'autumn';
export const seasonOf = (month: number, day: number): Season => (month < 3 || month === 11 || (month === 10 && day > 12) || (month === 3 && day < 22) ? 'bare' : month >= 9 ? 'autumn' : 'leaf');

interface Limb { a: THREE.Vector3; b: THREE.Vector3; r0: number; r1: number; level: number }
interface Tip { p: THREE.Vector3; d: THREE.Vector3; s: number }

function rng(seed: number) { let s = seed; return () => ((s = (s * 48271) % 2147483647) / 2147483647); }

function grow(depth: number): { limbs: Limb[]; tips: Tip[] } {
  const R = rng(90210), limbs: Limb[] = [], tips: Tip[] = [], up = new THREE.Vector3(0, 1, 0);
  const branch = (p: THREE.Vector3, d: THREE.Vector3, len: number, r: number, level: number) => {
    const n = level === 0 ? 5 : 3, taper = level === 0 ? 0.5 : 0.62; let q = p.clone(), dir = d.clone(), rad = r;
    for (let i = 0; i < n; i++) {
      dir = dir.clone().add(new THREE.Vector3(R() - 0.5, (R() - 0.35) * 0.6, R() - 0.5).multiplyScalar(level === 0 ? 0.07 : 0.3)).normalize();
      const e = q.clone().addScaledVector(dir, len / n), r1 = rad * Math.pow(taper, 1 / n);
      limbs.push({ a: q, b: e, r0: rad, r1, level });
      if (level < depth && (level > 0 || i >= 2)) {
        const kids = level === 0 ? 2 + (i > 2 ? 1 : 0) : 1 + (R() > 0.35 ? 1 : 0);
        for (let k = 0; k < kids; k++) {
          const az = R() * Math.PI * 2, tilt = level === 0 ? 0.72 + R() * 0.45 - i * 0.07 : 0.5 + R() * 0.55, side = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)); side.addScaledVector(dir, -side.dot(dir)).normalize();
          const c = dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)).addScaledVector(up, 0.16).normalize();
          branch(e, c, len * (level === 0 ? 0.52 - i * 0.03 : 0.6) * (0.8 + R() * 0.4), r1 * 0.58, level + 1);
        }
      }
      q = e; rad = r1;
    }
    if (level >= depth - 1) tips.push({ p: q, d: dir, s: len });
    if (level < depth) branch(q, dir, len * 0.55, rad * 0.9, level + 1);
  };
  branch(new THREE.Vector3(), up.clone(), 0.62, 0.020, 0);
  // Fit into one metre of height.
  let top = 0; for (const l of limbs) top = Math.max(top, l.b.y);
  const k = 0.96 / top; for (const l of limbs) { l.a = l.a.clone().multiplyScalar(k); l.b = l.b.clone().multiplyScalar(k); } for (const t of tips) t.p = t.p.clone().multiplyScalar(k);
  return { limbs, tips };
}

const BARK = '#5a5148';
const LEAF: Record<Season, string[]> = { bare: [], leaf: ['#52682d', '#5f7734', '#475c28', '#6d853c', '#566d32'], autumn: ['#8a7430', '#77692f', '#94803a', '#5f6430', '#7d5f2e'] };

/** A canvas as a texture whose empty pixels carry the picture's own colour, so edges do not fringe. */
function texture(cv: HTMLCanvasElement, base: string): THREE.Texture {
  const w = cv.width, h = cv.height, d = cv.getContext('2d')!.getImageData(0, 0, w, h), c = new THREE.Color(base), rgb = [c.r, c.g, c.b].map((v) => Math.round(new THREE.Color(v, v, v).convertLinearToSRGB().r * 255));
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) { d.data[i] = rgb[0]; d.data[i + 1] = rgb[1]; d.data[i + 2] = rgb[2]; }
  const up = new Uint8Array(d.data.length); for (let y = 0; y < h; y++) up.set(d.data.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4); // a canvas starts at the top, a texture at the bottom
  const t = new THREE.DataTexture(up, w, h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
const canvas = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };

function leafDot(g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string, a: number) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, s, s * 0.72, a, 0, 7); g.fill(); }

/** A spray of twigs, with leaves in season. Drawn growing up from the bottom middle. */
function sprayTexture(season: Season) {
  const N = 512, bare = season === 'bare', cv = canvas(N), g = cv.getContext('2d')!, R = rng(77); g.lineCap = 'round';
  const twig = (x: number, y: number, a: number, len: number, w: number, lv: number) => {
    const n = 5; for (let i = 0; i < n; i++) {
      const x1 = x + Math.cos(a) * (len / n), y1 = y - Math.sin(a) * (len / n); g.strokeStyle = BARK; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke(); x = x1; y = y1; a += (R() - 0.5) * 0.35; w *= 0.88;
      if (lv < 3) for (const s of [-1, 1]) if (R() > 0.25) twig(x, y, a + s * (0.45 + R() * 0.4), len * 0.5 * (0.7 + R() * 0.5), Math.max(1.5, w * 0.72), lv + 1);
      const L = LEAF[season]; if (L.length && lv > 0) for (let k = 0; k < 2; k++) leafDot(g, x + (R() - 0.5) * 30, y + (R() - 0.5) * 30, 10 + R() * 9, L[Math.floor(R() * L.length)], R() * 3);
    }
  };
  for (const a of [1.57, 1.1, 2.05]) twig(N / 2, N - 3, a, N * 0.62, bare ? 3.6 : 6, 0);
  return texture(cv, season === 'bare' ? BARK : LEAF[season][0]);
}

/** The whole tree as a picture, from its own skeleton. */
function portraitTexture(limbs: Limb[], tips: Tip[], season: Season) {
  const N = 512, cv = canvas(N), g = cv.getContext('2d')!, R = rng(5), X = (x: number) => (x + 0.5) * N, Y = (y: number) => N - 2 - y * (N - 6); g.lineCap = 'round';
  // Flattened to one picture, every twig of a round crown would land on every other and close it. Bare, each patch of
  // the picture takes only so many of the finest, the ones behind paler, so the sky shows through as between real branches.
  const bare = season === 'bare', full = new Uint8Array(32 * 32), room = (x: number, y: number, most: number) => { if (!bare) return true; const i = Math.min(1023, Math.max(0, (Y(y) >> 4) * 32 + (X(x) >> 4))); return full[i] < most && !!++full[i]; };
  const tone = (z: number) => (bare ? 0.6 + 0.4 * THREE.MathUtils.clamp(0.5 + z * 2.2, 0, 1) : 1);
  for (const l of limbs) { if (l.level > 2 && !room((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2, 5)) continue; g.globalAlpha = l.level < 2 ? 1 : tone(l.a.z); g.strokeStyle = BARK; g.lineWidth = Math.max(bare ? 0.9 : 1.1, (l.r0 + l.r1) * N * (bare && l.level > 0 ? 0.62 : 0.9)); g.beginPath(); g.moveTo(X(l.a.x), Y(l.a.y)); g.lineTo(X(l.b.x), Y(l.b.y)); g.stroke(); }
  for (const t of tips) { if (!room(t.p.x, t.p.y, 7)) continue; g.globalAlpha = 0.62 * tone(t.p.z); for (let k = 0; k < (bare ? 3 : 9); k++) { const a = Math.atan2(t.d.y, t.d.x) + (R() - 0.5) * 1.7, L = 0.03 + R() * 0.055; g.lineWidth = 0.9; g.strokeStyle = BARK; g.beginPath(); g.moveTo(X(t.p.x), Y(t.p.y)); g.quadraticCurveTo(X(t.p.x + Math.cos(a) * L * 0.5), Y(t.p.y + Math.sin(a) * L * 0.5), X(t.p.x + Math.cos(a + 0.25) * L), Y(t.p.y + Math.sin(a + 0.25) * L)); g.stroke(); } }
  g.globalAlpha = 1; const L = LEAF[season];
  if (L.length) for (const t of tips) for (let k = 0; k < 26; k++) leafDot(g, X(t.p.x + (R() - 0.5) * 0.13), Y(t.p.y + (R() - 0.45) * 0.12), 2.6 + R() * 3.2, L[Math.floor(R() * L.length)], R() * 3);
  return texture(cv, season === 'bare' ? BARK : LEAF[season][0]);
}

/** Lime leaves on a few thin twigs: heart-shaped, each its own green, with a pale midrib. `n` leaves of size `r` px. */
function leafTexture(season: Season, n: number, r: number, spread: number) {
  const N = 512, cv = canvas(N), g = cv.getContext('2d')!, R = rng(41 + n), L = LEAF[season]; g.lineCap = 'round'; g.strokeStyle = BARK;
  if (n < 60) for (let k = 0; k < 5; k++) { g.lineWidth = 4 - k * 0.5; g.beginPath(); g.moveTo(N / 2, N * 0.96); g.quadraticCurveTo(N / 2 + (R() - 0.5) * 90, N * 0.6, N * (0.18 + 0.64 * R()), N * (0.12 + 0.3 * R())); g.stroke(); }
  for (let k = 0; k < n; k++) {
    const q = Math.sqrt(R()) * spread, a = R() * 6.28, x = N / 2 + Math.cos(a) * q * N * 0.5, y = N / 2 + Math.sin(a) * q * N * 0.5, s = r * (0.72 + R() * 0.5), t = R() * 6.28, sq = 0.55 + R() * 0.45, c = new THREE.Color(L[Math.floor(R() * L.length)]), deep = k / n;
    c.multiplyScalar(0.62 + 0.55 * deep + (R() - 0.5) * 0.22); g.save(); g.translate(x, y); g.rotate(t); g.scale(1, sq); g.fillStyle = `#${c.getHexString()}`; g.beginPath(); g.moveTo(0, -s * 1.15); g.bezierCurveTo(s * 0.95, -s * 0.55, s * 1.0, s * 0.75, s * 0.28, s * 0.82); g.quadraticCurveTo(0, s * 0.62, -s * 0.28, s * 0.82); g.bezierCurveTo(-s * 1.0, s * 0.75, -s * 0.95, -s * 0.55, 0, -s * 1.15); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.moveTo(0, -s * 1.1); g.bezierCurveTo(s * 0.95, -s * 0.55, s, s * 0.75, s * 0.28, s * 0.82); g.lineTo(0, s * 0.62); g.fill();
    if (r > 14) { g.strokeStyle = 'rgba(210,220,150,0.35)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, s * 0.7); g.lineTo(0, -s); for (const d of [-0.45, 0, 0.4]) { g.moveTo(0, d * s); g.lineTo(s * 0.6, (d - 0.35) * s); g.moveTo(0, d * s); g.lineTo(-s * 0.6, (d - 0.35) * s); } g.stroke(); }
    g.restore();
  }
  return texture(cv, L[1]);
}

/** A crown of leaves hung on the skeleton: `count` cards, thick at the outside, open where the branches are. */
function crown(tips: Tip[], count: number, size: number, seed: number) {
  const R = rng(seed), P = new Float32Array(count * 12), N = new Float32Array(count * 12), U = new Float32Array(count * 8), C = new Float32Array(count * 12), I: number[] = [], mid = new THREE.Vector3(0, 0.60, 0), at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), out = new THREE.Vector3(), nn = new THREE.Vector3();
  // Billows: a street lime is a stack of leaf clouds, not one ball.
  const puffs = Array.from({ length: 26 }, () => { const t = tips[Math.floor(R() * tips.length)].p; return { p: t.clone().lerp(mid, 0.12), r: 0.085 + R() * 0.075 }; });
  for (let i = 0; i < count; i++) {
    const inPuff = i % 5 !== 0, f = puffs[Math.floor(R() * puffs.length)]; out.set(R() - 0.5, R() - 0.42, R() - 0.5).normalize();
    if (inPuff) at.copy(f.p).addScaledVector(out, f.r * (0.55 + 0.5 * Math.sqrt(R()))); else { const t = tips[Math.floor(R() * tips.length)]; at.copy(t.p).add(nn.set(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.09)); }
    if (at.y < 0.27) at.y = 0.27 + (0.27 - at.y) * 0.6;
    nn.copy(at).sub(mid).multiplyScalar(2.2).addScaledVector(out, inPuff ? 0.9 : 0.3); nn.y += 0.35; nn.normalize();
    a.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); b.crossVectors(a, out.set(R() - 0.5, R() + 0.1, R() - 0.5).normalize()).normalize(); a.crossVectors(b, out).normalize(); const s = size * (0.75 + R() * 0.5) * 0.5;
    const deep = THREE.MathUtils.clamp(inPuff ? 0.72 + 0.4 * (at.distanceTo(f.p) / f.r - 0.4) : 0.7, 0.55, 1.05) * (0.90 + 0.2 * R()), warm = R();
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], k) => { const o = i * 12 + k * 3; P[o] = at.x + (a.x * u + b.x * v) * s; P[o + 1] = at.y + (a.y * u + b.y * v) * s; P[o + 2] = at.z + (a.z * u + b.z * v) * s; N[o] = nn.x; N[o + 1] = nn.y; N[o + 2] = nn.z; U[i * 8 + k * 2] = (u + 1) / 2; U[i * 8 + k * 2 + 1] = (v + 1) / 2; C[o] = deep * (0.92 + 0.2 * warm); C[o + 1] = deep; C[o + 2] = deep * (1.02 - 0.25 * warm); });
    const o = i * 4; I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(I); return g;
}

export interface TreeKit { wood: THREE.BufferGeometry; spray: THREE.BufferGeometry; sprayMap: THREE.Texture; far: THREE.BufferGeometry; farMap: THREE.Texture }

export function growTree(season: Season, leafy = 3200): TreeKit {
  const { limbs, tips } = grow(4), wood: THREE.BufferGeometry[] = [], Y = new THREE.Vector3(0, 1, 0), bark = new THREE.Color(BARK), white = (g: THREE.BufferGeometry, f: (p: THREE.Vector3) => THREE.Color) => { const P = g.attributes.position, c = new Float32Array(P.count * 3), q = new THREE.Vector3(); for (let i = 0; i < P.count; i++) f(q.fromBufferAttribute(P, i)).toArray(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  for (const l of limbs) {
    if (l.level > 3) continue;
    const d = l.b.clone().sub(l.a), g = new THREE.CylinderGeometry(l.r1, l.r0, d.length() * 1.04, l.level === 0 ? 9 : l.level === 1 ? 5 : 3, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize())); g.translate((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2, (l.a.z + l.b.z) / 2); g.deleteAttribute('uv');
    wood.push(white(g, (p) => bark.clone().multiplyScalar(0.75 + 0.35 * p.y)));
  }
  if (season !== 'bare') return { wood: mergeGeometries(wood)!, spray: crown(tips, leafy, 0.062, 7), sprayMap: leafTexture(season, 34, 40, 0.86), far: crown(tips, Math.round(leafy / 11), 0.17, 9), farMap: leafTexture(season, 150, 25, 0.95) };
  const R = rng(31), cards: THREE.BufferGeometry[] = [], mid = new THREE.Vector3(0, 0.58, 0), quad = (at: THREE.Vector3, dir: THREE.Vector3, s: number) => {
    const g = new THREE.PlaneGeometry(s, s); g.translate(0, s * 0.42, 0); g.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(Y, R() * 6.28)); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, dir)); g.translate(at.x, at.y, at.z);
    const N = g.attributes.normal, P = g.attributes.position, q = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i).sub(mid).normalize(); q.y = q.y * 0.7 + 0.4; q.normalize(); N.setXYZ(i, q.x, q.y, q.z); }
    cards.push(white(g, (p) => { const k = 0.62 + 0.5 * THREE.MathUtils.clamp(p.distanceTo(mid) / 0.42, 0, 1); return new THREE.Color(k, k, k); }));
  };
  const keep = Math.ceil(tips.length / 170); tips.forEach((t, i) => { if (i % keep === 0) quad(t.p, t.d.clone().lerp(Y, 0.15).normalize(), 0.15 + R() * 0.06); });
  const far = [0, 1, 2].map((k) => { const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0); g.rotateY((k * Math.PI) / 3); const n = g.attributes.normal, p = g.attributes.position; for (let i = 0; i < n.count; i++) { const q = new THREE.Vector3(p.getX(i) * 0.5, 0.9, p.getZ(i) * 0.5).normalize(); n.setXYZ(i, q.x, q.y, q.z); } return white(g, (v) => { const s = 0.72 + 0.35 * v.y; return new THREE.Color(s, s, s); }); });
  return { wood: mergeGeometries(wood)!, spray: mergeGeometries(cards)!, sprayMap: sprayTexture(season), far: mergeGeometries(far)!, farMap: portraitTexture(limbs, tips, season) };
}
