# Planet Diary

See where the planets are now, travel to any date from 1900 to 7026, save a night that matters to you, and find the next time the sky lines up the same way.

It runs entirely in the browser: no account, no server, and the diary never leaves your device.

## What it does
- **3D Solar System** you can rotate, zoom and fly through, live or at up to 10 years a second, forwards or backwards
- **From Earth** (or another planet): look around at the real stars and constellations, with each planet's looping path
- **5,000 years of time travel** on real JPL DE441 positions
- **Find my sky again**: pick a night and three bodies, search up to 5,000 years, and compare the two skies with a slider
- **Mars turnarounds**: replay 2024–25 and see the next ones
- **The lab**: ten 3D experiments. Find repeating cycles and test them on centuries they never saw, bet against them, see 24,000 skies as one shape, list planet meetings, find Neptune from Uranus alone, change gravity, and see your birth sky, your age in every planet's years and how far your light has travelled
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
| `apps/web/src/lab` | The lab: one shared 3D stage and ten experiments |
| `apps/web/src/view` | 3D scene, sky band, comparison chart |
| `apps/web/src/ui` | Panels and controls |
| `apps/web/public/eph` | Packed DE441, 24 MB in 45-year pieces, loaded as needed |
| `apps/web/public/pat` | Cycle curves, sample nights, cities and nearby stars, 2.5 MB, loaded only by the lab |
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
If a `.bin` file changes, raise `V` in `apps/web/src/lab/data.ts` so browsers fetch the new one.

## Credits
- Planetary positions: JPL DE441 (Park, Folkner, Williams & Boggs 2021), via NAIF. Reference values: JPL Horizons.
- Stars: Yale Bright Star Catalogue, 5th edition (Hoffleit & Warren 1991)
- Constellation lines: [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn, BSD 3-Clause ([licence](docs/licenses/d3-celestial.txt)). Boundaries: Roman 1987, via [Skyfield](https://rhodesmill.org/skyfield/).
- Planet surface maps: [Solar System Scope](https://www.solarsystemscope.com/textures/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), resized and recompressed
- Nearby stars: [HYG database](https://github.com/astronexus/HYG-Database) by David Nash, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). `near.json` is a trimmed copy and stays under that licence.
- Cities: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Leap seconds: IERS via IANA. Historic ΔT: US Naval Observatory.
- Fonts: Newsreader and Instrument Sans, SIL Open Font License
