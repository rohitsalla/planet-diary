// Eclipses from the real positions of the Sun, Earth and Moon.
import type { Ephemeris } from './ephemeris'
import { groundFrame, horizonFrame, precession, seenFrom } from './local'
import { DEG, angle, dot, lightTime, norm, type Vec } from './sky'
import { golden } from './search'
import { J2000, jdToTdbDate } from './time'

const SUN = 696000, MOON = 1737.4, EARTH = 6378.137, FLAT = 1 / 298.257, C = 299792.458 * 86400
/** ΔT = TT − UT in seconds, Espenak & Meeus. Far ahead it is a trend, and the real value may differ by hours. */
export function deltaT(year: number): number {
  const u = (year - 1820) / 100
  if (year < 1900 || year >= 2150) return -20 + 32 * u * u
  if (year < 1920) { const t = year - 1900; return -2.79 + 1.494119 * t - 0.0598939 * t ** 2 + 0.0061966 * t ** 3 - 0.000197 * t ** 4 }
  if (year < 1941) { const t = year - 1920; return 21.2 + 0.84493 * t - 0.0761 * t ** 2 + 0.0020936 * t ** 3 }
  if (year < 1961) { const t = year - 1950; return 29.07 + 0.407 * t - t ** 2 / 233 + t ** 3 / 2547 }
  if (year < 1986) { const t = year - 1975; return 45.45 + 1.067 * t - t ** 2 / 260 - t ** 3 / 718 }
  if (year < 2005) { const t = year - 2000; return 63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5 }
  if (year < 2036) return 69.2 + 0.1 * (year - 2017) * 0.5 // the slow drift since 2017, which the older formula misses
  return -20 + 32 * u * u - 0.5628 * (2150 - year)
}
const fracYear = (jd: number) => 2000 + (jd - J2000) / 365.2425
/** How far off the ground track may be, as minutes of Earth's turning. */
export const spinDoubt = (jd: number) => { const n = fracYear(jd) - 2005; return n < 31 ? 0 : (0.36525 * n * Math.sqrt(((n * 0.058) / 3) * (1 + 2500 / n))) / 60 } // Huber's drift estimate
/** Ground axes that keep working beyond 2035, using ΔT instead of civil time. */
function ground(jd: number): (v: ArrayLike<number>) => Vec {
  if (fracYear(jd) < 2035.9) return groundFrame(jd)
  const ut = jd - deltaT(fracYear(jd)) / 86400 - J2000, t = ut / 36525, a = (280.46061837 + 360.98564736629 * ut + 0.000387933 * t * t - t ** 3 / 38710000) / DEG
  const P = precession(jd), c = Math.cos(a), s = Math.sin(a)
  return (v) => { const q = [0, 3, 6].map((r) => P[r] * v[0] + P[r + 1] * v[1] + P[r + 2] * v[2]); return [c * q[0] + s * q[1], -s * q[0] + c * q[1], q[2]] }
}
/** Moon and Sun as the light leaves them, from Earth's centre, km. */
function pair(eph: Ephemeris, jd: number): { m: Vec; s: Vec } {
  const e = eph.state('earth', jd, new Float64Array(6)), one = (b: 'moon' | 'sun'): Vec => { const { u, km } = lightTime(eph.state(b, jd, new Float64Array(6)), e); const w = [0, 1, 2].map((i) => u[i] + e[i + 3] / C), n = norm(w); return w.map((x) => (x / n) * km) as Vec }
  return { m: one('moon'), s: one('sun') }
}
export type SolarKind = 'total' | 'annular' | 'hybrid' | 'partial'
export type LunarKind = 'total' | 'partial' | 'penumbral'
export interface Eclipse { jd: number; type: 'solar' | 'lunar'; kind: SolarKind | LunarKind; /** closest approach of the shadow axis, Earth radii */ gamma: number; mag: number }

/** Where the shadow's axis meets the ground, or null when it misses. Works on the flattened Earth. */
export interface Spot { lat: number; lon: number; p: Vec; /** signed shadow radius at that point, km; negative inside the total shadow */ umbra: number; sunAlt: number }
export function shadowAt(eph: Ephemeris, jd: number): Spot | null {
  const { m, s } = pair(eph, jd), g = ground(jd), M = g(m), S = g(s), d = [M[0] - S[0], M[1] - S[1], M[2] - S[2]], D = norm(d), u = d.map((x) => x / D)
  const k = 1 / (1 - FLAT), q = [M[0], M[1], M[2] * k], w = [u[0], u[1], u[2] * k] // squash to a sphere
  const a = dot(w, w), b = dot(q, w), c = dot(q, q) - EARTH ** 2, h = b * b - a * c
  if (h < 0) return null
  const t = (-b - Math.sqrt(h)) / a, p = [M[0] + u[0] * t, M[1] + u[1] * t, M[2] + u[2] * t] as Vec
  const lat = Math.atan2(p[2], Math.hypot(p[0], p[1]) * (1 - FLAT) ** 2) * DEG, up = [Math.cos(lat / DEG) * Math.cos(Math.atan2(p[1], p[0])), Math.cos(lat / DEG) * Math.sin(Math.atan2(p[1], p[0])), Math.sin(lat / DEG)]
  return { lat, lon: Math.atan2(p[1], p[0]) * DEG, p: p.map((x) => x / EARTH) as Vec, umbra: (t * (SUN - MOON)) / D - MOON, sunAlt: Math.asin(-dot(up, u)) * DEG }
}
const axis = (eph: Ephemeris, jd: number) => { const { m, s } = pair(eph, jd), d = [m[0] - s[0], m[1] - s[1], m[2] - s[2]], D = norm(d), t = -dot(m, d) / D; return { off: [0, 1, 2].map((i) => m[i] + (d[i] / D) * t) as Vec, t, D } }

/** The eclipse, if any, at the new or full Moon near jd. */
export function eclipseNear(eph: Ephemeris, jd: number, type: 'solar' | 'lunar'): Eclipse | null {
  if (type === 'solar') {
    const [t] = golden((x) => norm(axis(eph, x).off), jd - 0.25, jd + 0.25, 1e-5), a = axis(eph, t), g = norm(a.off) / EARTH, pole = Math.sign(a.off[2])
    const pen = MOON + ((SUN + MOON) / a.D) * a.t, umb = MOON - ((SUN - MOON) / a.D) * a.t // radii in the plane through Earth's centre
    const edge = 0.9972 // the globe's average radius seen from the side
    if (g > edge + pen / EARTH) return null
    const at = shadowAt(eph, t)
    if (at) {
      let least = at.umbra, most = at.umbra
      for (let k = -40; k <= 40; k++) { const q = shadowAt(eph, t + k / 288); if (q) { least = Math.min(least, q.umbra); most = Math.max(most, q.umbra) } }
      for (const dir of [-1, 1]) { let a = 0, b = 0.16; for (let i = 0; i < 26; i++) { const c = (a + b) / 2; if (shadowAt(eph, t + dir * c)) a = c; else b = c } const q = shadowAt(eph, t + dir * a); if (q) most = Math.max(most, q.umbra) } // the very ends of the track, where the Moon is farthest
      const kind: SolarKind = most < 0 ? 'total' : least >= 0 ? 'annular' : 'hybrid', { m, s } = pair(eph, t)
      const near = norm(m) - EARTH * Math.sqrt(Math.max(0, 1 - g * g)), sun = norm(s)
      return { jd: t, type, kind, gamma: g * pole, mag: (MOON / near) / (SUN / sun) }
    }
    if (g < edge + Math.abs(umb) / EARTH) return { jd: t, type, kind: umb > 0 ? 'total' : 'annular', gamma: g * pole, mag: 1 }
    return { jd: t, type, kind: 'partial', gamma: g * pole, mag: (edge + pen / EARTH - g) / ((pen + umb) / EARTH) }
  }
  const off = (x: number) => { const { m, s } = pair(eph, x); return 180 - angle(m, s) }
  const [t] = golden(off, jd - 0.25, jd + 0.25, 1e-5), { m, s } = pair(eph, t), dm = norm(m), ds = norm(s)
  // Danjon's rule: Earth's air makes the shadow a little larger.
  const par = Math.asin(EARTH / dm) * DEG * 1.01 * 0.99834, ps = Math.asin(EARTH / ds) * DEG, rs = Math.asin(SUN / ds) * DEG, rm = Math.asin(MOON / dm) * DEG, U = par + ps - rs, Q = par + ps + rs, d = off(t)
  const mag = (U + rm - d) / (2 * rm), pen = (Q + rm - d) / (2 * rm)
  if (pen <= 0) return null
  return { jd: t, type, kind: mag >= 1 ? 'total' : mag > 0 ? 'partial' : 'penumbral', gamma: ((d / DEG) * dm) / EARTH, mag: mag > 0 ? mag : pen }
}
/** Every eclipse between two dates. `wait` lets a page stay responsive. */
export async function eclipses(eph: Ephemeris, from: number, to: number, wait?: (done: number) => Promise<void> | void): Promise<Eclipse[]> {
  const out: Eclipse[] = [], M = 29.530588861 / 2, k0 = Math.floor((from - 2451550.09766) / M) - 1
  for (let k = k0; ; k++) {
    const mean = 2451550.09766 + M * k
    if (mean > to + 1) break
    if (k % 60 === 0) await wait?.((mean - from) / (to - from))
    const T = (mean - J2000) / 36525, F = (160.7108 + 390.67050284 * (k / 2) - 0.0016118 * T * T) / DEG
    if (Math.abs(Math.sin(F)) > 0.42) continue // too far from the crossing point of the orbits
    const Ms = (2.5534 + 29.1053567 * (k / 2)) / DEG, Mm = (201.5643 + 385.81693528 * (k / 2) + 0.0107582 * T * T) / DEG
    const t = mean + 0.00015437 * T * T - 0.407 * Math.sin(Mm) + 0.172 * Math.sin(Ms) + 69 / 86400
    if (t < from - 1 || t > to + 1) continue
    await eph.ensure(t - 1, t + 1)
    const e = eclipseNear(eph, t, k % 2 ? 'lunar' : 'solar')
    if (e && e.jd >= from && e.jd <= to) out.push(e)
  }
  return out
}
export interface Local { max: number; cover: number; total: boolean; ring: boolean; alt: number; begin: number; end: number; /** minutes of totality or ring */ mins: number }
/** What one place sees of a solar eclipse; null when the Sun is down or untouched. Reliable until 2035. */
export function localSolar(eph: Ephemeris, e: Eclipse, p: { lat: number; lon: number }): Local | null {
  const look = (t: number) => { const f = horizonFrame(eph, t, p), s = seenFrom(eph, f, 'sun', t), m = seenFrom(eph, f, 'moon', t); return { d: angle(s.v, m.v), rs: Math.asin(SUN / s.km) * DEG, rm: Math.asin(MOON / m.km) * DEG, alt: Math.asin(s.v[2]) * DEG } }
  let best = Infinity, at = e.jd
  for (let k = -36; k <= 36; k++) { const t = e.jd + k / 288, q = look(t); if (q.d < best) { best = q.d; at = t } }
  const [t] = golden((x) => look(x).d, at - 1 / 200, at + 1 / 200, 1e-6), q = look(t)
  if (q.d >= q.rs + q.rm) return null
  const cross = (dir: number, lim: (x: ReturnType<typeof look>) => number) => { let a = 0, b = 0.14; for (let i = 0; i < 30; i++) { const c = (a + b) / 2, z = look(t + dir * c); if (z.d < lim(z)) a = c; else b = c } return t + dir * a }
  const begin = cross(-1, (z) => z.rs + z.rm), end = cross(1, (z) => z.rs + z.rm), inside = q.d < Math.abs(q.rm - q.rs)
  let when = t, view = q
  if (q.alt < -0.6) { // the Sun is down at the best moment; take the best part above the horizon
    let m = -1
    for (let i = 0; i <= 60; i++) { const x = begin + ((end - begin) * i) / 60, z = look(x); if (z.alt > -0.6 && z.rs + z.rm - z.d > m) { m = z.rs + z.rm - z.d; when = x; view = z } }
    if (m <= 0) return null
  }
  const full = inside && when === t, mins = full ? (cross(1, (z) => Math.abs(z.rm - z.rs)) - cross(-1, (z) => Math.abs(z.rm - z.rs))) * 1440 : 0
  return { max: when, cover: covered(view.rs, view.rm, view.d), total: full && q.rm > q.rs, ring: full && q.rm <= q.rs, alt: view.alt, begin, end, mins }
}
/** Share of the Sun's face hidden. */
export function covered(R: number, r: number, d: number): number {
  if (d >= R + r) return 0
  if (d <= Math.abs(R - r)) return r >= R ? 1 : (r / R) ** 2
  const a = Math.acos((d * d + R * R - r * r) / (2 * d * R)), b = Math.acos((d * d + r * r - R * R) / (2 * d * r))
  return (R * R * (a - Math.sin(2 * a) / 2) + r * r * (b - Math.sin(2 * b) / 2)) / (Math.PI * R * R)
}
export const eclipseYear = (jd: number) => jdToTdbDate(jd).getUTCFullYear()
/** Sun and Moon from Earth's centre, in axes that turn with the ground, Earth radii. */
export function bodies(eph: Ephemeris, jd: number): { s: Vec; m: Vec } { const { m, s } = pair(eph, jd), g = ground(jd), k = (v: Vec) => g(v).map((x) => x / EARTH) as Vec; return { s: k(s), m: k(m) } }
/** The Moon's track through Earth's shadow, in Moon radii: right is west as seen from the north, up is north. */
export function lunarPath(eph: Ephemeris, t0: number): { U: number; P: number; at: (jd: number) => [number, number] } {
  const { m, s } = pair(eph, t0), dm = norm(m), ds = norm(s), par = Math.asin(EARTH / dm) * 1.01 * 0.99834, ps = Math.asin(EARTH / ds), rs = Math.asin(SUN / ds), rm = Math.asin(MOON / dm)
  return { U: (par + ps - rs) / rm, P: (par + ps + rs) / rm, at: (jd) => { const q = pair(eph, jd), c = q.s.map((x) => -x / norm(q.s)), n = norm([-c[1], c[0], 0]), e = [-c[1] / n, c[0] / n, 0], up = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]], w = q.m.map((x) => x / norm(q.m)); return [-dot(w, e) / rm, dot(w, up) / rm] } }
}
