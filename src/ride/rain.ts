// src/ride/rain.ts
// Rain and snow around the camera, falling at their real speeds and carried by the wind.
import * as THREE from 'three';
import { shared } from './materials';

/** Side of the cube of weather that travels with the camera, metres. */
const NEAR_BOX = 26;

export class Rain {
  readonly mesh: THREE.Mesh;
  private readonly u = { uTime: { value: 0 }, uOff: { value: new THREE.Vector3() }, uFall: { value: new THREE.Vector3(0, -7, 0) }, uSnow: { value: 0 }, uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uA: { value: 0 }, uUnadapt: shared.uUnadapt };
  private last = -1;
  private readonly far: boolean;
  constructor(count: number, far = false) {
    this.far = far;
    const BOX = far ? 90 : NEAR_BOX, flake = far ? 0.034 : 0.016;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const s = new Float32Array(count * 4); let q = 99; for (let i = 0; i < s.length; i++) s[i] = (q = (q * 16807) % 2147483647) / 2147483647; g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = count;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aSeed; uniform float uTime, uSnow; uniform vec3 uFall, uCam, uOff; varying vec2 vQ; varying float vD;
        void main() { vec3 f = uFall * (0.85 + 0.3 * aSeed.w), p = aSeed.xyz * ${BOX.toFixed(1)} + uOff * (0.85 + 0.3 * aSeed.w); if (uSnow > 0.5) p.xz += vec2(sin(uTime * 1.3 + aSeed.w * 40.0), cos(uTime * 1.1 + aSeed.x * 40.0)) * 0.35;
          p = mod(p - uCam, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + uCam; vec3 v = normalize(uCam - p), d = uSnow > 0.5 ? normalize(cross(v, vec3(1.0, 0.0, 0.0))) : normalize(f), s = normalize(cross(d, v));
          float dist = distance(p, uCam), w = uSnow > 0.5 ? ${flake} * (0.6 + 0.8 * aSeed.x) : max(0.0022, dist * 0.0005), l = uSnow > 0.5 ? 2.0 * w : length(f) * 0.024; vQ = position.xy; vD = smoothstep(${far ? '9.0, 16.0' : '1.6, 4.0'}, dist) * smoothstep(${(BOX / 2).toFixed(1)}, ${far ? '30.0' : '7.0'}, dist);
          gl_Position = projectionMatrix * viewMatrix * vec4(p + s * position.x * w - d * position.y * l, 1.0); }`,
      fragmentShader: `uniform vec3 uCol; uniform float uA, uSnow, uUnadapt; varying vec2 vQ; varying float vD; void main() { float a = uSnow > 0.5 ? smoothstep(1.0, 0.3, length(vec2(vQ.x, vQ.y * 2.0 - 1.0))) : (1.0 - abs(vQ.x)) * sin(vQ.y * 3.1416); gl_FragColor = vec4(uCol * uUnadapt, a * uA * vD);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }
  set(amount: number, snow: boolean, wind: THREE.Vector3, light: THREE.Color) {
    this.mesh.visible = amount > 0.02 && (snow || !this.far); const v = snow ? 1.1 : 7.5; this.u.uFall.value.set(wind.x * wind.z * 0.6, -v, wind.y * wind.z * 0.6); this.u.uSnow.value = snow ? 1 : 0; this.u.uCol.value.copy(light); this.u.uA.value = snow ? 0.85 : 0.16 + 0.2 * amount;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(((this.mesh.geometry as THREE.InstancedBufferGeometry).attributes.aSeed.count) * Math.min(1, 0.25 + amount * 0.75));
  }
  /** A new wind takes hold of what is already falling. */
  blow(wind: THREE.Vector3) { const f = this.u.uFall.value; f.x = wind.x * wind.z * 0.6; f.z = wind.y * wind.z * 0.6; }
  update(t: number, cam: THREE.Vector3) { if (this.last >= 0) this.u.uOff.value.addScaledVector(this.u.uFall.value, Math.max(0, t - this.last)); this.last = t; this.u.uTime.value = t % 1000; this.u.uCam.value.copy(cam); }
}
