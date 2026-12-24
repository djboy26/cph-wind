// scripts/ride/studio.mjs
// Opens the built ride page on a machine with a GPU, its clock stopped and the weather fixed, ready
// to be filmed frame by frame. Used by film.mjs and by still tests.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { metFixture } from "../shots/fixture.mjs";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
/** Serves the first root that has the file. */
export const serve = (roots) => new Promise((ok) => {
  const s = createServer(async (q, r) => {
    const p = decodeURIComponent(new URL(q.url, "http://x").pathname);
    for (const root of roots) { const f = normalize(join(root, p)); if (!f.startsWith(normalize(root))) break; try { if (!(await stat(f)).isFile()) continue; const b = await readFile(f); r.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream" }); r.end(b); return; } catch { /* next root */ } }
    r.writeHead(404); r.end();
  });
  s.listen(0, "127.0.0.1", () => ok({ port: s.address().port, close: () => s.close() }));
});

/** Weather and hour of the film: an ordinary windy June afternoon, the sun across the streets. */
export const MOMENT = { at: "2026-06-18T14:20:00Z", cloud: 30, tempC: 19, humidity: 58, symbol: "partlycloudy_day", speed: 7.2, dir: 250, gust: 11.5 };

export async function studio({ roots, width = 1280, height = 720, scale = 1.5, hash = "", rich = null, sky, look = {}, moment = MOMENT, log = console.log }) {
  const srv = await serve(roots), gpu = process.platform === "win32" ? ["--use-angle=d3d11", "--force_high_performance_gpu"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: [...gpu, "--ignore-gpu-blocklist", "--disable-gpu-watchdog"] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.clock.setFixedTime(new Date(moment.at));
  page.on("pageerror", (e) => log("PAGE ERROR", e.message)); page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/GPU stall|net::ERR|404/i.test(m.text())) log(m.type(), m.text().slice(0, 1800)); });
  await page.addInitScript((r) => { window.__rich = r; }, rich);
  await page.route("**/api/wind**", (r) => r.fulfill({ json: metFixture(moment) })); await page.route(/sentry|vercel/, (r) => r.abort());
  await page.goto(`http://127.0.0.1:${srv.port}/ride.html${hash}`); await page.waitForFunction(() => window.__ride, null, { timeout: 60000 }); await page.evaluate(() => window.__ride.stop());
  await page.waitForFunction(() => { const p = window.__ride.probe(); return p.tiles >= p.of && p.of > 1 && p.field && p.photos; }, null, { timeout: 180000 });
  log("gpu", await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"), e = g.getExtension("WEBGL_debug_renderer_info"); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; }));
  log("sky", JSON.stringify(await page.evaluate(([s, l]) => window.__ride.startFilm(s, l), [sky, look])));
  return { page, close: async () => { await browser.close(); srv.close(); } };
}
