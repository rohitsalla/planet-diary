import { describe, expect, it } from 'vitest'
import type { Body } from '../src/engine/ephemeris'
import { findSky, findStations, pickDistinct, scoreSky, type MatchMode } from '../src/engine/search'
import { astrometric } from '../src/engine/sky'
import { calendarToJd, jdToTdbDate } from '../src/engine/time'
import { openLocal } from './node-ephemeris'

const eph = openLocal()

describe('Find my sky again', () => {
  const ref = calendarToJd(1995, 8, 14, 22)
  const cases: [Body[], MatchMode][] = [
    [['venus', 'mars', 'jupiter'], 'shape'], [['mercury', 'venus', 'saturn'], 'place'],
    [['moon', 'venus', 'jupiter'], 'shape'], [['jupiter', 'saturn', 'uranus'], 'place'],
  ]
  for (const [bodies, mode] of cases)
    it(`matches a brute-force scan: ${bodies.join(', ')} by ${mode}`, async () => {
      const from = calendarToJd(2027, 1, 1), to = calendarToJd(2087, 1, 1), gap = 365.25
      const r = await findSky(eph, { bodies, refJd: ref, mode, from, to, gapDays: gap })
      await eph.ensure(from, to)
      const at = (t: number) => bodies.map((b) => astrometric(eph, b, t).u)
      const base = bodies.map((b) => astrometric(eph, b, ref).u)
      const step = bodies.includes('moon') ? 0.04 : 0.2
      const pool = []
      let a = 999, b = 999
      for (let t = from; t <= to; t += step) {
        const c = scoreSky(base, at(t), mode)
        if (b <= a && b < c) pool.push({ jd: t - step, score: b })
        a = b; b = c
      }
      const brute = pickDistinct(pool, gap, 3)
      console.log(mode, bodies.join('+'), r.evaluations, 'evals', r.matches.map((m) => `${jdToTdbDate(m.jd).toISOString().slice(0, 16)} ${m.score.toFixed(3)}`), brute.map((m) => m.score.toFixed(3)))
      expect(r.matches.length).toBe(brute.length)
      r.matches.forEach((m, i) => {
        expect(m.score).toBeLessThan(brute[i].score + 0.1)
        expect(m.score).toBeGreaterThan(brute[i].score - 0.35)
      })
    })
  it('finds the saved night itself when the window includes it', async () => {
    const r = await findSky(eph, { bodies: ['venus', 'mars', 'saturn'], refJd: ref, mode: 'place', from: ref - 400, to: ref + 400, gapDays: 30 })
    expect(Math.abs(r.matches[0].jd - ref)).toBeLessThan(0.01)
    expect(r.matches[0].score).toBeLessThan(0.001)
  })
  it('keeps results apart by the requested gap', () => {
    expect(pickDistinct([{ jd: 0, score: 2 }, { jd: 5, score: 1 }, { jd: 20, score: 3 }], 10, 3).map((m) => m.jd)).toEqual([5, 20])
  })
})

it('reproduces the 2024–25 Mars retrograde', async () => {
  const s = await findStations(eph, 'mars', calendarToJd(2024, 6, 1), calendarToJd(2027, 6, 1))
  console.log(s.map((x) => `${x.kind} ${jdToTdbDate(x.jd).toISOString()} ${x.lon.toFixed(3)}`))
  expect(s.map((x) => x.kind)).toEqual(['retrograde', 'direct', 'retrograde', 'direct'])
  expect(Math.abs(s[0].jd - calendarToJd(2024, 12, 7))).toBeLessThan(1.5)
  expect(Math.abs(s[1].jd - calendarToJd(2025, 2, 24))).toBeLessThan(1.5)
})
