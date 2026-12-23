import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildGraph } from './graph';
import { unpackGraph } from './packedGraph';
import { parsePack } from '../ride/pack';

const D = 'public/data', have = existsSync(`${D}/app/graph.bin.gz`) && existsSync(`${D}/cph-roads.json`);

describe.runIf(have)('the packed network', () => {
  it('is the network buildGraph() makes from the original files', async () => {
    const file = gunzipSync(readFileSync(`${D}/app/graph.bin.gz`));
    const { graph: b, nameOf } = unpackGraph(await parsePack(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer));
    const roads = JSON.parse(readFileSync(`${D}/cph-roads.json`, 'utf8')), a = buildGraph(roads, JSON.parse(readFileSync(`${D}/canyon-by-way.json`, 'utf8')));
    expect([b.nodeCount, b.edgeCount, b.canyonEdges, b.mainComponent]).toEqual([a.nodeCount, a.edgeCount, a.canyonEdges, a.mainComponent]);
    let off = 0, len = 0, geom = 0, node = 0;
    for (let i = 0; i < a.nodeCount; i++) {
      node = Math.max(node, Math.abs(a.nodeLon[i] - b.nodeLon[i]), Math.abs(a.nodeLat[i] - b.nodeLat[i]));
      a.adj[i].forEach((e, k) => {
        const f = b.adj[i][k];
        if (!f || f.to !== e.to || f.wayId !== e.wayId || f.highway !== e.highway) off++;
        else { len = Math.max(len, Math.abs(f.lengthM - e.lengthM)); if (e.canyon?.heightM !== f.canyon?.heightM || e.canyon?.widthM !== f.canyon?.widthM) geom++; }
      });
    }
    expect(node).toBe(0); expect(off).toBe(0);
    expect(len).toBeLessThan(0.15); // a shared node is stored once; OSM's own copies differ in the seventh decimal
    expect(geom / a.canyonEdges).toBeLessThan(1e-4);
    const f = roads.features.find((q: { properties: { name: string | null } }) => q.properties.name === 'Nørrebrogade');
    expect(nameOf.get(String(f.properties.id))).toBe('Nørrebrogade');
  }, 60_000);
});
