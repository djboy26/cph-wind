// src/ride/materials.ts
// What the city is made of. Ordinary physically based materials with procedural brick, plaster,
// glass, tile, asphalt and paving added in the shader: sharp at arm's length, nothing to download,
// and each pattern fades to its own average before it can shimmer in the distance.

import * as THREE from 'three';
import { SURFACES, WATER_Y } from './cityMesh';
import { PHOTOS } from './surfaces';

const blankArray = (v: number[]) => { const t = new THREE.DataArrayTexture(new Uint8Array(v), 1, 1, 1); t.needsUpdate = true; return t; };
const blank = () => { const t = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat); t.needsUpdate = true; return t as THREE.Texture; };

export const shared = {
  uSky: { value: blank() }, uLampMap: { value: blank() }, uSkyRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  uSkyCube: { value: null as THREE.CubeTexture | null },
  /** Photographed surfaces; uPhoto is 1 once they are loaded. */
  uTexC: { value: blankArray([128, 128, 128, 255]) }, uTexN: { value: blankArray([128, 128, 255, 255]) }, uPhoto: { value: 0 },
  /** Film light: the sky is a lamp with its own shadows, so the flat sky fill gives way to light bounced off the street. */
  uFilm: { value: 0 }, uBounce: { value: new THREE.Color() },
  uTime: { value: 0 },
  /** Downwind direction (x, z) and speed at 10 m. */
  uWind: { value: new THREE.Vector3(1, 0, 4) },
  uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKey: { value: new THREE.Color() },
  uLamps: { value: 0 }, uLit: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uHaze: { value: 0.00003 }, uFar: { value: new THREE.Vector2(6000, 14500) },
  /** The bike's front light: where it is and where it points. */
  uBeam: { value: new THREE.Vector4(0, 0, 1, 0) }, uBeamOn: { value: 0 },
  uSurf: { value: SURFACES.map(() => new THREE.Color()) },
  /** 1 / (how far the eye has opened up in a dark street): keeps overlay colours fixed. */
  uUnadapt: { value: 1 },
  uCasing: { value: new THREE.Color() }, uCase: { value: 1 }, uArrowA: { value: 1 }, /** How much colour the street-level city keeps. */ uCalm: { value: 1 },
  uBands: { value: Array.from({ length: 6 }, () => new THREE.Color()) },
};

/** Albedo as measured on such surfaces, not as they look in a drawing: asphalt is dark, few things are white. */
const SURFACE: Record<(typeof SURFACES)[number], string> = {
  asphalt: '#535352', track: '#5a5a59', walk: '#8d8a84', cobble: '#7e7a73', ground: '#85807a', grass: '#59663a', gravel: '#9a8c74',
  pier: '#7d6a56', sand: '#b5a585', pitch: '#4d6b48', kerb: '#8b8882', quay: '#77736c', rail: '#23282b', paint: '#d6d6d2',
};
/** Grass and leaves follow the calendar. */
export function applySeason(month: number) {
  SURFACES.forEach((s, i) => shared.uSurf.value[i].set(SURFACE[s]));
  const winter = month <= 1 || month >= 10;
  if (winter) { shared.uSurf.value[5].set('#5c5f3c'); shared.uSurf.value[9].set('#56653f'); }
}
applySeason(0);

export const NOISE_GLSL = /* glsl */`
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fb3(vec2 p) { return vn(p) * 0.5 + vn(p * 2.07 + 3.1) * 0.3 + vn(p * 4.3 + 7.7) * 0.2; }`;

const COMMON_FRAG = /* glsl */`
varying vec3 vWPos; varying vec3 vWNor;
uniform float uCalm;
uniform sampler2D uSky, uLampMap; uniform vec4 uSkyRect, uBeam; uniform samplerCube uSkyCube; uniform vec3 uKeyDir, uKey, uWind; uniform vec2 uFar; uniform float uTime, uHaze, uLamps, uWet, uSnow, uBeamOn;
uniform mediump sampler2DArray uTexC, uTexN; uniform float uPhoto, uFilm; uniform vec3 uBounce;
const float SPAN[12] = float[](${PHOTOS.map((q) => q[1].toFixed(2)).join(', ')});
float gSky = 1.0; vec3 gLamp = vec3(0.0); vec3 gBump = vec3(0.0); float gRough = -1.0; vec3 gEmit = vec3(0.0); float gSpec = 1.0;
${NOISE_GLSL}
vec2 skyUv(vec2 xz) { return (xz - uSkyRect.xy) / uSkyRect.zw; }
float inMap(vec2 u) { vec2 e = smoothstep(vec2(0.0), vec2(0.01), u) * smoothstep(vec2(0.0), vec2(0.01), 1.0 - u); return e.x * e.y; }
float skySeen(vec2 xz) { vec2 u = skyUv(xz); return mix(0.8, texture2D(uSky, u).r, inMap(u)); }
/** A photographed surface as (variation around its average, tilt). Two offset copies mixed by a slow noise hide the repeat. */
void photo(int l, vec2 m, bool mixTwo, out vec3 k, out vec2 tilt) {
  vec2 q = m / SPAN[l]; float fl = float(l); vec3 avg = max(textureLod(uTexC, vec3(q, fl), 10.0).rgb, 0.004); vec3 a = texture(uTexC, vec3(q, fl)).rgb; vec2 n = texture(uTexN, vec3(q, fl)).xy;
  if (mixTwo) { vec2 r = vec2(q.y, -q.x) * 0.83 + 0.37; float w = smoothstep(0.35, 0.65, vn(m * 0.31)); a = mix(a, texture(uTexC, vec3(r, fl)).rgb, w); vec2 n2 = texture(uTexN, vec3(r, fl)).xy; n = mix(n, vec2(1.0 - n2.y, n2.x), w); }
  k = mix(vec3(1.0), a / avg, uPhoto); tilt = (n * 2.0 - 1.0) * uPhoto;
}
/** Lamplight reaching a spot: straight down on the street, weaker up the walls beside it. */
vec3 lampAt(vec2 xz, float y, float facing) { if (uLamps <= 0.0) return vec3(0.0); vec2 u = skyUv(xz); float e = texture2D(uLampMap, u).r * 1.4 * inMap(u); e *= mix(1.0, 0.5 * exp(-max(0.0, y - 5.0) * 0.23), facing); return vec3(1.0, 0.85, 0.67) * e * uLamps * 0.2; }
/** The same beside a street, where lamps on wires and shop windows fill what the lamp map does not know. */
vec3 streetLamp(vec2 xz, float y, float facing) { return max(lampAt(xz, y, facing), vec3(1.0, 0.85, 0.67) * uLamps * 0.042 * mix(1.0, 0.9 * exp(-max(0.0, y - 3.0) * 0.20), facing)); }
vec3 beamAt(vec3 p, vec3 n) { if (uBeamOn <= 0.0) return vec3(0.0); vec2 d = p.xz - uBeam.xy; float a = dot(d, uBeam.zw), s = dot(d, vec2(-uBeam.w, uBeam.z)); if (a < 0.4) return vec3(0.0); float w = 0.24 * a + 0.25; return vec3(0.95, 0.98, 1.0) * uBeamOn * 0.16 * exp(-s * s / (w * w)) * smoothstep(0.6, 3.0, a) * exp(-a * 0.16) * (0.3 + 0.7 * n.y) * smoothstep(2.2, 0.2, p.y); }`;

/** Air between the eye and the thing takes the colour of the sky behind it. */
export const HAZE_FRAG = /* glsl */`{ gl_FragColor.rgb = clamp(gl_FragColor.rgb, vec3(0.0), vec3(40.0)); vec3 hv = vWPos - cameraPosition; float hd = length(hv); hv /= hd;
  float hf = max(1.0 - exp(-hd * uHaze), smoothstep(uFar.x, uFar.y, hd)); vec3 hc = textureLod(uSkyCube, vec3(hv.x, 0.035, hv.z), 2.5).rgb; gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(vec3(dot(hc, vec3(0.3, 0.55, 0.15))), hc, uCalm), hf); }`;

export interface Patch { vertPars?: string; vert?: string; fragPars?: string; color?: string }

export function patch(m: THREE.MeshStandardMaterial, p: Patch, key: string) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos; varying vec3 vWNor;\n${p.vertPars ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${p.vert ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp = vec4(transformed, 1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
        #endif
        vWPos = (modelMatrix * wp).xyz; vWNor = normalize(mat3(modelMatrix) * wn);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON_FRAG}\n${p.fragPars ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${p.color ?? ''}\n${key.startsWith('model') ? '' : 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, uCalm);'}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (gRough >= 0.0) roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(gBump, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEmit + diffuseColor.rgb * (gLamp + beamAt(vWPos, vWNor)) * 0.3183;')
      // The sky-view shading belongs to skylight only; the sun has its own shadows.
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gSky;
        if (uFilm > 0.0) { float down = 0.5 - 0.5 * vWNor.y; reflectedLight.indirectDiffuse = diffuseColor.rgb * uBounce * (0.30 + 0.70 * down) * mix(1.0, 0.45, smoothstep(0.0, 20.0, vWPos.y)) * (0.35 + 0.65 * gSky); }
        reflectedLight.indirectSpecular *= gSpec * mix(gSky, 1.0, 0.15);`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${HAZE_FRAG}`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

export function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  return patch(m, {
    vertPars: 'attribute vec4 aCol; flat varying int vSurf;', vert: 'vSurf = int(aCol.r + 0.5);',
    fragPars: `flat varying int vSurf; uniform vec3 uSurf[${SURFACES.length}];`,
    color: /* glsl */`
      vec3 g = uSurf[vSurf]; vec2 p = vWPos.xz; float dist = distance(vWPos, cameraPosition), px = max(fwidth(p.x), fwidth(p.y));
      float big = fb3(p * 0.09), mid = fb3(p * 0.9 + 4.0), fine = 1.0 - smoothstep(0.004, 0.03, px), med = 1.0 - smoothstep(0.03, 0.16, px);
      gRough = 0.93; float hold = 0.0; vec3 k; vec2 tl = vec2(0.0); // hold: how much water stays on it
      if (vSurf <= 1) { // asphalt, with old repairs and the wheel tracks rubbed pale
        photo(vSurf, p, true, k, tl); g *= mix(vec3(1.0), k, 0.85) * (0.84 + 0.32 * big); vec2 r = p * 0.075 + vn(p * 0.05) * 0.8; if (h21(floor(r) + 2.0) > 0.86) g *= 0.86;
        float cr = abs(fb3(p * 0.42 + 9.0) - 0.5); g *= 1.0 - 0.28 * smoothstep(0.012, 0.0, cr) * med * smoothstep(0.5, 0.75, vn(p * 0.06 + 3.0)); tl *= 0.8; hold = 1.0; gRough = 0.86;
      } else if (vSurf == 2 || vSurf == 4) { photo(2, p, false, k, tl); g *= mix(vec3(1.0), k, 0.95) * (0.84 + 0.30 * big); g *= 1.0 - 0.20 * smoothstep(0.58, 0.8, fb3(p * 0.35 + 20.0)); hold = 0.7; gRough = 0.82; }
      else if (vSurf == 3) { photo(3, p, true, k, tl); g *= k * (0.88 + 0.24 * big); hold = 0.8; gRough = 0.78; }
      else if (vSurf == 5 || vSurf == 9) { photo(4, p, true, k, tl); float t = fb3(p * 0.05 + 30.0); g *= mix(vec3(1.0), k, 0.7) * (0.70 + 0.55 * t); g = mix(g, g * vec3(1.25, 1.08, 0.72), smoothstep(0.45, 0.75, fb3(p * 0.22 + 11.0)) * 0.6); gRough = 1.0; }
      else if (vSurf == 10) { photo(2, p * 0.6, true, k, tl); g *= mix(vec3(1.0), k, 0.6) * (0.86 + 0.28 * vn(p * 2.1)); tl *= 0.4; hold = 0.5; }
      else if (vSurf == 11) { photo(3, vec2(p.x + p.y, vWPos.y) * 0.4, false, k, tl); tl *= 0.0; g *= k * (0.7 + 0.45 * vn(vec2(p.x + p.y, vWPos.y * 2.4) * 1.1)); g = mix(g * vec3(0.42, 0.47, 0.38), g, smoothstep(-1.5, -0.7, vWPos.y + vn(p) * 0.3)); }
      else if (vSurf == 13) { photo(0, p, true, k, tl); g *= mix(vec3(1.0), k, 0.6) * (0.62 + 0.45 * mid) * (0.72 + 0.4 * big); tl *= 0.5; }
      else { photo(5, p, true, k, tl); g *= mix(vec3(1.0), k, 0.8) * (0.85 + 0.3 * mid); }
      gBump = vec3(tl.x, 0.0, -tl.y);
      float top = step(0.5, vWNor.y);
      if (uWet > 0.0) { // darker, and shiny where water lies
        float pool = smoothstep(0.66 - uWet * 0.20, 0.78, fb3(p * 0.28 + 40.0)) * hold * smoothstep(0.55, 1.0, uWet);
        g *= mix(1.0, 0.62, uWet * max(hold, 0.3)); gRough = mix(gRough, mix(0.42, 0.07, pool), uWet * max(hold, 0.12) * top); gBump *= 1.0 - max(pool, uWet * 0.45);
      }
      if (uSnow > 0.0) { float s = smoothstep(0.75 - uSnow * 0.75, 1.0 - uSnow * 0.5, fb3(p * 0.6) + (vSurf == 1 ? -0.34 : vSurf == 0 ? -0.22 : 0.18)) * top;
        // Loose snow snakes along the road with the wind.
        vec2 wq = vec2(dot(p, uWind.xy), dot(p, vec2(-uWind.y, uWind.x))); float sp = uWind.z, dr = fb3(vec2(wq.x * 0.24 - uTime * sp * 0.16, wq.y * 1.9 + 0.8 * sin(wq.x * 0.21 - uTime * sp * 0.05))) * (0.82 + 0.36 * vn(vec2(wq.x * 2.2 - uTime * sp * 1.4, wq.y * 11.0))), veil = smoothstep(0.50, 0.74, dr) * smoothstep(5.0, 13.0, sp) * top * uSnow; s = max(s * (0.86 + 0.28 * vn(p * 9.0)), veil * 0.62); s = min(s, 1.0); if (vSurf <= 1) s = mix(s, 0.42, smoothstep(0.12, 0.7, max(fwidth(p.x), fwidth(p.y))));
        g = mix(g, vec3(0.80, 0.83, 0.87), s * 0.93); gRough = mix(gRough, 0.95, s); }
      diffuseColor.rgb = g; float sky = skySeen(p); gSky = pow(sky, 1.15); gSpec = smoothstep(0.1, 0.8, sky);
      gLamp = streetLamp(p, vWPos.y, 0.0);`,
  }, 'ride-ground');
}

export function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0 });
  return patch(m, {
    vertPars: 'attribute vec4 aCol; attribute vec2 aBay; varying vec3 vCol; varying vec2 vBay; flat varying int vStyle;', vert: 'vCol = aCol.rgb / 255.0; vStyle = int(aCol.a + 0.5); vBay = aBay;',
    fragPars: 'varying vec3 vCol; varying vec2 vBay; flat varying int vStyle; uniform float uLit;',
    color: /* glsl */`
      vec3 b = pow(vCol, vec3(2.2)) * 0.80; b = mix(vec3(dot(b, vec3(0.3, 0.55, 0.15))) * vec3(1.05, 1.0, 0.93), b, 0.58); if (vStyle == 3) b = mix(b, vec3(0.36, 0.345, 0.32), 0.68); // paint that has stood in the weather
      vec2 along = vec2(-vWNor.z, vWNor.x); float la = max(length(along), 1e-4); along /= la;
      float u = dot(vWPos.xz, along), y = vWPos.y, px = max(fwidth(u), fwidth(y)); vec2 wp = vec2(u, y);
      float fine = 1.0 - smoothstep(0.008, 0.045, px), med = 1.0 - smoothstep(0.05, 0.3, px); gRough = 0.9;
      if (vStyle == 9) { // a window: painted timber, old glass, a room behind
        vec2 q = vBay, hw = vCol.rg * 2.55; float kb = floor(vCol.b * 255.0 + 0.5), kind = mod(kb, 4.0), id = floor(kb / 4.0) / 63.0; vec2 a = abs(q); float s = px * 0.7 + 0.002, r1 = h21(vec2(kb, 3.0) + floor(vWPos.xz * 0.07)), r2 = h21(vec2(kb, 8.0) + floor(vWPos.xz * 0.05) + floor(y / 2.9));
        float fr = kind == 1.0 ? 0.07 : 0.065, bar = 0.026; vec2 in2 = hw - fr; float glass = smoothstep(in2.x + s, in2.x - s, a.x) * smoothstep(in2.y + s, in2.y - s, a.y), rail = hw.y * 0.36;
        if (kind == 0.0) { glass *= smoothstep(bar - s, bar + s, a.x) * smoothstep(bar + 0.012 - s, bar + 0.012 + s, abs(q.y - rail)); if (id > 0.45) glass *= smoothstep(0.011 - s, 0.011 + s, abs(q.y - (rail - hw.y) * 0.5)); }
        if (kind == 1.0) glass *= smoothstep(bar - s, bar + s, abs(q.y - hw.y * 0.52)) * smoothstep(bar - s, bar + s, abs(a.x - hw.x * 0.34));
        if (kind == 2.0) glass *= step(0.35 * hw.y, q.y) * smoothstep(bar - s, bar + s, a.x);
        vec3 paint = kind == 1.0 ? vec3(0.035, 0.05, 0.047) : kind == 2.0 ? mix(vec3(0.03, 0.075, 0.06), vec3(0.13, 0.03, 0.028), step(0.55, id)) : kind == 3.0 ? vec3(0.05) : id > 0.3 ? vec3(0.66, 0.65, 0.61) : id > 0.15 ? vec3(0.05, 0.10, 0.085) : vec3(0.22, 0.25, 0.27);
        vec3 V = normalize(vWPos - cameraPosition), N = normalize(vWNor + (vec3(along.x, 0.0, along.y) * (r1 - 0.5) + vec3(0.0, r2 - 0.5, 0.0)) * 0.03 + (vec3(along.x, 0.0, along.y) * (vn(wp * 1.7 + kb) - 0.5) + vec3(0.0, vn(wp * 1.9 - kb) - 0.5, 0.0)) * 0.012), Rf = reflect(V, N);
        float ndv = clamp(-dot(V, N), 0.0, 1.0), F = mix(0.05 + 0.95 * pow(1.0 - ndv, 5.0), 1.0, 0.10), seen = skySeen(vWPos.xz + vWNor.xz * 5.0), roofline = mix(0.85, 0.02, seen) - y * 0.022;
        float clearS = smoothstep(roofline - 0.05, roofline + 0.10, Rf.y); vec3 across = textureLod(uSkyCube, vec3(-Rf.x, 0.3, -Rf.z), 5.0).rgb * vec3(0.165, 0.16, 0.155) + uBounce * uFilm * 0.05; vec3 refl = mix(across, textureLod(uSkyCube, vec3(Rf.x, abs(Rf.y), Rf.z), 0.5).rgb, clearS);
        // The room: its back wall and ceiling seen through the pane, curtains at the sides.
        vec3 I = vec3(dot(V, vec3(along.x, 0.0, along.y)), V.y, max(-dot(V, vWNor), 0.12)); float D = 3.2, dz = D / I.z, dy = I.y > 0.0 ? (hw.y + 0.35 - q.y) / I.y : I.y < -0.001 ? (-hw.y - 0.8 - q.y) / I.y : 1e3; vec3 room = dy < dz ? (I.y > 0.0 ? vec3(0.20) : vec3(0.075, 0.055, 0.04)) * exp(-dy * 0.5) : mix(vec3(0.075, 0.075, 0.072), vec3(0.045, 0.05, 0.052), r1) * 0.36;
        float cur = smoothstep(0.42, 0.5, a.x / hw.x + (r2 - 0.5) * 0.5 + 0.03 * sin(q.x * 60.0)) * step(0.45, r1) * (kind == 1.0 ? 0.0 : 1.0); room = mix(room, vec3(0.34, 0.33, 0.30) * (0.8 + 0.2 * sin(q.x * 55.0)), cur * 0.8); if (kind == 1.0) room = mix(room, vec3(0.16, 0.12, 0.08), 0.35 * step(q.y, -hw.y * 0.35));
        float litw = step(1.0 - uLit * 0.62, r2); vec3 lamp = mix(vec3(1.0, 0.66, 0.36), vec3(1.0, 0.80, 0.56), r1) * litw * (0.006 + 0.014 * r1) * (0.55 + 0.45 * smoothstep(-hw.y, hw.y, q.y)) * mix(1.0, 0.5, cur);
        float g = glass; b = mix(paint, room * (1.0 - F), g); gEmit = (refl * F + lamp) * g; gRough = mix(0.45, 0.10, g); gSpec = 1.0 - g; gSky = pow(skySeen(vWPos.xz + vWNor.xz * 1.8), 0.9) * 0.9; gSky = mix(gSky, 1.0, smoothstep(0.0, 22.0, y)); gLamp = streetLamp(vWPos.xz + vWNor.xz * 2.5, y, 1.0);
      } else if (vStyle >= 10) { // dressed stone, painted timber, zinc
        b = pow(vCol, vec3(2.2)) * (0.80 + 0.30 * fb3(wp * 1.3)) * (0.9 + 0.2 * vn(vec2(u * 5.0, y * 0.6))); gRough = vStyle == 11 ? 0.42 : 0.8; gSky = mix(pow(skySeen(vWPos.xz + vWNor.xz * 1.8), 0.9), 1.0, smoothstep(0.0, 22.0, y)); gLamp = streetLamp(vWPos.xz + vWNor.xz * 2.5, y, 1.0); b = mix(b, vec3(0.80, 0.83, 0.87), uSnow * smoothstep(0.5, 0.9, vWNor.y));
      } else if (vStyle >= 7) { // roofs
        float slope = smoothstep(0.985, 0.94, vWNor.y), run = y / max(0.25, la); 
        if (slope > 0.5) { // tile or slate, weathered in patches
          vec3 k; vec2 tl; photo(vStyle == 7 ? 10 : 11, vec2(u, run), false, k, tl); b *= mix(vec3(dot(k, vec3(0.33))), k, 0.45) * (0.74 + 0.5 * fb3(vWPos.xz * 0.35 + y * 0.6)); vec3 upS = normalize(cross(vWNor, vec3(along.x, 0.0, along.y))); if (upS.y < 0.0) upS = -upS;
          gBump = (vec3(along.x, 0.0, along.y) * tl.x + upS * tl.y) * 0.9; gRough = vStyle == 7 ? 0.80 : 0.60;
        } else { b *= 0.72 + 0.42 * fb3(vWPos.xz * 0.22) + 0.1 * vn(vWPos.xz * 3.0) * med; }
        gBump *= 1.0 - uSnow; b = mix(b, vec3(0.80, 0.83, 0.87), smoothstep(0.35, 0.8, uSnow + (fb3(vWPos.xz * 0.5) - 0.5) * 0.5) * smoothstep(0.35, 0.75, vWNor.y));
        b *= 1.0 - 0.25 * uWet; gRough = mix(gRough, 0.35, uWet * 0.7);
        gSky = 0.97; gLamp = vec3(0.0);
      } else {
        bool brick = vStyle == 1 || vStyle == 2 || (vStyle == 6 && h21(floor(vCol.rg * 255.0 + 0.5)) > 0.45);
        float mott = fb3(wp * vec2(0.55, 0.35)), streak = vn(vec2(u * 1.7, y * 0.12));
        vec3 k; vec2 tl; int ph = brick ? (vCol.r > vCol.b * 1.55 && vCol.g < vCol.r * 0.62 ? 6 : vCol.g > vCol.r * 0.72 ? 8 : 7) : 9;
        photo(ph, wp, false, k, tl); if (brick) k = mix(vec3(dot(k, vec3(0.33))), k, 0.55); b *= mix(vec3(1.0), k, brick ? 0.9 : 0.7) * (0.80 + 0.36 * mott); gRough = brick ? 0.86 : 0.9;
        gBump = (vec3(along.x, 0.0, along.y) * tl.x + vec3(0.0, tl.y, 0.0)) * (brick ? 0.8 : 0.35); if (!brick) b *= 1.0 - 0.14 * smoothstep(0.55, 0.85, streak);
        float plinth = 1.0 - smoothstep(0.75, 0.75 + px + 0.01, y); if (vStyle != 4) b = mix(b, mix(b * 0.45, vec3(0.13, 0.125, 0.12), 0.6), plinth);
        b *= mix(0.80, 1.0, smoothstep(0.0, 3.2, y + mott)); // splash and grime
        // ---- windows
        float has = step(0.001, vBay.x + vBay.y);
        if (has > 0.0) {
          vec2 fw = fwidth(vBay), cell = floor(vBay); float bayM = fw.x > 0.0 ? clamp(fwidth(u) / max(fw.x, 1e-6), 1.6, 4.2) : 2.6; if (px > 0.25) bayM = 2.6; const float FL = 3.15;
          vec2 q = (fract(vBay) - vec2(0.5, 0.53)) * vec2(bayM, FL); float id = h21(cell + floor(vCol.rb * 255.0 + 0.5) * 0.37 + floor(vWPos.xz * 0.045) * 3.0);
          bool modern = vStyle == 3; bool door = cell.y < 0.5 && h21(cell + 17.0) > 0.86 && vStyle != 6;
          vec2 hw = modern ? vec2(bayM * 0.40, 1.02) : cell.y < 0.5 ? vec2(0.60, 0.98) : vec2(0.56, 0.86); if (door) { hw = vec2(0.62, 1.18); q.y += 0.42; }
          vec2 a = abs(q); float s = px + 0.002, near = 1.0 - smoothstep(0.35, 1.1, max(fw.x, fw.y));
          float open = smoothstep(hw.x + s, hw.x - s, a.x) * smoothstep(hw.y + s, hw.y - s, a.y);
          // surround, sill and the shade they throw
          float sur = smoothstep(hw.x + 0.13 + s, hw.x + 0.13 - s, a.x) * smoothstep(hw.y + 0.13 + s, hw.y + 0.13 - s, a.y) - open; if (!brick && !modern) b = mix(b, b * 1.13 + 0.015, clamp(sur, 0.0, 1.0) * med);
          float sill = smoothstep(hw.x + 0.10 + s, hw.x + 0.10 - s, a.x) * smoothstep(0.045 + s, 0.045 - s, abs(q.y + hw.y + 0.05)); if (!door) { b = mix(b, vec3(0.40, 0.385, 0.36), sill * med * 0.85); b *= 1.0 - 0.32 * smoothstep(hw.x + 0.1, hw.x, a.x) * smoothstep(0.24, 0.0, -(q.y + hw.y + 0.095)) * step(q.y + hw.y + 0.095, 0.0) * med; }
          float fr = modern ? 0.045 : 0.07, bar = modern ? 0.03 : 0.035; vec2 in2 = hw - fr;
          float glass = smoothstep(in2.x + s, in2.x - s, a.x) * smoothstep(in2.y + s, in2.y - s, a.y);
          if (!modern) glass *= smoothstep(bar - s, bar + s, a.x) * smoothstep(bar - s, bar + s, abs(q.y - hw.y * 0.38)); // the Danish cross
          glass = mix(glass, open * 0.74, smoothstep(0.02, 0.09, px));
          vec3 frame = modern ? vec3(0.06, 0.065, 0.07) : id > 0.22 ? vec3(0.62, 0.61, 0.58) : vec3(0.10, 0.17, 0.15); vec3 opening = frame;
          if (door) { opening = mix(vec3(0.05, 0.10, 0.09), vec3(0.16, 0.05, 0.045), step(0.6, id)); glass *= step(0.45, q.y); }
          b = mix(b, opening, open * near); float g = glass * near;
          // The pane sits 12 cm back: its head and one side are in shade.
          float rev = max(smoothstep(0.20, 0.02, hw.y - q.y), smoothstep(0.12, 0.0, hw.x - a.x) * 0.5) * open * near * med; b *= 1.0 - 0.5 * rev;
          vec3 V = normalize(vWPos - cameraPosition), N = normalize(vWNor + (vec3(along.x, 0.0, along.y) * (h21(cell + 1.7) - 0.5) + vec3(0.0, h21(cell + 4.4) - 0.5, 0.0)) * 0.025), Rf = reflect(V, N); float ndv = clamp(-dot(V, N), 0.0, 1.0), F = 0.05 + 0.95 * pow(1.0 - ndv, 5.0); F = mix(F, 1.0, 0.09);
          float seen = skySeen(vWPos.xz + vWNor.xz * 5.0); float roofline = mix(0.85, 0.02, seen) - y * 0.022; float clearS = smoothstep(roofline - 0.05, roofline + 0.12, Rf.y);
          vec3 refl = textureLod(uSkyCube, vec3(Rf.x, abs(Rf.y), Rf.z), 1.0).rgb * mix(0.20, 1.0, clearS);
          float curtain = smoothstep(0.30, 0.36, a.x / hw.x + (h21(cell + 8.0) - 0.5) * 0.5) * step(0.35, h21(cell + 6.0)); vec3 room = mix(vec3(0.018, 0.017, 0.016), vec3(0.13, 0.125, 0.115), curtain * 0.7);
          float litw = step(1.0 - uLit * 0.62, h21(cell * 1.31 + floor(vWPos.xz * 0.045) * 5.0 + floor(vCol.gb * 255.0 + 0.5) * 0.11)); vec3 warm = mix(vec3(1.0, 0.66, 0.36), vec3(1.0, 0.80, 0.56), h21(cell + 2.2));
          vec3 lamp = warm * litw * (0.007 + 0.016 * h21(cell + 12.0)) * mix(1.0, 0.55, curtain) * (0.75 + 0.5 * smoothstep(-hw.y, hw.y, q.y));
          b = mix(b, room * (1.0 - F), g); gEmit = (refl * F + lamp) * g; gRough = mix(gRough, 0.16, g); gBump *= 1.0 - open; gSpec = 1.0 - g;
        }
        float seenW = skySeen(vWPos.xz + vWNor.xz * 1.8), rise = smoothstep(0.0, 22.0, y); gSky = mix(pow(seenW, 0.9) * 0.94, 1.0, rise);
        gLamp = streetLamp(vWPos.xz + vWNor.xz * 2.5, y, 1.0); gRough = mix(gRough, gRough * 0.72, uWet * 0.5); b *= 1.0 - 0.16 * uWet;
      }
      diffuseColor.rgb = b;`,
  }, 'ride-buildings');
}

/** The rest of the city: one box per building. */
export function boxMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  return patch(m, {
    fragPars: 'uniform float uLit;',
    color: /* glsl */`
      float up = step(0.5, vWNor.y); vec2 id = floor(vWPos.xz * 0.05); float k = h21(id);
      vec3 wall = mix(vec3(0.36, 0.30, 0.24), vec3(0.24, 0.13, 0.095), step(0.5, k)) * (0.8 + 0.4 * h21(id + 3.0)); vec2 w = vec2(dot(vWPos.xz, vec2(-vWNor.z, vWNor.x)) / 2.7, vWPos.y / 3.15);
      float win = step(0.28, fract(w.x)) * step(fract(w.x), 0.72) * step(0.25, fract(w.y)) * step(fract(w.y), 0.8), keep = 1.0 - smoothstep(0.2, 0.7, max(fwidth(w.x), fwidth(w.y))); wall *= 1.0 - mix(0.24, win * 0.75, keep) * 0.8;
      diffuseColor.rgb = mix(wall, mix(diffuseColor.rgb * 0.8, vec3(0.80, 0.83, 0.87), smoothstep(0.3, 0.7, uSnow)), up); gSky = mix(0.6 + 0.4 * smoothstep(0.0, 12.0, vWPos.y), 1.0, up);
      gEmit = vec3(1.0, 0.78, 0.52) * (1.0 - up) * mix(0.24, win, keep) * mix(uLit, step(1.0 - uLit, h21(floor(w) + id)), keep) * 0.035;`,
  }, 'ride-boxes');
}

/** City-wide land, roads and green under and beyond the detail tiles. */
export function farMaterial(color: THREE.Color, mask: { value: THREE.Texture | null }, rect: { value: THREE.Vector4 }, road: boolean) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, color, side: THREE.DoubleSide });
  patch(m, {
    fragPars: 'uniform sampler2D uMask; uniform vec4 uMaskRect;',
    color: `vec2 mu = (vWPos.xz - uMaskRect.xy) / uMaskRect.zw; if (all(greaterThan(mu, vec2(0.0))) && all(lessThan(mu, vec2(1.0))) && texture2D(uMask, mu).r > 0.5) discard;
      diffuseColor.rgb *= 0.78 + 0.44 * fb3(vWPos.xz * 0.012); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.81, 0.85), smoothstep(0.3, 0.9, uSnow) * ${road ? '0.4' : '0.9'}); gSky = 0.85;
      ${road ? 'gLamp = vec3(1.0, 0.80, 0.56) * uLamps * 0.055 * (0.4 + 0.6 * vn(vWPos.xz * 0.05));' : ''}`,
  }, `ride-far-${road}`);
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { inner.call(m, s, r); s.uniforms.uMask = mask; s.uniforms.uMaskRect = rect; };
  return m;
}

/** Wood and twigs: lean and move with today's wind. `cards` adds the alpha-tested crown. */
export function treeMaterial(map: THREE.Texture | null, far = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, map, side: map ? THREE.DoubleSide : THREE.FrontSide, alphaTest: map ? 0.28 : 0, alphaToCoverage: !!map, vertexColors: true });
  return patch(m, {
    vertPars: 'uniform vec3 uWind; uniform float uTime;',
    vert: /* glsl */`
      #ifdef USE_INSTANCING
        vec3 root = vec3(instanceMatrix[3]); float up = smoothstep(0.12, 1.0, position.y), sp = uWind.z;
        float gust = sin(uTime * (0.8 + sp * 0.08) - dot(root.xz, uWind.xy) * 0.08) * 0.5 + 0.5;
        vec2 local = vec2(dot(uWind.xy, normalize(instanceMatrix[0].xz)), dot(uWind.xy, normalize(instanceMatrix[2].xz)));
        transformed.xz += local * up * up * sp * (0.0018 + 0.0032 * gust);
        transformed.xz += vec2(sin(uTime * 2.7 + position.x * 21.0 + root.x), cos(uTime * 2.3 + position.z * 19.0 + root.z)) * 0.0011 * sp * up * length(position.xz) * 3.0;
      #endif`,
    color: `float ts = skySeen(vWPos.xz); gSky = mix(0.62, 1.0, smoothstep(1.0, 11.0, vWPos.y)) * mix(0.6, 1.0, ts); gLamp = lampAt(vWPos.xz, vWPos.y, 0.8) * 1.6; gRough = ${map ? '0.82' : '0.95'}; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.83, 0.87), uSnow * 0.45);
      ${map ? '{ vec3 V = normalize(vWPos - cameraPosition); float thru = 0.10 + 0.55 * pow(max(dot(V, uKeyDir) * 0.5 + 0.5, 0.0), 4.0); gEmit = diffuseColor.rgb * vec3(1.15, 1.25, 0.45) * uKey * thru * 0.16 * smoothstep(1.0, 9.0, vWPos.y) * mix(0.5, 1.0, ts); }' : ''}`,
  }, `ride-tree-${!!map}-${far}`);
}

/** Anything ordinary in the street (the bike): lit by the same lamps, sky and haze as the rest. */
export function plain(m: THREE.MeshStandardMaterial, tag = '') { return patch(m, { color: 'gSky = mix(0.55, 1.0, skySeen(vWPos.xz)); gLamp = lampAt(vWPos.xz, vWPos.y, 0.35);' }, `ride-plain-${m.side}-${tag}`); }

export function waterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: 'varying vec3 vWPos; varying vec3 vWNor; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWPos = w.xyz; vWNor = vec3(0.0, 1.0, 0.0); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */`${COMMON_FRAG}
      // Ripples run downwind and grow with the wind. Far away they become roughness, not noise.
      vec2 slope(vec2 p, float f, float sp) { vec2 w = uWind.xy, q = vec2(dot(p, w) * 1.5, dot(p, vec2(-w.y, w.x)) * 0.75) * f - vec2(uTime * sp, 0.0); float e = 0.3, a = fb3(q), b = fb3(q + vec2(e, 0.0)), c = fb3(q + vec2(0.0, e)); vec2 g = vec2(b - a, c - a) / e; return g.x * w + g.y * vec2(-w.y, w.x); }
      void main() {
        vec3 v = vWPos - cameraPosition; float d = length(v); v /= d; float px = max(fwidth(vWPos.x), fwidth(vWPos.z)), amp = clamp(uWind.z / 8.0, 0.10, 1.4);
        vec2 s = slope(vWPos.xz, 0.12, 0.35) * 0.05 * (1.0 - smoothstep(1.5, 6.0, px)) + slope(vWPos.xz, 0.5, 0.9) * 0.10 * (1.0 - smoothstep(0.4, 1.6, px)) + slope(vWPos.xz, 2.1, 2.0) * 0.11 * (1.0 - smoothstep(0.08, 0.4, px)) + slope(vWPos.xz, 7.0, 4.0) * 0.05 * (1.0 - smoothstep(0.02, 0.12, px));
        vec3 n = normalize(vec3(-s.x * amp, 1.0, -s.y * amp)); float ndv = max(dot(-v, n), 0.02), F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0) / (1.0 + amp * 1.4);
        vec3 r = reflect(v, n); r.y = abs(r.y) + 0.02 * amp; float lod = 1.0 + amp * 1.6; vec3 sky = textureLod(uSkyCube, r, lod).rgb;
        vec3 down = textureLod(uSkyCube, vec3(0.0, 1.0, 0.0), 6.0).rgb; vec3 body = (down + uKey * max(uKeyDir.y, 0.0) * 0.25) * vec3(0.010, 0.026, 0.030) * (0.85 + 0.3 * vn(vWPos.xz * 0.004));
        float a = 0.0009 + 0.005 * amp + px * 0.0006; vec3 h = normalize(uKeyDir - v); float nh = max(dot(n, h), 0.0), k = (1.0 - nh * nh) / (nh * nh * a * 6.0); vec3 glint = uKey * exp(-k) / (3.14159 * a * 24.0) * F * smoothstep(0.0, 0.05, uKeyDir.y) * 0.5;
        // Lamps on the quay stand in the water as long broken lines.
        vec2 lu = skyUv(vWPos.xz - v.xz / max(-v.y, 0.03) * -0.0 + v.xz * 6.0 + s * 9.0); vec3 lamps = vec3(1.0, 0.8, 0.56) * texture2D(uLampMap, lu).r * inMap(lu) * uLamps * 0.010;
        gl_FragColor = vec4(mix(body, sky, F) + min(glint, vec3(12.0)) + lamps, 1.0);
        ${HAZE_FRAG}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Wind arrows: flat, always at their fixed place; the brightness wave runs downwind. The glyph is
 * the map's own (public/arrow.svg), drawn as a distance field so its edge is clean at any size, with
 * a thin casing that keeps it legible on roofs, grass and asphalt alike.
 */
const BOLD = /* glsl */`
        float d = min(min(seg(p, vec2(0.0, 0.5), vec2(0.235, 0.17)), seg(p, vec2(0.235, 0.17), vec2(0.066, 0.17))), min(seg(p, vec2(0.066, 0.17), vec2(0.066, -0.5)), seg(p, vec2(0.066, -0.5), vec2(0.0, -0.5))));
        bool head = p.y > 0.17 && p.y < 0.5 && p.x < 0.235 * (0.5 - p.y) / 0.33, stem = p.y <= 0.17 && p.y > -0.5 && p.x < 0.066; if (head || stem) d = -d;
        float w = fwidth(d) * 0.75 + 1e-5, body = smoothstep(w, -w, d), edge = uCase * smoothstep(0.022 + w, 0.022 - w, d) * 0.6, tail = smoothstep(-0.52, -0.12, p.y);
`;
/** Like the arrows of a weather chart: a hairline with an open head, never thinner than a pixel and a half. */
const FINE = /* glsl */`
        float px = fwidth(vP.y), half_ = max(0.021, px * 0.75), d = min(seg(p, vec2(0.0, 0.46), vec2(0.0, -0.5)), seg(p, vec2(0.0, 0.46), vec2(0.15, 0.25))) - half_;
        float w = px * 0.6 + 1e-5, body = smoothstep(w, -w, d), edge = uCase * smoothstep(px * 1.4 + w, px * 1.4 - w, d) * 0.5, tail = smoothstep(-0.52, -0.05, p.y);
`;
export function arrowMaterial(uniforms: Record<string, THREE.IUniform>, fine = false) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...uniforms }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec3 aAt; attribute vec3 aLook; uniform float uSize, uLift, uCycle; uniform vec3 uFade; uniform vec4 uAlong; uniform vec2 uBand; uniform vec3 uBands[6]; varying vec3 vC; varying float vA; varying vec2 vP;
      void main() { float c = cos(aAt.z), s = sin(aAt.z); vec2 p = position.xz * uSize, q = vec2(p.x * c - p.y * s, p.x * s + p.y * c); vec3 w = vec3(aAt.x + q.x, uLift, aAt.y + q.y);
        vC = uBands[int(aLook.x + 0.5)]; float wave = sin(6.2831853 * (aLook.z - uCycle)), d = distance(aAt.xy, cameraPosition.xz);
        vA = (0.55 + 0.45 * aLook.y) * ${fine ? '(0.5 + 0.1 * aLook.x) *' : ''} (0.84 + 0.16 * wave) * smoothstep(uFade.y, uFade.x, d) * uFade.z * smoothstep(4.0, 11.0, d); vec2 e = uAlong.zw - uAlong.xy, g = aAt.xy - uAlong.xy; vA *= smoothstep(uBand.y, uBand.x, length(g - e * clamp(dot(g, e) / max(dot(e, e), 1.0), 0.0, 1.0))); vC *= 1.0 + 0.16 * wave; vP = vec2(position.x, -position.z); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: /* glsl */`varying vec3 vC; varying float vA; varying vec2 vP; uniform vec3 uCasing; uniform float uCase, uUnadapt, uArrowA;
      float seg(vec2 p, vec2 a, vec2 b) { vec2 e = b - a, w = p - a; return length(w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0)); }
      void main() {
        vec2 p = vec2(abs(vP.x), vP.y); // symmetric about its axis
${fine ? FINE : BOLD}
        float a = max(body, edge) * vA * tail * uArrowA; if (a < 0.01) discard; gl_FragColor = vec4(mix(uCasing, vC, body) * uUnadapt, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Street lamps: a bulb close by, a point of light across the city. */
export function lampMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uLamps, uHaze; varying float vB; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); float d = -v.z, s = 620.0 / d; gl_PointSize = clamp(s, 2.2, 26.0); vB = uLamps * min(1.0, 0.25 + s / 2.2 * 0.5) * exp(-d * uHaze * 0.6); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying float vB; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, a = exp(-r * r * 9.0) + 0.16 * exp(-r * 2.6); a *= smoothstep(1.0, 0.7, r); gl_FragColor = vec4(vec3(1.0, 0.80, 0.56) * vB * 0.42, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}

export { WATER_Y };
