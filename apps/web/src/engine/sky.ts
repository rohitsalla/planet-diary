// Directions as seen from a body, and simple spherical geometry.
import type { Body, Ephemeris } from './ephemeris'

export type Vec = [number, number, number]
export const AU = 149597870.7
export const DEG = 180 / Math.PI
const C_KM_DAY = 299792.458 * 86400
const EPS = 84381.448 / 3600 / DEG // obliquity of the J2000 ecliptic
const CE = Math.cos(EPS), SE = Math.sin(EPS)

export const toEcliptic = (v: ArrayLike<number>): Vec => [v[0], CE * v[1] + SE * v[2], -SE * v[1] + CE * v[2]]
export const fromEcliptic = (v: ArrayLike<number>): Vec => [v[0], CE * v[1] - SE * v[2], SE * v[1] + CE * v[2]]
export const fromRaDec = (ra: number, dec: number): Vec => {
  const a = ra / DEG, d = dec / DEG
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]
}
export const mod360 = (x: number) => ((x % 360) + 360) % 360
/** Signed smallest difference, -180..180. */
export const wrap180 = (x: number) => mod360(x + 180) - 180
export const lonLat = (v: ArrayLike<number>): [number, number] => [
  mod360(Math.atan2(v[1], v[0]) * DEG), Math.atan2(v[2], Math.hypot(v[0], v[1])) * DEG,
]
export const norm = (v: ArrayLike<number>) => Math.hypot(v[0], v[1], v[2])
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: ArrayLike<number>, b: ArrayLike<number>): Vec => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
]
/** Angle between two directions in degrees, accurate at every size. */
export const angle = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.atan2(norm(cross(a, b)), dot(a, b)) * DEG

const o6 = new Float64Array(6), t6 = new Float64Array(6)

/** Unit direction and distance from an observer position, corrected for light travel time. */
export function sightline(eph: Ephemeris, target: Body, jd: number, obs: ArrayLike<number>): { u: Vec; km: number } {
  eph.state(target, jd, t6)
  return lightTime(t6, obs)
}
/** Same, given a Sun-centred target state. Motion over the light time is taken as straight. */
export function lightTime(s: ArrayLike<number>, obs: ArrayLike<number>): { u: Vec; km: number } {
  let x = s[0] - obs[0], y = s[1] - obs[1], z = s[2] - obs[2]
  let r = Math.hypot(x, y, z)
  for (let i = 0; i < 3; i++) {
    const tau = r / C_KM_DAY
    x = s[0] - s[3] * tau - obs[0]
    y = s[1] - s[4] * tau - obs[1]
    z = s[2] - s[5] * tau - obs[2]
    r = Math.hypot(x, y, z)
  }
  return { u: r ? [x / r, y / r, z / r] : [1, 0, 0], km: r }
}

/** Astrometric direction (light time, no aberration), so it lines up with catalogue stars. */
export function astrometric(eph: Ephemeris, target: Body, jd: number, observer: Body = 'earth') {
  eph.state(observer, jd, o6)
  return sightline(eph, target, jd, o6)
}

export type Visibility = { elong: number; east: boolean; text: string; short: string }
const FAINT: Partial<Record<Body, string>> = { uranus: 'binoculars', neptune: 'a small telescope', pluto: 'a large telescope' }
/** Rough, place-independent advice from the angle between the body and the Sun. */
export function visibility(body: Body, dir: Vec, sun: Vec): Visibility {
  const elong = angle(dir, sun)
  const east = wrap180(lonLat(toEcliptic(dir))[0] - lonLat(toEcliptic(sun))[0]) > 0
  const aid = FAINT[body] ? `, with ${FAINT[body]}` : ''
  if (elong < 12) return { elong, east, short: 'in the Sun’s glare', text: 'Hidden in the Sun’s glare' }
  const [short, text] =
    elong > 150 ? ['up most of the night', 'Up most of the night']
    : elong > 90 ? (east ? ['up until after midnight', 'Up at dusk, setting after midnight'] : ['up from late evening', 'Rises before midnight and stays up until dawn'])
    : east ? ['evening sky', 'In the evening sky, after sunset'] : ['morning sky', 'In the morning sky, before sunrise']
  return { elong, east, short, text: text + aid }
}

export interface Bounds {
  sorted_ra: number[]; sorted_dec: number[]; radec_to_index: number[][]; indexed_abbreviations: string[]; to_b1875: number[]
}
const bisect = (a: number[], x: number, right: boolean) => {
  let lo = 0, hi = a.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (a[m] < x || (right && a[m] === x)) lo = m + 1
    else hi = m
  }
  return lo
}
/** IAU constellation containing an ICRF direction. */
export function constellationAt(b: Bounds, u: ArrayLike<number>): string {
  const m = b.to_b1875
  const v = [0, 3, 6].map((r) => m[r] * u[0] + m[r + 1] * u[1] + m[r + 2] * u[2])
  const [ra, dec] = lonLat(v)
  return b.indexed_abbreviations[b.radec_to_index[bisect(b.sorted_ra, ra / 15, false)][bisect(b.sorted_dec, dec, true)]]
}
