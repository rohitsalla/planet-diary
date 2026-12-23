import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Ephemeris } from '../src/engine/ephemeris'
import { openCase, tryPlanet } from '../src/engine/hidden'
import { azAlt, clockToJd, horizonFrame, riseSet, seenFrom } from '../src/engine/local'
import { advance, energy, orbitOf, worldAt } from '../src/engine/nbody'
import { alike, birthday, type Curves, decodeCurves, decodeNights, findCycles, findMeetings, FIVE, gapCloud, miss, type PatternMeta, rank, skyLon, stretch, testCycle, trips, YEAR } from '../src/engine/patterns'
import { angle, astrometric, lonLat, toEcliptic, wrap180 } from '../src/engine/sky'
import { calendarToJd, unixToJd } from '../src/engine/time'
import { openLocal } from './node-ephemeris'

const pat = new URL('../public/pat/', import.meta.url)
const meta: PatternMeta = JSON.parse(readFileSync(new URL('patterns.json', pat), 'utf8'))
let eph: Ephemeris, curves: Curves
beforeAll(async () => {
  eph = await openLocal(400)
  curves = decodeCurves(gunzipSync(readFileSync(new URL('cycles.bin', pat))), meta)
})
const seeded = (s: number) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 }

describe('cycles', () => {
  it('finds the textbook returns', () => {
    const yrs = (b: Parameters<typeof findCycles>[1], max: number) => findCycles(curves, b, max, 9).map((c) => c.days / YEAR)
    const has = (l: number[], y: number) => expect(l.some((v) => Math.abs(v - y) < 0.1), `${y} in ${l.map((v) => v.toFixed(2))}`).toBe(true)
    has(yrs(['sun', 'venus'], 300), 8)
    has(yrs(['sun', 'mars'], 300), 79)
    has(yrs(['sun', 'mercury'], 60), 46)
    has(yrs(['jupiter', 'saturn'], 900), 854.05)
    expect(miss(curves, ['sun', 'venus'], 0)).toBe(0)
  })
  it('predicts unseen centuries as well as it said it would', async () => {
    const c = findCycles(curves, ['sun', 'venus'], 20).at(-1)!
    const t = await testCycle(eph, ['sun', 'venus'], c.days, meta.test, undefined, 6, seeded(7))
    expect(Math.abs(t.miss - c.miss)).toBeLessThan(0.3)
    expect(t.chance).toBeGreaterThan(40)
  })
})

describe('rarity', () => {
  it('matches the 2040 gathering computed directly', async () => {
    const jd = calendarToJd(2040, 9, 8)
    await eph.ensure(jd)
    expect(meta.gatherings.some((g) => Math.abs(g.jd - jd) < 1)).toBe(true)
    expect(stretch(FIVE.map((b) => skyLon(eph, b, jd)))).toBeCloseTo(9.25, 0)
  })
  it('ranks between 0 and 1 in order', () => {
    const { arc, p } = meta.rarity
    expect(rank(9.25, arc, p)).toBeLessThan(1e-4)
    expect(rank(400, arc, p)).toBe(1)
    expect(rank(arc[80], arc, p)).toBeCloseTo(p[80], 9)
  })
  it('has sample nights that agree with the model', async () => {
    const n = decodeNights(gunzipSync(readFileSync(new URL('nights.bin', pat))), meta)
    for (const i of [0, 999, 12345, 23999]) {
      await eph.ensure(n.jd[i])
      for (const b of ['mars', 'saturn'] as const) {
        const d = n.dir.get(b)!.subarray(3 * i, 3 * i + 3)
        expect(Math.abs(wrap180(lonLat(d)[0] - skyLon(eph, b, n.jd[i])))).toBeLessThan(0.05)
      }
    }
    const c = gapCloud(n, ['mars', 'jupiter', 'saturn'])
    expect(alike(c, c.subarray(300, 303), 0.001)).toEqual({ count: 1, nearest: 100 })
  })
})

describe('meetings and ages', () => {
  it('finds the 2020 great conjunction', async () => {
    const m = await findMeetings(eph, 'jupiter', 'saturn', calendarToJd(2020, 6, 1), calendarToJd(2021, 6, 1), 1)
    expect(m).toHaveLength(1)
    expect(Math.abs(m[0].jd - calendarToJd(2020, 12, 21, 18, 20))).toBeLessThan(0.06)
    expect(m[0].gap * 60).toBeCloseTo(6.1, 0)
  })
  it('lists every passing and nothing else', async () => {
    const day = (y: number, m: number, d: number) => calendarToJd(y, m, d)
    // Published Jupiter-Saturn conjunctions; in 2041 and 2059 they draw near without passing.
    const js = await findMeetings(eph, 'jupiter', 'saturn', day(2030, 1, 1), day(2101, 1, 1))
    const known = [day(2040, 10, 31), day(2060, 4, 7), day(2080, 3, 15), day(2100, 9, 18)]
    expect(js).toHaveLength(4)
    js.forEach((m, i) => expect(Math.abs(m.jd - known[i])).toBeLessThan(2))
    const a = day(2030, 1, 1), z = day(2036, 1, 1), m = await findMeetings(eph, 'venus', 'mars', a, z)
    const l = (t: number, b: 'venus' | 'mars') => lonLat(toEcliptic(astrometric(eph, b, t).u))[0]
    const d = (t: number) => wrap180(l(t, 'venus') - l(t, 'mars')), g = (t: number) => angle(astrometric(eph, 'venus', t).u, astrometric(eph, 'mars', t).u)
    let n = 0
    for (let t = a + 0.1; t < z; t += 0.1) if (d(t) * d(t - 0.1) <= 0 && Math.abs(d(t)) < 90) n++
    expect(n).toBeGreaterThan(1)
    expect(m).toHaveLength(n)
    for (const x of m) { expect(g(x.jd)).toBeLessThanOrEqual(g(x.jd - 0.05)); expect(g(x.jd)).toBeLessThanOrEqual(g(x.jd + 0.05)) }
  })
  it('counts trips and birthdays consistently', async () => {
    const birth = calendarToJd(2000, 1, 1), now = calendarToJd(2024, 1, 1)
    await eph.ensure(birth, now)
    expect(trips(eph, 'earth', birth, now)).toBeCloseTo(24, 1)
    expect(trips(eph, 'mercury', birth, now)).toBeCloseTo(8766 / 87.969, 0)
    const b = await birthday(eph, 'mars', birth, 5)
    expect(trips(eph, 'mars', birth, b)).toBeCloseTo(5, 5)
    const l = (t: number) => lonLat(toEcliptic(eph.state('mars', t, new Float64Array(6))))[0]
    expect(Math.abs(wrap180(l(b) - l(birth)))).toBeLessThan(1e-5)
  })
})

describe('local sky', () => {
  it('matches JPL Horizons altitude and azimuth', async () => {
    const rows: [string, number, number, 'sun' | 'moon' | 'mars' | 'jupiter', number, number, number][] = JSON.parse(readFileSync(new URL('../../../tests/fixtures/horizon_altaz.json', import.meta.url), 'utf8'))
    let worst = 0
    for (const [, lon, lat, b, ut, az, alt] of rows) {
      const jd = unixToJd((ut - 2440587.5) * 86400)
      await eph.ensure(jd - 1, jd + 1)
      const [a, h] = azAlt(seenFrom(eph, horizonFrame(eph, jd, { lat, lon }), b, jd).v)
      worst = Math.max(worst, Math.hypot(wrap180(a - az) * Math.cos(alt / 57.29578), h - alt))
    }
    console.log(`worst local-sky error ${(worst * 60).toFixed(2)} arcmin over ${rows.length}`)
    expect(worst).toBeLessThan(0.02)
  })
  it('gives published sunrise times and polar night', async () => {
    const london = clockToJd('Europe/London', 2024, 6, 21, 0, 0).jd
    await eph.ensure(london - 2, london + 2)
    const r = riseSet(eph, { lat: 51.5085, lon: -0.1257 }, 'sun', london)
    const at = (t: number) => Math.round((t - london) * 1440)
    expect(Math.abs(at(r.rise!) - (4 * 60 + 43))).toBeLessThanOrEqual(1)
    expect(Math.abs(at(r.set!) - (21 * 60 + 21))).toBeLessThanOrEqual(1)
    const dec = calendarToJd(2023, 12, 21)
    await eph.ensure(dec - 2, dec + 2)
    expect(riseSet(eph, { lat: 69.65, lon: 18.96 }, 'sun', dec).always).toBe('down')
  })
  it('reads clocks with their own history', () => {
    const h = (jd: number) => new Date(Math.round((jd - 2440587.5) * 86400) * 1000)
    // India is UTC+5:30: 06:00 is 00:30 UTC (the clock itself carries 64 s of TDB)
    const d = h(clockToJd('Asia/Kolkata', 2003, 7, 10, 6, 0).jd)
    expect(Math.abs(d.getTime() - Date.UTC(2003, 6, 10, 0, 30))).toBeLessThan(70000)
    expect(clockToJd('America/New_York', 2024, 3, 10, 2, 30).note).toMatch(/skipped/)
    expect(clockToJd('America/New_York', 2024, 11, 3, 1, 30).note).toMatch(/twice/)
    expect(clockToJd('Asia/Kolkata', 2003, 7, 10, 6, 0).note).toBe('')
  })
})

describe('gravity simulator', () => {
  it('keeps energy and follows JPL for ten years', async () => {
    const jd = calendarToJd(2026, 1, 1)
    await eph.ensure(jd, jd + 3660)
    const w = worldAt(eph, jd), e0 = energy(w)
    advance(w, 3650)
    expect(Math.abs(energy(w) / e0 - 1)).toBeLessThan(1e-8)
    const t = worldAt(eph, jd + 3650)
    for (let i = 1; i < 9; i++) {
      const off = Math.hypot(...[0, 1, 2].map((k) => w.x[3 * i + k] - w.x[k] - (t.x[3 * i + k] - t.x[k])))
      expect(off, w.names[i]).toBeLessThan(0.002)
    }
    expect(orbitOf(w, 3)!.year).toBeGreaterThan(363)
  })
})

describe('hidden planet', () => {
  it('locates Neptune from Uranus alone, on two separate centuries', async () => {
    for (const y of [1920, 2030]) {
      const jd = calendarToJd(y, 1, 1), t0 = Date.now()
      await eph.ensure(jd, jd + 36600, ['p'])
      const m = openCase(eph, jd, 100)
      let best = { lon: 0, a: 0, mass: 0, unexplained: 1 }
      for (let lon = 0; lon < 360; lon += 10) for (let a = 24; a <= 42; a += 3) { const f = tryPlanet(m, lon, a); if (f.unexplained < best.unexplained) best = { lon, a, ...f } }
      const truth = lonLat(toEcliptic(eph.state('neptune', (m.jd0 + m.jd1) / 2, new Float64Array(6))))[0]
      console.log(y, best, 'truth', truth.toFixed(1), Date.now() - t0, 'ms')
      expect(Math.abs(wrap180(best.lon - truth))).toBeLessThan(12)
      expect(best.unexplained).toBeLessThan(0.2)
    }
  })
})
