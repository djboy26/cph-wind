// scripts/ride/film.mjs
// The pitch film's pictures: one ride right across Copenhagen, planned twice (now and two hours
// later, when the wind has turned) and ridden. Writes numbered plates without any text,
// and what the app knew at each of them; compose.mjs puts the interface on top.
//   node film/film.mjs <outdir> [from] [to] [step] [samples]
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { studio } from "./studio.mjs";
import { FPS, SCENES, TOTAL, NOW, LATER, FROM, TO, RICH, WEATHER, SKY, LOOK } from "./script.mjs";

const [out = "plates", from = 0, to = TOTAL, step = 1, samples = 20] = process.argv.slice(2).map((v, i) => (i ? +v : v));
const R = process.env.REPO ?? "C:/Users/soura/projects/cph-wind/";
mkdirSync(out, { recursive: true });
const s = await studio({ roots: [R + "reports/ride/dist", R + "reports/ride/site", R + "reports/ride", R + "public"], rich: RICH, hash: `#s=${FROM[1]},${FROM[0]}&e=${TO[1]},${TO[0]}`, sky: SKY, look: { samples, ...LOOK }, moment: { ...WEATHER, speed: NOW.speedMs, dir: NOW.directionDeg, gust: NOW.gustMs } }), { page } = s;
await page.waitForSelector(".option", { timeout: 90000 });
// Plan the same ride in both winds with the app's own planner, then give every way found the wind of both hours.
const plans = await page.evaluate(async ([now, later]) => {
  const e = window.__ride, wait = (ms) => new Promise((r) => setTimeout(r, ms)), plan = async (w) => { window.__replan(w); for (let i = 0; i < 400 && !(window.__plan.wind?.directionDeg === w.directionDeg && window.__plan.wind?.speedMs === w.speedMs); i++) await wait(50); await wait(400); return window.__plan.options; };
  const first = await plan(now), then = await plan(later), track = window.__plan.track;
  const resist = (v, h) => 0.5 * 1.225 * 0.4 * (v + h) * Math.abs(v + h) + 0.005 * 90 * 9.81, power = resist(5, 0) * 5, steady = (h) => { let a = 0.01, b = 30; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (resist(m, h) * m > power) b = m; else a = m; } return (a + b) / 2; }; // src/ride/physics.ts
  const same = (a, b) => a.path.nodes.length === b.path.nodes.length && a.path.nodes.every((n, i) => n === b.path.nodes[i]);
  window.__late = then.map((r) => track(r, later)); window.__now = then.map((r) => track(r, now)); e.setWindFilm = e.setWind.bind(e);
  const facts = (t) => { let T = 0, E = 0, H = 0; const at = [0]; for (let i = 0; i + 1 < t.s.length; i++) { const L = t.s[i + 1] - t.s[i], h = t.head[i]; T += L / steady(h); E += resist(5, h) * L; H += h * L; at.push(T); } const n = 80, strip = [], clock = []; for (let k = 0; k < n; k++) { const a = (k / n) * t.lengthM, b = ((k + 1) / n) * t.lengthM; let q = 0, x = 0, l = 0; for (q = 0; q + 1 < t.s.length; q++) { const o = Math.min(b, t.s[q + 1]) - Math.max(a, t.s[q]); if (o > 0) { x += t.head[q] * o; l += o; } } strip.push(+(x / l).toFixed(2)); let z = 0; while (z + 1 < t.s.length && t.s[z + 1] < a) z++; clock.push(+at[z].toFixed(1)); } clock.push(+T.toFixed(1)); return { timeS: T, workJ: E, headMs: H / t.lengthM, strip, clock, lengthM: t.lengthM }; };
  return then.map((r, i) => ({ kind: r.kind, distanceM: r.metrics.distanceM, firstRank: first.findIndex((q) => same(q, r)), now: facts(window.__now[i]), later: { ...facts(window.__late[i]), appTimeS: r.metrics.timeS }, street: [...new Set(window.__late[i].street)].filter(Boolean) }));
}, [NOW, LATER]);
writeFileSync(`${out}/plans.json`, JSON.stringify(plans, null, 1)); console.log(plans.map((p) => `${p.kind} ${(p.distanceM / 1000).toFixed(2)} km, rank at 16: ${p.firstRank}; head ${p.now.headMs.toFixed(2)} -> ${p.later.headMs.toFixed(2)}; ${(p.now.timeS / 60).toFixed(1)} -> ${(p.later.timeS / 60).toFixed(1)} min; ${(p.later.workJ / 1000).toFixed(0)} kJ`).join("\n"));
await page.addStyleTag({ content: ".ride > *:not(.stage){visibility:hidden!important}" });
// Finding the cycle track beside eight kilometres of street takes a while, so it is kept beside the plates.
const laneFile = `${out}/../lane-${Math.round(plans[0].later.lengthM * 10)}.json`, known = existsSync(laneFile) ? JSON.parse(readFileSync(laneFile, "utf8")) : null;
const lane = await page.evaluate((known) => { const e = window.__ride; e.setRoute(window.__late[0]); if (known) { e.lane = Float32Array.from(known); e.drawRoute(e.track); } else e.findLane(); console.log("cleared", e.clearWay(2.6)); return Array.from(e.lane); }, known);
if (!known) writeFileSync(laneFile, JSON.stringify(lane)); console.log("lane", lane.length, known ? "kept" : "found");
await page.evaluate(([scenes, now, later, from, to]) => {
  const e = window.__ride, k = 111320, q = Math.cos(55.679 * Math.PI / 180), xz = (o, a) => [(o - 12.575) * k * q, -(a - 55.679) * k], V = e.camera.position.constructor, c = e.camera, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }, lin = (t, a, b) => clamp((t - a) / (b - a), 0, 1), mix = (a, b, t) => a + (b - a) * t;
  e.updateLattice = () => {}; e.controls.update = () => {}; e.controls.enableDamping = false; e.fly = null; e.tune.uHaze.value = 0.00003;
  const lattice = (id, pitch, x, z, r) => e.send({ type: "lattice", id, pitch, box: [x - r, z - r, x + r, z + r] });
  const lane = e.lane, own = Float32Array.from(lane); console.log("streets", [...new Set(window.__late[0].street)].join(", "));
  /** A camera key: lon, lat, height of the eye; lon, lat, height of what it looks at; lens. */
  const K = (o, a, y, o2, a2, y2, fov) => { const p = xz(o, a), t = xz(o2, a2); return [p[0], y, p[1], t[0], y2, t[1], fov]; };
  /** Smooth path through keys (monotone in time, no overshoot at the ends). */
  const path = (keys) => (t) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const [t0, a] = keys[i], [t1, b] = keys[i + 1], u = clamp((t - t0) / (t1 - t0), 0, 1), h = t1 - t0, pa = keys[Math.max(0, i - 1)], nb = keys[Math.min(keys.length - 1, i + 2)]; return a.map((v, j) => { const m0 = i ? (b[j] - pa[1][j]) / (t1 - pa[0]) : 0, m1 = i < keys.length - 2 ? (nb[1][j] - a[j]) / (nb[0] - t0) : 0, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * v + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * b[j] + (u3 - u2) * h * m1; }); };
  const put = (v) => { c.position.set(v[0], v[1], v[2]); c.lookAt(v[3], v[4], v[5]); c.fov = v[6]; c.updateProjectionMatrix(); e.controls.target.set(v[3], v[4], v[5]); e.film.focus.set(v[3], v[4], v[5]); };
  /** The rider's line, averaged over a stretch, so the camera never twitches. */
  const soft = (d, w) => { let x = 0, z = 0, n = 0; for (let i = -6; i <= 6; i++) { const p = e.along(clamp(d + (i / 6) * w, 0.5, e.track.lengthM - 0.5)), g = 1 - Math.abs(i) / 8; x += p.x * g; z += p.z * g; n += g; } return { x: x / n, z: z / n }; };
  const chase = (d, o) => { const at = soft(d, 7), a = soft(d - 12, 16), b = soft(d + 16, 16); let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz); dx /= l; dz /= l; const cy = Math.cos(o.yaw ?? 0), sy = Math.sin(o.yaw ?? 0), ex = dx * cy - dz * sy, ez = dx * sy + dz * cy; return [at.x - ex * o.back + -dz * (o.side ?? 0), o.up, at.z - ez * o.back + dx * (o.side ?? 0), at.x + dx * (o.ahead ?? 5), o.aim ?? 1.1, at.z + dz * (o.ahead ?? 5), o.fov ?? 38]; };
  const mixKeys = (a, b, u) => a.map((v, i) => mix(v, b[i], u));
  const F = { t: 0, scene: null, chase, path, put, K, sm, lin, mix, lattice, soft, mixKeys, clamp, xz, wind: null, own, NOW: now, LATER: later, nowTracks: window.__now, lateTracks: window.__late, shortest: window.__late.reduce((m, t, i, a) => (t.lengthM < a[m].lengthM ? i : m), 0) };
  F.far = (t) => 3380 + 3150 * sm(lin(t, -1.0, 10.0));
  F.along = (e) => { const c = e.arrows.get("city"), a = xz(...from), b = xz(...to); if (c) { c.u.uAlong.value.set(a[0], a[1], b[0], b[1]); c.u.uBand.value.set(1100, 2300); } return c; };
  /** From behind the rider, up and round, to a view back over the way just ridden. */
  F.lookBack = (from, to, about, u) => { const pol = (v) => [Math.atan2(v[2] - about[1], v[0] - about[0]), Math.hypot(v[0] - about[0], v[2] - about[1])], a = pol(from), b = pol(to); let w = b[0] - a[0]; w = Math.atan2(Math.sin(w), Math.cos(w)); const g = (p, q, k) => p * Math.pow(q / p, k), th = a[0] + w * sm(lin(u, 0.18, 1)), r = g(a[1], b[1], u), s = Math.pow(u, 3.2); return [about[0] + Math.cos(th) * r, g(from[1], to[1], Math.pow(u, 0.52)), about[1] + Math.sin(th) * r, mix(mix(from[3], about[0], sm(u * 4)), to[3], s), mix(from[4], to[4], s), mix(mix(from[5], about[1], sm(u * 4)), to[5], s), mix(from[6], to[6], u)]; }; // metres along the way in the flight across town
  F.paint = (e) => { const t = F.lateTracks[0]; e.routeColours(e.tint(t, Math.max(2, Math.ceil(t.lengthM / 3) + 1), 3)); };
  F.street = (e, at, speed, people) => { e.wide = 1; e.routeEdge.value = 0; e.mode = "ride"; e.whole = false; e.reveal = 1; e.routeA.value = 0.92; e.setRoute(F.lateTracks[0]); e.lane = own; e.drawRoute(e.track); F.paint(e); e.alternatives([], []); e.bike.group.visible = true; e.pace = 1.4; e.cityA = 0; e.rideA = 1; e.windShow = 0.85; const p = e.along(Math.min(at + 45, e.track.lengthM)); lattice("ride", 4, p.x, p.z, 280); F.wind = { ...later }; e.setWindFilm(F.wind); F.people(people); e.streaks.mesh.geometry.setDrawRange(0, 22 * 19 * 6); e.seek(at); e.speed = speed; F.scene.warm = (q) => { q.seek(at); q.speed = speed; F.people(people); }; };
  F.riding = (e, streaks, exposure) => { e.tune.uFar.value.set(6000, 14500); e.tune.uHaze.value = 0.0019; e.film.look.exposure = exposure; const r = e.arrows.get("ride"); if (r) r.u.uSize.value = 1.6; e.streaks.uniforms.uOpacity.value = streaks; };
  window.F = F;
  F.people = (list) => e.company(list);
  e.shot = () => { if (!F.scene) return; F.scene.camera(F.t - F.scene.from, F); if (e.mode !== "ride" || c.position.y > 12) return; const t = F.t, k = 0.022; c.position.x += k * (Math.sin(t * 5.3) + Math.sin(t * 9.1 + 1)); c.position.y += k * 0.6 * (Math.sin(t * 6.7 + 2) + Math.sin(t * 11.3)); c.rotateZ(0.0022 * (Math.sin(t * 4.1) + Math.sin(t * 7.9 + 2))); }; // gusts take hold of the camera too
  e.tune.uLamps.value = 0.45; e.tune.uLit.value = 0.42; e.dress({ coat: "#1f5661", trousers: "#23272e", helmet: "#e9e7e0", frame: "#22282c", bag: "#8a6a3c", hair: "#4a3626" }); e.bike.scarf.visible = false;
  F.scenes = scenes.map((q) => ({ ...q, camera: eval(q.camera), setup: eval(q.setup), each: eval(q.each) }));
  const v3 = new V(); F.pin = (lon, lat, y) => { const p = xz(lon, lat); c.clearViewOffset(); c.updateMatrixWorld(); v3.set(p[0], y, p[1]).project(c); return [+(v3.x * 0.5 + 0.5).toFixed(4), +(0.5 - v3.y * 0.5).toFixed(4), v3.z < 1]; };
  F.from = from; F.to = to; F.spot = (d) => { const p = e.along(d); c.clearViewOffset(); c.updateMatrixWorld(); v3.set(p.x, 4, p.z).project(c); return [+(v3.x * 0.5 + 0.5).toFixed(4), +(0.5 - v3.y * 0.5).toFixed(4)]; };
}, [SCENES.map((q) => ({ ...q, camera: `(${q.camera})`, setup: `(${q.setup})`, each: `(${q.each})` })), NOW, LATER, FROM, TO]);

if (process.env.LAB) { await (await import(process.env.LAB)).default(page, out, writeFileSync); await s.close(); process.exit(0); } // trial stills
await page.evaluate((t) => { window.__ride.tune.uTime.value += t; }, from / FPS); // a part rendered on its own matches the whole
let cur = -1; const t0 = Date.now(); let made = 0;
for (let i = from; i < to; i++) {
  const t = i / FPS, si = SCENES.findIndex((q) => t >= q.from && t < q.to);
  if (si !== cur) { cur = si; await page.evaluate(([n, t]) => { F.scene = F.scenes[n]; F.t = Math.max(t, F.scene.from); F.scene.setup(window.__ride, F, F.t - F.scene.from); }, [si, t]); await page.waitForTimeout(1200); await page.evaluate(() => { const e = window.__ride; const p = e.paused; e.paused = true; const d = e.dist, v = e.speed; for (let k = 0; k < 40; k++) e.frame(1 / 30, false); e.paused = p; if (e.mode === "ride") { e.seek(d); e.speed = v; F.scene.warm?.(e); } }); }
  const draw = (i - from) % step === 0;
  const need = await page.evaluate(([t, draw]) => { F.t = t; return F.scene.each(window.__ride, F, t - F.scene.from, draw) ? 1 : 0; }, [t, draw]);
  if (need && draw) await page.waitForTimeout(140); // the wind worker answers
  const r = await page.evaluate(([dt, draw, i, t]) => {
    const e = window.__ride, t0 = performance.now(); let url = null;
    if (draw) { e.filmFrame(dt); url = e.dom.toDataURL("image/jpeg", 0.95); } else e.frame(dt, false);
    const w = F.wind ?? {}, m = e.track.maneuvers; let nx = null; for (const q of m) if (q.atM > e.dist + 1) { nx = q; break; }
    return { url, ms: Math.round(performance.now() - t0), st: { i, mode: e.mode, dist: +e.dist.toFixed(2), len: e.track.lengthM, speed: +e.speed.toFixed(2), head: +e.head.toFixed(2), air: +e.breeze.deg.toFixed(1), airMs: +(e.breeze.ms ?? 0).toFixed(2), wind: w, next: nx && { kind: nx.kind, street: nx.street, inM: nx.atM - e.dist }, street: (() => { let q = 0; while (q + 1 < e.track.s.length && e.track.s[q + 1] < e.dist) q++; return e.track.street[q]; })(), start: F.pin(...F.from, 26), end: F.pin(...F.to, 26), gap: e.gap === Infinity || e.mode !== "ride" ? null : +e.gap.toFixed(2), far: F.scene.name === "across" ? F.far(t - F.scene.from) : null, spot: F.scene.name === "across" ? F.spot(F.far(t - F.scene.from)) : null } };
  }, [1 / FPS, draw, i, t]);
  if (draw) { writeFileSync(`${out}/p_${String(i).padStart(5, "0")}.jpg`, Buffer.from(r.url.slice(23), "base64")); appendFileSync(`${out}/state.jsonl`, JSON.stringify(r.st) + "\n"); if (++made % 30 === 0 || step > 1) console.log(i, r.ms + " ms", ((Date.now() - t0) / 1000).toFixed(0) + " s", JSON.stringify(r.st).slice(0, 200)); }
}
await s.close(); console.log("DONE", made, existsSync(out));
