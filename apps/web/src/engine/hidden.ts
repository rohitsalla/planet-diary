// Finding an unseen planet from the way it tugs on Uranus.
import type { Body, Ephemeris } from './ephemeris'
import { AU, DEG, toEcliptic } from './sky'

const K = 86400 ** 2 / AU ** 3
const GJ = 1.26712764e8 * K, GSAT = 3.7940584841e7 * K
export const G_NEPTUNE = 6.83652710058e6 * K
/** Sun, the inner planets (treated as part of it) and Uranus itself. */
const MU = (1.32712440041e11 + 2.2031868551e4 + 3.24858592e5 + 4.0350323562e5 + 4.2828375816e4 + 5.7945564e6) * K
export const H = 20 // integration step, days

export interface Mystery {
  jd0: number; jd1: number; n: number
  u: Float64Array // Uranus on half steps
  leftover: Float64Array // what the known planets cannot explain, AU, on whole steps
  basis: Float64Array[] // changes that a slightly different starting orbit could make
  power: number
}
export interface Fit { mass: number; unexplained: number }

type Force = (i: number, r: Float64Array, y: Float64Array, a: Float64Array) => void
/** Fourth-order Runge-Kutta on a grid with midpoints supplied. */
function integrate(n: number, y0: number[], force: Force, u: Float64Array): Float64Array {
  const out = new Float64Array(3 * (n + 1)), y = Float64Array.from(y0), t = new Float64Array(6)
  const k = [0, 1, 2, 3].map(() => new Float64Array(6)), a = new Float64Array(3)
  out.set(y.subarray(0, 3))
  const f = (i: number, s: Float64Array, d: Float64Array) => { force(i, u, s, a); d[0] = s[3]; d[1] = s[4]; d[2] = s[5]; d[3] = a[0]; d[4] = a[1]; d[5] = a[2] }
  for (let i = 0; i < n; i++) {
    f(2 * i, y, k[0])
    for (let j = 0; j < 6; j++) t[j] = y[j] + (H / 2) * k[0][j]
    f(2 * i + 1, t, k[1])
    for (let j = 0; j < 6; j++) t[j] = y[j] + (H / 2) * k[1][j]
    f(2 * i + 1, t, k[2])
    for (let j = 0; j < 6; j++) t[j] = y[j] + H * k[2][j]
    f(2 * i + 2, t, k[3])
    for (let j = 0; j < 6; j++) y[j] += (H / 6) * (k[0][j] + 2 * k[1][j] + 2 * k[2][j] + k[3][j])
    out.set(y.subarray(0, 3), 3 * (i + 1))
  }
  return out
}
const dotN = (a: Float64Array, b: Float64Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }

/** Compare Uranus's real path with one that only the known planets shape. */
export function openCase(eph: Ephemeris, jd0: number, years: number): Mystery {
  const n = Math.floor((years * 365.25) / H), s = new Float64Array(6)
  const path = (b: Body) => { const o = new Float64Array(3 * (2 * n + 1)); for (let i = 0; i <= 2 * n; i++) { eph.state(b, jd0 + (i * H) / 2, s); o.set(toEcliptic(s).map((x) => x / AU), 3 * i) } return o }
  const u = path('uranus'), J = path('jupiter'), S = path('saturn')
  eph.state('uranus', jd0, s)
  const v0 = toEcliptic(s.subarray(3)).map((x) => x / AU)
  const third = (g: number, p: Float64Array, i: number, y: Float64Array, a: Float64Array) => {
    const px = p[3 * i], py = p[3 * i + 1], pz = p[3 * i + 2], dx = px - y[0], dy = py - y[1], dz = pz - y[2]
    const d = g / Math.hypot(dx, dy, dz) ** 3, q = g / Math.hypot(px, py, pz) ** 3
    a[0] += d * dx - q * px; a[1] += d * dy - q * py; a[2] += d * dz - q * pz
  }
  const model = integrate(n, [u[0], u[1], u[2], ...v0], (i, _u, y, a) => {
    const r = -MU / Math.hypot(y[0], y[1], y[2]) ** 3
    a[0] = r * y[0]; a[1] = r * y[1]; a[2] = r * y[2]
    third(GJ, J, i, y, a); third(GSAT, S, i, y, a)
  }, u)
  const leftover = new Float64Array(model.length)
  for (let i = 0; i <= n; i++) for (let k = 0; k < 3; k++) leftover[3 * i + k] = u[6 * i + k] - model[3 * i + k]
  const basis: Float64Array[] = []
  for (let c = 0; c < 6; c++) {
    const y0 = [0, 0, 0, 0, 0, 0]
    y0[c] = c < 3 ? 1 : 100
    const q = integrate(n, y0, tidal(() => {}), u)
    for (let pass = 0; pass < 2; pass++) for (const b of basis) { const d = dotN(q, b); for (let i = 0; i < q.length; i++) q[i] -= d * b[i] }
    const l = Math.sqrt(dotN(q, q))
    basis.push(q.map((x) => x / l))
  }
  project(leftover, basis)
  return { jd0, jd1: jd0 + n * H, n, u, leftover, basis, power: dotN(leftover, leftover) }
}
/** Small displacements from the real path, pulled by an extra force. */
const tidal = (extra: (i: number, u: Float64Array, a: Float64Array) => void): Force => (i, u, y, a) => {
  const x = u[3 * i], q = u[3 * i + 1], z = u[3 * i + 2], r2 = x * x + q * q + z * z, r3 = r2 * Math.sqrt(r2)
  const k = (3 * MU * (x * y[0] + q * y[1] + z * y[2])) / (r3 * r2), m = MU / r3
  a[0] = k * x - m * y[0]; a[1] = k * q - m * y[1]; a[2] = k * z - m * y[2]
  extra(i, u, a)
}
const project = (v: Float64Array, basis: Float64Array[]) => { for (const b of basis) { const d = dotN(v, b); for (let i = 0; i < v.length; i++) v[i] -= d * b[i] } }

/** Put a planet on a circular orbit of radius `a`, at longitude `lon` mid-window, and see how much it explains. */
export function tryPlanet(m: Mystery, lon: number, a: number): Fit {
  const w = Math.sqrt(MU / a ** 3), L = lon / DEG
  const r = integrate(m.n, [0, 0, 0, 0, 0, 0], tidal((i, u, acc) => {
    const p = L + w * (i - m.n) * (H / 2), px = a * Math.cos(p), py = a * Math.sin(p)
    const dx = px - u[3 * i], dy = py - u[3 * i + 1], dz = -u[3 * i + 2], d = 1 / Math.hypot(dx, dy, dz) ** 3, q = 1 / a ** 3
    acc[0] += d * dx - q * px; acc[1] += d * dy - q * py; acc[2] += d * dz
  }), m.u)
  project(r, m.basis)
  const rr = dotN(r, r), g = dotN(r, m.leftover) / rr
  return { mass: g / G_NEPTUNE, unexplained: g > 0 ? Math.sqrt(Math.max(0, m.power - g * g * rr) / m.power) : 1 }
}
