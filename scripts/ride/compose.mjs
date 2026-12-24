// scripts/ride/compose.mjs
// Lays the Danish interface over the plates and encodes. node film/compose.mjs <plates> <out.mp4> [from] [to] [step→stills dir]
import { chromium } from "playwright"; import { spawn } from "node:child_process"; import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from "node:fs"; import { dirname, join, resolve } from "node:path"; import { fileURLToPath } from "node:url";
import { serve } from "./studio.mjs"; import { FPS, TOTAL } from "./script.mjs";
const [plates, out, from = "0", to = String(TOTAL), step = "0"] = process.argv.slice(2), here = dirname(fileURLToPath(import.meta.url)), srv = await serve([join(here, "pitch"), resolve(plates)]);
const st = new Map(readFileSync(join(plates, "state.jsonl"), "utf8").trim().split("\n").map((l) => { const s = JSON.parse(l); return [s.i, s]; })), plans = JSON.parse(readFileSync(join(plates, "plans.json"), "utf8"));
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on("pageerror", (e) => console.log("PAGE", e.message));
await p.goto(`http://127.0.0.1:${srv.port}/pitch.html`); await p.evaluate(async (q) => { await Promise.all(["500 20px Schibsted", "600 20px Familjen"].map((f) => document.fonts.load(f))); await document.fonts.ready; init(q); }, plans);
const K = +step, tmp = out.replace(/\.mp4$/, ".part.mp4"); let ff = null; if (!K) ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-movflags", "+faststart", tmp], { stdio: ["pipe", "inherit", "inherit"] }); else mkdirSync(out, { recursive: true });
const t0 = Date.now(); let last = null;
for (let i = +from; i < +to; i += K || 1) {
  const f = `p_${String(i).padStart(5, "0")}.jpg`; if (!existsSync(join(plates, f)) || !st.has(i)) { if (K) continue; throw new Error("missing plate " + i); } last = st.get(i);
  await p.evaluate(async ([f, t, s]) => { const im = document.getElementById("plate"); im.src = "/" + f; await im.decode(); draw(t, s); }, [f, i / FPS, last]);
  const j = await p.screenshot({ type: "jpeg", quality: K ? 88 : 96 }); if (K) writeFileSync(join(out, `c_${String(i).padStart(5, "0")}.jpg`), j); else if (!ff.stdin.write(j)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % 150 === 0) console.log(i, ((Date.now() - t0) / 1000).toFixed(0) + " s");
}
if (ff) { ff.stdin.end(); const c = await new Promise((r) => ff.on("close", r)); if (c) throw new Error("ffmpeg " + c); renameSync(tmp, out); }
await b.close(); srv.close(); console.log("DONE");
