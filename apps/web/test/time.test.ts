import { expect, it } from 'vitest'
import { calendarToJd, isCivil, jdToTdbDate, jdToUnix, tdbMinusUtc, unixToJd, withYear, yearOf } from '../src/engine/time'

it('uses the published offsets between UTC and TDB', () => {
  expect(tdbMinusUtc(Date.UTC(2026, 11, 22) / 1000)).toBeCloseTo(69.184, 3)
  expect(tdbMinusUtc(Date.UTC(1999, 0, 1) / 1000)).toBeCloseTo(64.184, 3)
  expect(tdbMinusUtc(Date.UTC(1950, 0, 1) / 1000)).toBeCloseTo(29.15, 0)
  expect(unixToJd(Date.UTC(2000, 0, 1, 12) / 1000)).toBeCloseTo(2451545 + 64.184 / 86400, 7)
})
it('converts there and back', () => {
  for (const y of [1901, 1935, 1971, 1972, 1990, 2016, 2026, 2035])
    for (const m of [0, 6]) {
      const u = Date.UTC(y, m, 1, 0, 0, 5) / 1000
      expect(jdToUnix(unixToJd(u))).toBeCloseTo(u, 2)
    }
})
it('handles deep-time dates and leap days', () => {
  expect(calendarToJd(7026, 1, 1, 12)).toBe(4287254)
  expect(jdToTdbDate(4287254).toISOString()).toBe('7026-01-01T12:00:00.000Z')
  expect(isCivil(calendarToJd(2035, 6, 1))).toBe(true)
  expect(isCivil(calendarToJd(7026, 1, 1))).toBe(false)
  const leap = calendarToJd(2024, 2, 29, 6)
  expect(jdToTdbDate(withYear(leap, 2100)).toISOString()).toBe('2100-02-28T06:00:00.000Z')
  expect(jdToTdbDate(withYear(leap, 7024)).toISOString()).toBe('7024-02-29T06:00:00.000Z')
  expect(yearOf(calendarToJd(6999, 12, 31, 23))).toBe(6999)
})
