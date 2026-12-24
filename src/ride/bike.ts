// src/ride/bike.ts
// The rider: an upright city bike and a person on it, in the model city's plain style.
// +x is forward. Legs follow the pedals by two-bone IK.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plain } from './materials';

const WHEEL_R = 0.34, CRANK = 0.17, BB = new THREE.Vector3(0.02, 0.29, 0), HIP = new THREE.Vector3(-0.2, 1.02, 0);

function tube(a: THREE.Vector3Like, b: THREE.Vector3Like, r: number, m: THREE.Material, r2 = r) {
  const A = new THREE.Vector3().copy(a as THREE.Vector3), B = new THREE.Vector3().copy(b as THREE.Vector3), d = B.clone().sub(A);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, d.length(), 12, 1), m);
  o.position.copy(A).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return o;
}
const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

export interface Clothes { coat: string; trousers: string; helmet: string; frame: string; bag: string | null; hair: string }
export const RIDER: Clothes = { coat: '#cfd3d2', trousers: '#2c3a4f', helmet: '#e6e4de', frame: '#1c3a35', bag: '#39473d', hair: '#4a3626' };

export class BikeRider {
  readonly group = new THREE.Group();
  private readonly lean = new THREE.Group();
  private readonly wheels: THREE.Object3D[] = [];
  private readonly crank = new THREE.Group();
  private readonly legs: { thigh: THREE.Mesh; shin: THREE.Mesh; foot: THREE.Mesh; side: number }[] = [];
  private readonly scarf: THREE.Mesh;
  private readonly front = new THREE.Group();
  private readonly white = new THREE.MeshStandardMaterial({ color: '#dddddd', emissive: '#ffffff' });
  private readonly red = new THREE.MeshStandardMaterial({ color: '#5a1010', emissive: '#ff1a12' });
  private t = 0;

  constructor(c: Clothes = RIDER) {
    const std = (color: string, roughness = 0.6, metalness = 0) => plain(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    const frame = std(c.frame, 0.32, 0.2), rubber = std('#141516', 0.92), metal = std('#a9adb0', 0.32, 0.85), leather = std('#4a3222', 0.6);
    const coat = std(c.coat, 0.86), trousers = std(c.trousers, 0.95), skin = std('#c69a80', 0.6), shoe = std('#d8d5cd', 0.7), helmet = std(c.helmet, 0.38), hair = std(c.hair, 0.8);
    const add = (...o: THREE.Object3D[]) => this.lean.add(...o);

    for (const x of [-0.53, 0.55]) {
      const w = new THREE.Group();
      w.add(new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R - 0.02, 0.021, 10, 44), rubber), new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R - 0.045, 0.01, 6, 44), metal));
      const spokes: THREE.Vector3[] = [];
      for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; spokes.push(v(0, 0, i % 2 ? 0.025 : -0.025), v(Math.cos(a) * (WHEEL_R - 0.05), Math.sin(a) * (WHEEL_R - 0.05))); }
      w.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(spokes), new THREE.LineBasicMaterial({ color: '#aeb6bc', transparent: true, opacity: 0.7 })));
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 10), metal); hub.rotation.x = Math.PI / 2; w.add(hub);
      w.position.set(x, WHEEL_R, 0); this.wheels.push(w); (x > 0 ? this.front : this.lean).add(w);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R + 0.035, 0.016, 6, 30, x < 0 ? 2.6 : 1.9), frame); guard.scale.z = 1.8; guard.position.set(x, WHEEL_R, 0); guard.rotation.z = x < 0 ? 0.75 : 0.9;
      (x > 0 ? this.front : this.lean).add(guard);
    }
    const seat = v(-0.2, 0.86), head = v(0.4, 0.83), rear = v(-0.53, WHEEL_R);
    add(tube(BB, seat, 0.017, frame), tube(BB, head, 0.02, frame), tube(v(-0.1, 0.58), v(0.38, 0.9), 0.017, frame));
    for (const z of [-0.045, 0.045]) add(tube({ x: rear.x, y: rear.y, z }, { x: BB.x, y: BB.y, z: z * 0.6 }, 0.01, frame), tube({ x: rear.x, y: rear.y, z }, { x: -0.16, y: 0.74, z: z * 0.3 }, 0.009, frame));
    const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 10), leather); saddle.scale.set(1.05, 0.32, 0.75); saddle.position.set(-0.22, 0.92, 0); add(saddle);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.012, 0.13), metal); rack.position.set(-0.56, 0.75, 0); add(rack);

    for (const z of [-0.05, 0.05]) this.front.add(tube({ x: 0.55, y: WHEEL_R, z }, { x: 0.43, y: 0.76, z }, 0.011, frame));
    this.front.add(tube(v(0.43, 0.76), v(0.36, 1.06), 0.016, frame), tube(v(0.36, 1.06, -0.13), v(0.36, 1.06, 0.13), 0.013, metal));
    for (const s of [-1, 1]) { this.front.add(tube(v(0.36, 1.06, 0.13 * s), v(0.2, 1.09, 0.27 * s), 0.013, metal), tube(v(0.23, 1.084, 0.25 * s), v(0.1, 1.09, 0.3 * s), 0.019, leather)); }
    // A wicker-coloured basket, because it is Copenhagen.
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.22, 4, 1, true), plain(new THREE.MeshStandardMaterial({ color: '#6e5638', roughness: 0.95, side: THREE.DoubleSide }))); basket.rotation.y = Math.PI / 4; basket.scale.z = 1.25; basket.position.set(0.63, 0.94, 0); this.front.add(basket);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.25), basket.material); bottom.position.set(0.63, 0.84, 0); this.front.add(bottom);
    // Lights, as the law asks: white in front, red behind.
    const lampF = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), this.white); lampF.position.set(0.47, 0.8, 0); this.front.add(lampF);
    const lampR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.07), this.red); lampR.position.set(-0.75, 0.74, 0); add(lampR);
    add(this.front);

    this.crank.position.copy(BB);
    this.crank.add(new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.008, 6, 28), metal));
    for (const s of [-1, 1]) { this.crank.add(tube(v(0, 0, 0.06 * s), v(CRANK * s, 0, 0.075 * s), 0.01, metal)); const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.09), rubber); p.position.set(CRANK * s, 0, 0.12 * s); this.crank.add(p); }
    add(this.crank);

    const chest = v(-0.05, 1.5), neck = v(-0.02, 1.58);
    // A jacket: narrow at the waist, wide at the shoulders, a hem that flares over the saddle.
    const cut = [[0.0, -0.30], [0.175, -0.30], [0.178, -0.24], [0.158, -0.12], [0.160, 0.02], [0.176, 0.14], [0.172, 0.22], [0.135, 0.285], [0.07, 0.325], [0.0, 0.33]].map(([r, y]) => new THREE.Vector2(r, y));
    const torso = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(cut).getPoints(40), 28), coat); torso.position.set(-0.12, 1.26, 0); torso.rotation.z = -0.26; torso.scale.set(0.72, 1, 1.14); add(torso);
    if (c.bag) { const cloth = std(c.bag, 0.9), bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.2, 8, 18), cloth); bag.scale.set(0.62, 1, 1.08); bag.position.set(-0.29, 1.32, 0); bag.rotation.z = -0.26; const pocket = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.09, 6, 14), cloth); pocket.scale.set(0.5, 1, 1.15); pocket.position.set(-0.365, 1.25, 0); pocket.rotation.z = -0.26; add(bag, pocket); for (const s of [-1, 1]) add(tube(v(-0.16, 1.52, 0.1 * s), v(0.03, 1.42, 0.115 * s), 0.016, cloth)); }
    const mop = new THREE.Mesh(new THREE.SphereGeometry(0.112, 20, 14), hair); mop.scale.set(1.0, 1.1, 0.92); mop.position.set(0.0, 1.69, 0); add(mop);
    const hips = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12), trousers); hips.scale.set(0.95, 0.72, 1.05); hips.position.copy(HIP); add(hips);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), skin); skull.scale.set(1.02, 1.18, 0.88); skull.position.set(0.035, 1.71, 0); add(skull, tube(chest, neck.clone().add(v(0.02, 0.06)), 0.05, skin));
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.132, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), helmet); lid.scale.set(1.12, 0.98, 0.92); lid.position.set(0.02, 1.735, 0); lid.rotation.z = 0.08; add(lid);
    for (const s of [-1, 1]) { const el = v(0.08, 1.2, 0.27 * s); add(tube(v(-0.04, 1.44, 0.18 * s), el, 0.058, coat, 0.048), tube(el, v(0.17, 1.12, 0.275 * s), 0.046, coat, 0.034)); const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), skin); hand.position.set(0.18, 1.105, 0.276 * s); const sh = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), coat); sh.position.set(-0.04, 1.45, 0.17 * s); const e2 = new THREE.Mesh(new THREE.SphereGeometry(0.049, 12, 10), coat); e2.position.copy(el); add(hand, sh, e2); }
    for (const s of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.34, 6, 14), trousers), shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.36, 6, 12), trousers), foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.15, 6, 10), shoe);
      add(thigh, shin, foot); this.legs.push({ thigh, shin, foot, side: s });
    }
    // The scarf points where the air the rider feels is going.
    const sg = new THREE.PlaneGeometry(0.62, 0.13, 14, 1); sg.translate(-0.31, 0, 0);
    this.scarf = new THREE.Mesh(sg, plain(new THREE.MeshStandardMaterial({ color: '#6b747b', roughness: 1, side: THREE.DoubleSide }))); this.scarf.position.set(-0.08, 1.56, 0); add(this.scarf);
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.034, 8, 18), this.scarf.material as THREE.Material); wrap.rotation.x = Math.PI / 2; wrap.position.set(-0.01, 1.575, 0); add(wrap);
    this.group.add(this.lean);
    this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.pose(0);
  }

  /** Lamp brightness in the scene's units; 0 by day. */
  lights(e: number) { this.white.emissiveIntensity = e * 3; this.red.emissiveIntensity = e * 1.6; }

  private pose(a: number) {
    this.crank.rotation.z = -a;
    for (const l of this.legs) {
      const px = BB.x + Math.cos(-a) * CRANK * l.side, py = BB.y + Math.sin(-a) * CRANK * l.side, z = 0.12 * l.side, hz = 0.09 * l.side;
      const ankle = v(px - 0.05, py + 0.1, z), hip = v(HIP.x, HIP.y, hz), A = 0.45, B = 0.46;
      const d = ankle.clone().sub(hip), L = Math.min(d.length(), A + B - 0.005), u = d.normalize();
      const k = (A * A - B * B + L * L) / (2 * L), h = Math.sqrt(Math.max(0, A * A - k * k)), n = v(-u.y, u.x, 0).multiplyScalar(-u.y > 0 ? 1 : -1);
      const knee = hip.clone().addScaledVector(u, k).addScaledVector(n, h);
      const put = (m: THREE.Mesh, p: THREE.Vector3, q: THREE.Vector3) => { m.position.copy(p).add(q).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(v(0, 1, 0), q.clone().sub(p).normalize()); };
      put(l.thigh, hip, knee); put(l.shin, knee, ankle); l.foot.position.set(px + 0.02, py + 0.045, z); l.foot.rotation.z = Math.PI / 2 - 0.12;
    }
  }

  /** felt: air relative to the rider in the bike's frame (x forward, z right), m/s. */
  update(dt: number, speed: number, pedalling: boolean, turn: number, felt: { x: number; z: number }) {
    this.t += dt;
    for (const w of this.wheels) w.rotation.z -= (speed / WHEEL_R) * dt;
    if (pedalling) { this.crankA += Math.min(speed / 0.9, 8.4) * dt; this.pose(this.crankA); }
    this.lean.rotation.x += (turn * 0.5 - this.lean.rotation.x) * Math.min(1, dt * 5);
    this.front.rotation.y += (-turn * 0.35 - this.front.rotation.y) * Math.min(1, dt * 6);
    const sp = Math.hypot(felt.x, felt.z), pos = this.scarf.geometry.attributes.position, rise = Math.min(1, sp / 6);
    this.scarf.rotation.y = Math.atan2(felt.z, -felt.x);
    for (let i = 0; i < pos.count; i++) {
      const s = -pos.getX(i) / 0.62;
      pos.setZ(i, Math.sin(s * 7 - this.t * (5 + sp * 1.6)) * 0.05 * s * (0.4 + rise));
      pos.setY(i, (i < 15 ? 0.065 : -0.065) * (1 - 0.25 * s) - (1 - rise) * s * s * 0.5);
    }
    pos.needsUpdate = true;
  }
  private crankA = 0;
}

/** The same bicycle for ten metres away and more: two wheels, a frame, a bar. */
export function plainBike(): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [], put = (g: THREE.BufferGeometry, col: string) => { const n = g.toNonIndexed(), c = new THREE.Color(col), k = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < k.length; i += 3) c.toArray(k, i); n.deleteAttribute('uv'); n.setAttribute('color', new THREE.BufferAttribute(k, 3)); out.push(n); };
  const rod = (x0: number, y0: number, x1: number, y1: number, w: number, col: string, z = 0) => { const L = Math.hypot(x1 - x0, y1 - y0), g = new THREE.BoxGeometry(L, w, w); g.rotateZ(Math.atan2(y1 - y0, x1 - x0)); g.translate((x0 + x1) / 2, (y0 + y1) / 2, z); put(g, col); };
  for (const x of [-0.53, 0.53]) { const g = new THREE.TorusGeometry(0.33, 0.021, 3, 12); g.translate(x, 0.35, 0); put(g, '#191b1d'); }
  rod(-0.53, 0.35, -0.12, 0.30, 0.03, RIDER.frame); rod(-0.12, 0.30, -0.27, 0.86, 0.035, RIDER.frame); rod(-0.12, 0.30, 0.40, 0.80, 0.04, RIDER.frame); rod(-0.24, 0.72, 0.39, 0.84, 0.035, RIDER.frame); rod(-0.53, 0.35, -0.24, 0.72, 0.022, RIDER.frame); rod(0.53, 0.35, 0.37, 1.0, 0.032, RIDER.frame); rod(-0.40, 0.92, -0.16, 0.93, 0.07, '#22201d'); rod(-0.86, 0.71, -0.40, 0.71, 0.05, '#3a3d3f');
  { const g = new THREE.BoxGeometry(0.03, 0.03, 0.56); g.translate(0.34, 1.02, 0); put(g, '#2a2c2e'); } return mergeGeometries(out)!;
}

/** A parked bicycle as one piece, for streets full of them. Vertex colours carry the materials. */
export function parkedBike(): THREE.BufferGeometry {
  const r = new BikeRider({ ...RIDER, bag: null }), out: THREE.BufferGeometry[] = []; r.group.updateMatrixWorld(true);
  r.group.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; const p = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld), g = m.geometry.clone().applyMatrix4(m.matrixWorld); g.computeBoundingBox();
    if (p.y > 1.13 || (g.boundingBox!.max.y > 1.13)) return; if (/Capsule|Plane|Lathe/.test(m.geometry.type) || (m.geometry.type === 'SphereGeometry' && p.y > 0.95)) return;
    const c = (m.material as THREE.MeshStandardMaterial).color, n = g.index ? g.toNonIndexed() : g, k = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < k.length; i += 3) c.toArray(k, i); n.deleteAttribute('uv'); n.setAttribute('color', new THREE.BufferAttribute(k, 3)); out.push(n);
  });
  return mergeGeometries(out)!;
}
