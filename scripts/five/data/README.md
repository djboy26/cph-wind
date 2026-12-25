# How the data under public/five was made

Python scripts, kept as they were run on 25 December 2026, each in one folder of downloaded files. They are a record, not a one-command build.

| page | order | what |
|---|---|---|
| all | `ov.py` | cuts a box out of the Overture Maps parquet files |
| relief | `rel.py`, `graph.py`, `relx.py` | OpenStreetMap extract to walking streets, toilets, water and parks |
| hours | `hr2.py`, `dem.py`, `mkh.py`, `fr.py`, `hx.py`, `strip.py` | people, heights, hospitals, speeds per cell; `strip.py` drops the far shore of the lake |
| hours | `shade.py`, `wide.py` | the two hill pictures |
| hours | `../best.ts` | the ten best places, worked out with the page's own code |
| europe (milder, warm) | `pw.py`, `clim.py`, `es.py`, `europe.py`, `mend.py` | NASA POWER weather and sunlight, Eurostat tables, one row per region; `mend.py` fills regions with no sunlight reading from the nearest one |
| metres | `metres.csv`, `metres.py` | prices per square metre typed from boligvalget.dk (Finans Danmark, BM010, third quarter 2026), joined to Overture's municipal borders |
