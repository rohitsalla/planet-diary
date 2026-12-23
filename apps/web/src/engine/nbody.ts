// A small gravity simulator for "what if" experiments. Never used for real dates.
import type { Body, Ephemeris } from './ephemeris'
import { AU, toEcliptic } from './sky'

const D = 86400
const K = D ** 2 / AU ** 3
/** Gravitational parameters (km^3/s^2) of each planet system, DE440. */
const GM: Partial<Record<Body, number>> = {
  sun: 1.32712440041e11, mercury: 2.2031868551e4, venus: 3.24858592e5, earth: 4.0350323562e5, mars: 4.2828375816e4,
  jupiter: 1.26712764e8, saturn: 3.7940584841e7, uranus: 5.7945564e6, neptune: 6.83652710058e6,
}
export const CAST: Body[] = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
export interface World { names: string[]; gm: number[]; x: Float64Array; v: Float64Array; days: number; g: number; hit: string | null; r: number[] }

/** Today's Solar System in AU and days, along ecliptic axes, balanced about its centre of mass. */
export function worldAt(eph: Ephemeris, jd: number): World {
  const n = CAST.length, w: World = { names: [...CAST], gm: CAST.map((b) => GM[b]! * K), x: new Float64Array(3 * n), v: new Float64Array(3 * n), days: 0, g: 1, hit: null, r: CAST.map((b) => (b === 'sun' ? 695700 / AU : 5e4 / AU)) }
  const s = new Float64Array(6)
  CAST.forEach((b, i) => {
    if (b === 'earth') eph.emb(jd, s)
    else eph.state(b, jd, s)
    w.x.set(toEcliptic(s).map((q) => q / AU), 3 * i)
    w.v.set(toEcliptic(s.subarray(3)).map((q) => q / AU), 3 * i)
  })
  recentre(w)
  return w
}
export function recentre(w: World) {
  const M = w.gm.reduce((a, b) => a + b, 0)
  for (const q of [w.x, w.v]) for (let k = 0; k < 3; k++) {
    let c = 0
    w.gm.forEach((m, i) => { c += m * q[3 * i + k] })
    for (let i = 0; i < w.gm.length; i++) q[3 * i + k] -= c / M
  }
}
export function addBody(w: World, name: string, gm: number, x: number[], v: number[], r = 5e4 / AU) {
  w.names.push(name); w.gm.push(gm); w.r.push(r)
  w.x = Float64Array.from([...w.x, ...x]); w.v = Float64Array.from([...w.v, ...v])
}
const acc = (w: World, a: Float64Array) => {
  const { x, gm, g } = w, n = gm.length
  a.fill(0)
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dx = x[3 * j] - x[3 * i], dy = x[3 * j + 1] - x[3 * i + 1], dz = x[3 * j + 2] - x[3 * i + 2]
    const r2 = dx * dx + dy * dy + dz * dz, f = g / (r2 * Math.sqrt(r2)), p = f * gm[j], q = f * gm[i]
    a[3 * i] += p * dx; a[3 * i + 1] += p * dy; a[3 * i + 2] += p * dz
    a[3 * j] -= q * dx; a[3 * j + 1] -= q * dy; a[3 * j + 2] -= q * dz
  }
}
const W1 = 1 / (2 - Math.cbrt(2)), W0 = -Math.cbrt(2) * W1
const C = [W1 / 2, (W0 + W1) / 2, (W0 + W1) / 2, W1 / 2], E = [W1, W0, W1]
/** Advance with a fourth-order symplectic scheme, shortening steps when bodies come close. */
export function advance(w: World, days: number) {
  let left = days
  const a = new Float64Array(w.x.length)
  while (left > 1e-9 && !w.hit) {
    let h = Math.min(1, left)
    for (let i = 0; i < w.gm.length; i++) for (let j = i + 1; j < w.gm.length; j++) {
      const d = Math.hypot(w.x[3 * i] - w.x[3 * j], w.x[3 * i + 1] - w.x[3 * j + 1], w.x[3 * i + 2] - w.x[3 * j + 2])
      if (d < w.r[i] + w.r[j]) { w.hit = `${w.names[i]}|${w.names[j]}`; return }
      h = Math.min(h, Math.max(0.002, 0.045 * Math.sqrt(d ** 3 / (w.g * (w.gm[i] + w.gm[j])))))
    }
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < w.x.length; i++) w.x[i] += C[k] * h * w.v[i]
      if (k < 3) { acc(w, a); for (let i = 0; i < w.v.length; i++) w.v[i] += E[k] * h * a[i] }
    }
    w.days += h
    left -= h
  }
}
export function energy(w: World): number {
  let e = 0
  for (let i = 0; i < w.gm.length; i++) {
    e += 0.5 * w.gm[i] * (w.v[3 * i] ** 2 + w.v[3 * i + 1] ** 2 + w.v[3 * i + 2] ** 2)
    for (let j = i + 1; j < w.gm.length; j++) e -= (w.g * w.gm[i] * w.gm[j]) / Math.hypot(w.x[3 * i] - w.x[3 * j], w.x[3 * i + 1] - w.x[3 * j + 1], w.x[3 * i + 2] - w.x[3 * j + 2])
  }
  return e
}
/** Orbit about the Sun from one instant: size (AU), shape, and year length (days), or null if escaping. */
export function orbitOf(w: World, i: number): { a: number; e: number; year: number } | null {
  const r = [0, 1, 2].map((k) => w.x[3 * i + k] - w.x[k]), v = [0, 1, 2].map((k) => w.v[3 * i + k] - w.v[k])
  const mu = w.g * (w.gm[0] + w.gm[i]), R = Math.hypot(...r), a = 1 / (2 / R - (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) / mu)
  if (!(a > 0)) return null
  const h2 = (r[1] * v[2] - r[2] * v[1]) ** 2 + (r[2] * v[0] - r[0] * v[2]) ** 2 + (r[0] * v[1] - r[1] * v[0]) ** 2
  return { a, e: Math.sqrt(Math.max(0, 1 - h2 / (mu * a))), year: 2 * Math.PI * Math.sqrt(a ** 3 / mu) }
}
