# Decisions

One entry per decision that changes how the project is built. Newest last. An entry is not
edited after the fact; a later decision supersedes it and says so.

## D1. Foundations before the world (2026-10-08)

**Context.** The technical review of 2026-10-08 (16 findings) found the animation recomputing
every arrow on the CPU and re-rendering React 60 times a second, 134.5 MiB of data in git (70.2 MiB
of it never fetched by the app), the map credits hidden, a retired DMI host, an open forecast proxy
and production redeploying on every hourly bot commit. Milestone 2 (`plans/M2-world.md`) would
multiply each of these by the number of cities.

**Options.** (a) Fix the foundations, then the world. (b) Start the world now and fix as we go.
(c) Both in parallel.

**Decision.** (a). Sprint 1 is hygiene and compliance, the animation rewrite and data out of git;
Sprint 2 is the basemap (D2). Milestone 2 starts after that, from a revised plan.

**Consequences.** `plans/M2-world.md` is kept as written on 2026-09-06 and marked for revision.
Two of its premises are already superseded: Copenhagen's data leaves the repo (D4), and
`src/data/base.ts` with `dataUrl()` exists (W1 builds on it rather than creating it).

## D2. Basemap: self-hosted Protomaps on Cloudflare R2 (2026-10-08)

**Context.** The map draws on CARTO's Positron style from CARTO's CDN. CARTO's terms (FAQ at
docs.carto.com/faqs/carto-basemaps, read 2026-10-08): free up to 5 million tile requests a month
for non-commercial use and 1 million for commercial use, then $500 a month for 10 million; CARTO
and OpenStreetMap must be credited on every map; vector styles load without a key today, but
CARTO asks for one. At a few dozen tiles per visit, 1 million requests is tens of thousands of
visits a month: enough for Copenhagen, not for the world or for any revenue.

**Options.** Self-hosted Protomaps (one PMTiles file in object storage, read by HTTP range
requests); a hosted vector-tile provider (MapTiler, Stadia) on a paid plan; staying on CARTO.

**Decision.** Self-hosted Protomaps on R2. Sprint 2.

**Consequences.** The style must be rebuilt to keep Positron's muted palette, which the arrow
colours were tuned against. The on-map credit changes from "© OpenStreetMap · © CARTO" to
"© OpenStreetMap · Protomaps" (`src/components/Attribution.tsx`). R2 is shared with D4. Serving
PMTiles to browsers is production traffic, so it needs a custom domain on Cloudflare and a CORS
rule: Cloudflare rate-limits the r2.dev URL and documents it for development only, and caching
works only through a custom domain.

## D3. Workflow: mixed (2026-10-08)

**Decision.** Mechanical changes (dependencies, scripts, tests, CI, data plumbing) run unattended
in Claude Code auto mode and land as commits on a sprint branch. Anything a person sees, or
anything that touches the wind physics, goes through a pull request with its Vercel preview link,
and DJ looks at the preview before it merges.

**Consequences.** Each sprint item in a sprint plan says which kind it is and lists what needs
eyes. The screenshot harness (`npm run shots`) stays the objective gate; the preview is the
subjective one.

## D4. Map data is versioned in object storage, not in git (2026-10-08)

**Context.** `public/data/` held 134.5 MiB, committed. Every data rebuild added another copy to the
history, and every Vercel deployment shipped all of it, including the 70.2 MiB of raw
building footprints the app never fetches.

**Decision.** The data lives in Cloudflare R2 under `<version>/<path>`. `data.lock.json`
(committed) names the version and the size and SHA-256 of every file; the version is a hash of
the contents. `npm run build` pulls the locked version into `public/data/` before building, so
the browser still fetches same-origin `/data/…` from Vercel: no CORS, no custom domain, no change
to how the app loads. Pipeline inputs live in `data/raw/`, outside the deployed folder.

**Consequences.** A clean checkout cannot build until the version in its lock has been published
(`npm run data:publish`), and the pull fails loudly rather than building on wrong data. Riders
never touch R2; only builds do, about 163 requests each. That is the development traffic the
bucket's rate-limited r2.dev URL is meant for, so this needs no custom domain. Serving data to
browsers straight from R2 (Milestone 2, W1) is a change to `dataUrl()`, a CORS rule and the
custom domain from D2. The history keeps the old copies (about 32 MiB packed on DJ's laptop);
rewriting it is not worth a force-push. Supersedes `plans/M2-world.md`'s "Copenhagen's data
stays in the repo".

## D5. Basemap: OpenFreeMap's Positron now, self-hosting later (2026-11-20)

**Context.** D2 put self-hosted Protomaps on R2 in sprint 2. R2 is not set up yet (D4's cutover
waits on it too), and CARTO is tightening its terms. Its FAQ (docs.carto.com/faqs/carto-basemaps,
read 2026-11-20) says raster tiles have needed a key since 25 September 2026 and that keyed
commercial use "keeps working as it is until 30 November 2026". The vector style this app loads
needs no key "today", which CARTO can change at any time.

**Options.** Wait for R2 and Protomaps; OpenFreeMap's hosted Positron now; stay on CARTO.

**Decision.** OpenFreeMap's Positron (`https://tiles.openfreemap.org/styles/positron`), DJ's
choice on 2026-11-20. Its terms (openfreemap.org, read 2026-11-20): free, "no registration, no
user database, no API keys, and no cookies", "no limits on the number of map views or
requests", commercial use "Yes", attribution required, no SLA. Self-hosting stays the plan for
the world (Milestone 2); this replaces only D2's timing.

**Consequences.** The style uses the OpenMapTiles layer names, so `applyDaylight` in
`src/App.tsx` recolours it without new rules: background, 2 water layers, 4 park and wood
layers, buildings, 3 boundaries, 15 roads and 4 casings, 19 label layers. The casings
(`*_casing`) now take the warm-bone colour; CARTO's `*_case` layers were left white. The credit
reads "© OpenStreetMap contributors · © OpenMapTiles · OpenFreeMap"
(`src/components/Attribution.tsx`, the About dialog). The screenshot harness counts basemap
requests to `tiles.openfreemap.org`. With no SLA, an outage leaves the arrows drawing on the
app's own land colour, as they do when CARTO fails today.

## D6. Search runs in the browser, from our own list (2026-12-23)

**Context.** Search and the name of a tapped point came from Photon's public server
(photon.komoot.io). Testing the 3D app's Vercel preview from DJ's laptop on 2026-12-23, it
answered 403 to every request from the preview's address, and soon after it stopped answering
the laptop at all. Sprint 1 had already listed it as best-effort. The Danish state's address API
(DAWA), the obvious replacement, has answered 410 since 1 October 2026.

**Options.** A paid geocoder with a key; a geocoder of our own on a server; a list made from
the OpenStreetMap extract the 3D city already uses, searched in the browser.

**Decision.** The list. `scripts/ride/places.py` writes 6,754 streets, 221,865 house numbers and
18,964 places to `public/data/app/find.bin.gz` and `numbers.bin.gz` (0.9 MB together, fetched when
a search field is opened). `src/api/find.ts` searches it: Danish letters typed any way, sign
abbreviations, one or two slips, house number and postcode.

**Consequences.** Answers in 3 to 30 ms, works on a poor signal, and nobody is told where the
rider is going. New addresses appear only when the extract is refreshed. It covers the map's area;
the world (Milestone 2) needs one list per city or a server.


## D7. The Danish state's aerial photo and height model (2026-12-23)

**Context.** The 3D city was drawn from the map: colours from a palette, three building heights in
four guessed. DJ found it cartoony, and the wind model used the same guesses.

**Options.** Keep improving the drawing; a commercial photorealistic city (a key, a price per view,
no say over light or offline use); the city's own 3D model of 2013; the state's free data on
Datafordeler.

**Decision.** Datafordeler: GeoDanmark's spring photo of 2026 and Danmarks Højdemodel, with DJ's own
free key, which stays in a file on his laptop outside git and never reaches the app. `scripts/geo/`:
`fetch.mjs` downloads, `measure.py` reads eaves, roofs and trees off the scan, `photo.py` takes the
photo's own sun and shade out so the app can light it for any hour, `heights.py` gives the
wind model the same heights. The app carries the finished pictures (24 MB in 460 tiles, loaded as
they come into view).

**Consequences.** In the inner city (6.4 by 7.4 km) 24,836 of the wind model's buildings are now
measured. The old heights were more than 3 m off for 72 % of them; the middle height-to-width ratio
of its streets goes from 0.50 to 0.63, and 34 % of street pieces change shelter class. Outside that
area heights are still from the map or estimated, so there is a seam (closed by D8). Both sources must be credited
on screen, with the date they were fetched. A new photo comes each spring: run the scripts again.
The street model itself is still not validated at street level.


## D8. Less wind in the streets, and heights everywhere (2026-12-23)

**Context.** DJ asked for the open questions to be tested in-house. Two of them failed. Building
heights beyond the scanned box were off by 3.7 m on average (12,755 buildings the scan happens to
cover there; most had the same guessed 9 m). And the street formula raised the wind along a street
with its depth, 0.6 × (1 + 0.3 λ), so a narrow lane got more wind than a bridge.

**Evidence for the street wind**, all as a share of the forecast's 10 m wind, along a street with the
wind in it:

| | H/W 0.75 | H/W 1 |
|---|---|---|
| Before | 0.74 | 0.78 |
| Street speed OSPM uses (Berkowicz et al.), times the roof wind | 0.26 | 0.27 |
| Simulation, one endless street, 1.25 m cells | | 0.24 |
| Simulation, three neighbourhoods from the scan, 2.5 m cells | 0.23 to 0.30 | 0.21 to 0.23 |
| Now | 0.27 | 0.24 |

The roof wind is taken as 0.73 of the forecast: roof masts at Jagtvej and H.C. Andersens Boulevard
(Ottosen et al. 2019) sit at about 0.54 and 0.62 of the airport's wind, and the city forecast was
0.79 of the airport's when compared on one day. Field measurements elsewhere (Nakamura and Oke) give
up to two thirds of the roof wind, 0.5 of the forecast: still well below the old formula.

**Decision.** Along: 0.35 + 0.65 exp(−2.5 λ) of the open-ground wind. Across: blocked faster, and
turned back at the ground from λ 0.4, strongest at 0.6, gone in deep lanes. No step at λ 0.1. The two
"channelled" classes are gone; the six classes are cut on the new spread. Heights (`scripts/geo/
heights.py`): measured for 38,714 buildings, learnt from those for 182,899 (1.9 m mean error and
19 % over 3 m off, where the old ones had 5.1 m and 73 %, when fitted to the inner city and tried on
the ring around it). The skyline beyond the photo uses the same heights.

**Consequences.** The wind costs or saves about half as much time as before, bridges and harbour
fronts stand out as the windy places, and on 40 random trips at 8 m/s the best way changed for 22.
Single street pieces scatter widely around the average in the simulation (standard deviation 0.4 to
0.8 of the roof wind along the street): the formula is right for a kind of street, not for a corner.
It is still not checked against an anemometer in a Copenhagen street. The simulation is in
`scripts/wind/`, with two traps written down in `lbm.py`.

## D9. During a ride the app asks, it does not reroute (2026-12-24)

**Problem.** The ways were compared before the ride only. When the forecast changed during a ride, the
app planned again from the original start, not from the rider, and could swap the line without a word.

**Decision.** The way being ridden belongs to the rider: a new forecast changes the wind on it, never
its streets. Every minute, and whenever the forecast changes, the rest of the way is set against the
best way from 80 m (or 15 s) ahead, under the same wind (`src/app/scout.ts`). If changing over saves a
minute or more, a card asks: switch or stay. No answer means stay. Savings the rider has already turned
down, by choosing another way at the start or by staying, are not brought up again unless they grow by
a minute. Leaving the way still plans a new one from the rider's place at once.

**How often it asks.** Seldom, and that is right. On 63 trips of 3 to 14 km, a quarter of the way in,
starting on the best way at 8 m/s: never while the wind held or turned 30°, on 2 when it turned 60°,
on 3 when it turned 90°; on 5 at 12 m/s turning 45°. The forecast is hourly and for the whole city, so
the app cannot see a gust or a wind shift that is not in it.

**Checked by** `scout.test.ts` on the real streets, and `scripts/ride/follow.mjs`, which rides with a
moving GPS while the forecast turns: yes, no, no answer, and a wrong turn.

## D10. The drawing fits itself to the phone (2026-12-24)

**Problem.** DJ on his own Android phone: fine, but slow. Measured on a machine without a graphics
card, which is slow in the same way: the page's own work is about 1 ms a picture, the rest is drawing.
Three things made it worse than it had to be. Every change of weather or hour read one pixel back from
the graphics chip at once, so the page stood still until everything in its queue was drawn. A view at
rest was drawn 12 times over at full sharpness, however long that took. And the rule that eases off on
slow machines took no notice of pictures that needed more than a quarter of a second.

**Decision.** `src/ride/pace.ts` steers by measured time only, never by the name of the phone: seven
steps from 2 pixels a point with smooth edges to 0.58 without, several at once when it is very late.
Only the city gets softer; arrows, way and rider stay at 1.25 or better. The finer pictures at rest may
take 0.4 s together (four at least), wait while a finger is down, and get less sharp where one takes
over 70 ms. The sky's light is read back without waiting; the last picture stays up until it is there.
The step found is remembered for next time. The line at the bottom of "About the wind" says how the
phone does: seconds to open, pictures a second, step, chip.

**Evidence** (same machine, phone-sized screen, before and after): first sharp picture 70 s and 18 s;
answer to a tap on another hour 10.2 s and 1.1 s; a picture during the ride 0.9 to 1.3 s and 0.13 s.
Not yet measured on a phone.

**Also.** With location switched off the ride said "Finding your position" for ever in a browser, and
the wrong thing in the Android app. Now it asks whether location is on, looks again by itself, and the
Android app lets the phone offer to switch it on.

## D11. A sharper city, and a setting for the best picture (2026-12-24)

**Problem.** DJ, with the city at closest zoom on his laptop: "looks off and a bit dull and low q". Four
faults: steep roofs were smears (a photo from straight above has seen only their edge), the photo was
packed at half its sharpness, every wall wore the same grid of windows, and grey days came out grey.

**Decision.**
- *Photo.* `scripts/geo/photo.py` works from the original at 25 cm and writes two sets: `a/` at 50 cm
  for everybody, `b/` at 25 cm (48 MB) for what is nearest, on laptops and with the best picture. Its
  own shade is taken out more gently: no glowing roof edges, colour kept.
- *Walls.* Whole storeys between plinth and cornice, windows spread evenly over each wall
  (`alongWalls` in `modelMesh.ts`), long blocks split into houses with their own paint, shops at the
  street. These are drawn from the building's outline and height. They are not photographs: which house
  is red or yellow is a guess in Copenhagen's usual colours.
- *Steep roofs* (over 50°) take their colour from the photo and get courses of tile and dormers, also guessed.
- *Light.* Grey days are printed up to 16 % lighter; arrows get a darker edge in bright sun.
- *Setting.* "Picture: Automatic / Best possible" in "About the wind". Best uses the laptop's version of
  the city on a phone and is never softer than 1.4 pixels a point. D10's rules still steer Automatic.

**Cost** (same machine without a graphics card, before and after): city picture 817 and 714 ms at 1.5 px,
ride picture 38 and 45 ms at the lightest step, so no slower within what the machine can tell. The phone app
grows from 42 to 94 MB unpacked because `b/` travels with it.

**Also.** The About panel was taller than a small phone and its Close button could not be reached. It
scrolls now, settings first. Without smooth edges bare trees turned into black blots; they are thinned out by the dot instead.
