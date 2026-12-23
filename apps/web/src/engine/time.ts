// Time scales. The app's clock is a Julian date in TDB, the scale the ephemeris uses.
import tables from '../timetables.json'

export const UNIX_JD = 2440587.5
export const J2000 = 2451545.0
const DAY = 86400

/** Leap seconds beyond this date are unknowable, so later dates are shown in TDB. */
export const CIVIL_END_JD = 2464693.5 // 2036-01-01

const LEAPS = tables.tai_minus_utc as [number, number][]
const DELTA_T = tables.delta_t as [number, number][]

/** TDB minus UTC (UT before 1972), in seconds. TDB and TT differ by under 2 ms. */
export function tdbMinusUtc(unix: number): number {
  if (unix >= LEAPS[0][0]) {
    let v = LEAPS[0][1]
    for (const [start, value] of LEAPS) if (unix >= start) v = value
    return v + 32.184
  }
  const year = 1970 + unix / (365.2425 * DAY)
  if (year <= DELTA_T[0][0]) return DELTA_T[0][1]
  for (let i = 1; i < DELTA_T.length; i++) {
    const [y1, v1] = DELTA_T[i]
    const [y0, v0] = DELTA_T[i - 1]
    if (year <= y1) return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0)
  }
  return DELTA_T[DELTA_T.length - 1][1]
}

export function unixToJd(unix: number): number {
  return UNIX_JD + (unix + tdbMinusUtc(unix)) / DAY
}

export function jdToUnix(jd: number): number {
  const tdb = (jd - UNIX_JD) * DAY
  let unix = tdb - tdbMinusUtc(tdb)
  unix = tdb - tdbMinusUtc(unix)
  return unix
}

export const nowJd = () => unixToJd(Date.now() / 1000)
export const isCivil = (jd: number) => jd < CIVIL_END_JD

/** Calendar fields for a TDB date, proleptic Gregorian. */
export function jdToTdbDate(jd: number): Date {
  return new Date(Math.round((jd - UNIX_JD) * DAY * 1000))
}
export const jdToDate = (jd: number) => (isCivil(jd) ? new Date(Math.round(jdToUnix(jd) * 1000)) : jdToTdbDate(jd))

export function calendarToJd(y: number, m: number, d: number, hh = 0, mm = 0): number {
  const t = new Date(0)
  t.setUTCFullYear(y, m - 1, d)
  t.setUTCHours(hh, mm, 0, 0)
  return UNIX_JD + t.getTime() / DAY / 1000
}

/** A wall-clock entry: the visitor's own time zone while that is meaningful, TDB after. */
export function wallToJd(y: number, m: number, d: number, hh: number, mm: number): number {
  const tdb = calendarToJd(y, m, d, hh, mm)
  if (!isCivil(tdb)) return tdb
  return unixToJd(new Date(y, m - 1, d, hh, mm).getTime() / 1000)
}

export const yearOf = (jd: number) => jdToDate(jd).getUTCFullYear()

/** Same calendar day and time in another year. 29 February falls back to the 28th. */
export function withYear(jd: number, year: number): number {
  const a = jdToTdbDate(jd)
  let d = a.getUTCDate()
  const m = a.getUTCMonth() + 1
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  if (m === 2 && d === 29 && !leap) d = 28
  return calendarToJd(year, m, d) + ((((jd + 0.5) % 1) + 1) % 1)
}

const opts = (jd: number) => (isCivil(jd) ? {} : { timeZone: 'UTC' as const })
export function formatDate(jd: number, style: 'long' | 'short' = 'long'): string {
  const o: Intl.DateTimeFormatOptions =
    style === 'long' ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' }
  return new Intl.DateTimeFormat('en-GB', { ...o, ...opts(jd) }).format(jdToDate(jd))
}
export const formatWeekday = (jd: number) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', ...opts(jd) }).format(jdToDate(jd))
export function formatTime(jd: number, seconds = false): string {
  const t = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), ...opts(jd),
  }).format(jdToDate(jd))
  return `${t} ${zoneLabel(jd)}`
}
export function zoneLabel(jd: number): string {
  if (!isCivil(jd)) return 'TDB'
  const p = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short' }).formatToParts(jdToDate(jd))
  return p.find((x) => x.type === 'timeZoneName')?.value ?? ''
}
/** Values for <input type="date"> style fields. */
export function wallFields(jd: number) {
  const t = jdToDate(jd)
  const c = isCivil(jd)
  return {
    y: c ? t.getFullYear() : t.getUTCFullYear(), m: (c ? t.getMonth() : t.getUTCMonth()) + 1,
    d: c ? t.getDate() : t.getUTCDate(), hh: c ? t.getHours() : t.getUTCHours(), mm: c ? t.getMinutes() : t.getUTCMinutes(),
  }
}
