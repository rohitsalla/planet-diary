"""Milky Way, high-detail Earth and the deep-sky list.

    python jobs/build_cinema.py milkyway_2020_4k.exr 8k_earth_daymap.jpg 2k_earth_clouds.jpg 2k_earth_nightmap.jpg NGC.csv addendum.csv
"""
import csv, json, sys
from pathlib import Path

import numpy as np
import OpenEXR
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
PUB = Path(__file__).resolve().parents[1] / "apps/web/public"
mw, day, clouds, night, ngc, extra = sys.argv[1:7]
a = OpenEXR.File(mw).channels()["RGB"].pixels.astype(float)
a = np.clip((np.nan_to_num(a) - 0.003) * 1.5, 0, 1) ** (1 / 2.2)  # sRGB-like, equirectangular, RA 0h at centre, RA grows to the left
Image.fromarray((a * 255 + 0.5).astype("uint8")).resize((3072, 1536), Image.LANCZOS).save(PUB / "tex/milkyway.webp", quality=74, method=6)
Image.open(day).convert("RGB").resize((4096, 2048), Image.LANCZOS).save(PUB / "tex/earth_hd.webp", quality=72, method=6)
Image.open(clouds).convert("L").save(PUB / "tex/clouds.webp", quality=66, method=6)
Image.open(night).convert("RGB").save(PUB / "tex/night.webp", quality=72, method=6)

KIND = {"G": "Galaxy", "GPair": "Galaxy pair", "GTrpl": "Galaxies", "OCl": "Open cluster", "GCl": "Globular cluster", "PN": "Planetary nebula", "SNR": "Supernova remnant",
        "HII": "Nebula", "Neb": "Nebula", "EmN": "Nebula", "RfN": "Nebula", "Cl+N": "Cluster and nebula", "*Ass": "Star cloud", "**": "Double star", "Other": "Star group"}
def deg(s, k):
    p = s.lstrip("+-").split(":")
    v = (float(p[0]) + float(p[1]) / 60 + float(p[2]) / 3600) * k
    return -v if s.startswith("-") else v
out = {}
for f in (ngc, extra):
    for r in csv.DictReader(open(f, encoding="utf-8"), delimiter=";"):
        m = r["M"].strip() or (r["Name"][1:] if r["Name"][:1] == "M" and r["Name"][1:].isdigit() else "")
        if not m or not r["RA"] or r["Type"] == "Dup":
            continue
        mag = r["V-Mag"] or r["B-Mag"]
        out[int(m)] = [int(m), r["Common names"].split(",")[0], KIND.get(r["Type"], "Object"), round(deg(r["RA"], 15), 4), round(deg(r["Dec"], 1), 4), float(mag) if mag else None, float(r["MajAx"]) if r["MajAx"] else None]
print(len(out), "Messier objects; missing", [i for i in range(1, 111) if i not in out], "no magnitude", [k for k, v in out.items() if v[5] is None])
(PUB / "pat/messier.json").write_text(json.dumps([out[k] for k in sorted(out)], ensure_ascii=False, separators=(",", ":")))
