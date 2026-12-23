"""Pack JPL DE441 into small per-era Chebyshev files a browser can load.

    python jobs/build_ephemeris.py de441_part-1.bsp de441_part-2.bsp

Planets and Pluto are stored as Sun-centred positions, the Moon as an
Earth-centred position. All vectors are kilometres in the ICRF, time is TDB.

File layout, after gunzip: for each body in the manifest group, for x/y/z, for
each coefficient order, for each interval in the chunk, one zigzag varint in
units of `quantum_km`.
"""
import gzip, hashlib, json, sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from numpy.polynomial import chebyshev as C
from jplephem.spk import SPK

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps/web/public/eph"
JD0, CHUNK_DAYS, N_CHUNKS = 2415020.5, 16384, 115  # 1900-01-01 .. 7058
QUANTUM = 0.05
NODES = 64
# name: (NAIF id, stored relative to, interval days, coefficients)
GROUPS = {
    "p": {
        "mercury": (199, 10, 64, 33), "venus": (299, 10, 128, 15), "emb": (3, 10, 128, 14),
        "mars": (4, 10, 128, 13), "jupiter": (5, 10, 256, 21), "saturn": (6, 10, 256, 21),
        "uranus": (7, 10, 256, 21), "neptune": (8, 10, 256, 21), "pluto": (9, 10, 256, 21),
    },
    "m": {"moon": (301, 399, 16, 15)},
}


def segments(kernel):
    return {(s.center, s.target): s for s in kernel.segments}


def chain(segs, name, jd, frac):
    f = lambda c, t: segs[c, t].compute(jd, frac)
    if name == "moon":
        return f(3, 301) - f(3, 399)
    helio = {"mercury": 1, "venus": 2, "emb": 3, "mars": 4, "jupiter": 5, "saturn": 6,
             "uranus": 7, "neptune": 8, "pluto": 9}[name]
    v = f(0, helio) - f(0, 10)
    if name == "mercury":
        v = v + f(1, 199)
    if name == "venus":
        v = v + f(2, 299)
    return v


def varints(a):
    a = a.astype(np.int64)
    z = np.where(a >= 0, a * 2, -a * 2 - 1).astype(np.uint64)
    planes, alive = [], np.ones(z.shape, bool)
    for _ in range(8):
        nxt = z >> np.uint64(7)
        planes.append(((z & np.uint64(127)).astype(np.uint8) | ((nxt > 0) * 128).astype(np.uint8), alive))
        alive, z = alive & (nxt > 0), nxt
    assert not alive.any()
    data = np.stack([p for p, _ in planes], 1)
    mask = np.stack([m for _, m in planes], 1)
    return data[mask].tobytes()


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while b := fh.read(1 << 22):
            h.update(b)
    return h.hexdigest()


def main(part1, part2):
    k1, k2 = SPK.open(part1), SPK.open(part2)
    s1, s2 = segments(k1), segments(k2)
    begin2, end = max(s.start_jd for s in s2.values()), min(s.end_jd for s in s2.values())
    end1 = min(s.end_jd for s in s1.values())
    assert end1 > begin2, "gap between kernel parts"
    split = (begin2 + end1) / 2  # both parts are one integration, so switch mid-overlap
    assert max(s.start_jd for s in s1.values()) <= JD0 and end >= JD0 + CHUNK_DAYS * N_CHUNKS

    x = np.cos(np.pi * (np.arange(NODES) + 0.5) / NODES)
    T = C.chebvander(x, NODES - 1)
    xt = np.linspace(-1, 1, 29)  # independent check points, including interval edges
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.bin"):
        old.unlink()
    worst, sizes = {}, {}
    for g, bodies in GROUPS.items():
        for ci in range(N_CHUNKS):
            blob = b""
            for name, (_, _, iv, nc) in bodies.items():
                n = CHUNK_DAYS // iv
                starts = JD0 + ci * CHUNK_DAYS + np.arange(n) * iv

                def sample(xx):
                    fr = np.tile((xx + 1) / 2 * iv, n)
                    jd = np.repeat(starts, len(xx))
                    late = jd + fr >= split
                    y = np.empty((3, len(jd)))
                    for segs, m in ((s1, ~late), (s2, late)):
                        if m.any():
                            y[:, m] = chain(segs, name, jd[m], fr[m])
                    return y.reshape(3, n, len(xx))

                c = np.einsum("cnm,mk->cnk", sample(x), T[:, :nc]) * 2 / NODES
                c[..., 0] /= 2
                q = np.round(c / QUANTUM)
                approx = np.einsum("cnk,mk->cnm", q * QUANTUM, C.chebvander(xt, nc - 1))
                err = np.linalg.norm(approx - sample(xt), axis=0).max()
                worst[name] = max(worst.get(name, 0), float(err))
                blob += varints(q.transpose(0, 2, 1).ravel())
            z = gzip.compress(blob, 9, mtime=0)
            (OUT / f"{g}{ci:03d}.bin").write_bytes(z)
            sizes[g] = sizes.get(g, 0) + len(z)

    jd = np.array([2451545.0, 2461392.5, 4287254.0])
    moon, earth = s2[3, 301].compute(jd), s2[3, 399].compute(jd)
    ratio = float(np.median(np.linalg.norm(moon, axis=0) / np.linalg.norm(earth, axis=0)))
    digest = hashlib.sha256(b"".join(p.read_bytes() for p in sorted(OUT.glob("*.bin")))).hexdigest()
    manifest = {
        "model": "DE441", "frame": "ICRF", "time_scale": "TDB", "unit": "km",
        "jd0": JD0, "chunk_days": CHUNK_DAYS, "chunks": N_CHUNKS, "quantum_km": QUANTUM,
        "earth_moon_mass_ratio": ratio,
        "groups": {g: [{"name": n, "id": b[0], "center": b[1], "days": b[2], "coef": b[3],
                        "max_error_km": round(worst[n], 3)} for n, b in bs.items()]
                   for g, bs in GROUPS.items()},
        "bytes": sizes, "pack_sha256": digest,
        "sources": [{"file": Path(p).name, "sha256": sha256(p),
                     "url": f"https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/{Path(p).name}",
                     "segments": [[s.center, s.target, s.start_jd, s.end_jd] for s in k.segments]}
                    for p, k in ((part1, k1), (part2, k2))],
        "built": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    text = json.dumps(manifest, indent=1)
    (ROOT / "data/manifests/ephemeris.json").write_text(text)
    slim = {k: v for k, v in manifest.items() if k != "sources"}
    slim["sources"] = [{k: s[k] for k in ("file", "sha256", "url")} for s in manifest["sources"]]
    (OUT / "manifest.json").write_text(json.dumps(slim))
    print("max error km", {k: round(v, 3) for k, v in worst.items()})
    print("MB", {k: round(v / 1e6, 2) for k, v in sizes.items()}, "EMRAT", ratio)


if __name__ == "__main__":
    main(*sys.argv[1:3])
