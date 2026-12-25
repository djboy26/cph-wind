# Læ: the one-screen trial

Started 2026-12-24. The ask: "a small trial of Læ: one screen, every unproven number marked with an asterisk". Page: `lae.html`, code: `src/lae`, data: `public/data/lae`, scripts: `scripts/lae`. It borrows Medvind's 3D city, forecast,
street graph and street wind formula, and changes how none of them behave.

## What the screen does

- The 3D city now, its measured pavements coloured by how warm they feel.
- "Near me": the three warmest spots for the next hour within 5 minutes' walk, at least 90 m apart. Each shows the hours of sun, the
  wind, the feels-like temperature and the roofs as they stand round that very spot with the sun's path over them.
- One slider: from now to sunset in quarters of an hour. After sunset it shows tomorrow.
- `#may` opens an example day, always labelled as an example, because in December the sun reaches about one pavement in ten at noon.

## How a number comes about

| step | from | trust |
|---|---|---|
| Skyline round each spot, every 2° from 40° to 320°, at 1.2 m | laser scan at 1 m (Danmarks Højdemodel) | measured; two ways of casting the shadows agree on 97 to 99 % of spots |
| Sun or shade | sun's position against that skyline | awnings, scaffolding and houses newer than the scan are missing |
| Wind along the street | MET Norway forecast through `src/math` | **never measured in a street** |
| Feels like | UTCI from air, damp, wind and radiation (`comfort.ts`); walls and ground taken as warm as the air | formula checked against 40 reference values, never against a person |

16,912 spots on 8,692 street pieces: inner-city streets with houses measured on both sides. Two versions of the skyline, bare trees and
trees in leaf. Rebuild with `python scripts/lae/horizon.py <folder with the height scan>`, then `npm run data:lock`.

## How much it helps (simulated 2026-12-25, 60 random starts, 9 days, 4 hours of the day)

All in feels-like degrees, all unproven.

| the best Læ spot against | if the wind formula is right | if single streets stray from it as much as the airflow simulation shows (D8) |
|---|---|---|
| an ordinary pavement within 5 minutes | 4 to 7° warmer | 3 to 6° warmer |
| any other **sunny** pavement within 5 minutes | 1 to 3° warmer | about 1° warmer, and it wins only 5 to 6 times in 10 |

So most of the gain is the sun, which sun-map apps already show. What only Læ has is the wind part, and that part stands or falls with
the wind meter test. If sheltered spots are not clearly calmer there, Læ is a sun map with a nicer city.

## Left out on purpose

Squares, parks and the harbour front (the street formula does not cover them), cafés, searching for an address, directions, saving
places, routes, its own Vercel project.

## Checking it

`npx vitest run src/lae`, and after `npm run build`: `node scripts/lae/shots.mjs`, which walks through the page in 16 situations and
writes `docs/renders/lae/`. The pictures stay on the machine; `report.md` is committed.

`LANES=4` runs four situations at once; without a graphics card a frame takes seconds, and one lane leaves most of the machine idle.

Two traps, both found by looking:

- The bottom sheet on a phone must not be both the box that scrolls and the opaque background: Chromium then leaves the 3D canvas out
  and the city is blank. Hence `.panel` (paper) and `.roll` (scrolls).
- From a low angle the eaves hide the pavements. The opening view therefore looks down at 62°.

`RideEngine.season` was added to `src/ride/engine.ts` so that the example day has leaves on its trees. Medvind leaves it unset.
