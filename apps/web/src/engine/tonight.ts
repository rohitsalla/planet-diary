// What is worth looking at from one place on one night, and when.
import { json2satrec, propagate, type OMMJsonObject } from 'satellite.js'
import type { Body, Ephemeris } from './ephemeris'
import { altitude, azAlt, horizonFrame, type Place, precession, seenFrom, sidereal, toHorizon } from './local'
import { angle, AU, DEG, dot, fromRaDec, norm, type Vec } from './sky'
import { jdToUnix } from './time'

export interface Night { set: number | null; rise: number | null; civil: [number, number] | null; dark: [number, number] | null; full: boolean; start: number; end: number }
/** The night around local midnight `mid`: sunset to sunrise, and the part that is really dark. */
export function nightAt(eph: Ephemeris, p: Place, mid: number): Night {
  const low = lowest(eph, p, mid)
  const edge = (h: number): [number, number] | null => {
    if (altitude(eph, p, 'sun', low) > h) return null
    const find = (side: number) => {
      if (altitude(eph, p, 'sun', low + side * 0.5) < h) return low + side * 0.5 // never gets that bright
      let a = low, b = low + side * 0.5
      for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (altitude(eph, p, 'sun', m) < h) a = m; else b = m }
      return a
    }
    return [find(-1), find(1)]
  }
  const s = edge(-0.8333), c = edge(-6), a = edge(-18), n = edge(-12), dark = a ?? n
  const whole = !!s && s[1] - s[0] > 0.999
  return { set: s && !whole ? s[0] : null, rise: s && !whole ? s[1] : null, civil: c, dark, full: !!a, start: s?.[0] ?? low - 0.25, end: s?.[1] ?? low + 0.25 }
}
function lowest(eph: Ephemeris, p: Place, mid: number) {
  let best = mid, h = 99
  for (let k = -6; k <= 6; k++) { const t = mid + k / 48, a = altitude(eph, p, 'sun', t); if (a < h) { h = a; best = t } }
  return best
}
/** Air a star's light crosses, compared with straight up (Kasten and Young 1989). */
export const airmass = (alt: number) => 1 / (Math.sin(alt / DEG) + 0.50572 * (alt + 6.07995) ** -1.6364)

/** Apparent brightness. Mean formulas; Saturn's rings are left out, so it can be up to about a magnitude brighter. */
export function magnitude(eph: Ephemeris, b: Body, jd: number): number {
  if (b === 'sun') return -26.7
  const s = eph.state(b, jd, new Float64Array(6)).slice(), e = eph.state('earth', jd, new Float64Array(6)).slice()
  const g = [0, 1, 2].map((i) => s[i] - e[i]), r = norm(s) / AU, d = norm(g) / AU, i = angle(s, g), k = 5 * Math.log10(r * d)
  if (b === 'moon') return -12.73 + 0.026 * i + 4e-9 * i ** 4
  const f: Partial<Record<Body, number>> = {
    mercury: -0.42 + 0.038 * i - 0.000273 * i * i + 2e-6 * i ** 3, venus: -4.4 + 0.0009 * i + 0.000239 * i * i - 6.5e-7 * i ** 3,
    mars: -1.52 + 0.016 * i, jupiter: -9.4 + 0.005 * i, saturn: -8.88, uranus: -7.19, neptune: -6.87, pluto: -1,
  }
  return f[b]! + k
}
export interface Target { id: string; name: string; kind: string; body?: Body; icrf?: Vec; mag: number; size?: number | null }
export interface Plan { t: Target; mag: number; best: number; alt: number; az: number; from: number; to: number; moonGap: number; air: number; aid: string; curve: number[]; score: number }
export const STEPS = 72
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
export const compass = (az: number) => COMPASS[Math.round(az / 45) % 8]
export const aidFor = (mag: number, size: number | null = null) => {
  // Spread-out objects look fainter than their total brightness suggests.
  const m = mag + (size && size > 4 ? Math.min(2.6, 0.9 * Math.log10(size)) : 0)
  return m < 4.6 ? 'Just your eyes' : m < 8.6 ? 'Binoculars' : 'A telescope'
}

export interface Sky { night: Night; times: number[]; moonAlt: number[]; sunAlt: number[]; moonLit: number; frames: ReturnType<typeof horizonFrame>[]; moon: Vec[] }
export function skyOf(eph: Ephemeris, p: Place, mid: number): Sky {
  const night = nightAt(eph, p, mid), times = Array.from({ length: STEPS + 1 }, (_, i) => night.start + ((night.end - night.start) * i) / STEPS)
  const frames = times.map((t) => horizonFrame(eph, t, p)), moon = times.map((t, i) => seenFrom(eph, frames[i], 'moon', t).v), sun = times.map((t, i) => seenFrom(eph, frames[i], 'sun', t).v)
  const half = STEPS >> 1
  return { night, times, frames, moon, moonAlt: moon.map((v) => azAlt(v)[1]), sunAlt: sun.map((v) => azAlt(v)[1]), moonLit: (1 - dot(moon[half], sun[half])) / 2 }
}
export function plan(eph: Ephemeris, sky: Sky, t: Target): Plan | null {
  const at = sky.times.map((jd, i) => (t.body ? seenFrom(eph, sky.frames[i], t.body, jd).v : toHorizon(sky.frames[i], t.icrf!)))
  const curve = at.map((v) => azAlt(v)[1]), mag = t.body ? magnitude(eph, t.body, sky.times[STEPS >> 1]) : t.mag
  // Bright things can be seen in twilight; faint ones need real darkness.
  const need = mag < -1 ? -4 : mag < 1.5 ? -8 : mag < 4 ? -12 : -15, floor = mag < 1 ? 8 : 18
  let best = -1, score = -1, from = -1, to = -1
  curve.forEach((h, i) => {
    if (h < floor || sky.sunAlt[i] > need) return
    if (from < 0) from = i
    to = i
    const gap = angle(at[i], sky.moon[i]), glow = t.id === 'moon' || sky.moonAlt[i] < 0 ? 0 : sky.moonLit ** 2 * Math.min(1, Math.max(0, mag + 1) / 8) * (1.3 - Math.min(1, gap / 90))
    const s = Math.sin(h / DEG) - 0.7 * glow
    if (s > score || best < 0) { score = s; best = i }
  })
  if (best < 0) return null
  const [az, alt] = azAlt(at[best]), gap = angle(at[best], sky.moon[best])
  const worth = (t.id === 'moon' ? 1.35 : t.body ? 1.5 - 0.09 * (mag + 4) : 1.12 - 0.09 * mag) + 0.6 * score
  return { t, mag, best: sky.times[best], alt, az, from: sky.times[from], to: sky.times[to], moonGap: gap, air: airmass(alt), aid: aidFor(mag, t.size), curve, score: worth }
}
export const messier = (rows: [number, string, string, number, number, number, number | null][]): Target[] =>
  rows.map(([m, name, kind, ra, dec, mag, size]) => ({ id: `m${m}`, name: name ? `${name} (M${m})` : `Messier ${m}`, kind, icrf: fromRaDec(ra, dec), mag, size }))

// ---- Satellites ------------------------------------------------------------------------
export interface Pass { from: number; peak: number; to: number; alt: number; path: { jd: number; az: number; alt: number; lit: boolean }[] }
/** East, north, up direction and height of a satellite, and whether the Sun is on it. */
export function satellite(eph: Ephemeris, omm: OMMJsonObject) {
  const rec = json2satrec(omm)
  return (jd: number, p?: { lat: number; lon: number }) => {
    const got = propagate(rec, new Date(jdToUnix(jd) * 1000))
    if (!got) return null
    const r = got.position, th = sidereal(jd) / DEG, c = Math.cos(th), s = Math.sin(th)
    const e: Vec = [c * r.x + s * r.y, -s * r.x + c * r.y, r.z] // fixed to the ground
    const lon = Math.atan2(e[1], e[0]), rho = Math.hypot(e[0], e[1])
    let lat = Math.atan2(e[2], rho), N = 6378.137
    for (let i = 0; i < 4; i++) { N = 6378.137 / Math.sqrt(1 - 0.00669438 * Math.sin(lat) ** 2); lat = Math.atan2(e[2] + 0.00669438 * N * Math.sin(lat), rho) }
    const E = eph.state('earth', jd, new Float64Array(6)), P = precession(jd), sun = [0, 3, 6].map((q) => -(P[q] * E[0] + P[q + 1] * E[1] + P[q + 2] * E[2])), n = norm(sun), u = sun.map((v) => v / n)
    const down = r.x * u[0] + r.y * u[1] + r.z * u[2], side = Math.sqrt(Math.max(0, r.x ** 2 + r.y ** 2 + r.z ** 2 - down * down))
    const out = { lat: lat * DEG, lon: lon * DEG, km: rho / Math.cos(lat) - N, lit: down > 0 || side > 6378.137, az: 0, alt: -90, range: 0 }
    if (p) {
      const f = p.lat / DEG, l = p.lon / DEG, M = 6378.137 / Math.sqrt(1 - 0.00669438 * Math.sin(f) ** 2)
      const d = [e[0] - M * Math.cos(f) * Math.cos(l), e[1] - M * Math.cos(f) * Math.sin(l), e[2] - M * (1 - 0.00669438) * Math.sin(f)]
      const E1 = -Math.sin(l) * d[0] + Math.cos(l) * d[1], N1 = -Math.sin(f) * (Math.cos(l) * d[0] + Math.sin(l) * d[1]) + Math.cos(f) * d[2], U = Math.cos(f) * (Math.cos(l) * d[0] + Math.sin(l) * d[1]) + Math.sin(f) * d[2]
      ;[out.az, out.alt] = azAlt([E1, N1, U]); out.range = norm(d)
    }
    return out
  }
}
/** Passes a person could see: satellite in sunlight and above 10°, sky dark enough. */
export function passes(eph: Ephemeris, omm: OMMJsonObject, p: Place, from: number, days = 5): Pass[] {
  const at = satellite(eph, omm), out: Pass[] = []
  let path: Pass['path'] = []
  for (let t = from; t < from + days; t += path.length ? 10 / 86400 : 40 / 86400) {
    const s = at(t, p)
    if (s && s.alt > 10) { path.push({ jd: t, az: s.az, alt: s.alt, lit: s.lit && altitude(eph, p, 'sun', t) < -5 }); continue }
    if (path.length) {
      const seen = path.filter((q) => q.lit)
      if (seen.length > 4) { const top = seen.reduce((a, b) => (b.alt > a.alt ? b : a)); if (top.alt > 18) out.push({ from: seen[0].jd, peak: top.jd, to: seen.at(-1)!.jd, alt: top.alt, path }) }
      path = []
    }
  }
  return out
}
