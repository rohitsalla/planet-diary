import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CoverageError, type Body } from '../src/engine/ephemeris'
import { angle, astrometric, constellationAt, fromRaDec, norm } from '../src/engine/sky'
import { openLocal } from './node-ephemeris'

const ref = JSON.parse(readFileSync(new URL('../../../tests/fixtures/horizons.json', import.meta.url), 'utf8'))
const eph = openLocal()
const s = () => new Float64Array(6)

describe('positions against JPL Horizons (DE441), 1900 to 7026', () => {
  for (const [name, { rows }] of Object.entries<any>(ref.vectors))
    it(`${name} is within 1 km`, async () => {
      let worst = 0, worstV = 0
      for (const [jd, ...v] of rows) {
        await eph.ensure(jd)
        const p = eph.state(name as Body, jd, s())
        if (name === 'moon') eph.state('earth', jd, s()).forEach((x, i) => (p[i] -= x))
        worst = Math.max(worst, Math.hypot(p[0] - v[0], p[1] - v[1], p[2] - v[2]))
        worstV = Math.max(worstV, Math.hypot(p[3] / 86400 - v[3], p[4] / 86400 - v[4], p[5] / 86400 - v[5]))
      }
      console.log(`${name.padEnd(8)} ${worst.toFixed(3)} km  ${(worstV * 1e6).toFixed(2)} mm/s`)
      expect(worst).toBeLessThan(1)
      expect(worstV).toBeLessThan(1e-4)
    })
})

describe('sky directions against Horizons', () => {
  for (const [name, rows] of Object.entries<any>(ref.sky))
    it(`${name} is within 1 arcsecond`, async () => {
      let worst = 0
      for (const [jd, ra, dec] of rows) {
        await eph.ensure(jd)
        worst = Math.max(worst, angle(astrometric(eph, name as Body, jd).u, fromRaDec(ra, dec)) * 3600)
      }
      console.log(`${name.padEnd(8)} ${worst.toFixed(3)} arcsec`)
      expect(worst).toBeLessThan(1)
    })
})

describe('coverage', () => {
  it('refuses dates outside the data', () => {
    expect(() => eph.chunkOf(eph.jdMin - 1)).toThrow(CoverageError)
    expect(() => eph.chunkOf(eph.jdMax)).toThrow(CoverageError)
    expect(() => eph.chunkOf(NaN)).toThrow(CoverageError)
  })
  it('is continuous across every chunk boundary', async () => {
    for (let i = 1; i < eph.manifest.chunks; i++) {
      const jd = eph.chunkStart(i), e = 1e-6
      await eph.ensure(jd - e, jd)
      for (const b of ['mercury', 'earth', 'moon', 'mars', 'neptune'] as Body[]) {
        const a = eph.state(b, jd - e, s()), c = eph.state(b, jd, s())
        const v = norm(c.subarray(3)) * e
        expect(Math.abs(Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) - v)).toBeLessThan(1.2)
      }
    }
  })
})

it('agrees with Skyfield on 600 constellations', () => {
  const b = JSON.parse(readFileSync(new URL('../public/cat/bounds.json', import.meta.url), 'utf8'))
  const rows: [number, number, string][] = JSON.parse(readFileSync(new URL('../../../tests/fixtures/constellations.json', import.meta.url), 'utf8'))
  const wrong = rows.filter(([ra, dec, name]) => constellationAt(b, fromRaDec(ra, dec)) !== name)
  expect(wrong).toEqual([])
})
