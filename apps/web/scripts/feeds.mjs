// Fetches the lists that web pages may not call directly. Run once a day by the deploy workflow.
// A failed or odd-looking download leaves the previous file in place.
import { readFileSync, writeFileSync } from 'node:fs'

const dir = new URL('../public/live/', import.meta.url)
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() }
const num = (x, d) => (x === null || x === '' || !Number.isFinite(Number(x)) ? null : Number(Number(x).toPrecision(d)))
async function save(name, least, make) {
  try {
    const rows = await make()
    if (rows.length < least) throw new Error(`only ${rows.length} rows`)
    writeFileSync(new URL(name, dir), JSON.stringify({ fetched: new Date().toISOString(), rows }))
    console.log(name, rows.length, 'rows')
  } catch (e) {
    const old = JSON.parse(readFileSync(new URL(name, dir), 'utf8')) // fails loudly if there is nothing to fall back on
    console.warn(`${name}: ${e.message}. Keeping the copy from ${old.fetched}.`)
  }
}
await save('asteroids.json', 1, async () => {
  const d = await get('https://ssd-api.jpl.nasa.gov/cad.api?dist-max=0.05&date-min=now&date-max=%2B60&sort=date&diameter=true&fullname=true')
  const f = Object.fromEntries(d.fields.map((k, i) => [k, i]))
  // name, time (JD TDB), distance now expected / nearest / farthest (AU), speed km/s, absolute magnitude, diameter km if measured, 1-sigma timing
  return d.data.map((r) => [r[f.fullname].trim(), num(r[f.jd], 13), num(r[f.dist], 6), num(r[f.dist_min], 6), num(r[f.dist_max], 6), num(r[f.v_rel], 4), num(r[f.h], 4), num(r[f.diameter], 3), r[f.t_sigma_f]])
})
await save('planets.json', 300, async () => {
  const cols = 'pl_name,hostname,ra,dec,sy_vmag,sy_dist,pl_orbper,pl_orbpererr1,pl_tranmid,pl_tranmiderr1,pl_trandur,pl_ratror,pl_ratdor,pl_imppar,pl_rade,st_teff,st_rad,st_mass,pl_eqt,disc_year'
  const q = `select ${cols} from pscomppars where tran_flag=1 and sy_vmag<13 and pl_orbper is not null and pl_tranmid is not null and st_teff is not null and st_rad is not null and pl_rade is not null`
  const d = await get(`https://exoplanetarchive.ipac.caltech.edu/TAP/sync?format=json&query=${encodeURIComponent(q)}`)
  return d.map((r) => {
    const k = r.pl_ratror ?? (r.pl_rade * 6378.137) / (r.st_rad * 695700)
    const a = r.pl_ratdor ?? (r.st_mass ? (4.2083 * Math.cbrt(r.st_mass) * r.pl_orbper ** (2 / 3)) / r.st_rad : null) // Kepler's third law, in stellar radii
    return [r.pl_name, r.hostname, num(r.ra, 8), num(r.dec, 8), num(r.sy_vmag, 4), num(r.sy_dist, 4), num(r.pl_orbper, 12), num(r.pl_orbpererr1, 3), num(r.pl_tranmid, 13), num(r.pl_tranmiderr1, 3), num(r.pl_trandur, 4), num(k, 4), num(a, 4), num(r.pl_imppar, 3), num(r.pl_rade, 3), num(r.st_teff, 4), num(r.st_rad, 3), num(r.pl_eqt, 4), r.disc_year]
  }).filter((r) => r[12] > 1 && r[11] > 0 && r[11] < 0.3).sort((x, y) => x[4] - y[4])
})
await save('novae.json', 5, async () => {
  const [a, b] = await Promise.all(['SNIa', 'SNII'].map((c) => get(`https://api.alerce.online/ztf/v1/objects/?classifier=lc_classifier&page_size=30&order_by=firstmjd&order_mode=DESC&class=${c}`)))
  // name, kind, right ascension, declination, first and last seen (MJD), how sure the classifier is
  // An older name means the spot has flared before, so it isn't a star that just exploded.
  return [...a.items, ...b.items].filter((r) => /^ZTF\w+$/.test(r.oid) && r.probability >= 0.3 && r.oid.slice(3, 5) === new Date((r.firstmjd - 40587) * 864e5).toISOString().slice(2, 4)).map((r) => [r.oid, r.class, num(r.meanra, 8), num(r.meandec, 8), num(r.firstmjd, 10), num(r.lastmjd, 10), num(r.probability, 3)]).sort((x, y) => y[4] - x[4]).slice(0, 40)
})
