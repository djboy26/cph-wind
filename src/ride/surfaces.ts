// src/ride/surfaces.ts
// Photographed surfaces (Poly Haven, CC0) as two texture arrays: colour and normal. The shaders use
// a picture's variation around its own average, so every street and house keeps its mapped colour.

import * as THREE from 'three';
import { dataUrl } from '../data/base';

/** Layer order, and how many metres one picture covers. */
export const PHOTOS = [
  ['asphalt', 3.2], ['track', 3.0], ['paving', 3.0], ['setts', 2.0], ['grass', 2.6], ['gravel', 2.0],
  ['brickred', 1.35], ['brickdark', 0.95], ['brickyellow', 1.7], ['plaster', 3.4], ['tile', 2.4], ['slate', 2.9],
] as const;
export const layerOf = (n: (typeof PHOTOS)[number][0]) => PHOTOS.findIndex((p) => p[0] === n);

export async function loadPhotos(size: number, aniso: number): Promise<{ color: THREE.DataArrayTexture; normal: THREE.DataArrayTexture }> {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d', { willReadFrequently: true })!;
  const make = async (kind: 'c' | 'n') => {
    const out = new Uint8Array(size * size * 4 * PHOTOS.length);
    const imgs = await Promise.all(PHOTOS.map(([n]) => new THREE.ImageLoader().loadAsync(dataUrl(`ride/tex/${n}_${kind}.jpg`))));
    imgs.forEach((im, k) => { g.drawImage(im, 0, 0, size, size); out.set(g.getImageData(0, 0, size, size).data, size * size * 4 * k); });
    const t = new THREE.DataArrayTexture(out, size, size, PHOTOS.length); t.format = THREE.RGBAFormat; t.colorSpace = kind === 'c' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  };
  return { color: await make('c'), normal: await make('n') };
}
