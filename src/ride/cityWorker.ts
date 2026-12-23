// src/ride/cityWorker.ts
// Fetches and meshes detail tiles off the main thread.
import { meshTile, type MeshData } from './cityMesh';
import { readPack } from './pack';

const ctx = self as unknown as Worker;
const buffers = (m: MeshData) => [m.position.buffer, m.normal.buffer, m.color.buffer, m.index.buffer, ...(m.bay ? [m.bay.buffer] : [])];

ctx.onmessage = async (e: MessageEvent<{ url: string; key: string; rich?: boolean; way?: Float32Array }>) => {
  const { url, key, rich, way } = e.data;
  try {
    const mesh = meshTile(await readPack(url), rich, way);
    ctx.postMessage({ key, mesh }, [...buffers(mesh.ground), ...buffers(mesh.buildings), mesh.trees.buffer, mesh.lamps.buffer, mesh.parked.buffer, mesh.track.buffer] as Transferable[]);
  } catch (err) {
    ctx.postMessage({ key, error: String(err) });
  }
};
