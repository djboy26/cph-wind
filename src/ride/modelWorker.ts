// src/ride/modelWorker.ts
// Fetches and builds the light city model off the main thread, a kind at a time.
import { farBoxes, meshModel, treePlaces, type Boxes, type ModelMeta, type PieceMesh, type Trees } from './modelMesh';
import { readPack } from './pack';

export type ModelOut = { type: 'meta'; meta: ModelMeta } | { type: 'pieces'; pieces: PieceMesh[] } | { type: 'trees'; trees: Trees[] } | { type: 'far'; boxes: Boxes[] } | { type: 'error'; what: string };
const ctx = self as unknown as Worker;

ctx.onmessage = async (e: MessageEvent<{ model?: string; far?: string }>) => {
  try {
    if (e.data.model) {
      const p = await readPack(e.data.model); ctx.postMessage({ type: 'meta', meta: p.meta as unknown as ModelMeta } satisfies ModelOut);
      const pieces = meshModel(p); ctx.postMessage({ type: 'pieces', pieces } satisfies ModelOut, pieces.flatMap((q) => [q.pos.buffer, q.nor.buffer, q.col.buffer, q.tag.buffer, q.index.buffer]) as Transferable[]);
      const trees = treePlaces(p); ctx.postMessage({ type: 'trees', trees } satisfies ModelOut, trees.map((q) => q.at.buffer) as Transferable[]);
    }
    if (e.data.far) { const boxes = farBoxes(await readPack(e.data.far)); ctx.postMessage({ type: 'far', boxes } satisfies ModelOut, boxes.flatMap((q) => [q.m.buffer, q.col.buffer]) as Transferable[]); }
  } catch (err) { ctx.postMessage({ type: 'error', what: String(err) } satisfies ModelOut); }
};
