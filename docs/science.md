# Scientific notes

## What is calculated
Positions come from JPL's DE441, read with `jplephem` and refitted as shorter Chebyshev series (`jobs/build_ephemeris.py`). Vectors are kilometres in the ICRF; time is TDB. Planets are stored relative to the Sun and the Moon relative to Earth. Mercury, Venus, Earth and the Moon are body centres. Mars and everything beyond are system barycentres.

| Check | Result |
|---|---|
| Packed copy against DE441, 29 points in every interval, 1900–7058 | worst 0.47 km |
| Packed copy against JPL Horizons, 10 bodies, 10 dates from 1900 to 7026 | worst 0.40 km |
| Astrometric direction from Earth's centre against Horizons | worst 0.07 arcsecond (Moon), 0.012 for the rest |
| DE440 against DE441, 1969–2149, Sun-centred planets and geocentric Moon | under 0.02 km |
| Mars stations 2024–2027 against Skyfield | same second |

These numbers say how faithfully the app follows the model. They are **not** the physical uncertainty in the year 7026, which JPL describes in the DE440/441 paper.

## Conventions
- **Sky directions** are astrometric: light time is included, aberration and light deflection are not. That matches catalogue star positions. They are geocentric, so the Moon can differ by up to about 1° from a real observer's view.
- **Turnarounds** (stations) are zeros of the rate of astrometric ecliptic longitude on the fixed J2000 ecliptic. Stations in right ascension fall on slightly different dates.
- **Dates** are proleptic Gregorian. Through 2035 they are shown in the visitor's time zone. Later dates are TDB, because leap seconds and time zones that far ahead cannot be known.
- **Projected** labels dates from 2650 on, where DE440, JPL's model for the present era, ends.
- **Local horizon, rise and set times and eclipses** are not implemented.

## Find my sky again
Two measures, both root-mean-square degrees over three bodies:
- *Triangle*: differences between the three pairwise separations. Turning or mirroring the pattern does not change it.
- *Places*: the angle between each body's saved and candidate direction.

The scan uses a speed limit. No body moves faster against the stars than a known rate (`MAX_RATE`, checked against DE441 over the full range in `rates.test.ts`), so the score has a maximum slope. When the score is far above the third-best result so far, the scan skips ahead by the time a better one would need to appear. Otherwise samples are close enough that a dip deeper than 0.1° cannot hide between them. Results are compared with a brute-force scan in `search.test.ts`.

## Illustrative parts
The swirl while jumping between dates, planet surface maps, globe rotation, and the "distances squeezed" and "globes enlarged" modes. The caption under the 3D view always says which are on.
