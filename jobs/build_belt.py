"""Pack asteroid orbits for the belt view:  python jobs/build_belt.py ast.json"""
import gzip, json, sys
from pathlib import Path
import numpy as np
d = json.load(open(sys.argv[1])); k = {n: i for i, n in enumerate(d["fields"])}
r = [q for q in d["data"] if all(q[k[c]] for c in ("a", "e", "i", "om", "w", "ma", "H")) and 0.5 < float(q[k["a"]]) < 7]
# Orbits quoted for another date are rolled forward along the same ellipse.
r.sort(key=lambda q: float(q[k["H"]]))  # largest first, so slower devices can draw just the first part
v = lambda c: np.array([float(q[k[c]]) for q in r])
turn = lambda x: np.round((x % 360) / 360 * 65536).astype(int) % 65536
out = np.concatenate([np.round((v("a") - 0.5) * 1e4), np.round(v("e") * 65535), np.round(v("i") / 180 * 65535), turn(v("om")), turn(v("w")), turn(v("ma") + 0.9856076686 / v("a") ** 1.5 * (2461200.5 - v("epoch")))]).astype("<u2")
p = Path(__file__).resolve().parents[1] / "apps/web/public/pat/belt.bin"
p.write_bytes(gzip.compress(out.tobytes(), 9, mtime=0)); print(len(r), "of", len(d["data"]), p.stat().st_size, r[0][0], r[1][0], r[3][0])
