/** Files under public/five. The .gz ones are unpacked here, so every host may serve them as plain bytes. */
const at = (path: string) => `${import.meta.env.BASE_URL}five/${path}`;
async function get(path: string) { const r = await fetch(at(path)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r; }
export const json = async <T,>(path: string): Promise<T> => (await get(path)).json();
export const bytes = async (path: string): Promise<ArrayBuffer> => new Response((await get(path)).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
export const file = at;
