// scripts/ride/script.mjs
// The film, scene by scene. Times in seconds; functions run in the page (see film.mjs for F's helpers).
// Nordhavn to Sydhavn, right across the city: in a snowstorm. At 14 the wind is behind you and
// the shortest way is the lightest; at 16 it has turned and grown, and another way is.
export const FPS = 30;
export const NOW = { speedMs: 9, directionDeg: 310, gustMs: 14 }, LATER = { speedMs: 12, directionDeg: 200, gustMs: 19 };
/** A February afternoon with snow: the kind of day the app is for. */
export const WEATHER = { at: "2026-02-11T13:00:00Z", cloud: 100, tempC: -2, humidity: 92, symbol: "snow", rainNow: 1.3 }, SKY = "/raw/overcast_soil_puresky.hdr", LOOK = { wb: [0.985, 1, 1.035], skyE: 4.4, grey: 0.8, lens: 0.008 };
export const FROM = [12.5945, 55.7072], TO = [12.54, 55.654];
/** Where the camera comes down to the street: only here are facades, trees and parked bikes drawn in full. */
export const RICH = [[12.5905, 55.6795], [12.5865, 55.6808], [12.5925, 55.6940], [12.5905, 55.6929], [12.5836, 55.6896], [12.5800, 55.6882], [12.5480, 55.6565], [12.5423, 55.6543]];
export const TOTAL_S = 78, TOTAL = TOTAL_S * FPS;

const fn = (f) => f.toString();
/** A street scene: the rider on the chosen way at `at` metres, the wind of 18 o'clock around them. */
const street = (at, speed, people) => `(e, F) => { F.street(e, ${at}, ${speed}, ${JSON.stringify(people)}); }`;
const C = { a: { coat: "#5b6f86", trousers: "#3a3a3c", helmet: "#22262a", frame: "#6b2a26", bag: null, hair: "#c9a468" }, b: { coat: "#3f5a4c", trousers: "#8a7f70", helmet: "#eceae4", frame: "#1d1f22", bag: "#6e4a34", hair: "#6b4a32" }, c: { coat: "#8c3f3a", trousers: "#2b3140", helmet: "#eceae4", frame: "#1f3a4a", bag: null, hair: "#c9a468" }, d: { coat: "#a9a294", trousers: "#3b3f46", helmet: "#1f2225", frame: "#20303f", bag: null, hair: "#4a3626" }, e: { coat: "#43586b", trousers: "#2d3036", helmet: "#d8d8d4", frame: "#6b2a26", bag: null, hair: "#8a6a48" } };
export const SCENES = [
  { name: "storm", from: 0, to: 6,
    setup: street(2545, 2.2, []),
    camera: fn((t, F) => { const e = window.__ride, u = F.lin(t, 0, 6), g = e.bike.group.position; F.put(F.chase(e.dist, { yaw: F.mix(-0.95, -0.55, u), back: F.mix(5.2, 6.4, u), up: F.mix(1.0, 1.5, u), side: 0, ahead: 1.2, aim: 1.15, fov: 38 })); e.film.focus.set(g.x, 1.2, g.z); e.film.reach = 140; }),
    each: fn((e, F) => { F.riding(e, 0.3, 0.31); e.routeA.value = 0; e.windShow = 0; }) },
  { name: "plan", from: 6, to: 37,
    setup: fn((e, F) => {
      e.mode = "overview"; e.bike.group.visible = false; e.streaks.mesh.visible = false; e.streaks.mesh.geometry.setDrawRange(0, 0); e.windShow = 0; e.reveal = 0; e.cityA = 1; e.rideA = 0; e.wide = 1.9; e.routeEdge.value = 1; F.main = ""; F.lines = e.alternatives(F.nowTracks, F.lateTracks);
      const [mx, mz] = F.xz(12.569, 55.681); F.lattice("city", 185, mx, mz, 4600); F.wind = { ...F.NOW }; e.setWindFilm(F.wind);
      const K = F.K; F.cam = F.path([[0, K(12.6012, 55.6766, 150, 12.5870, 55.6805, 0, 34)], [4.8, K(12.5980, 55.6774, 132, 12.5862, 55.6808, 0, 34)], [7.4, K(12.5850, 55.6700, 900, 12.5760, 55.6835, 0, 36)], [12.6, K(12.5325, 55.6340, 5700, 12.5530, 55.6776, 0, 42)], [31, K(12.5345, 55.6352, 5450, 12.5535, 55.6776, 0, 42)]]);
    }),
    camera: fn((t, F) => { F.put(F.cam(t)); window.__ride.film.reach = F.mix(420, 9000, F.lin(t, 5, 11)); }),
    each: fn((e, F, t) => {
      e.film.look.exposure = 0.335; e.windShow = 0.95 * F.sm(F.lin(t, 2.6, 5)); const a = F.along(e); if (a) a.u.uSize.value = F.mix(17, 165, F.sm(F.lin(t, 5.5, 11.5))); e.tune.uFar.value.set(F.mix(6000, 14000, F.lin(t, 5, 9)), F.mix(14500, 30000, F.lin(t, 5, 9))); e.tune.uHaze.value = F.mix(0.00028, 0.000022, F.sm(F.lin(t, 4.5, 10)));
      const u = F.sm(F.lin(t, 20.0, 22.8)); e.altMix.value = u; e.tune.uCase.value = 0;
      // the chosen way: the shortest at 16, another at 18
      const main = t < 24.0 ? "now" : "later"; if (main !== F.main) { F.main = main; const k = main === "now" ? F.shortest : 0; e.setRoute(F.lateTracks[k]); if (!k) { e.lane = F.own; e.drawRoute(e.track); } F.c1 = e.tint(F.nowTracks[k], Math.max(2, Math.ceil(e.track.lengthM / 3) + 1), 3); F.c2 = e.tint(F.lateTracks[k], Math.max(2, Math.ceil(e.track.lengthM / 3) + 1), 3); }
      e.routeColours(F.c1.map((v, i) => v + (F.c2[i] - v) * u));
      e.reveal = Math.max(0.0001, Math.min(0.99999, main === "now" ? F.sm(F.lin(t, 13.0, 15.0)) : F.sm(F.lin(t, 24.1, 25.9)))); e.routeA.value = main === "now" ? 0.95 * (1 - F.sm(F.lin(t, 23.4, 23.95))) : 0.95;
      F.lines.forEach((l, k) => { const at = 14.2 + 0.5 * k; l.shown.value = k === 0 ? F.sm(F.lin(t, 22.9, 23.9)) : F.sm(F.lin(t, k === F.shortest ? 13 : at, k === F.shortest ? 15 : at + 1.6)); l.a.value = 0.92 * (t > 12.9 ? 1 : 0); });
      if (u > 0 && u < 1 || Math.abs(F.wind.u - u) > 1e-6) { F.wind = { u, speedMs: F.NOW.speedMs + (F.LATER.speedMs - F.NOW.speedMs) * u, directionDeg: F.NOW.directionDeg + (F.LATER.directionDeg - F.NOW.directionDeg) * u }; e.setWindFilm(F.wind); return true; }
    }) },
  { name: "start", from: 37, to: 45,
    setup: street(1845, 2.6, [{ at: 1866, v: 2.6, side: 0.2, clothes: C.a }, { at: 1915, v: 4.6, side: 0, back: true, clothes: C.b }]),
    camera: fn((t, F) => { const e = window.__ride, u = F.sm(F.lin(t, 0, 5.2)), g = e.bike.group.position; F.put(F.chase(e.dist, { back: F.mix(120, 11, u), up: F.mix(95, 4.6, u), side: F.mix(18, -1.2, u), ahead: F.mix(40, 8, u), aim: F.mix(4, 1.2, u), fov: 37 })); if (u > 0.6) e.film.focus.set(g.x, 1.2, g.z); e.film.reach = F.mix(420, 140, u); }),
    each: fn((e, F, t) => { F.riding(e, 0.22 * F.sm(F.lin(t, 3, 5)), F.mix(0.29, 0.31, F.sm(F.lin(t, 1, 4.5)))); }) },
  { name: "volde", from: 45, to: 52,
    setup: street(2560, 2.7, [{ at: 2574, v: 2.7, side: 0.3, clothes: C.c }, { at: 2598, v: 2.6, side: 0, clothes: C.d }, { at: 2650, v: 5.2, side: 0, back: true, clothes: C.e }]),
    camera: fn((t, F) => { const e = window.__ride, u = F.lin(t, 0, 7); F.put(F.chase(e.dist, { back: F.mix(8.5, 10.5, F.sm(u)), up: F.mix(2.5, 4.2, F.sm(u)), side: F.mix(-3.6, -1.2, F.sm(u)), ahead: 7, aim: F.mix(1.7, 1.3, u), fov: 36 })); const g = e.bike.group.position; e.film.focus.set(g.x, 1.2, g.z); e.film.reach = 140; }),
    each: fn((e, F) => { F.riding(e, 0.22, 0.31); }) },
  { name: "across", from: 52, to: 61.5,
    setup: fn((e, F) => { e.mode = "overview"; e.wide = 1.2; e.routeEdge.value = 0; e.setRoute(F.lateTracks[0]); e.lane = F.own; e.drawRoute(e.track); F.paint(e); F.people([]); e.bike.group.visible = false; e.reveal = 1; e.routeA.value = 0.95; e.alternatives([], []); e.windShow = 0.9; e.cityA = 1; e.rideA = 0; F.wind = { ...F.LATER }; e.setWindFilm(F.wind); const p = e.along(4400); F.lattice("city", 24, p.x, p.z, 2300); e.streaks.mesh.geometry.setDrawRange(0, 0); }),
    camera: fn((t, F) => { const e = window.__ride, d = F.far(t); const at = F.soft(d, 160), a = F.soft(d - 260, 220), b = F.soft(d + 420, 260); let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz); dx /= l; dz /= l; F.put([at.x - dx * 330, 235, at.z - dz * 330, at.x + dx * 110, 0, at.z + dz * 110, 40]); e.film.reach = 900; }),
    each: fn((e, F) => { e.film.look.exposure = 0.325; const a = F.along(e); if (a) a.u.uSize.value = 13; e.tune.uCase.value = 0; e.tune.uFar.value.set(5000, 15000); e.tune.uHaze.value = 0.0003; }) },
  { name: "arrive", from: 61.5, to: 78,
    setup: `(e, F) => { F.street(e, F.lateTracks[0].lengthM - 21, 2.8, []); const m = F.xz(12.569, 55.681); F.lattice("city", 120, m[0], m[1], 4600); }`,
    camera: fn((t, F) => { const e = window.__ride, u = F.sm(F.lin(t, 5.0, 16.0)), g = e.bike.group.position, near = F.chase(e.dist, { back: 11, up: 4.4, side: -1.3, ahead: 8, aim: 1.2, fov: 37 }); e.whole = t > 6.5; F.put(u > 0 ? F.lookBack(near, F.K(12.5325, 55.6468, 780, 12.5560, 55.6730, 0, 40), [g.x, g.z], u) : near); e.film.focus.set(g.x, 1.2, g.z); if (u > 0.4) e.film.focus.set(near[3], 1, near[5]); e.film.reach = F.mix(150, 2600, u * u); }),
    each: fn((e, F, t) => { const u = F.sm(F.lin(t, 6, 13)); F.riding(e, 0.2 * (1 - F.sm(F.lin(t, 4, 6))), F.mix(0.31, 0.33, u)); e.tune.uFar.value.set(F.mix(6000, 11000, u), F.mix(14500, 28000, u)); e.tune.uHaze.value = F.mix(0.0019, 0.00009, F.sm(F.lin(t, 5, 12))); e.windShow = 0.85; e.rideA = 1 - F.sm(F.lin(t, 5.5, 7.5)); e.cityA = F.sm(F.lin(t, 8.5, 11)); const a = F.along(e); if (a) a.u.uSize.value = 62; e.tune.uCase.value = 0; }) },
];
