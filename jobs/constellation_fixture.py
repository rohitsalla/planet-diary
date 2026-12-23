"""600 random directions with Skyfield's constellation answer -> tests/fixtures/constellations.json"""
import json
from pathlib import Path
import numpy as np
from skyfield.api import load_constellation_map, position_of_radec
r = np.random.default_rng(7)
ra, dec = r.uniform(0, 360, 600), np.degrees(np.arcsin(r.uniform(-1, 1, 600)))
names = load_constellation_map()(position_of_radec(ra / 15, dec))
rows = [[round(float(a), 6), round(float(d), 6), str(n)] for a, d, n in zip(ra, dec, names)]
(Path(__file__).resolve().parents[1] / "tests/fixtures/constellations.json").write_text(json.dumps(rows))
