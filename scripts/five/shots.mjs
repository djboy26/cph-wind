// scripts/five/shots.mjs
// The five map pages in the screenshot harness: serves dist/ itself, uses each page as a person would, and fails when
// something throws, the map never settles, or the page is wider than the screen. Pattern: scripts/tagsol/shots.mjs.
//   npm run build && node scripts/five/shots.mjs [scene …]   -> docs/renders/five/*.png and report.md     (DIST=… for another build)
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveDist } from "../shots/serve.mjs";
import { SCENES } from "./scenes.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), out = join(root, "docs", "renders", "five"), dist = process.env.DIST ?? join(root, "dist"); await mkdir(out, { recursive: true });
const DESK = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: +(process.env.SHARP ?? 1) }, PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const pick = process.argv.slice(2), names = Object.keys(SCENES).filter((n) => !pick.length || pick.some((p) => n.startsWith(p))), server = await serveDist(dist), errors = [], rows = [];
async function run(name, browser) {
  const s = SCENES[name], ctx = await browser.newContext({ locale: "en-GB", timezoneId: "Europe/Copenhagen", reducedMotion: "reduce", ...(name.includes("phone") ? PHONE : DESK) }), page = await ctx.newPage(), t0 = Date.now();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); page.on("console", (m) => { if (m.type() === "error") errors.push(`${name}: ${m.text().slice(0, 300)}`); });
  await page.goto(`http://127.0.0.1:${server.port}/${name.split("-")[0]}.html`);
  if (!s.still) await page.waitForFunction(() => window.__five?.settled, null, { timeout: 90000 }); const open = Date.now() - t0;
  if (s.act) { await s.act(page); await page.waitForTimeout(800); }
  await page.waitForTimeout(s.wait ?? 1500);
  const said = await page.evaluate(() => ({ answer: (document.querySelector("[aria-live]")?.innerText ?? "").replace(/\s+/g, " ").slice(0, 260), wide: document.documentElement.scrollWidth > innerWidth, cut: [...document.querySelectorAll(".page h1, .page h2, .page p, .page button, .page label")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest("dialog") && !e.closest(".scroll") && (r.right > innerWidth + 1 || r.left < -1 || (!location.pathname.includes("five.html") && r.bottom > innerHeight + 1)); }).map((e) => e.innerText.slice(0, 40)) }));
  if (said.wide) errors.push(`${name}: wider than the screen`); if (said.cut.length) errors.push(`${name}: outside the screen: ${said.cut.join(" | ")}`);
  await page.screenshot({ path: join(out, `${name}.png`) }); await ctx.close(); rows.push({ name, open, ...said }); console.log(name, open, "ms", said.answer);
}
const queue = [...names]; await Promise.all(Array.from({ length: +(process.env.LANES ?? 3) }, async () => { const browser = await chromium.launch({ args: process.platform === "win32" ? [] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); while (queue.length) { const n = queue.shift(); await run(n, browser).catch((e) => errors.push(`${n}: ${e.message.slice(0, 600)}`)); } await browser.close(); }));
if (!pick.length) await writeFile(join(out, "report.md"), `# Five map pages, ${names.length} scenes\n\nBuilt pages, headless Chromium without a graphics card, so the times are far slower than on a real machine.\n\n| scene | ready, ms | what the page says |\n|---|---|---|\n${rows.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name)).map((r) => `| ${r.name} | ${r.open} | ${r.answer.replace(/\|/g, "/")} |`).join("\n")}\n\n${errors.length ? `Failed:\n\n${errors.map((e) => `- ${e}`).join("\n")}` : "Nothing failed."}\n`);
server.close(); if (errors.length) { console.error(`FAILED\n${errors.join("\n")}`); process.exit(1); }
