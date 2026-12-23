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
- **Eclipses** are not implemented. A local horizon and rise and set times exist only in the lab's birth sky, for 1901 to now.

## Find my sky again
Two measures, both root-mean-square degrees over three bodies:
- *Triangle*: differences between the three pairwise separations. Turning or mirroring the pattern does not change it.
- *Places*: the angle between each body's saved and candidate direction.

The scan uses a speed limit. No body moves faster against the stars than a known rate (`MAX_RATE`, checked against DE441 over the full range in `rates.test.ts`), so the score has a maximum slope. When the score is far above the third-best result so far, the scan skips ahead by the time a better one would need to appear. Otherwise samples are close enough that a dip deeper than 0.1° cannot hide between them. Results are compared with a brute-force scan in `search.test.ts`.

## The lab
| Experiment | Method | Check |
|---|---|---|
| Cycle hunter | For each body, the mean of u(t)·u(t+lag) over 2000–4500 for every lag up to 1,000 years, by FFT. The miss is √(2(1−mean)). A listed cycle is a local minimum at least 20% better than every shorter one. | "Test on unseen years" compares 400 random nights after 4500 with the nights one lag earlier, in the browser. In a trial of 23 cycles the unseen miss was mostly within about 10% of the learned one (worst 22%, for a weak 1-year cycle), and always below random guessing. |
| Beat the pattern | The rival cycle is the best Sun-and-planet lag under 100 years. "Steady pace" adds a year at the planet's mean motion to last year's place. | Truth is the packed DE441 |
| Every sky at once | 24,000 nights, one at a random moment in each of 24,000 equal slots. "1 night in N" is a count from this sample, so small counts are rough. | Sample nights recomputed from the packed DE441 |
| Planet meetings | Sign changes of the difference in ecliptic longitude, timed at the smallest separation nearby. The five-planet stretch is the shortest arc of longitude holding all five, ranked against all 1,872,588 nights. | Jupiter–Saturn passings of 2020, 2040, 2060, 2080 and 2100; a brute-force count for Venus and Mars |
| Hidden planet | Uranus is integrated under the Sun, Jupiter and Saturn from its true start. What no small change of starting orbit can absorb is the leftover drift. A trial planet on a circular orbit in the ecliptic is fitted to it by linear perturbation theory, mass free. | In 12 windows from 1920 to 3100 the best direction was within 12° of Neptune. Distance and mass trade off, so they are often wrong. |
| What if? | Newtonian N-body, fourth-order symplectic, steps shortened near close passes. No relativity, moons or tides. | Follows DE441 to 0.002 AU over ten years; energy steady to 1 part in 10⁸ |
| Your birth sky | IAU 1976 precession, mean sidereal time from UTC, topocentric parallax, light time and annual aberration. No nutation. Refraction only in rise and set times. Clock times use each city's own time zone history. | Horizons altitude and azimuth, 4 cities, 4 dates, 4 bodies: worst 0.16 arcminute |
| Your life in orbits | Turns of true heliocentric longitude since birth | Returning longitude matches to 0.00001° |
| Your light | Distances from the HYG catalogue, one light-year a year. Stars are drawn at their 2000 positions. | |

The "unseen" centuries are unseen by the pattern, not by JPL's model, which supplies the truth in every experiment. Hidden planet is a reconstruction in the same sense: the path of Uranus comes from a model that includes Neptune.

## Illustrative parts
The whole of *What if?*. The swirl while jumping between dates, planet surface maps, globe rotation, and the "distances squeezed" and "globes enlarged" modes. The caption under the 3D view always says which are on.
