// src/ride/engine.ts
// The 3D view: streams the city, draws the wind on it, shows a route, rides it.
// React owns the panels and tells the engine what to show; the engine reports back ten times a second.

import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Wind } from '../math';
import { dataUrl } from '../data/base';
import { waveCycle } from '../layers/lattice';
import { ROUTE_IMPACTS, routeImpact } from '../cyclist/windCategory';
import { BikeRider, parkedBike, type Clothes } from './bike';
import type { MeshData, TileMesh } from './cityMesh';
import { TILE_M, toXZ } from './geo';
import { Atmosphere, beforeTone, lightAt, type Light, type Weather } from './atmosphere';
import { applySeason, arrowMaterial, boxMaterial, buildingMaterial, farMaterial, groundMaterial, lampMaterial, plain, shared, treeMaterial, WATER_Y, waterMaterial } from './materials';
import { meanHeadwind, pointAt, type Track } from './nav';
import { HEAD_AT, palette } from './palette';
import { loadPhotos } from './surfaces';
import type { FilmRig } from './film';
import { readPack } from './pack';
import { CITY_RIDER, powerFor, stepSpeed } from './physics';
import { Rain } from './rain';
import { Streaks } from './streaks';
import { growTree, seasonOf, type Season, type TreeKit } from './trees';
import { WindField } from './windField';
import { ARROW_STRIDE, type WindIn, type WindOut } from './windWorker';

export type Mode = 'overview' | 'ride';

export interface RideState {
  mode: Mode; ready: number;
  distM: number; speedMs: number; headwindMs: number;
  /** Where the street's air goes relative to the bike, degrees clockwise from straight ahead (unwrapped). */
  airDeg: number; streetWindMs: number;
  arrived: boolean; fps: number;
  /** Compass bearing the picture's top points at. */
  upDeg: number;
}

interface Quality { photo: number; pixel: number; shadow: number; samples: number; streaks: number; trees: number }
const QUALITY: Record<'high' | 'low', Quality> = {
  high: { photo: 1024, pixel: 1.75, shadow: 3072, samples: 4, streaks: 320, trees: 1 },
  low: { photo: 512, pixel: 1, shadow: 1024, samples: 2, streaks: 160, trees: 0.4 },
};

const RIGHT_OF_LINE_M = 1.7; // ride on the right
const LANE_STEP = 4;
const CRUISE_CORNER_MS = 3.4;

/** One flat card per arrow, pointing north; the shader cuts the glyph out of it. */
function arrowGeometry(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.3, 0, -0.56, 0.3, 0, -0.56, 0.3, 0, 0.56, -0.3, 0, 0.56], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export class RideEngine {
  readonly dom: HTMLCanvasElement;
  onState: (s: RideState) => void = () => {};
  mode: Mode = 'overview';
  paused = false;
  /** Seconds of ride per second of clock. */
  pace = 1;
  /** The rider's still-air speed, m/s; sets the power they hold. */
  cruiseMs = 5;

  protected readonly renderer: THREE.WebGLRenderer;
  protected readonly scene = new THREE.Scene();
  protected readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 16000);
  protected readonly controls: MapControls;
  protected readonly composer: EffectComposer | null = null;
  protected readonly bloom: UnrealBloomPass | null = null;
  protected readonly sun = new SunLight('#fff', 3);
  protected readonly air: Atmosphere;
  protected readonly q: Quality;
  protected readonly host: HTMLElement;
  protected weather: Weather | null = null; protected light: Light | null = null; protected cloudT = 0;
  protected readonly rain: Rain; protected readonly farSnow: Rain;
  protected readonly bulbs: THREE.Points[] = []; protected readonly bulbMat = lampMaterial(); protected adapt = 1;

  protected readonly mats = { ground: groundMaterial(), buildings: buildingMaterial(), box: boxMaterial(), water: waterMaterial() };
  protected readonly farCols = { land: new THREE.Color(), road: new THREE.Color(), green: new THREE.Color(), farm: new THREE.Color() };
  protected readonly mask = { value: null as THREE.DataTexture | null };
  protected readonly maskRect = { value: new THREE.Vector4() };
  protected readonly boxes = new Map<string, THREE.InstancedMesh>();
  /** The season whose trees are drawn; null is today's. Set it before an engine is made (Læ's example day in May). */
  static season: Season | null = null;
  protected season: Season = RideEngine.season ?? seasonOf(new Date().getMonth(), new Date().getDate()); protected kit: TreeKit = growTree(this.season);
  protected readonly treeMats = { wood: treeMaterial(null), spray: treeMaterial(this.kit.sprayMap), far: treeMaterial(this.kit.farMap, true) };
  protected readonly trees: { wood: THREE.InstancedMesh; spray: THREE.InstancedMesh; far: THREE.InstancedMesh; x: number; z: number }[] = [];
  protected tilesTotal = 1; protected tilesDone = 0;
  protected workers: Worker[] = []; protected queue: { url: string; key: string; rich: boolean }[] = [];
  protected skyPix: { d: Uint8ClampedArray | Uint8Array; w: number; h: number; r: number[]; /** Bytes a pixel. */ n?: number } | null = null;

  protected readonly wind = new Worker(new URL('./windWorker.ts', import.meta.url), { type: 'module' });
  protected windLoaded = false; protected ambient: Wind = { speedMs: 5, directionDeg: 250 };
  protected field: WindField | null = null;
  protected readonly arrowGeo = arrowGeometry();
  /** Arrows as hairlines, not as shapes. */
  protected fine = false;
  protected readonly arrows = new Map<string, { mesh: THREE.Mesh; u: Record<string, THREE.IUniform> }>();
  protected latticeAt = { pitch: 0, x: 1e9, z: 1e9 }; protected rideLatticeAt = { x: 1e9, z: 1e9 };
  protected readonly streaks: Streaks;

  protected bike = new BikeRider();
  /** Dresses the rider for the weather. */
  dress(c: Clothes) { const old = this.bike; this.scene.remove(old.group); this.bike = new BikeRider(c); this.bike.lights(shared.uLamps.value * 0.5); this.bike.group.visible = old.group.visible; this.scene.add(this.bike.group); }
  protected readonly routeGroup = new THREE.Group();
  protected readonly routeU = { uWidth: { value: 3 }, uLift: { value: 0.4 }, uDone: { value: -1 }, uShown: { value: 1e9 }, uTime: shared.uTime, uUnadapt: shared.uUnadapt };
  protected readonly routeGhost = { value: 0.3 }; readonly routeA = { value: 0.92 }; /** A dark rim, so the chosen way stands out among several. */ readonly routeEdge = { value: 0 }; wide = 1;
  protected track: Track | null = null;
  protected dist = 0; protected speed = 0; protected head = 0; protected turn = 0; protected breeze = { x: 0, z: 0, deg: 0, ms: 0 };
  protected orbit = { yaw: 0, pitch: 0, zoom: 1 };
  protected pins: { el: HTMLElement; p: THREE.Vector3 }[] = [];

  protected fly: { t: number; dur: number; p0: THREE.Vector3; q0: THREE.Vector3; p1: THREE.Vector3; q1: THREE.Vector3 } | null = null;
  protected readonly aim = new THREE.Vector3(); protected readonly camP = new THREE.Vector3();
  protected blend = 1; protected blendFrom = { p: new THREE.Vector3(), a: new THREE.Vector3() };
  protected last = 0; protected raf = 0; protected tick = 0; protected frames = 0; protected fps = 60; protected fpsT = 0;
  protected disposed = false;
  protected readonly still: boolean;

  /** Set by the film script: takes over the camera and the drawing. */
  shot: ((dt: number) => void) | null = null; film: FilmRig | null = null;
  /** Route drawn so far, 0..1, and how loud the wind is drawn. */
  reveal = 1; whole = false; windShow = 1; cityA = 1; rideA = 1; readonly tune = shared;

  constructor(host: HTMLElement, opts: { quality: 'high' | 'low'; reducedMotion: boolean; /** A subclass starts itself once its own fields exist. */ later?: boolean }) {
    this.host = host; this.q = QUALITY[opts.quality]; this.still = opts.reducedMotion;
    this.renderer = new THREE.WebGLRenderer({ antialias: !!opts.later, powerPreference: 'high-performance' });
    if (opts.later) this.renderer.debug.checkShaderErrors = false; // asking for the log waits for the compiler
    this.dom = this.renderer.domElement; host.appendChild(this.dom);
    this.dom.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.q.pixel));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.air = new Atmosphere(this.renderer, shared.uWind, shared.uTime); shared.uSkyCube.value = this.air.cube.texture;
    if (!opts.later) { // the app draws straight to the screen; the film rig brings its own passes
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.q.samples });
      this.composer = new EffectComposer(this.renderer, rt);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1.0);
      this.composer.addPass(new RenderPass(this.scene, this.camera)); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    }

    this.sun.castShadow = true; this.sun.shadow.mapSize.set(this.q.shadow, this.q.shadow); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.35; this.sun.shadow.radius = 1.6;
    this.scene.add(this.sun);
    this.scene.add(this.air.dome); const thick = (window as unknown as { __rich?: unknown }).__rich ? 3.6 : 1; // a film can afford more flakes
    this.rain = new Rain(5200 * thick); this.scene.add(this.rain.mesh); this.farSnow = new Rain((this.q.photo > 600 ? 42000 : 9000) * thick, true); this.scene.add(this.farSnow.mesh);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), this.mats.water); water.position.y = WATER_Y; this.scene.add(water);

    this.controls = new MapControls(this.camera, this.dom);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: 1.36, minPolarAngle: 0.1, minDistance: 60, maxDistance: 5200, zoomToCursor: true });
    this.streaks = new Streaks(this.q.streaks); this.scene.add(this.streaks.mesh);
    this.bike.group.visible = false; this.scene.add(this.bike.group, this.routeGroup);

    this.wind.onmessage = (e: MessageEvent<WindOut>) => this.onWind(e.data);
    this.listenDrag();
    applySeason(new Date().getMonth()); this.setWeather({ at: new Date(), cloud: 0.5, precipMm: 0, tempC: 8, humidity: 75, fog: false, snow: false });
    new ResizeObserver(() => this.resize()).observe(host); this.resize();
    this.camera.position.set(-1500, 1300, 1900); this.controls.target.set(0, 0, 0);
    if (!opts.later) this.begin();
  }
  protected begin() { void this.load(); this.raf = requestAnimationFrame(this.loop); }

  dispose() { this.disposed = true; cancelAnimationFrame(this.raf); this.workers.forEach((w) => w.terminate()); this.wind.terminate(); this.air.dispose(); this.renderer.dispose(); this.dom.remove(); }

  // ------------------------------------------------------------ city

  protected async load() {
    const city = await readPack(dataUrl('ride/city.bin.gz'));
    if (this.disposed) return;
    const meta = city.meta as { tiles: [number, number][]; sky: number[] };
    const is = meta.tiles.map((t) => t[0]), js = meta.tiles.map((t) => t[1]);
    const i0 = Math.min(...is), j0 = Math.min(...js), nx = Math.max(...is) - i0 + 1, nz = Math.max(...js) - j0 + 1;
    const tex = new THREE.DataTexture(new Uint8Array(nx * nz), nx, nz, THREE.RedFormat); tex.needsUpdate = true;
    this.mask.value = tex; this.maskRect.value.set(i0 * TILE_M, j0 * TILE_M, nx * TILE_M, nz * TILE_M);

    ([['land', -0.05], ['farm', -0.02], ['green', 0.0], ['road', 0.05]] as const).forEach(([name, y], order) => {
      const v = city.get(`${name}p`), ix = city.get(`${name}i`), p = new Float32Array((v.length / 2) * 3), n = new Int8Array(p.length);
      for (let k = 0, o = 0; k < v.length; k += 2, o += 3) { p[o] = v[k] / 2; p[o + 1] = y; p[o + 2] = v[k + 1] / 2; n[o + 1] = 127; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
      const up = Uint32Array.from(ix); for (let k = 0; k < up.length; k += 3) { const q = up[k + 1]; up[k + 1] = up[k + 2]; up[k + 2] = q; } // face the sky, or the light falls on the back
      g.setIndex(new THREE.BufferAttribute(up, 1));
      const m = farMaterial(this.farCols[name], this.mask, this.maskRect, name === 'road'); m.color = this.farCols[name];
      m.polygonOffset = true; m.polygonOffsetFactor = -order; m.polygonOffsetUnits = -order * 4;
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = order < 3; mesh.renderOrder = -10 + order; this.scene.add(mesh);
    });

    const fx = city.get('fx'), fd = city.get('fd'), fa = city.get('fa'), fr = city.get('fr');
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0); box.setIndex([...box.index!.array].filter((_, k) => k < 18 || k >= 24));
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
    for (let r = 0, o = 0; r < fr.length; r += 4) {
      const count = fr[r + 2] + 65536 * fr[r + 3];
      const chunk = 9000; // the far run is split so the camera can skip most of it
      for (let a = 0; a < count; a += chunk) {
        const m = Math.min(chunk, count - a), im = new THREE.InstancedMesh(box, this.mats.box, m);
        for (let k = 0; k < m; k++, o++) {
          P.set(fx[o * 2] / 2, 0, fx[o * 2 + 1] / 2); S.set(fd[o * 2] / 10, fa[o * 5 + 1] / 2, fd[o * 2 + 1] / 10);
          im.setMatrixAt(k, M.compose(P, Q.setFromAxisAngle(Y, -(fa[o * 5] / 255) * Math.PI), S)); im.setColorAt(k, C.setRGB(fa[o * 5 + 2] / 255, fa[o * 5 + 3] / 255, fa[o * 5 + 4] / 255, THREE.SRGBColorSpace));
        }
        im.computeBoundingSphere(); this.scene.add(im);
        if (fr[r] !== 999) this.boxes.set(`${fr[r]}_${fr[r + 1]}`, im);
      }
    }

    const [img, limg] = await Promise.all(['sky', 'lamps'].map((n) => new THREE.ImageLoader().loadAsync(dataUrl(`ride/${n}.png`))));
    const grid = (i: HTMLImageElement) => { const t = new THREE.Texture(i); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
    shared.uSky.value = grid(img); shared.uLampMap.value = grid(limg); shared.uSkyRect.value.fromArray(meta.sky);
    const cv = document.createElement('canvas'); cv.width = img.width >> 1; cv.height = img.height >> 1; const cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(img, 0, 0, cv.width, cv.height);
    this.skyPix = { d: cx.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height, r: meta.sky };

    // Tiles on the rim are cut off mid-block, so out there the plain city stays.
    const rim = (i: number, j: number) => i === i0 || j === j0 || i === i0 + nx - 1 || j === j0 + nz - 1;
    this.queue = meta.tiles.filter(([i, j]) => !rim(i, j)).map(([i, j]) => ({ key: `${i}_${j}`, url: dataUrl(`ride/t/${i}_${j}.bin.gz`), rich: this.isRich(i, j) }));
    this.tilesTotal = this.queue.length;
    void loadPhotos(this.q.photo, 8).then((t) => { shared.uTexC.value = t.color; shared.uTexN.value = t.normal; shared.uPhoto.value = 1; }).catch((e) => console.warn('photos', e));
    const n = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
    for (let k = 0; k < n; k++) {
      const w = new Worker(new URL('./cityWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ key: string; mesh?: TileMesh; error?: string }>) => { if (e.data.mesh) this.addTile(e.data.key, e.data.mesh); else console.warn('tile', e.data.key, e.data.error); this.tilesDone++; this.next(w); };
      this.workers.push(w); this.next(w);
    }
    const [sx, sz, sw, sh] = meta.sky;
    this.send({ type: 'load', box: [sx - 100, sz - 100, sx + sw + 100, sz + sh + 100] });
  }

  /** Modelled windows and cornices where a ride through the centre passes; elsewhere they are drawn. */
  protected isRich(i: number, j: number) {
    const way = (window as unknown as { __rich?: [number, number][] }).__rich; // the film script names its own way
    if (way) { const x = (i + 0.5) * TILE_M, z = (j + 0.5) * TILE_M; return way.some(([lo, la]) => { const [a, b] = toXZ(lo, la); return Math.hypot(x - a, z - b) < 430; }); }
    return this.nearCentre(i, j);
  }
  protected nearCentre(i: number, j: number) { const x = (i + 0.5) * TILE_M, z = (j + 0.5) * TILE_M, [ax, az] = toXZ(12.5905, 55.6795), [bx, bz] = toXZ(12.5595, 55.6890), dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return this.q.photo > 600 && Math.hypot(x - ax - dx * t, z - az - dz * t) < 520; }

  /** Nearest tile to what is being looked at goes first. */
  protected next(w: Worker) {
    if (!this.queue.length || this.disposed) return;
    const c = this.focus(); let best = 0, d = Infinity;
    this.queue.forEach((t, k) => { const [i, j] = t.key.split('_').map(Number), q = Math.hypot((i + 0.5) * TILE_M - c.x, (j + 0.5) * TILE_M - c.z); if (q < d) { d = q; best = k; } });
    w.postMessage(this.queue.splice(best, 1)[0]);
  }

  protected addTile(key: string, t: TileMesh) {
    const [i, j] = key.split('_').map(Number), x = (i + 0.5) * TILE_M, z = (j + 0.5) * TILE_M;
    const geo = (m: MeshData) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3, true)); g.setAttribute('aCol', new THREE.BufferAttribute(m.color, 4));
      if (m.bay) g.setAttribute('aBay', new THREE.BufferAttribute(m.bay, 2)); g.setIndex(new THREE.BufferAttribute(m.index, 1)); g.computeBoundingSphere(); return g;
    };
    if (t.ground.index.length) { const g = new THREE.Mesh(geo(t.ground), this.mats.ground); g.position.set(x, 0, z); g.receiveShadow = true; this.fix(g); }
    if (t.buildings.index.length) { const b = new THREE.Mesh(geo(t.buildings), this.mats.buildings); b.position.set(x, 0, z); b.castShadow = b.receiveShadow = true; this.fix(b); }
    this.plant(t.trees, x, z);
    this.park(t.parked, x, z);
    if (t.lamps.length) {
      const nl = t.lamps.length / 2, P = new Float32Array(nl * 3), g = new THREE.BufferGeometry(); for (let k = 0; k < nl; k++) P.set([t.lamps[k * 2], 6.6, t.lamps[k * 2 + 1]], k * 3);
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.computeBoundingSphere(); const im = new THREE.Points(g, this.bulbMat); im.position.set(x, 0, z); im.renderOrder = 5; this.fix(im); this.bulbs.push(im);
    }
    const b = this.boxes.get(key); if (b) { this.scene.remove(b); b.dispose(); this.boxes.delete(key); }
    this.cut(i, j);
  }
  /** The plain city makes room for the tile. */
  protected cut(i: number, j: number) {
    const tex = this.mask.value!, r = this.maskRect.value, c = Math.round((i * TILE_M - r.x) / TILE_M), q = Math.round((j * TILE_M - r.y) / TILE_M);
    (tex.image.data as Uint8Array)[q * tex.image.width + c] = 255; tex.needsUpdate = true;
  }
  protected plant(at: Float32Array, x: number, z: number) {
    const n = Math.floor((at.length / 4) * this.q.trees);
    if (n) {
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), col = new THREE.Color();
      const make = (g: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.InstancedMesh(g, mat, n); m.receiveShadow = true; m.position.set(x, 0.1, z); return m; };
      const set = { wood: make(this.kit.wood, this.treeMats.wood), spray: make(this.kit.spray, this.treeMats.spray), far: make(this.kit.far, this.treeMats.far) }, all = [set.wood, set.spray, set.far];
      set.wood.castShadow = set.far.castShadow = true; set.spray.castShadow = this.season !== 'bare';
      for (let k = 0; k < n; k++) {
        const o = k * 4, r = Math.abs(Math.sin(at[o] * 12.9 + at[o + 1] * 78.2) * 43758.5) % 1, r2 = (r * 97.3) % 1, h = at[o + 2] * 1.05, w = h * (0.82 + r2 * 0.34);
        M.compose(new THREE.Vector3(at[o], 0, at[o + 1]), Q.setFromEuler(E.set((r2 - 0.5) * 0.06, r * 6.28, (r - 0.5) * 0.06)), new THREE.Vector3(w, h, w));
        col.setRGB(0.86 + r * 0.26, 0.88 + r2 * 0.2, 0.84 + r * 0.22); for (const m of all) { m.setMatrixAt(k, M); m.setColorAt(k, col); }
      }
      for (const m of all) { m.computeBoundingSphere(); this.fix(m); }
      set.wood.visible = set.spray.visible = false; this.trees.push({ ...set, x, z });
    }
  }
  protected parkedKit: { g: THREE.BufferGeometry; m: THREE.Material } | null = null;
  protected park(p: Float32Array, x: number, z: number) {
    if (!p.length) return; const kit = (this.parkedKit ??= { g: parkedBike(), m: plain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), 'parked') });
    const n = p.length / 3, m = new THREE.InstancedMesh(kit.g, kit.m, n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), tint = ['#ffffff', '#ffffff', '#c9d6e8', '#e8d9c0', '#d7e6d4', '#e6dcd6'];
    for (let k = 0; k < n; k++) { const r = Math.abs(Math.sin(p[k * 3] * 91.7 + p[k * 3 + 1] * 37.1)); m.setMatrixAt(k, M.compose(new THREE.Vector3(p[k * 3], 0.12, p[k * 3 + 1]), Q.setFromEuler(E.set(0.07 + r * 0.06, p[k * 3 + 2], 0, 'YXZ')), S)); m.setColorAt(k, c.set(tint[Math.floor(r * 5.99)]).multiplyScalar(0.9 + r * 0.5)); }
    m.computeBoundingSphere(); m.position.set(x, 0, z); m.castShadow = m.receiveShadow = true; this.fix(m); this.parkedAt.push({ m, x, z });
  }
  protected readonly parkedAt: { m: THREE.InstancedMesh; x: number; z: number }[] = [];

  /** Other people on bikes, each keeping their own distance and side of the lane. */
  /** How close any two riders are, metres: nobody may ride through anybody. */
  gap = Infinity;
  protected readonly others: { b: BikeRider; now: number; at: number; v: number; side: number; back: boolean }[] = [];
  company(list: { at: number; v: number; side: number; back?: boolean; clothes: Clothes }[]) { for (const o of this.others) this.scene.remove(o.b.group); this.others.length = 0; for (const q of list) { const b = new BikeRider(q.clothes); b.lights(0); this.scene.add(b.group); this.others.push({ b, now: q.v, at: q.at, v: q.v, side: q.side, back: !!q.back }); } }
  protected rideOthers(dt: number) {
    const t = this.track; if (!t) return;
    // Nobody rides through anybody: whoever is behind in the same lane holds back, whoever is in front moves on.
    const GAP = 9, me = this.dist;
    for (const o of this.others) {
      let v = o.v; if (!o.back) { const d = o.at - me; if (d <= 0 && d > -GAP) v = Math.min(v, Math.max(0, this.speed * (d + GAP) / GAP)); if (d > 0 && d < GAP) v = Math.max(v, this.speed * 1.05); for (const q of this.others) if (q !== o && !q.back) { const g = q.at - o.at; if (g > 0 && g < 6) v = Math.min(v, q.v * 0.96); } }
      o.now += (v - o.now) * Math.min(1, dt * 1.5); if (!o.back && o.at < me && me - o.at < 4) o.now = Math.min(o.now, this.speed);
      o.at += (o.back ? -1 : 1) * o.now * dt; const p = pointAt(t, o.at), a = pointAt(t, o.at - 2), b = pointAt(t, o.at + 2); let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      o.b.group.visible = this.mode === 'ride' && o.at > 2 && o.at < t.lengthM - 2; const side = o.back ? -Math.max(2.2, this.offsetAt(o.at)) : this.offsetAt(o.at) + o.side; o.b.group.position.set(p.x - dz * side, 0.05, p.z + dx * side); o.b.group.rotation.y = Math.atan2(-dz, dx) + (o.back ? Math.PI : 0); o.b.update(dt, o.now, o.now > 0.4, 0, { x: -o.now, z: 0 });
    }
    const all = [this.bike.group, ...this.others.map((o) => o.b.group)].filter((g) => g.visible); this.gap = Infinity;
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) this.gap = Math.min(this.gap, all[i].position.distanceTo(all[j].position));
  }

  protected fix(o: THREE.Object3D) { o.updateMatrixWorld(); o.matrixAutoUpdate = false; this.scene.add(o); }

  /** 0..1: how much sky the spot sees; 1 over open water and squares. */
  protected openAt = (x: number, z: number) => {
    const s = this.skyPix; if (!s) return 0;
    const u = Math.floor(((x - s.r[0]) / s.r[2]) * s.w), v = Math.floor(((z - s.r[1]) / s.r[3]) * s.h);
    return u < 0 || v < 0 || u >= s.w || v >= s.h ? 0 : s.d[(v * s.w + u) * (s.n ?? 4)] / 255;
  };

  // ------------------------------------------------------------ light and weather

  /** Everything about the light follows from the hour and the forecast. */
  setWeather(w: Weather) {
    if (this.film) return; // the film's light is set once
    this.weather = w; const l = lightAt(w); this.air.set(l, w); this.lightUp(l, w);
  }
  /** Puts a light that has been worked out on everything there is. */
  protected lightUp(l: Light, w: Weather) {
    this.light = l; this.scene.environment = this.air.env!.texture; shared.uSkyCube.value = this.air.cube.texture;
    this.sun.color.copy(l.color); this.sun.intensity = l.strength; this.sun.position.copy(l.dir.y > 0.02 ? l.dir : new THREE.Vector3(l.dir.x, 0.02, l.dir.z)); this.sun.castShadow = l.strength > 0.004;
    shared.uKeyDir.value.copy(l.dir); shared.uKey.value.copy(l.color).multiplyScalar(l.strength);
    shared.uLamps.value = l.lamps; shared.uLit.value = l.windows; shared.uWet.value = l.wet; shared.uSnow.value = l.snow; shared.uHaze.value = l.haze;
    if (this.bloom) { this.bloom.threshold = 1.7 / l.exposure; this.bloom.strength = l.isDark ? 0.24 : 0.04; }
    this.farCols.land.set('#77716a'); this.farCols.road.set('#56565a'); this.farCols.green.set(this.season === 'bare' ? '#54583a' : '#52623a'); this.farCols.farm.set('#77704c');
    this.bike.lights(l.lamps * 0.5); shared.uBeamOn.value = l.lamps;
    const p = palette(l.isDark), e = l.exposure; beforeTone(p.casing, e, shared.uCasing.value); shared.uCase.value = l.isDark ? 1 : 0.9; p.bands.forEach((b, i) => beforeTone(b, e, shared.uBands.value[i]));
    this.streaks.look(beforeTone(p.air, e), l.isDark ? 0.2 : 0.34);
    for (const r of [this.rain, this.farSnow]) r.set(Math.min(1, w.precipMm / 1.5), l.snow > 0, shared.uWind.value, beforeTone(l.isDark ? '#a9b4c2' : '#e6eaee', e));
    if (this.track) this.drawRoute(this.track);
  }

  // ------------------------------------------------------------ wind

  protected send(m: WindIn) { this.wind.postMessage(m); }

  setWind(w: Wind) {
    this.ambient = w; const a = ((w.directionDeg + 180) * Math.PI) / 180;
    shared.uWind.value.set(Math.sin(a), -Math.cos(a), w.speedMs);
    this.rain.blow(shared.uWind.value); this.farSnow.blow(shared.uWind.value);
    this.send({ type: 'wind', wind: w }); if (this.weather) this.setWeather(this.weather);
  }

  protected onWind(m: WindOut) {
    if (m.type === 'loaded') { this.windLoaded = true; this.latticeAt.pitch = 0; this.rideLatticeAt.x = 1e9; }
    if (m.type === 'field') this.field = new WindField(m.data, this.ambient);
    if (m.type === 'arrows') {
      let a = this.arrows.get(m.id);
      if (!a) {
        const u = { uSize: { value: 1 }, uLift: { value: 0.5 }, uCycle: { value: 0 }, uFade: { value: new THREE.Vector3(1e6, 2e6, 1) }, uAlong: { value: new THREE.Vector4() }, uBand: { value: new THREE.Vector2(1e6, 2e6) } };
        const mesh = new THREE.Mesh(this.arrowGeo.clone(), arrowMaterial(u, this.fine)); mesh.frustumCulled = false; mesh.renderOrder = 4;
        a = { mesh, u }; this.arrows.set(m.id, a); this.scene.add(mesh);
      }
      const n = m.data.length / ARROW_STRIDE, g = this.arrowGeo.clone() as THREE.InstancedBufferGeometry, ib = new THREE.InstancedInterleavedBuffer(m.data, ARROW_STRIDE);
      g.setAttribute('aAt', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('aLook', new THREE.InterleavedBufferAttribute(ib, 3, 3)); g.instanceCount = n;
      a.mesh.geometry.dispose(); a.mesh.geometry = g; a.u.uSize.value = m.pitch * (m.id === 'ride' ? 0.62 : 0.86);
    }
  }

  /** Same rule as the map: neighbours sit about 24 px apart, whatever the height of the view. */
  protected updateLattice() {
    if (!this.windLoaded) return;
    const f = this.focus();
    if (this.mode === 'ride') {
      if (Math.hypot(f.x - this.rideLatticeAt.x, f.z - this.rideLatticeAt.z) > 110) { this.rideLatticeAt = { x: f.x, z: f.z }; this.send({ type: 'lattice', id: 'ride', pitch: 3, box: [f.x - 300, f.z - 300, f.x + 300, f.z + 300] }); }
      return;
    }
    const D = this.camera.position.distanceTo(this.controls.target), mpp = (2 * D * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / Math.max(1, this.host.clientHeight);
    const want = 24 * mpp, steps = [4, 6, 8, 11, 15, 20, 27, 36, 48, 64, 90]; const pitch = steps.find((s) => s >= want * 0.92) ?? 90;
    const R = Math.max(500, Math.min(4200, D * 1.7));
    if (pitch !== this.latticeAt.pitch || Math.hypot(f.x - this.latticeAt.x, f.z - this.latticeAt.z) > R * 0.35) {
      this.latticeAt = { pitch, x: f.x, z: f.z }; this.send({ type: 'lattice', id: 'city', pitch, box: [f.x - R, f.z - R, f.x + R, f.z + R] });
    }
  }

  // ------------------------------------------------------------ route

  setRoute(track: Track | null) { if (track !== this.track) this.lane = null; this.track = track; this.dist = 0; this.speed = 0; if (track) this.drawRoute(track); else this.routeGroup.clear(); }

  /** Metres right of the street's line to ride at, every LANE_STEP metres: the middle of the cycle track where there is one. */
  protected lane: Float32Array | null = null;
  protected offsetAt(d: number) { const l = this.lane; if (!l) return RIGHT_OF_LINE_M; const q = Math.max(0, Math.min(l.length - 1.001, d / LANE_STEP)), i = Math.floor(q); return l[i] + (l[Math.min(l.length - 1, i + 1)] - l[i]) * (q - i); }
  /** Looks down on the finished streets to find the cycle track beside the route. */
  findLane() {
    const t = this.track; if (!t) return []; const n = Math.ceil(t.lengthM / LANE_STEP) + 1, raw: (number | null)[] = [], ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3(), grounds = this.scene.children.filter((m) => (m as THREE.Mesh).material === this.mats.ground);
    for (let i = 0; i < n; i++) {
      const p = pointAt(t, i * LANE_STEP), a = pointAt(t, i * LANE_STEP - 5), b = pointAt(t, i * LANE_STEP + 5); let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; let first = -1, last = -1;
      for (let r = 1.5; r < 12; r += 0.5) { ray.set(o.set(p.x - dz * r, 1, p.z + dx * r), down); ray.far = 1.4; const near = grounds.filter((g) => Math.abs(g.position.x - o.x) < TILE_M * 0.6 && Math.abs(g.position.z - o.z) < TILE_M * 0.6), h = ray.intersectObjects(near, false)[0]; const s = h?.face ? (h.object as THREE.Mesh).geometry.getAttribute('aCol').getX(h.face.a) : -1; if (s === 1) { if (first < 0) first = r; last = r; } else if (first >= 0) break; }
      raw.push(first < 0 ? null : (first + last) / 2);
    }
    const med = raw.map((_, i) => { const w = raw.slice(Math.max(0, i - 4), i + 5).filter((q): q is number => q !== null).sort((x, y) => x - y); return w.length >= 4 ? w[w.length >> 1] : RIGHT_OF_LINE_M; });
    let s = med; for (let k = 0; k < 10; k++) s = s.map((q, i) => (s[Math.max(0, i - 1)] + q * 2 + s[Math.min(s.length - 1, i + 1)]) / 4);
    this.lane = Float32Array.from(s); this.drawRoute(t); return s.map((q) => +q.toFixed(1));
  }

  protected drawRoute(t: Track) {
    this.routeGroup.clear();
    const l = this.light!, cols = palette(l.isDark).route.map((c) => beforeTone(c, l.exposure));
    // Colour changes over about 12 m so a route reads as a run of winds, not a barcode.
    const step = 3, n = Math.max(2, Math.ceil(t.lengthM / step) + 1), P = new Float32Array(n * 6), N = new Float32Array(n * 6), C = new Float32Array(n * 6), S = new Float32Array(n * 2), raw: THREE.Color[] = [];
    for (let i = 0; i < n; i++) raw.push(cols[ROUTE_IMPACTS.indexOf(routeImpact(t.head[pointAt(t, i * step).index]))]);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const d = Math.min(t.lengthM, i * step), p = pointAt(t, d), a = pointAt(t, d - 4), b = pointAt(t, d + 4), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, rx = -dz / l, rz = dx / l;
      const off = this.offsetAt(d); c.setRGB(0, 0, 0); let w = 0; for (let k = -2; k <= 2; k++) { const q = raw[Math.max(0, Math.min(n - 1, i + k))]; c.r += q.r; c.g += q.g; c.b += q.b; w++; } c.multiplyScalar(1 / w);
      for (const s of [0, 1]) { const o = i * 6 + s * 3, g = s ? 1 : -1; P.set([p.x + rx * off, 0, p.z + rz * off], o); N.set([rx * g, 0, rz * g], o); C.set([c.r, c.g, c.b], o); S[i * 2 + s] = d; }
    }
    const g = new THREE.BufferGeometry(), ix: number[] = [];
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aSide', new THREE.BufferAttribute(N, 3)); g.setAttribute('aC', new THREE.BufferAttribute(C, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 1));
    for (let i = 0; i + 1 < n; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix);
    const mat = (hidden: boolean) => new THREE.ShaderMaterial({
      uniforms: { ...this.routeU, uA: hidden ? this.routeGhost : this.routeA, uEdge: this.routeEdge, uInk: { value: beforeTone('#13202c', this.light!.exposure) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, depthFunc: hidden ? THREE.GreaterDepth : THREE.LessEqualDepth,
      vertexShader: `attribute vec3 aSide, aC; attribute float aS; uniform float uWidth, uLift; varying vec3 vC; varying float vS, vX;
        void main() { vC = aC; vS = aS; vX = float(gl_VertexID % 2) * 2.0 - 1.0; vec4 w = modelMatrix * vec4(position + aSide * uWidth * 0.5 + vec3(0.0, uLift, 0.0), 1.0); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uEdge; uniform vec3 uInk; uniform float uDone, uShown, uTime, uA, uWidth, uUnadapt; varying vec3 vC; varying float vS, vX;
        void main() { float e = smoothstep(1.0, 0.86, abs(vX)); float run = fract((vS - uTime * 9.0) / (uWidth * 9.0)); float chev = smoothstep(0.0, 0.12, run) * smoothstep(0.42, 0.2, run + abs(vX) * 0.1);
          float ahead = smoothstep(uDone + 1.2, uDone + 5.0, vS); gl_FragColor = vec4(mix(vC * (1.0 + chev * 0.35), uInk, uEdge * smoothstep(0.6, 0.7, abs(vX))) * uUnadapt, uA * e * mix(0.0, 1.0, ahead) * step(vS, uShown));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    for (const h of [true, false]) { const m = new THREE.Mesh(g, mat(h)); m.frustumCulled = false; m.renderOrder = h ? 2 : 5; this.routeGroup.add(m); }
  }

  /** Where the rider's line is `d` metres in. */
  along(d: number) { const t = this.track!, p = pointAt(t, d), a = pointAt(t, d - 2), b = pointAt(t, d + 2); let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const r = this.offsetAt(d); return { x: p.x - dz * r, z: p.z + dx * r }; }
  /** Takes away parked bikes and trunks standing within `clear` metres of the rider's line. */
  clearWay(clear: number) {
    const t = this.track; if (!t) return 0; const cell = 8, near = new Set<string>(), pts: [number, number][] = [], M = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), at = new Map<string, [number, number][]>(); let n = 0;
    for (let d = 0; d < t.lengthM; d++) { const p = this.along(d); pts.push([p.x, p.z]); const k = `${Math.floor(p.x / cell)}_${Math.floor(p.z / cell)}`; near.add(k); (at.get(k) ?? at.set(k, []).get(k)!).push([p.x, p.z]); }
    const hit = (x: number, z: number) => { const a = Math.floor(x / cell), b = Math.floor(z / cell); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of at.get(`${a + i}_${b + j}`) ?? []) if (Math.hypot(q[0] - x, q[1] - z) < clear) return true; return false; };
    const sweep = (m: THREE.InstancedMesh) => { let some = false; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); if (hit(M.elements[12] + m.position.x, M.elements[14] + m.position.z)) { m.setMatrixAt(i, zero); some = true; n++; } } if (some) m.instanceMatrix.needsUpdate = true; };
    for (const q of this.parkedAt) sweep(q.m); return n;
  }
  /** The route's colours, to fade from one wind to another. */
  routeColours(set?: Float32Array) { const m = this.routeGroup.children[0] as THREE.Mesh | undefined, a = m?.geometry.getAttribute('aC') as THREE.BufferAttribute | undefined; if (a && set && set.length === a.array.length) { a.array.set(set); a.needsUpdate = true; } return a ? Float32Array.from(a.array) : null; }
  protected readonly altGroup = new THREE.Group(); protected readonly altW = { value: 3 }; readonly altMix = { value: 0 };
  /** Every route side by side, each painted by the wind it meets: now, and later in the same places. Returns each line's opacity. */
  alternatives(now: Track[], later: Track[]) {
    this.altGroup.clear(); if (!this.altGroup.parent) this.scene.add(this.altGroup);
    return now.map((t, k) => {
      const n = Math.ceil(t.lengthM / 4) + 1, P = new Float32Array(n * 6), N = new Float32Array(n * 6), ix: number[] = [], uA = { value: 0 }, uShown = { value: 1 };
      for (let i = 0; i < n; i++) { const p = pointAt(t, i * 4), a = pointAt(t, i * 4 - 6), b = pointAt(t, i * 4 + 6), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; for (const s of [0, 1]) { const g = s ? 1 : -1; P.set([p.x, i / (n - 1), p.z], i * 6 + s * 3); N.set([(-dz / l) * g, 0, (dx / l) * g], i * 6 + s * 3); } if (i + 1 < n) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aSide', new THREE.BufferAttribute(N, 3)); g.setAttribute('aC1', new THREE.BufferAttribute(this.tint(t, n, 4), 3)); g.setAttribute('aC2', new THREE.BufferAttribute(this.tint(later[k], n, 4), 3)); g.setIndex(ix);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { uA, uShown, uMix: this.altMix, uW: this.altW, uLift: this.routeU.uLift, uUnadapt: shared.uUnadapt, uC: { value: beforeTone(this.light!.snow > 0.3 ? '#13202c' : '#ffffff', this.light!.exposure) } },
        vertexShader: 'attribute vec3 aSide, aC1, aC2; uniform float uW, uLift, uMix; varying vec3 vC; varying float vX, vD; void main() { vC = mix(aC1, aC2, uMix); vX = float(gl_VertexID % 2) * 2.0 - 1.0; vD = position.y; gl_Position = projectionMatrix * viewMatrix * vec4(vec3(position.x, 0.0, position.z) + aSide * uW * 0.5 + vec3(0.0, uLift, 0.0), 1.0); }',
        fragmentShader: `uniform vec3 uC; uniform float uA, uUnadapt, uShown; varying vec3 vC; varying float vX, vD; void main() { if (vD > uShown) discard; gl_FragColor = vec4(mix(vC, uC, smoothstep(${this.light!.snow > 0.3 ? '0.72, 0.8' : '0.5, 0.66'}, abs(vX))) * uUnadapt, uA);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
      m.frustumCulled = false; m.renderOrder = 3; this.altGroup.add(m); return { a: uA, shown: uShown };
    });
  }
  /** Colours for `n` places `step` metres apart along a track, two vertices each: blue for wind at the back, deepening red the harder it blows in the face. */
  tint(t: Track, n: number, step: number) {
    const S: [number, string][] = ['#1677bd', '#60abda', '#ecece8', '#e8a0a8', '#d3304f', '#7a1030'].map((c, i) => [HEAD_AT[i], c]), cols = S.map(([, c]) => beforeTone(c, this.light!.exposure)), out = new Float32Array(n * 6), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const h = meanHeadwind(t, Math.max(0, i * step - 24), Math.min(t.lengthM, i * step + 24)); let k = 0; while (k < S.length - 2 && h > S[k + 1][0]) k++; c.lerpColors(cols[k], cols[k + 1], THREE.MathUtils.clamp((h - S[k][0]) / (S[k + 1][0] - S[k][0]), 0, 1)); for (const s of [0, 3]) out.set([c.r, c.g, c.b], i * 6 + s); }
    return out;
  }

  /** DOM labels pinned to places. */
  setPins(list: { lon: number; lat: number; el: HTMLElement; y?: number }[]) {
    this.pins = list.map((q) => { const [x, z] = toXZ(q.lon, q.lat); q.el.style.position = 'absolute'; q.el.style.left = '0'; q.el.style.top = '0'; return { el: q.el, p: new THREE.Vector3(x, q.y ?? 34, z) }; });
  }

  // ------------------------------------------------------------ camera

  /** What the view is about: the rider, or the point the map turns around. */
  protected focus() { return this.mode === 'ride' && this.track ? this.bike.group.position : this.controls.target; }

  /**
   * Frame the whole route: from the south-south-west on a wide screen, from behind the start on a
   * tall one, so the ride runs up the screen instead of off its sides.
   */
  frameRoute(instant = false) {
    const t = this.track; if (!t) return;
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), tall = h > w, n = t.pts.length;
    const go = Math.atan2(t.pts[n - 2] - t.pts[0], -(t.pts[n - 1] - t.pts[1])), az = tall ? go + Math.PI + 0.12 : THREE.MathUtils.degToRad(203), el = THREE.MathUtils.degToRad(tall ? 40 : 21);
    const lx = -Math.sin(az), lz = Math.cos(az), rx = -lz, rz = lx; // look and right, on the ground
    let a0 = Infinity, a1 = -Infinity, l0 = Infinity, l1 = -Infinity;
    for (let i = 0; i < n; i += 2) { const a = t.pts[i] * rx + t.pts[i + 1] * rz, l = t.pts[i] * lx + t.pts[i + 1] * lz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); l0 = Math.min(l0, l); l1 = Math.max(l1, l); }
    const v = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), freeX = Math.max(0.4, 1 - this.insets.left / w), freeY = Math.max(0.4, 1 - this.insets.bottom / h);
    const D = Math.max(620, ((a1 - a0) / (2 * v * (w / h) * freeX)) * 1.42, ((l1 - l0) * Math.sin(el)) / (2 * v * freeY) * 1.55);
    const ca = (a0 + a1) / 2, cl = (l0 + l1) / 2 + (tall ? 0 : D * 0.1), aim = new THREE.Vector3(rx * ca + lx * cl, 0, rz * ca + lz * cl);
    const p = new THREE.Vector3(aim.x - lx * Math.cos(el) * D, Math.sin(el) * D, aim.z - lz * Math.cos(el) * D);
    if (instant) { this.camera.position.copy(p); this.controls.target.copy(aim); this.fly = null; return; }
    this.fly = { t: 0, dur: 2.2, p0: this.camera.position.clone(), q0: this.controls.target.clone(), p1: p, q1: aim };
  }

  setMode(m: Mode) {
    if (m === this.mode) return;
    this.blendFrom.p.copy(this.camera.position); this.blendFrom.a.copy(m === 'ride' ? this.controls.target : this.aim); this.blend = 0;
    this.mode = m; this.controls.enabled = m === 'overview'; this.bike.group.visible = m === 'ride'; this.fly = null;
    if (m === 'ride') { this.orbit = { yaw: 0, pitch: 0, zoom: 1 }; this.rideLatticeAt.x = 1e9; if (this.track && this.dist >= this.track.lengthM - 1) this.dist = 0; this.seek(this.dist); this.speed = 0; }
    else { this.latticeAt.pitch = 0; this.controls.target.copy(this.bike.group.position); this.blend = 1; this.frameRoute(); }
  }

  /** Jump to a distance along the ride (the progress bar). */
  seek(d: number) {
    this.dist = Math.max(0, d); this.placeBike(0); this.chaseYaw = this.bike.group.rotation.y;
    if (this.track) { const i = pointAt(this.track, this.dist).index; this.breeze.x = this.track.air[i * 2]; this.breeze.z = this.track.air[i * 2 + 1]; }
  }

  protected listenDrag() {
    let on = false, x = 0, y = 0;
    this.dom.addEventListener('pointerdown', (e) => { if (this.mode !== 'ride') return; on = true; x = e.clientX; y = e.clientY; this.dom.setPointerCapture(e.pointerId); });
    this.dom.addEventListener('pointermove', (e) => { if (!on) return; this.orbit.yaw -= (e.clientX - x) * 0.005; this.orbit.pitch = THREE.MathUtils.clamp(this.orbit.pitch + (e.clientY - y) * 0.004, -0.22, 0.9); x = e.clientX; y = e.clientY; });
    this.dom.addEventListener('pointerup', () => { on = false; });
    this.dom.addEventListener('wheel', (e) => { if (this.mode === 'ride') { e.preventDefault(); this.orbit.zoom = THREE.MathUtils.clamp(this.orbit.zoom * Math.exp(e.deltaY * 0.001), 0.55, 5); } }, { passive: false });
    this.dom.addEventListener('dblclick', () => { if (this.mode === 'ride') this.orbit = { yaw: 0, pitch: 0, zoom: 1 }; });
  }

  protected placeBike(dt: number) {
    const t = this.track; if (!t) return;
    const p = pointAt(t, this.dist), a = pointAt(t, this.dist - 1.5), b = pointAt(t, this.dist + 2.5);
    let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const r = this.offsetAt(this.dist), yaw = Math.atan2(-dz, dx) - (this.offsetAt(this.dist + 1.5) - this.offsetAt(this.dist - 1.5)) / 3, g = this.bike.group; const prev = g.rotation.y;
    g.position.set(p.x - dz * r, this.lane && r > 2.6 ? 0.08 : 0.02, p.z + dx * r); g.rotation.y = yaw;
    if (dt > 0) { let d = yaw - prev; d = Math.atan2(Math.sin(d), Math.cos(d)); this.turn += (THREE.MathUtils.clamp((-d / dt) * this.speed * 0.09, -0.5, 0.5) - this.turn) * Math.min(1, dt * 6); }
  }

  protected ride(dt: number) {
    const t = this.track; if (!t) return;
    const i = pointAt(t, this.dist).index;
    // Air changes over a few metres, not in a step. The headwind is that air along the bike, so a corner turns it.
    const lag = Math.min(1, dt * 1.6), A = this.breeze; A.x += (t.air[i * 2] - A.x) * lag; A.z += (t.air[i * 2 + 1] - A.z) * lag;
    const left = t.lengthM - this.dist, here = this.bike.group;
    // Ease off for corners and for the end, like anyone would.
    const y = here.rotation.y, fx = Math.cos(y), fz = -Math.sin(y); this.head = -(A.x * fx + A.z * fz);
    let cap = Infinity; const a = pointAt(t, this.dist + 1), b = pointAt(t, this.dist + 3 + this.speed * 1.3), bend = Math.acos(THREE.MathUtils.clamp(a.dx * b.dx + a.dz * b.dz, -1, 1));
    if (bend > 0.55) cap = CRUISE_CORNER_MS; if (left < 14) cap = Math.min(cap, Math.max(0.6, left * 0.35));
    const go = !this.paused && left > 0.4;
    const over = this.speed - cap;
    this.speed = stepSpeed(this.speed, { powerW: go && over < 0 ? powerFor(this.cruiseMs, 0, CITY_RIDER) : 0, brake: go ? THREE.MathUtils.clamp(over * 0.5, 0, 0.8) : 1 }, this.head, dt);
    if (!go && !this.paused) this.speed = 0;
    this.dist = Math.min(t.lengthM, this.dist + this.speed * dt); this.placeBike(dt);
    A.ms = Math.hypot(A.x, A.z);
    const ahead = A.x * fx + A.z * fz, side = -A.x * fz + A.z * fx, to = (Math.atan2(side, ahead) * 180) / Math.PI;
    A.deg += (((to - A.deg) % 360) + 540) % 360 - 180;
    this.bike.update(dt, this.speed, go && over < 0, this.turn, { x: ahead - this.speed, z: side });
  }

  protected chase(dt: number) {
    const g = this.bike.group, o = this.orbit; if (!this.dragYawHeld) this.chaseYaw += Math.atan2(Math.sin(g.rotation.y - this.chaseYaw), Math.cos(g.rotation.y - this.chaseYaw)) * Math.min(1, dt * 1.9);
    const yaw = this.chaseYaw + o.yaw, el = 0.235 + o.pitch, D = 7.6 * o.zoom;
    this.aim.set(g.position.x + Math.cos(g.rotation.y) * 6, 1.55, g.position.z - Math.sin(g.rotation.y) * 6);
    this.camP.set(g.position.x - Math.cos(yaw) * Math.cos(el) * D, 1.3 + Math.sin(el) * D, g.position.z + Math.sin(yaw) * Math.cos(el) * D);
  }
  protected chaseYaw = 0; protected dragYawHeld = false;

  // ------------------------------------------------------------ frame

  /** Screen space the panels take, in px: the subject is centred in what is left. */
  setInsets(i: { left: number; bottom: number }) { this.insets = i; }
  /** Room taken at the top, px. */
  insetTop = 0;
  protected insets = { left: 0, bottom: 0 }; protected insetNow = { left: 0, bottom: 0 };
  protected inset(dt: number) {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight), k = Math.min(1, dt * 3), n = this.insetNow;
    n.left += (this.insets.left - n.left) * k; n.bottom += (this.insets.bottom - n.bottom) * k;
    this.camera.setViewOffset(w, h, -n.left / 2, (n.bottom - this.insetTop) / 2, w, h);
  }

  protected resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false); this.composer?.setPixelRatio(this.renderer.getPixelRatio()); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  protected readonly loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop); if (this.resting(now)) return;
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000); this.last = now;
    this.frame(dt);
  };

  /** Advances everything by dt seconds and draws. The screenshot script calls it directly. */
  frame(dt: number, draw = true) {
    shared.uTime.value += this.still ? 0 : dt;
    const t = shared.uTime.value;
    this.rideOthers(dt * this.pace);
    if (this.shot) { if (this.mode === 'ride') { this.ride(dt * this.pace); this.blend = 1; } this.shot(dt); }
    else if (this.mode === 'ride') {
      this.ride(dt * this.pace); this.chase(dt * Math.min(2, this.pace));
      const k = this.blend < 1 ? (this.blend = Math.min(1, this.blend + dt / 2.6)) : 1, e = k * k * k * (k * (k * 6 - 15) + 10);
      if (e < 1) { this.camera.position.lerpVectors(this.blendFrom.p, this.camP, e); this.camera.position.y = THREE.MathUtils.lerp(this.blendFrom.p.y, this.camP.y, Math.pow(e, 0.8)); this.camera.lookAt(this.tmp.lerpVectors(this.blendFrom.a, this.aim, Math.min(1, e * 1.6))); }
      else { this.camera.position.copy(this.camP); this.camera.lookAt(this.aim); }
    } else {
      if (this.fly) { const f = this.fly; f.t += dt; const k = Math.min(1, f.t / f.dur), e = k * k * (3 - 2 * k); this.camera.position.lerpVectors(f.p0, f.p1, e); this.controls.target.lerpVectors(f.q0, f.q1, e); if (k >= 1) this.fly = null; }
      this.controls.update(dt);
    }
    const f = this.focus(), D = this.mode === 'ride' ? Math.max(12, this.camera.position.distanceTo(f)) : this.camera.position.distanceTo(this.controls.target), high = THREE.MathUtils.clamp((D - 60) / 500, 0, 1);
    this.camera.near = THREE.MathUtils.clamp(D * 0.06, 0.4, 60); this.inset(dt);
    this.sun.shadow.camera.far = Math.max(240, D * 2.4); this.sun.shadow.normalBias = 0.12 + high * 1.1;

    // Arrows lie on the street when you are on it, and rise to roof height as the view rises, so walls never hide them.
    const lift = 0.35 + high * 18, city = this.arrows.get('city'), near = this.arrows.get('ride'), riding = this.mode === 'ride';
    const grow = Math.min(1, this.blend * 1.2);
    if (city) { city.mesh.visible = !riding || grow < 1; city.u.uLift.value = lift; city.u.uCycle.value = waveCycle(t); city.u.uFade.value.set(1e6, 2e6, (this.shot ? this.cityA : riding ? 1 - grow : 1) * this.windShow); if (this.shot && this.cityA > 0.01) city.mesh.visible = true; }
    if (near) { near.mesh.visible = riding; near.u.uLift.value = 0.42; near.u.uCycle.value = waveCycle(t); near.u.uFade.value.set(110 * this.reach, 260 * this.reach, (this.shot ? this.rideA : grow) * this.windShow); }
    this.routeU.uWidth.value = riding ? (this.shot ? Math.max(0.24, (D - 36) * 0.0066) : 0.24 + this.aloft * D * 0.009) : Math.max(1.6, D * (this.film ? 0.0066 : 0.0058)); this.routeU.uLift.value = 0.24 + high * 17; this.altW.value = this.routeU.uWidth.value * (this.light!.snow > 0.3 ? 1 : 0.72); this.routeU.uWidth.value *= this.wide; this.altGroup.visible = !riding; this.routeGhost.value = 0.32 * high; this.routeU.uDone.value = riding && !this.whole ? this.dist : -5; this.routeU.uShown.value = this.reveal >= 1 ? 1e9 : this.reveal * (this.track?.lengthM ?? 0);
    if (++this.tick % 6 === 0) this.updateLattice();
    if (!this.still) {
      if (D < 120) this.streaks.update(dt, this.field, { x: f.x + Math.cos(this.bike.group.rotation.y) * 28, z: f.z - Math.sin(this.bike.group.rotation.y) * 28 }, 62, 0.2, 1, 0.011, this.openAt);
      else this.streaks.update(dt, this.field, f, Math.min(2600, D * 0.95), lift + 2, THREE.MathUtils.clamp(D / 70, 2, 26), D * 0.0008, this.openAt);
    } else this.streaks.mesh.visible = false;
    if (this.tick % 12 === 0) for (const q of this.parkedAt) q.m.visible = this.camera.position.y < 120 && Math.hypot(q.x - this.camera.position.x, q.z - this.camera.position.z) < 420;
    if (this.tick % 12 === 0) for (const q of this.trees) { const n = Math.hypot(q.x - this.camera.position.x, q.z - this.camera.position.z) < 380 && this.camera.position.y < 200; q.wood.visible = q.spray.visible = n; q.far.visible = !n; }

    this.rain.update(t, this.camera.position); this.farSnow.update(t, this.camera.position); for (const b of this.bulbs) b.visible = shared.uLamps.value > 0.02;
    const g = this.bike.group; shared.uBeam.value.set(g.position.x, g.position.z, Math.cos(g.rotation.y), -Math.sin(g.rotation.y)); if (this.mode !== 'ride') shared.uBeamOn.value = 0; else if (this.light) shared.uBeamOn.value = this.light.lamps;
    if ((this.cloudT += dt) > this.cloudEvery && draw && this.air.env) { this.cloudT = 0; this.air.refresh(); this.scene.environment = this.air.env!.texture; }
    // The eye opens up in a shaded street and closes again on the bridge.
    if (this.light) {
      const shade = 1 + (this.light.isDark ? this.eyeDark : this.eyeShade) * (1 - Math.min(1, this.openAt(g.position.x, g.position.z) * 1.15)), want = this.mode === 'ride' && this.blend > 0.5 ? THREE.MathUtils.lerp(shade, this.eyeWide, this.aloft) : this.eyeWide;
      this.adapt += (want - this.adapt) * Math.min(1, dt * 1.1); this.renderer.toneMappingExposure = this.light.exposure * this.adapt; shared.uUnadapt.value = 1 / this.adapt; if (this.bloom) this.bloom.threshold = 1.7 / this.renderer.toneMappingExposure;
    }
    if (draw && !this.film) this.paint(dt);
    this.placePins();
    this.frames++; this.fpsT += dt; if (this.fpsT > 0.5) { this.fps = this.frames / this.fpsT; this.frames = 0; this.fpsT = 0; }
    if (this.tick % 6 === 0) this.report();
  }
  /** Seconds between two looks at the moving clouds. */
  protected cloudEvery = 6;
  /** Exposure of the view from above against the sky's own, and how far up between street and sky the camera is, 0..1. */
  protected eyeWide = 1; protected aloft = 0; /** How far the eye opens in a shaded street by day. */ protected eyeShade = 1.15; protected eyeDark = 0.35;
  /** How far the arrows around the rider are drawn; grows when the camera rises. */
  protected reach = 1;
  protected paint(dt: number) { this.composer?.render(dt); }
  /** The app rests between frames when nothing moves. */
  protected resting(now: number) { void now; return false; }
  protected readonly tmp = new THREE.Vector3();

  protected placePins() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    for (const q of this.pins) {
      const v = this.tmp.copy(q.p); if (this.mode === 'ride') v.y = 7; v.project(this.camera);
      const on = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15 && !(this.mode === 'ride' && q.p.distanceTo(this.camera.position) > 260);
      q.el.style.opacity = on ? '1' : '0'; if (on) q.el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
    }
  }

  protected report() {
    const e = this.camera.matrixWorld.elements;
    this.onState({
      mode: this.mode, ready: this.tilesDone / this.tilesTotal, distM: this.dist, speedMs: this.speed, headwindMs: this.head,
      airDeg: this.breeze.deg, streetWindMs: this.breeze.ms, arrived: !!this.track && this.mode === 'ride' && this.dist > this.track.lengthM - 1.2, fps: this.fps, upDeg: (Math.atan2(-e[8], e[10]) * 180) / Math.PI,
    });
  }

  /** Hands the scene to the film rig: its sky, its light, its camera. */
  async startFilm(sky: string, look: Partial<FilmRig['look']>) {
    const { FilmRig: Rig } = await import('./film'), l = this.light!; this.film = new Rig({ renderer: this.renderer, scene: this.scene, camera: this.camera, sun: this.sun, dome: this.air.dome });
    Object.assign(this.film.look, look); const info = await this.film.sky(sky, l.dir); this.sun.intensity = l.strength * this.film.look.sunGain; this.sun.castShadow = true; this.sun.shadow.radius = 1; this.film.bounce(l.color, this.sun.intensity, l.dir.y);
    (l.snow > 0.3 ? ['#5f8fc4', '#467dba', '#2f6fb3', '#1d5fa6', '#124c90', '#0a3670'] : palette(true).bands).forEach((b, i) => beforeTone(b, l.exposure, shared.uBands.value[i])); shared.uCase.value = 0; /* dark arrows on snow, light ones on streets */ this.cloudT = -1e9; return info;
  }
  /** One finished picture: `dt` seconds of world, the shutter open for `open` of them. */
  filmFrame(dt: number, open = 0.5) {
    const f = this.film!, l = this.light!; this.camera.far = 45000; shared.uUnadapt.value = l.exposure / f.look.exposure;
    f.render(l.dir, (i, n) => { this.frame((dt * open) / n, false); shared.uUnadapt.value = l.exposure / f.look.exposure; void i; });
    this.frame(dt * (1 - open), false);
  }

  /** Numbers for the screenshot script. */
  probe() {
    const i = this.renderer.info.render;
    return { photos: shared.uPhoto.value > 0, tiles: this.tilesDone, of: this.tilesTotal, arrows: [...this.arrows].map(([k, a]) => [k, (a.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount]), calls: i.calls, triangles: i.triangles, field: !!this.field, air: [Math.round(this.breeze.deg), +this.breeze.ms.toFixed(2)], head: +this.head.toFixed(2), dist: this.dist, speed: this.speed };
  }
  stop() { cancelAnimationFrame(this.raf); }
}
