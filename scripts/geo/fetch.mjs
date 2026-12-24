// scripts/geo/fetch.mjs
// Fetches the Danish state's aerial photos (GeoDanmark, 12.5 cm, CC BY 4.0) and height model (DHM) for the detailed city.
//   node fetch.mjs <key file> <out dir>
// Photos come as the app's own 320 m tiles at 25 cm. Heights come per square kilometre and are kept as height above
// ground only, one byte per square metre. The key is read from a file and masked in everything this prints. Runs again where it stopped.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"; import { gzipSync } from "node:zlib";
const [, , keyFile, out] = process.argv, key = readFileSync(keyFile, "utf8").replace(/^\uFEFF/, "").trim(), hide = (s) => s.split(key).join("[key]").split(encodeURIComponent(key)).join("[key]"), k = `apikey=${encodeURIComponent(key)}`;
const T = 320, I0 = -10, I1 = 9, J0 = -12, J1 = 10, LON0 = 12.575, LAT0 = 55.679, M = 111320, K = Math.cos((LAT0 * Math.PI) / 180);
for (const d of ["photo", "height"]) mkdirSync(`${out}/${d}`, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bytes = 0;
async function get(u, type) {
  let why = "";
  for (let t = 0; t < 8; t++) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(90000) }), b = Buffer.from(await r.arrayBuffer()); bytes += b.length; if (r.status === 200 && (r.headers.get("content-type") ?? "").includes(type)) return b; why = `${r.status} ${hide(b.toString("utf8", 0, 200)).replace(/\s+/g, " ")}`; }
    catch (e) { why = hide(String(e.cause?.code ?? e.message)); }
    await wait(700 * 2 ** Math.min(t, 5));
  }
  throw new Error(why);
}
const save = (f, b) => { writeFileSync(f + ".part", b); renameSync(f + ".part", f); };
/** Longitude and latitude to UTM zone 32 (GRS80), good to a millimetre here. */
export function utm(lon, lat) {
  const R = Math.PI / 180, a = 6378137, f = 1 / 298.257222101, n = f / (2 - f), A = (a / (1 + n)) * (1 + n * n / 4 + n ** 4 / 64), al = [n / 2 - (2 / 3) * n * n + (5 / 16) * n ** 3, (13 / 48) * n * n - (3 / 5) * n ** 3, (61 / 240) * n ** 3], e = Math.sqrt(f * (2 - f)), p = lat * R, l = (lon - 9) * R;
  const t = Math.sinh(Math.atanh(Math.sin(p)) - e * Math.atanh(e * Math.sin(p))), xi = Math.atan2(t, Math.cos(l)), et = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t)); let x = et, y = xi; al.forEach((q, i) => { const j = 2 * (i + 1); x += q * Math.cos(j * xi) * Math.sinh(j * et); y += q * Math.sin(j * xi) * Math.cosh(j * et); }); return [500000 + 0.9996 * A * x, 0.9996 * A * y];
}
const ll = (x, z) => [LON0 + x / (M * K), LAT0 - z / M];
function tiff(b) { // plain little-endian float32, in strips or tiles
  const o = b.readUInt32LE(4), n = b.readUInt16LE(o), g = {}, size = { 1: 1, 2: 1, 3: 2, 4: 4 };
  for (let i = 0; i < n; i++) { const e = o + 2 + i * 12, id = b.readUInt16LE(e), ty = b.readUInt16LE(e + 2), c = b.readUInt32LE(e + 4), s = size[ty]; if (!s) continue; const at = s * c > 4 ? b.readUInt32LE(e + 8) : e + 8; g[id] = Array.from({ length: c }, (_, q) => (s === 1 ? b[at + q] : s === 2 ? b.readUInt16LE(at + q * 2) : b.readUInt32LE(at + q * 4))); }
  const w = g[256][0], h = g[257][0]; if ((g[259]?.[0] ?? 1) !== 1 || g[258][0] !== 32 || (g[339]?.[0] ?? 1) !== 3) throw new Error(`tiff kind ${g[259]} ${g[258]} ${g[339]}`);
  const d = new Float32Array(w * h), at = g[324] ?? g[273], tw = g[322]?.[0] ?? w, th = g[323]?.[0] ?? g[278]?.[0] ?? h, across = Math.ceil(w / tw);
  at.forEach((p, q) => { const x0 = (q % across) * tw, y0 = Math.floor(q / across) * th; for (let y = 0; y < th && y0 + y < h; y++) for (let x = 0; x < tw && x0 + x < w; x++) d[(y0 + y) * w + x0 + x] = b.readFloatLE(p + (y * tw + x) * 4); });
  return { w, h, d };
}
const photos = []; for (let j = J0; j <= J1; j++) for (let i = I0; i <= I1; i++) photos.push([i, j]); photos.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
const cs = [[I0, J0], [I1 + 1, J0], [I0, J1 + 1], [I1 + 1, J1 + 1]].map(([i, j]) => utm(...ll(i * T, j * T))), E0 = Math.floor(Math.min(...cs.map((c) => c[0])) / 1000), E1 = Math.floor(Math.max(...cs.map((c) => c[0])) / 1000), N0 = Math.floor(Math.min(...cs.map((c) => c[1])) / 1000), N1 = Math.floor(Math.max(...cs.map((c) => c[1])) / 1000);
const cells = []; for (let n = N0; n <= N1; n++) for (let e = E0; e <= E1; e++) cells.push([e, n]); const mid = utm(LON0, LAT0); cells.sort((a, b) => Math.hypot(a[0] + 0.5 - mid[0] / 1000, a[1] + 0.5 - mid[1] / 1000) - Math.hypot(b[0] + 0.5 - mid[0] / 1000, b[1] + 0.5 - mid[1] / 1000));
let done = 0; const failed = [], total = photos.length + cells.length, t0 = Date.now();
const tick = () => { if (++done % 20 === 0 || done === total) console.log(`${done}/${total}, ${(bytes / 1e6).toFixed(0)} MB fetched, ${((Date.now() - t0) / 1000).toFixed(0)} s, ${failed.length} failed`); };
async function photo([i, j]) {
  const f = `${out}/photo/${i}_${j}.jpg`; if (existsSync(f)) return; const [w, n] = ll(i * T, j * T), [e, s] = ll((i + 1) * T, (j + 1) * T);
  save(f, await get(`https://wms.datafordeler.dk/GeoDanmarkOrto/orto_foraar/1.0.0/WMS?${k}&service=WMS&version=1.1.1&request=GetMap&layers=orto_foraar&styles=&srs=EPSG:4326&bbox=${[w, s, e, n].map((v) => v.toFixed(9)).join(",")}&width=1280&height=1280&format=image/jpeg`, "image/jpeg"));
}
async function height([e, n]) {
  const f = `${out}/height/${e}_${n}.gz`; if (existsSync(f)) return; const box = `${e * 1000},${n * 1000},${e * 1000 + 1000},${n * 1000 + 1000}`, u = (c, s) => `https://wcs.datafordeler.dk/DHMNedboer/dhm_wcs/1.0.0/WCS?${k}&service=WCS&version=1.0.0&request=GetCoverage&coverage=${c}&crs=EPSG:25832&bbox=${box}&width=${s}&height=${s}&format=GTiff`;
  const g = tiff(await get(u("dhm_terraen", 500), "tiff")), s = tiff(await get(u("dhm_overflade", 1000), "tiff")), b = Buffer.alloc(s.w * s.h);
  for (let y = 0; y < s.h; y++) { let was = 0; for (let x = 0; x < s.w; x++) {
    const gx = Math.min(g.w - 1.001, Math.max(0, (x + 0.5) / 2 - 0.5)), gy = Math.min(g.h - 1.001, Math.max(0, (y + 0.5) / 2 - 0.5)), a = Math.floor(gx), c = Math.floor(gy), p = gx - a, q = gy - c, G = (g.d[c * g.w + a] * (1 - p) + g.d[c * g.w + a + 1] * p) * (1 - q) + (g.d[(c + 1) * g.w + a] * (1 - p) + g.d[(c + 1) * g.w + a + 1] * p) * q;
    let h = s.d[y * s.w + x] - G; if (!(h > 0) || h > 400) h = 0; const v = h <= 40 ? Math.round(h / 0.2) : Math.min(255, Math.round(200 + (h - 40))); b[y * s.w + x] = (v - was) & 255; was = v; } }
  save(f, gzipSync(b, { level: 6 }));
}
async function crew(list, job, n) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const it = list[i++]; try { await job(it); } catch (e) { failed.push(it.join("_")); console.log("failed", it.join("_"), String(e.message).slice(0, 220)); if (failed.length > 25) throw new Error("too many failures, stopped"); } tick(); } })); }
if (keyFile) { console.log(`${photos.length} photos, ${cells.length} height squares (E ${E0}-${E1}, N ${N0}-${N1})`); try { await Promise.all([crew(photos, photo, 4), crew(cells, height, 2)]); } catch (e) { console.log("STOPPED", hide(String(e.message))); } console.log(failed.length ? `DONE with ${failed.length} missing` : "DONE", `${(bytes / 1e6).toFixed(0)} MB`); }
