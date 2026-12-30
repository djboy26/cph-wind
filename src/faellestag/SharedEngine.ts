// src/faellestag/SharedEngine.ts
// Tagsol's city with every public roof marked, one of them on show with its sun and panels, and the homes that
// share it lit from the nearest outwards.

import * as THREE from 'three';
import { beforeTone, type Light, type Weather } from '../ride/atmosphere';
import type { Roof } from '../tagsol/roofs';
import { OVER, TagsolEngine } from '../tagsol/TagsolEngine';
import type { Building, City, Near, Site } from './sites';
import { MARK, OFF, ON } from './colours';

type Tint = 'uMark' | 'uOn' | 'uOff';

export class SharedEngine extends TagsolEngine {
  private city: City | null = null; private site: Site | null = null; private sharers: Near[] = []; private marks: THREE.Mesh | null = null; private glow: THREE.Mesh | null = null; private goal = 0;
  private readonly dye = { uMark: { value: new THREE.Color() }, uOn: { value: new THREE.Color() }, uOff: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() }, uSel: { value: -1 }, uUpTo: { value: 0 }, uMine: { value: -1 }, uSoft: { value: 1 }, uSunDir: this.look.uSunDir, uUnadapt: this.look.uUnadapt };

  protected override lightUp(l: Light, w: Weather) {
    super.lightUp(l, w); const P = this.dye; if (!P) return; for (const [k, c] of [['uMark', MARK], ['uOn', ON], ['uOff', OFF]] as [Tint, string][]) beforeTone(c, l.exposure, P[k].value); beforeTone('#ffffff', l.exposure, P.uEdge.value);
  }
  setCity(c: City) { this.city = c; }

  open(s: Site, roofs: Roof[], near: Near[]) {
    this.site = s; this.sharers = near; this.dye.uSel.value = this.city!.sites.indexOf(s); this.dye.uUpTo.value = 0; if (this.glow) { this.scene.remove(this.glow); this.glow.geometry.dispose(); (this.glow.material as THREE.Material).dispose(); this.glow = null; }
    this.setPanels(1e9); this.show(roofs); this.kindle();
  }
  /** How many homes share: the light runs outwards to them. */
  setHomes(n: number) { this.goal = n; this.dye.uSoft.value = Math.max(1, n * 0.03); }
  /** The visitor's own building. */
  setMine(b: number) { this.dye.uMine.value = b; }

  private tinted(list: Building[], value: (k: number) => [number, number], body: string, order: number): THREE.Mesh | null {
    const c = this.cutOut(list, 0.09); if (!c) return null; const a = new Float32Array(c.of.length * 2); c.of.forEach((k, i) => a.set(value(k), i * 2)); c.g.setAttribute('aV', new THREE.BufferAttribute(a, 2));
    const m = new THREE.Mesh(c.g, new THREE.ShaderMaterial({ uniforms: this.dye, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 aV; varying vec2 vV; varying vec3 vN; void main() { vV = aV; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uMark, uOn, uOff, uEdge, uSunDir; uniform float uSel, uUpTo, uMine, uSoft, uUnadapt; varying vec2 vV; varying vec3 vN;
        void main() { vec4 q; ${body} float lit = 0.72 + 0.28 * max(0.0, dot(normalize(vN), uSunDir)); gl_FragColor = vec4(q.rgb * lit * uUnadapt, q.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); m.frustumCulled = false; m.renderOrder = order; m.layers.set(OVER); this.scene.add(m); return m;
  }
  private mark() { const p = this.city!.places, s = this.city!.sites; this.marks = this.tinted(p, (k) => [s.indexOf(p[k].site), 0], 'if (abs(vV.x - uSel) < 0.5) discard; q = vec4(uMark, 0.86);', 2); }
  private kindle() { if (!this.city || !this.sharers.length) return; const h = this.city.homes, l = this.sharers; this.glow = this.tinted(l.map((q) => h[q.b]), (k) => [l[k].before, l[k].b], 'float on = 1.0 - smoothstep(uUpTo - uSoft, uUpTo, vV.x + 0.5); q = mix(vec4(uOff, 0.6), vec4(uOn, 0.8), on); if (abs(vV.y - uMine) < 0.5) q = vec4(uEdge, 1.0);', 3); }

  /** Looks at a site with the homes that share it, as far as they fit a sensible picture. */
  see(s: Site, roofs: Roof[], near: Near[], n: number, instant = false) {
    const b: Roof['box'] = [1e9, 1e9, -1e9, -1e9], add = (q: Roof['box'], far: number) => { const [x0, z0, x1, z1] = q; b[0] = Math.min(b[0], Math.max(x0, s.x - far)); b[1] = Math.min(b[1], Math.max(z0, s.z - far)); b[2] = Math.max(b[2], Math.min(x1, s.x + far)); b[3] = Math.max(b[3], Math.min(z1, s.z + far)); };
    for (const r of roofs) add(r.box, 1e6); for (const q of near) { if (q.before >= n) break; add(this.city!.homes[q.b].box, 210); } this.visit({ box: b, top: Math.max(8, ...roofs.map((r) => r.top)) }, instant);
  }

  override frame(dt: number, draw = true) {
    if (this.city && this.tick % 10 === 0) { if (!this.marks) this.mark(); if (this.site && !this.glow) this.kindle(); }
    const u = this.dye.uUpTo, d = this.goal + this.dye.uSoft.value - u.value; u.value = this.quick || Math.abs(d) < 0.5 ? u.value + d : u.value + d * Math.min(1, dt * 3.2); super.frame(dt, draw);
  }
}
