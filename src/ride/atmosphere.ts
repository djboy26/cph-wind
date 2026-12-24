// src/ride/atmosphere.ts
// The light of a real moment: sun and moon where they are, air that scatters their light, cloud
// cover and rain from the forecast. Everything is in one unit, sunlight above the air = SUN_E, so
// sun, sky, lamps and moon keep their proportions and one exposure turns them into a picture.

import * as THREE from 'three';
import { moonAt, sunAt, type SkyBody } from './celestial';

export const SUN_E = 20;

export interface Weather {
  at: Date;
  /** Cloud cover 0..1. */
  cloud: number;
  /** Rain or melted snow in the hour, mm. */
  precipMm: number;
  tempC: number;
  humidity: number;
  fog: boolean;
  snow: boolean;
}

/** What the scene needs to know about the light. */
export interface Light {
  sun: SkyBody; moon: SkyBody & { lit: number };
  /** Direction and colour·strength of the light that casts shadows (sun by day, moon by night). */
  dir: THREE.Vector3; color: THREE.Color; strength: number;
  /** 0 by day, 1 when street lamps are on. */
  lamps: number;
  /** Share of windows with a light on. */
  windows: number;
  wet: number; snow: number;
  /** Haze per metre. */
  haze: number;
  exposure: number;
  /** Colour of all the light that reaches the ground, sky and sun together: what an eye takes for white. */
  ground: THREE.Color;
  isDark: boolean;
}

const RAD = Math.PI / 180;
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
export const toDir = (b: SkyBody) => new THREE.Vector3(Math.sin(b.azimuthDeg * RAD) * Math.cos(b.altitudeDeg * RAD), Math.sin(b.altitudeDeg * RAD), -Math.cos(b.azimuthDeg * RAD) * Math.cos(b.altitudeDeg * RAD));

/** Direct light left after the air, per channel, for a body this high. Kasten-Young air mass. */
export function transmittance(altDeg: number): THREE.Color {
  const h = Math.max(altDeg, -1), m = 1 / (Math.sin(Math.max(h, 0) * RAD) + 0.50572 * Math.pow(Math.max(h, 0) + 6.07995, -1.6364));
  const up = smooth(altDeg, -0.9, 0.4); // the disc sets over about a degree
  const f = (rayleigh: number, ozone: number) => Math.exp(-m * (rayleigh + 0.055 + ozone)) * up;
  return new THREE.Color(f(0.046, 0.012), f(0.108, 0.034), f(0.265, 0.002));
}

/** Share of windows lit through a Danish evening: most by seven, few after midnight, some before work. */
export function windowsLit(hour: number, sunAlt: number): number {
  const pts: [number, number][] = [[0, 0.12], [1, 0.06], [4, 0.03], [5.5, 0.07], [7, 0.32], [9, 0.22], [15, 0.18], [17, 0.45], [19, 0.55], [21, 0.5], [22.5, 0.32], [24, 0.12]];
  const i = Math.max(1, pts.findIndex((p) => p[0] >= hour)), [a, b] = [pts[i - 1], pts[i]];
  return (a[1] + ((b[1] - a[1]) * (hour - a[0])) / (b[0] - a[0])) * smooth(-sunAlt, -4, 4);
}

export function lightAt(w: Weather, lat = 55.676, lon = 12.568): Light {
  const sun = sunAt(w.at, lat, lon), moon = moonAt(w.at, lat, lon), day = sun.altitudeDeg > -3.5;
  // Broken cloud lets the sun through between clouds; a closed deck takes the shadows away.
  const direct = 1 - smooth(w.cloud, 0.35, 0.93) * 0.985, body = day ? sun : moon;
  const color = transmittance(body.altitudeDeg);
  const strength = (day ? SUN_E : 0.05 * Math.pow(moon.lit, 2)) * direct;
  if (!day) color.multiply(new THREE.Color(0.72, 0.86, 1.15));
  const hour = Number(w.at.toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Copenhagen' })) + w.at.getMinutes() / 60;
  const lamps = smooth(-(sun.altitudeDeg - w.cloud * 2), -1.5, 2.5);
  const freezing = w.tempC < 0.7, snow = w.snow || (freezing && w.precipMm > 0.1) ? clamp(0.35 + w.precipMm * 0.5, 0, 0.9) : 0;
  const rain = snow ? 0 : clamp(w.precipMm / 1.2, 0, 1);
  const damp = smooth(w.humidity, 82, 97) * 0.45 * smooth(w.cloud, 0.2, 0.8);
  return {
    sun, moon, dir: toDir(body), color, strength, lamps, windows: windowsLit(hour, sun.altitudeDeg),
    wet: snow ? 0.25 : Math.max(damp, rain > 0.02 ? 0.55 + rain * 0.45 : 0), snow,
    haze: w.fog ? 1 / 420 : 1 / 48000 + smooth(w.humidity, 72, 100) / 26000 + rain / 5200 + snow / 2600,
    exposure: 1, ground: new THREE.Color(1, 1, 1), isDark: sun.altitudeDeg < 0.5,
  };
}

// ------------------------------------------------------------------ shaders

const SCATTER = /* glsl */`
const float RP = 6360e3, RA = 6440e3;
const vec3 BR = vec3(5.8e-6, 13.5e-6, 33.1e-6), BO = vec3(0.65e-6, 1.88e-6, 0.085e-6); const float BM = 4.2e-6;
float toTop(vec3 o, vec3 d) { float b = dot(o, d), c = dot(o, o) - RA * RA; return -b + sqrt(max(b * b - c, 0.0)); }
bool hitsEarth(vec3 o, vec3 d) { float b = dot(o, d), c = dot(o, o) - RP * RP, h = b * b - c; return h > 0.0 && -b - sqrt(h) > 0.0; }
vec3 dens(float h) { return vec3(exp(-h / 8000.0), exp(-h / 1200.0), max(0.0, 1.0 - abs(h - 25000.0) / 15000.0)); }
vec3 ext(vec3 od) { return BR * od.x + BM * 1.11 * od.y + BO * od.z; }
vec3 depthTo(vec3 p, vec3 l) { float t = toTop(p, l), s = t / 10.0; vec3 od = vec3(0.0); for (int j = 0; j < 10; j++) od += dens(length(p + l * (float(j) + 0.5) * s) - RP) * s; return od; }
/** Light scattered toward the eye from direction d, sun at l. The second term stands in for light that bounced more than once. */
vec3 scatter(vec3 d, vec3 l) {
  vec3 o = vec3(0.0, RP + 40.0, 0.0), sum = vec3(0.0), od = vec3(0.0); float T = toTop(o, d), mu = dot(d, l), prev = 0.0;
  float pr = 0.0596831 * (1.0 + mu * mu), g = 0.76, pm = 0.1193662 * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  for (int i = 0; i < 28; i++) {
    float t = T * pow((float(i) + 1.0) / 28.0, 2.2), s = t - prev; vec3 p = o + d * (prev + s * 0.5), q = dens(length(p) - RP) * s; prev = t; od += q;
    vec3 tau = ext(od), one = vec3(0.0);
    if (!hitsEarth(p, l)) { vec3 lt = ext(depthTo(p, l)); one = exp(-(tau + lt)); sum += one * (BR * q.x * pr + BM * q.y * pm); sum += exp(-(tau * 0.6 + lt * 0.42)) * (BR * q.x + BM * q.y) * 0.055; }
    else { float dip = clamp(-dot(normalize(p), l), 0.0, 1.0); sum += exp(-tau * 0.8) * (BR * q.x) * 0.012 * exp(-dip * 26.0) * vec3(0.55, 0.75, 1.0); }
  }
  return sum;
}`;

const NOISE = /* glsl */`
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = 0.0, w = 0.5; for (int i = 0; i < 6; i++) { a += w * vn(p); p = mat2(1.64, 1.17, -1.17, 1.64) * p + 3.7; w *= 0.5; } return a; }`;

const CUBE_VERT = 'varying vec3 vD; void main() { vD = position; gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww; }';

export class Atmosphere {
  /** The whole sky as a cube, blurred by level: reflections, haze and fill light read it. */
  readonly cube: THREE.WebGLCubeRenderTarget;
  readonly dome: THREE.Mesh;
  env: THREE.WebGLRenderTarget | null = null;
  private readonly air: THREE.WebGLCubeRenderTarget;
  private readonly airScene = new THREE.Scene(); private readonly skyScene = new THREE.Scene();
  private readonly airMat: THREE.ShaderMaterial; private readonly skyMat: THREE.ShaderMaterial; private readonly fillMat: THREE.ShaderMaterial;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly probeRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, depthBuffer: false });
  private readonly probeScene = new THREE.Scene(); private readonly probeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private readonly probeMat: THREE.ShaderMaterial;
  private readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, wind: THREE.IUniform<THREE.Vector3>, time: THREE.IUniform<number>) {
    this.renderer = renderer; this.pmrem = new THREE.PMREMGenerator(renderer);
    const cube = (n: number) => new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
    this.air = cube(128); this.cube = cube(256);
    const box = new THREE.SphereGeometry(1, 64, 32);
    this.airMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uMoonE: { value: 0 } },
      vertexShader: CUBE_VERT, fragmentShader: `varying vec3 vD; uniform vec3 uSun, uMoon; uniform float uMoonE; ${SCATTER}
        void main() { vec3 d = normalize(vD); d.y = max(d.y, 0.004); d = normalize(d); gl_FragColor = vec4(scatter(d, uSun) * ${SUN_E.toFixed(1)} + (uMoonE > 0.0 ? scatter(d, uMoon) * uMoonE : vec3(0.0)), 1.0); }`,
    });
    this.airScene.add(new THREE.Mesh(box, this.airMat));
    const u = {
      uAir: { value: this.air.texture }, uSun: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uKey: { value: new THREE.Color() }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
      uMoonLit: { value: 0 }, uCloud: { value: 0 }, uRain: { value: 0 }, uFogged: { value: 0 }, uGlow: { value: 0 }, uWind: wind, uTime: time,
    };
    const frag = (fill: boolean) => `varying vec3 vD; uniform samplerCube uAir; uniform vec3 uSun, uMoon, uKey, uKeyDir, uWind; uniform float uMoonLit, uCloud, uRain, uFogged, uGlow, uTime; ${NOISE}
      vec3 air(vec3 d) { return textureCube(uAir, vec3(d.x, max(d.y, 0.006), d.z)).rgb; }
      void main() {
        vec3 d = normalize(vD), a = air(d); float up = d.y;
        vec3 around = (textureLod(uAir, vec3(0.0, 1.0, 0.0), 6.0).rgb * 2.0 + textureLod(uAir, vec3(1.0, 0.25, 0.0), 5.0).rgb + textureLod(uAir, vec3(-1.0, 0.25, 0.0), 5.0).rgb + textureLod(uAir, vec3(0.0, 0.25, 1.0), 5.0).rgb + textureLod(uAir, vec3(0.0, 0.25, -1.0), 5.0).rgb) / 6.0;
        float around1 = dot(around, vec3(0.25, 0.6, 0.15));
        // A city lights its own sky, stronger on low cloud. Copenhagen's street lamps are white LEDs since the 2010s, and
        // an eye at night sees grey as blue, so the glow is a cool grey, not the old sodium brown.
        vec3 city = vec3(0.74, 0.88, 1.08) * uGlow * (0.35 + 0.65 * exp(-max(up, 0.0) * 5.0));
        vec3 c = a + city * 0.35 + vec3(0.0010, 0.0014, 0.0024) * min(1.0, uGlow * 100.0);
        ${fill ? '' : `
        { float s = dot(d, uSun); c += uKey * smoothstep(0.999955, 0.99997, s) * 60.0 * step(0.0, uSun.y + 0.02) * (1.0 - uGlow); // the sun's disc, half a degree wide
          vec3 mx = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0))), my = cross(mx, uMoon); vec2 m = vec2(dot(d, mx), dot(d, my)) / 0.0062; float r = length(m);
          if (dot(d, uMoon) > 0.0) { float disc = smoothstep(1.0, 0.9, r); c += vec3(1.0, 0.97, 0.9) * disc * (0.75 + 0.5 * vn(m * 2.3 + 9.0)) * 0.5 * uMoonLit * (0.12 + 0.88 * uGlow) + vec3(0.6, 0.72, 1.0) * 0.012 * uMoonLit * uGlow * exp(-r * 0.22); }
          vec2 g = vec2(atan(d.z, d.x) * 180.0, d.y * 190.0), q = floor(g); float st = h21(q); vec2 o = fract(g) - vec2(0.3 + 0.4 * h21(q + 3.1), 0.3 + 0.4 * h21(q + 7.7));
          c += vec3(0.85, 0.92, 1.0) * step(0.985, st) * smoothstep(0.09, 0.0, length(o)) * 0.05 * uGlow * (1.0 - uMoonLit * 0.6) * smoothstep(0.05, 0.4, up); }`}
        if (up > 0.0 && uCloud > 0.02) {
          vec2 w = uWind.xy; float inv = 1.0 / (up + 0.085); vec2 p = d.xz * inv; p = vec2(dot(p, w), dot(p, vec2(-w.y, w.x))) - vec2(uTime * uWind.z * 0.00042, 0.0);
          vec2 warp = vec2(vn(p * 1.3 + 5.0), vn(p * 1.3 + 11.0)) * 0.7; float n = fbm(p * vec2(1.05, 1.35) + warp), big = vn(p * 0.35 + 2.0);
          float lo = mix(0.78, 0.12, pow(uCloud, 0.8)) - (big - 0.5) * 0.24 * (1.0 - uCloud), k = smoothstep(lo, lo + mix(0.2, 0.34, uCloud), n);
          float thick = smoothstep(lo, lo + 0.62, n), toward = max(dot(d, uKeyDir), 0.0);
          // Lit from the side we see least of: edges carry the light, thick middles go grey.
          float n2 = fbm(p * vec2(1.05, 1.35) + warp + uKeyDir.xz * 0.16), relief = clamp((n - n2) * 2.6 + 0.5, 0.0, 1.0);
          vec3 lit = uKey * (0.055 + 0.10 * relief) * (1.0 - thick * 0.72) + uKey * pow(toward, 10.0) * 0.5 * (1.0 - thick) * k;
          vec3 body = vec3(around1) * mix(vec3(0.93, 0.97, 1.08), vec3(1.0), uCloud) * mix(1.5, 1.02, thick) * (1.0 - uRain * 0.38);
          vec3 cc = body + lit + city * (0.8 + 0.5 * thick);
          float far = smoothstep(0.0, 0.10, up); c = mix(c, mix(mix(c, body + city, uCloud), cc, far), k * mix(0.55 + 0.45 * uCloud, 1.0, far));
        }
        c = mix(c, vec3(around1) * 1.12 + city * 1.2, uFogged);
        ${fill ? '' : 'if (false)'} if (up < 0.0) { vec3 hz = air(vec3(d.x, 0.02, d.z)); c = mix(mix(hz, vec3(around1), uCloud), vec3(around1) * vec3(0.24, 0.235, 0.22) + uKey * max(uKeyDir.y, 0.0) * 0.05, smoothstep(0.0, -0.12, up)); }
        gl_FragColor = vec4(min(c, vec3(60.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: u, vertexShader: CUBE_VERT, fragmentShader: frag(false) });
    this.fillMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: u, vertexShader: CUBE_VERT, fragmentShader: frag(true) });
    this.dome = new THREE.Mesh(box, this.skyMat); this.dome.frustumCulled = false; this.dome.renderOrder = 10;
    this.skyScene.add(new THREE.Mesh(box, this.fillMat));
    this.probeMat = new THREE.ShaderMaterial({ depthTest: false, uniforms: { uSkyCube: { value: this.cube.texture } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform samplerCube uSkyCube; void main() { vec3 s = vec3(0.0); float w = 0.0; for (int i = 0; i < 8; i++) for (int j = 0; j < 24; j++) { float e = (float(i) + 0.5) / 8.0 * 1.5708, z = float(j) / 24.0 * 6.28318; float k = sin(e) * cos(e); s += textureLod(uSkyCube, vec3(cos(z) * cos(e), sin(e), sin(z) * cos(e)), 3.0).rgb * k; w += k; } gl_FragColor = vec4(s / w * 3.14159, 1.0); }` });
    this.probeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.probeMat));
  }

  /** Repaints the sky for a moment and its weather, and fills in the exposure. */
  set(l: Light, w: Weather) { this.repaint(l, w); const px = new Float32Array(4); this.renderer.readRenderTargetPixels(this.probeRT, 1, 1, 1, 1, px); return this.expose(l, px); }
  /** The same, but the page goes on while the graphics chip works: reading at once would make it wait for everything still in the queue. */
  async turn(l: Light, w: Weather) { this.repaint(l, w); const px = new Float32Array(4); await this.renderer.readRenderTargetPixelsAsync(this.probeRT, 1, 1, 1, 1, px); return this.expose(l, px); }

  private repaint(l: Light, w: Weather) {
    const s = toDir(l.sun), m = toDir(l.moon), a = this.airMat.uniforms, u = this.skyMat.uniforms;
    a.uSun.value.copy(s); a.uMoon.value.copy(m); a.uMoonE.value = l.moon.altitudeDeg > -2 ? 0.05 * l.moon.lit * l.moon.lit * l.lamps : 0;
    u.uSun.value.copy(s); u.uMoon.value.copy(m); u.uMoonLit.value = l.moon.altitudeDeg > -1 ? l.moon.lit : 0;
    const key = l.sun.altitudeDeg > -4 ? SUN_E : 0.05 * l.moon.lit * l.moon.lit;
    u.uKey.value.copy(transmittance(l.sun.altitudeDeg > -4 ? Math.max(l.sun.altitudeDeg + 1.2, l.sun.altitudeDeg) : l.moon.altitudeDeg)).multiplyScalar(key * (1 - w.cloud * 0.75)); u.uKeyDir.value.copy(l.dir);
    u.uCloud.value = w.cloud; u.uRain.value = Math.min(1, w.precipMm / 1.5); u.uFogged.value = w.fog ? 0.94 : 0; u.uGlow.value = l.lamps * 0.022 * (0.35 + 0.65 * w.cloud);
    const r = this.renderer, tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    new THREE.CubeCamera(0.1, 10, this.air).update(r, this.airScene);
    this.refresh();
    r.setRenderTarget(this.probeRT); r.render(this.probeScene, this.probeCam); r.setRenderTarget(null); r.toneMapping = tm;
  }

  private expose(l: Light, px: Float32Array) {
    // Exposure the way an eye does it: most of the way toward a normal picture, never all of it.
    const sky = px[0] * 0.25 + px[1] * 0.6 + px[2] * 0.15, sunlit = l.strength * (l.color.r * 0.25 + l.color.g * 0.6 + l.color.b * 0.15) * Math.max(0.12, l.dir.y);
    l.ground.copy(l.color).multiplyScalar(l.strength * THREE.MathUtils.lerp(Math.max(0.12, l.dir.y), 0.6, Math.min(1, l.strength / SUN_E))); // in clear low sun the walls that face it matter more than the ground
    l.ground.r += px[0]; l.ground.g += px[1]; l.ground.b += px[2];
    const E = sky + sunlit * 0.8 + l.lamps * 0.035;
    l.exposure = 1.9 * Math.pow(E + 0.012, -0.8);
    return { sky, E };
  }

  /** Starts making the sky's shaders, all at once; done when they can be used without a pause. */
  async warm() {
    const r = this.renderer, tm = r.toneMapping, cam = this.probeCam, at = (s: THREE.Scene, t: THREE.WebGLRenderTarget) => { r.setRenderTarget(t); return r.compileAsync(s, cam); };
    r.toneMapping = THREE.NoToneMapping; const all = [at(this.airScene, this.air as unknown as THREE.WebGLRenderTarget), at(this.skyScene, this.cube as unknown as THREE.WebGLRenderTarget), at(this.probeScene, this.probeRT)]; r.setRenderTarget(null); r.toneMapping = tm; this.pmrem.compileCubemapShader(); await Promise.all(all);
  }

  /** The clouds have moved: redraw the cube the scene reflects. */
  refresh() {
    const r = this.renderer, tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    new THREE.CubeCamera(0.1, 10, this.cube).update(r, this.skyScene);
    const e = this.pmrem.fromCubemap(this.cube.texture); this.env?.dispose(); this.env = e; r.toneMapping = tm;
  }
  dispose() { this.air.dispose(); this.cube.dispose(); this.env?.dispose(); this.pmrem.dispose(); this.probeRT.dispose(); }
}

/** Undoes the ACES curve and exposure for flat overlay colours, so an arrow is the same blue at noon and at midnight. */
export function beforeTone(hex: string, exposure: number, target = new THREE.Color()): THREE.Color {
  const c = target.set(hex), A = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]], I = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
  const inv = (m: number[][]) => { const [[a, b, d], [e, f, g], [h, i, k]] = m, D = a * (f * k - g * i) - b * (e * k - g * h) + d * (e * i - f * h); return [[(f * k - g * i) / D, (d * i - b * k) / D, (b * g - d * f) / D], [(g * h - e * k) / D, (a * k - d * h) / D, (d * e - a * g) / D], [(e * i - f * h) / D, (b * h - a * i) / D, (a * f - b * e) / D]]; };
  const mul = (m: number[][], v: number[]) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const y = mul(inv(A), [c.r, c.g, c.b].map((q) => clamp(q, 0.001, 0.96))).map((q) => clamp(q, 0.0005, 0.965));
  // y = (x(x + 0.0245786) - 0.000090537) / (x(0.983729x + 0.4329510) + 0.238081)
  const x = y.map((q) => { const a = 1 - 0.983729 * q, b = 0.0245786 - 0.432951 * q, d = -0.000090537 - 0.238081 * q; return (-b + Math.sqrt(b * b - 4 * a * d)) / (2 * a); });
  const v = mul(inv(I), x).map((q) => Math.max(0, (q * 0.6) / exposure));
  return c.setRGB(v[0], v[1], v[2], THREE.LinearSRGBColorSpace);
}
