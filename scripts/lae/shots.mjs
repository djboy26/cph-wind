// scripts/lae/shots.mjs
// Læ's page in the screenshot harness: serves dist/ itself, fixes the clock and the weather, walks through
// the screen as a person would, and fails when something throws or a promise of the page is not kept.
//
//   npm run build && node scripts/lae/shots.mjs [scene …]     -> docs/renders/lae/*.png and report.md
//   LAE_URL=https://… node scripts/lae/shots.mjs <scene …>    the same walk on a copy that is online
import { chromium } from "playwright";
import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveDist } from "../shots/serve.mjs";
import { metFixture } from "../shots/fixture.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), out = join(root, "docs", "renders", "lae"); await mkdir(out, { recursive: true });
const NORREPORT = { latitude: 55.68325, longitude: 12.57145 }, AMAGER = { latitude: 55.63, longitude: 12.6 };
const DESK = { viewport: { width: 1280, height: 800 } }, PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, SMALL = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const winter = { at: "2026-12-25T11:00:00Z", cloud: 20, tempC: 3, humidity: 80, symbol: "fair_day", speed: 6, dir: 230, gust: 10 }, may = { at: "2026-05-14T11:00:00Z", cloud: 20, tempC: 14, humidity: 55, symbol: "fair_day", speed: 6, dir: 260, gust: 10 }, grey = { ...winter, cloud: 100, symbol: "cloudy" }, night = { ...winter, at: "2026-12-25T19:00:00Z" };
const SCENES = {
  "desktop-winter": { view: DESK, day: winter }, "desktop-winter-near": { view: DESK, day: winter, gps: NORREPORT, near: 3 }, "desktop-may": { view: DESK, day: may }, "desktop-may-near": { view: DESK, day: may, gps: NORREPORT, near: 3 }, "desktop-may-visit": { view: DESK, day: may, gps: NORREPORT, near: 3, visit: true },
  "phone-may": { view: PHONE, day: may }, "phone-may-near": { view: PHONE, day: may, gps: NORREPORT, near: 3 }, "phone-may-evening": { view: PHONE, day: may, gps: NORREPORT, near: 3, slide: 24 }, "small-may-near": { view: SMALL, day: may, gps: NORREPORT, near: 3 }, "phone-grey-da": { view: { ...PHONE, locale: "da-DK" }, day: grey, gps: NORREPORT, near: 3 },
  "phone-denied": { view: PHONE, day: may, deny: true, near: 0 }, "phone-outside": { view: PHONE, day: may, gps: AMAGER, near: 0 }, "phone-night": { view: PHONE, day: night }, "desktop-no-forecast": { view: DESK, day: may, lost: true }, "desktop-example": { view: DESK, day: winter, hash: "#may" }, "desktop-to-may": { view: DESK, day: winter, gps: NORREPORT, near: 3, flip: true },
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES), server = await serveDist(join(root, "dist")), errors = [], rows = [];
/** `npm run build:lae` puts the page at the root, the whole build at lae.html. */
const page0 = process.env.LAE_URL ?? `http://127.0.0.1:${server.port}/${await access(join(root, "dist", "lae.html")).then(() => "lae.html", () => "")}`;
/** One browser a lane: a browser draws all its pages on one thread, and that is where the time goes. */
const launch = () => chromium.launch({ ...(process.env.PW_EXECUTABLE_PATH ? { executablePath: process.env.PW_EXECUTABLE_PATH } : {}), args: process.platform === "win32" ? [] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

/** A click without Playwright's wait for two steady frames, which a software renderer never gives. */
const press = (page, q) => page.evaluate((sel) => document.querySelector(sel).click(), q);

/** Straight from the browser, as in scripts/shots.mjs: Playwright's own full-page shot leaves the canvas out on a phone-sized page. */
async function snap(page, path) { const cdp = await page.context().newCDPSession(page), { data } = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); await writeFile(path, Buffer.from(data, "base64")); }

async function run(name, browser) {
  const s = SCENES[name], t0 = Date.now(), ctx = await browser.newContext({ locale: "en-GB", deviceScaleFactor: 1, ...s.view, timezoneId: "Europe/Copenhagen", geolocation: s.gps, permissions: s.deny ? [] : ["geolocation"] }), page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text().slice(0, 300)}`); });
  await page.clock.setFixedTime(new Date(s.day.at)); await page.route("**/api/wind**", (r) => (s.lost ? r.fulfill({ status: 503, body: "away" }) : r.fulfill({ json: metFixture(s.day) })));
  await page.goto(`${page0}${s.hash ?? ""}`);
  await page.waitForFunction(() => window.__ride?.probe().tiles >= 2 && document.querySelector(".scale div span"), null, { timeout: 120000 }); const open = Date.now() - t0;
  await page.evaluate(() => { window.__ride.resting = () => true; }); // hold the drawing while the page is worked, or each of its steps waits seconds for a frame
  if (s.near !== undefined) { await press(page, ".near"); await page.waitForSelector(s.near ? ".picks li" : ".say", { timeout: 45000 }); const n = await page.locator(".picks li").count(); if (n !== s.near) errors.push(`${name}: ${n} places shown, ${s.near} expected`); }
  if (s.slide) await page.evaluate((n) => { const q = document.querySelector(".when input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(q, n); q.dispatchEvent(new Event("input", { bubbles: true })); }, s.slide);
  if (s.flip) { await page.evaluate(() => { [...document.querySelectorAll("footer .link")].at(-1).click(); }); await page.waitForFunction(() => /Example/.test(document.querySelector(".hour")?.innerText ?? "") && window.__ride?.probe().tiles >= 2, null, { timeout: 60000 }); }
  if (s.visit) await press(page, ".picks li button");
  await page.waitForTimeout(900);
  // Without a graphics card a frame takes seconds: end the camera's flight at once, then give the picture time to come to rest (photo in, two passes averaged).
  await page.evaluate(() => { const r = window.__ride; delete r.resting; if (r.fly) r.fly.t = r.fly.dur; Object.assign(r.insetNow, r.insets); });
  await page.waitForTimeout(2500); await page.waitForFunction(() => window.__ride.probe().still >= 2 && window.__ride.aerial.settled >= 1, null, { timeout: 45000, polling: 500 }).catch(() => page.evaluate(() => { const r = window.__ride, p = r.probe(); return JSON.stringify({ still: p.still, settled: r.aerial.settled, ready: r.ready, calls: p.calls, D: Math.round(r.camera.position.distanceTo(r.controls.target)) }); }).then((q) => console.log(name, "photographed before it had settled", q)));
  const said = await page.evaluate(() => ({ time: document.querySelector(".hour")?.innerText.replace(/\s+/g, " "), scale: document.querySelector(".scale div")?.innerText.replace(/\s+/g, " "), sun: document.querySelector("footer p")?.innerText, picks: [...document.querySelectorAll(".picks li")].map((l) => l.innerText.replace(/\s+/g, " ")).join(" | "), wide: document.documentElement.scrollWidth > innerWidth }));
  // The engine does not ask whether a shader compiled, so a broken one just draws nothing: ask here.
  const dead = await page.evaluate(() => { const r = window.__ride.renderer, gl = r.getContext(); return r.info.programs.filter((p) => !gl.getProgramParameter(p.program, gl.LINK_STATUS)).map((p) => gl.getProgramInfoLog(p.program) || p.name || "no reason given"); }); if (dead.length) errors.push(`${name}: a shader does not compile: ${dead.join("; ").slice(0, 300)}`);
  if (!(await page.evaluate(() => window.__ride.bands?.length === 2 && window.__ride.at?.array.some((v) => v >= 0)))) errors.push(`${name}: no pavement has a colour`);
  if (/Example/.test(said.time) && (await page.evaluate(() => window.__ride.season)) !== "leaf") errors.push(`${name}: bare trees in May`);
  if (said.wide) errors.push(`${name}: wider than the screen`); await snap(page, join(out, `${name}.png`)); await ctx.close(); rows.push({ name, open, ...said }); console.log(name, open, "ms", JSON.stringify(said));
}
const lanes = +(process.env.LANES ?? 2), queue = [...names]; await Promise.all(Array.from({ length: lanes }, async () => { const browser = await launch(); while (queue.length) { const n = queue.shift(); await run(n, browser).catch((e) => errors.push(`${n}: ${e.message.slice(0, 900)}`)); } await browser.close(); }));
if (!process.argv[2]) await writeFile(join(out, "report.md"), `# Læ, the screen in ${names.length} situations\n\nBuilt page, headless Chromium without a graphics card, clock and weather fixed.\n\n| scene | time shown | colour scale | sun line | places |\n|---|---|---|---|---|\n${rows.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name)).map((r) => `| ${r.name} | ${r.time} | ${r.scale} | ${r.sun} | ${r.picks.replaceAll("|", "/")} |`).join("\n")}\n\n${errors.length ? `Failed:\n\n${errors.map((e) => `- ${e}`).join("\n")}` : "Nothing failed."}\n`);
server.close(); if (errors.length) { console.error(`FAILED\n${errors.join("\n")}`); process.exit(1); }
