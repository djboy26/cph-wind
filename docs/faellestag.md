# Fællestag: public roofs shared with the homes nearby

Started 2026-12-30. The ask: "Shared public roofs: match big public roofs with nearby homes that could share the solar power - BUILD THIS
FOR COPENHAGEN". Page: `faellestag.html`, code: `src/faellestag`, data: `public/data/faellestag`, scripts: `scripts/faellestag`. It stands
on Tagsol (`docs/tagsol.md`): the same roofs, sun, shade, panels, hours and prices. "Fællestag" (shared roof) is a working name.
Numbers with an asterisk are estimated.

## The verdict

Small. A home saves about 180 kr* a year on the middle municipal roof, 285 kr* on the best, and could not reach much over 700 kr* if it were
the only one sharing. Most of that is money the owner could have been paid instead: for each 100 kr the homes save, the owner gives up 80*.
The rest is VAT. The matching is also not legal yet (below).

| roofs of 30 kW* or more | number | makes a year | the buildings use themselves | with something to share | cost without VAT | homes save together | owner gives up |
|---|---|---|---|---|---|---|---|
| municipal | 120 | 14.6 GWh* | 46 %* | 113 | 116 million kr* | 3.8 million kr* a year | 3.1 million kr* a year |
| region | 5 | 3.7 GWh* | 99 %* | 1 | 28 million kr* | 2,400 kr* | 1,900 kr* |
| state and self-governing | 58 | 23.6 GWh* | 91 %* | 23 | 183 million kr* | 0.6 million kr* | 0.5 million kr* |

At the number of homes the page suggests for each roof, 19,400* for the municipal ones. Roofs near each other count some homes twice. The
middle municipal roof is earned back in 13 years* when the spare power is sold, 19* when the homes' part is given away. What the table says
best: hospitals and universities should put panels up for themselves; sports halls, schools and kindergartens are the ones with power over.

## What the screen does

- An address picks the nearest public roof with something for it, within 400 m; a tap on a pale roof or a line in the list picks that one.
- The roof shows its sun and its panels, the homes that share turn blue, the nearest first. A slider sets how many.
- One sentence says what each would save, the next what it costs the owner. Under it, who gets the power, the price, the owner's money back,
  homes on the same transformer, and the list of roofs with most to share. `#<roof>` in the address opens a given roof.

## How a number comes about

| step | from | trust |
|---|---|---|
| Which buildings are public, and whose | OpenStreetMap tags and names, by the rules in `sites.py`, with a short table of cases judged by hand | not the land register; some may be rented or sold, listed buildings are not marked |
| Sun, shade, panels, output | Tagsol's method, used as it is | against seven published roofs the middle gap was 6 %, the largest 16 % |
| What a roof is made of | not seen by the scan | glass and grass can count as free; Prismen (clear plastic) and Korsgadehallen (grass) are left out by hand |
| What the building uses | floor area × kWh per m²: school 19, daycare 29, office 42 (KORA 2015, median of Danish municipal buildings); hall 40, pool 150, care 45, culture 50, campus 90, hospital 110 | the last six are guesses; they decide how much is left over |
| When it uses it | German standard profiles by the hour; schools rest in weekends and Copenhagen's school holidays | German, and a rule |
| Homes | ground covered × floors ÷ 82 m², 2,000 kWh a year each, at most 2,500 within 400 m | a guess |
| What a shared kWh saves | the hour's spot price with VAT; tariffs and electricity tax are still paid | how the draft rules read; the cheaper local tariff is not counted |
| Price | installers' listed totals without VAT, 1 % a year for upkeep | not in it: a stronger roof, a crane, a grid connection, running the sharing |
| Same transformer | each home goes to the nearest station on the map | a guess; Radius knows the real answer |

## The rules, looked up 30 December 2026

- Sharing over the public grid (energideling): a draft order, in hearing 7 September to 5 October 2026
  (https://hoeringsportalen.dk/Hearing/Details/71441), planned to start 1 January 2027. No sign of adoption was found. A common system for it
  is expected in 2028. When it is adopted, the grey note on the screen (`words.ts`, `law`) must be changed.
- Municipalities may own solar plants without a separate company since 14 September 2026.
- Radius has a cheaper tariff until 31 December 2027 for two or more customers on one 10/0.4 kV station and at least 25 kW.

## Who does this already

NIRAS screens municipal roofs, without homes. Consolectiv (EU project) simulates sharing, without a real map. The city's solar map and
sologvindinfo.dk show sun only. Nobody was found who matches Copenhagen's public roofs with homes. That was a web search, not proof.

## Remake

| command | what it does |
|---|---|
| `python3 scripts/faellestag/sites.py <height scan> <Copenhagen.osm.pbf> <radiation.json> <work>` | finds the roofs, lays the panels, about a minute |
| `python3 scripts/faellestag/write.py <work> <Tagsol's cache>` | the hours, writes `public/data/faellestag`; then `npm run data:lock` |
| `npm run build && node scripts/faellestag/shots.mjs [scene]` | the screen in 11 situations, `docs/renders/faellestag` |
| `npm run build:faellestag` | the page alone, for a project of its own |

Next proof needed: the real yearly use of three schools and two halls, and which of the roofs the city would let anyone build on.
