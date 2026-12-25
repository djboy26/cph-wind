# Læ: the one-screen trial

Started 2026-12-24. The ask: "a small trial of Læ: one screen, every unproven number marked with an asterisk". Page: `lae.html`, code: `src/lae`, data: `public/data/lae`, scripts: `scripts/lae`. It borrows Medvind's 3D city, forecast,
street graph and street wind formula, and changes how none of them behave.

## What the screen does

- The 3D city now, its measured pavements coloured by how warm they feel.
- "Near me": the three warmest spots for the next hour within 5 minutes' walk, at least 90 m apart. Each shows the hours of sun, whether it is
  calmer than most nearby, the feels-like range and the roofs as they stand round that very spot with the sun's path over them.
- One slider: from now to sunset in quarters of an hour. After sunset it shows tomorrow.
- `#may` opens an example day, always labelled as an example, because in December the sun reaches about one pavement in ten at noon.

## How a number comes about

| step | from | trust |
|---|---|---|
| Skyline round each spot, every 2° from 40° to 320°, at 1.2 m | laser scan at 1 m (Danmarks Højdemodel) | measured; two ways of casting the shadows agree on 97 to 99 % of spots |
| Sun or shade | sun's position against that skyline | awnings, scaffolding and houses newer than the scan are missing |
| Wind along the street | MET Norway forecast through `src/math`, then `src/lae/shelter.ts` | **never measured in a street**, see below |
| Feels like | UTCI from air, damp, wind and radiation (`comfort.ts`); walls and ground taken as warm as the air | formula checked against 40 reference values, never against a person |

16,912 spots on 8,692 street pieces: inner-city streets with houses measured on both sides. 15,827 of them get a result; the rest stand
by a tall building. Two versions of the skyline, bare trees and trees in leaf. Rebuild with `python scripts/lae/horizon.py <folder with
the height scan>` and `python scripts/lae/towers.py <the same folder>`, then `npm run data:lock`.

## What the screen says about wind, and why

On 2026-12-25 the wind test work ran the street formula on wind-tunnel measurements of a Japanese neighbourhood (Niigata,
zenodo.org/records/15429018). Among low houses the street it calls calmer was calmer in 76 % of pairs, but it made the middle difference
0.46 : 1 where the tunnel had 0.72 : 1. With a 60 m tower added it was right in 47 % of pairs. So in Læ:

- **No wind number for a street.** Only "calmer than", "as windy as" or "windier than most", of the spots within the walk, and only where the formula's difference
  is 0.6 : 1 or more, which by the figures above should be right about three times in four.
- **Differences shrunk** to 0.42 of the formula's on a log scale before anything is worked out from them.
- **Feels-like as a range**, wide enough for the wind of about 8 streets in 10. It covers doubt about the street's wind, not a wrong forecast.
- **No result near tall buildings**: anything 40 m or more over at least 150 m², out to twice its height. Those pavements have no colour and
  are never a pick. The 40 m and the twice are our choice, after the one to two heights wind engineers look at.

All of it leans on one tunnel test of another city. The numbers sit together at the top of `src/lae/shelter.ts`.

## How much it helps (simulated 2026-12-25, 60 random starts, 9 days, 4 hours of the day)

In feels-like degrees, all unproven. The wind of each street was drawn at random with the error above.

| the best Læ spot against | gain | wins |
|---|---|---|
| an ordinary pavement within 5 minutes | 3 to 6° warmer | |
| any other **sunny** pavement within 5 minutes | 0.5 to 1.3° warmer | about 7 times in 10 |

So most of the gain is the sun, which sun-map apps already show. What only Læ has is the wind part, and that part stands or falls with
a test in real streets. If sheltered spots are not clearly calmer there, Læ is a sun map with a nicer city.

## Left out on purpose

Squares, parks and the harbour front (the street formula does not cover them), cafés, searching for an address, directions, saving
places, routes.

## Its own address

`npm run build:lae` builds Læ alone, opened at the root of the address, without Medvind's pages. The second
Vercel project, `lae-copenhagen`, has that as its build command and serves https://lae-copenhagen.vercel.app, public since 2026-12-25 for
five testers. It is not linked to the repository on purpose: Vercel would then put `main`, which is Medvind, on Læ's address at every
push. So a push does not change the public page; publish by asking Vercel for a production deployment of this branch.

## Checking it

`npx vitest run src/lae`, and after `npm run build`: `node scripts/lae/shots.mjs`, which walks through the page in 16 situations and
writes `docs/renders/lae/`. The pictures stay on the machine; `report.md` is committed.

`LANES=4` runs four situations at once, each in its own browser. Without a graphics card a frame takes seconds; four lanes take about five minutes.

Two traps, both found by looking:

- The bottom sheet on a phone must not be both the box that scrolls and the opaque background: Chromium then leaves the 3D canvas out
  and the city is blank. Hence `.panel` (paper) and `.roll` (scrolls).
- From a low angle the eaves hide the pavements. The opening view therefore looks down at 62°.

`RideEngine.season` was added to `src/ride/engine.ts` so that the example day has leaves on its trees. Medvind leaves it unset.
