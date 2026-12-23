// The Milky Way and Andromeda as two spread-out masses. kpc, billions of years, and kpc per billion years (1 km/s = 1.0227).
const G = 4.30091e-6 * 1.0227 ** 2, KMS = 1.0227
export interface Gal { x: number[]; v: number[]; halo: number; disc: number; a: number }
export interface Pairing { g: [Gal, Gal]; t: number; close: { t: number; d: number }[]; merged: number | null; d: number; falling: boolean }
export const START = { distance: 770, inward: 110, halo: [1.05e12, 1.45e12] as [number, number], disc: [7e10, 1.1e11] as [number, number] }
/** `side` is Andromeda's sideways speed in km/s, the least certain number of all. */
export function begin(side: number, weight = 1, inward = START.inward): Pairing {
  const h = START.halo.map((m) => m * weight), M = h[0] + h[1], f = [-h[1] / M, h[0] / M]
  const g = f.map((k, i): Gal => ({ x: [START.distance * k, 0, 0], v: [-inward * KMS * k, side * KMS * k, 0], halo: h[i], disc: START.disc[i], a: i ? 38 : 32 }))
  return { g: g as [Gal, Gal], t: 0, close: [], merged: null, d: START.distance, falling: true }
}
const inside = (g: Gal, r: number, more = 0) => (g.halo * r * r) / (r + g.a + more) ** 2 + (g.disc * r ** 3) / (r * r + 9) ** 1.5
/** Pull of one galaxy on a star. */
export function pull(g: Gal, x: number, y: number, z: number, out: number[]) { const dx = x - g.x[0], dy = y - g.x[1], dz = z - g.x[2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.05, k = (-G * inside(g, r)) / r ** 3; out[0] += dx * k; out[1] += dy * k; out[2] += dz * k }
export const circular = (g: Gal, r: number) => Math.sqrt((G * inside(g, r)) / r)
export function step(p: Pairing, dt: number) {
  const [A, B] = p.g, d = [0, 1, 2].map((i) => B.x[i] - A.x[i]), r = Math.hypot(d[0], d[1], d[2]) + 0.3, w = [0, 1, 2].map((i) => B.v[i] - A.v[i]), v = Math.hypot(w[0], w[1], w[2]) + 1
  const M = A.halo + B.halo
  // Extended haloes pull less once they overlap, and stir each other's dark matter, which drags them together.
  const acc = (host: Gal, m: Gal) => (G * inside(host, r, m.a * 0.3)) / r ** 3
  const rho = (g: Gal) => (g.halo * g.a) / (2 * Math.PI * r * (r + g.a) ** 3), X = v / (Math.SQRT2 * 165 * KMS), F = X > 4 ? 1 : Math.max(0, erf(X) - (2 * X * Math.exp(-X * X)) / Math.sqrt(Math.PI))
  const drag = (4 * Math.PI * G * G * 0.9 * F * (rho(A) * B.halo * share(r) + rho(B) * A.halo * share(r))) / v ** 3
  const pullA = acc(B, A), pullB = acc(A, B)
  for (let i = 0; i < 3; i++) { A.v[i] += (d[i] * pullA + ((w[i] * drag * B.halo) / M)) * dt; B.v[i] -= (d[i] * pullB + ((w[i] * drag * A.halo) / M)) * dt; A.x[i] += A.v[i] * dt; B.x[i] += B.v[i] * dt }
  p.t += dt
  const q = Math.hypot(B.x[0] - A.x[0], B.x[1] - A.x[1], B.x[2] - A.x[2])
  if (q > p.d && p.falling) { p.close.push({ t: p.t, d: p.d }); p.falling = false } else if (q < p.d) p.falling = true
  p.d = q
  if (p.merged === null && q < 12 && Math.hypot(B.v[0] - A.v[0], B.v[1] - A.v[1], B.v[2] - A.v[2]) < 330 * KMS) p.merged = p.t
}
const share = (r: number) => r / (r + 35) // the halo that stays bound to a galaxy this deep inside another
function erf(x: number) { const t = 1 / (1 + 0.3275911 * x); return 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x) }
/** Chances from today's measurements: sideways speed 57 ± 31 km/s, weights ± 30%. */
export function odds(n: number, seed = 1): { merged: number; first: number[]; miss: number } {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd())
  let m = 0, miss = 0; const first: number[] = []
  for (let k = 0; k < n; k++) {
    const p = begin(Math.abs(57 + 31 * gauss()), Math.exp(0.3 * gauss()), 110 + 4.4 * gauss())
    while (p.t < 10 && p.merged === null) step(p, p.d < 100 ? 0.002 : 0.01)
    if (p.merged !== null) m++
    if (p.close[0]) first.push(p.close[0].t); else miss++
  }
  return { merged: m / n, first, miss: miss / n }
}
export interface Stars { x: Float32Array; v: Float32Array; col: Float32Array; n: number }
/** Two rotating discs of test stars. */
export function discs(p: Pairing, n: number, rnd: () => number): Stars {
  const x = new Float32Array(n * 3), v = new Float32Array(n * 3), col = new Float32Array(n * 3), tilt = [[0.35, 0.2], [-0.9, 0.7]]
  for (let i = 0; i < n; i++) {
    const w = i % 5 < 2 ? 0 : 1, g = p.g[w], bulge = rnd() < 0.2, r = bulge ? 0.4 + 3.2 * rnd() ** 1.7 : Math.min(w ? 34 : 26, 1.2 - (w ? 6.4 : 4.6) * Math.log(1 - rnd() * 0.985))
    const arm = bulge ? rnd() * 6.283 : (rnd() < 0.5 ? 0 : Math.PI) + Math.log(r) * 2.6 + (rnd() + rnd() - 1) * 1.5, s = circular(g, r), h = (rnd() - 0.5) * (bulge ? r * 1.2 : 0.5)
    const [a, b] = tilt[w], turn = (q: number[]) => { const y = q[1] * Math.cos(a) - q[2] * Math.sin(a), z = q[1] * Math.sin(a) + q[2] * Math.cos(a); return [q[0] * Math.cos(b) + z * Math.sin(b), y, -q[0] * Math.sin(b) + z * Math.cos(b)] }
    const P = turn([r * Math.cos(arm), r * Math.sin(arm), h]), V = turn([-s * Math.sin(arm), s * Math.cos(arm), 0])
    for (let k = 0; k < 3; k++) { x[3 * i + k] = g.x[k] + P[k]; v[3 * i + k] = g.v[k] + V[k] }
    const young = !bulge && rnd() < 0.3, dim = 0.35 + 0.65 * rnd(); col.set(bulge ? [dim, 0.78 * dim, 0.5 * dim] : young ? [0.5 * dim, 0.68 * dim, dim] : w ? [0.95 * dim, 0.85 * dim, 0.78 * dim] : [0.72 * dim, 0.82 * dim, dim], 3 * i)
  }
  return { x, v, col, n }
}
export function drift(p: Pairing, s: Stars, dt: number) {
  const a = [0, 0, 0], { x, v } = s
  for (let i = 0; i < 3 * s.n; i += 3) { a[0] = a[1] = a[2] = 0; pull(p.g[0], x[i], x[i + 1], x[i + 2], a); pull(p.g[1], x[i], x[i + 1], x[i + 2], a); for (let k = 0; k < 3; k++) { v[i + k] += a[k] * dt; x[i + k] += v[i + k] * dt } }
}
