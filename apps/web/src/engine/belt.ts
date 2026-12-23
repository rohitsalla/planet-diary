// Real asteroid orbits, packed as six 16-bit numbers each, followed as fixed ellipses.
export const BELT_EPOCH = 2461200.5
export interface Belt { n: number; a: Float32Array; e: Float32Array; i: Float32Array; om: Float32Array; w: Float32Array; m: Float32Array }
export function decodeBelt(b: Uint8Array): Belt {
  const n = b.byteLength / 12, u = new Uint16Array(b.slice().buffer), T = (2 * Math.PI) / 65536
  const col = (c: number, f: (v: number) => number) => Float32Array.from({ length: n }, (_, k) => f(u[c * n + k]))
  return { n, a: col(0, (v) => 0.5 + v / 1e4), e: col(1, (v) => v / 65535), i: col(2, (v) => (v * Math.PI) / 65535), om: col(3, (v) => v * T), w: col(4, (v) => v * T), m: col(5, (v) => v * T) }
}
/** Position in AU, J2000 ecliptic. The graphics card does the same sum for every point. */
export function asteroidAt(b: Belt, k: number, jd: number): [number, number, number] {
  const a = b.a[k], e = b.e[k], n = 0.01720209895 / a ** 1.5
  const M = (b.m[k] + n * (jd - BELT_EPOCH)) % (2 * Math.PI)
  let E = M + e * Math.sin(M)
  for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E))
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E)
  const [cw, sw, co, so, ci, si] = [Math.cos(b.w[k]), Math.sin(b.w[k]), Math.cos(b.om[k]), Math.sin(b.om[k]), Math.cos(b.i[k]), Math.sin(b.i[k])]
  const p = x * cw - y * sw, q = x * sw + y * cw
  return [co * p - so * ci * q, so * p + co * ci * q, si * q]
}
