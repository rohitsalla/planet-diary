// Finding repeating patterns in planetary motion, and checking them on years they were not learned from.
import type { Body, Ephemeris } from './ephemeris'
import { golden } from './search'
import { angle, astrometric, DEG, lightTime, lonLat, mod360, sightline, toEcliptic, wrap180, type Vec } from './sky'

export interface PatternMeta {
  learn: [number, number]; test: [number, number]; bodies: Body[]; max_lag: number; quantum: number
  nights: { count: number; jd0: number }
  rarity: { from: number; to: number; nights: number; p: number[]; arc: number[]; pair: number[] }
  gatherings: { jd: number; arc: number }[]
}
export type Curves = Map<Body, Float64Array>
export const YEAR = 365.2422

/** Undo the second differences written by jobs/build_patterns.py. */
export function decodeCurves(bytes: Uint8Array, meta: PatternMeta): Curves {
  const out: Curves = new Map()
  let p = 0
  for (const b of meta.bodies) {
    const a = new Float64Array(meta.max_lag + 1)
    let d = 0, v = 0
    for (let i = 0; i < a.length; i++) {
      let z = 0, s = 1, c: number
      do { c = bytes[p++]; z += (c & 127) * s; s *= 128 } while (c & 128)
      d += z % 2 ? -(z + 1) / 2 : z / 2
      v += d
      a[i] = v * meta.quantum
    }
    out.set(b, a)
  }
  if (p !== bytes.length) throw new Error('Pattern data is damaged')
  return out
}
/** Typical miss, in degrees, if every body were predicted to be where it was `lag` days ago. */
export function miss(c: Curves, bodies: Body[], lag: number): number {
  let s = 0
  for (const b of bodies) s += 1 - c.get(b)![lag]
  return Math.sqrt(Math.max(0, (2 * s) / bodies.length)) * DEG
}
export interface Cycle { days: number; miss: number }
/** Cycles worth knowing: each is clearly better than every shorter one. */
export function findCycles(c: Curves, bodies: Body[], maxYears: number, count = 6): Cycle[] {
  const n = Math.min(c.get(bodies[0])!.length - 2, Math.round(maxYears * YEAR))
  let i = 2
  while (i < n && miss(c, bodies, i) >= miss(c, bodies, i - 1)) i++ // leave the starting position behind
  const out: Cycle[] = []
  let a = miss(c, bodies, i - 1), b = miss(c, bodies, i)
  for (; i < n; i++) {
    const d = miss(c, bodies, i + 1)
    if (b <= a && b < d && (!out.length ? b < 60 : b < out[out.length - 1].miss * 0.8)) out.push({ days: i, miss: b })
    a = b; b = d
  }
  return out.slice(-count)
}

export interface Trial { nights: number; miss: number; chance: number }
/** Predict randomly chosen nights in the unseen centuries from the sky one cycle earlier. */
export async function testCycle(
  eph: Ephemeris, bodies: Body[], days: number, window: [number, number], onProgress: (done: number, sofar: number) => void = () => {}, eras = 10, rand = Math.random,
): Promise<Trial> {
  const o = new Float64Array(6)
  const look = (jd: number) => { eph.emb(jd, o); return bodies.map((b) => sightline(eph, b, jd, o).u) }
  let s = 0, r = 0, n = 0
  for (let e = 0; e < eras; e++) {
    const t0 = window[0] + days + 2 + rand() * (window[1] - window[0] - days - 4000)
    await Promise.all([eph.ensure(t0 - 1, t0 + 3660, ['p']), eph.ensure(t0 - days - 1, t0 - days + 3660, ['p'])])
    for (let i = 0; i < 40; i++) {
      const t = t0 + rand() * 3650, now = look(t), then = look(t - days), other = look(t0 - days + rand() * 3650)
      now.forEach((u, k) => { s += angle(u, then[k]) ** 2; r += angle(u, other[k]) ** 2 })
      n++
    }
    onProgress((e + 1) / eras, Math.sqrt(s / n / bodies.length))
  }
  return { nights: n, miss: Math.sqrt(s / n / bodies.length), chance: Math.sqrt(r / n / bodies.length) }
}

// ---- Sample nights ------------------------------------------------------------
export interface Nights { jd: Float64Array; dir: Map<Body, Float32Array> }
export function decodeNights(bytes: Uint8Array, meta: PatternMeta): Nights {
  const n = meta.nights.count, v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const jd = new Float64Array(n), dir = new Map<Body, Float32Array>()
  for (let i = 0; i < n; i++) jd[i] = meta.nights.jd0 + v.getUint32(4 * i, true)
  let o = 4 * n
  for (const b of meta.bodies) {
    const d = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) {
      const lon = (v.getUint16(o + 2 * i, true) / 65536) * 2 * Math.PI, lat = ((v.getInt16(o + 2 * n + 2 * i, true) / 32767) * Math.PI) / 2
      d[3 * i] = Math.cos(lat) * Math.cos(lon); d[3 * i + 1] = Math.cos(lat) * Math.sin(lon); d[3 * i + 2] = Math.sin(lat)
    }
    dir.set(b, d)
    o += 4 * n
  }
  return { jd, dir }
}
/** Every night as a point whose coordinates are the three gaps between three bodies, in degrees. */
export function gapCloud(n: Nights, t: [Body, Body, Body]): Float32Array {
  const out = new Float32Array(n.jd.length * 3), d = t.map((b) => n.dir.get(b)!)
  const P = [[0, 1], [0, 2], [1, 2]]
  for (let i = 0; i < n.jd.length; i++)
    P.forEach(([a, b], k) => { out[3 * i + k] = angle(d[a].subarray(3 * i, 3 * i + 3), d[b].subarray(3 * i, 3 * i + 3)) })
  return out
}
/** Nights whose three gaps are within `tol` degrees (root-mean-square) of a given triangle. */
export function alike(cloud: Float32Array, p: ArrayLike<number>, tol: number): { count: number; nearest: number } {
  let count = 0, best = Infinity, nearest = 0
  for (let i = 0; i < cloud.length; i += 3) {
    const d = ((cloud[i] - p[0]) ** 2 + (cloud[i + 1] - p[1]) ** 2 + (cloud[i + 2] - p[2]) ** 2) / 3
    if (d <= tol * tol) count++
    if (d < best) { best = d; nearest = i / 3 }
  }
  return { count, nearest }
}
export const FIVE: Body[] = ['mercury', 'venus', 'mars', 'jupiter', 'saturn']
/** Shortest stretch of the zodiac holding every body, in degrees. */
export function stretch(lons: number[]): number {
  const s = [...lons].sort((a, b) => a - b)
  let gap = s[0] + 360 - s[s.length - 1]
  for (let i = 1; i < s.length; i++) gap = Math.max(gap, s[i] - s[i - 1])
  return 360 - gap
}
/** Share of all nights with a value at or below x. */
export function rank(x: number, q: number[], p: number[]): number {
  if (x <= q[0]) return p[0]
  for (let i = 1; i < q.length; i++) if (x <= q[i]) return p[i - 1] + ((p[i] - p[i - 1]) * (x - q[i - 1])) / (q[i] - q[i - 1] || 1)
  return 1
}

// ---- Meetings -------------------------------------------------------------------
export interface Meeting { jd: number; gap: number; elong: number }
/** Moments when two bodies pass each other in Earth's sky, timed at their closest approach. */
export async function findMeetings(eph: Ephemeris, a: Body, b: Body, from: number, to: number, under = 180, count = Infinity): Promise<Meeting[]> {
  const moon = a === 'moon' || b === 'moon', step = moon ? 0.1 : 0.5, reach = moon ? 2 : 60
  const at = (x: Body, t: number) => astrometric(eph, x, t).u
  const gap = (t: number) => angle(at(a, t), at(b, t))
  /** How far a is ahead of b along the zodiac; it changes sign when one passes the other. */
  const lead = (t: number) => wrap180(lonLat(toEcliptic(at(a, t)))[0] - lonLat(toEcliptic(at(b, t)))[0])
  const out: Meeting[] = []
  let p = NaN
  for (let t = from; t <= to && out.length < count; t += step) {
    if (!eph.ready(t - reach) || !eph.ready(t + reach)) await eph.ensure(Math.max(eph.jdMin + 1, t - reach), Math.min(eph.jdMax - 1, t + reach))
    const l = lead(t)
    if (p * l <= 0 && Math.abs(l) < 90 && Math.abs(p) < 90) {
      let m = t - step / 2 // walk downhill from the passing to the closest moment
      const dir = gap(m + step) < gap(m) ? step : -step
      for (let i = 0; i < reach / step - 2 && gap(m + dir) < gap(m); i++) m += dir
      const [jd, g] = golden(gap, m - step, m + step, 1e-5)
      if (g <= under) out.push({ jd, gap: g, elong: angle(at(a, jd), at('sun', jd)) })
    }
    p = l
  }
  return out
}

// ---- Ages -------------------------------------------------------------------------
const helioLon = (eph: Ephemeris, b: Body, jd: number) => lonLat(toEcliptic(eph.state(b, jd, new Float64Array(6))))[0]
export const PERIOD: Partial<Record<Body, number>> = { mercury: 87.969, venus: 224.701, earth: 365.256, mars: 686.98, jupiter: 4332.59, saturn: 10759.2, uranus: 30688.5, neptune: 60182, pluto: 90560 }
/** Trips round the Sun since birth, measured from the planet's real position, not its average speed. */
export function trips(eph: Ephemeris, b: Body, birth: number, now: number): number {
  const start = helioLon(eph, b, birth), T = PERIOD[b]!, step = T / 12
  let total = 0, last = start
  for (let t = birth; t < now; ) {
    t = Math.min(now, t + step)
    const l = helioLon(eph, b, t)
    total += mod360(l - last + 20) - 20 // always forward; the margin absorbs rounding
    last = l
  }
  return total / 360
}
/** The moment a body is back at its birth direction for the n-th time. */
export async function birthday(eph: Ephemeris, b: Body, birth: number, n: number): Promise<number> {
  let t = birth + n * PERIOD[b]!
  await eph.ensure(birth)
  for (let i = 0; i < 40; i++) {
    await eph.ensure(t)
    const err = wrap180(helioLon(eph, b, birth) - helioLon(eph, b, t))
    t += (err / 360) * PERIOD[b]!
    if (Math.abs(err) < 1e-7) break
  }
  return t
}

/** Mean drift against the stars, degrees a day: the simplest possible forecast. */
export const DRIFT: Partial<Record<Body, number>> = { mercury: 0.98561, venus: 0.98561, mars: 360 / 686.98, jupiter: 360 / 4332.59, saturn: 360 / 10759.2, uranus: 360 / 30688.5 }
export const skyLon = (eph: Ephemeris, b: Body, jd: number, o = new Float64Array(6), t = new Float64Array(6)): number => {
  eph.emb(jd, o); eph.state(b, jd, t)
  return lonLat(toEcliptic(lightTime(t, o).u as Vec))[0]
}
