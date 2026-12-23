// A black hole that does not spin (Schwarzschild). Lengths are in units of its radius.

export const KM_PER_SUN = 2.95325008 // horizon radius of one solar mass, km
/** How fast a hovering clock runs compared with one far away. */
export const hover = (r: number) => Math.sqrt(1 - 1 / r)
/** The same for a clock in a circular orbit; no such orbit exists inside 1.5. */
export const orbit = (r: number) => Math.sqrt(1 - 1.5 / r)
export const PHOTON = 1.5, STABLE = 3, GRAZE = (3 * Math.sqrt(3)) / 2

/**
 * Follow a light ray in the plane: x'' = -1.5 h² x / r⁵, which traces the exact
 * Schwarzschild paths. The black hole picture runs this same step on the graphics card.
 * Returns the total turn in radians, or null when the ray falls in.
 */
export function bend(b: number, step = 0.05, far = 1000 + 500 * b): number | null {
  let x = -far, y = b, vx = 1, vy = 0
  const h2 = b * b
  let turned = 0
  let a = pull(x, y, h2)
  for (let i = 0; i < 1e6; i++) {
    const r = Math.hypot(x, y)
    if (r < 1) return null
    if (r > far * 1.01 && x * vx + y * vy > 0) return turned
    const d = step * r
    x += vx * d + 0.5 * a[0] * d * d; y += vy * d + 0.5 * a[1] * d * d
    const n = pull(x, y, h2)
    const wx = vx + 0.5 * (a[0] + n[0]) * d, wy = vy + 0.5 * (a[1] + n[1]) * d
    turned += Math.atan2(vy * wx - vx * wy, vx * wx + vy * wy)
    vx = wx; vy = wy
    a = n
  }
  return null
}
const pull = (x: number, y: number, h2: number) => { const k = (-1.5 * h2) / Math.hypot(x, y) ** 5; return [k * x, k * y] }
/** Tidal stretch between head and feet, in g, for a 1.8 m person hovering at r around a hole of `suns` masses. */
export const stretch = (r: number, suns: number) => ((299792.458 ** 2 / (KM_PER_SUN * suns) ** 2 / r ** 3) * 1.8e-3 * 1000) / 9.80665
