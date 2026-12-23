import type { Body, Ephemeris } from '../engine/ephemeris'
import { astrometric, toEcliptic, type Vec } from '../engine/sky'

export interface TrackPoint { u: Vec; jd: number }
/** Where a body has been and will be against the stars. This is what makes the backward loops visible. */
export class Track {
  private key = ''
  private pts: TrackPoint[] = []
  constructor(private eph: Ephemeris, private onLoad: () => void) {}
  get(jd: number, body: Body, observer: Body): TrackPoint[] {
    if (body === observer || body === 'sun') return []
    const step = body === 'moon' ? 0.5 : body === 'mercury' ? 2 : 4
    const n = body === 'moon' ? 26 : 50
    const mid = Math.round(jd / (step * 4)) * step * 4
    const key = [body, observer, mid].join()
    if (key === this.key) return this.pts
    const a = mid - n * step, b = mid + n * step
    if (a < this.eph.jdMin + 1 || b > this.eph.jdMax - 1) return []
    if (!this.eph.ready(a) || !this.eph.ready(b)) {
      void this.eph.ensure(a, b).then(this.onLoad, () => {})
      return this.key.startsWith(`${body},${observer},`) ? this.pts : []
    }
    this.pts = []
    for (let i = -n; i <= n; i++) {
      const t = mid + i * step
      this.pts.push({ u: toEcliptic(astrometric(this.eph, body, t, observer).u), jd: t })
    }
    this.key = key
    return this.pts
  }
  /** Opacity of one dot: solid behind, lighter ahead, fading with time. */
  static alpha(p: TrackPoint, jd: number, body: Body) {
    const past = p.jd <= jd
    return Math.max(0.12, (past ? 0.95 : 0.6) - (Math.abs(p.jd - jd) / (body === 'moon' ? 14 : 210)) * 0.6)
  }
}
