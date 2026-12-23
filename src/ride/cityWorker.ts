// src/ride/cityWorker.ts
// Fetches and meshes detail tiles off the main thread.
import { meshTile, type MeshData } from './cityMesh';
import { readPack } from './pack';

const ctx = self as unknown as Worker;
const buffers = (m: MeshData) => [m.position.buffer, m.normal.buffer, m.color.buffer, m.index.buffer, ...(m.bay ? [m.bay.buffer] : [])];

ctx.onmessage = async (e: MessageEvent<{ url: string; key: string; rich?: boolean }>) => {
  const { url, key, rich } = e.data;
  try {
    const mesh = meshTile(await readPack(url), rich);
    ctx.postMessage({ key, mesh }, [...buffers(mesh.ground), ...buffers(mesh.buildings), mesh.trees.buffer, mesh.lamps.buffer, mesh.parked.buffer] as Transferable[]);
  } catch (err) {
    ctx.postMessage({ key, error: String(err) });
  }
};
