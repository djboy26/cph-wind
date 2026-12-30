// src/tagsol/TagsolEngine.ts
// Medvind's city with one roof on show: its yearly sun as colour, its panels where they fit. The roof itself is
// the city's own; this lays a second skin on it, cut out of the same triangles.

import * as THREE from 'three';
import { AppEngine } from '../ride/appEngine';
import { beforeTone, type Light, type Weather } from '../ride/atmosphere';
import { RideEngine } from '../ride/engine';
import { shared } from '../ride/materials';
import { ROOF } from '../ride/modelMesh';
import { HIGH, LOW, RAMP } from './ramp';
import { inside, type Roof } from './roofs';

/** An outline on the ground. */
export type Shape = Pick<Roof, 'rings' | 'box'>;
/** The engine's layer for what lies on top of the city (appEngine.ts). */
export const OVER = 1;
/** A clear day in May, early afternoon: the light is only light here, the numbers are a whole year's. */
const DAY = new Date('2026-05-20T11:40:00Z');
const GLASS = '#1c2733', FRAME = '#8f9aa3', EDGE = '#ffffff';

/** The roof as a picture seen from above: red how much sun, green a panel's glass or frame, blue the roof's edge. */
class Print {
  readonly cv = document.createElement('canvas'); readonly t: THREE.CanvasTexture; readonly rect = new THREE.Vector4(); private readonly base = document.createElement('canvas'); private readonly s: number; private readonly r: Roof;
  constructor(r: Roof, most: number) {
    this.r = r; const [x0, z0, x1, z1] = r.box, pad = 1, w = x1 - x0 + 2 * pad, h = z1 - z0 + 2 * pad, s = (this.s = Math.min(16, most / Math.max(w, h))); this.rect.set(x0 - pad, z0 - pad, w, h);
    for (const c of [this.cv, this.base]) { c.width = Math.ceil(w * s); c.height = Math.ceil(h * s); }
    // The sun first, drawn small at one dot a square metre and stretched, so it runs smoothly from one to the next. Squares without a value take their neighbours'.
    const small = document.createElement('canvas'); small.width = r.w; small.height = r.h; const sx = small.getContext('2d')!, im = sx.createImageData(r.w, r.h), v = Float32Array.from(r.sun, (q) => q * 5);
    for (let pass = 0; pass < 3; pass++) { const was = v.slice(); for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (!was[y * r.w + x]) { let a = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < r.w && Y < r.h && was[Y * r.w + X]) { a += was[Y * r.w + X]; n++; } } if (n) v[y * r.w + x] = a / n; } }
    for (let i = 0; i < v.length; i++) im.data.set([Math.max(0, Math.min(255, ((v[i] - LOW) / (HIGH - LOW)) * 255)), 0, 0, 255], i * 4); sx.putImageData(im, 0, 0);
    const c = this.base.getContext('2d')!, g = r.grid; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; this.place(c); c.transform(g[2], g[3], g[4], g[5], g[0], g[1]); c.drawImage(small, 0, 0);
    this.place(c); c.globalCompositeOperation = 'lighter'; c.strokeStyle = '#00f'; c.lineWidth = 0.7; c.lineJoin = 'round'; this.outline(c); c.stroke(); c.globalCompositeOperation = 'source-over';
    this.t = new THREE.CanvasTexture(this.cv); this.t.flipY = false; this.t.colorSpace = THREE.NoColorSpace; this.t.anisotropy = 8; this.panels(0);
  }
  private place(c: CanvasRenderingContext2D) { c.setTransform(this.s, 0, 0, this.s, -this.rect.x * this.s, -this.rect.y * this.s); }
  private outline(c: CanvasRenderingContext2D) { c.beginPath(); for (const q of this.r.rings) { for (let i = 0; i < q.length; i += 2) if (i) c.lineTo(q[i], q[i + 1]); else c.moveTo(q[i], q[i + 1]); c.closePath(); } }
  panels(n: number) {
    const c = this.cv.getContext('2d')!, r = this.r; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.base, 0, 0); const gap = Math.max(0.035, 0.6 / this.s);
    for (let i = 0; i < Math.min(n, r.n); i++) {
      const p = r.planes[r.plane[i]], a = (p.asp * Math.PI) / 180, k = this.s; // the slope's fall line is the panel's own "down"
      const dx = Math.sin(a), dz = -Math.cos(a), ex = -dz, ez = dx; c.setTransform(ex * k, ez * k, dx * k, dz * k, (r.at[i * 2] - this.rect.x) * k, (r.at[i * 2 + 1] - this.rect.y) * k);
      c.fillStyle = 'rgb(0,120,0)'; c.fillRect(-p.u / 2, -p.v / 2, p.u, p.v); c.fillStyle = 'rgb(0,255,0)'; c.fillRect(-p.u / 2 + gap, -p.v / 2 + gap, p.u - 2 * gap, p.v - 2 * gap);
    }
    this.t.needsUpdate = true;
  }
}

export class TagsolEngine extends AppEngine {
  private skins: THREE.Mesh[] = []; private prints: Print[] = []; private roofs: Roof[] = []; private wanted = 0; private readonly fine2: number;
  /** The first roof's skin, for the harness. */
  get skin(): THREE.Mesh | null { return this.skins[0] ?? null; }
  protected readonly look = { uRamp: { value: RAMP.map(() => new THREE.Color()) }, uGlass: { value: new THREE.Color() }, uFrame: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0.3, 0.9, 0.3) }, uUnadapt: shared.uUnadapt };

  constructor(host: HTMLElement, opts: { quality: 'high' | 'low' }) {
    RideEngine.season = 'leaf'; super(host, { quality: opts.quality, reducedMotion: true }); this.fine2 = opts.quality === 'low' ? 1024 : 2048; this.controls.minDistance = 60; this.controls.maxDistance = 9000;
    this.setWeather({ at: DAY, cloud: 0.12, precipMm: 0, tempC: 16, humidity: 55, fog: false, snow: false });
  }
  /** Medvind's wind has no part in this. */
  protected override async load() {}
  protected override updateLattice() {}
  protected override lightUp(l: Light, w: Weather) {
    super.lightUp(l, w); const L = this.look; if (!L) return; RAMP.forEach((c, i) => beforeTone(c, l.exposure, L.uRamp.value[i])); beforeTone(GLASS, l.exposure, L.uGlass.value); beforeTone(FRAME, l.exposure, L.uFrame.value); beforeTone(EDGE, l.exposure, L.uEdge.value); L.uSunDir.value.copy(l.dir).normalize();
  }

  /** The city's own roof triangles within any of the outlines, a hand's breadth up, and which outline each belongs to. */
  protected cutOut(list: Shape[], lift = 0.12): { g: THREE.BufferGeometry; of: Uint16Array } | null {
    const P: number[] = [], N: number[] = [], of: number[] = [], cells = new Map<string, number[]>(), C = 32, X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0]; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    list.forEach((r, k) => { const [a, b, c, d] = r.box; x0 = Math.min(x0, a); z0 = Math.min(z0, b); x1 = Math.max(x1, c); z1 = Math.max(z1, d); for (let i = Math.floor(a / C); i <= Math.floor(c / C); i++) for (let j = Math.floor(b / C); j <= Math.floor(d / C); j++) { const q = `${i}_${j}`, l = cells.get(q); if (l) l.push(k); else cells.set(q, [k]); } });
    for (const o of this.model.group.children) {
      const m = o as THREE.Mesh, g = m.geometry; if (!m.isMesh || !g?.getAttribute('aTag')) continue; const s = g.boundingSphere!, k = m.scale.x, R = s.radius * k, mx = m.position.x, mz = m.position.z; if (mx + R < x0 || mx - R > x1 || mz + R < z0 || mz - R > z1) continue;
      const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), col = g.getAttribute('aCol'), ix = g.index!;
      for (let i = 0; i < ix.count; i += 3) {
        const a = ix.getX(i); if (col.getW(a) !== ROOF) continue; for (let c = 0; c < 3; c++) { const v = ix.getX(i + c); X[c] = pos.getX(v) * k + mx; Y[c] = pos.getY(v) * k; Z[c] = pos.getZ(v) * k + mz; }
        const x = (X[0] + X[1] + X[2]) / 3, z = (Z[0] + Z[1] + Z[2]) / 3, near = cells.get(`${Math.floor(x / C)}_${Math.floor(z / C)}`), hit = near?.find((q) => { const b = list[q].box; return x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inside(list[q].rings, x, z); }); if (hit === undefined) continue;
        for (let c = 0; c < 3; c++) { const v = ix.getX(i + c), nx = nor.getX(v), ny = nor.getY(v), nz = nor.getZ(v); P.push(X[c] + nx * lift, Y[c] + ny * lift, Z[c] + nz * lift); N.push(nx, ny, nz); of.push(hit); }
      }
    }
    if (!P.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return { g, of: Uint16Array.from(of) };
  }

  /** One roof, or all the roofs of one owner's site. */
  show(r: Roof | Roof[] | null) {
    this.roofs = !r ? [] : Array.isArray(r) ? r : [r]; for (const s of this.skins) { this.scene.remove(s); s.geometry.dispose(); (s.material as THREE.Material).dispose(); } this.skins = []; for (const p of this.prints) p.t.dispose();
    // Many roofs share the paint one roof gets alone: the same number of dots to the metre on each.
    const w = (q: Roof) => q.box[2] - q.box[0] + 2, h = (q: Roof) => q.box[3] - q.box[1] + 2, all = this.roofs.reduce((a, q) => a + w(q) * h(q), 0), dots = this.fine2 * Math.sqrt(1.5 / Math.max(1, all));
    this.prints = this.roofs.map((q) => { const p = new Print(q, this.roofs.length === 1 ? this.fine2 : Math.min(this.fine2, dots * Math.max(w(q), h(q)))); p.panels(this.wanted); return p; }); this.drape();
  }
  private drape() {
    this.skins = this.roofs.flatMap((r, i) => { const c = this.cutOut([r]); return c ? [this.clothe(c.g, this.prints[i])] : []; }); // none while the city is not here yet: frame() asks again
  }
  private clothe(g: THREE.BufferGeometry, print: Print): THREE.Mesh {
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...this.look, uMap: { value: print.t }, uRect: { value: print.rect } }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide,
      vertexShader: `varying vec3 vP, vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uRamp[5], uGlass, uFrame, uEdge, uSunDir; uniform sampler2D uMap; uniform vec4 uRect; uniform float uUnadapt; varying vec3 vP, vN;
        void main() { vec4 q = texture2D(uMap, (vP.xz - uRect.xy) / uRect.zw); float v = q.r * 4.0; int k = int(min(3.0, floor(v))); vec3 c = mix(uRamp[k], uRamp[k + 1], v - float(k));
          vec3 n = normalize(vN); float lit = 0.80 + 0.20 * max(0.0, dot(n, uSunDir)); c *= lit;
          vec3 V = normalize(vP - cameraPosition), R = reflect(V, n); float sheen = pow(1.0 - max(0.0, -dot(V, n)), 3.0) * 0.5 + 0.10 * smoothstep(0.55, 1.0, dot(R, uSunDir));
          float on = smoothstep(0.0, 0.42, q.g), glass = smoothstep(0.55, 0.95, q.g); c = mix(c, mix(uFrame * lit, uGlass * lit + uEdge * sheen * 0.35, glass), on);
          c = mix(c, uEdge, smoothstep(0.25, 0.75, q.b) * (1.0 - on)); gl_FragColor = vec4(c * uUnadapt, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    m.frustumCulled = false; m.renderOrder = 4; m.layers.set(OVER); this.scene.add(m); return m;
  }
  /** The first `n` panels, the sunniest places first. */
  setPanels(n: number) { this.wanted = n; for (const p of this.prints) p.panels(n); }

  /** Looks at a roof from the south, close enough to count its panels. */
  visit(r: Pick<Roof, 'box' | 'top'>, instant = false) {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), v = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), el = THREE.MathUtils.degToRad(50), fx = Math.max(0.35, 1 - this.insets.left / w), fy = Math.max(0.3, 1 - this.insets.bottom / h), W = r.box[2] - r.box[0], H = r.box[3] - r.box[1];
    const D = THREE.MathUtils.clamp(Math.max((W + 18) / (2 * v * (w / h) * fx), ((H + 14) * Math.sin(el) + r.top * 0.8) / (2 * v * fy)) + H * 0.3, 75, 900), az = THREE.MathUtils.degToRad(14), q = new THREE.Vector3((r.box[0] + r.box[2]) / 2, r.top * 0.7, (r.box[1] + r.box[3]) / 2), p = new THREE.Vector3(q.x - Math.sin(az) * Math.cos(el) * D, q.y + Math.sin(el) * D, q.z + Math.cos(az) * Math.cos(el) * D);
    this.moved = false; if (instant) { this.camera.position.copy(p); this.controls.target.copy(q); this.fly = null; } else this.fly = { t: 0, dur: this.quick ? 0.01 : 1.8, p0: this.camera.position.clone(), q0: this.controls.target.clone(), p1: p, q1: q };
  }
  /** For people who asked for less motion: arrive at once. */
  quick = false;
  /** Which roof a finger on the ground plane really touched: the ray meets a roof before it meets the ground. */
  touched2<T extends Shape & { top: number }>(list: T[], x: number, z: number): T | null {
    const c = this.camera.position; let best: T | null = null, high = -1; for (const r of list) { const k = r.top / c.y; if (k < 1 && r.top > high && inside(r.rings, x + (c.x - x) * k, z + (c.z - z) * k)) { high = r.top; best = r; } } return best;
  }

  override frame(dt: number, draw = true) { if (this.roofs.length && !this.skins.length && this.tick % 10 === 0) this.drape(); super.frame(dt, draw); }
}
