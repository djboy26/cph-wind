// src/lae/LaeEngine.ts
// Medvind's city with one thing drawn on it: every pavement with a result, coloured by how warm it feels.
// No arrows and no routes. The light, the photo and the shadows are the city's own.

import * as THREE from 'three';
import { AppEngine } from '../ride/appEngine';
import { beforeTone, type Light, type Weather } from '../ride/atmosphere';
import { RideEngine } from '../ride/engine';
import { shared } from '../ride/materials';
import type { Season } from '../ride/trees';
import type { FeltNow, Places } from './laeWorker';
import { RAMP } from './ramp';

/** The engine's layer for what lies on top of the city (appEngine.ts). */
const OVER = 1;
/** How strong a pavement hidden behind a house shows from close by. From higher up it would only be noise over the roofs. */
const GHOST = 0.2;

export class LaeEngine extends AppEngine {
  private felt: FeltNow | null = null; private at: THREE.InstancedBufferAttribute | null = null; private bands: THREE.Mesh[] = [];
  private readonly look = { uWide: { value: 3 }, uRamp: { value: RAMP.map(() => new THREE.Color()) }, uUnadapt: shared.uUnadapt }; private readonly ghost = { value: 0 };

  /** `season` is null for today's trees. It is set on RideEngine itself: a static set through this class would not reach it. */
  constructor(host: HTMLElement, opts: { quality: 'high' | 'low'; season: Season | null }) { RideEngine.season = opts.season; super(host, { quality: opts.quality, reducedMotion: true }); this.controls.maxDistance = 9000; }

  /** Medvind's wind arrows need a field of their own; Læ has none. */
  protected override async load() {}
  protected override updateLattice() {}

  setPlaces(p: Places) {
    for (const m of this.bands) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.bands = [];
    const n = p.x.length, g = new THREE.InstancedBufferGeometry(), at = new Float32Array(n * 4), size = new Float32Array(n * 2);
    // One flat strip a spot: x across the street from the wall inwards (0..1), z along the piece (-0.5..0.5).
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.5, 1, 0, -0.5, 1, 0, 0.5, 0, 0, 0.5], 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    for (let i = 0; i < n; i++) { const r = (p.deg[i] * Math.PI) / 180; at.set([p.x[i], p.z[i], Math.sin(r), -Math.cos(r)], i * 4); size.set([p.len[i], p.off[i]], i * 2); }
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(0.5), 1); this.at.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 2)); g.setAttribute('aT', this.at); g.instanceCount = n;
    for (const hidden of [true, false]) {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...this.look, uA: hidden ? this.ghost : { value: 0.94 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, depthFunc: hidden ? THREE.GreaterDepth : THREE.LessEqualDepth,
        vertexShader: `attribute vec4 aAt; attribute vec2 aSize; attribute float aT; uniform float uWide; varying float vT, vX;
          void main() { vT = aT; vX = position.x; if (aT < -5.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec2 along = aAt.zw, right = vec2(-along.y, along.x); float s = sign(aSize.y), wide = min(uWide, abs(aSize.y) + 0.6);
            vec2 p = aAt.xy + right * s * (1.0 - position.x * wide) + along * position.z * (aSize.x + 0.4); gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.45, p.y, 1.0); }`,
        fragmentShader: `uniform vec3 uRamp[5]; uniform float uA, uUnadapt; varying float vT, vX;
          void main() { float v = clamp(vT, 0.0, 1.0) * 4.0; int k = int(min(3.0, floor(v))); gl_FragColor = vec4(mix(uRamp[k], uRamp[k + 1], v - float(k)) * uUnadapt, uA * smoothstep(0.0, 0.08, vX) * smoothstep(1.0, 0.92, vX));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }` }));
      m.frustumCulled = false; m.renderOrder = hidden ? 2 : 4; m.layers.set(OVER); this.bands.push(m); this.scene.add(m);
    }
    this.colour();
  }

  setFelt(f: FeltNow) { this.felt = f; this.colour(); }
  /** -9 marks a spot without a result; the shader leaves it out. */
  private colour() {
    const f = this.felt, a = this.at; if (!f || !a || a.count !== f.t.length) return; const k = 1 / (f.hi - f.lo); for (let i = 0; i < f.t.length; i++) a.array[i] = Number.isNaN(f.t[i]) ? -9 : Math.max(-1, (f.t[i] - f.lo) * k); a.needsUpdate = true;
  }

  protected override lightUp(l: Light, w: Weather) { super.lightUp(l, w); RAMP.forEach((c, i) => beforeTone(c, l.exposure, this.look.uRamp.value[i])); }

  /** The opening view: the old town from steeply above, so that the eaves do not hide the pavements. `across` is what the free part of the screen spans, in metres. */
  home(across: number) {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), D = across / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * (w / h) * Math.max(0.35, 1 - this.insets.left / w)), el = THREE.MathUtils.degToRad(62), q = new THREE.Vector3(-40, 0, -60);
    this.moved = false; this.fly = { t: 0, dur: 1.6, p0: this.camera.position.clone(), q0: this.controls.target.clone(), p1: new THREE.Vector3(q.x, Math.sin(el) * D, q.z + Math.cos(el) * D), q1: q };
  }

  /** Moves back to show all of these, but only when one has ended up behind a panel or off the screen. */
  keep(list: { x: number; z: number }[]) {
    const w = this.host.clientWidth, h = this.host.clientHeight, q = new THREE.Vector3(), edge = 24;
    const out = list.some((p) => { q.set(p.x, 3, p.z).project(this.camera); const x = ((q.x + 1) / 2) * w, y = ((1 - q.y) / 2) * h; return q.z > 1 || x < this.insets.left + edge || x > w - edge || y < 70 || y > h - this.insets.bottom - edge; });
    if (out) this.framePlaces(list);
  }

  /** Goes down to one spot. The view looks north, so a pavement on the south side lies behind its houses and shows through them. */
  visit(x: number, z: number) {
    const D = 340, el = THREE.MathUtils.degToRad(54), q = new THREE.Vector3(x, 0, z); this.moved = false;
    this.fly = { t: 0, dur: 1.4, p0: this.camera.position.clone(), q0: this.controls.target.clone(), p1: new THREE.Vector3(x, Math.sin(el) * D, z + Math.cos(el) * D), q1: q };
  }

  override frame(dt: number, draw = true) {
    const D = this.camera.position.distanceTo(this.controls.target); this.look.uWide.value = THREE.MathUtils.clamp(D * 0.0042, 2.4, 14); this.ghost.value = GHOST * (1 - THREE.MathUtils.smoothstep(D, 420, 900)); super.frame(dt, draw);
  }
}
