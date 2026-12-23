// The sky above one place on Earth. Valid while Earth's rotation is well known (1900 to 2035).
import type { Body, Ephemeris } from './ephemeris'
import { AU, DEG, lightTime, norm, type Vec } from './sky'
import { calendarToJd, J2000, jdToUnix, UNIX_JD, unixToJd } from './time'

export interface Place { name: string; lat: number; lon: number; zone: string }
type Mat = number[]
const mul = (m: Mat, v: ArrayLike<number>): Vec => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]) as Vec

/** J2000 to the mean equator of date (IAU 1976 precession). */
export function precession(jd: number): Mat {
  const t = (jd - J2000) / 36525, s = 1 / 3600 / DEG
  const ze = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) * s
  const z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) * s
  const th = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) * s
  const [cx, sx, cz, sz, ct, st] = [Math.cos(ze), Math.sin(ze), Math.cos(z), Math.sin(z), Math.cos(th), Math.sin(th)]
  return [cx * ct * cz - sx * sz, -sx * ct * cz - cx * sz, -st * cz, cx * ct * sz + sx * cz, -sx * ct * sz + cx * cz, -st * sz, cx * st, -sx * st, ct]
}
/** Greenwich mean sidereal time in degrees; UTC stands in for UT1 (within 0.9 s). */
export function sidereal(jd: number): number {
  const ut = jdToUnix(jd) / 86400 + UNIX_JD - J2000, t = ut / 36525
  return 280.46061837 + 360.98564736629 * ut + 0.000387933 * t * t - (t * t * t) / 38710000
}
/** Turns J2000 axes into axes fixed to the ground: x at 0° longitude, z at the north pole. */
export function groundFrame(jd: number): (v: ArrayLike<number>) => Vec {
  const P = precession(jd), a = sidereal(jd) / DEG, c = Math.cos(a), s = Math.sin(a)
  return (v) => { const q = mul(P, v); return [c * q[0] + s * q[1], -s * q[0] + c * q[1], q[2]] }
}
export interface Frame { rot: Mat; site: Vec; obs: Float64Array }
/** Rotation from J2000 axes to (east, north, up), and where the observer is, Sun-centred. */
export function horizonFrame(eph: Ephemeris, jd: number, p: { lat: number; lon: number }): Frame {
  const P = precession(jd), a = (sidereal(jd) + p.lon) / DEG, f = p.lat / DEG
  const [ca, sa, cf, sf] = [Math.cos(a), Math.sin(a), Math.cos(f), Math.sin(f)]
  const H: Mat = [-sa, ca, 0, -sf * ca, -sf * sa, cf, cf * ca, cf * sa, sf]
  const rot = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => H[3 * r] * P[c] + H[3 * r + 1] * P[3 + c] + H[3 * r + 2] * P[6 + c]))
  const e2 = 0.00669438, N = 6378.137 / Math.sqrt(1 - e2 * sf * sf)
  const g: Vec = [N * cf * ca, N * cf * sa, N * (1 - e2) * sf]
  const site = [0, 1, 2].map((i) => P[i] * g[0] + P[3 + i] * g[1] + P[6 + i] * g[2]) as Vec
  const obs = eph.state('earth', jd, new Float64Array(6)).slice()
  for (let i = 0; i < 3; i++) obs[i] += site[i]
  return { rot, site, obs }
}
export const toHorizon = (f: Frame, u: ArrayLike<number>): Vec => mul(f.rot, u)
export const azAlt = (v: ArrayLike<number>): [number, number] => [(Math.atan2(v[0], v[1]) * DEG + 360) % 360, Math.atan2(v[2], Math.hypot(v[0], v[1])) * DEG]
/** Direction in (east, north, up), light time and annual aberration included. */
export function seenFrom(eph: Ephemeris, f: Frame, body: Body, jd: number): { v: Vec; km: number } {
  const { u, km } = lightTime(eph.state(body, jd, new Float64Array(6)), f.obs)
  const c = 299792.458 * 86400, w = [0, 1, 2].map((i) => u[i] + f.obs[i + 3] / c), n = norm(w)
  return { v: toHorizon(f, w.map((x) => x / n)), km }
}
export const altitude = (eph: Ephemeris, p: { lat: number; lon: number }, b: Body, jd: number) => azAlt(seenFrom(eph, horizonFrame(eph, jd, p), b, jd).v)[1]

export interface RiseSet { rise: number | null; set: number | null; always: 'up' | 'down' | null }
/** First rising and setting inside a span, for the upper edge with standard refraction. */
export function riseSet(eph: Ephemeris, p: { lat: number; lon: number }, b: Body, from: number, to = from + 1): RiseSet {
  const h0 = b === 'sun' ? -0.8333 : b === 'moon' ? -0.8333 : -0.5667
  const f = (t: number) => altitude(eph, p, b, t) - h0
  let rise: number | null = null, set: number | null = null, a = from, fa = f(a)
  const first = fa
  for (let t = from + 1 / 144; t <= to + 1e-9; t += 1 / 144) {
    const fb = f(t)
    if (fa * fb < 0) {
      let lo = a, hi = t
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (f(m) * fa > 0) lo = m; else hi = m }
      if (fb > 0) rise ??= lo
      else set ??= lo
    }
    a = t; fa = fb
  }
  return { rise, set, always: rise === null && set === null ? (first > 0 ? 'up' : 'down') : null }
}

const partsIn = (zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' })
function offset(zone: string, unix: number): number {
  const p = Object.fromEntries(partsIn(zone).formatToParts(new Date(unix * 1000)).map((x) => [x.type, Number(x.value)]))
  return (calendarToJd(p.year, p.month, p.day, p.hour, p.minute) - UNIX_JD) * 86400 + p.second - Math.floor(unix)
}
/** A clock reading somewhere on Earth. `note` is set when clocks changed at that moment. */
export function clockToJd(zone: string, y: number, m: number, d: number, hh: number, mm: number): { jd: number; note: string } {
  const wall = (calendarToJd(y, m, d, hh, mm) - UNIX_JD) * 86400
  const hits = [...new Set([offset(zone, wall - 86400), offset(zone, wall + 86400)])].map((o) => wall - o).filter((u) => Math.abs(offset(zone, u) - (wall - u)) < 1).sort((a, b) => a - b)
  if (!hits.length) return { jd: unixToJd(wall - offset(zone, wall - 86400)), note: 'Clocks jumped forward at that moment, so that time was skipped. The next valid time is used.' }
  return { jd: unixToJd(hits[0]), note: hits.length > 1 ? 'Clocks went back that night, so that time happened twice. The first one is used.' : '' }
}
/** Midnight at the end of the local day that holds jd; before noon, the midnight just gone, so the night you are in is shown. */
export function calendarFrom(zone: string, jd: number): number {
  const p = Object.fromEntries(partsIn(zone).formatToParts(new Date(jdToUnix(jd) * 1000)).map((x) => [x.type, Number(x.value)]))
  const day = calendarToJd(p.year, p.month, p.day) + (p.hour < 9 ? 0 : 1), d = new Date((day - UNIX_JD) * 864e5)
  return clockToJd(zone, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0, 0).jd
}
export const clockIn = (zone: string, jd: number, o: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }) =>
  new Intl.DateTimeFormat('en-GB', { ...o, timeZone: zone }).format(new Date(jdToUnix(jd) * 1000))

export const KM_PER_LY = 9.4607304725808e12
export const LY_PER_AU = AU / KM_PER_LY
