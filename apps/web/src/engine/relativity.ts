// Special relativity for a ship. Units: light-years and years, so light moves at 1.
import type { Vec } from './sky'

/** 9.80665 m/s² in light-years per year². */
export const G = (9.80665 * (365.25 * 86400) ** 2) / 9.4607304725808e15
export const gamma = (b: number) => 1 / Math.sqrt(1 - b * b)

/** Where a star appears, and how much its light is blue-shifted, from a ship moving along `dir` (unit) at speed b. */
export function fromShip(u: ArrayLike<number>, dir: ArrayLike<number>, b: number): { u: Vec; shift: number } {
  const c = u[0] * dir[0] + u[1] * dir[1] + u[2] * dir[2], g = gamma(b), k = 1 + b * c
  // Split into parts along and across the motion; only the part across is squeezed.
  const along = (c + b) / k - c / (g * k)
  return { u: [0, 1, 2].map((i) => u[i] / (g * k) + dir[i] * along) as Vec, shift: g * k }
}
export interface Trip { ship: number; earth: number; peak: number }
/** Speed up for half the way at `a` g, then slow down for the other half. */
export function burn(ly: number, a = 1): Trip {
  const k = a * G, x = 1 + (k * ly) / 2, ship = (2 / k) * Math.acosh(x)
  return { ship, earth: (2 / k) * Math.sqrt(x * x - 1), peak: Math.tanh((k * ship) / 2) }
}
export const coast = (ly: number, b: number): Trip => ({ ship: ly / b / gamma(b), earth: ly / b, peak: b })
/** Position, speed and home time after `t` ship years of such a burn. */
export function during(ly: number, a: number, t: number): { ly: number; b: number; earth: number } {
  const k = a * G, all = burn(ly, a), half = all.ship / 2, s = t <= half ? t : all.ship - t
  const x = (Math.cosh(k * s) - 1) / k, e = Math.sinh(k * s) / k
  return { ly: t <= half ? x : ly - x, b: Math.tanh(k * s), earth: t <= half ? e : all.earth - e }
}
