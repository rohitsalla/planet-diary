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
- **Eclipses** exist only in the lab. A local horizon and rise and set times exist only in the lab: the birth sky, from 1901 to now, and tonight's sky.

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
| Mission control | Readings as published. Space stations by SGP4 from CelesTrak orbits. | Station positions against Skyfield, within 0.1° |
| What's up tonight | Topocentric altitude with a simple brightness model for each planet, twilight limits and airmass | Twilight within 20 seconds of Skyfield. Planet magnitudes within 0.35, except Saturn, whose rings are not modelled fully |
| Black hole | Schwarzschild light paths traced per pixel, camera hovering, gas on circular orbits with Doppler and gravitational shift. No spin. | Bending and time dilation against the exact formulas |
| Near light speed | Exact aberration, Doppler shift and constant-thrust travel | Textbook 1 g journeys |
| Other worlds | Published periods, sizes and orbits; quadratic limb darkening; circular orbit. Times are corrected for Earth's distance from the Solar System's centre. | Median transit length within 5% of the published one |
| Asteroid belt | 43,843 asteroids brighter than H 14.5, on fixed ellipses from epoch JD 2461200.5 | Within 0.02 AU of Horizons on the test dates; drifts over decades |
| Time machine | Coastlines at 31 ages, blended. The Sun follows published evolution tables (Sackmann et al. 1993; Schröder & Smith 2008). The web of matter uses Zel'dovich's approximation from invented ripples. | Age of the universe and distances for the measured expansion. Land before 600 million years ago, the look of the young Earth, and the endings are invented. |
| When galaxies collide | Two spread-out masses with drag, and stars that feel both. Drag and spread were tuned so a head-on path merges when published models say. | The merger odds are quick trials over measured errors. They leave out M33 and the Large Magellanic Cloud. |
| Looking back in time | Light travel time in a flat universe with the measured expansion | Age 13.79 billion years, edge at 45 to 46.5 billion light-years |
| Eclipses | Shadow geometry on DE441, with light time, for an oblate Earth. City views assume a flat horizon. | NASA's catalogues in four periods between 1901 and 3000: within 1.5 minutes, and two kinds differ, both at the border between types. One extremely faint lunar eclipse in 2027 is missed. The track's place drifts after about 2100, because Earth's rotation can't be known that far ahead. |
| Plan a mission | Lambert's problem between real planet positions, with a parking orbit at each end. No flybys. | The 2020 window falls within 20 days of 25 July (Perseverance left on the 30th), and the 2026 window within 25 days of 8 November |
| Save the Earth | An invented asteroid on a two-body orbit. Chance is the share of possible paths that hit. | A DART-sized blow gives the change of speed measured on Dimorphos |
| Ripples in space | Leading-order inspiral, then the ringing of the final black hole. The sound plays at its true pitch, or higher for small speakers. | Pitch, length and strength of GW150914 |
| Read the starlight | Known lines matched against the spectrum at every redshift | Survey redshift recovered within 0.6% for every sample but one, whose lines are too weak for this simple match |
| Hunt for planets | Box search over folded Kepler brightness. A dip counts only if it repeats steadily through the record. | Finds a known planet's period, or half or double it, in all four stars. Five wrong rhythms on Star 1 are all rejected. |
| Telescope pictures | FITS images read in the browser. Height is brightness. | Sky position of M13 |
| Through a wormhole | Exact light paths through an Ellis wormhole. No matter known could hold one open. | Rays enter exactly inside the calculated mouth; bending far away is near the published formula |
| Build a world | Habitable zone from Kopparapu et al. 2013, with simple rules for air, tides, spin, moons and double stars | Earth passes every test; ten bad ideas each fail the right one |
| Are we alone? | A toy galaxy. Every number about life is a guess. | Settles at Drake's product |
| Decode a message | Two prime numbers of rows and columns, as in the 1974 Arecibo message. The senders are invented. | Only two widths ever fit |
| Cosmic birth certificate | The same positions as the rest of the site | |

The "unseen" centuries are unseen by the pattern, not by JPL's model, which supplies the truth in every experiment. Hidden planet is a reconstruction in the same sense: the path of Uranus comes from a model that includes Neptune.

## The pattern search
`jobs/hunt.py` writes `finds.json`. Every pattern is learned on one part of a record and scored on another.

**Do planets affect the Sun or Earth?** Six records were compared with 28 clocks (the time of year, the Moon and the planets), 168 pairs in all. Each rhythm was learned on the first half of a record and scored on the second. Chance was measured with wrong clocks running 4 to 30% fast or slow, and the limit allows for testing many pairs (false discovery rate).

- 15 pairs looked good before that correction, where luck alone gives about 8. Seven survived it.
- All seven belong to small asteroids or magnetic storms, and follow the time of year, the Moon's phase, or planet angles that stop standing out once those two are removed. The asteroid ones mostly reflect when telescopes can see.
- With seasons and Moon phase removed, one pair is left: small asteroids and Saturn's place beside the Sun. Saturn returns there every 378 days, so this is probably leftover season. It is not evidence that Saturn does anything.
- Nothing linked a planet to sunspots, magnetic storms or earthquakes. An effect too weak for this test could still exist.

**Rules other worlds follow**

| Pattern | Learned on | Checked on | Already known? |
|---|---|---|---|
| Dip in planet sizes, Sun-like stars | 1.86 Earth radii, 2,237 planets found by 2017. Shallow. | 1.79, 1,399 found since. Deeper than all 1,000 smoothed copies. | Yes, Fulton et al. 2017 |
| Pairs pile up just outside period ratios 1.5 and 2 | 49 against 21, and 35 against 11 | 26 against 6, and 24 against 7 | Yes, from Kepler |
| Neighbouring planets have similar sizes | correlation 0.62 | 0.58 | Yes, Weiss et al. 2018 |
| Gaps in the asteroid belt at 3:1, 5:2, 7:3 and 2:1 with Jupiter | a random half | the other half | Yes, Kirkwood 1866 |
| Magnetic storms repeat after 27 days | correlation 0.32 | 0.40 | Yes, the Sun's rotation |

**Missing planets.** Where one gap in a system is about twice its neighbours, a planet is guessed in the middle. Hiding 146 known planets one at a time, the rule spoke up 50 times with a median error of 5.3% in period; a random place in the same gap gives 25.6%. That test flatters the rule, because it only uses gaps that did hold a planet. Applied to what was known in each past year it named 38 seats, and one has been filled: Kepler-20 g, predicted at 38.98 days and found at 34.94. The 37 systems listed now are guesses, not discoveries.

Survey telescopes favour big planets close to their stars, so none of this is a fair count of the galaxy.

**Sources**, downloaded in December 2026:
- [Exoplanets](https://exoplanetarchive.ipac.caltech.edu/TAP/sync?format=csv&query=select+pl_name,hostname,sy_pnum,discoverymethod,disc_year,pl_orbper,pl_rade,pl_bmasse,pl_orbeccen,pl_orbsmax,pl_eqt,st_teff,st_rad,st_mass,st_met,sy_dist,tran_flag+from+pscomppars) (6,488), NASA Exoplanet Archive
- [Asteroid orbits](https://ssd-api.jpl.nasa.gov/doc/sbdb_query.html) with H under 14.5 (53,554), [close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) within 0.05 AU, 1900 to 2100 (44,491), and [fireballs](https://ssd-api.jpl.nasa.gov/doc/fireball.html) (1,074), JPL
- [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) of magnitude 6 and up since 1900 (14,495), USGS
- [Sunspot numbers](https://www.sidc.be/SILSO/INFO/sndtotcsv.php) (64,617 days), WDC-SILSO, CC BY-NC 4.0
- [Kp index](https://kp.gfz.de/app/files/Kp_ap_Ap_SN_F107_since_1932.txt) (34,689 days), GFZ Potsdam, CC BY 4.0

## Sources for the newer experiments
Prepared by `jobs/build_more.py`, downloaded in December 2026:
- [Ancient coastlines](https://gws.gplates.org/reconstruct/coastlines/), model MERDITH2021 (Merdith et al. 2021), CC BY 4.0, every 20 million years to 600
- [Gravitational-wave catalogue](https://gwosc.org/eventapi/json/GWTC/), GWOSC
- [Kepler light curves](https://archive.stsci.edu/missions/kepler/lightcurves/), MAST
- [SDSS DR17 spectra](https://dr17.sdss.org/)
- Images from [SkyView](https://skyview.gsfc.nasa.gov/): M51 in SDSS r, M13 in 2MASS J
- [Solar](https://eclipse.gsfc.nasa.gov/SEcat5/SEcatalog.html) and [lunar](https://eclipse.gsfc.nasa.gov/LEcat5/LEcatalog.html) eclipse catalogues, used only as a check

New supernovae come from [ALeRCE](https://api.alerce.online/) once a day. They are a computer's guess from the first few nights, often unconfirmed, and each shows how sure it is.

## Illustrative parts
In the lab: every experiment marked "Imagined", the look of the young Earth and of the asteroid, the size of the grid's ripples, the surfaces of other worlds and their stars, the black hole's gas, aurora height, and how far a planet floats in front of its star.

The whole of *What if?*. The swirl while jumping between dates, planet surface maps, globe rotation, and the "distances squeezed" and "globes enlarged" modes. The caption under the 3D view always says which are on.
