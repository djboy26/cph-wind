// scripts/ride/shots.mjs
// Pictures of the 3D ride from dist/, with the wind fixed: node scripts/ride/shots.mjs <outdir> [name,name]
// The page's own loop is stopped and frames are stepped by hand, so a machine without a GPU
// draws only the frames that are kept. Fails when tiles, arrows or the route are missing.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { serveDist } from "../shots/serve.mjs";
import { metFixture } from "../shots/fixture.mjs";

const out = process.argv[2] ?? "docs/renders/ride", only = process.argv[3]?.split(",");
const W = +(process.env.W ?? 1280), H = +(process.env.H ?? 720);
// Each view names its own moment: the light follows from the date, the hour and the weather.
const NIGHT = { at: "2026-12-23T00:30:00Z", cloud: 35, tempC: 3, humidity: 88 }, NOON = { at: "2026-12-23T11:30:00Z", cloud: 25, tempC: 4 }, GREY = { at: "2026-12-23T10:30:00Z", cloud: 100, tempC: 5, humidity: 92 }, RAIN = { at: "2026-12-23T16:00:00Z", cloud: 100, tempC: 6, humidity: 96, rainNow: 1.6, symbol: "rain" }, JUNE = { at: "2026-06-20T07:00:00Z", cloud: 20, tempC: 17 }, DAWN = { at: "2026-12-23T07:10:00Z", cloud: 40, tempC: 1 };
const VIEWS = [
  { name: "over-night", w: NIGHT }, { name: "ride-night", w: NIGHT, at: 420 }, { name: "bridge-night", w: NIGHT, at: 0.93 },
  { name: "over-noon", w: NOON }, { name: "ride-noon", w: NOON, at: 420 }, { name: "bridge-noon", w: NOON, at: 0.93 },
  { name: "over-grey", w: GREY }, { name: "ride-grey", w: GREY, at: 420 },
  { name: "ride-rain", w: RAIN, at: 420 }, { name: "over-dawn", w: DAWN }, { name: "ride-june", w: JUNE, at: 1000 }, { name: "over-june", w: JUNE },
  { name: "close-noon", w: NOON, cam: [12.5795, 55.6770, 330, 12.5835, 55.6795] },
].filter((v) => !only || only.includes(v.name));
await mkdir(out, { recursive: true });
const srv = await serveDist("dist");
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let bad = 0;
for (const w of [...new Set(VIEWS.map((v) => v.w))]) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.clock.setFixedTime(new Date(w.at));
  page.on("pageerror", (e) => { console.log("PAGE ERROR", e.message); bad++; });
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/GPU stall|swiftshader|net::ERR/i.test(m.text())) console.log(m.type(), m.text().slice(0, 1500)); });
  await page.route("**/api/wind**", (r) => r.fulfill({ json: metFixture({ speed: +(process.env.WIND ?? 7), dir: +(process.env.DIR ?? 245), gust: 12, ...w }) }));
  await page.route(/photon|sentry|vercel/, (r) => r.abort());
  await page.goto(`http://127.0.0.1:${srv.port}/ride.html`);
  await page.waitForFunction(() => window.__ride, null, { timeout: 60000 });
  await page.evaluate(() => window.__ride.stop());
  await page.waitForFunction(() => { const p = window.__ride.probe(); return p.tiles >= p.of && p.of > 1 && p.field; }, null, { timeout: 100000 });
  await page.waitForSelector(".option", { timeout: 120000 });
  for (const v of VIEWS.filter((q) => q.w === w)) {
    const t0 = Date.now();
    if (v.at !== undefined) {
      await page.evaluate(() => window.__ride.mode === "ride" || document.querySelector(".go").click());
      await page.evaluate((at) => { const e = window.__ride; const L = e.track.lengthM; e.seek(at <= 1 ? at * L : at); e.speed = 4.6; e.blend = 1; for (let i = 0; i < 40; i++) e.frame(0.05, false); }, v.at);
    } else if (v.cam) {
      await page.evaluate(([lon, lat, y, lon2, lat2]) => { const e = window.__ride, k = 111320, q = Math.cos(55.679 * Math.PI / 180); e.fly = null; e.camera.position.set((lon - 12.575) * k * q, y, -(lat - 55.679) * k); e.controls.target.set((lon2 - 12.575) * k * q, 0, -(lat2 - 55.679) * k); for (let i = 0; i < 12; i++) e.frame(0.05, false); }, v.cam);
    } else await page.evaluate(() => { const e = window.__ride; e.frameRoute(true); for (let i = 0; i < 12; i++) e.frame(0.05, false); });
    await page.waitForTimeout(900); // the wind worker answers with the lattice for this view
    const p = await page.evaluate(() => { const e = window.__ride; for (let i = 0; i < 30; i++) e.frame(0.05, false); e.frame(0.02); return e.probe(); });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/${v.name}.jpg`, type: "jpeg", quality: 90 });
    const arrows = p.arrows.reduce((a, [, n]) => a + n, 0); if (!arrows) bad++;
    console.log(v.name, JSON.stringify(p), ((Date.now() - t0) / 1000).toFixed(1) + " s");
  }
  await page.close();
}
await browser.close(); srv.close();
console.log(bad ? `FAIL (${bad})` : "PASS"); process.exitCode = bad ? 1 : 0;
