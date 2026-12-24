// src/ride/pack.ts
// Reads the container scripts/ride/build.py writes: u32 header length, a JSON header
// {name: [dtype, offset, count]}, then the arrays. Files are gzipped by hand, because a CDN
// does not compress unknown binary types; a server that already unpacked them is fine too.

type Arr = Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array;
const TYPES = { u1: Uint8Array, i2: Int16Array, u2: Uint16Array, i4: Int32Array, u4: Uint32Array, f4: Float32Array } as const;

export interface Pack { get(name: string): Arr; meta: Record<string, unknown> }

export async function readPack(url: string): Promise<Pack> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return parsePack(await res.arrayBuffer());
}

export async function parsePack(buf: ArrayBuffer): Promise<Pack> {
  const magic = new Uint8Array(buf, 0, 2);
  if (magic[0] === 0x1f && magic[1] === 0x8b) {
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<string, [keyof typeof TYPES, number, number]> & { _?: Record<string, unknown> };
  const base = 4 + n;
  return {
    meta: head._ ?? {},
    get(name) {
      const h = head[name];
      if (!h) return new Uint8Array(0);
      return new TYPES[h[0]](buf, base + h[1], h[2]);
    },
  };
}
