"""Real data for the lab's time machine, wave, starlight, planet-hunt and image pages.
Usage: python build_more.py FOLDER   (sources and file names are listed in docs/science.md)
  FOLDER/plates/<age>.json  FOLDER/gwtc.json  FOLDER/kepler/*.fits  FOLDER/sdss/spec-*.fits + pick.csv  FOLDER/img/*.fits"""
import csv, gzip, json, sys
from pathlib import Path
import numpy as np
from astropy.io import fits
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, median_filter
D = Path(sys.argv[1]); PUB = Path(__file__).resolve().parents[1] / "apps/web/public"

def continents():
    """Each age as a map of distance to the coast, so ages can be blended into moving shorelines. 4 x 8 tiles, 0 to 600 million years ago."""
    W, H = 720, 360; k = 3; sheet = Image.new("L", (4 * W, 8 * H), 0); land = []
    for n, t in enumerate(range(0, 601, 20)):
        im = Image.new("1", (W * k, H * k)); d = ImageDraw.Draw(im)
        for f in json.load(open(D / f"plates/{t}.json"))["features"]:
            g = f["geometry"]; polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"] if g["type"] == "MultiPolygon" else []
            for p in polys:
                a = np.array(p[0], float); lon = np.degrees(np.unwrap(np.radians(a[:, 0]))); lat = a[:, 1]
                if abs(lon[-1] - lon[0]) > 300:  # goes round a pole: close it along the edge of the map
                    e = 90 if lat.mean() > 0 else -90; lon = np.r_[lon, lon[-1], lon[0]]; lat = np.r_[lat, e, e]
                for s in (-360, 0, 360): d.polygon([((x + s + 180) / 360 * W * k, (90 - y) / 180 * H * k) for x, y in zip(lon, lat)], fill=1)
        m = np.array(im); w = 60 * k; m3 = np.concatenate([m[:, -w:], m, m[:, :w]], 1)
        s = (distance_transform_edt(m3) - distance_transform_edt(~m3))[:, w:-w]
        s = s.reshape(H, k, W, k).mean((1, 3)) / k / 2  # degrees
        sheet.paste(Image.fromarray(np.uint8(np.clip(127.5 + s * 12, 0, 255))), (n % 4 * W, n // 4 * H))
        lat = np.radians(89.75 - np.arange(H) / 2); land.append(round(float((m.reshape(H, k, W, k).mean((1, 3)).mean(1) * np.cos(lat)).sum() / np.cos(lat).sum()), 3))
    sheet.save(PUB / "tex/continents.webp", quality=72, method=6); print("land share", land)

def mergers():
    best = {}
    for e in json.load(open(D / "gwtc.json"))["events"].values():
        if e["mass_1_source"] and e["mass_2_source"] and e["luminosity_distance"] and (e["commonName"] not in best or e["version"] >= best[e["commonName"]]["version"]): best[e["commonName"]] = e
    out = []
    for e in best.values():
        m1, m2 = e["mass_1_source"], e["mass_2_source"]; left = e["final_mass_source"] if e["final_mass_source"] and e["final_mass_source"] < m1 + m2 else None; known = left is not None; left = left or round((m1 + m2) * (0.953 if m1 > 5 else 0.985), 2)
        out.append([e["commonName"], round(1980 + e["GPS"] / 31556952, 3), m1, m2, left, e["luminosity_distance"], e["redshift"] or 0, e["network_matched_filter_snr"] or 0, int(known)])
    out.sort(key=lambda q: q[1]); json.dump(out, open(PUB / "pat/waves.json", "w"), separators=(",", ":")); print("mergers", len(out), out[0])

STARS = {"008191672": ("Kepler-5", 1.79, [["Kepler-5 b", 3.5485, "a hot giant bigger than Jupiter"]]), "008644288": ("Kepler-18", 1.11, [["Kepler-18 c", 7.6416, "a small Neptune"], ["Kepler-18 d", 14.8589, "a small Neptune"], ["Kepler-18 b", 3.5047, "a super-Earth"]]),
         "011904151": ("Kepler-10", 1.07, [["Kepler-10 b", 0.8375, "the first rocky world Kepler found"], ["Kepler-10 c", 45.294, "a small Neptune"]]), "010191056": ("KIC 10191056", 1.6, [["No planet", 2.4275, "two stars circling and hiding each other"]])}
def kepler():
    head, body = [], b""
    for kic, (name, radius, truth) in STARS.items():
        T, F = [], []
        for f in sorted((D / "kepler").glob(f"kplr{kic}*")):
            h = fits.open(f)[1].data; q = (h["SAP_QUALITY"] == 0) & np.isfinite(h["PDCSAP_FLUX"]) & np.isfinite(h["TIME"]); t, y = h["TIME"][q].astype(float), h["PDCSAP_FLUX"][q].astype(float)
            y = y / np.median(y)
            for a in np.split(np.arange(len(t)), np.where(np.diff(t) > 0.4)[0] + 1):  # flatten slow drifts between gaps
                if len(a) > 80: w = np.minimum(97, len(a) // 2 * 2 - 1); T.append(t[a]); F.append(y[a] / median_filter(y[a], w, mode="nearest") - 1)
        t, y = np.concatenate(T), np.concatenate(F); dt = 0.02043365; i = np.round((t - t[0]) / dt).astype(int)
        s = 1.4826 * np.median(abs(y)); y[y > 5 * s] = np.nan
        o = np.full(i[-1] + 1, -32768, np.int16); ok = np.isfinite(y); o[i[ok]] = np.clip(np.round(y[ok] * 1e5), -32767, 32767)
        head.append({"id": kic, "name": name, "r": radius, "t0": round(float(t[0]) + 2454833, 4), "dt": dt, "n": len(o), "truth": truth}); body += o.tobytes(); print(name, len(o), "noise ppm", round(s * 1e6))
    j = json.dumps(head, separators=(",", ":")).encode(); j += b" " * (-(4 + len(j)) % 2 or 0)
    (PUB / "pat/kepler.bin").write_bytes(gzip.compress(np.uint32(len(j)).tobytes() + j + body, 9, mtime=0))

WHAT = {"hot": ("A hot blue star", "star"), "sun": ("A star like the Sun", "star"), "red": ("A cool red dwarf", "star"), "old": ("An old galaxy", "galaxy"), "young": ("A galaxy making stars", "galaxy"), "agn": ("A galaxy with a feeding black hole", "galaxy"), "qso": ("A quasar", "quasar"), "far": ("A very distant quasar", "quasar")}
def spectra():
    out = []
    for r in csv.reader(open(D / "sdss/pick.csv")):
        if len(r) < 9 or r[1] == "plate": continue
        f = D / f"sdss/spec-{int(r[1]):04d}-{r[2]}-{int(r[3]):04d}.fits"
        if r[0] in [q["id"] for q in out] or not f.exists(): continue
        h = fits.open(f)[1].data; l, y = h["loglam"].astype(float), h["flux"].astype(float); n = len(l) // 3; y = np.clip(y[: 3 * n].reshape(n, 3).mean(1), 0, None); y = y / np.percentile(y, 99.5)
        out.append({"id": r[0], "what": WHAT[r[0]][0], "kind": WHAT[r[0]][1], "z": round(float(r[4]), 5), "l0": round(float(l[1]) - 1, 5), "dl": 3e-4, "flux": [int(q) for q in np.clip(np.round(y * 1000), 0, 1600)], "plate": f"{r[1]}-{r[2]}-{r[3]}"})
    json.dump(out, open(PUB / "pat/spectra.json", "w"), separators=(",", ":")); print("spectra", [(q["id"], q["z"], len(q["flux"])) for q in out])

def pictures():
    for n in ("m51", "m13"):
        h = fits.open(D / f"img/{n}.fits")[0]; a = h.data.astype(float); lo, hi = np.nanmin(a), np.nanpercentile(a, 99.98); sc = (hi - lo) / 65000; o = fits.PrimaryHDU(np.int16(np.clip(np.round((a - lo) / sc), 0, 65000) - 32500))
        for k in ("CTYPE1", "CTYPE2", "CRVAL1", "CRVAL2", "CRPIX1", "CRPIX2", "CDELT1", "CDELT2"): o.header[k] = h.header[k]
        o.header["BSCALE"] = sc; o.header["BZERO"] = lo + 32500 * sc; o.header["OBJECT"] = n.upper(); o.header["SURVEY"] = "SDSS r" if n == "m51" else "2MASS J"
        import io; b = io.BytesIO(); o.writeto(b); (PUB / f"pat/{n}.fits.gz.bin").write_bytes(gzip.compress(b.getvalue(), 9, mtime=0)); print(n, a.shape)
for f in (continents, mergers, kepler, spectra, pictures):
    if len(sys.argv) < 3 or f.__name__ in sys.argv[2:]: f()
