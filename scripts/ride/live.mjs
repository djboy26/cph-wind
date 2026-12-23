// scripts/ride/live.mjs
// Opens a deployed copy of the app with nothing faked: real wind, real search, real network.
//   node film/live.mjs "<link>" <folder for pictures>
import { chromium } from "playwright";
const [, , link, out] = process.argv, gpu = process.platform === "win32" ? ["--use-angle=d3d11", "--force_high_performance_gpu"] : [];
const b = await chromium.launch({ args: [...gpu, "--ignore-gpu-blocklist"] });
for (const phone of [false, true]) {
  const ctx = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "da-DK" } : { viewport: { width: 1440, height: 900 }, locale: "en-GB" }), page = await ctx.newPage(), errs = [], bad = [], w = phone ? "phone" : "desktop"; let bytes = 0, files = 0;
  page.on("pageerror", (e) => errs.push(e.message.slice(0, 200))); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); }); page.on("response", (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url().slice(0, 120)}`); });
  const cdp = await ctx.newCDPSession(page); await cdp.send("Network.enable"); cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; files++; });
  await page.goto(link); const t0 = Date.now(); await page.reload(); await page.waitForFunction(() => window.__ride?.probe().tiles >= 1, null, { timeout: 90000 }); console.log(w, "city on screen", Date.now() - t0, "ms;", (bytes / 1e6).toFixed(1), "MB so far,", files, "files");
  await page.waitForFunction(() => /m\/s/.test(document.body.innerText), null, { timeout: 20000 }); await page.waitForTimeout(3000); await page.screenshot({ path: `${out}/live-${w}-start.jpg`, type: "jpeg", quality: 90 });
  const pick = async (f, q) => { await page.click(`.field.${f} input`); await page.fill(`.field.${f} input`, q); await page.waitForSelector(".hits li:not(:has-text('position')):not(:has-text('location'))", { timeout: 15000 }); await page.waitForTimeout(900); const l = page.locator(".hits li").filter({ hasNotText: /Min position|My location/ }).first(); const s = (await l.innerText()).replace(/\s+/g, " "); await l.click(); return s; };
  console.log("  to:", await pick("to", "Refshaleøen")); console.log("  from:", await pick("from", "Frederiksberg Rådhus"));
  const t1 = Date.now(); await page.waitForSelector(".way:not(.ghost)", { timeout: 30000 }); console.log("  ways after", Date.now() - t1, "ms"); await page.waitForSelector(".hours:not(.wait)", { timeout: 20000 }); await page.waitForTimeout(4000);
  for (const c of await page.$$eval(".way:not(.ghost)", (q) => q.map((e) => e.innerText.replace(/\s+/g, " ")))) console.log("   ", c); await page.screenshot({ path: `${out}/live-${w}-plan.jpg`, type: "jpeg", quality: 90 });
  await page.locator(".acts button", { hasText: /Se turen|See the ride/ }).click(); await page.waitForSelector(".dash"); await page.waitForTimeout(9000); await page.screenshot({ path: `${out}/live-${w}-ride.jpg`, type: "jpeg", quality: 90 }); console.log("  tiles", await page.evaluate(() => window.__ride.probe().shown), "total", (bytes / 1e6).toFixed(1), "MB"); console.log("  errors:", errs.slice(0, 5).join(" | ") || "none", "| failed calls:", [...new Set(bad)].slice(0, 5).join(" | ") || "none");
  if (!phone) { const m = await ctx.newPage(); await m.goto(new URL("/map", link).href); await m.waitForTimeout(9000); await m.screenshot({ path: `${out}/live-map.jpg`, type: "jpeg", quality: 85 }); console.log("  flat map title:", await m.title()); await m.goto(new URL("/ride", link).href); await m.waitForTimeout(2500); console.log("  /ride title:", await m.title()); }
  await ctx.close();
}
await b.close(); console.log("LIVE DONE");
