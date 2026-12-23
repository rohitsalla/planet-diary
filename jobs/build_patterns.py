"""Precompute what the Pattern Lab needs from JPL DE441.

    python jobs/build_patterns.py de441_part-1.bsp de441_part-2.bsp

cycles.bin   for each body, how alike its direction is to itself after every lag
             of 0..1000 years, learned only from 2000-4500 (gzip, second
             differences as zigzag varints, units of `quantum`)
nights.bin     ecliptic longitude and latitude of each body on 24,000 nights spread
             evenly over 1900-7026: u32 day, then u16 lon and i16 lat per body
patterns.json  windows, rarity quantiles and the tightest gatherings, 1900-7026
"""
import gzip, json, sys
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from jplephem.spk import SPK
from build_ephemeris import varints

OUT = Path(__file__).resolve().parents[1] / "apps/web/public/pat"
BODIES = {"sun": 10, "mercury": 1, "venus": 2, "mars": 4, "jupiter": 5, "saturn": 6, "uranus": 7, "neptune": 8}
FIVE = ["mercury", "venus", "mars", "jupiter", "saturn"]
LEARN = (2451544.5, 2451544.5 + 913106)  # 2000-01-01, 2,500 years
END = 4287609.5  # 7026-12-22
MAX_LAG = 365243
QUANTUM = 2e-6
NIGHTS = 24000
EPS = np.radians(84381.448 / 3600)


def iso(jd):
    j = int(np.floor(jd + 0.5)) - 1721425  # proleptic Gregorian ordinal
    return date.fromordinal(j).isoformat()


def main(p1, p2):
    k1, k2 = SPK.open(p1), SPK.open(p2)
    split = 2440416.5

    def pos(i, jd):
        out = np.empty((3, len(jd)))
        for k, m in ((k1, jd < split), (k2, jd >= split)):
            if m.any():
                out[:, m] = k[0, i].compute(jd[m])
        return out

    jd = np.arange(2415021.5, END, 1.0)
    earth = pos(3, jd)
    U = {}
    for b, i in BODIES.items():
        d = pos(i, jd) - earth
        U[b] = d / np.linalg.norm(d, axis=0)

    a, z = np.searchsorted(jd, LEARN)
    n = z - a
    L = 2 ** int(np.ceil(np.log2(n + MAX_LAG + 1)))
    blob = b""
    for b in BODIES:
        f = np.fft.rfft(U[b][:, a:z], L, axis=1)
        r = np.fft.irfft((np.abs(f) ** 2).sum(0), L)[: MAX_LAG + 1] / np.arange(n, n - MAX_LAG - 1, -1)
        q = np.round(r / QUANTUM).astype(np.int64)
        assert abs(r[0] - 1) < 1e-9
        blob += varints(np.diff(q, 2, prepend=[0, 0]))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "cycles.bin").write_bytes(gzip.compress(blob, 9, mtime=0))

    # Nights spread evenly over the whole range, one at a random moment in each slot.
    rng = np.random.default_rng(1846)
    slot = (jd[-1] - jd[0]) / NIGHTS
    pick = np.round((np.arange(NIGHTS) + rng.random(NIGHTS)) * slot).astype(int)
    rows = [np.round((jd[pick] - jd[0])).astype("<u4").tobytes()]
    for b in BODIES:
        x, y, w = U[b][:, pick]
        ex, ey, ez = x, np.cos(EPS) * y + np.sin(EPS) * w, -np.sin(EPS) * y + np.cos(EPS) * w
        rows.append((np.round(np.degrees(np.arctan2(ey, ex)) % 360 / 360 * 65536).astype(np.int64) % 65536).astype("<u2").tobytes())
        rows.append(np.round(np.degrees(np.arcsin(ez)) / 90 * 32767).astype("<i2").tobytes())
    (OUT / "nights.bin").write_bytes(gzip.compress(b"".join(rows), 9, mtime=0))

    lon = np.sort(np.stack([np.degrees(np.arctan2(np.cos(EPS) * U[b][1] + np.sin(EPS) * U[b][2], U[b][0])) % 360 for b in FIVE]), 0)
    gaps = np.vstack([np.diff(lon, axis=0), lon[:1] + 360 - lon[-1:]])
    arc = 360 - gaps.max(0)
    pair = np.min([2 * np.degrees(np.arcsin(np.linalg.norm(U[x] - U[y], axis=0) / 2)) for i, x in enumerate(FIVE) for y in FIVE[i + 1:]], 0)
    p = np.unique(np.concatenate([np.geomspace(1e-6, 1e-2, 60), np.linspace(0.01, 1, 199)]))
    best = []
    for i in np.argsort(arc):
        if all(abs(i - j) > 300 for j in best):
            best.append(int(i))
        if len(best) == 12:
            break
    (OUT / "patterns.json").write_text(json.dumps({
        "model": "DE441", "learn": LEARN, "test": [LEARN[1], END], "bodies": list(BODIES), "max_lag": MAX_LAG, "quantum": QUANTUM,
        "nights": {"count": NIGHTS, "jd0": float(jd[0])},
        "rarity": {"from": float(jd[0]), "to": float(jd[-1]), "nights": len(jd), "p": [float(f"{v:.6g}") for v in p],
                   "arc": np.round(np.quantile(arc, p), 4).tolist(), "pair": np.round(np.quantile(pair, p), 5).tolist()},
        "gatherings": [{"jd": float(jd[i]), "arc": round(float(arc[i]), 2)} for i in best]}, separators=(",", ":")))
    print("cycles.bin", (OUT / "cycles.bin").stat().st_size, "bytes; nights", len(jd))
    for i in best:
        print("  gathering", iso(jd[i]), round(float(arc[i]), 2))
    w = (jd > 2461000) & (jd < 2475000)
    j = np.where(w)[0][np.argmin(arc[w])]
    print("tightest 2025-2064:", iso(jd[j]), round(float(arc[j]), 2), "| closest pair ever", pair.min())


if __name__ == "__main__":
    main(*sys.argv[1:3])
