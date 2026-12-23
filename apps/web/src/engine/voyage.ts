// Getting from one planet to another: Lambert's problem on real planet positions.
import type { Body, Ephemeris } from './ephemeris'
import { cross, dot, norm, type Vec } from './sky'

export const GM_SUN = 132712440041.93938 // km³/s²
const C2 = (z: number) => (z > 1e-6 ? (1 - Math.cos(Math.sqrt(z))) / z : z < -1e-6 ? (Math.cosh(Math.sqrt(-z)) - 1) / -z : 0.5 - z / 24)
const C3 = (z: number) => { if (z > 1e-6) { const s = Math.sqrt(z); return (s - Math.sin(s)) / s ** 3 } if (z < -1e-6) { const s = Math.sqrt(-z); return (Math.sinh(s) - s) / s ** 3 } return 1 / 6 - z / 120 }
/** Starting and ending velocity (km/s) of the coasting path from r1 to r2 (km) in `secs`, going the planets' way round. */
export function lambert(r1: Vec, r2: Vec, secs: number, mu = GM_SUN): { v1: Vec; v2: Vec } | null {
  const a = norm(r1), b = norm(r2), n = cross(r1, r2); let th = Math.acos(Math.max(-1, Math.min(1, dot(r1, r2) / (a * b))))
  if (n[2] < 0) th = 2 * Math.PI - th
  const A = Math.sin(th) * Math.sqrt((a * b) / (1 - Math.cos(th)))
  if (!A || !isFinite(A)) return null
  const y = (z: number) => a + b + (A * (z * C3(z) - 1)) / Math.sqrt(C2(z))
  const T = (z: number) => { const q = y(z); return q < 0 ? -1 : ((q / C2(z)) ** 1.5 * C3(z) + A * Math.sqrt(q)) / Math.sqrt(mu) }
  let lo = -40, hi = 4 * Math.PI ** 2 - 1e-6
  for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; if (T(m) < secs) lo = m; else hi = m }
  const z = (lo + hi) / 2, q = y(z)
  if (q < 0 || Math.abs(T(z) / secs - 1) > 1e-4) return null
  const f = 1 - q / a, g = A * Math.sqrt(q / mu), gd = 1 - q / b
  return { v1: [0, 1, 2].map((i) => (r2[i] - f * r1[i]) / g) as Vec, v2: [0, 1, 2].map((i) => (gd * r2[i] - r1[i]) / g) as Vec }
}
/** Coast along an orbit about the Sun; universal variables, any shape. */
export function coastOrbit(r0: Vec, v0: Vec, secs: number, mu = GM_SUN): { r: Vec; v: Vec } {
  const r = norm(r0), vr = dot(r0, v0) / r, al = 2 / r - dot(v0, v0) / mu, k = Math.sqrt(mu); let x = k * Math.abs(al) * secs
  if (al < 1e-14) x = (Math.sign(secs) * k * Math.abs(secs)) / r
  for (let i = 0; i < 60; i++) {
    const z = al * x * x, F = ((r * vr) / k) * x * x * C2(z) + (1 - al * r) * x ** 3 * C3(z) + r * x - k * secs, D = ((r * vr) / k) * x * (1 - z * C3(z)) + (1 - al * r) * x * x * C2(z) + r, d = F / D
    x -= d; if (Math.abs(d) < 1e-7) break
  }
  const z = al * x * x, f = 1 - (x * x * C2(z)) / r, g = secs - (x ** 3 * C3(z)) / k, R = [0, 1, 2].map((i) => f * r0[i] + g * v0[i]) as Vec, q = norm(R), fd = (k / (q * r)) * x * (z * C3(z) - 1), gd = 1 - (x * x * C2(z)) / q
  return { r: R, v: [0, 1, 2].map((i) => fd * r0[i] + gd * v0[i]) as Vec }
}
export interface Planet { gm: number; r: number; park: number }
export const PORT: Partial<Record<Body, Planet>> = { mercury: { gm: 22032, r: 2440, park: 300 }, venus: { gm: 324859, r: 6052, park: 300 }, earth: { gm: 398600, r: 6378, park: 300 }, mars: { gm: 42828, r: 3390, park: 300 }, jupiter: { gm: 126686534, r: 71492, park: 4000 }, saturn: { gm: 37931187, r: 60268, park: 4000 }, uranus: { gm: 5793939, r: 25559, park: 4000 }, neptune: { gm: 6836529, r: 24764, park: 4000 } }
/** Speed change between a low circular orbit and a path leaving or arriving at `vinf` km/s. */
export const burnFor = (p: Planet, vinf: number) => { const r = p.r + p.park; return Math.sqrt(vinf ** 2 + (2 * p.gm) / r) - Math.sqrt(p.gm / r) }
export interface Trip { go: number; days: number; out: number; back: number; total: number; vinf: number; v1: Vec; r1: Vec }
const at = (eph: Ephemeris, b: Body, jd: number): [Vec, Vec] => { const s = eph.state(b, jd, new Float64Array(6)); return [[s[0], s[1], s[2]], [s[3] / 86400, s[4] / 86400, s[5] / 86400]] }
export function trip(eph: Ephemeris, from: Body, to: Body, go: number, days: number): Trip | null {
  const [r1, u1] = at(eph, from, go), [r2, u2] = at(eph, to, go + days), l = lambert(r1, r2, days * 86400)
  if (!l) return null
  const vinf = norm([0, 1, 2].map((i) => l.v1[i] - u1[i])), out = burnFor(PORT[from]!, vinf), back = burnFor(PORT[to]!, norm([0, 1, 2].map((i) => l.v2[i] - u2[i])))
  return { go, days, out, back, total: out + back, vinf, v1: l.v1, r1 }
}
/** Shortest sensible and longest sensible flight, days, around the half-ellipse time. */
export function flightRange(a: number, b: number): [number, number] { const h = 365.25 * 0.5 * ((a + b) / 2) ** 1.5; return [h * 0.4, h * 1.55] }
/** How much of a rocket must be fuel for this speed change, at a given exhaust speed (km/s). */
export const fuelShare = (dv: number, exhaust: number) => 1 - Math.exp(-dv / exhaust)
