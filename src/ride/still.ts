// src/ride/still.ts
// The city is drawn into a picture of its own and shown from there; arrows, ways and weather go on
// top. While the view moves the picture is drawn anew every frame. When the view from above stands still, the
// city is drawn a few dozen times more with the picture nudged by a fraction of a pixel and the
// sun by a fraction of a degree, and averaged: edges and shadows come out as clean as in a finished
// render. After that a frame costs one copy plus the arrows, so a phone can leave the map open
// without getting warm. One kind of target also means one set of shaders to compile.

import * as THREE from 'three';

const halton = (i: number, b: number) => { let f = 1, r = 0; for (let k = i; k > 0; k = Math.floor(k / b)) { f /= b; r += f * (k % b); } return r; };

export class StillPicture {
  /** Passes averaged so far; 0 when the average is stale. */
  n = 0;
  /** White balance: how the eye and any camera take the edge off low yellow light. */
  readonly white = new THREE.Vector3(1, 1, 1);
  /** Contrast around middle grey. */
  readonly punch = { value: 1 };
  /** Exposure, so middle grey is known. */
  private readonly gain = { value: 1 };
  readonly passes: number; /** Edge samples of the moving picture. */ samples: number; /** Its size against the screen's: the city may be softer than the arrows and the way on top of it. */ part = 1; private goal: number; private t0 = 0;
  private live: THREE.WebGLRenderTarget | null = null; private one: THREE.WebGLRenderTarget | null = null; private sum: THREE.WebGLRenderTarget | null = null;
  private readonly scene = new THREE.Scene(); private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh;
  private readonly add: THREE.ShaderMaterial; private readonly put: THREE.ShaderMaterial;
  private readonly size = new THREE.Vector2(); private readonly was = new THREE.Vector3(); private e0 = 1;

  constructor(passes: number, samples: number) {
    this.passes = this.goal = passes; this.samples = samples; const vertexShader = 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    // Averaged after a gentle squeeze, so one bright window does not outvote its neighbours.
    this.add = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, a: { value: 1 }, e: { value: 1 } }, vertexShader, depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
      fragmentShader: 'uniform sampler2D t; uniform float a, e; varying vec2 vU; void main() { vec3 c = min(texture2D(t, vU).rgb * e, vec3(60.0)); gl_FragColor = vec4(c / (1.0 + max(c.r, max(c.g, c.b))), a); }' });
    this.put = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, d: { value: null }, e: { value: 0 }, w: { value: this.white }, p: this.punch, x: this.gain }, vertexShader, depthFunc: THREE.AlwaysDepth,
      fragmentShader: `uniform sampler2D t; uniform highp sampler2D d; uniform float e; uniform vec3 w; uniform float p, x; varying vec2 vU; void main() { vec3 c = texture2D(t, vU).rgb; if (e > 0.0) c = c / max(1.0 - max(c.r, max(c.g, c.b)), 0.01) / e; c *= w; float l = max(dot(c, vec3(0.25, 0.6, 0.15)) * x, 1e-5); gl_FragColor = vec4(c * pow(l / 0.18, p - 1.0), 1.0); gl_FragDepth = texture2D(d, vU).r;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.add); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  get done() { return this.n >= this.goal; }
  /** Since the first of the finer pictures, ms. */
  get spent() { return this.n ? performance.now() - this.t0 : 0; }
  /** What there is will do. */
  settle() { this.goal = this.n; }
  /** Anything in the city or its light changed. */
  stale() { this.n = 0; this.goal = this.passes; }

  private target(old: THREE.WebGLRenderTarget | null, w: number, h: number, samples: number, depth: boolean) {
    if (old && old.width === w && old.height === h && old.samples === samples) return old; this.drop(old); this.n = 0;
    return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: depth, depthTexture: depth ? new THREE.DepthTexture(w, h, THREE.UnsignedIntType) : null, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); // the moving picture stays up, enlarged, until the finer one is ready
  }
  private drop(t: THREE.WebGLRenderTarget | null) { t?.depthTexture?.dispose(); t?.dispose(); }
  free() { this.drop(this.live); this.drop(this.one); this.drop(this.sum); this.live = this.one = this.sum = null; }

  /** The target the city's shaders are made for. */
  stage(r: THREE.WebGLRenderer) { r.getDrawingBufferSize(this.size); return (this.live = this.target(this.live, Math.max(1, Math.round(this.size.x * this.part)), Math.max(1, Math.round(this.size.y * this.part)), this.samples, true)); }

  /** Draws the city (layer 0) as it is this moment. */
  city(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) { const t = this.stage(r); cam.layers.set(0); r.setRenderTarget(t); r.render(scene, cam); r.setRenderTarget(null); cam.layers.enableAll(); }

  /** Adds one more nudged picture of it to the average. */
  pass(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, sun: THREE.Object3D, shade: boolean) {
    r.getDrawingBufferSize(this.size); const { x: w, y: h } = this.size; this.one = this.target(this.one, w, h, 0, true); this.sum = this.target(this.sum, w, h, 0, false);
    if (!this.n) this.t0 = performance.now(); const i = this.n + 1, jx = halton(i, 2) - 0.5, jy = halton(i, 3) - 0.5, P = cam.projectionMatrix, e = P.elements, k8 = e[8], k9 = e[9];
    e[8] += (jx * 2) / w; e[9] += (jy * 2) / h; cam.projectionMatrixInverse.copy(P).invert(); cam.layers.set(0);
    // The sun is half a degree wide; from a kilometre up a little more keeps the shadow map's own grid out of sight.
    this.was.copy(sun.position); const rr = 0.0075 * Math.sqrt(halton(i, 5)), a = halton(i, 7) * Math.PI * 2; sun.position.x += Math.cos(a) * rr; sun.position.z += Math.sin(a) * rr; sun.updateMatrixWorld(); r.shadowMap.needsUpdate = shade;
    r.setRenderTarget(this.one); r.render(scene, cam);
    sun.position.copy(this.was); sun.updateMatrixWorld(); e[8] = k8; e[9] = k9; cam.projectionMatrixInverse.copy(P).invert(); cam.layers.enableAll();
    if (i === 1) this.e0 = r.toneMappingExposure; const u = this.add.uniforms; u.t.value = this.one.texture; u.a.value = 1 / i; u.e.value = this.e0; this.full(r, this.add, this.sum); this.n = i;
  }

  private full(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(to); r.render(this.scene, this.cam); r.setRenderTarget(null); r.autoClear = auto; }

  /** Puts the city on the screen with its depth, ready for what goes on top. */
  show(r: THREE.WebGLRenderer) { this.gain.value = r.toneMappingExposure; const u = this.put.uniforms, fine = this.done; u.t.value = (fine ? this.sum! : this.live!).texture; u.d.value = (fine ? this.one! : this.live!).depthTexture; u.e.value = fine ? this.e0 : 0; r.clear(); this.full(r, this.put, null); }

  /** Starts making this class's own shaders. */
  warm(r: THREE.WebGLRenderer) { this.quad.material = this.put; return r.compileAsync(this.scene, this.cam); }
}
