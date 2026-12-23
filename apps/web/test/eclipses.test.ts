import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { eclipses, localSolar, shadowAt } from '../src/engine/eclipses'
import type { Ephemeris } from '../src/engine/ephemeris'
import { calendarToJd } from '../src/engine/time'
import { openLocal } from './node-ephemeris'

const ref = JSON.parse(readFileSync(new URL('../../../tests/fixtures/eclipses.json', import.meta.url), 'utf8')) as { solar: (number | string)[][]; lunar: (number | string)[][] }
const jdOf = (r: (number | string)[]) => calendarToJd(+r[0], +r[1], +r[2], +r[3], +r[4]) + +r[5] / 86400
let eph: Ephemeris
beforeAll(async () => { eph = await openLocal(400) })

describe.each([[1901, 1951], [2001, 2051], [2051, 2100], [2951, 3000]])('eclipses %i to %i against NASA', (a, b) => {
  it('finds the same ones, at the same minute, of the same kind', async () => {
    const from = calendarToJd(a, 1, 1), to = calendarToJd(b, 12, 31), mine = await eclipses(eph, from, to)
    let kinds = 0, seen = 0, far = 0; const wrong: string[] = []
    for (const type of ['solar', 'lunar'] as const) {
      const want = ref[type].filter((r) => +r[0] >= a && +r[0] <= b), got = mine.filter((e) => e.type === type)
      if (!want.length) continue
      for (const r of want) {
        const t = jdOf(r), e = got.find((x) => Math.abs(x.jd - t) < 0.2), k = String(r[7])[0]
        if (!e) { wrong.push(`missing ${type} ${r.slice(0, 3).join('-')} ${r[7]} ${r[9]}`); continue }
        seen++
        expect(Math.abs(e.jd - t) * 1440, `${type} ${r.slice(0, 3)}`).toBeLessThan(1.5)
        expect(Math.abs(e.gamma) - Math.abs(+r[8])).toBeLessThan(0.006)
        const mark = type === 'solar' ? { total: 'T', annular: 'A', hybrid: 'H', partial: 'P' }[e.kind as string] : { total: 'T', partial: 'P', penumbral: 'N' }[e.kind as string]
        if (mark !== k) { kinds++; wrong.push(`${type} ${r.slice(0, 3).join('-')} NASA ${r[7]} mine ${e.kind} gamma ${r[8]} mag ${r[9]}`) }
        if (type === 'solar' && k !== 'P' && Math.abs(+r[8]) < 0.95) { const q = shadowAt(eph, e.jd)!; const d = Math.hypot(q.lat - +r[10], (((q.lon - +r[11] + 540) % 360) - 180) * Math.cos(q.lat / 57.3)); far = Math.max(far, d) }
      }
      const extra = got.filter((e) => !want.some((r) => Math.abs(jdOf(r) - e.jd) < 0.2)); if (extra.length) wrong.push(`extra ${type} ${extra.map((e) => `${e.kind} ${e.mag.toFixed(3)}`)}`)
    }

    expect(seen).toBeGreaterThan(a > 2900 ? 90 : 100)
    expect(kinds / seen).toBeLessThan(0.03)
    expect(wrong.filter((w) => !/^(solar|lunar)/.test(w)).length).toBeLessThan(3)
    expect(far).toBeLessThan(a > 2900 ? 3 : 1.2)
  }, 60000)
})
it('gives the right view from a city', async () => {
  const [e] = (await eclipses(eph, calendarToJd(2027, 7, 20), calendarToJd(2027, 8, 20))).filter((x) => x.type === 'solar')
  const luxor = localSolar(eph, e, { lat: 25.687, lon: 32.64 })!, london = localSolar(eph, e, { lat: 51.51, lon: -0.13 })!
  expect(luxor.total).toBe(true); expect(luxor.mins).toBeGreaterThan(6.2); expect(luxor.mins).toBeLessThan(6.6)
  expect(london.total).toBe(false); expect(london.cover).toBeGreaterThan(0.36); expect(london.cover).toBeLessThan(0.5)
  expect(localSolar(eph, e, { lat: -33.9, lon: 151.2 })).toBeNull()
})
