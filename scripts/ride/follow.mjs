// scripts/ride/follow.mjs
// Rides for real, as far as the page can tell: a GPS that moves along the way while the forecast
// turns, on a phone. Says what did not work and takes pictures.
//   node scripts/ride/follow.mjs [folder]          SLOW=1 on a machine with a graphics card
import { chromium } from "playwright"; import { mkdir } from "node:fs/promises"; import { serve } from "./studio.mjs"; import { metFixture } from "../shots/fixture.mjs";
const R = process.env.REPO ?? "C:/Users/soura/projects/cph-wind/", OUT = process.argv[2] ?? "reports/ride/follow", srv = await serve([R + (process.env.DIST ?? "dist"), R + "public"]); await mkdir(OUT, { recursive: true });
const gpu = process.platform === "win32" ? ["--use-angle=d3d11", "--force_high_performance_gpu"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: [...gpu, "--ignore-gpu-blocklist"] }); let bad = 0;
const SLOW = +(process.env.SLOW ?? 1), ok = (what, yes, more = "") => { if (!yes) bad++; console.log(`${yes ? "ok  " : "FAIL"} ${what}${more === "" ? "" : ` (${more})`}`); };
const TRIP = "#s=55.6723,12.5912,Christianshavn&e=55.713,12.54,Bispebjerg", OLD = { speed: 10, dir: 200, gust: 15 }, NEW = { speed: 13, dir: 290, gust: 20 };

async function ride(name, act, { lang = "en-GB", wind0 = OLD, pick = 0, desk = false } = {}) {
  console.log(name); const ctx = await b.newContext({ ...(desk ? { viewport: { width: 1366, height: 768 } } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), locale: lang, permissions: ["geolocation"], geolocation: { latitude: 55.6723, longitude: 12.5912, accuracy: 6 } }), page = await ctx.newPage(), errs = [];
  page.setDefaultTimeout(60000 * SLOW); if (SLOW > 1) await page.addInitScript(() => { window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 700); });
  page.on("pageerror", (e) => errs.push(e.message.slice(0, 200))); let wind = wind0; await page.route("**/api/wind**", (r) => r.fulfill({ json: metFixture({ ...wind, cloud: 80, tempC: 5 }) })); await page.route(/sentry|vercel/, (r) => r.abort());
  await page.goto(`http://127.0.0.1:${srv.port}/index.html${TRIP}`); await page.waitForFunction(() => window.__ride?.probe().tiles >= 2); await page.waitForSelector(".way:not(.ghost)"); await page.waitForSelector(".hours:not(.wait)"); if (pick) await page.locator(".way:not(.ghost)").nth(pick).click();
  const line = () => page.evaluate(() => { const t = window.__ride.track, o = []; for (let i = 0; i < t.s.length; i++) o.push([t.s[i], t.pts[i * 2], t.pts[i * 2 + 1]]); return o; }), nap = (ms) => page.waitForTimeout(ms);
  const at = async (d, side = 0, l) => { l ??= await line(); let i = 1; while (i < l.length - 1 && l[i][0] < d) i++; const [a, c] = [l[i - 1], l[i]], L = Math.max(1e-6, c[0] - a[0]), f = (d - a[0]) / L, dx = (c[1] - a[1]) / L, dz = (c[2] - a[2]) / L; const x = a[1] + (c[1] - a[1]) * f - dz * side, z = a[2] + (c[2] - a[2]) * f + dx * side; return { longitude: 12.575 + x / (111320 * Math.cos((55.679 * Math.PI) / 180)), latitude: 55.679 - z / 111320 }; }; // the origin of src/ride/geo.ts
  const go = async (from, to, { l, step = 14, side = 0 } = {}) => { for (let d = from; d <= to; d += step) { await ctx.setGeolocation({ ...(await at(d, side, l)), accuracy: 6 }); await nap(350); } }, dist = () => page.evaluate(() => window.__ride.probe().dist), turnWind = async (w) => { wind = w; await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); }, shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
  const text = (s) => page.locator(s).innerText().then((t) => t.replace(/\s+/g, " ")), arrival = () => page.$$eval(".big", (q) => q[q.length - 1]?.querySelector("b")?.innerText ?? q[q.length - 1]?.innerText);
  await page.locator(desk ? ".acts .alt" : ".acts .go").first().click(); await page.waitForSelector(".dash"); await go(0, 120); await page.waitForFunction(() => window.__ride.probe().dist > 70);
  await act({ page, go, at, dist, turnWind, shot, text, arrival, line, nap, ctx }); ok("no errors", errs.length === 0, errs.slice(0, 3).join(" | ")); await ctx.close();
}
const only = process.env.ONLY?.split(","), run = (k, ...a) => (!only || only.includes(k) ? ride(...a) : null);

await run("yes", "the wind turns, and the rider says yes", async ({ page, go, dist, turnWind, shot, text, arrival, line, nap }) => {
  const l0 = await line(), d0 = await dist(); ok("the GPS moves the rider", d0 > 70 && d0 < 200, `${d0.toFixed(0)} m`); await nap(2500); ok("nothing is offered while the wind holds", !(await page.isVisible(".offer"))); await shot("1-before");
  await turnWind(NEW); await page.waitForSelector(".offer"); const t = await text(".offer"), a0 = await arrival(), l1 = await line(); ok("an easier way is offered", /saves \d+ min.* in \d+ m/.test(t), t); ok("the line has not moved", Math.abs(l1.at(-1)[0] - l0.at(-1)[0]) < 1); ok("nor has the rider", Math.abs((await dist()) - d0) < 60, `${d0.toFixed(0)} to ${(await dist()).toFixed(0)} m`); await nap(2500 * SLOW); await shot("2-offer");
  const d1 = await dist(); await page.locator(".offer .yes").click(); await page.waitForFunction((L) => Math.abs(window.__ride.track.lengthM - L) > 5, l1.at(-1)[0]); await nap(1200); const d2 = await dist(), a1 = await arrival(); ok("yes changes the line", !(await page.isVisible(".offer"))); ok("the rider stays where they are", Math.abs(d2 - d1) < 60, `${d1.toFixed(0)} to ${d2.toFixed(0)} m`); ok("and arrives earlier", a1 < a0, `${a0} to ${a1}`); await nap(1500 * SLOW); await shot("3-after-yes");
  await go(140, 520); await page.waitForFunction(() => window.__ride.probe().dist > 400).catch(() => {}); ok("and rides on along it", (await dist()) > 400, `${(await dist()).toFixed(0)} m`); ok("without being asked again", !(await page.isVisible(".offer"))); await shot("4-on-the-new-way");
});
await run("no", "the wind turns, and the rider stays", async ({ page, go, turnWind, text, line, nap, shot }) => {
  const l0 = await line(); await turnWind(NEW); await page.waitForSelector(".offer"); ok("asked in Danish", /sparer \d+ min.* om \d+ m/.test(await text(".offer")), await text(".offer")); await shot("5-desktop"); await page.locator(".offer button:not(.yes)").click(); ok("no puts the question away", !(await page.isVisible(".offer"))); await nap(1500); await turnWind({ ...NEW, speed: 13.1 }); await nap(3500); ok("and it is not asked again over the same", !(await page.isVisible(".offer"))); ok("the line is the rider's own", Math.abs((await line()).at(-1)[0] - l0.at(-1)[0]) < 1); await go(140, 260);
}, { lang: "da-DK", desk: true });
await run("late", "the rider never answers", async ({ page, go, turnWind, text, line }) => {
  const l0 = await line(); await turnWind(NEW); await page.waitForSelector(".offer"); const m = +(await text(".offer")).match(/in (\d+) m/)[1]; await go(130, 130 + m + 30); ok("the question goes when the turn has gone by", !(await page.isVisible(".offer")), `${m} m`); ok("the line is still the rider's own", Math.abs((await line()).at(-1)[0] - l0.at(-1)[0]) < 1);
});
await run("off", "the rider takes another street", async ({ page, go, line, nap, at, ctx, text }) => {
  const l0 = await line(), p = await at(300, 0, l0); for (let k = 1; k < 9; k++) { await ctx.setGeolocation({ latitude: p.latitude - 0.0002 * k, longitude: p.longitude - 0.00045 * k, accuracy: 6 }); await nap(700); }
  await page.waitForFunction((L) => window.__ride.track && Math.abs(window.__ride.track.lengthM - L) > 40, l0.at(-1)[0]); await nap(1500); const l1 = await line(); ok("a new way from where they are", Math.abs(l1.at(-1)[0] - l0.at(-1)[0]) > 40, `${l0.at(-1)[0].toFixed(0)} to ${l1.at(-1)[0].toFixed(0)} m, ${await text(".turn")}`); await go(0, 90); ok("and it is followed", !/Finding/.test(await text(".turn")), await text(".turn"));
});
await run("blind", "location is switched off, then on", async ({ page, ctx, dist, text, shot }) => {
  await page.locator(".dash button").last().click(); await page.waitForSelector(".acts .go"); await ctx.setGeolocation(null); await page.locator(".acts .go").click(); await page.waitForSelector(".dash"); await page.waitForFunction(() => /No position yet/.test(document.querySelector(".turn")?.innerText ?? ""));
  ok("it says so instead of searching for ever", /Is location switched on/.test(await text(".turn")), await text(".turn")); await shot("6-no-position"); await ctx.setGeolocation({ latitude: 55.6723, longitude: 12.5912, accuracy: 6 }); await page.waitForFunction(() => !/No position/.test(document.querySelector(".turn")?.innerText ?? "")); ok("and rides on by itself once there is one", (await dist()) < 80, await text(".turn"));
});
await b.close(); srv.close(); console.log(bad ? `${bad} FAILED` : "ALL OK"); process.exitCode = bad ? 1 : 0;
