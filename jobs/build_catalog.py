"""Build the star, constellation and time tables used by the sky view.

    python jobs/build_catalog.py <folder with the raw downloads>

Raw inputs: bsc5.dat.gz (Yale Bright Star Catalogue, 5th ed.), lines.json and
cons.json (d3-celestial, BSD-3), leap.list (IANA/IERS), hdt.data (USNO).
Constellation boundaries: Roman 1987, as packaged by Skyfield.
"""
import gzip, json, re, sys
from pathlib import Path

import numpy as np
import skyfield

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps/web/public/cat"
raw = Path(sys.argv[1])
MAG = 5.3


def unit(ra, dec):
    ra, dec = np.radians(ra), np.radians(dec)
    return np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)], -1)


stars = []
for line in gzip.open(raw / "bsc5.dat.gz", "rt", encoding="latin-1"):
    line = line.rstrip("\n").ljust(197)
    if not line[75:83].strip() or not line[102:107].strip():
        continue
    ra = 15 * (int(line[75:77]) + int(line[77:79]) / 60 + float(line[79:83]) / 3600)
    dec = int(line[84:86]) + int(line[86:88]) / 60 + int(line[88:90]) / 3600
    dec = -dec if line[83] == "-" else dec
    num = lambda s: float(s) if s.strip() else 0.0
    # pmRA in this catalogue is already multiplied by cos(dec)
    stars.append(dict(hr=int(line[0:4]), ra=ra, dec=dec, mag=float(line[102:107]),
                      bv=num(line[109:114]), pr=num(line[148:154]), pd=num(line[154:160])))
bright = [s for s in stars if s["mag"] <= MAG]
pos = unit(np.array([s["ra"] for s in bright]), np.array([s["dec"] for s in bright]))
mags = np.array([s["mag"] for s in bright])

lines, missed = [], 0
for f in json.load(open(raw / "lines.json"))["features"]:
    segs = []
    for part in f["geometry"]["coordinates"]:
        idx = []
        for lon, lat in part:
            d = np.degrees(np.arccos(np.clip(pos @ unit(lon, lat), -1, 1)))
            near = np.where(d < 0.25)[0]
            idx.append(int(near[np.argmin(mags[near])]) if len(near) else -1)
        for a, b in zip(idx, idx[1:]):
            if a >= 0 and b >= 0 and a != b:
                segs += [a, b]
            else:
                missed += 1
    lines.append([f["id"], segs])

names = {f["id"]: [f["properties"]["name"], *[round(float(v), 2) for v in f["properties"]["display"][:2]]]
         for f in json.load(open(raw / "cons.json"))["features"]}

proper = {2491: "Sirius", 2326: "Canopus", 5340: "Arcturus", 7001: "Vega", 1708: "Capella", 1713: "Rigel",
          2943: "Procyon", 2061: "Betelgeuse", 7557: "Altair", 1457: "Aldebaran", 6134: "Antares",
          5056: "Spica", 2990: "Pollux", 2891: "Castor", 8728: "Fomalhaut", 7924: "Deneb", 3982: "Regulus",
          1165: "Alcyone", 617: "Hamal", 4534: "Denebola", 7121: "Nunki", 424: "Polaris", 5459: "Rigil Kentaurus"}

b = np.load(Path(skyfield.__file__).parent / "data/constellations.npz")
OUT.mkdir(parents=True, exist_ok=True)
(OUT / "stars.json").write_text(json.dumps({
    "epoch": "J2000", "maglimit": MAG,
    # ra deg, dec deg, V mag, B-V, pmRA*cos(dec) mas/yr, pmDec mas/yr
    "stars": [[round(s["ra"], 4), round(s["dec"], 4), s["mag"], s["bv"], round(s["pr"] * 1000), round(s["pd"] * 1000)] for s in bright],
    "names": {str(i): proper[s["hr"]] for i, s in enumerate(bright) if s["hr"] in proper},
    "lines": lines, "constellations": names}, ensure_ascii=False, separators=(",", ":")))
from skyfield.api import load
from skyfield.timelib import julian_date_of_besselian_epoch
bounds = {k: (b[k].tolist()) for k in b.files}
# ICRF -> equator of B1875, the frame the boundaries were drawn in
bounds["to_b1875"] = load.timescale(builtin=True).tt_jd(julian_date_of_besselian_epoch(1875)).M.ravel().tolist()
bounds["sorted_ra"] = [round(v, 6) for v in bounds["sorted_ra"]]
bounds["sorted_dec"] = [round(v, 6) for v in bounds["sorted_dec"]]
(OUT / "bounds.json").write_text(json.dumps(bounds, separators=(",", ":")))

leaps = [[int(m[1]), int(m[2])] for l in open(raw / "leap.list") if (m := re.match(r"^(\d+)\s+(\d+)", l))]
expires = next(int(l.split()[1]) for l in open(raw / "leap.list") if l.startswith("#@"))
hist = {}
for l in open(raw / "hdt.data"):
    p = l.split()
    if len(p) >= 2 and re.match(r"^\d{4}\.\d+$", p[0]) and 1899 <= float(p[0]) <= 1973 and float(p[0]) % 1 == 0:
        hist[float(p[0])] = float(p[1])
NTP = 2208988800
(ROOT / "apps/web/src/timetables.json").write_text(json.dumps({
    "leap_source": "https://data.iana.org/time-zones/data/leap-seconds.list",
    "leap_expires_unix": expires - NTP,
    "tai_minus_utc": [[s - NTP, v] for s, v in leaps],
    "delta_t_source": "https://maia.usno.navy.mil/ser7/historic_deltat.data",
    "delta_t": sorted(hist.items())}, separators=(",", ":")))
print(len(bright), "stars", sum(len(l[1]) // 2 for l in lines), "lines", missed, "segments skipped;",
      len(leaps), "leap entries,", len(hist), "delta-T years; matched names", sum(s["hr"] in proper for s in bright))
