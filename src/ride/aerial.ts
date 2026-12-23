// src/ride/aerial.ts
// The aerial photo close up. The whole city is one picture at 2.5 m a pixel (model.ts); where the
// camera is near enough to see more than that, 320 m tiles at 50 cm are laid over it. They share one
// texture, a sheet of equal places, so however many are shown the city is still one draw.
// Tiles are made by scripts/geo/photo.py. Photo: GeoDanmark.

import * as THREE from 'three';
import { dataUrl } from '../data/base';
import { TILE_M } from './geo';

/** Pixels a tile has across, and the rim it carries so that neighbours blend into it. */
const IN = 640, RIM = 8, ONE = IN + 2 * RIM, LEVELS = 3;

/** Shader side: aerial(p, base) is the photo at p, given the coarse picture's colour there. */
export const AERIAL = /* glsl */`
  uniform sampler2D uSheet, uSlots; uniform vec4 uSheetN, uGrid;
  vec3 aerial(vec2 p, vec3 base) {
    vec2 t = p / ${TILE_M.toFixed(1)}, g = floor(t) - uGrid.xy; vec2 dx = dFdx(p), dy = dFdy(p);
    if (any(lessThan(g, vec2(0.0))) || any(greaterThanEqual(g, uGrid.zw))) return base;
    vec4 s = texelFetch(uSlots, ivec2(g), 0); if (s.g < 0.004) return base;
    float n = floor(s.r * 255.0 + 0.5), k = ${(IN / TILE_M).toFixed(1)} * uSheetN.y; vec2 at = vec2(mod(n, uSheetN.x), floor(n / uSheetN.x));
    return mix(base, textureGrad(uSheet, (at * ${ONE.toFixed(1)} + ${RIM.toFixed(1)} + fract(t) * ${IN.toFixed(1)}) * uSheetN.y, dx * k, dy * k).rgb, s.g);
  }`;

interface Slot { key: string; i: number; j: number; at: number; state: 'loading' | 'in' | 'none'; seen: number; fade: number }

/** Which tiles a camera needs: those near enough for half a metre to show, nearest first, at most `most`. */
export function wantTiles(eye: { x: number; y: number; z: number }, look: { x: number; z: number }, perPx: number, have: (i: number, j: number) => boolean, most: number, coarse = 1.5): [number, number][] {
  const far = coarse / perPx, down = far * far - eye.y * eye.y; if (down <= 0) return [];
  const R = Math.min(Math.sqrt(down), 4000), l = Math.hypot(look.x, look.z) || 1, lx = look.x / l, lz = look.z / l, out: [number, number, number][] = [], half = TILE_M / 2;
  for (let i = Math.floor((eye.x - R) / TILE_M); i <= Math.floor((eye.x + R) / TILE_M); i++) for (let j = Math.floor((eye.z - R) / TILE_M); j <= Math.floor((eye.z + R) / TILE_M); j++) {
    if (!have(i, j)) continue; const x = (i + 0.5) * TILE_M - eye.x, z = (j + 0.5) * TILE_M - eye.z, d = Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, Math.abs(z) - half)); if (d > R) continue;
    const ahead = (x * lx + z * lz), side = Math.abs(x * lz - z * lx); if (look.x || look.z) { if (ahead < -TILE_M * 0.8 || side > TILE_M + Math.max(0, ahead) * 1.1) continue; }
    out.push([d + side * 0.25, i, j]);
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, most).map(([, i, j]) => [i, j]);
}

export class Aerial {
  readonly uniforms: { uSheet: { value: THREE.Texture }; uSlots: { value: THREE.DataTexture | null }; uSheetN: { value: THREE.Vector4 } };
  private readonly side: number; private readonly sheet: THREE.DataTexture; private readonly slots = new Map<string, Slot>(); private readonly free: number[]; private grid = [0, 0, 0, 0]; private have = new Set<string>();
  private readonly r: THREE.WebGLRenderer; private readonly changed: () => void; private busy = 0; private made = false; private gone = false; private want: [number, number][] = [];
  /** Bytes are only asked for once the first picture stands. */
  open = false;

  constructor(r: THREE.WebGLRenderer, small: boolean, changed: () => void) {
    this.r = r; this.changed = changed; this.side = small ? 4 : 6; const px = this.side * ONE, t = new THREE.DataTexture(null, px, px, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.generateMipmaps = false; t.flipY = false;
    t.mipmaps = Array.from({ length: LEVELS }, (_, l) => ({ data: null as unknown as Uint8Array<ArrayBuffer>, width: px >> l, height: px >> l })); t.source.dataReady = false; this.sheet = t;
    this.free = Array.from({ length: this.side ** 2 }, (_, k) => k); this.uniforms = { uSheet: { value: t }, uSlots: { value: null }, uSheetN: { value: new THREE.Vector4(this.side, 1 / px, 0, 0) } };
  }

  /** Where there are tiles, and the grid the shader looks them up in. */
  setGrid(grid: [number, number, number, number], tiles: [number, number][]) {
    this.grid = grid; this.have = new Set(tiles.map(([i, j]) => `${i}_${j}`)); const t = new THREE.DataTexture(new Uint8Array(grid[2] * grid[3] * 4), grid[2], grid[3], THREE.RGBAFormat); t.needsUpdate = true; this.uniforms.uSlots.value = t;
  }

  look(eye: { x: number; y: number; z: number }, to: { x: number; z: number }, perPx: number, coarse?: number) {
    if (!this.open || !this.uniforms.uSlots.value) return; this.want = wantTiles(eye, to, perPx, (i, j) => this.have.has(`${i}_${j}`), this.side ** 2 - 2, coarse); const now = performance.now();
    for (const [i, j] of this.want) { const s = this.slots.get(`${i}_${j}`); if (s) s.seen = now; }
    this.feed();
  }
  /** How many of the wanted tiles are here, 0..1. */
  get settled() { let n = 0; for (const [i, j] of this.want) { const s = this.slots.get(`${i}_${j}`); if (s && s.state !== 'loading') n++; } return this.want.length ? n / this.want.length : 1; }
  get shown() { let n = 0; for (const s of this.slots.values()) if (s.state === 'in') n++; return n; }

  private feed() {
    const now = performance.now();
    for (const [i, j] of this.want) {
      if (this.busy >= 5) return; const key = `${i}_${j}`; if (this.slots.has(key)) continue;
      let at = this.free.pop();
      if (at === undefined) { let old: Slot | null = null; for (const s of this.slots.values()) if (s.state !== 'loading' && s.seen < now - 250 && (!old || s.seen < old.seen)) old = s; if (!old) return; this.slots.delete(old.key); this.mark(old, 0); at = old.at; if (old.state === 'none') { this.free.push(at); continue; } }
      const s: Slot = { key, i, j, at, state: 'loading', seen: now, fade: 0 }; this.slots.set(key, s); this.busy++;
      void this.load(s).catch((e) => { console.warn('photo', key, e); s.state = 'none'; }).finally(() => { this.busy--; if (!this.gone) this.feed(); });
    }
  }

  private async load(s: Slot) {
    const q = await fetch(dataUrl(`app/a/${s.key}.webp`)); if (!q.ok) throw new Error(`HTTP ${q.status}`); const b = await q.blob(), o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    const list = await Promise.all(Array.from({ length: LEVELS }, (_, l) => createImageBitmap(b, l ? { ...o, resizeWidth: ONE >> l, resizeHeight: ONE >> l, resizeQuality: 'medium' } : o)));
    if (this.gone || this.slots.get(s.key) !== s) { for (const x of list) x.close(); return; }
    if (!this.made) { this.sheet.needsUpdate = true; this.r.initTexture(this.sheet); this.made = true; }
    const x = s.at % this.side, y = Math.floor(s.at / this.side);
    list.forEach((im, l) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.premultiplyAlpha = false; this.r.copyTextureToTexture(t, this.sheet, null, new THREE.Vector2((x * ONE) >> l, (y * ONE) >> l), 0, l); im.close(); t.dispose(); });
    s.state = 'in'; s.fade = 0.01; this.changed();
  }

  /** Tiles come in softly. True while any still does. */
  step(dt: number): boolean {
    let on = false; for (const s of this.slots.values()) if (s.state === 'in' && s.fade < 1) { s.fade = Math.min(1, s.fade + dt * 3.5); this.mark(s, s.fade); on = true; } if (on) this.changed(); return on;
  }
  private mark(s: Slot, a: number) { const t = this.uniforms.uSlots.value!, k = ((s.j - this.grid[1]) * this.grid[2] + s.i - this.grid[0]) * 4, d = t.image.data as Uint8Array; d[k] = s.at; d[k + 1] = Math.round(a * 255); t.needsUpdate = true; }
  dispose() { this.gone = true; this.sheet.dispose(); this.uniforms.uSlots.value?.dispose(); }
}
