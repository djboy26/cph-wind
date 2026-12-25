# Five maps for five problems

DJ asked on 25 December 2026 for five map websites that solve real problems, found through surveys and research, in five markets. Built the same day. Way in: `/five`. An asterisk marks an estimate.

| page | market | problem and source | already there | what the page adds, and its limit |
|---|---|---|---|---|
| `/relief` | health, city life | 20 % of 2,089 UK adults do not go out as often as they would like for lack of toilets (RSPH 2019) | Copenhagen's own toilet map | Walks that stay within a chosen time of a toilet. At 8 minutes 53 %* of shortest walks break the limit and 95 %* of those can be mended, usual detour 9 %*. The survey is British. |
| `/hours` | health care, aid | 29 % of sub-Saharan Africa is over 2 hours from a public hospital (Ouma 2018) | WHO AccessMod, HeiGIT | Place a hospital in Malawi and see the count change. Ten best places lift walking reach from 33 to 39 %*, a bicycle lifts it to 64 %*. |
| `/metres` | housing | a 60 m² flat in Copenhagen asks for over twice the average income (city housing report 2026) | CORRECTIV map, bank calculators | Any job, any municipality, a plan in true scale. Two rules of thumb*, no bank approval. |
| `/milder` | travel | 52 % of 6,076 European travellers want less touristy places, 16 % milder weather (ETC, May 2026) | Polarsteps index of 25 countries | Heat and crowds by region and month. 50 km weather grid. |
| `/warm` | energy | nearly 1 in 11 in the EU cannot keep warm (Eurostat 2025) | EU figures, PVGIS | Where shared solar lowers most cold homes' bills: about €30* (Hungary) to €270* (Sicily) a year for 1 kW, €157* on average. Lowers the bill, does not heat in January. |

- Code: `src/five/<page>`, shared parts in `src/five/shared`, the two European pages share `src/five/europe`. Data: `public/five`. How the data was made: `scripts/five/data/README.md`.
- Maths and tests: `ways.ts`, `reach.ts`, `afford.ts`, `pick.ts`, `share.ts`, `project.ts` (equal-area projection, checked against the sphere).
- Render only with `node scripts/five/shots.mjs [scene]` after a build. `npm run build:five` builds these pages alone.
- Not public. The preview link of the branch asks for a Vercel login.

## Weakest points
- Nobody outside has tried any of them.
- `/metres` takes pay from a second-hand source that cites Statistics Denmark, table LONS20. Check it against the table before relying on it.
- `/warm` uses one panel price for all of Europe (€1,200 per kW*) and assumes that homes can use all the power as it is made.
- `/hours` misses about 15 smaller mission hospitals.
