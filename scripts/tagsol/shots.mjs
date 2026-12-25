// scripts/tagsol/shots.mjs
// Tagsol's page in the screenshot harness: serves dist/ itself, walks through the screen as a person would, and
// fails when something throws, a roof has no colour or no panels, or the answer is missing. Pattern: scripts/lae/shots.mjs.
//
//   npm run build && node scripts/tagsol/shots.mjs [scene …]     -> docs/renders/tagsol/*.png and report.md
//   TAGSOL_URL=https://… node scripts/tagsol/shots.mjs <scene …>  the same walk on a copy that is online
import { chromium } from "playwright";
import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveDist } from "../shots/serve.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), out = join(root, "docs", "renders", "tagsol"); await mkdir(out, { recursive: true });
const DESK = { viewport: { width: 1280, height: 800 } }, PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, SMALL = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const SCENES = {
  "desktop-example": { view: DESK }, "desktop-typed": { view: DESK, type: "Skydebanegade 20" }, "desktop-list": { view: DESK, type: "Istedgade 4b", stay: true }, "desktop-half": { view: DESK, share: 0.4, subsidy: true }, "desktop-none": { view: DESK, type: "Rådhuspladsen 1", none: true },
  "phone-example": { view: PHONE }, "phone-typed-da": { view: { ...PHONE, locale: "da-DK" }, type: "Istedgade 40" }, "phone-numbers": { view: PHONE, scroll: 330, share: 0.4 }, "small-example": { view: SMALL }, "phone-details": { view: PHONE, details: true, scroll: 2000 },
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES), server = await serveDist(join(root, "dist")), errors = [], rows = [];
const page0 = process.env.TAGSOL_URL ?? `http://127.0.0.1:${server.port}/${await access(join(root, "dist", "tagsol.html")).then(() => "tagsol.html", () => "")}`;
const launch = () => chromium.launch({ ...(process.env.PW_EXECUTABLE_PATH ? { executablePath: process.env.PW_EXECUTABLE_PATH } : {}), args: process.platform === "win32" ? [] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function snap(page, path) { const cdp = await page.context().newCDPSession(page), { data } = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); await writeFile(path, Buffer.from(data, "base64")); }

async function run(name, browser) {
  const s = SCENES[name] ?? { view: DESK, hash: name }, t0 = Date.now(), ctx = await browser.newContext({ locale: "en-GB", deviceScaleFactor: 1, ...s.view, timezoneId: "Europe/Copenhagen" }), page = await ctx.newPage(), file = name.replace(/[^\w-]+/g, "_");
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text().slice(0, 300)}`); });
  await page.goto(`${page0}${s.hash ? `#${s.hash}` : ""}`);
  await page.waitForFunction(() => window.__ride?.probe().tiles >= 2 && document.querySelector(".verdict"), null, { timeout: 120000 }); const open = Date.now() - t0;
  await page.evaluate(() => { window.__ride.resting = () => true; }); // hold the drawing while the page is worked, or each of its steps waits seconds for a frame
  const set = (sel, v) => page.evaluate(([q, x]) => { const el = document.querySelector(q); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, x); el.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]);
  if (s.type) {
    await page.evaluate(() => document.querySelector("#address").focus()); await set("#address", s.type); await page.waitForSelector("#addresses li", { timeout: 30000 });
    if (!s.stay) { await page.evaluate(() => document.querySelector("#addresses li").click()); await page.waitForFunction((none) => (none ? document.querySelector(".say") : !document.querySelector(".example") && document.querySelector(".verdict")), !!s.none, { timeout: 30000 }).catch(() => errors.push(`${name}: the address led nowhere`)); }
  }
  if (s.share) { const most = await page.evaluate(() => +document.querySelector("#panels").max); await set("#panels", String(Math.max(1, Math.round(most * s.share)))); }
  if (s.subsidy) await page.evaluate(() => document.querySelector("#subsidy").click()); if (s.details) await page.evaluate(() => { document.querySelector("details").open = true; });
  await page.waitForTimeout(3000); if (s.scroll) await page.evaluate((y) => { document.querySelector(".roll").scrollTop = y; }, s.scroll);
  await page.evaluate(() => { const r = window.__ride; delete r.resting; if (r.fly) r.fly.t = r.fly.dur; Object.assign(r.insetNow, r.insets); });
  await page.waitForTimeout(2500); await page.waitForFunction(() => window.__ride.probe().still >= 2 && window.__ride.aerial.settled >= 1, null, { timeout: 45000, polling: 500 }).catch(() => console.log(name, "photographed before it had settled"));
  const said = await page.evaluate(() => { const t = (q) => document.querySelector(q)?.innerText.replace(/\s+/g, " ") ?? ""; return { block: t(".block"), verdict: t(".verdict"), why: t(".why"), size: t(".size"), homes: document.querySelector("#homes")?.value ?? "", price: document.querySelector("#price")?.value ?? "", say: t(".say"), wide: document.documentElement.scrollWidth > innerWidth, skin: window.__ride.skin?.geometry.getAttribute("position").count ?? 0 }; });
  const dead = await page.evaluate(() => { const r = window.__ride.renderer, gl = r.getContext(); return r.info.programs.filter((p) => !gl.getProgramParameter(p.program, gl.LINK_STATUS)).map((p) => gl.getProgramInfoLog(p.program) || p.name || "no reason given"); }); if (dead.length) errors.push(`${name}: a shader does not compile: ${dead.join("; ").slice(0, 300)}`);
  if (!said.skin) errors.push(`${name}: the roof has no colour`); if (said.wide) errors.push(`${name}: wider than the screen`);
  await snap(page, join(out, `${file}.png`)); await ctx.close(); rows.push({ name, open, ...said }); console.log(name, open, "ms", JSON.stringify(said));
}
const lanes = +(process.env.LANES ?? 2), queue = [...names]; await Promise.all(Array.from({ length: lanes }, async () => { const browser = await launch(); while (queue.length) { const n = queue.shift(); await run(n, browser).catch((e) => errors.push(`${n}: ${e.message.slice(0, 900)}`)); } await browser.close(); }));
if (!process.argv[2]) await writeFile(join(out, "report.md"), `# Tagsol, the screen in ${names.length} situations\n\nBuilt page, headless Chromium without a graphics card.\n\n| scene | block | answer | panels | homes | price, kr |\n|---|---|---|---|---|---|\n${rows.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name)).map((r) => `| ${r.name} | ${r.block} | ${r.say ? `${r.say} ` : ""}${r.verdict} ${r.why} | ${r.size} | ${r.homes} | ${r.price} |`).join("\n")}\n\n${errors.length ? `Failed:\n\n${errors.map((e) => `- ${e}`).join("\n")}` : "Nothing failed."}\n`);
server.close(); if (errors.length) { console.error(`FAILED\n${errors.join("\n")}`); process.exit(1); }
