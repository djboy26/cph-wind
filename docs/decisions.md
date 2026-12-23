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
photo's own sun and shade out so the app can light it for any hour, `building_heights.py` gives the
wind model the same heights. The app carries the finished pictures (24 MB in 460 tiles, loaded as
they come into view).

**Consequences.** In the inner city (6.4 by 7.4 km) 24,836 of the wind model's buildings are now
measured. The old heights were more than 3 m off for 72 % of them; the middle height-to-width ratio
of its streets goes from 0.50 to 0.63, and 34 % of street pieces change shelter class. Outside that
area heights are still from the map or estimated, so there is a seam. Both sources must be credited
on screen, with the date they were fetched. A new photo comes each spring: run the scripts again.
The street model itself is still not validated at street level.
