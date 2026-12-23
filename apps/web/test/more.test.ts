import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import { check, cosmicTwin, pack, unpack, zone, type World } from '../src/engine/worlds'
import { compose, widths } from '../src/engine/message'
import { AGE, bareHeat, redshift, redshiftFor, sunAt } from '../src/engine/cosmos'
import { begin, discs, drift, odds, step } from '../src/engine/crash'
import { drake, live, settle, start } from '../src/engine/civs'
import { before, catchRadius, kick, miss, rock, swarm } from '../src/engine/deflect'
import type { Ephemeris } from '../src/engine/ephemeris'
import { readFits, spots } from '../src/engine/fits'
import { oddEven, search, type Curve } from '../src/engine/lightcurve'
import { toEcliptic, norm, type Vec } from '../src/engine/sky'
import { bestFit, type Spectrum } from '../src/engine/spectra'
import { calendarToJd } from '../src/engine/time'
import { coastOrbit, lambert, trip } from '../src/engine/voyage'
import { chirpMass, pitch, ring, strain, timeLeft, wave } from '../src/engine/waves'
import { readNovae } from '../src/engine/feeds'
import { mouth, ray } from '../src/engine/wormhole'
import { lunarPath } from '../src/engine/eclipses'
import { steady, boxAt, noiseOf } from '../src/engine/lightcurve'
import { openLocal } from './node-ephemeris'

const file = (f: string) => readFileSync(new URL(`../public/pat/${f}`, import.meta.url))
const rnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
let eph: Ephemeris
beforeAll(async () => { eph = await openLocal(80) })

describe('mission planner', () => {
  it('solves a path and then flies it', () => {
    const r1: Vec = [1.5e8, 0, 1e6], v: Vec = [2, 32, 1], r2 = coastOrbit(r1, v, 200 * 86400).r, l = lambert(r1, r2, 200 * 86400)!
    l.v1.forEach((x, i) => expect(x).toBeCloseTo(v[i], 4))
  })
  it('finds the real windows to Mars', async () => {
    const best = async (y: number, m: number) => { let b = { total: 1e9, go: 0, days: 0 }; const j = calendarToJd(y, m, 1); await eph.ensure(j, j + 900); for (let g = 0; g < 270; g += 3) for (let d = 120; d < 400; d += 4) { const t = trip(eph, 'earth', 'mars', j + g, d); if (t && t.total < b.total) b = t } return b }
    const a = await best(2026, 8), c = await best(2020, 5) // Perseverance left on 30 July 2020
    expect(Math.abs(a.go - calendarToJd(2026, 11, 8))).toBeLessThan(25); expect(Math.abs(c.go - calendarToJd(2020, 7, 25))).toBeLessThan(20)
    expect(a.total).toBeGreaterThan(5.2); expect(a.total).toBeLessThan(6.2)
  })
})
describe('universe', () => {
  it('has the measured age and distances', () => {
    expect(AGE).toBeCloseTo(13.79, 1); const z = redshift(1100); expect(z.now).toBeGreaterThan(45); expect(z.now).toBeLessThan(46.5)
    expect(redshift(1).back).toBeCloseTo(7.94, 1); expect(redshiftFor(redshift(3).back)).toBeCloseTo(3, 2)
  })
  it('follows the Sun', () => { expect(sunAt(4.567).light).toBeCloseTo(1, 5); expect(sunAt(12.167).radius).toBeGreaterThan(215); expect(bareHeat(1, 1)).toBeCloseTo(-18.6, 0) })
})
describe('galaxies', () => {
  it('meet when published models say', () => {
    const p = begin(17); while (p.t < 12 && p.merged === null) step(p, p.d < 100 ? 0.002 : 0.01)
    expect(p.close[0].t).toBeGreaterThan(3.6); expect(p.close[0].t).toBeLessThan(5); expect(p.merged!).toBeGreaterThan(4.2); expect(p.merged!).toBeLessThan(8.5)
    const o = odds(200); expect(o.merged).toBeGreaterThan(0.2); expect(o.merged).toBeLessThan(0.8)
  })
  it('keep their discs while they are apart', () => {
    const p = begin(57), s = discs(p, 1500, rnd(3)), size = () => { const r: number[] = []; for (let i = 0; i < s.n; i++) if (i % 5 < 2) r.push(Math.hypot(...[0, 1, 2].map((k) => s.x[3 * i + k] - p.g[0].x[k]))); r.sort((a, b) => a - b); return r[Math.floor(r.length * 0.9)] }, a = size()
    for (let i = 0; i < 500; i++) { step(p, 0.002); drift(p, s, 0.002) }
    expect(size() / a).toBeGreaterThan(0.85); expect(size() / a).toBeLessThan(1.2)
  })
})
describe('gravitational waves', () => {
  it('match the first detection', () => {
    const m = chirpMass(36, 29) * 1.09; expect(m).toBeGreaterThan(29.5); expect(m).toBeLessThan(32)
    expect(timeLeft(35, m)).toBeGreaterThan(0.12); expect(timeLeft(35, m)).toBeLessThan(0.3); expect(pitch(timeLeft(35, m), m)).toBeCloseTo(35, 6)
    expect(ring(62 * 1.09).f).toBeGreaterThan(235); expect(ring(62 * 1.09).f).toBeLessThan(270); expect(strain(150, m, 410)).toBeGreaterThan(8e-22); expect(strain(150, m, 410)).toBeLessThan(5e-21)
  })
  it('holds a clean catalogue', () => { const d = JSON.parse(file('waves.json').toString()) as (number | string)[][]; expect(d.length).toBeGreaterThan(300); for (const e of d) { expect(+e[2]).toBeGreaterThanOrEqual(+e[3]); expect(+e[4]).toBeLessThan(+e[2] + +e[3]); const w = wave({ name: '', year: 0, m1: +e[2], m2: +e[3], left: +e[4], mpc: 1, z: +e[6], snr: 1 }, 2000); if (w.data.some((x) => !(Math.abs(x) <= 1.2))) throw new Error(String(e[0])) } })
})
describe('starlight', () => {
  const all = JSON.parse(file('spectra.json').toString()) as Spectrum[]
  it.each(all.map((s) => [s.id, s] as const))('reads the redshift of %s', (_, s) => { const b = bestFit(s); if (s.id !== 'red') expect(Math.abs(b.z - s.z) / (1 + s.z)).toBeLessThan(0.006) })
})
const curves = () => { const b = gunzipSync(file('kepler.bin')), n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n).toString()); let at = 4 + n; return h.map((c: Curve & { n: number }) => { const f = new Int16Array(c.n); for (let i = 0; i < c.n; i++) f[i] = b.readInt16LE(at + 2 * i); at += 2 * c.n; return { ...c, f } }) as Curve[] }
describe('planet hunt', () => {
  it.each([[0], [1], [2], [3]])('finds what Kepler found, star %i', async (i) => {
    const c = curves()[i], { best } = await search(c), oe = oddEven(c, best)
    if (i < 3) expect(Math.abs(oe[0] / oe[1] - 1)).toBeLessThan(0.1)
    expect(c.truth.some((t) => [0.5, 1, 2].some((k) => Math.abs(best.period / t[1] / k - 1) < 0.002))).toBe(true)
  }, 30000)
})
it('does not cry planet at a wrong rhythm', () => { const c = curves()[0], z = noiseOf(c), at = (P: number) => steady(c, boxAt(c, P, z)); expect(at(3.548466)).toBeGreaterThan(100); for (const P of [1.3, 2.77, 5, 8.2, 13.1]) expect(at(P), String(P)).toBeLessThan(24) })
describe('wormhole', () => {
  it('swallows exactly the rays aimed inside its mouth', () => { for (const l of [0.5, 2, 6]) { const m = (mouth(l) * Math.PI) / 180; expect(ray(l, m * 0.98).side).toBe(-1); expect(ray(l, m * 1.02).side).toBe(1) } expect(mouth(0)).toBe(90) })
  it('bends distant light by the published weak-field amount', () => { const b = 12, l = 150, a = Math.asin(b / Math.sqrt(l * l + 1)); const r = ray(l, a, 0.004); /* bending is π/(4b²) */ const flat = Math.PI - a - Math.asin(b / 200); expect(r.turn - flat).toBeGreaterThan(0.6 * Math.PI / (4 * b * b)); expect(r.turn - flat).toBeLessThan(1.5 * Math.PI / (4 * b * b)) })
})
it('puts the Moon deepest in the shadow at mid-eclipse', async () => { const t = calendarToJd(2028, 12, 31, 16, 53); await eph.ensure(t); const p = lunarPath(eph, t), d = (x: number) => Math.hypot(...p.at(x)); expect(d(t)).toBeLessThan(d(t - 0.03)); expect(d(t)).toBeLessThan(d(t + 0.03)); expect(p.U - d(t)).toBeGreaterThan(1); expect(p.U).toBeGreaterThan(2.4); expect(p.U).toBeLessThan(2.9) })
it('reads the copied supernova list', () => { const r = readNovae(JSON.parse(readFileSync(new URL('../public/live/novae.json', import.meta.url), 'utf8'))); expect(r.value.length).toBeGreaterThan(4); expect(r.value[0].first).toBeGreaterThan(Date.UTC(2026, 0, 1)) })
describe('planetary defence', () => {
  const s = () => { const e = eph.state('earth', calendarToJd(2050, 4, 13), new Float64Array(6)); return rock(toEcliptic(e), toEcliptic([e[3] / 86400, e[4] / 86400, e[5] / 86400])) }
  it('hits when left alone and misses when pushed early', async () => {
    await eph.ensure(calendarToJd(2050, 4, 13)); const k = s(); expect(miss(k, 10, [0, 0, 0]).b).toBeLessThan(50); expect(catchRadius(k.vinf)).toBeGreaterThan(6378)
    const b = before(k, 10), u = b.v.map((x) => x / norm(b.v)), at = (y: number, dv: number) => { const q = before(k, y), w = q.v.map((x) => x / norm(q.v)); return miss(k, y, w.map((x) => x * dv)).b }
    void u; expect(at(10, 0.02)).toBeGreaterThan(at(1, 0.02) * 4)
    expect(at(10, 0.01) / (3 * 0.01 * 10 * 365.25 * 86400 / 1000)).toBeGreaterThan(0.1) // the along-track drift rule, 3·Δv·t, seen at an angle
    const luck = (n: number) => swarm(k, 15, [0, 0, 0], n, 400).filter((q) => q.hit).length / 400; expect(luck(400)).toBeGreaterThan(0.95); expect(luck(10)).toBeLessThan(luck(100)) // tracking settles it
  })
  it('matches DART', () => { expect(kick(151, 579.4, 6.14)).toBeGreaterThan(0.0025); expect(kick(151, 579.4, 6.14)).toBeLessThan(0.0036) })
})
describe('invented worlds', () => {
  const earth: World = { name: 'Earth', star: 1, d: 1, mass: 1, water: 0.71, air: 1, tilt: 23.4, day: 24, moon: true, moonAt: 60.3, rings: false, twin: 0, seed: 1 }
  it('approves of Earth and not of bad ideas', () => {
    const e = check(earth); expect(e.verdicts.every((v) => v.ok === 'yes'), JSON.stringify(e.verdicts)).toBe(true); expect(e.temp).toBeGreaterThan(8); expect(e.temp).toBeLessThan(20); expect(e.year).toBeCloseTo(365.25, 1); expect(e.moonDays).toBeCloseTo(27.4, 0); expect(e.locked).toBe(false)
    const no = (w: Partial<World>, t: RegExp) => expect(check({ ...earth, ...w }).verdicts.some((v) => v.ok !== 'yes' && t.test(v.title)), String(t)).toBe(true)
    no({ d: 0.72 }, /Too close/); no({ d: 2.5 }, /Too far/); no({ star: 0.12, d: 0.03 }, /One side/); no({ mass: 0.0123 }, /air (escapes|leaks)/); no({ star: 5, d: 20 }, /dies too soon/); no({ twin: 2 }, /throw it out/); no({ moonAt: 400 }, /steals/); no({ moonAt: 2 }, /breaks up/); no({ day: 1 }, /spins itself/)
  })
  it('matches Kopparapu 2013 and survives a link', () => { const z = zone(1, 5780); expect(z[0]).toBeCloseTo(0.975, 2); expect(z[1]).toBeCloseTo(1.706, 1); expect(unpack(pack(earth))).toEqual(earth); expect(unpack('1_2')).toBeNull(); for (let i = 0; i < 20; i++) expect(check(cosmicTwin(rnd(i + 5))).verdicts.some((v) => v.ok === 'no')).toBe(false) })
})
describe('civilisations', () => {
  it('settle at Drake’s number', () => { const k = { births: 50, life: 2e5, spread: 0, speed: 0.01 }, g = start(), r = rnd(9); let s = 0, n = 0; for (let i = 0; i < 6000; i++) { live(g, k, 0.02, r); if (i > 500) { s += g.now.length; n++ } } expect(s / n / drake(k)).toBeGreaterThan(0.85); expect(s / n / drake(k)).toBeLessThan(1.15) })
  it('hop from star to star', () => { const s = settle([[4, 0, 0], [9, 0, 0], [40, 0, 0]], 0.1, 6, 100); expect(s[0].year).toBeCloseTo(40); expect(s[1].year).toBeCloseTo(190); expect(s[2].year).toBe(Infinity) })
})
it('sends messages with only two possible widths', () => { for (let i = 1; i < 60; i++) { const m = compose(rnd(i)); expect(widths(m.bits.length)).toEqual([...new Set([m.w, m.h])].sort((a, b) => a - b)); expect(m.home).toBeLessThanOrEqual(m.planets) } })
it('reads telescope images', () => {
  const g = (f: string) => { const b = gunzipSync(file(f)); return readFits(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer) }, a = g('m13.fits.gz.bin'), m = g('m51.fits.gz.bin'); expect(spots(m).length).toBeGreaterThan(50)
  expect([a.w, a.h]).toEqual([360, 360]); const [ra, dec] = a.sky!(179.5, 179.5); expect(ra).toBeCloseTo(250.42, 1); expect(dec).toBeCloseTo(36.46, 1); const s = spots(a); expect(s.length).toBeGreaterThan(80)
  expect(() => readFits(new ArrayBuffer(10))).toThrow(/FITS/)
})
