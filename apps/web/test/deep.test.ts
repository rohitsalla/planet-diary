import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import { asteroidAt, decodeBelt } from '../src/engine/belt'
import { bend, GRAZE, hover, orbit } from '../src/engine/blackhole'
import type { Body, Ephemeris } from '../src/engine/ephemeris'
import { flareClass, readEvents, readFlares, readKp, readLaunches, readQuakes, readRocks, readWind, readWorlds, readXray, widths } from '../src/engine/feeds'
import { burn, coast, during, fromShip, gamma } from '../src/engine/relativity'
import { DEG } from '../src/engine/sky'
import { calendarToJd } from '../src/engine/time'
import { airmass, magnitude, messier, nightAt, passes, plan, satellite, skyOf } from '../src/engine/tonight'
import { hours, light, limb, next, path } from '../src/engine/transit'
import { openLocal } from './node-ephemeris'

const read = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'))
const ref = read('../../../tests/fixtures/tonight.json'), raw = read('../../../tests/fixtures/feeds.json')
let eph: Ephemeris
beforeAll(async () => { eph = await openLocal(60) })

describe('relativity', () => {
  it('squeezes the sky forward and shifts its colour', () => {
    const dir = [0, 0, 1], b = 0.9
    const side = fromShip([1, 0, 0], dir, b)
    expect(side.u[2]).toBeCloseTo(b, 12) // a star at 90° moves to cos θ' = β
    expect(Math.hypot(...side.u)).toBeCloseTo(1, 12)
    expect(fromShip([0, 0, 1], dir, b).shift).toBeCloseTo(Math.sqrt(1.9 / 0.1), 10)
    expect(fromShip([0, 0, -1], dir, b).shift).toBeCloseTo(Math.sqrt(0.1 / 1.9), 10)
    expect(fromShip([0.6, 0, 0.8], dir, 0).u[0]).toBeCloseTo(0.6, 12)
  })
  it('matches the textbook 1 g journeys', () => {
    // Usenet Physics FAQ, "The Relativistic Rocket": ship years with a stop at the end
    expect(burn(4.3).ship).toBeCloseTo(3.6, 1)
    expect(burn(27).ship).toBeCloseTo(6.6, 1)
    expect(burn(30000).ship).toBeCloseTo(20, 0)
    expect(burn(2e6).ship).toBeCloseTo(28, 0)
    expect(burn(4.3).earth).toBeGreaterThan(4.3)
    const t = burn(4.24, 1)
    expect(during(4.24, 1, t.ship / 2).ly).toBeCloseTo(2.12, 9)
    expect(during(4.24, 1, t.ship / 2).b).toBeCloseTo(t.peak, 9)
    expect(during(4.24, 1, t.ship).ly).toBeCloseTo(4.24, 9)
    expect(during(4.24, 1, t.ship).earth).toBeCloseTo(t.earth, 9)
    expect(coast(10, 0.8)).toMatchObject({ earth: 12.5, ship: expect.closeTo(7.5, 9) })
    expect(gamma(0.6)).toBeCloseTo(1.25, 12)
  })
})
describe('black hole', () => {
  it('bends light by the right amount', () => {
    for (const b of [200, 1000]) expect(bend(b)! / (2 / b + (15 * Math.PI) / 16 / b ** 2)).toBeCloseTo(1, 2) // second-order weak field
    expect(bend(GRAZE * 0.995)).toBeNull()
    expect(bend(GRAZE * 1.005)).toBeGreaterThan(3)
    // Strong field (Bozza 2002): α ≈ -ln(b/bc - 1) + ln(216(7 - 4√3)) - π
    const e = 0.002
    expect(bend(GRAZE * (1 + e), 0.004)).toBeCloseTo(-Math.log(e) + Math.log(216 * (7 - 4 * Math.sqrt(3))) - Math.PI, 1)
  })
  it('slows clocks', () => {
    expect(hover(4 / 3)).toBeCloseTo(0.5, 12)
    expect(orbit(3)).toBeCloseTo(Math.SQRT1_2, 12)
  })
})
describe('transits', () => {
  it('gives the exact dip where one is known', () => {
    expect(light(0, 0.1, 0, 0)).toBeCloseTo(0.99, 5)
    expect(light(1.2, 0.1)).toBe(1)
    const k = 0.1, z = 1, a = Math.acos((k * k + z * z - 1) / (2 * k * z)), b = Math.acos((1 + z * z - k * k) / (2 * z)), lens = (k * k * a + b - 0.5 * Math.sqrt(4 * z * z - (1 + z * z - k * k) ** 2)) / Math.PI
    expect(light(z, k, 0, 0)).toBeCloseTo(1 - lens, 5) // overlap of two circles
    const whole = 1 / (1 - 0.4 / 3 - 0.26 / 6)
    expect((1 - light(0, 0.01)) / 1e-4).toBeCloseTo(whole, 3)
  })
  it('agrees with measured lengths and times', () => {
    const w = readWorlds(read('../public/live/planets.json')).value
    expect(w.length).toBeGreaterThan(300)
    // Published lengths against ones worked out from the orbit; eccentric orbits differ, so look at the middle.
    const off = w.filter((x) => x.hours && x.b !== null && x.b < 0.8).map((x) => Math.abs(hours(x.period, x.k, x.a, x.b!) / x.hours! - 1)).sort((a, b) => a - b)
    expect(off.length).toBeGreaterThan(200)
    expect(off[off.length >> 1]).toBeLessThan(0.05)
    const t = next(2454279.436714, 1e-5, 2.21857567, 2e-8, 2461397)
    expect((t.jd - 2454279.436714) / 2.21857567).toBeCloseTo(t.n, 6)
    expect(t.jd).toBeGreaterThan(2461397)
    expect(t.sigma! * 86400).toBeLessThan(10)
    expect(Math.abs(path(0, 8, 0.5).y)).toBeCloseTo(0.5, 12)
    expect(limb(5772)[0]).toBeGreaterThan(limb(6800)[0])
  })
})
describe('tonight', () => {
  it('finds twilight to within seconds of Skyfield', async () => {
    await eph.ensure(2461390, 2461410)
    for (const [lat, lon, mid, ev] of ref.tw as [number, number, number, [number, number][]][]) {
      const n = nightAt(eph, { name: '', lat, lon, zone: 'UTC' }, mid)
      const down = ev.filter(([, e]) => e === 3 || e === 0), first = ev.find(([, e]) => e === 3)!, dark = ev.find(([, e]) => e === 0)!
      expect(down.length).toBeGreaterThan(1)
      expect(Math.abs(n.set! - first[0]) * 86400).toBeLessThan(20)
      expect(Math.abs(n.dark![0] - dark[0]) * 86400).toBeLessThan(20)
      expect(Math.abs(n.rise! - ev.find(([, e]) => e === 4)![0]) * 86400).toBeLessThan(20)
    }
  })
  it('gives planet brightness close to Skyfield', async () => {
    for (const [b, jd, m] of ref.mag as [Body, number, number][]) {
      await eph.ensure(jd - 1, jd + 1)
      expect(Math.abs(magnitude(eph, b, jd) - m), `${b} ${m}`).toBeLessThan(b === 'saturn' ? 1.2 : 0.35)
    }
  })
  it('puts the space station where Skyfield does', async () => {
    await eph.ensure(2461390, 2461410)
    const at = satellite(eph, ref.omm)
    for (const [lat, lon, jd, az, alt, km, la, lo, h, lit] of ref.sat) {
      const s = at(jd, { lat, lon })!
      const c = Math.cos(alt / DEG)
      expect(Math.hypot(s.alt - alt, (((s.az - az + 540) % 360) - 180) * c)).toBeLessThan(0.1)
      expect(Math.abs(s.range / km - 1)).toBeLessThan(0.002)
      expect(Math.hypot(s.lat - la, (((s.lon - lo + 540) % 360) - 180) * Math.cos(la / DEG))).toBeLessThan(0.1)
      expect(Math.abs(s.km - h)).toBeLessThan(1)
      expect(s.lit).toBe(lit)
    }
    const p = passes(eph, ref.omm, { name: '', lat: 37.2296, lon: -80.4139, zone: 'UTC' }, 2461397, 6)
    for (const x of p) { expect(x.alt).toBeGreaterThan(18); expect((x.to - x.from) * 1440).toBeLessThan(8) }
  })
  it('plans a sensible night', async () => {
    const rows = read('../public/pat/messier.json'), place = { name: 'Blacksburg', lat: 37.23, lon: -80.41, zone: 'America/New_York' }, mid = calendarToJd(2026, 12, 23, 5)
    await eph.ensure(mid - 2, mid + 2)
    const s = skyOf(eph, place, mid), list = messier(rows)
    expect(list.length).toBe(109)
    const orion = plan(eph, s, list.find((t) => t.id === 'm42')!)!
    expect(orion.alt).toBeGreaterThan(40)
    expect(orion.alt).toBeLessThan(48) // 90 - 37.2 - 5.4
    expect(orion.best).toBeGreaterThan(s.night.dark![0])
    expect(plan(eph, s, { id: 'x', name: '', kind: '', icrf: [0, 0, -1], mag: 1 })).toBeNull() // the south pole never rises there
    expect(airmass(90)).toBeCloseTo(1, 2)
    expect(airmass(30)).toBeCloseTo(1.99, 1)
    const june = nightAt(eph, { name: 'Tromsø', lat: 69.65, lon: 18.96, zone: 'Europe/Oslo' }, mid)
    expect(june.set).toBeNull() // polar night: the Sun never rises, so there is no sunset either
    expect(june.dark).not.toBeNull()
  })
})
describe('asteroids', () => {
  it('follows real orbits', () => {
    const b = decodeBelt(gunzipSync(readFileSync(new URL('../public/pat/belt.bin', import.meta.url))))
    expect(b.n).toBeGreaterThan(40000)
    const list = read('../../../tests/fixtures/asteroids.json') as number[][]
    expect(list.length).toBeGreaterThan(5)
    for (const [k, jd, ...p] of list) { const q = asteroidAt(b, k, jd); expect(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), `${k} at ${jd}`).toBeLessThan(0.02) }
  })
})
describe('live data', () => {
  it('reads saved samples of every feed', () => {
    const x = readXray(raw.xray)
    expect(x.value.at(-1)!.f).toBeLessThan(1e-2)
    expect(x.at).toBe(x.value.at(-1)!.t)
    expect(readFlares(raw.flares).value[0].size).toMatch(/^[ABCMX]\d/)
    expect(readKp(raw.kp).value.some((k) => !k.seen)).toBe(true)
    expect(readWind(raw.speed, raw.mag).value.speed).toBeGreaterThan(200)
    expect(readQuakes(raw.quakes).value[0].mag).toBeGreaterThanOrEqual(4.5)
    expect(readEvents(raw.events).value[0]).toMatchObject({ kind: 'Severe Storms' })
    expect(readLaunches(raw.launches).value[0].exact).toBe(false)
    expect(readRocks(read('../public/live/asteroids.json')).value[0].au).toBeLessThan(0.05)
    expect(flareClass(2.3e-5)).toBe('M2.3')
    const [a, b] = widths(22); expect(a).toBeLessThan(140); expect(b).toBeGreaterThan(140)
  })
  it('refuses broken data', () => {
    expect(() => readXray([])).toThrow()
    expect(() => readWind([{ proton_speed: null }], [{}])).toThrow()
    expect(() => readKp({})).toThrow()
  })
})
