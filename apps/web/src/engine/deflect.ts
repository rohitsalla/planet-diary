// An invented asteroid on a collision course, and what a push does to it.
import { coastOrbit } from './voyage'
import { cross, dot, norm, type Vec } from './sky'

const DAY = 86400, R_EARTH = 6378, V_ESC = 11.18
export interface Rock { /** where and how fast at the moment of impact: Sun-centred ecliptic km, km/s */ r: Vec; v: Vec; earthV: Vec; /** speed on approach, far from Earth */ vinf: number }
/** A plausible Earth-crosser that meets Earth at `r`, moving `along` times Earth's speed, tilted and heading outward a little. */
export function rock(r: Vec, earthV: Vec, along = 1.12, out = 7, tilt = 5): Rock {
  const s = norm(earthV), t = earthV.map((x) => x / s), n = r.map((x) => x / norm(r)), v = [0, 1, 2].map((i) => t[i] * s * along + n[i] * out + (i === 2 ? tilt : 0)) as Vec
  return { r, v, earthV, vinf: norm([0, 1, 2].map((i) => v[i] - earthV[i])) }
}
/** Earth's pull widens the target: any path aimed closer than this hits. km */
export const catchRadius = (vinf: number) => R_EARTH * Math.sqrt(1 + (V_ESC / vinf) ** 2)
export const mass = (metres: number, density = 2400) => (Math.PI / 6) * metres ** 3 * density
/** Push from hitting it, m/s. DART gave Dimorphos 3.6 times the push of the spacecraft alone. */
export const kick = (metres: number, craftKg: number, kms: number, crafts = 1, beta = 3.6) => (beta * craftKg * kms * 1000 * crafts) / mass(metres)
/** Energy if it lands, megatons of TNT. */
export const megatons = (metres: number, vinf: number) => (0.5 * mass(metres) * (vinf ** 2 + V_ESC ** 2) * 1e6) / 4.184e15
/** State `years` before impact. */
export const before = (k: Rock, years: number) => coastOrbit(k.r, k.v, -years * 365.25 * DAY)
/** Where it would cross the target plane at Earth, km from the centre, after a change `dv` (m/s) made `years` earlier. */
export function miss(k: Rock, years: number, dv: ArrayLike<number>): { off: Vec; b: number } {
  const s = before(k, years), a = coastOrbit(s.r, [0, 1, 2].map((i) => s.v[i] + dv[i] / 1000) as Vec, years * 365.25 * DAY), d = [0, 1, 2].map((i) => a.r[i] - k.r[i]), u = [0, 1, 2].map((i) => (k.v[i] - k.earthV[i]) / k.vinf), t = dot(d, u)
  const off = [0, 1, 2].map((i) => d[i] - t * u[i]) as Vec; return { off, b: norm(off) }
}
/** Two axes across the target plane. */
export function plane(k: Rock): [Vec, Vec, Vec] { const u = [0, 1, 2].map((i) => (k.v[i] - k.earthV[i]) / k.vinf) as Vec, a = cross(u, [0, 0, 1]), n = norm(a), e = a.map((x) => x / n) as Vec; return [e, cross(u, e), u] }
/** Many possible paths that all fit the observations; tracking for longer narrows them. */
export function swarm(k: Rock, years: number, push: Vec, nights: number, n: number, seed = 7): { x: number; y: number; hit: boolean }[] {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.2831853 * rnd())
  const [e1, e2] = plane(k), out = [], err = 0.09 * (nights / 10) ** -1.5, R = catchRadius(k.vinf)
  // The response is so nearly linear that three trial kicks describe it.
  const J = [0, 1, 2].map((i) => { const d = [0, 0, 0]; d[i] = 0.01; const { off } = miss(k, years, d); return [dot(off, e1) / 0.01, dot(off, e2) / 0.01] }), true0 = [g(), g(), g()].map((x) => x * err * 0.25)
  for (let q = 0; q < n; q++) { const d = [0, 1, 2].map((i) => push[i] + true0[i] + g() * err), x = d[0] * J[0][0] + d[1] * J[1][0] + d[2] * J[2][0], y = d[0] * J[0][1] + d[1] * J[1][1] + d[2] * J[2][1]; out.push({ x, y, hit: Math.hypot(x, y) < R }) }
  return out
}
