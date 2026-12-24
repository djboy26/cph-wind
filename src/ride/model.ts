// src/ride/model.ts
// Draws the light city model (modelMesh.ts): every building with its measured height, one ground sheet,
// trees where they stand, and the rest of the region behind them. Ground and roofs wear the aerial photo
// (its own sun and shade taken out by scripts/geo/photo.py), sharp close up through aerial.ts. The
// street-level tiles of the film cut themselves a hole in it where they are shown.

import * as THREE from 'three';
import { dataUrl } from '../data/base';
import { AERIAL, Aerial } from './aerial';
import { patch, shared } from './materials';
import { ROOF, UNIT, type Boxes, type ModelMeta, type PieceMesh, type Trees } from './modelMesh';
import type { ModelOut } from './modelWorker';
import type { Season, TreeKit } from './trees';

const blank = (v: number[]) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t as THREE.Texture; };

/** Where street-level tiles are shown the model leaves a hole. */
const hole = {
  /** Which of the resting picture's passes is being drawn, 0 while moving: thin twigs are then drawn in dots that average out. */
  uPass: { value: 0 },
  /** How much of a wall's own colour is kept, 0..1. */
  uVivid: { value: 0.44 },
  /** The photo's brightness as the colour of a surface, and how much of its colour is kept. */
  uPrint: { value: new THREE.Vector2(0.94, 1.14) },
  /** Streets of the region, for their light after dark. */
  uWideRoad: { value: blank([0, 0, 0, 255]) },
  ...({} as Record<string, { value: unknown }>),
  uMask: { value: null as THREE.DataTexture | null }, uGrid: { value: new THREE.Vector4(0, 0, 1, 1) },
  uGround: { value: blank([120, 118, 112, 255]) }, uLand: { value: blank([255, 255, 255, 255]) }, uNear: { value: new THREE.Vector4(0, 0, 1, 1) },
  uWide: { value: blank([120, 118, 112, 255]) }, uWideLand: { value: blank([255, 255, 255, 255]) }, uWideR: { value: new THREE.Vector4(0, 0, 1, 1) },
};
const withHole = <M extends THREE.Material>(m: M): M => { const inner = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { inner.call(m, s, r); Object.assign(s.uniforms, hole); }; return m; };
/** Low winter light and city air leave little colour: tile is brown grey before it is red, a lawn is grey green. */
const CALM = 'uniform float uVivid; vec3 calm(vec3 c, float k) { float l = dot(c, vec3(0.3, 0.55, 0.15)); return mix(vec3(l), c, k); }';

/** The photo at a place on the ground, as deep as the camera can see into it. */
const PHOTO = `uniform sampler2D uGround, uWide; uniform vec4 uNear, uWideR; uniform vec2 uPrint; ${CALM} ${AERIAL}
  vec3 fromAbove(vec2 p) { vec2 un = (p - uNear.xy) / uNear.zw, uw = (p - uWideR.xy) / uWideR.zw; float k = inMap(un); vec3 c = mix(texture2D(uWide, uw).rgb, texture2D(uGround, un).rgb, k); if (k > 0.99) c = aerial(p, c); return calm(c, uPrint.y) * uPrint.x; }`;

const TAG_VERT = 'if (texelFetch(uMask, ivec2(aTag.xy + 0.5), 0).r > 0.5) transformed = vec3(0.0);';

/** Snow lies on what looks up, thinner where wheels go. */
const SNOW = 'vec3(0.80, 0.83, 0.87)';

const WALL = /* glsl */`
  vec2 along = vec2(-vWNor.z, vWNor.x); float u = dot(vWPos.xz, along), y = vWPos.y;`;

/**
 * Fronts the way Copenhagen builds them: whole storeys between a plinth and a cornice, windows spread
 * evenly over each wall in white frames, shops at the street, and long blocks made of several houses.
 * Steep roofs do not wear the photo, which from straight above has seen only their edge: they get its
 * colour, courses of tile or slate, and dormers. Everything fades to its own average before it can shimmer.
 */
const FRONT = /* glsl */`
  float cover(float inside, float px) { return clamp(inside / px + 0.5, 0.0, 1.0); }
  float pane(vec2 q, vec2 half2, vec2 px) { return cover(half2.x - abs(q.x), px.x) * cover(half2.y - abs(q.y), px.y); }`;

function buildings() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0 });
  return withHole(patch(m, {
    vertPars: 'attribute vec4 aCol, aTag; attribute float aU, aLen; uniform sampler2D uMask; varying vec3 vCol; flat varying float vId, vLen; varying float vEave, vU; flat varying int vStyle;',
    vert: `vCol = aCol.rgb / 255.0; vStyle = int(aCol.a + 0.5); vId = aTag.z; vEave = aTag.w * 0.25; vU = aU / 16.0; vLen = aLen; ${TAG_VERT}`,
    fragPars: `varying vec3 vCol; flat varying float vId, vLen; varying float vEave, vU; flat varying int vStyle; uniform float uLit; ${PHOTO} ${FRONT}`,
    color: /* glsl */`
      vec3 b = pow(vCol, vec3(2.2)); gRough = 0.9; float y = vWPos.y;
      if (vStyle == ${ROOF}) {
        b = fromAbove(vWPos.xz); float steep = 1.0 - smoothstep(0.60, 0.66, vWNor.y);
        float sy = (y - vEave) / max(0.4, sqrt(max(0.0, 1.0 - vWNor.y * vWNor.y))); vec2 pr = vec2(fwidth(vU), fwidth(sy));
        if (steep > 0.0) {
          vec2 q = vWPos.xz - normalize(vWNor.xz + 1e-5) * 1.3; vec3 t = calm(textureLod(uGround, (q - uNear.xy) / uNear.zw, 0.0).rgb, uPrint.y) * uPrint.x;
          t *= (0.88 + 0.24 * vn(vec2(vU * 0.8, sy * 0.7))) * (1.0 - 0.20 * smoothstep(0.62, 1.0, fract(sy / 0.36)) * (1.0 - smoothstep(0.25, 0.8, pr.y / 0.36)));
          float rise = floor(vLen / 16.0), L = mod(vLen, 16.0) * 2.0; L = L > 29.0 ? 400.0 : L;
          if (rise > 2.5 && L > 5.0) { // dormers
            float bw = 3.0 + 1.2 * h21(vec2(vId, 5.0)), n = floor((L - 1.6) / bw), k = floor(vU / bw + n * 0.5); vec2 d = vec2(vU - (k + 0.5 - n * 0.5) * bw, sy - 1.35); float in1 = step(0.0, k) * step(k, n - 1.0), near = 1.0 - smoothstep(0.5, 1.6, max(pr.x, pr.y));
            float box = pane(d, vec2(0.62, 0.84), pr) * in1, glass = pane(d - vec2(0.0, -0.03), vec2(0.43, 0.62), pr) * in1; t = mix(t, vec3(0.42, 0.42, 0.40), box * near * 0.85); t = mix(t, vec3(0.035, 0.04, 0.048), glass * near * 0.9);
            t *= 1.0 - 0.35 * pane(d - vec2(0.76, -0.1), vec2(0.14, 0.8), pr) * in1 * near;
            float on = step(1.0 - uLit, h21(vec2(k, 9.0) + vId)); gEmit = vec3(1.0, 0.86, 0.66) * glass * near * on * 0.026;
          }
          b = mix(b, t, steep);
        }
        b = mix(b, ${SNOW} * (0.80 + 0.75 * min(dot(b, vec3(0.3, 0.55, 0.15)), 0.32)), smoothstep(0.30, 0.8, uSnow + (fb3(vWPos.xz * 0.4) - 0.5) * 0.5) * smoothstep(0.30, 0.75, vWNor.y)); b *= 1.0 - 0.22 * uWet; gRough = mix(0.86, 0.4, uWet * 0.7); gSky = 0.98;
      } else {
        // A long block is several houses side by side.
        float L = vLen > 126.5 ? 63.5 : vLen * 0.5, houses = max(1.0, floor(L / 21.0 + 0.4)), Lh = L / houses, at = floor(vU / Lh + houses * 0.5), u = vU - (at + 0.5 - houses * 0.5) * Lh, id = vId + at * 23.0; vec2 px = vec2(fwidth(vU), fwidth(y)) + 1e-4;
        { float l = dot(b, vec3(0.3, 0.55, 0.15)); b = mix(vec3(mix(0.34, l, 0.55)) * vec3(1.03, 1.0, 0.95), b, uVivid); }
        float tone = h21(vec2(id, 1.0)); b *= mix(vec3(1.0), tone < 0.24 ? vec3(1.10, 0.98, 0.76) : tone < 0.42 ? vec3(1.02, 0.80, 0.66) : tone < 0.58 ? vec3(0.90, 0.93, 0.95) : tone < 0.80 ? vec3(1.10, 1.07, 1.01) : vec3(0.88, 0.80, 0.70), 0.62);
        float floors = max(1.0, floor((vEave - 0.5) / 3.25 + 0.3)), sh = max(2.4, (vEave - 0.55) / floors), row = clamp(floor(y / sh), 0.0, floors - 1.0), fy = y - row * sh;
        float bw = mix(1.9, 2.7, h21(vec2(id, 3.0))), n = floor((Lh - 0.8) / bw); bw = (Lh - 0.8) / max(1.0, n); float k = floor(u / bw + n * 0.5), fx = u - (k + 0.5 - n * 0.5) * bw, in1 = step(0.5, n) * step(0.0, k) * step(k, n - 1.0) * step(3.0, vEave);
        float shop = step(row, 0.5) * step(0.5, h21(vec2(id, 9.0))) * step(5.0, Lh) * step(2.5, floors); vec2 hs = mix(vec2(0.46 + 0.14 * h21(vec2(id, 4.0)), min(0.90, sh * 0.29)), vec2(bw * 0.40, 1.18), shop); vec2 d = vec2(fx, fy - mix(0.88 + hs.y, 1.72, shop));
        float keep = 1.0 - smoothstep(0.35, 0.95, max(px.x / bw, px.y / sh)), share = in1 * 4.0 * hs.x * hs.y / (bw * sh), glass = mix(share, pane(d, hs, px) * in1, keep), frame = pane(d, hs + 0.10, px) * in1 * keep;
        float bars = max(pane(vec2(d.x, 0.0), vec2(0.035, 1.0), px), pane(vec2(0.0, d.y - hs.y * 0.32), vec2(1.0, 0.035), px)) * (1.0 - shop) * keep;
        b *= 0.88 + 0.22 * fb3(vec2(u, y) * vec2(0.4, 0.3) + id); float fine = 1.0 - smoothstep(0.25, 0.9, px.y);
        b *= mix(0.70, 1.0, smoothstep(0.0, 3.5, y)); b *= 1.0 - 0.22 * cover(0.75 - y, px.y); // plinth
        b *= 1.0 + 0.16 * pane(vec2(0.0, y - vEave + 0.24), vec2(1.0, 0.24), px) - 0.26 * pane(vec2(0.0, y - vEave + 0.72), vec2(1.0, 0.22), px); // cornice and what it shades
        if (floors > 2.5) b *= 1.0 + (0.12 * pane(vec2(0.0, y - sh + 0.10), vec2(1.0, 0.14), px) - 0.16 * pane(vec2(0.0, y - sh + 0.36), vec2(1.0, 0.12), px)) * fine; // the band over the ground floor
        b *= 1.0 - 0.30 * pane(d + vec2(0.0, hs.y + 0.22), vec2(hs.x + 0.06, 0.09), px) * in1 * keep; // under the sill
        b *= 1.0 - 0.10 * smoothstep(0.22, 0.0, abs(Lh * 0.5 - abs(u))) * step(1.5, houses) * fine; b *= 1.0 - 0.16 * uWet;
        vec3 V = normalize(vWPos - cameraPosition), Rf = reflect(V, normalize(vWNor)); vec3 sky = textureLod(uSkyCube, vec3(Rf.x, abs(Rf.y) + 0.1, Rf.z), 3.0).rgb; vec2 cell = vec2(k, row) + id;
        float seen = skySeen(vWPos.xz + vWNor.xz * 3.0), rise = smoothstep(0.0, max(8.0, vEave), y); gSky = mix(pow(seen, 0.9) * 0.92, 1.0, rise * rise);
        float on = mix(uLit, step(1.0 - uLit, h21(cell)), keep); vec3 lamp = mix(vec3(1.0, 0.82, 0.62), vec3(1.0, 0.93, 0.82), h21(cell + 3.0)) * on * mix(0.040, 0.020, keep);
        b = mix(b, vec3(0.60, 0.60, 0.57), frame * 0.75); float clear = glass * (1.0 - 0.75 * bars); b = mix(b, vec3(0.030, 0.036, 0.042), clear * 0.92);
        gEmit = clear * (sky * mix(0.045, 0.17, pow(h21(cell + 7.0), 2.0) * keep) * gSky + lamp); gLamp = lampAt(vWPos.xz + vWNor.xz * 2.5, y, 1.0) * vec3(0.62, 0.68, 0.80);
      }
      diffuseColor.rgb = b;`,
  }, 'model-buildings'));
}

/** Depth for shadows, with the same hole. */
function depth() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, hole); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTag; uniform sampler2D uMask;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${TAG_VERT}`); };
  m.customProgramCacheKey = () => 'model-depth'; return m;
}

function boxes() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  return withHole(patch(m, {
    fragPars: `uniform float uLit; uniform vec2 uPrint; ${CALM}`,
    color: /* glsl */`
      float up = step(0.5, vWNor.y); vec2 id = floor(vWPos.xz * 0.05); float k = h21(id); ${WALL}
      vec3 wall = k > 0.62 ? vec3(0.30, 0.165, 0.115) : k > 0.3 ? vec3(0.42, 0.37, 0.29) : vec3(0.46, 0.44, 0.40); wall *= 0.8 + 0.35 * h21(id + 3.0); wall = mix(vec3(mix(0.34, dot(wall, vec3(0.3, 0.55, 0.15)), 0.45)), wall, uVivid); vec2 w = vec2(u / 2.7, y / 3.15), fw = fwidth(w);
      float win = step(0.26, fract(w.x)) * step(fract(w.x), 0.74) * step(0.24, fract(w.y)) * step(fract(w.y), 0.8), keep = 1.0 - smoothstep(0.2, 0.7, max(fw.x, fw.y)), glass = mix(0.27, win, keep);
      vec3 roof = calm(diffuseColor.rgb, uPrint.y) * uPrint.x * (0.86 + 0.24 * fb3(vWPos.xz * 0.15));
      diffuseColor.rgb = mix(mix(wall, vec3(0.04), glass * 0.8), mix(roof, ${SNOW}, smoothstep(0.3, 0.7, uSnow)), up); gSky = mix(0.6 + 0.4 * smoothstep(0.0, 12.0, vWPos.y), 1.0, up);
      gEmit = vec3(1.0, 0.86, 0.68) * (1.0 - up) * glass * mix(uLit, step(1.0 - uLit, h21(floor(w) + id)), keep) * 0.030;`,
  }, 'model-boxes'));
}

/** Streets, parks, squares and shores of the whole region on one flat sheet. Water shows through where there is no land. */
function ground() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, transparent: true });
  return withHole(patch(m, {
    fragPars: `uniform sampler2D uMask, uLand, uWideLand, uWideRoad; ${PHOTO}`,
    color: /* glsl */`
      vec2 p = vWPos.xz, un = (p - uNear.xy) / uNear.zw, uw = (p - uWideR.xy) / uWideR.zw, tg = floor(p / 320.0) - uGrid.xy; float k = inMap(un);
      float ln = texture2D(uLand, un).r, lw = texture2D(uWideLand, uw).r;
      if (all(greaterThanEqual(tg, vec2(0.0))) && all(lessThan(tg, uGrid.zw)) && texelFetch(uMask, ivec2(tg), 0).r > 0.5) discard;
      vec3 g = fromAbove(p); float land = mix(lw, ln, k), aa = clamp(fwidth(land) * 0.75, 0.04, 0.5), px = max(fwidth(p.x), fwidth(p.y)); diffuseColor.a *= smoothstep(0.5 - aa, 0.5 + aa, land); if (diffuseColor.a < 0.01) discard;
      float lum = dot(g, vec3(0.3, 0.55, 0.15)), green = smoothstep(0.004, 0.03, g.g - g.b), road = smoothstep(0.24, 0.16, lum) * (1.0 - green), fine = 1.0 - smoothstep(0.05, 0.3, px);
      g *= 1.0 + (vn(p * 6.0) - 0.5) * 0.16 * fine;
      g *= mix(0.62, 1.0, smoothstep(0.5, 0.86, land)); // the quay edge
      g *= mix(1.0, 0.66, uWet * (0.5 + 0.5 * road)); gRough = mix(0.95, 0.5, uWet * road);
      float s = smoothstep(0.75 - uSnow * 0.75, 1.0 - uSnow * 0.5, fb3(p * 0.35) + 0.18 - 0.42 * road) * step(0.001, uSnow); g = mix(g, ${SNOW} * (0.74 + 1.0 * min(lum, 0.30)), s * mix(0.93, 0.74, road));
      diffuseColor.rgb = g; float seen = skySeen(p); gSky = mix(0.9, pow(seen, 1.15), k); gSpec = smoothstep(0.2, 0.9, seen);
      gLamp = (lampAt(p, 0.0, 0.0) * 2.0 * vec3(1.0, 1.09, 1.28)) * k + vec3(1.0, 0.92, 0.82) * uLamps * 0.075 * texture2D(uWideRoad, uw).r * (1.0 - k);`,
  }, 'model-ground'));
}

const TREE_VERT = /* glsl */`
  vec3 root = (modelMatrix * instanceMatrix[3]).xyz; vec2 tg = floor(root.xz / 320.0) - uGrid.xy; if (all(greaterThanEqual(tg, vec2(0.0))) && all(lessThan(tg, uGrid.zw)) && texelFetch(uMask, ivec2(tg), 0).r > 0.5) transformed = vec3(0.0);`;

function treeMaterial(map: THREE.Texture | null) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, map, side: map ? THREE.DoubleSide : THREE.FrontSide, alphaToCoverage: !!map, vertexColors: !!map });
  return withHole(patch(m, {
    vertPars: 'uniform sampler2D uMask; uniform vec4 uGrid;', vert: TREE_VERT, fragPars: 'uniform float uPass;',
    color: /* glsl */`
      ${map ? 'float cover = min(1.0, diffuseColor.a * mix(1.15, 2.0, smoothstep(2.0, 12.0, 512.0 * fwidth(vMapUv.x)))); if (uPass > 0.0) { if (cover < h21(gl_FragCoord.xy + uPass * 19.7)) discard; cover = 1.0; } else if (cover < 0.04) discard; diffuseColor.a = cover; diffuseColor.rgb *= vec3(0.50, 0.46, 0.42);' : 'diffuseColor.rgb *= vec3(0.072, 0.098, 0.038) * (0.62 + 0.55 * smoothstep(2.0, 12.0, vWPos.y)) * (0.7 + 0.7 * vn(vWPos.xz * 1.6 + vWPos.y * 1.3)); { vec3 q = vWPos * 0.9; float tuft = fb3(q.xy + q.z * 0.7) + fb3(q.zy - q.x * 0.6 + 5.0), far = smoothstep(0.35, 1.2, fwidth(q.x) + fwidth(q.y) + fwidth(q.z)); diffuseColor.rgb *= mix(0.30 + 0.72 * tuft, 1.0, far); gBump = (vec3(vn(q.zy * 1.7), vn(q.xz * 1.7 + 9.0), vn(q.xy * 1.7 + 4.0)) - 0.5) * 1.5 * (1.0 - far); }'}
      float ts = skySeen(vWPos.xz); gSky = mix(0.55, 1.0, smoothstep(1.0, 11.0, vWPos.y)) * mix(0.65, 1.0, ts); gLamp = lampAt(vWPos.xz, vWPos.y, 0.8) * 1.6; diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW}, uSnow * 0.42);`,
  }, `model-tree-${!!map}`));
}
function treeDepth(map: THREE.Texture | null) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking, map, alphaTest: map ? 0.3 : 0, side: map ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, hole); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMask; uniform vec4 uGrid;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${TREE_VERT}`); };
  m.customProgramCacheKey = () => `model-tree-depth-${!!map}`; return m;
}

/** A crown in leaf from afar: a lumpy ball on nothing; its trunk is hidden under it from above. */
function lump(detail: number) {
  const g = new THREE.IcosahedronGeometry(0.42, detail), P = g.attributes.position, v = new THREE.Vector3(), N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const n = v.clone().normalize(), k = 1 + 0.15 * Math.sin(n.x * 7 + 1) * Math.cos(n.z * 6 + n.y * 4) + 0.07 * Math.sin(n.x * 13 + n.y * 11) * Math.sin(n.z * 12 + 2); P.setXYZ(i, v.x * k, 0.60 + v.y * k * 0.9, v.z * k); N.setXYZ(i, n.x, n.y, n.z); }
  g.deleteAttribute('uv'); return g;
}

async function picture(name: string, srgb: boolean): Promise<{ t: THREE.Texture; b: ImageBitmap }> {
  const r = await fetch(dataUrl(`app/${name}.webp`)); if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new THREE.Texture(b);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (!srgb) t.format = THREE.RedFormat; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; return { t, b };
}

export interface ModelOpts { aerial: Aerial; close: Aerial; small: boolean; season: Season; kit: TreeKit; /** Called whenever something new can be seen. */ changed: () => void; onMeta: (m: ModelMeta) => void; onSky: (s: { d: Uint8Array; w: number; h: number; r: number[] }) => void }

export class CityModel {
  readonly group = new THREE.Group();
  /** 0..1: how much of the first picture is here. */
  ready = 0;
  meta: ModelMeta | null = null;
  private readonly worker = new Worker(new URL('./modelWorker.ts', import.meta.url), { type: 'module' });
  private readonly far: { m: THREE.InstancedMesh; n: number }[] = []; private readonly trees: { m: THREE.InstancedMesh; n: number }[] = [];
  private readonly o: ModelOpts; private lampsAsked = false; private farAsked = false;

  constructor(o: ModelOpts) {
    this.o = o; Object.assign(hole, o.aerial.uniforms, o.close.uniforms); const s = o.small ? '-s' : '', bare = o.season === 'bare', leaves = treeMaterial(bare ? o.kit.farMap : null); if (o.season === 'autumn') leaves.color.set('#e8b25a');
    this.mats = { walls: buildings(), boxes: boxes(), ground: ground(), trees: leaves };
    this.worker.onmessage = (e: MessageEvent<ModelOut>) => this.take(e.data);
    this.worker.postMessage({ model: dataUrl('app/model.bin.gz') });
    const put = (k: 'uGround' | 'uLand' | 'uWide' | 'uWideLand', name: string, srgb: boolean) => picture(name, srgb).then(({ t }) => { hole[k].value = t; this.step(); });
    void Promise.all([put('uWide', 'wide', true), put('uWideLand', 'wideland', false), put('uGround', `ground${s}`, true), put('uLand', `land${s}`, false), this.sky(s)]).catch((e) => console.warn('city pictures', e));
  }
  private steps = 0;
  /** Six things make the first picture: two pictures of the region, two of the city, its shade, its buildings. */
  private step() { this.ready = Math.min(1, ++this.steps / 6); this.o.changed(); }

  private async sky(s: string) {
    const { t, b } = await picture(`sky${s}`, false); shared.uSky.value = t; this.step();
    // A small copy on the CPU: how open the sky is at a place steers the ribbons of air and the eye.
    const w = b.width >> (this.o.small ? 0 : 1), h = b.height >> (this.o.small ? 0 : 1), cv = new OffscreenCanvas(w, h), cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(b, 0, 0, w, h);
    const px = cx.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h); for (let i = 0; i < d.length; i++) d[i] = px[i * 4];
    this.skyCopy = { d, w, h }; if (this.meta) this.o.onSky({ ...this.skyCopy, r: this.meta.near });
  }
  private skyCopy: { d: Uint8Array; w: number; h: number } | null = null;

  /** The lamp map is only worth its bytes after dark. */
  lamps() { if (this.lampsAsked) return; this.lampsAsked = true; void Promise.all([picture(`lamps${this.o.small ? '-s' : ''}`, false).then(({ t }) => { shared.uLampMap.value = t; }), picture('wideroad', false).then(({ t }) => { hole.uWideRoad.value = t; })]).then(() => this.o.changed()).catch(() => { this.lampsAsked = false; }); }
  /** The region beyond the detail, once the first picture stands. */
  region() { if (this.farAsked) return; this.farAsked = true; this.worker.postMessage({ far: dataUrl('app/far.bin.gz') }); }

  private readonly mats: { walls: THREE.Material; boxes: THREE.Material; ground: THREE.Material; trees: THREE.Material };
  /** One of each thing the model is made of, so its shaders can be made before its data is here. */
  samples(): THREE.Object3D[] {
    const g = new THREE.BoxGeometry(1, 1, 1), im = (geo: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.InstancedMesh(geo, m, 1); q.setColorAt(0, new THREE.Color(1, 1, 1)); q.receiveShadow = true; return q; }, one = (m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.receiveShadow = true; return q; };
    const boxes = im(g, this.mats.boxes); boxes.receiveShadow = false; return [one(this.mats.walls), one(this.mats.ground), boxes, im(this.o.season === 'bare' ? this.o.kit.far : g, this.mats.trees)];
  }

  private take(m: ModelOut) {
    if (m.type === 'error') { console.warn('city model', m.what); return; }
    if (m.type === 'meta') {
      this.meta = m.meta; const [i0, j0, nx, nz] = m.meta.grid, t = new THREE.DataTexture(new Uint8Array(nx * nz), nx, nz, THREE.RedFormat); t.needsUpdate = true; hole.uMask.value = t; hole.uGrid.value.set(i0, j0, nx, nz); this.o.aerial.setGrid(m.meta.grid, m.meta.tiles); this.o.close.setGrid(m.meta.grid, m.meta.tiles);
      hole.uNear.value.fromArray(m.meta.near); hole.uWideR.value.fromArray(m.meta.wide); shared.uSkyRect.value.fromArray(m.meta.near); this.sheet(m.meta); if (this.skyCopy) this.o.onSky({ ...this.skyCopy, r: m.meta.near }); this.o.onMeta(m.meta);
    }
    if (m.type === 'pieces') { this.raise(m.pieces); this.step(); }
    if (m.type === 'trees') { this.plant(m.trees); this.o.changed(); }
    if (m.type === 'far') { this.spread(m.boxes); this.o.changed(); }
  }

  private add(o: THREE.Object3D) { o.updateMatrixWorld(); o.matrixAutoUpdate = false; this.group.add(o); }

  private sheet(meta: ModelMeta) {
    const [x, z, w, h] = meta.wide, g = new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), m = new THREE.Mesh(g, this.mats.ground);
    m.position.set(x + w / 2, -0.02, z + h / 2); m.receiveShadow = true; m.renderOrder = -5; m.frustumCulled = false; this.add(m);
  }

  private raise(list: PieceMesh[]) {
    const mat = this.mats.walls, dm = depth();
    for (const p of list) {
      const g = new THREE.BufferGeometry(), P = new THREE.InterleavedBuffer(p.pos, 4), N = new THREE.InterleavedBuffer(p.nor, 4), at = (b: THREE.InterleavedBuffer, n: number, o: number, unit: boolean) => new THREE.InterleavedBufferAttribute(b, n, o, unit);
      g.setAttribute('position', at(P, 3, 0, false)); g.setAttribute('aU', at(P, 1, 3, false)); g.setAttribute('normal', at(N, 3, 0, true)); g.setAttribute('aLen', at(N, 1, 3, false)); g.setAttribute('aCol', new THREE.BufferAttribute(p.col, 4)); g.setAttribute('aTag', new THREE.BufferAttribute(p.tag, 4)); g.setIndex(new THREE.BufferAttribute(p.index, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (p.top / 2) * UNIT, 0), Math.hypot(p.r, p.top / 2) * UNIT);
      const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dm; m.position.set(p.x, 0, p.z); m.scale.setScalar(1 / UNIT); m.castShadow = m.receiveShadow = true; this.add(m);
    }
  }

  private plant(list: Trees[]) {
    const bare = this.o.season === 'bare', geo = bare ? this.o.kit.far : lump(this.o.small ? 1 : 2), mat = this.mats.trees, dm = treeDepth(bare ? this.o.kit.farMap : null);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(), P = new THREE.Vector3(), c = new THREE.Color();
    for (const t of list) {
      const n = t.at.length / 4, im = new THREE.InstancedMesh(geo, mat, n); im.customDepthMaterial = dm;
      for (let k = 0; k < n; k++) { const [x, z, h, f] = t.at.subarray(k * 4, k * 4 + 4), w = h * (0.85 + 0.3 * ((f * 97.3) % 1)); im.setMatrixAt(k, M.compose(P.set(x, 0, z), Q.setFromAxisAngle(Y, f * 6.28), S.set(w, h * 1.05, w))); im.setColorAt(k, c.setRGB(0.86 + f * 0.26, 0.88 + ((f * 31.7) % 1) * 0.2, 0.84 + f * 0.22)); }
      im.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), t.r + 10); im.position.set(t.x, 0, t.z); im.castShadow = !bare || !this.o.small; im.receiveShadow = true; this.add(im); this.trees.push({ m: im, n });
    }
  }

  private spread(list: Boxes[]) {
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0); box.setIndex([...box.index!.array].filter((_, k) => k < 18 || k >= 24)); const mat = this.mats.boxes;
    for (const b of list) {
      const n = b.col.length / 4, im = new THREE.InstancedMesh(box, mat, 1); im.instanceMatrix = new THREE.InstancedBufferAttribute(b.m, 16); im.count = n;
      const col = new Float32Array(n * 3), c = new THREE.Color(); for (let k = 0; k < n; k++) { c.setRGB(b.col[k * 4] / 255, b.col[k * 4 + 1] / 255, b.col[k * 4 + 2] / 255, THREE.SRGBColorSpace); col.set([c.r, c.g, c.b], k * 3); }
      im.instanceColor = new THREE.InstancedBufferAttribute(col, 3); im.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 10, 0), b.r + 20); im.position.set(b.x, 0, b.z); this.add(im); this.far.push({ m: im, n });
    }
  }

  /** Fewer boxes and trees the further away a square is: what is left out is smaller than a pixel. */
  thin(cam: THREE.Vector3, detail: number) {
    for (const f of this.far) { const d = Math.max(1, cam.distanceTo(f.m.position) - 1200); f.m.count = Math.ceil(f.n * THREE.MathUtils.clamp((2600 * detail) / d, 0.12, 1)); }
    for (const f of this.trees) { const d = Math.max(1, cam.distanceTo(f.m.position) - 500); f.m.count = Math.ceil(f.n * THREE.MathUtils.clamp((3400 * detail) / d, 0.25, 1)); }
  }

  /** Tells the twigs which pass of the resting picture is being drawn. */
  pass(n: number) { hole.uPass.value = n; }
  /** How light the photo is printed: paler under cloud, or the grey day swallows it. */
  print(k: number) { hole.uPrint.value.x = k; }
  /** Opens or closes the hole a street-level tile needs. */
  cut(i: number, j: number, open: boolean) {
    const t = hole.uMask.value; if (!t) return; const [i0, j0, nx, nz] = this.meta!.grid, a = i - i0, b = j - j0; if (a < 0 || b < 0 || a >= nx || b >= nz) return;
    (t.image.data as Uint8Array)[b * nx + a] = open ? 255 : 0; t.needsUpdate = true;
  }
  dispose() { this.worker.terminate(); }
}
