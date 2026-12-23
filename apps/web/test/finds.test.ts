import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Finds } from '../src/lab/data'

const read = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'))
const planet = /Mercury|Venus|Mars|Jupiter|Saturn|Uranus|Neptune|planets/
const d: Finds = read('../public/pat/finds.json')

describe('the pattern search', () => {
  it('scores every record against every clock, then again without the seasons and the Moon', () => {
    const key = (r: Finds['scan']['first'][number]) => `${r[0]}|${r[1]}`
    expect(new Set(d.scan.first.map(key)).size).toBe(d.scan.tests)
    expect(new Set(d.scan.second.map(key)).size).toBe(d.scan.tests - 2 * new Set(d.scan.first.map((r) => r[0])).size)
  })
  it('backs the headline: nothing links planets to sunspots, storms or earthquakes', () => {
    for (const r of [...d.scan.first, ...d.scan.second]) if (r[5] && planet.test(r[1])) expect(r[0]).toMatch(/asteroids/)
  })
  it('has a chart for the real rhythms', () => { for (const r of d.scan.first) if (r[5] && !planet.test(r[1])) expect(d.shapes[`${r[0]}|${r[1]}`].test).toHaveLength(12) })
  it('puts asteroid gaps where Jupiter’s pull repeats', () => {
    for (const g of d.belt.gaps) { const [p, q] = g.ratio.split(':').map(Number); expect(Math.abs(g.a - 5.2026 * (q / p) ** (2 / 3))).toBeLessThan(0.02) }
    expect(d.belt.gaps.map((g) => g.ratio)).toEqual(['3:1', '5:2', '7:3', '2:1'])
  })
  it('guesses missing planets only inside the gap it names', () => {
    for (const [, , guess, a, b, planets] of d.seats.now) {
      expect(guess).toBeGreaterThan(a); expect(guess).toBeLessThan(b)
      expect(planets.some((p) => p[1] > a + 0.01 && p[1] < b - 0.01)).toBe(false)
    }
  })
})
describe('the daily lists', () => {
  it('are complete enough to publish', () => {
    const rocks = read('../public/live/asteroids.json'), worlds = read('../public/live/planets.json')
    for (const f of [rocks, worlds]) expect(Date.parse(f.fetched)).toBeGreaterThan(Date.parse('2026-12-01'))
    expect(worlds.rows.length).toBeGreaterThan(1500)
    expect(Array.isArray(rocks.rows)).toBe(true)
  })
})
