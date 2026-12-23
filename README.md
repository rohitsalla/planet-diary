# Planet Diary

See where the planets are now, travel to any date from 1900 to 7026, save a night that matters to you, and find the next time the sky lines up the same way.

It runs entirely in the browser: no account, and the diary never leaves your device. The live pages ask public agencies such as NASA and NOAA for data directly, so those sites see an ordinary web request from you.

## What it does
- **3D Solar System** you can rotate, zoom and fly through, live or at up to 10 years a second, forwards or backwards
- **From Earth** (or another planet): look around at the real stars and constellations, with each planet's looping path
- **5,000 years of time travel** on real JPL DE441 positions
- **Find my sky again**: pick a night and three bodies, search up to 5,000 years, and compare the two skies with a slider
- **Mars turnarounds**: replay 2024–25 and see the next ones
- **The lab**: 32 3D experiments
  - *Live now*: the Sun, aurora, earthquakes, storms, fires, space stations, NASA's dishes, launches, passing asteroids and newly found supernovae; and what to look at tonight from your city
  - *Deep space*: a ray-traced black hole, the sky near light speed, planets crossing other stars, 43,843 real asteroids, and how far back in time each thing you see really is
  - *Time*: from the first light to drifting continents and the Sun's death, and the Milky Way meeting Andromeda
  - *Work with real data*: hunt for planets in Kepler measurements, read starlight, listen to colliding black holes, and open telescope images, including your own FITS files
  - *Predict*: every eclipse to the year 7026 and what your city sees, routes to other planets, and turning aside an invented asteroid
  - *Imagine*, always labelled as invented: a wormhole, a world builder, other civilisations, and a message to decode
  - *What the data says*: a search of public catalogues for hidden patterns, each tested against chance and on data it had not seen
  - *Patterns and predictions*: find repeating cycles and test them on centuries they never saw, bet against them, see 24,000 skies as one shape, list planet meetings, find Neptune from Uranus alone, change gravity, and see your birth sky, your age in every planet's years how far your light has travelled, and a certificate of the moment you arrived
- **Diary** stored in the browser, with export and import

Accuracy, conventions and limits are in [docs/science.md](docs/science.md).

## Run it
```bash
cd apps/web
npm ci
npm run dev
```
`npm test` checks positions against saved JPL Horizons results.

## Layout
| Path | Contents |
|---|---|
| `apps/web/src/engine` | Time scales, ephemeris reader, sky geometry, searches |
| `apps/web/src/lab` | The lab: one shared 3D stage and 32 experiments |
| `apps/web/src/view` | 3D scene, sky band, comparison chart |
| `apps/web/src/ui` | Panels and controls |
| `apps/web/public/eph` | Packed DE441, 24 MB in 45-year pieces, loaded as needed |
| `apps/web/public/live` | Asteroid passes, exoplanets and new supernovae, refreshed once a day by the deploy workflow |
| `apps/web/scripts` | The daily refresh |
| `apps/web/public/pat` | Cycle curves, sample nights, cities, nearby stars, asteroids, deep-sky objects, search results, light curves, spectra, telescope images and black-hole mergers, loaded only by the lab |
| `jobs` | Scripts that build the data and reference fixtures |
| `data/manifests` | Source URLs, checksums and coverage |

## Rebuild the data
Only needed to change the range or precision. Download [`de441_part-1.bsp` and `de441_part-2.bsp`](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/) (3.3 GB together), then:
```bash
pip install -r jobs/requirements.txt
python jobs/build_ephemeris.py de441_part-1.bsp de441_part-2.bsp
```

The lab's files come from the same kernels, plus `cities15000.zip` from [GeoNames](https://download.geonames.org/export/dump/) and `hygdata_v41.csv` from [HYG](https://github.com/astronexus/HYG-Database):
```bash
python jobs/build_patterns.py de441_part-1.bsp de441_part-2.bsp
python jobs/build_places.py cities15000.zip hygdata_v41.csv
```
The asteroid belt, sky pictures and pattern search have their own scripts: `jobs/build_belt.py`, `jobs/build_cinema.py`, `jobs/build_more.py` and `jobs/hunt.py`. Each says at the top what it needs; the source links are in [docs/science.md](docs/science.md).

If a `.bin` file changes, raise `V` in `apps/web/src/lab/data.ts` so browsers fetch the new one.

## Credits
- Planetary positions: JPL DE441 (Park, Folkner, Williams & Boggs 2021), via NAIF. Reference values: JPL Horizons.
- Stars: Yale Bright Star Catalogue, 5th edition (Hoffleit & Warren 1991)
- Constellation lines: [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn, BSD 3-Clause ([licence](docs/licenses/d3-celestial.txt)). Boundaries: Roman 1987, via [Skyfield](https://rhodesmill.org/skyfield/).
- Planet surface maps: [Solar System Scope](https://www.solarsystemscope.com/textures/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), resized and recompressed
- Nearby stars: [HYG database](https://github.com/astronexus/HYG-Database) by David Nash, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). `near.json` is a trimmed copy and stays under that licence.
- Cities: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Milky Way: [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851), NASA/Goddard Space Flight Center Scientific Visualization Studio
- Deep-sky objects: [OpenNGC](https://github.com/mattiaverga/OpenNGC) by Mattia Verga, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). `messier.json` is a trimmed copy and stays under that licence.
- Asteroids, close approaches and fireballs: [JPL Solar System Dynamics](https://ssd-api.jpl.nasa.gov/)
- Exoplanets: [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/), operated by Caltech under contract with NASA
- Ancient coastlines: [GPlates Web Service](https://gws.gplates.org/), model of Merdith et al. 2021, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), redrawn as distance maps
- Black-hole mergers: [Gravitational Wave Open Science Center](https://gwosc.org/), LIGO, Virgo and KAGRA
- Star brightness: NASA's Kepler mission, from [MAST](https://archive.stsci.edu/missions-and-data/kepler)
- Spectra: [Sloan Digital Sky Survey](https://www.sdss.org/), Data Release 17
- Telescope images: M51 from the Sloan Digital Sky Survey and M13 from the [Two Micron All Sky Survey](https://www.ipac.caltech.edu/2mass/), through NASA's [SkyView](https://skyview.gsfc.nasa.gov/)
- New supernovae: [ALeRCE](https://alerce.science/), from Zwicky Transient Facility alerts
- Eclipse reference values: [NASA eclipse catalogues](https://eclipse.gsfc.nasa.gov/), predictions by Fred Espenak and Jean Meeus
- Live data: [NOAA SWPC](https://www.swpc.noaa.gov/), [USGS](https://earthquake.usgs.gov/), [NASA EONET](https://eonet.gsfc.nasa.gov/), [NASA Deep Space Network](https://eyes.nasa.gov/dsn/), [Launch Library 2](https://thespacedevs.com/llapi), [CelesTrak](https://celestrak.org/)
- Sunspot numbers: [WDC-SILSO](https://www.sidc.be/SILSO/), Royal Observatory of Belgium, Brussels, [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Kp index: [GFZ Potsdam](https://kp.gfz.de/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Only results worked out from them are included here.
- Satellite positions: [satellite.js](https://github.com/shashwatak/satellite-js), MIT
- Leap seconds: IERS via IANA. Historic ΔT: US Naval Observatory.
- Fonts: Newsreader and Instrument Sans, SIL Open Font License
