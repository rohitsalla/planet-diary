// A planet crossing its star: the dip in light, and when the next one happens.

/** Share of the star's light still seen when a planet of radius k sits z star-radii from the centre. */
export function light(z: number, k: number, u1 = 0.4, u2 = 0.26, n = 60): number {
  if (z >= 1 + k) return 1
  const glow = (r: number) => { const m = 1 - Math.sqrt(Math.max(0, 1 - r * r)); return 1 - u1 * m - u2 * m * m }
  let hidden = 0
  if (k > z) { // rings wholly behind the planet, summed exactly
    const F = (m: number) => m * m - u1 * (m * m - (2 / 3) * m ** 3) - u2 * (m * m - (4 / 3) * m ** 3 + m ** 4 / 2)
    hidden = F(1) - F(Math.sqrt(Math.max(0, 1 - Math.min(1, k - z) ** 2)))
  }
  const lo = Math.min(1, Math.abs(z - k)), hi = Math.min(1, z + k)
  for (let i = 0; i < n && z > 0; i++) {
    const t = ((i + 0.5) / n) * Math.PI, r = lo + ((hi - lo) * (1 - Math.cos(t))) / 2 // finer near both edges
    const f = Math.acos(Math.min(1, Math.max(-1, (r * r + z * z - k * k) / (2 * r * z)))) / Math.PI
    hidden += f * glow(r) * 2 * r * ((hi - lo) / 2) * Math.sin(t) * (Math.PI / n)
  }
  return 1 - hidden / (1 - u1 / 3 - u2 / 6)
}
/** Rough limb darkening in visible light: cooler stars are darker at the edge. */
export const limb = (teff: number): [number, number] => {
  const t = Math.min(1, Math.max(0, (teff - 3500) / 3500))
  return [0.62 - 0.32 * t, 0.12 + 0.2 * t]
}
/** Sky position of the planet in star radii, x along the orbit and y across it, at a phase in turns from mid-transit. */
export const path = (phase: number, a: number, b: number) => {
  const p = 2 * Math.PI * phase, ci = b / a
  return { x: a * Math.sin(p), y: -a * Math.cos(p) * ci, z: a * Math.cos(p) * Math.sqrt(1 - ci * ci) }
}
/** Hours from first to last touch, for a circular orbit. */
export function hours(period: number, k: number, a: number, b: number): number {
  const s = Math.sqrt(Math.max(0, (1 + k) ** 2 - b * b)) / a / Math.sqrt(1 - (b / a) ** 2)
  return ((period * 24) / Math.PI) * Math.asin(Math.min(1, s))
}
/** First mid-transit after jd, and its one-sigma uncertainty in days. */
export function next(t0: number, e0: number | null, period: number, eP: number | null, jd: number) {
  const n = Math.ceil((jd - t0) / period)
  return { jd: t0 + n * period, n, sigma: e0 === null || eP === null ? null : Math.hypot(e0, n * eP) }
}
