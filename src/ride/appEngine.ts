// src/ride/appEngine.ts
// The app's view of the city: the light model in its aerial photo, a picture that settles when the
// camera rests, sharp photo tiles where it is near. Street-level tiles, tree crowns and parked bikes
// exist only for a rider at eye level (the film). Wind, routes, light and riding are RideEngine's.

import * as THREE from 'three';
import { dataUrl } from '../data/base';
import { Aerial, HALF, QUARTER } from './aerial';
import { parkedBike, plainBike } from './bike';
import type { TileMesh } from './cityMesh';
import { RideEngine } from './engine';
import { TILE_M } from './geo';
import { beforeTone, lightAt, type Light, type Weather } from './atmosphere';
import { plain, shared } from './materials';
import { CityModel } from './model';
import type { ModelMeta } from './modelMesh';
import { pointAt, type Track } from './nav';
import { FINEST, LARGE, Pace, SMALL } from './pace';
import { StillPicture } from './still';
import { loadPhotos } from './surfaces';

const PAINT = ['#ffffff', '#ffffff', '#c9d6e8', '#e8d9c0', '#d7e6d4', '#e6dcd6'];
const PACE = 'medvind.pace', TOUCH = ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'keydown', 'scroll'] as const;
/** What moves or glows on top of the city: drawn every frame, never part of the resting picture. */
const OVER = 1;
const LANE_STEP = 4, RIGHT = 1.7;

interface Tile { key: string; i: number; j: number; state: 'wait' | 'loading' | 'shown' | 'gone'; objs: THREE.Object3D[]; trees: Float32Array | null; far: THREE.InstancedMesh | null; bikes: Float32Array | null; map: Uint8Array | null; seen: number }

export interface Places { onPick: (p: { x: number; z: number }) => void; onRoute: (k: number) => void }

export class AppEngine extends RideEngine {
  readonly model: CityModel; readonly aerial: Aerial; /** The same photo at 25 cm, for what is nearest. */ readonly close: Aerial;
  private readonly low: boolean;
  private readonly picture: StillPicture;
  private readonly tiles = new Map<string, Tile>(); private have = new Set<string>(); private into: Tile | null = null; private idle: Worker[] = [];
  private readonly near: { wood: THREE.InstancedMesh; spray: THREE.InstancedMesh; cap: number; R: number };
  private readonly nearU = { value: new THREE.Vector4(1e9, 0, 0, 0) };
  private readonly eye = new THREE.Matrix4(); private readonly lens = new THREE.Matrix4(); private restS = 0; private dirtyS = 0;
  private armed = false; private photosAsked = false;
  /** Told how much of the first picture is here, 0..1. */
  onReady: (f: number) => void = () => {};
  taps: Places | null = null; private readonly best: boolean;

  constructor(host: HTMLElement, opts: { quality: 'high' | 'low' | 'best'; reducedMotion: boolean }) {
    super(host, { ...opts, quality: opts.quality === 'low' ? 'low' : 'high', later: true }); this.best = opts.quality === 'best'; if (this.best) this.budgetMs = 2500;
    this.fine = true; this.wide = 1.45; shared.uCalm.value = 0.42; this.low = opts.quality === 'low'; this.picture = new StillPicture(this.low ? 12 : 24, 4);
    this.sun.shadow.mapSize.setScalar(this.low ? 1024 : 2048); this.sun.shadow.radius = 1.2; this.renderer.shadowMap.autoUpdate = false; this.sun.layers.enableAll();
    this.camera.layers.enableAll(); { let was: number[] = []; try { was = JSON.parse(localStorage.getItem(PACE) ?? '[]') as number[]; } catch { /* not kept here */ } const most = Math.min(devicePixelRatio, this.best ? 2.6 : 2.25); this.tuner = this.best ? new Pace(FINEST, 0, most, most, most) : new Pace(this.low ? SMALL : LARGE, was[0] ?? (this.low ? 2 : 1), was[1] ?? (this.low ? 1.75 : most), most); }
    this.pixel = this.screenPx(this.tuner.step.px); this.picture.samples = this.tuner.step.s; this.picture.part = Math.min(1, this.tuner.step.px / this.pixel); this.renderer.setPixelRatio(this.pixel); for (const k of TOUCH) addEventListener(k, this.touch, { capture: true, passive: true });
    this.aerial = new Aerial(this.renderer, HALF, this.low ? 4 : 6, () => this.stale()); this.close = new Aerial(this.renderer, QUARTER, this.low ? 0 : this.renderer.capabilities.maxTextureSize >= 8192 ? 4 : 3, () => this.stale());
    this.model = new CityModel({ aerial: this.aerial, close: this.close, small: this.low, season: this.season, kit: this.kit, changed: () => { this.stale(); this.onReady(this.ready); }, onMeta: (m) => this.meet(m), onSky: (s) => { this.skyPix = { ...s, n: 1 }; } });
    this.scene.add(this.model.group);
    for (const o of [this.streaks.mesh, this.rain.mesh, this.farSnow.mesh, this.routeGroup, this.altGroup]) o.traverse((q) => q.layers.set(OVER));
    const cap = this.low ? 26 : 90, make = (g: THREE.BufferGeometry, m: THREE.Material) => { const im = new THREE.InstancedMesh(g, m, cap); im.count = 0; im.frustumCulled = false; im.receiveShadow = true; im.setColorAt(0, new THREE.Color(1, 1, 1)); this.scene.add(im); return im; };
    this.near = { wood: make(this.kit.wood, this.treeMats.wood), spray: make(this.kit.spray, this.treeMats.spray), cap, R: this.low ? 34 : 75 }; this.near.wood.castShadow = true; this.near.spray.castShadow = this.season !== 'bare';
    this.hideNear(this.treeMats.far);
    this.controls.minDistance = 260; this.controls.maxDistance = 40000; this.controls.maxPolarAngle = 1.3; this.controls.addEventListener('start', () => { this.moved = true; }); this.listenTaps(); this.controls.target.set(250, 0, -250); this.camera.position.set(250, 2750, 2700);
    this.begin(); void this.warm();
  }

  // ------------------------------------------------------------ loading

  /** False until the shaders of the sky and the city are made. Nothing is drawn before that, so nothing stalls. */
  private lit = false; private sunny = true;
  private async warm() {
    const r = this.renderer, env = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); Object.assign(env.texture, { isPMREMTexture: true, mipmaps: [0, 1, 2, 3, 4, 5].map((l) => ({ width: 256 >> l, height: 256 >> l })) }); // stands in for the sky's light: shaders are made for its size
    const make = (list: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...list); r.setRenderTarget(this.picture.stage(r)); const p = r.compileAsync(g, this.camera, this.scene); r.setRenderTarget(null); return p; };
    this.sun.castShadow = true; this.scene.environment = env.texture; const water = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mats.water), dome = new THREE.Mesh(this.air.dome.geometry, this.air.dome.material);
    const soon = Promise.all([this.air.warm(), make([...this.model.samples(), water, dome]), this.picture.warm(r), r.compileAsync(this.streaks.mesh, this.camera, this.scene)]); this.scene.environment = null;
    await soon; if (this.disposed) return; while (this.weather && this.weather !== this.shone) { this.due = this.weather; await this.newLight(); if (this.disposed) return; } this.lit = true; env.dispose(); this.onReady(this.ready);
    // The street's own materials, in the quiet after the first picture, so a ride starts without a hitch.
    if (this.eyeLevel) setTimeout(() => { if (this.disposed) return; const im = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.InstancedMesh(g, m, 1); q.setColorAt(0, new THREE.Color(1, 1, 1)); q.receiveShadow = true; return q; }, one = (m: THREE.Material) => { const q = new THREE.Mesh(water.geometry, m); q.receiveShadow = true; return q; }; void make([one(this.mats.ground), one(this.mats.buildings), im(this.kit.far, this.treeMats.far), im(this.kit.wood, this.treeMats.wood), im(this.kit.spray, this.treeMats.spray)]); }, 1200);
  }
  /** How much of the first picture is here, 0..1. */
  get ready() { return Math.min(this.model.ready, this.lit ? 1 : 0.9); }

  protected override async load() { this.send({ type: 'load', box: [-14000, -13500, 13000, 13000], field: [-3300, -4000, 3500, 3700] }); }

  private meet(m: ModelMeta) {
    const [i0, j0, nx, nz] = m.grid; // tiles on the rim are cut off mid-block: there the model stays
    for (const [i, j] of m.tiles) if (i > i0 && j > j0 && i < i0 + nx - 1 && j < j0 + nz - 1) this.have.add(`${i}_${j}`);
    this.tilesTotal = 1; this.tilesDone = 1; setTimeout(() => this.model.region(), 400);
  }

  private stale() { this.picture?.stale(); this.dirtyS = 0; }

  /** Street-level tiles wanted now: around the rider and ahead, or under a camera close to the ground. */
  private want(): Map<string, number> {
    const out = new Map<string, number>(); if (!this.eyeLevel) return out; const add = (x: number, z: number, R: number, near: number) => { for (let i = Math.floor((x - R) / TILE_M); i <= Math.floor((x + R) / TILE_M); i++) for (let j = Math.floor((z - R) / TILE_M); j <= Math.floor((z + R) / TILE_M); j++) { const k = `${i}_${j}`; if (this.have.has(k)) { const d = near + Math.hypot((i + 0.5) * TILE_M - x, (j + 0.5) * TILE_M - z); out.set(k, Math.min(out.get(k) ?? 1e9, d)); } } };
    if (this.track && (this.mode === 'ride' || this.armed)) { const t = this.track, ahead = this.low ? 520 : 760; for (let d = -120; d <= ahead; d += 60) if (this.dist + d >= 0 && this.dist + d <= t.lengthM) { const p = pointAt(t, this.dist + d); add(p.x, p.z, this.low ? 130 : 210, Math.max(0, d)); } }
    else if (this.mode === 'overview') { const c = this.camera.position, g = this.controls.target, D = c.distanceTo(g); if (D < 620 && !this.fly) add(g.x, g.z, this.low ? 180 : 300, 0); }
    return out;
  }

  private stream() {
    if (!this.model.meta) return;
    const want = this.want(), now = shared.uTime.value;
    for (const [k] of want) { let t = this.tiles.get(k); if (!t) { const [i, j] = k.split('_').map(Number); t = { key: k, i, j, state: 'wait', objs: [], trees: null, far: null, bikes: null, map: null, seen: now }; this.tiles.set(k, t); } t.seen = now; }
    const far = this.mode === 'overview' && this.camera.position.distanceTo(this.controls.target) > 900;
    for (const [k, t] of this.tiles) if (!want.has(k) && t.state !== 'loading' && (now - t.seen > 12 || (far && !this.armed) || this.tiles.size > (this.low ? 26 : 60))) this.drop(t);
    if (want.size && !this.photosAsked) { this.photosAsked = true; void loadPhotos(this.q.photo, 8).then((t) => { shared.uTexC.value = t.color; shared.uTexN.value = t.normal; shared.uPhoto.value = 1; this.stale(); }).catch((e) => console.warn('photos', e)); }
    if (want.size && !this.workers.length) for (let k = 0; k < (this.low ? 2 : 3); k++) { const w = new Worker(new URL('./cityWorker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e: MessageEvent<{ key: string; mesh?: TileMesh; error?: string }>) => { this.idle.push(w); const t = this.tiles.get(e.data.key); if (t && t.state === 'loading') { if (e.data.mesh) { this.into = t; this.addTile(t.key, e.data.mesh); this.into = null; } else { console.warn('tile', e.data.error); t.state = 'gone'; } } this.feed(); }; this.workers.push(w); this.idle.push(w); }
    this.feed();
  }
  private feed() {
    if (this.disposed) return; const want = this.want(), next = [...this.tiles.values()].filter((t) => t.state === 'wait' && want.has(t.key)).sort((a, b) => want.get(a.key)! - want.get(b.key)!);
    while (this.idle.length && next.length) { const t = next.shift()!; t.state = 'loading'; this.idle.pop()!.postMessage({ url: dataUrl(`ride/t/${t.key}.bin.gz`), key: t.key, ...this.passing(t) }); }
  }
  /** The part of the way that runs through a tile, in the tile's own metres: only walls beside it get modelled windows, the rest have theirs drawn. */
  private passing(t: Tile): { rich: boolean; way?: Float32Array } {
    const r = this.track; if (!r || this.low || !this.eyeLevel || !(this.mode === 'ride' || this.armed)) return { rich: false }; const x = (t.i + 0.5) * TILE_M, z = (t.j + 0.5) * TILE_M, out: number[] = [];
    for (let d = 0; d < r.lengthM; d += 9) { const p = pointAt(r, d); if (Math.abs(p.x - x) < 205 && Math.abs(p.z - z) < 205) out.push(p.x - x, p.z - z); } return out.length ? { rich: true, way: Float32Array.from(out) } : { rich: false };
  }

  protected override fix(o: THREE.Object3D) { super.fix(o); this.into?.objs.push(o); }
  protected override addTile(key: string, t: TileMesh) {
    super.addTile(key, t); const q = this.into!; q.state = 'shown'; q.map = t.track; this.laneFor(); this.stale();
  }
  protected override cut(i: number, j: number) { this.model.cut(i, j, true); }
  protected override plant(at: Float32Array, x: number, z: number) {
    const q = this.into!, n = Math.floor(at.length / 4); q.trees = new Float32Array(n * 4); if (!n) return;
    const im = new THREE.InstancedMesh(this.kit.far, this.treeMats.far, n), M = new THREE.Matrix4(), c = new THREE.Color();
    for (let k = 0; k < n; k++) { const wx = at[k * 4] + x, wz = at[k * 4 + 1] + z, h = at[k * 4 + 2] * 1.05; q.trees.set([wx, wz, h, Math.abs(Math.sin(at[k * 4] * 12.9 + at[k * 4 + 1] * 78.2) * 43758.5) % 1], k * 4); im.setMatrixAt(k, this.pose(q.trees, k, M, x, z)); im.setColorAt(k, this.shade(q.trees[k * 4 + 3], c)); }
    im.computeBoundingSphere(); im.position.set(x, 0.1, z); im.castShadow = im.receiveShadow = true; q.far = im; this.fix(im);
  }
  protected override park(p: Float32Array, x: number, z: number) { const q = this.into!; q.bikes = p.slice(); for (let k = 0; k < p.length; k += 3) { q.bikes[k] += x; q.bikes[k + 1] += z; } }
  private readonly Q = new THREE.Quaternion(); private readonly E = new THREE.Euler(); private readonly P = new THREE.Vector3(); private readonly S = new THREE.Vector3();
  private pose(a: Float32Array, k: number, M: THREE.Matrix4, ox: number, oz: number) { const h = a[k * 4 + 2], r = a[k * 4 + 3], r2 = (r * 97.3) % 1, w = h * (0.82 + r2 * 0.34); return M.compose(this.P.set(a[k * 4] - ox, 0, a[k * 4 + 1] - oz), this.Q.setFromEuler(this.E.set((r2 - 0.5) * 0.06, r * 6.28, (r - 0.5) * 0.06)), this.S.set(w, h, w)); }
  private shade(r: number, c: THREE.Color) { return c.setRGB(0.86 + r * 0.26, 0.88 + ((r * 97.3) % 1) * 0.2, 0.84 + r * 0.22); }

  private drop(t: Tile) {
    this.tiles.delete(t.key); if (t.state !== 'shown') return;
    for (const o of t.objs) { this.scene.remove(o); const m = o as THREE.Mesh, shareGeo = (o as THREE.InstancedMesh).isInstancedMesh; if (shareGeo) (o as THREE.InstancedMesh).dispose(); else m.geometry?.dispose(); }
    const gone = new Set(t.objs); for (const l of [this.bulbs as THREE.Object3D[]]) for (let k = l.length - 1; k >= 0; k--) if (gone.has(l[k])) l.splice(k, 1);
    this.model.cut(t.i, t.j, false); this.stale();
  }

  /** Trees close by grow twigs and leaves; the picture of the same tree steps aside. */
  private crowns() {
    const c = this.camera.position, on = c.y < 160, list: [number, Tile, number][] = [], R = this.near.R;
    if (on) for (const t of this.tiles.values()) { const a = t.trees; if (!a || Math.abs((t.i + 0.5) * TILE_M - c.x) > TILE_M / 2 + R || Math.abs((t.j + 0.5) * TILE_M - c.z) > TILE_M / 2 + R) continue; for (let k = 0; k < a.length / 4; k++) { const d = Math.hypot(a[k * 4] - c.x, a[k * 4 + 1] - c.z); if (d < R) list.push([d, t, k]); } }
    list.sort((a, b) => a[0] - b[0]); const n = Math.min(this.near.cap, list.length), r = list.length > n ? list[n][0] : R, M = new THREE.Matrix4(), col = new THREE.Color();
    for (let q = 0; q < n; q++) { const [, t, k] = list[q]; this.pose(t.trees!, k, M, 0, 0); M.elements[13] = 0.1; for (const m of [this.near.wood, this.near.spray]) { m.setMatrixAt(q, M); m.setColorAt(q, this.shade(t.trees![k * 4 + 3], col)); } }
    for (const m of [this.near.wood, this.near.spray]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    this.nearU.value.set(c.x, c.z, on ? r - 0.001 : 0, 0); this.racks(c, on);
  }
  /** Parked bikes: whole ones beside the rider, plain ones down the street. */
  private racks(c: THREE.Vector3, on: boolean) {
    const far = this.low ? 70 : 150, close = this.low ? 9 : 20, list: [number, Float32Array, number][] = [];
    if (on) for (const t of this.tiles.values()) { const a = t.bikes; if (!a || Math.abs((t.i + 0.5) * TILE_M - c.x) > TILE_M / 2 + far || Math.abs((t.j + 0.5) * TILE_M - c.z) > TILE_M / 2 + far) continue; for (let k = 0; k < a.length; k += 3) { const d = Math.hypot(a[k] - c.x, a[k + 1] - c.z); if (d < far) list.push([d, a, k]); } }
    list.sort((a, b) => a[0] - b[0]); if (list.length && !this.rack) this.rack = this.build(); if (!this.rack) return; const [fine, coarse] = this.rack, M = new THREE.Matrix4(), S = this.S.set(1, 1, 1).clone(), col = new THREE.Color(); let n = 0, m = 0;
    for (const [d, a, k] of list) { const near = d < close && n < fine.instanceMatrix.count, im = near ? fine : coarse; if (!near && m >= coarse.instanceMatrix.count) break; const r = Math.abs(Math.sin(a[k] * 91.7 + a[k + 1] * 37.1)), at = near ? n++ : m++; im.setMatrixAt(at, M.compose(this.P.set(a[k], 0.12, a[k + 1]), this.Q.setFromEuler(this.E.set(0.07 + r * 0.06, a[k + 2], 0, 'YXZ')), S)); im.setColorAt(at, col.set(PAINT[Math.floor(r * 5.99)]).multiplyScalar(0.9 + r * 0.5)); }
    this.E.order = 'XYZ'; fine.count = n; coarse.count = m; for (const q of this.rack) { q.visible = q.count > 0; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; }
  }
  private rack: [THREE.InstancedMesh, THREE.InstancedMesh] | null = null;
  private build(): [THREE.InstancedMesh, THREE.InstancedMesh] { const mat = plain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), 'parked'), one = (g: THREE.BufferGeometry, n: number) => { const im = new THREE.InstancedMesh(g, mat, n); im.count = 0; im.frustumCulled = false; im.castShadow = im.receiveShadow = true; im.setColorAt(0, new THREE.Color(1, 1, 1)); this.scene.add(im); return im; }; return [one(parkedBike(), this.low ? 6 : 34), one(plainBike(), this.low ? 90 : 420)]; }
  private hideNear(m: THREE.Material) { const inner = m.onBeforeCompile, U = this.nearU, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { inner.call(m, s, r); s.uniforms.uNearT = U; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uNearT;').replace('#include <project_vertex>', 'if (distance((modelMatrix * instanceMatrix[3]).xz, uNearT.xy) < uNearT.z) transformed = vec3(0.0);\n#include <project_vertex>'); }; m.customProgramCacheKey = () => `${key}-near`; }

  // ------------------------------------------------------------ the rider's line

  /** Metres right of the street's line to ride at: the middle of the cycle track where there is one, known as far as the tiles are. */
  private laneFor() {
    const t = this.track; if (!t) return; const n = Math.ceil(t.lengthM / LANE_STEP) + 1, old = this.lane;
    const raw = new Float32Array(n).fill(RIGHT), was = this.offsetAt(this.dist), a = Math.max(0, Math.floor((this.dist - 60) / LANE_STEP)), b = Math.min(n - 1, Math.ceil((this.dist + 1100) / LANE_STEP));
    for (let i = a; i <= b; i++) {
      const p = pointAt(t, i * LANE_STEP), q0 = pointAt(t, i * LANE_STEP - 5), q1 = pointAt(t, i * LANE_STEP + 5); let dx = q1.x - q0.x, dz = q1.z - q0.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; let first = -1, last = -1;
      for (let r = 1.5; r < 12; r += 0.5) { if (this.onTrack(p.x - dz * r, p.z + dx * r)) { if (first < 0) first = r; last = r; } else if (first >= 0) break; }
      raw[i] = first < 0 ? NaN : (first + last) / 2;
    }
    const med = Array.from(raw, (_, i) => { if (i < a || i > b) return RIGHT; const w = Array.from(raw.subarray(Math.max(0, i - 4), i + 5)).filter((q) => q === q).sort((x, y) => x - y); return w.length >= 4 ? w[w.length >> 1] : RIGHT; });
    let s = med; for (let k = 0; k < 8; k++) s = s.map((q, i) => (s[Math.max(0, i - 1)] + q * 2 + s[Math.min(n - 1, i + 1)]) / 4);
    this.lane = Float32Array.from(s); if (old && this.mode === 'ride') this.aside += was - this.offsetAt(this.dist); if (this.mode === 'ride' || this.armed) this.drawRoute(t);
  }
  /** The rider's line was corrected under them: they drift over to it instead of jumping. */
  private aside = 0;
  protected override placeBike(dt: number) {
    super.placeBike(dt); if (Math.abs(this.aside) < 0.01) return; this.aside *= Math.exp(-dt * 0.9); const g = this.bike.group, y = g.rotation.y; g.position.x += Math.sin(y) * this.aside; g.position.z += Math.cos(y) * this.aside;
  }
  private onTrack(x: number, z: number) { const i = Math.floor(x / TILE_M), j = Math.floor(z / TILE_M), m = this.tiles.get(`${i}_${j}`)?.map; return !!m && m[Math.floor(z - j * TILE_M) * TILE_M + Math.floor(x - i * TILE_M)] === 1; }

  // ------------------------------------------------------------ riding for real

  /** Where the phone says the rider is along the way, and how fast; null for the preview. */
  live: { d: number; v: number } | null = null;
  protected override ride(dt: number) {
    const l = this.live, t = this.track; if (!l || !t) { super.ride(dt); return; }
    this.speed += (l.v - this.speed) * Math.min(1, dt * 2); this.dist = Math.max(0, Math.min(t.lengthM, this.dist + this.speed * dt + (l.d - this.dist) * Math.min(1, dt * 0.9))); l.d += l.v * dt * 0.9; this.placeBike(dt);
    const i = pointAt(t, this.dist).index, A = this.breeze, lag = Math.min(1, dt * 1.6), y = this.bike.group.rotation.y, fx = Math.cos(y), fz = -Math.sin(y); A.x += (t.air[i * 2] - A.x) * lag; A.z += (t.air[i * 2 + 1] - A.z) * lag; A.ms = Math.hypot(A.x, A.z);
    const ahead = A.x * fx + A.z * fz, side = -A.x * fz + A.z * fx, to = (Math.atan2(side, ahead) * 180) / Math.PI; this.head = -ahead; A.deg += (((to - A.deg) % 360) + 540) % 360 - 180; this.bike.update(dt, this.speed, this.speed > 1, this.turn, { x: ahead - this.speed, z: side });
  }

  override seek(d: number) { const jump = Math.abs(d - this.dist) > 40; super.seek(d); if (jump) { this.lane = null; this.aside = 0; this.stream(); this.laneFor(); } }
  private rise = 0;
  /** Down in the street with the rider, as in the film. The app itself follows from above the roofs. */
  eyeLevel = false; flight = { rise: 1, tilt: 0.92, far: 430 };
  /** On the street in the preview; a bird's height above the rider when navigating, and higher still where the street detail ends. */
  protected override chase(dt: number) {
    super.chase(dt); const g = this.bike.group.position, known = this.have.has(`${Math.floor(g.x / TILE_M)}_${Math.floor(g.z / TILE_M)}`), want = this.eyeLevel ? (!known ? 1 : this.live ? 0.62 : 0) : this.flight.rise; this.rise += (want - this.rise) * Math.min(1, dt * 0.9); const k = this.rise; this.aloft = Math.min(1, k * 1.8); this.reach = 1 + k * 5; if (k < 0.004) return;
    const D = Math.exp(THREE.MathUtils.lerp(Math.log(7.6), Math.log(this.eyeLevel ? 320 : this.flight.far), k)) * this.orbit.zoom, el = (this.eyeLevel ? THREE.MathUtils.lerp(0.235, 0.92, Math.min(1, k * 1.5)) : this.flight.tilt) + this.orbit.pitch * 0.5, yaw = this.chaseYaw + this.orbit.yaw, f = 6 + D * 0.24 * k;
    this.aim.set(g.x + Math.cos(this.chaseYaw) * f, 1.55 * (1 - k), g.z - Math.sin(this.chaseYaw) * f); this.camP.set(this.aim.x - Math.cos(yaw) * Math.cos(el) * D, 1.3 + Math.sin(el) * D, this.aim.z + Math.sin(yaw) * Math.cos(el) * D);
  }

  /** Where the rider is, for a camera too high to see them: a disc with an arrow, the same size on the screen at every height. */
  private spot: THREE.Group | null = null;
  private point() {
    const on = this.mode === 'ride' && this.aloft > 0.25; if (!on) { if (this.spot) this.spot.visible = false; return; }
    if (!this.spot) {
      const g = (this.spot = new THREE.Group()), flat = (geo: THREE.BufferGeometry, col: string, k: number) => { const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, toneMapped: false, depthTest: false, transparent: true })); m.renderOrder = 20 + k; m.position.y = 0.5; m.layers.set(OVER); g.add(m); };
      const a = new THREE.Shape(); a.moveTo(0.62, 0); a.lineTo(-0.42, 0.46); a.lineTo(-0.2, 0); a.lineTo(-0.42, -0.46); a.closePath(); flat(new THREE.CircleGeometry(1.3, 40), '#ffffff', 0); flat(new THREE.CircleGeometry(1.06, 40), '#1369a8', 1); flat(new THREE.ShapeGeometry(a), '#ffffff', 2); this.scene.add(g);
    }
    const b = this.bike.group; this.spot.visible = true; this.spot.position.copy(b.position); this.spot.rotation.y = b.rotation.y; this.spot.scale.setScalar(this.camera.position.distanceTo(b.position) * 0.021);
  }

  // ------------------------------------------------------------ what the app shows

  /** The person has moved the map since it was last framed for them. */
  moved = false;
  /** Every way in view, north up, in the part of the screen the panels leave free. */
  override frameRoute(instant = false) { // on a tall screen the way runs up it, start at the bottom
    const list = this.lines.length ? this.lines : this.track ? [this.track] : []; if (!list.length) return; const pts: THREE.Vector3[] = []; for (const t of list) for (let k = 0; k < t.pts.length; k += 6) pts.push(new THREE.Vector3(t.pts[k], 0, t.pts[k + 1]));
    const t = list[0], n = t.pts.length, tall = this.host.clientHeight > this.host.clientWidth; this.frameThese(pts, instant, 700, tall ? Math.atan2(t.pts[n - 2] - t.pts[0], -(t.pts[n - 1] - t.pts[1])) : 0);
  }
  framePlaces(list: { x: number; z: number }[]) { this.frameThese(list.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, 900); }
  private frameThese(pts: THREE.Vector3[], instant: boolean, least = 700, up = 0) {
    this.moved = false; const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), tall = h > w, el = THREE.MathUtils.degToRad(tall ? 48 : 43), v = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), free = { x: Math.max(0.35, 1 - this.insets.left / w), y: Math.max(0.3, 1 - (this.insets.bottom + this.insetTop) / h) }, tx = v * (w / h) * free.x * 0.80, ty = v * free.y * (tall ? 0.86 : 0.78);
    const sx = Math.sin(up), cx = Math.cos(up), F = new THREE.Vector3(sx * Math.cos(el), -Math.sin(el), -cx * Math.cos(el)), U = new THREE.Vector3(sx * Math.sin(el), Math.cos(el), -cx * Math.sin(el)), Rt = new THREE.Vector3(cx, 0, sx), box = new THREE.Box3().setFromPoints(pts), aim = box.getCenter(new THREE.Vector3()); aim.y = 0; let D = Math.max(least, box.getSize(new THREE.Vector3()).length()); const q = new THREE.Vector3();
    for (let it = 0; it < 24; it++) { // move the aim to the middle of what is seen, then back off until all of it fits
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9, need = 0; for (const p of pts) { q.subVectors(p, aim); const z = D + q.dot(F), x = q.dot(Rt) / z, y = q.dot(U) / z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); need = Math.max(need, Math.abs(x) / tx, Math.abs(y) / ty); }
      const mx = ((x0 + x1) / 2) * D * 0.7, my = (((y0 + y1) / 2) * D / Math.sin(el)) * 0.7; aim.x += cx * mx + sx * my; aim.z += sx * mx - cx * my; D = Math.max(least, D * (1 + (need - 1) * 0.6));
    }
    const p = new THREE.Vector3(aim.x - sx * Math.cos(el) * D, Math.sin(el) * D, aim.z + cx * Math.cos(el) * D);
    if (instant) { this.camera.position.copy(p); this.controls.target.copy(aim); this.fly = null; } else this.fly = { t: 0, dur: 1.8, p0: this.camera.position.clone(), q0: this.controls.target.clone(), p1: p, q1: aim };
  }

  private lines: Track[] = []; private on = 0;
  /** All the ways there, each painted by its wind; one of them chosen. */
  setRoutes(list: Track[], chosen: number) {
    const same = list.length === this.lines.length && list.every((t, k) => t === this.lines[k]); this.on = chosen;
    if (!same) { this.lines = list; this.altU = list.length ? this.alternatives(list, list) : []; this.altGroup.traverse((q) => q.layers.set(OVER)); }
    this.altU.forEach((u, k) => { u.a.value = k === chosen ? 0 : 0.5; u.shown.value = 1; });
    const t = list[chosen] ?? null; if (t !== this.track) { this.setRoute(t); this.latticeAt.pitch = 0; }
  }
  /** Another line under the same rider: `at` finds their place on it, and they keep their speed. */
  changeLine(list: Track[], chosen: number, at: (t: Track, x: number, z: number) => number) {
    const old = this.track, t = list[chosen]; if (!old || !t || t === old) { this.setRoutes(list, chosen); return; }
    const p = pointAt(old, this.dist), d = at(t, p.x, p.z), v = this.speed; this.setRoutes(list, chosen); this.seek(d); this.speed = v; if (this.live) this.live = { d, v: this.live.v };
  }
  private altU: { a: { value: number }; shown: { value: number } }[] = [];
  /** Painted like the strips on the cards: one scale from blue through white to crimson. */
  protected override drawRoute(t: Track) { super.drawRoute(t); this.routeColours(this.tint(t, Math.max(2, Math.ceil(t.lengthM / 3) + 1), 3)); this.routeGroup.traverse((q) => q.layers.set(OVER)); }

  /** Get the streets ready before the rider lands on them. */
  arm(on: boolean) { this.armed = on; if (on) this.stream(); }
  get streetsReady() { const w = this.want(); let n = 0, k = 0; for (const [key, d] of w) if (d < 260) { n++; const s = this.tiles.get(key)?.state; if (s === 'shown' || s === 'gone') k++; } return n ? k / n : 1; }

  /** Weather waiting for its sky, the weather the light on screen belongs to, and whether a sky is being painted. */
  private due: Weather | null = null; private shone: Weather | null = null; private hush = false;
  override setWeather(w: Weather) {
    this.weather = w; if (!this.lit) { this.light = lightAt(w); return; }
    if (w === this.shone && !this.due) { this.lightUp(this.light!, w); return; }
    this.due = w; if (!this.hush) void this.newLight();
  }
  /** Paints the newest sky. Until its light is known the last picture stays up, so nothing flashes and nothing waits. */
  private async newLight() {
    this.hush = true; await null; // one sky for all that changes in the same breath
    while (this.due) { const w: Weather = this.due, l = lightAt(w); this.due = null; try { await this.air.turn(l, w); } catch { if (!this.disposed) this.air.set(l, w); } if (this.disposed) return; if (!this.due) { this.shone = w; this.lightUp(l, w); } }
    this.hush = false;
  }
  protected override lightUp(light: Light, w: Weather) {
    super.lightUp(light, w); this.sunny = this.sun.castShadow; this.sun.castShadow = true; // switching shadows off would mean a second set of shaders
    this.eyeWide = this.light!.isDark ? 1.15 : 1.5; this.eyeShade = 1.55; this.eyeDark = 0.7; if (this.light!.lamps > 0.02) this.model.lamps();
    { const l = this.light!, c = l.ground, lift = l.isDark || l.strength > 0.5 ? 1 : 1 + 0.16 * w.cloud, m = Math.max(1e-6, c.r * 0.25 + c.g * 0.6 + c.b * 0.15), k = l.isDark ? 0 : 0.62 + 0.33 * w.cloud, cool = l.isDark ? 0 : 0.05 * w.cloud, f = (v: number) => Math.pow(m / Math.max(1e-6, v), k); this.picture.white.set(f(c.r) * (1 - cool), f(c.g), f(c.b) * (1 + 1.6 * cool)).multiplyScalar(lift); this.picture.punch.value = l.isDark ? 1 : l.strength > 0.5 ? 1.1 : 1.22; } // a grey day needs a little help, as in any photograph
    // Arrows are white, or ink on snow: blue and red are kept for what the wind does to the rider.
    { const ink = this.light!.snow > 0.3 && !this.light!.isDark; for (const b of shared.uBands.value) beforeTone(ink ? '#17242f' : '#ffffff', this.light!.exposure, b); beforeTone(ink ? '#ffffff' : '#0d1a26', this.light!.exposure, shared.uCasing.value); const bright = !this.light!.isDark && this.light!.strength > 0.5; shared.uCase.value = bright ? 1.6 : 1; this.model.print(bright ? 0.85 : 0.94); } // on sunlit asphalt the dark edge carries the arrow
    if (this.lines.length) { const l = this.lines; this.lines = []; this.setRoutes(l, this.on); } this.routeEdge.value = 1; this.stale();
  }

  protected override updateLattice() {
    if (!this.windLoaded) return;
    if (this.mode === 'ride') {
      const g = this.focus(), pitch = !this.eyeLevel ? 19 : this.rise < 0.25 ? 4.5 : this.rise < 0.8 ? 11 : 26, R = !this.eyeLevel ? 1300 : this.rise < 0.25 ? 300 : this.rise < 0.8 ? 520 : 1300;
      if (pitch !== this.ridePitch || Math.hypot(g.x - this.rideLatticeAt.x, g.z - this.rideLatticeAt.z) > R * 0.36) { this.ridePitch = pitch; this.rideLatticeAt = { x: g.x, z: g.z }; this.send({ type: 'lattice', id: 'ride', pitch, box: [g.x - R, g.z - R, g.x + R, g.z + R] }); }
      return;
    }
    // Arrows a hand's breadth apart whatever the height; from high up only on the streets that matter and along the ways shown.
    const f = this.controls.target, D = this.camera.position.distanceTo(f), mpp = (2 * D * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / Math.max(1, this.host.clientHeight), want = 32 * mpp, steps = [5, 7, 10, 14, 19, 26, 36, 50, 70, 96, 130, 180], pitch = steps.find((s) => s >= want * 0.92) ?? 180, R = Math.max(420, Math.min(9000, D * 1.5));
    if (pitch !== this.latticeAt.pitch || Math.hypot(f.x - this.latticeAt.x, f.z - this.latticeAt.z) > R * 0.35) {
      this.latticeAt = { pitch, x: f.x, z: f.z }; const line = this.lines.length ? Float32Array.from(this.lines.flatMap((t) => { const o: number[] = []; for (let d = 0; d < t.lengthM; d += 30) { const p = pointAt(t, d); o.push(p.x, p.z); } return o; })) : undefined;
      this.send({ type: 'lattice', id: 'city', pitch, box: [f.x - R, f.z - R, f.x + R, f.z + R], rank: D > 5200 ? 1 : D > 2600 ? 2 : D > 1300 ? 3 : 5, near: line && D > 1300 ? { line, m: Math.min(160, pitch * 2.2) } : undefined });
    }
  }

  private ridePitch = 0;

  private listenTaps() {
    let x = 0, y = 0, t = 0; this.dom.addEventListener('pointerdown', (e) => { x = e.clientX; y = e.clientY; t = e.timeStamp; this.dirtyS = 0; });
    this.dom.addEventListener('pointerup', (e) => {
      if (this.mode !== 'overview' || !this.taps || Math.hypot(e.clientX - x, e.clientY - y) > 6 || e.timeStamp - t > 450) return;
      const b = this.dom.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.camera); const o = ray.ray.origin, d = ray.ray.direction; if (d.y > -0.02) return;
      const at = (h: number) => ({ x: o.x + (d.x * (h - o.y)) / d.y, z: o.z + (d.z * (h - o.y)) / d.y }), p = at(this.routeU.uLift.value), D = o.y / -d.y, tol = D * 0.012; let best = -1, bd = tol;
      this.lines.forEach((l, k) => { for (let s = 0; s < l.lengthM; s += 12) { const q = pointAt(l, s), g = Math.hypot(q.x - p.x, q.z - p.z); if (g < bd) { bd = g; best = k; } } });
      if (best >= 0) this.taps.onRoute(best); else this.taps.onPick(at(0));
    });
  }

  // ------------------------------------------------------------ frames

  /** How finely to draw, tuned to the phone while it runs (pace.ts), and how finely it is being drawn now. */
  private readonly tuner: Pace; private openedAt = 0; private drawn = 0; private pixel = 1; private restPx = 1; private lastAt = 0; private wasMoving = false; private touched = 0;
  /** Time the finer pictures may take together, ms. Four are the least that look right. */
  budgetMs = 400;
  private readonly touch = (e: Event) => { if (e.type !== 'pointermove' || (e as PointerEvent).buttons) this.touched = performance.now(); };
  /** No picture when none is needed: thirty a second are plenty when only the arrows breathe, fewer when the phone is slow or nobody has touched it for a while. */
  protected override resting(now: number) {
    if (this.hush && this.lit) return true; const gap = now - this.lastAt, calm = this.mode === 'overview' && this.restS > 0.6 && !this.fly, P = this.tuner;
    if (calm && this.picture.done && gap < (now - this.touched > 30000 ? 64 : P.slow ? 48 : 30)) return true;
    this.lastAt = now; const moving = this.ready >= 1 && (this.mode === 'ride' || this.restS === 0); if (moving && this.wasMoving && P.moved(gap)) this.keepPace(); this.wasMoving = moving; return false;
  }
  /** The screen itself never gets coarser than this while things move: arrows, way and rider cost little and must stay crisp. */
  private screenPx(px: number) { return Math.min(devicePixelRatio, Math.max(1.25, px)); }
  private keepPace() { if (this.best) return; try { localStorage.setItem(PACE, JSON.stringify([this.tuner.at, +this.tuner.rest.toFixed(2)])); } catch { /* not kept, then */ } }
  /** For the line about this phone in the app: pictures a second while moving, how finely, and on what. */
  get thisPhone() { const gl = this.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), P = this.tuner; return { openS: this.openedAt / 1000, fps: P.seen ? Math.round(1000 / P.seen) : 0, step: P.at + 1, of: P.steps.length, rest: P.rest, chip: String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) }; }
  private setPixel(p: number) { if (Math.abs(p - this.pixel) < 0.01) return; this.pixel = p; this.renderer.setPixelRatio(p); this.picture.stale(); }
  protected override resize() { super.resize(); this.picture?.stale(); this.dirtyS = 0; }

  override frame(dt: number, draw = true) {
    super.frame(dt, draw); if (this.tick % 9 === 0 || this.armed) this.stream();
    if (this.eyeLevel && this.tick % 5 === 0) this.crowns(); if (this.tick % 6 === 0) this.sharpen(); this.aerial.step(dt); this.close.step(dt);
  }

  /** Sharp photo tiles for what the camera sees from close enough. */
  private sharpen() {
    this.aerial.open = this.close.open = this.ready >= 1; const c = this.camera, f = new THREE.Vector3(); c.getWorldDirection(f); const down = Math.hypot(f.x, f.z) < 0.25;
    const to = down ? { x: 0, z: 0 } : f, perPx = (2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2))) / Math.max(1, this.host.clientHeight) / Math.min(1.5, devicePixelRatio);
    this.aerial.look(c.position, to, perPx, this.low ? 2 : 1.5); this.close.look(c.position, to, perPx, 0.5);
  }

  protected override paint(dt: number) {
    if (!this.lit || this.hush) return; this.cloudEvery = this.mode === 'ride' && this.eyeLevel ? 6 : 1e9; const r = this.renderer, c = this.camera; c.far = this.mode === 'ride' ? 9000 : 90000; this.point(); if (this.tick % 7 === 0) this.model.thin(c.position, this.low ? 0.55 : 1);
    const up = THREE.MathUtils.clamp((c.position.y - 60) / 500, 0, 1); shared.uHaze.value = Math.min(this.light!.haze * THREE.MathUtils.lerp(1, 0.16, up), 0.08 / Math.max(300, c.position.y) + (1 - up)); // never so much that the city drowns in it from far up
    shared.uFar.value.set(Math.max(THREE.MathUtils.lerp(6000, 9000, up), c.position.y * 2.2), Math.max(THREE.MathUtils.lerp(14500, 30000, up), c.position.y * 5));
    c.updateMatrixWorld(); const moved = !same(this.eye, c.matrixWorld) || !same(this.lens, c.projectionMatrix); this.eye.copy(c.matrixWorld); this.lens.copy(c.projectionMatrix);
    if (moved) { this.restS = 0; this.picture.stale(); } else this.restS += dt; this.dirtyS += dt;
    for (const [, a] of this.arrows) if (!a.mesh.layers.isEnabled(OVER) || a.mesh.layers.isEnabled(0)) a.mesh.layers.set(OVER);
    const still = this.mode === 'overview' && this.blend >= 1 && this.restS > 0.12 && this.dirtyS > 0.12 && this.ready >= 1;
    if (!this.openedAt && this.ready >= 1 && ++this.drawn > 2) this.openedAt = performance.now(); const P = this.tuner, step = P.step; if (!still) this.restPx = P.rest; this.setPixel(still && this.restS > 0.3 ? this.restPx : still ? this.pixel : this.screenPx(step.px)); if (!still) { this.picture.samples = step.s; this.picture.part = Math.min(1, step.px / this.pixel); }
    // The finer pictures wait while a finger is down: the phone is needed for what the person is doing.
    if (still && !this.picture.done && performance.now() - this.touched > 250) {
      this.model.pass(this.picture.n + 1); this.picture.pass(r, this.scene, c, this.sun, this.sunny); this.model.pass(0); const { n, spent } = this.picture;
      if (n >= 4 && spent > this.budgetMs) this.picture.settle(); if (this.picture.done && n > 1) { P.rested(n - 1, spent); this.keepPace(); }
    }
    if (!still) { r.shadowMap.needsUpdate = this.sunny && (this.mode === 'overview' || !this.low || this.tick % (P.slow ? 4 : 2) === 0); if (!step.s) this.model.pass(1); this.picture.city(r, this.scene, c); this.model.pass(0); } // without samples along edges, twigs are thinned out by the dot instead, or they turn into black blots
    this.picture.show(r); r.autoClear = false; c.layers.set(OVER); r.render(this.scene, c); c.layers.enableAll(); r.autoClear = true;
  }

  /** For the measuring script. */
  override probe() { const p = super.probe(); return { ...p, tiles: this.ready >= 1 ? 2 : 0, of: 2, shown: this.eyeLevel ? [...this.tiles.values()].filter((t) => t.state === 'shown').length : this.aerial.shown, still: this.picture.n, pixel: this.pixel }; }
  override dispose() { for (const k of TOUCH) removeEventListener(k, this.touch, { capture: true }); this.aerial.dispose(); this.close.dispose(); this.model.dispose(); this.picture.free(); super.dispose(); }
}

const same = (a: THREE.Matrix4, b: THREE.Matrix4) => { for (let i = 0; i < 16; i++) if (Math.abs(a.elements[i] - b.elements[i]) > 1e-6 * (1 + Math.abs(b.elements[i]))) return false; return true; };
