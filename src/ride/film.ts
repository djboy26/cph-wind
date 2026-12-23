// src/ride/film.ts
// Renders the ride the way a film camera would: every picture is the average of many, with the
// shutter open, the sun a disc instead of a point, and the sky lighting the street from all sides
// with its own shadows. Too slow to ride live, so only the film script (scripts/ride/film.mjs) uses it.

import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TexturePass } from 'three/addons/postprocessing/TexturePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { SunLight } from 'three/addons/lights/SunLight.js';
import { shared } from './materials';

export interface FilmParts { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; sun: SunLight; dome: THREE.Mesh }
export interface FilmLook {
  /** Pictures averaged into one. */
  samples: number;
  exposure: number;
  /** Irradiance of the whole sky on open ground, in the scene's unit (sun above the air = 20). */
  skyE: number;
  sunGain: number;
  /** White balance of the finished picture. */
  wb: [number, number, number];
  /** Lens radius, m. */
  grey?: number; lens: number;
}

const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class FilmRig {
  look: FilmLook = { samples: 16, exposure: 0.34, skyE: 4.6, sunGain: 1, wb: [1.045, 1, 0.93], lens: 0.02 };
  /** What stays sharp, and the half-width of ground that the sky's shadows cover. */
  readonly focus = new THREE.Vector3(); reach = 160;
  private readonly p: FilmParts;
  private readonly accum: THREE.WebGLRenderTarget; private readonly one: THREE.WebGLRenderTarget;
  private readonly add: THREE.ShaderMaterial; private readonly quad: THREE.Mesh; private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private readonly stage = new THREE.Scene();
  private readonly out: EffectComposer; private readonly bloom: UnrealBloomPass;
  private readonly skyLamp = new THREE.DirectionalLight('#fff', 1);
  private rays: { d: THREE.Vector3; c: THREE.Color }[] = [];
  private lum: { w: number; h: number; d: Float32Array } | null = null; private turn = 0; private gain = 1;
  private readonly size = new THREE.Vector2();
  private skyMat: THREE.ShaderMaterial | null = null;

  constructor(p: FilmParts) {
    this.p = p; p.renderer.getDrawingBufferSize(this.size); const { x: w, y: h } = this.size;
    this.one = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.accum = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false });
    this.add = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, uniforms: { t: { value: this.one.texture }, k: { value: 1 }, wb: { value: new THREE.Vector3(1, 1, 1) } },
      vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float k; uniform vec3 wb; void main() { vec3 c = texture2D(t, u).rgb; c = min(c, vec3(60.0)) * wb; gl_FragColor = vec4(c * k, k); }' });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.add); this.quad.frustumCulled = false; this.stage.add(this.quad);
    this.out = new EffectComposer(p.renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType })); this.out.setPixelRatio(1); this.out.setSize(w, h);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.05, 0.7, 1); this.out.addPass(new TexturePass(this.accum.texture)); this.out.addPass(this.bloom); this.out.addPass(new OutputPass());
    const s = this.skyLamp; s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.25; s.shadow.radius = 2.5; p.scene.add(s, s.target);
  }

  /** A photographed sky, turned so that its sun stands where the scene's sun stands. */
  async sky(url: string, sunDir: THREE.Vector3) {
    const tex = await new HDRLoader().setDataType(THREE.FloatType).loadAsync(url), W = tex.image.width as number, H = tex.image.height as number, src = tex.image.data as unknown as Float32Array;
    let best = 0, bi = 0; for (let i = 0; i < W * H * 0.55; i++) { const v = src[i * 4] + src[i * 4 + 1] + src[i * 4 + 2]; if (v > best) { best = v; bi = i; } }
    const az0 = ((bi % W) + 0.5) / W, el0 = 90 - ((Math.floor(bi / W) + 0.5) / H) * 180;
    // Equirectangular: u = atan(z, x) / 2pi + 0.5.
    this.turn = az0 - (Math.atan2(sunDir.z, sunDir.x) / (Math.PI * 2) + 0.5);
    const w = 96, h = 48, d = new Float32Array(w * h * 3), n = new Float32Array(w * h), cap = 6 * (() => { let s = 0, k = 0; for (let i = 0; i < W * H / 2; i += 97) { s += src[i * 4 + 1]; k++; } return s / k; })();
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const o = Math.floor((y / H) * h) * w + Math.floor((x / W) * w), i = (y * W + x) * 4; n[o]++; for (let k = 0; k < 3; k++) d[o * 3 + k] += Math.min(cap, src[i + k]); }
    for (let i = 0; i < n.length; i++) for (let k = 0; k < 3; k++) d[i * 3 + k] /= Math.max(1, n[i]);
    let E = 0; for (let y = 0; y < h / 2; y++) { const e = Math.PI / 2 - ((y + 0.5) / h) * Math.PI, dw = (Math.PI / h) * ((2 * Math.PI) / w) * Math.cos(e); for (let x = 0; x < w; x++) E += (d[(y * w + x) * 3] * 0.25 + d[(y * w + x) * 3 + 1] * 0.6 + d[(y * w + x) * 3 + 2] * 0.15) * Math.sin(e) * dw; }
    this.gain = this.look.skyE / E; this.lum = { w, h, d };
    const show = new THREE.DataTexture(src, W, H, THREE.RGBAFormat, THREE.FloatType); show.magFilter = show.minFilter = THREE.LinearFilter; show.wrapS = THREE.RepeatWrapping; show.needsUpdate = true;
    const half = new THREE.DataTexture(Uint16Array.from(src, (v) => THREE.DataUtils.toHalfFloat(Math.min(v, 6000))), W, H, THREE.RGBAFormat, THREE.HalfFloatType); half.magFilter = half.minFilter = THREE.LinearFilter; half.wrapS = THREE.RepeatWrapping; half.needsUpdate = true; tex.dispose(); show.dispose();
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: half }, r: { value: this.turn }, g: { value: this.gain }, cap: { value: 40 }, hz: { value: null }, uHz: { value: 0 }, grey: { value: this.look.grey ?? 0 } },
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww; }',
      fragmentShader: `varying vec3 vD; uniform sampler2D t; uniform samplerCube hz; uniform float r, g, cap, uHz, grey; void main() { vec3 d = normalize(vD); float up = max(d.y, 0.004); vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5 + r, 1.0 - (0.5 - asin(clamp(up, -1.0, 1.0)) / 3.14159265)); uv.y = 1.0 - uv.y;
        vec3 c = min(textureLod(t, uv, 0.0).rgb * g, vec3(cap)); c = mix(c, vec3(dot(c, vec3(0.25, 0.6, 0.15))) * vec3(0.95, 1.0, 1.07), grey); if (d.y < 0.0) c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(0.34, 0.33, 0.31), smoothstep(0.0, -0.1, d.y)); if (uHz > 0.0) c = mix(textureLod(hz, vec3(d.x, 0.035, d.z), 2.5).rgb, c, smoothstep(-0.004, 0.07, d.y)); gl_FragColor = vec4(c, 1.0); }` });
    const { renderer, dome } = this.p; dome.material = this.skyMat;
    const cube = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false }), sc = new THREE.Scene(), m = dome.clone(); sc.add(m);
    const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; new THREE.CubeCamera(0.1, 10, cube).update(renderer, sc);
    shared.uSkyCube.value = cube.texture; const pm = new THREE.PMREMGenerator(renderer); this.p.scene.environment = pm.fromCubemap(cube.texture).texture; pm.dispose(); renderer.toneMapping = tm;
    this.skyMat.uniforms.hz.value = cube.texture; this.skyMat.uniforms.uHz.value = 1;
    this.aimRays();
    return { sunAt: [az0, el0], gain: this.gain, E };
  }

  private radiance(d: THREE.Vector3, c: THREE.Color) {
    const l = this.lum!, u = ((Math.atan2(d.z, d.x) / (Math.PI * 2) + 0.5 + this.turn) % 1 + 1) % 1, y = Math.min(l.h - 1, Math.floor((0.5 - Math.asin(d.y) / Math.PI) * l.h)), x = Math.min(l.w - 1, Math.floor(u * l.w));
    c.setRGB(0, 0, 0); let n = 0; for (let j = -2; j <= 2; j++) for (let i = -3; i <= 3; i++) { const o = (Math.max(0, Math.min(l.h / 2 - 1, y + j)) * l.w + ((x + i + l.w) % l.w)) * 3; c.r += l.d[o]; c.g += l.d[o + 1]; c.b += l.d[o + 2]; n++; } return c.multiplyScalar(this.gain / n);
  }
  /** One direction of skylight for each picture in the average, spread evenly over the sky. */
  private aimRays() {
    const N = this.look.samples; this.rays = []; let E = 0;
    for (let i = 0; i < N; i++) { const z = 0.05 + 0.95 * ((i + 0.5) / N), a = i * 2.399963, r = Math.sqrt(1 - z * z), d = new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a)), c = this.radiance(d, new THREE.Color()).multiplyScalar(Math.PI * 2); E += ((c.r * 0.25 + c.g * 0.6 + c.b * 0.15) * z) / N; { const l = c.r * 0.25 + c.g * 0.6 + c.b * 0.15; c.lerp(new THREE.Color(l, l, l), Math.max(0.35, this.look.grey ?? 0)); } this.rays.push({ d, c }); }
    for (const q of this.rays) q.c.multiplyScalar(this.look.skyE / E);
    // Neighbours in time should not be neighbours in the sky.
    this.rays = this.rays.map((_, i) => this.rays[(i * (N % 7 ? 7 : 5)) % N]);
  }
  retune(l: Partial<FilmLook>) { Object.assign(this.look, l); if (this.lum) this.aimRays(); }

  /** Light that has hit the street once and comes back up: the sun and sky times what the ground returns. */
  bounce(sunColor: THREE.Color, sunE: number, up: number) { shared.uFilm.value = 1; shared.uBounce.value.copy(sunColor).multiplyScalar(sunE * Math.max(0, up) * 0.55).add(new THREE.Color(0.9, 1.0, 1.12).multiplyScalar(this.look.skyE * 0.55)).multiply(new THREE.Color(0.25, 0.235, 0.215).lerp(new THREE.Color(0.66, 0.69, 0.73), shared.uSnow.value * 0.8)).multiplyScalar(1 / Math.PI); }

  /** `step(i, n)` moves the world and the camera to the i-th moment of the open shutter. */
  render(sunDir: THREE.Vector3, step: (i: number, n: number) => void) {
    const { renderer: R, scene, camera, sun } = this.p, N = this.look.samples, { x: w, y: h } = this.size, at = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), q = new THREE.Quaternion();
    const tm = R.toneMapping, ac = R.autoClear; R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(this.accum); R.setClearColor(0, 0); R.clear();
    const a = x.set(sunDir.z, 0, -sunDir.x).normalize().clone(), b = new THREE.Vector3().crossVectors(sunDir, a);
    for (let i = 0; i < N; i++) {
      step(i, N);
      const jx = halton(i + 1, 2) - 0.5, jy = halton(i + 1, 3) - 0.5, r = Math.sqrt(halton(i + 1, 5)), t = i * 2.399963;
      sun.position.copy(sunDir).addScaledVector(a, r * Math.cos(t) * 0.0065).addScaledVector(b, r * Math.sin(t) * 0.0065);
      const ray = this.rays[i % this.rays.length], s = this.skyLamp; s.color.copy(ray.c); s.intensity = 1; const S = this.reach, cam = s.shadow.camera;
      s.target.position.copy(this.focus); s.position.copy(this.focus).addScaledVector(ray.d, S * 2 + 120); s.target.updateMatrixWorld(); s.updateMatrixWorld(); cam.left = cam.bottom = -S; cam.right = cam.top = S; cam.near = 1; cam.far = S * 4 + 240; cam.updateProjectionMatrix(); s.shadow.normalBias = 0.1 + S / 700;
      // Thin lens: move the eye, keep the focused point still.
      at.copy(camera.position); q.copy(camera.quaternion); camera.updateMatrixWorld(); x.setFromMatrixColumn(camera.matrixWorld, 0); y.setFromMatrixColumn(camera.matrixWorld, 1); const D = Math.max(1, at.distanceTo(this.focus)), lr = this.look.lens * Math.sqrt(halton(i + 1, 7)), lt = i * 2.399963 + 1;
      const ox = lr * Math.cos(lt), oy = lr * Math.sin(lt); camera.position.addScaledVector(x, ox).addScaledVector(y, oy);
      const px = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))); camera.setViewOffset(w, h, jx - (ox / D) * px, jy + (oy / D) * px, w, h); camera.updateMatrixWorld();
      R.autoClear = true; R.setRenderTarget(this.one); R.render(scene, camera);
      this.add.uniforms.k.value = 1 / N; this.add.uniforms.wb.value.fromArray(this.look.wb); R.autoClear = false; R.setRenderTarget(this.accum); R.render(this.stage, this.flat);
      camera.position.copy(at); camera.quaternion.copy(q);
    }
    sun.position.copy(sunDir); camera.clearViewOffset(); R.autoClear = ac; R.toneMapping = tm; R.toneMappingExposure = this.look.exposure; this.bloom.threshold = 1.5 / this.look.exposure; R.setRenderTarget(null); this.out.render();
  }
}
