import { expect, it } from 'vitest'
import type { Body } from '../src/engine/ephemeris'
import { MAX_RATE } from '../src/engine/search'
import { angle, astrometric } from '../src/engine/sky'
import { openLocal } from './node-ephemeris'

const eph = openLocal()

it('never sees a body move faster than the limits the search relies on', async () => {
  const top: Record<string, number> = {}
  for (let i = 0; i < eph.manifest.chunks; i++) {
    await eph.ensure(eph.chunkStart(i))
    for (const [b, limit] of Object.entries(MAX_RATE)) {
      const step = b === 'moon' ? 2.9 : 5.3
      for (let t = eph.chunkStart(i) + 1; t < eph.chunkStart(i + 1) - 1; t += step) {
        const w = angle(astrometric(eph, b as Body, t - 0.02).u, astrometric(eph, b as Body, t + 0.02).u) / 0.04
        if (w > (top[b] ?? 0)) top[b] = w
      }
      expect(top[b]).toBeLessThan(limit)
    }
  }
  console.log(top)
})

