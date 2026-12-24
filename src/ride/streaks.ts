// src/ride/streaks.ts
// Air you can see: light ribbons carried by the street wind at its true speed near the rider,
// and sped up over the whole city, where true speed would look like standing still.

import * as THREE from 'three';
import { shared } from './materials';
import type { WindField } from './windField';

const K = 20; // points in a trail
const STEP_S = 0.11;

interface P { vx: number; vz: number; x: number; y: number; z: number; age: number; life: number; hist: Float32Array; wob: number }

export class Streaks {
  readonly mesh: THREE.Mesh;
  private readonly ps: P[] = [];
  private readonly pos: THREE.BufferAttribute; private readonly dir: THREE.BufferAttribute; private readonly info: THREE.BufferAttribute;
  private acc = 0;
  private readonly uniforms = { uColor: { value: new THREE.Color('#fff') }, uWidth: { value: 0.05 }, uOpacity: { value: 0.8 }, uUnadapt: shared.uUnadapt };
  private rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

  constructor(count: number) {
    const v = count * K * 2, g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(v * 3), 3); this.dir = new THREE.BufferAttribute(new Float32Array(v * 3), 3); this.info = new THREE.BufferAttribute(new Float32Array(v * 2), 2);
    for (const a of [this.pos, this.dir, this.info]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aDir', this.dir); g.setAttribute('aInfo', this.info);
    const ix: number[] = [];
    for (let i = 0; i < count; i++) for (let k = 0; k < K - 1; k++) { const o = (i * K + k) * 2; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aDir; attribute vec2 aInfo; uniform float uWidth; varying float vA; varying float vS;
        void main() { vec3 v = normalize(cameraPosition - position); vec3 s = cross(normalize(aDir + vec3(1e-5, 0.0, 0.0)), v); s /= max(length(s), 1e-3);
          float d = distance(cameraPosition, position); vS = aInfo.x; vA = aInfo.y * smoothstep(6.0, 15.0, d); float w = max(uWidth, d * 0.00055);
          gl_Position = projectionMatrix * viewMatrix * vec4(position + s * aInfo.x * w * (0.35 + 0.65 * aInfo.y), 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity, uUnadapt; varying float vA; varying float vS;
        void main() { float e = max(0.0, 1.0 - vS * vS); gl_FragColor = vec4(uColor * uUnadapt, vA * e * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
    for (let i = 0; i < count; i++) this.ps.push({ vx: 0, vz: 0, x: 0, y: 0, z: 0, age: 1e9, life: 0, hist: new Float32Array(K * 3), wob: 0 });
  }

  look(color: THREE.Color, opacity: number) { this.uniforms.uColor.value.copy(color); this.uniforms.uOpacity.value = opacity; }

  /**
   * @param c centre of the shown area, r its radius, lift the height the air is drawn at
   * @param rate how many times faster than real air the ribbons move
   */
  update(dt: number, field: WindField | null, c: { x: number; z: number }, r: number, lift: number, rate: number, width: number, openAt: (x: number, z: number) => number) {
    if (!field) { this.mesh.visible = false; return; }
    this.mesh.visible = true; this.uniforms.uWidth.value = width;
    this.acc += Math.min(dt, 0.1);
    const sample = this.acc >= STEP_S; if (sample) this.acc %= STEP_S;
    let o = 0;
    for (const p of this.ps) {
      p.age += dt;
      const gone = Math.hypot(p.x - c.x, p.z - c.z) > r * 1.15;
      if (p.age > p.life || gone) this.spawn(p, field, c, r, lift, openAt);
      const w = field.at(p.x, p.z);
      // Air that leaves the street for a courtyard or a wall is not shown any more.
      if (!w.onStreet && openAt(p.x, p.z) < 0.88 && p.age < p.life - 0.5) p.life = p.age + 0.5;
      // Air has weight: it bends into a side street, it does not snap.
      const k = Math.min(1, dt * (0.9 + rate * 0.35)); p.vx += (w.vx - p.vx) * k; p.vz += (w.vz - p.vz) * k; p.x += p.vx * rate * dt; p.z += p.vz * rate * dt;
      p.y += Math.sin(p.age * 1.7 + p.wob) * 0.12 * dt * Math.min(rate, 4);
      const h = p.hist;
      if (sample) h.copyWithin(3, 0, (K - 1) * 3);
      h[0] = p.x; h[1] = p.y; h[2] = p.z;
      const fade = Math.min(1, p.age / 0.7, (p.life - p.age) / 0.6), strong = Math.min(1, 0.35 + w.speed / 5);
      for (let k = 0; k < K; k++) {
        const a = k * 3, b = Math.min(K - 1, k + 1) * 3, q = Math.max(0, k - 1) * 3, t = k / (K - 1);
        const al = Math.max(0, fade) * strong * Math.sin(Math.PI * Math.pow(1 - t, 0.6)) ;
        for (const s of [-1, 1]) {
          this.pos.setXYZ(o, h[a], h[a + 1], h[a + 2]);
          this.dir.setXYZ(o, h[q] - h[b], h[q + 1] - h[b + 1], h[q + 2] - h[b + 2]);
          this.info.setXY(o, s, al); o++;
        }
      }
    }
    this.pos.needsUpdate = this.dir.needsUpdate = this.info.needsUpdate = true;
  }

  private spawn(p: P, field: WindField, c: { x: number; z: number }, r: number, lift: number, openAt: (x: number, z: number) => number) {
    for (let t = 0; t < 14; t++) {
      const a = this.rnd() * Math.PI * 2, d = Math.sqrt(this.rnd()) * r;
      p.x = c.x + Math.cos(a) * d; p.z = c.z + Math.sin(a) * d;
      if (field.at(p.x, p.z).onStreet || openAt(p.x, p.z) > 0.93) break;
    }
    const w0 = field.at(p.x, p.z); p.vx = w0.vx; p.vz = w0.vz;
    p.y = lift + (lift > 3 ? 1 + this.rnd() * 5 : 0.5 + Math.pow(this.rnd(), 1.6) * 5.5);
    p.age = 0; p.life = 2.5 + this.rnd() * 3.5; p.wob = this.rnd() * 6;
    for (let k = 0; k < K; k++) p.hist.set([p.x, p.y, p.z], k * 3);
  }
}
