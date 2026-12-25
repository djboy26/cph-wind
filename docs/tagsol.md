# Tagsol: the one-screen roof solar page

Started 2026-12-25. The ask: "something that is sure to create value, but does not need testers on the ground at this stage". Approved
the same day: "The solar page would be one screen. A housing block types its address, sees its own 3D roof coloured by yearly sun, and
reads what each flat would earn, or that it doesn't pay." Page: `tagsol.html`, code: `src/tagsol`, data: `public/data/tagsol`, scripts:
`scripts/tagsol`. It borrows Medvind's 3D city and address search and changes neither. "Tagsol" (sun on the roof) is a working name.

## What the screen does

- An address or a tap picks a block. Its roof in the 3D city takes the colour of a year's sun, one value per square metre.
- One sentence says what each home would earn a year, or that panels do not pay. Under it: what each pays in, years to earn it back, and
  what is left if all of it is borrowed.
- One slider sets the number of panels. They lie on the roof where they fit, the best places first. It starts at the size that leaves most.
- Homes and price can be typed over. The state's subsidy is a switch, off by default. `#lat,lon` in the address opens a given roof.

## How a number comes about

| step | from | trust |
|---|---|---|
| Sun | DMI station 06188 (Sjælsmark), global radiation by the hour, 2016 to 2025: 1,062 kWh/m² a year on the flat | measured, 22 km north; split in direct and scattered light by Erbs' formula |
| Shade | horizon in 36 directions out to 300 m from every square metre of roof, laser scan at 1 m (Danmarks Højdemodel) | measured shape; trees count as solid all year, houses newer than the scan are missing |
| Slope and way of each part of the roof | the same scan | parts under 8° count as flat and get low racks at 10° towards the south |
| Panels that fit | 1.13 × 1.76 m, 440 W, rows along the walls, at least 3 together, none that would make under 500 kWh a year per kW | a layout by rule; nobody has been on the roof |
| Output | sun on the panel × 0.85 for heat, wiring and inverter | see the check below |
| Used in the block or sold | output by the hour against the German standard load profile for homes (BDEW H25), 2,000 kWh per home | the profile is German, the use per home a round figure |
| Worth of a kWh | spot price DK2 by the hour, 20 December 2025 to 19 December 2026, Radius' tariff, Energinet's tariffs, electricity tax 0.008 kr, VAT | today's prices; the low tax runs out after 2027 |
| Price | installers' own published totals, VAT included: 4 kW 53,000 kr, 10 kW 130,000, 25 kW 235,000, 40 kW 355,000, 60 kW 507,500, 80 kW 660,000 | list prices, not offers |
| Upkeep, ageing | 1 % of the price a year including one inverter; output falls 0.4 % a year; 25 years | rules of thumb from the trade |
| Homes | ground covered × floors ÷ 82 m² | a guess, to be typed over |

A block "pays" when what is left after upkeep covers a loan of the whole price at 5 % over 20 years. If not, but it is earned back within 25
years, the page says it is too little to borrow for. Beyond 25 years it says the panels would not pay.

## Check against known roofs

The city publishes yearly output for eight Copenhagen roofs. Seven lie in the area; the page's
method on them, kWh a year per kW:

| roof | published | here | gap |
|---|---|---|---|
| Refshalevej 147 | 929 | 950 | +2 % |
| Vinkelgården, Tomsgårdsvej 83–105 | 960 | 926 | −4 % |
| Amagerparkgård, Polensgade | 1,051 | 1,000 | −5 % |
| Østerbrogade 95 | 811 | 862 | +6 % |
| Storgården, Tomsgårdsvej | 915 | 855 | −7 % |
| Fuglebakkevej 88 | 900 | 994 | +10 % |
| Murergade 5–9 (described as facade panels) | 777 | 902 | +16 % |

Middle gap 6 %. The eighth, Birkedommervej 85–93, is outside the area.

Those figures are estimates by advisers and installers, not meter readings. The real test is the meters of plants that are running.

## What comes out for the whole inner city

4,771 of the 8,163 roofs are ones the map says people live under. For those, by the rules above, all estimated (printed by `verdicts.ts`, 2026-12-25):

| answer | no subsidy | with the state's subsidy |
|---|---|---|
| pays, even when all of it is borrowed | 37 % of blocks, 74 % of homes | 57 % of blocks, 84 % of homes |
| earned back in 25 years, too little to borrow for | 57 % | 38 % |
| does not pay | 1 % | 1 % |
| no room for panels | 5 % | 5 % |

Where it pays without subsidy the middle block earns each home about 530 kr a year (half lie between 440 and 640), after about 11 years to
earn it back. That is real money for a block, about 33,000 kr a year for 61 homes, and small money for one home.

The subsidy column gives every block the subsidy; the pool of 14.8 million kr covers about 110 plants of the middle size (34 kW).

## What the page cannot know

- Whether the block has, or can get, **one shared meter**. Without it the power cannot be used across the homes and most of the gain is gone.
- The state of the roof, whether it can carry the weight, chimneys and hatches smaller than the scan sees, fire rules.
- Listed and protected buildings, local plans, building permits.
- Tax on power sold, and future prices.

## The state's subsidy

Tilskudspuljen for solceller på etageboligbygninger opens **4 January 2027 at 10:00**: 4,000 kr per kW from 15 kW, at most 1 million per
application, 14.8 million in all for 2027, first come first served. Work must not have begun. Source:
sparenergi.dk/privat/tilskudspuljen-solceller-paa-etageejendomme (read 25 December 2026).

## Rebuilding the data

    python3 -I scripts/tagsol/roofs.py <folder with the height scan> <Copenhagen.osm.pbf> <radiation.json>
    python3 scripts/tagsol/money.py <cache folder>   # prices and tariffs, writes src/tagsol/worth.json and fetches radiation.json
    npm run data:lock

`scripts/tagsol/verdicts.ts` prints the answer for every roof. `node scripts/tagsol/shots.mjs` photographs the page.

## Its own address

`npm run build:tagsol` builds the page alone, at the root. In the whole build it is at `/tagsol`.

## Left out on purpose

Batteries, electric cars, heat pumps, roofs outside the inner city, lead forms, installers, accounts, printing.
