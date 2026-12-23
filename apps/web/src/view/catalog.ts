import { constellationAt, fromRaDec, toEcliptic, lonLat, DEG, type Bounds, type Vec } from '../engine/sky'
import { J2000 } from '../engine/time'

interface Raw {
  stars: [number, number, number, number, number, number][]
  names: Record<string, string>
  lines: [string, number[]][]
  constellations: Record<string, [string, number, number]>
}
export interface Star { mag: number; color: string }

function starColor(bv: number): string {
  if (bv < -0.05) return '178,200,255'
  if (bv < 0.25) return '208,222,255'
  if (bv < 0.6) return '244,244,255'
  if (bv < 1) return '255,240,214'
  return bv < 1.4 ? '255,220,178' : '255,202,156'
}

export class Catalog {
  stars: Star[]
  names: Map<number, string>
  lines: [string, number[]][]
  constellationName: (id: string) => string
  private base: Vec[]
  private motion: Vec[]
  private cache: { decade: number; dirs: Vec[] } | null = null

  constructor(raw: Raw, readonly bounds: Bounds) {
    this.stars = raw.stars.map(([, , mag, bv]) => ({ mag, color: starColor(bv) }))
    this.names = new Map(Object.entries(raw.names).map(([k, v]) => [Number(k), v]))
    this.lines = raw.lines
    this.constellationName = (id) => raw.constellations[id]?.[0] ?? id
    this.base = raw.stars.map(([ra, dec]) => toEcliptic(fromRaDec(ra, dec)))
    this.motion = raw.stars.map(([ra, dec, , , pr, pd]) => {
      const a = ra / DEG, d = dec / DEG, k = 1 / 3.6e6 / DEG
      const e: Vec = [-Math.sin(a), Math.cos(a), 0]
      const n: Vec = [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)]
      return toEcliptic([0, 1, 2].map((i) => (e[i] * pr + n[i] * pd) * k))
    })
  }
  /** Star directions (J2000 ecliptic axes) moved along their catalogued drift, updated each decade. */
  directions(jd: number): Vec[] {
    const decade = Math.round((jd - J2000) / 3652.5)
    if (this.cache?.decade !== decade) {
      const t = decade * 10
      this.cache = {
        decade,
        dirs: this.base.map((b, i) => {
          const m = this.motion[i]
          const v = [b[0] + m[0] * t, b[1] + m[1] * t, b[2] + m[2] * t]
          const r = Math.hypot(...v)
          return [v[0] / r, v[1] / r, v[2] / r] as Vec
        }),
      }
    }
    return this.cache!.dirs
  }
  decade = (jd: number) => Math.round((jd - J2000) / 3652.5)
  constellation = (icrf: ArrayLike<number>) => this.constellationName(constellationAt(this.bounds, icrf))
  lonLat = lonLat
}
export async function loadCatalog(base: string): Promise<Catalog> {
  const [s, b] = await Promise.all(['stars.json', 'bounds.json'].map((f) => fetch(base + f).then((r) => {
    if (!r.ok) throw new Error(`The star catalogue could not be loaded (HTTP ${r.status})`)
    return r.json()
  })))
  return new Catalog(s, b)
}
