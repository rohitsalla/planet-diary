// Two searches: when a saved sky comes back, and when a planet turns around.
import type { Body, Ephemeris, Group } from './ephemeris'
import { angle, astrometric, lonLat, sightline, toEcliptic, wrap180, type Vec } from './sky'

export type MatchMode = 'shape' | 'place'
export interface MatchQuery {
  bodies: Body[]; refJd: number; mode: MatchMode; from: number; to: number; gapDays: number; count?: number
}
export interface Match { jd: number; score: number }
export interface MatchResult { matches: Match[]; evaluations: number; passes: number; resolutionDeg: number }

/**
 * Upper limits on how fast each body can move against the stars as seen from
 * Earth, in degrees per day. Checked against DE441 over the whole range in
 * test/search.test.ts.
 */
export const MAX_RATE: Record<string, number> = {
  moon: 16.5, mercury: 2.35, venus: 1.35, mars: 0.88, jupiter: 0.27, saturn: 0.15, uranus: 0.075, neptune: 0.05, pluto: 0.05,
}
/** A dip deeper than this many degrees cannot slip between two samples. */
export const RESOLUTION = 0.1

const PAIRS = (n: number) => {
  const p: [number, number][] = []
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) p.push([i, j])
  return p
}
export const rms = (xs: number[]) => Math.sqrt(xs.reduce((s, x) => s + x * x, 0) / xs.length)

export function separations(dirs: Vec[]): number[] {
  return PAIRS(dirs.length).map(([i, j]) => angle(dirs[i], dirs[j]))
}
export function scoreSky(ref: Vec[], dirs: Vec[], mode: MatchMode): number {
  if (mode === 'place') return rms(ref.map((r, i) => angle(r, dirs[i])))
  const a = separations(ref), b = separations(dirs)
  return rms(a.map((x, i) => x - b[i]))
}
/** Fastest possible change of the score, degrees per day. */
export function rateLimit(bodies: Body[], mode: MatchMode): number {
  const w = bodies.map((b) => MAX_RATE[b])
  return mode === 'place' ? rms(w) : rms(PAIRS(w.length).map(([i, j]) => w[i] + w[j]))
}

export function golden(f: (t: number) => number, a: number, b: number, tol = 1e-4): [number, number] {
  const g = (Math.sqrt(5) - 1) / 2
  let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d)
  while (b - a > tol) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c) }
    else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d) }
  }
  const t = (a + b) / 2
  return [t, f(t)]
}

/** Best candidates first, skipping any within the gap of a better one. */
export function pickDistinct(pool: Match[], gap: number, count: number): Match[] {
  const out: Match[] = []
  for (const m of [...pool].sort((a, b) => a.score - b.score)) {
    if (out.every((o) => Math.abs(o.jd - m.jd) >= gap)) out.push(m)
    if (out.length === count) break
  }
  return out
}

/**
 * Scan a span for the closest matches. The score cannot change faster than
 * `rateLimit`, so when it sits far above the current third-best result the scan
 * leaps ahead by the time a better one would need to appear. Nothing better by
 * more than RESOLUTION can be skipped.
 */
export async function findSky(
  eph: Ephemeris, q: MatchQuery, onProgress: (jd: number, best: Match[]) => void = () => {},
): Promise<MatchResult> {
  const count = q.count ?? 3
  await eph.ensure(q.refJd)
  const ref = q.bodies.map((b) => astrometric(eph, b, q.refJd).u)
  const groups: Group[] = q.bodies.includes('moon') ? ['p', 'm'] : ['p']
  const obs = new Float64Array(6)
  let evaluations = 0
  const score = (jd: number, exact: boolean) => {
    evaluations++
    if (exact) eph.state('earth', jd, obs)
    else eph.emb(jd, obs) // at most 0.01 degrees from the Earth-centred view
    return scoreSky(ref, q.bodies.map((b) => sightline(eph, b, jd, obs).u), q.mode)
  }
  const exactScan = groups.length === 2
  const L = rateLimit(q.bodies, q.mode)
  const h = (2 * RESOLUTION) / L
  const first = eph.chunkOf(q.from), last = eph.chunkOf(q.to)

  let limit = Infinity // fixed threshold used on a repeat pass
  let pool: Match[] = []
  let passes = 0
  for (;;) {
    passes++
    pool = []
    let best: Match[] = []
    let threshold = Math.min(limit, 180), tightest = threshold
    let t = q.from
    let t0 = NaN, f0 = NaN, t1 = NaN, f1 = NaN
    for (let ci = first; ci <= last; ci++) {
      const end = Math.min(q.to, eph.chunkStart(ci + 1) - 1e-6)
      for (let k = 2; k <= 4; k++) // read ahead without waiting
        if (ci + k <= last) void eph.ensure(eph.chunkStart(ci + k), undefined, groups).catch(() => {})
      await eph.ensure(eph.chunkStart(ci), Math.min(eph.chunkStart(ci + 1), eph.chunkStart(last)), groups)
      for (; t <= end; ) {
        const f = score(t, exactScan)
        if (f1 <= f0 && f1 < f) {
          // The refinement bracket can reach back one chunk; that one is still held in memory.
          const [tm, fm] = golden((x) => score(x, exactScan), t0, t)
          if (fm < threshold) {
            pool.push({ jd: tm, score: fm })
            best = pickDistinct(pool, q.gapDays, count)
            if (best.length === count) threshold = Math.min(limit, best[count - 1].score)
            tightest = Math.min(tightest, threshold)
          }
        }
        t0 = t1; f0 = f1; t1 = t; f1 = f
        t += Math.max(h, (f - threshold) / L)
      }
      onProgress(end, best)
    }
    const third = best.length === count ? best[count - 1].score : 180
    // Dropping a candidate for being too close to a better one can loosen the
    // third-best score. If so, rescan with that score as a fixed threshold.
    if (third <= tightest + 1e-6 || passes === 4) break
    limit = third + 1e-6
  }

  const matches: Match[] = []
  for (const m of pickDistinct(pool, q.gapDays, count)) {
    const a = Math.max(q.from, m.jd - 0.5), b = Math.min(q.to, m.jd + 0.5)
    await eph.ensure(a, b)
    const [jd, s] = golden((x) => score(x, true), a, b, 1e-5)
    matches.push({ jd, score: s })
  }
  return { matches: matches.sort((a, b) => a.score - b.score), evaluations, passes, resolutionDeg: RESOLUTION }
}

export interface Station { jd: number; kind: 'retrograde' | 'direct'; lon: number }

/** Ecliptic longitude against the J2000 ecliptic, light time included. */
export const eclipticLongitude = (eph: Ephemeris, body: Body, jd: number, observer: Body = 'earth') =>
  lonLat(toEcliptic(astrometric(eph, body, jd, observer).u))[0]

/** Dates when a planet stops and reverses along the ecliptic. */
export async function findStations(
  eph: Ephemeris, body: Body, from: number, to: number, observer: Body = 'earth', count = Infinity, step = 1,
): Promise<Station[]> {
  const rate = (jd: number) =>
    wrap180(eclipticLongitude(eph, body, jd + 0.05, observer) - eclipticLongitude(eph, body, jd - 0.05, observer)) / 0.1
  const out: Station[] = []
  let a = from, ra = NaN
  for (let t = from; t <= to && out.length < count; t += step) {
    await eph.ensure(t - 1, t + 1)
    const r = rate(t)
    if (ra * r < 0) {
      let lo = a, hi = t
      for (let i = 0; i < 40; i++) {
        const m = (lo + hi) / 2
        if (rate(m) * ra > 0) lo = m
        else hi = m
      }
      const jd = (lo + hi) / 2
      out.push({ jd, kind: r < 0 ? 'retrograde' : 'direct', lon: eclipticLongitude(eph, body, jd, observer) })
    }
    a = t; ra = r
  }
  return out
}
