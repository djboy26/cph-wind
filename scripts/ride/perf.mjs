// scripts/ride/perf.mjs
// How fast the 3D page is on this machine's GPU: what it loads, when the city stands, and what a
// frame costs from above and on the street, on a desktop and on a phone-sized screen.
//   node film/perf.mjs <out dir> [label]      (roots as in film.mjs; REPO overrides the checkout)
import { chromium } from "playwright"; import { mkdirSync, writeFileSync } from "node:fs"; import { serve } from "./studio.mjs"; import { metFixture } from "../shots/fixture.mjs";
const [out = "perf", label = "now"] = process.argv.slice(2), R = process.env.REPO ?? "C:/Users/soura/projects/cph-wind/", PAGE = process.env.PAGE ?? "/ride.html"; mkdirSync(out, { recursive: true });
const srv = await serve([R + "reports/ride/" + (process.env.DIST ?? "dist"), R + "reports/ride/site", R + "reports/ride", R + "public"]);
const gpu = process.platform === "win32" ? ["--use-angle=d3d11", "--force_high_performance_gpu"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const VIEWS = { desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } };
const DAYS = { winter: { at: "2026-12-23T13:00:00Z", cloud: 90, tempC: 3, humidity: 84, symbol: "cloudy", speed: 8, dir: 230, gust: 13 }, evening: { at: "2026-12-23T17:30:00Z", cloud: 40, tempC: 1, humidity: 80, symbol: "partlycloudy_night", speed: 7, dir: 250, gust: 11 }, summer: { at: "2026-06-18T14:20:00Z", cloud: 30, tempC: 19, humidity: 58, symbol: "partlycloudy_day", speed: 7, dir: 250, gust: 11 }, snow: { at: "2026-02-11T13:00:00Z", cloud: 100, tempC: -2, humidity: 92, symbol: "snow", rainNow: 1.3, speed: 11, dir: 200, gust: 17 } };
const rows = [];
for (const [vn, dn] of (process.env.CASES ?? "desktop:winter,desktop:evening,phone:winter,phone:evening").split(",").map((q) => q.split(":"))) {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: [...gpu, "--ignore-gpu-blocklist", "--enable-precise-memory-info"] }), ctx = await b.newContext(VIEWS[vn]), page = await ctx.newPage(); let bytes = 0, n = 0;
  page.on("response", async (r) => { try { const q = (await r.body()).length; bytes += q; n++; } catch { /* gone */ } }); page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.clock.setFixedTime(new Date(DAYS[dn].at)); await page.route("**/api/wind**", (r) => r.fulfill({ json: metFixture(DAYS[dn]) })); await page.route(/sentry|vercel/, (r) => r.abort());
  const t0 = Date.now(); await page.goto(`http://127.0.0.1:${srv.port}${PAGE}${process.env.HASH ?? ""}`); await page.waitForFunction(() => window.__ride, null, { timeout: 60000 });
  const stands = page.waitForFunction(() => { const p = window.__ride.probe(); return p.tiles >= p.of && p.of > 1 && p.field; }, null, { timeout: 180000 }).then(() => Date.now() - t0);
  const plan = page.waitForSelector(".option, .way:not(.ghost)", { timeout: 180000 }).then(() => Date.now() - t0).catch(() => null);
  const row = { view: vn, day: dn, cityMs: await stands, routesMs: await plan, MB: 0, files: 0 }; row.MB = +(bytes / 1048576).toFixed(1); row.files = n;
  await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/${label}-${vn}-${dn}-plan.jpg`, type: "jpeg", quality: 88 });
  const cost = (move) => page.evaluate(async (move) => { const e = window.__ride, gl = e.renderer.getContext(), px = new Uint8Array(4), t = []; e.stop(); for (let i = 0; i < 70; i++) { const a = performance.now(); if (move) { e.camera.position.x += 2; e.controls.target.x += 2; } e.frame(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 9) t.push(performance.now() - a); if (i % 10 === 0) await new Promise((r) => setTimeout(r)); } t.sort((x, y) => x - y); const p = e.probe(); return { p50: +t[30].toFixed(1), p95: +t[56].toFixed(1), calls: p.calls, Mtri: +(p.triangles / 1e6).toFixed(2), heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576) }; }, move);
  row.above = await cost(true); if (PAGE !== "/ride.html") { await page.waitForTimeout(800); await page.evaluate(() => { for (let i = 0; i < 80; i++) window.__ride.frame(1 / 30); }); row.resting = await cost(false); }
  await page.evaluate(async () => { const e = window.__ride; e.arm?.(true); e.setMode("ride"); e.blend = 1; e.seek(400); e.speed = 4; if (e.arm) for (let k = 0; k < 400 && e.streetsReady < 1; k++) await new Promise((r) => { e.frame(1 / 60); setTimeout(r, 25); }); for (let i = 0; i < 60; i++) e.frame(1 / 30, false); }); row.street = await cost();
  await page.evaluate(() => { const e = window.__ride; for (let i = 0; i < 4; i++) e.frame(1 / 60); }); await page.screenshot({ path: `${out}/${label}-${vn}-${dn}-street.jpg`, type: "jpeg", quality: 88 });
  rows.push(row); console.log(JSON.stringify(row)); await b.close();
}
writeFileSync(`${out}/${label}.json`, JSON.stringify(rows, null, 1)); srv.close(); console.log("DONE");
