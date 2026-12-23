"""Fetch reference positions from JPL Horizons, one request at a time.

    python jobs/fetch_horizons.py     -> tests/fixtures/horizons.json
"""
import json, re, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = "https://ssd.jpl.nasa.gov/api/horizons.api"
JDS = {"1900-06-01": 2415171.5, "1969-07-20": 2440422.75, "1990-01-01": 2447893.0, "2021-12-22": 2459570.5,
       "2026-12-22": 2461396.5, "2027-01-01": 2461407.0, "2100-06-15": 2488234.5, "3000-01-01": 2816788.0,
       "5000-03-03": 3547334.5, "7026-01-01": 4287254.0}
BODIES = {"mercury": 199, "venus": 299, "earth": 399, "moon": 301, "mars": 4, "jupiter": 5, "saturn": 6,
          "uranus": 7, "neptune": 8, "pluto": 9}


def ask(**kw):
    q = {"format": "json", "OBJ_DATA": "NO", "MAKE_EPHEM": "YES", "CSV_FORMAT": "YES",
         "TLIST": " ".join(f"'{j}'" for j in JDS.values()), "TLIST_TYPE": "JD", **kw}
    q = {k: v if k in ("format",) else (v if k == "TLIST" else f"'{v}'") for k, v in q.items()}
    for attempt in range(4):
        try:
            with urllib.request.urlopen(API + "?" + urllib.parse.urlencode(q), timeout=60) as r:
                text = json.load(r)["result"]
            break
        except OSError:
            time.sleep(3 * (attempt + 1))
    if "$$SOE" not in text:
        raise SystemExit(text[-1500:])
    rows = [[c.strip() for c in l.split(",")] for l in text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines()]
    assert len(rows) == len(JDS), text[-1500:]
    return rows, re.search(r"\{source: ([^}]+)\}", text).group(1)


out = {"service": API, "retrieved": time.strftime("%Y-%m-%d", time.gmtime()), "time_scale": "TDB (vectors), TT (sky)",
       "frame": "ICRF", "epochs": JDS, "vectors": {}, "sky": {}, "source": {}}
for name, num in BODIES.items():
    center = "500@399" if name == "moon" else "500@10"
    rows, src = ask(COMMAND=num, EPHEM_TYPE="VECTORS", CENTER=center, REF_PLANE="FRAME", REF_SYSTEM="ICRF",
                    OUT_UNITS="KM-S", VEC_TABLE="2", VEC_CORR="NONE")
    out["vectors"][name] = {"id": num, "center": center, "rows": [[float(r[0]), *map(float, r[2:8])] for r in rows]}
    out["source"][name] = src
    if name != "earth":
        rows, _ = ask(COMMAND=num, EPHEM_TYPE="OBSERVER", CENTER="500@399", QUANTITIES="1", ANG_FORMAT="DEG",
                      EXTRA_PREC="YES", TIME_TYPE="TT", REF_SYSTEM="ICRF", CAL_FORMAT="JD")
        out["sky"][name] = [[float(r[0]), *[float(c) for c in r[1:] if re.fullmatch(r"-?\d+\.\d+", c)][:2]] for r in rows]
    print(name, src, len(rows), flush=True)
(ROOT / "tests/fixtures").mkdir(parents=True, exist_ok=True)
(ROOT / "tests/fixtures/horizons.json").write_text(json.dumps(out, indent=1))
