// Where everything is at one instant, in J2000 ecliptic axes, km and km/day.
import { ALL, ORBITING } from '../bodies'
import type { Body, Ephemeris } from '../engine/ephemeris'
import { AU, lightTime, toEcliptic, type Vec } from '../engine/sky'

export interface Snapshot { jd: number; state: Record<Body, number[]>; travelling: number }

const buf = new Float64Array(6)
export function snapshot(eph: Ephemeris, jd: number): Snapshot {
  const state = {} as Record<Body, number[]>
  for (const b of ALL) {
    eph.state(b, jd, buf)
    state[b] = [...toEcliptic(buf), ...toEcliptic(buf.subarray(3))]
  }
  return { jd, state, travelling: 0 }
}
/** Direction and distance (km) of a body from an observer, along ecliptic axes. */
export const lookAt = (s: Snapshot, target: Body, observer: Body): { u: Vec; km: number } => lightTime(s.state[target], s.state[observer])

const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)

/**
 * The picture shown while jumping between two dates. The planets really would
 * lap the Sun hundreds of times, so this swings them round a few times instead.
 * Both ends are exact; everything between is illustrative and labelled so.
 */
export function between(a: Snapshot, b: Snapshot, x: number): Snapshot {
  const e = ease(x)
  const state = {} as Record<Body, number[]>
  const days = b.jd - a.jd
  for (const p of ORBITING) {
    const A = a.state[p], B = b.state[p]
    const ra = Math.hypot(A[0], A[1]), rb = Math.hypot(B[0], B[1])
    const ta = Math.atan2(A[1], A[0])
    let d = Math.atan2(B[1], B[0]) - ta
    d -= 2 * Math.PI * Math.round(d / (2 * Math.PI))
    const period = 365.25 * (((ra + rb) / 2) / AU) ** 1.5
    const laps = Math.round((days / period) - d / (2 * Math.PI))
    const shown = Math.sign(laps) * Math.min(Math.abs(laps), Math.ceil(1.6 * Math.abs(laps) ** 0.22))
    const t = ta + (d + 2 * Math.PI * shown) * e
    const r = ra * (rb / ra) ** e
    state[p] = [r * Math.cos(t), r * Math.sin(t), A[2] + (B[2] - A[2]) * e, 0, 0, 0]
  }
  state.sun = [0, 0, 0, 0, 0, 0]
  const g = [0, 1, 2].map((i) => {
    const m = (s: Snapshot) => s.state.moon[i] - s.state.earth[i]
    return m(a) * (1 - e) + m(b) * e
  })
  const k = 384400 / Math.max(1, Math.hypot(...g))
  state.moon = [...g.map((v, i) => state.earth[i] + v * k), 0, 0, 0]
  return { jd: a.jd + days * e, state, travelling: Math.sin(Math.PI * x) }
}
