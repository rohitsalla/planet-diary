"""Cities and nearby stars for the lab.

    python jobs/build_places.py cities15000.zip hygdata_v41.csv
"""
import csv, json, sys, zipfile
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "apps/web/public/pat"
rows = zipfile.ZipFile(sys.argv[1]).read("cities15000.txt").decode().splitlines()
cities = []
for r in rows:
    f = r.split("\t")
    if int(f[14]) >= 100000 or f[7] == "PPLC":
        cities.append((int(f[14]), f[1], f[2], f[8], round(float(f[4]), 3), round(float(f[5]), 3), f[17]))
cities.sort(reverse=True)
zones = sorted({c[6] for c in cities})
# name, plain-letter name if different, country, lat, lon, time zone index; largest first
(OUT / "cities.json").write_text(json.dumps({"zones": zones, "cities": [
    [n, a if a != n else "", cc, la, lo, zones.index(z)] for _, n, a, cc, la, lo, z in cities]}, ensure_ascii=False, separators=(",", ":")))

stars = []
for s in csv.DictReader(open(sys.argv[2], encoding="utf-8")):
    d = float(s["dist"]) * 3.26156
    if s["id"] == "0" or not 0 < d <= 130:
        continue
    name = s["proper"] or (f"{s['bayer']} {s['con']}" if s.get("bayer") else "") or s["gl"].strip() or (f"HIP {s['hip']}" if s["hip"] else f"HD {s['hd']}" if s["hd"] else "")
    k = 3.26156
    stars.append([name, *(round(float(s[c]) * k, 2) for c in "xyz"), round(d, 2), float(s["mag"]), round(float(s["ci"] or 0.6), 2), 1 if s["proper"] else 0])
stars.sort(key=lambda s: s[4])
# name, x y z (light-years, equatorial J2000), distance, magnitude, colour index, has a proper name
(OUT / "near.json").write_text(json.dumps(stars, ensure_ascii=False, separators=(",", ":")))
print(len(cities), "cities", len(stars), "stars", [(s[0], s[4]) for s in stars[:4]], [f.stat().st_size for f in OUT.glob("*.json")])
