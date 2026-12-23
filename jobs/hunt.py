"""Look for patterns in public catalogues, and check each on data it was not found in.

    python jobs/hunt.py FOLDER de441_part-1.bsp de441_part-2.bsp

FOLDER holds the downloads listed in docs/science.md. Writes apps/web/public/pat/finds.json.
"""
import csv, glob, json, sys
from datetime import date, datetime
from math import erfc
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from jplephem.spk import SPK

D, K1, K2 = Path(sys.argv[1]), SPK.open(sys.argv[2]), SPK.open(sys.argv[3])
OUT = Path(__file__).resolve().parents[1] / "apps/web/public/pat/finds.json"
rng = np.random.default_rng(1781)
EPS = np.radians(84381.448 / 3600)
JD0 = 2396758.5  # 1850-01-01
JD1 = 2461396.5  # 2026-12-22
N = int(JD1 - JD0)
jd = JD0 + np.arange(N) + 0.5
day = lambda y, m, d: date(y, m, d).toordinal() + 1721424.5
res = {}

# ---- Sky angles, one value a day -------------------------------------------------
def pos(c, t):
    o = np.empty((3, N))
    for k, m in ((K1, jd < 2440416.5), (K2, jd >= 2440416.5)):
        o[:, m] = k[c, t].compute(jd[m])
    return np.stack([o[0], np.cos(EPS) * o[1] + np.sin(EPS) * o[2], -np.sin(EPS) * o[1] + np.cos(EPS) * o[2]])
sun, emb, moon = pos(0, 10), pos(0, 3), pos(3, 301) - pos(3, 399)
P = {n: pos(0, i) for n, i in dict(Mercury=1, Venus=2, Mars=4, Jupiter=5, Saturn=6, Uranus=7, Neptune=8).items()}
lon = lambda v: np.arctan2(v[1], v[0])
hel = {n: lon(p - sun) for n, p in P.items()} | {"Earth": lon(emb - sun)}
sl = lon(sun - emb)
F = {"the time of year": sl, "the Moon's phase": lon(moon) - sl}
r = np.linalg.norm(moon, axis=0)
near = np.where((r[1:-1] < r[:-2]) & (r[1:-1] < r[2:]))[0] + 1
F["the Moon's distance"] = 2 * np.pi * np.interp(np.arange(N), near, np.arange(len(near)))
for n in P:
    F[f"{n}'s place relative to the Sun"] = lon(P[n] - emb) - sl
for n in ("Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus"):
    F[f"{n}'s place in its orbit"] = hel[n]
names = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn"]
for i, a in enumerate(names):
    for b in names[i + 1:]:
        if "Earth" not in (a, b):
            F[f"the angle between {a} and {b}"] = hel[a] - hel[b]
F["the Venus, Earth and Jupiter alignment"] = 2 * (3 * hel["Venus"] - 5 * hel["Earth"] + 2 * hel["Jupiter"])
G = np.sort(np.stack([np.degrees(lon(P[n] - emb)) % 360 for n in ("Mercury", "Venus", "Mars", "Jupiter", "Saturn")]), 0)
stretch = 360 - np.vstack([np.diff(G, axis=0), G[:1] + 360 - G[-1:]]).max(0)
F["how tightly the five bright planets bunch up"] = np.pi * stretch / 360

# ---- Daily records ------------------------------------------------------------------
def counts(days):
    o = np.zeros(N); i = np.floor(np.asarray(days) - JD0).astype(int); np.add.at(o, i[(i >= 0) & (i < N)], 1); return o
def flat(x, a, w=1461):  # divide out slow growth in how much gets recorded
    c = np.cumsum(np.concatenate([[0], x[a:]])); n = len(x) - a; i = np.arange(n); lo, hi = np.maximum(0, i - w // 2), np.minimum(n, i + w // 2)
    o = x.copy(); o[a:] = x[a:] / np.maximum(1e-9, (c[hi] - c[lo]) / (hi - lo)); return o
S = {}
v = np.full(N, np.nan)
for l in csv.reader(open(D / "sun_d.csv"), delimiter=";"):
    i = int(day(int(l[0]), int(l[1]), int(l[2])) - JD0)
    if 0 <= i < N and float(l[4]) >= 0: v[i] = float(l[4])
S["sunspot numbers"] = (v, 0)
v = np.full(N, np.nan)
for l in open(D / "kp.txt"):
    if l[0] != "#":
        f = l.split(); i = int(day(int(f[0]), int(f[1]), int(f[2])) - JD0); ap = float(f[23])
        if 0 <= i < N and ap >= 0: v[i] = np.log1p(ap)
S["magnetic storminess"] = (v, int(day(1932, 1, 1) - JD0))
eq = [(q["time"], float(q["mag"])) for f in sorted(glob.glob(str(D / "eq_*.csv"))) for q in csv.DictReader(open(f, encoding="utf-8")) if q["type"] == "earthquake"]
eqj = np.array([day(int(t[:4]), int(t[5:7]), int(t[8:10])) + int(t[11:13]) / 24 for t, _ in eq]); eqm = np.array([m for _, m in eq])
a = int(day(1905, 1, 1) - JD0); S["earthquakes of magnitude 7 and up"] = (flat(counts(eqj[eqm >= 7]), a), a)
a = int(day(1965, 1, 1) - JD0); S["earthquakes of magnitude 6 and up"] = (flat(counts(eqj[eqm >= 6]), a), a)
fb = json.load(open(D / "fire.json"))
fbj = np.array([day(int(q[0][:4]), int(q[0][5:7]), int(q[0][8:10])) for q in fb["data"]])
a = int(day(1994, 1, 1) - JD0); S["bright fireballs"] = (flat(counts(fbj), a), a)
cad = []
for f in sorted(glob.glob(str(D / "cad_*.json"))):
    c = json.load(open(f)); k = {n: i for i, n in enumerate(c["fields"])}
    cad += [(q[k["des"]], float(q[k["jd"]]), float(q[k["dist"]]), float(q[k["h"]] or 99)) for q in c["data"]]
small = np.array([t for _, t, _, h in cad if 24 < h < 90 and t < JD1])
a = int(day(2010, 1, 1) - JD0); S["small asteroids seen passing Earth"] = (flat(counts(small), a), a)

# ---- Every record against every angle -------------------------------------------------
# Each angle is a clock. Fit its rhythm on the first half of a record and score it on the second.
# Chance level: the same thing done with wrong clocks that run 4 to 30% fast or slow.
FAKES = 320
def score(y, th, tr, te, cov=None):
    c, q = np.cos(th), np.sin(th)
    X = np.stack([c, q, c * c - q * q, 2 * c * q], 1)
    if cov is not None:  # rhythms already accounted for, removed with first-half coefficients
        X = X - cov @ np.linalg.lstsq(cov[tr], X[tr], rcond=None)[0]
    m, ym = X[tr].mean(0), y[tr].mean()
    Z = X[tr] - m
    p = (X[te] - m) @ np.linalg.solve(Z.T @ Z + 1e-6 * np.eye(4), Z.T @ (y[tr] - ym))
    p = p - p.mean(); w = y[te] - y[te].mean()
    return float(p @ w / np.sqrt((p @ p) * (w @ w) + 1e-30))
def trial(job):
    sn, fn, cov, seed = job
    g = np.random.default_rng(seed); y, a = S[sn]
    y = np.where(np.isfinite(y), y, np.nanmean(y[a:]))[a:].astype(float); th = np.unwrap(F[fn])[a:] if not fn.startswith("how tightly") else F[fn][a:]
    tr, te = np.arange(len(y)) < len(y) // 2, np.arange(len(y)) >= len(y) // 2
    if cov is not None:
        C = cov[a:]; y = y - C @ np.linalg.lstsq(C[tr], y[tr], rcond=None)[0]
    else: C = None
    real = score(y, th, tr, te, C); fake = []
    for _ in range(FAKES):
        if fn.startswith("how tightly"): t = np.roll(th, int(g.integers(300, len(th) - 300)))
        else: t = (th - th[0]) * np.exp(g.choice([-1, 1]) * g.uniform(0.04, 0.3)) + g.uniform(0, 6.28)
        fake.append(score(y, t, tr, te, C))
    fake = np.array(fake); z = (real - fake.mean()) / fake.std()
    return real, float(z), float(max(0.5 * erfc(z / 2**0.5), 1e-12)) if real > fake.max() else float((1 + (fake >= real).sum()) / (FAKES + 1))
def fdr(ps):
    ps = np.array(ps); o = np.argsort(ps); k = np.where(ps[o] <= 0.05 * np.arange(1, len(ps) + 1) / len(ps))[0]; r = np.zeros(len(ps), bool)
    if len(k): r[o[: k[-1] + 1]] = True
    return r
def sweep(cov, title):
    jobs = [(sn, fn, None if cov is None else cov.get(sn), i) for i, (sn, fn) in enumerate((x, y) for x in S for y in F)]
    with Pool(8) as pool: out = pool.map(trial, jobs, chunksize=4)
    keep = fdr([o[2] for o in out]); print(f"== {title}: {len(jobs)} pairs, p<.05: {sum(o[2] < 0.05 for o in out)} (luck {len(jobs) * .05:.1f}), survive {keep.sum()}")
    t = [[j[0], j[1], round(o[0], 4), round(o[1], 2), o[2], bool(k)] for j, o, k in zip(jobs, out, keep)]
    t.sort(key=lambda q: q[4])
    for q in t:
        if q[5] or q[4] < 0.01: print("  ", "*" if q[5] else " ", q[0], "~", q[1], f"r={q[2]:.3f} z={q[3]:.1f} p={q[4]:.1e}")
    return t
first = sweep(None, "first pass")
harm = lambda th: np.stack([np.cos(th), np.sin(th), np.cos(2 * th), np.sin(2 * th)], 1)
KNOWN = ("the time of year", "the Moon's phase")
cov = {sn: np.concatenate([harm(F[f]) for f in KNOWN] + [np.ones((N, 1))], 1) for sn in S}
second = sweep(cov, "after removing seasons and Moon phase")
second = [q for q in second if q[1] not in KNOWN]
rows = [(sn, fn, 0, 0, None, None, F[fn], np.arange(S[sn][1] + (N - S[sn][1]) // 2, N), np.arange(S[sn][1], S[sn][1] + (N - S[sn][1]) // 2)) for sn in S for fn in F]
def binned(sn, th, sel, n=12):
    y = S[sn][0][sel]; k = np.floor((th[sel] % (2 * np.pi)) / (2 * np.pi) * n).astype(int); g = np.nanmean(y)
    return [round(float(np.nanmean(y[k == i]) / g), 3) if (k == i).any() else None for i in range(n)]
res["scan"] = {"tests": len(first), "luck": round(len(first) * 0.05, 1), "under": sum(q[4] < 0.05 for q in first), "first": [[*q[:4], float(f"{q[4]:.2g}"), q[5]] for q in first], "second": [[*q[:4], float(f"{q[4]:.2g}"), q[5]] for q in second]}
B = {}
for sn, fn in (("small asteroids seen passing Earth", "the Moon's phase"), ("small asteroids seen passing Earth", "the time of year"), ("magnetic storminess", "the time of year"),
               ("earthquakes of magnitude 7 and up", "the Moon's phase"), ("earthquakes of magnitude 7 and up", "how tightly the five bright planets bunch up"), ("bright fireballs", "the time of year")):
    q = next(q for q in rows if q[0] == sn and q[1] == fn); B[f"{sn}|{fn}"] = {"learn": binned(sn, q[6], q[8]), "test": binned(sn, q[6], q[7])}
res["shapes"] = B
y, a = S["magnetic storminess"]; z = np.where(np.isfinite(y), y, np.nanmean(y))[a:]; z = z - z.mean()
half = len(z) // 2
def ac(q): return [round(float((q[:-l] * q[l:]).mean() / (q * q).mean()), 4) for l in range(1, 91)]
res["rotation"] = {"learn": ac(z[:half]), "test": ac(z[half:])}
for k in ("learn", "test"): r_ = np.array(res["rotation"][k]); print("Kp repeats", k, "best lag 15-40 d:", 15 + int(r_[14:40].argmax()), r_[14:40].max())

# ---- Asteroid gaps ----------------------------------------------------------------------
d = json.load(open(D / "ast.json")); k = {n: i for i, n in enumerate(d["fields"])}
A = np.array([[float(q[k[c]]) if q[k[c]] else np.nan for c in ("a", "e", "i", "om", "w", "ma", "epoch", "H")] for q in d["data"]])
A = A[np.isfinite(A).all(1) & (A[:, 0] > 0)]
print("asteroids", len(A))
edges = np.arange(2.0, 3.6001, 0.01); mid = (edges[1:] + edges[:-1]) / 2
def gaps(a):
    h = np.histogram(a, edges)[0].astype(float); w = 15; out = []
    for i in range(len(h)):
        left, right = h[max(0, i - w): max(0, i - 4)], h[i + 5: i + w + 1]; side = np.concatenate([left, right])
        if len(left) and len(right) and np.median(side) > 25 and min(left.max(), right.max()) > 12: out.append((mid[i], h[i] / np.median(side), np.median(side)))
    return h, out
half = rng.random(len(A)) < 0.5
h1, g1 = gaps(A[half, 0]); h2, g2 = gaps(A[~half, 0]); H, g = gaps(A[:, 0])
found = []
for i in range(1, len(g1) - 1):
    if g1[i][1] < 0.35 and g1[i][1] <= g1[i - 1][1] and g1[i][1] <= g1[i + 1][1]:
        m = min(g2, key=lambda q: abs(q[0] - g1[i][0])); found.append((g1[i][0], g1[i][1], m[1]))
merged = []
for f in found:
    if merged and f[0] - merged[-1][0] < 0.035: merged[-1] = min(merged[-1], f, key=lambda q: q[1])
    else: merged.append(f)
AJ = 5.2026; reso = [(p, q, AJ * (q / p) ** (2 / 3)) for p in range(2, 12) for q in range(1, p) if np.gcd(p, q) == 1 and p - q <= 5]
gl = []
for a_, x, y_ in merged:
    p, q, ar = min(reso, key=lambda t: abs(t[2] - a_) + 0.004 * (t[0] - t[1]))
    gl.append({"a": round(a_, 3), "learn": round(x, 3), "test": round(y_, 3), "ratio": f"{p}:{q}", "at": round(ar, 3)}); print("  gap", gl[-1])
res["belt"] = {"count": len(A), "edges": [2.0, 0.01], "hist": H.astype(int).tolist(), "gaps": gl}

# ---- Exoplanets ---------------------------------------------------------------------------
fl = lambda s: float(s) if s else np.nan
E = [dict(n=q["pl_name"], host=q["hostname"], y=int(q["disc_year"] or 0), P=fl(q["pl_orbper"]), R=fl(q["pl_rade"]), T=q["tran_flag"] == "1", m=q["discoverymethod"], met=fl(q["st_met"]), M=fl(q["pl_bmasse"]), Te=fl(q["st_teff"])) for q in csv.DictReader(open(D / "exo.csv", encoding="utf-8"))]
cut = 2017
tr = [q for q in E if q["T"] and q["P"] < 100 and q["R"] > 0 and 4700 < q["Te"] < 6500]  # Sun-like stars: the gap sits elsewhere around small red ones
def dens(q): x = np.log10([p["R"] for p in q]); g = np.linspace(np.log10(0.8), np.log10(5), 90); return 10 ** g, np.exp(-0.5 * ((g[:, None] - x) / 0.03) ** 2).mean(1) / 0.0752
def valley(q):
    r_, f = dens(q); w = (r_ > 1.6) & (r_ < 2.2); i = np.where(w)[0][f[w].argmin()]; return r_[i], f[i] / min(f[(r_ > 1) & (r_ < r_[i])].max(), f[(r_ > r_[i]) & (r_ < 4)].max())
old, new = [q for q in tr if q["y"] <= cut], [q for q in tr if q["y"] > cut]
print("radius valley: old", len(old), valley(old), "new", len(new), valley(new))
lr = np.log10([q["R"] for q in new]); null = [valley([{"R": x} for x in 10 ** (rng.choice(lr, len(lr)) + rng.normal(0, 0.09, len(lr)))])[1] for _ in range(1000)]
pv = float(np.mean(np.array(null) <= valley(new)[1])); print("dip this deep in blurred copies of the new planets:", pv)
r_, f = dens(tr); res["valleyLuck"] = pv; res["valley"] = {"r": np.round(r_, 3).tolist(), "all": np.round(f, 3).tolist(), "old": np.round(dens(old)[1], 3).tolist(), "new": np.round(dens(new)[1], 3).tolist(), "at": [round(float(valley(q)[0]), 2) for q in (tr, old, new)], "depth": [round(float(valley(q)[1]), 2) for q in (tr, old, new)], "n": [len(tr), len(old), len(new)], "cut": cut}
sysm = {}
for q in E:
    if q["P"] > 0: sysm.setdefault(q["host"], []).append(q)
for s in sysm.values(): s.sort(key=lambda q: q["P"])
def pairs(sel): return [(a["P"], b["P"], a["R"], b["R"], max(a["y"], b["y"])) for s in sysm.values() for a, b in zip(s, s[1:]) if a["T"] and b["T"] and sel(max(a["y"], b["y"]))]
from math import comb
for nm, sel in (("old", lambda y: y <= cut), ("new", lambda y: y > cut)):
    pr = pairs(sel); R = np.array([b / a for a, b, *_ in pr])
    for t, w in ((1.5, 0.045), (2.0, 0.06)):
        hi, lo = int(((R > t) & (R < t + w)).sum()), int(((R < t) & (R > t - w)).sum()); n = hi + lo; p = sum(comb(n, j) for j in range(hi, n + 1)) / 2 ** n
        res.setdefault("ratios", {}).setdefault(str(t), {})[nm] = [hi, lo, round(p, 5)]; print("period ratio", nm, t, "just above", hi, "just below", lo, "p", round(p, 5))
    x = np.array([(np.log(c), np.log(d_)) for *_, c, d_, _ in pr if c > 0 and d_ > 0]); c = np.corrcoef(x.T)[0, 1]; null = [np.corrcoef(x[:, 0], rng.permutation(x[:, 1]))[0, 1] for _ in range(2000)]
    res.setdefault("siblings", {})[nm] = [round(float(c), 3), round(float(np.quantile(null, .999)), 3), len(x)]; print("sibling sizes", nm, round(c, 3), "null 99.9%", round(np.quantile(null, .999), 3), len(x))
allR = np.array([b / a for a, b, *_ in pairs(lambda y: True)]); res["ratios"]["hist"] = {"from": 1.0, "step": 0.04, "n": np.histogram(allR, np.arange(1.0, 4.001, 0.04))[0].tolist()}

# ---- Empty seats: a wide gap among evenly spaced planets may hold one more ----------------
def seat(P_):
    """Best single empty seat: the largest log gap, if the others agree on a spacing it is about twice of."""
    g = np.diff(np.log(P_)); i = int(g.argmax()); o = np.delete(g, i)
    if len(o) < 2: return None
    s = np.median(o)
    if not (1.5 * s < g[i] < 2.6 * s) or o.std() / s > 0.45: return None
    return float(np.exp((np.log(P_[i]) + np.log(P_[i + 1])) / 2)), float(P_[i]), float(P_[i + 1])
# Honest check: stand in each past year, name the seat, and see what later turned up in that gap.
hits, chance, seen = [], [], set()
for h_, s in sysm.items():
    for Y in range(2005, 2026):
        kn = [q for q in s if q["y"] <= Y]
        if len(kn) < 4: continue
        t = seat([q["P"] for q in kn])
        if not t or (h_, round(t[1], 1), round(t[2], 1)) in seen: continue
        seen.add((h_, round(t[1], 1), round(t[2], 1)))
        late = [q for q in s if q["y"] > Y and t[1] < q["P"] < t[2]]
        hits.append((h_, Y, t[0], [(q["n"], q["P"], q["y"]) for q in late]))
        for q in late:
            e = abs(np.log(q["P"] / t[0])); w = np.log(t[2] / t[1]) / 2; chance.append((e / w, np.exp(e) - 1))
print("past seats named", len(hits), "later filled", sum(1 for q in hits if q[3]))
for q in hits:
    if q[3]: print("   ", q)
print("   offset as share of half-gap (0.5 = luck):", [round(c[0], 2) for c in chance])
loo, base = [], []
for h_, s in sysm.items():  # hide one inner planet at a time
    P_ = [q["P"] for q in s]
    if len(P_) >= 5:
        for i in range(1, len(P_) - 1):
            t = seat(P_[:i] + P_[i + 1:]); true = P_[i]; base += [] if not t or not t[1] < true < t[2] else np.abs(t[1] * (t[2] / t[1]) ** rng.random(200) / true - 1).tolist(); loo.append(None if not t or not t[1] < true < t[2] else abs(t[0] / true - 1))
ok = [q for q in loo if q is not None]; print("hide-one test:", len(loo), "hidden, seat named", len(ok), "median error", np.median(ok), "within 15%", np.mean(np.array(ok) < 0.15), "| random spot in the gap: median", np.median(base), "within 15%", np.mean(np.array(base) < 0.15))
now = [(h_, len(s), *seat([q["P"] for q in s])) for h_, s in sysm.items() if len(s) >= 4 and seat([q["P"] for q in s])]
res["seats"] = {"named": len(hits), "filled": [[q[0], q[1], round(q[2], 2), *[[a, round(b, 2), c] for a, b, c in q[3]]] for q in hits if q[3]], "offset": [round(c[0], 2) for c in chance], "luck": [round(float(np.median(base)), 3), round(float(np.mean(np.array(base) < 0.15)), 3)], "hidden": len(loo), "guessed": len(ok), "err": round(float(np.median(ok)), 3), "within15": round(float(np.mean(np.array(ok) < 0.15)), 3),
    "now": [[h_, n, round(a, 2), round(b, 2), round(c, 2), [[q["n"], round(q["P"], 3), None if np.isnan(q["R"]) else q["R"]] for q in sysm[h_]]] for h_, n, a, b, c in sorted(now, key=lambda q: -q[1]) if b < 1000 and c < 3000]}
print("open seats now", len(now), res["seats"]["now"][:12])
res["sources"] = {"exoplanets": len(E), "asteroids": len(A), "flybys": len(cad), "earthquakes": len(eq), "fireballs": len(fbj), "sunspotDays": int(np.isfinite(S["sunspot numbers"][0]).sum()), "stormDays": int(np.isfinite(S["magnetic storminess"][0]).sum())}
res["made"] = datetime.now().date().isoformat()
OUT.write_text(json.dumps(res, separators=(",", ":"))); print(res["sources"], OUT.stat().st_size)
np.save(D / "belt.npy", A)
