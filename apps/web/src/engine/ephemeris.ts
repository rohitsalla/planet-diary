// Reads the packed DE441 chunks. All vectors are km (and km/day) in the ICRF.

export type Body =
  | 'sun' | 'mercury' | 'venus' | 'earth' | 'moon' | 'mars'
  | 'jupiter' | 'saturn' | 'uranus' | 'neptune' | 'pluto'
type Stored = Exclude<Body, 'sun' | 'earth'> | 'emb'
export type Group = 'p' | 'm'

export interface Manifest {
  model: string; frame: string; time_scale: string
  jd0: number; chunk_days: number; chunks: number; quantum_km: number
  earth_moon_mass_ratio: number
  groups: Record<Group, { name: Stored; id: number; center: number; days: number; coef: number; max_error_km: number }[]>
  bytes: Record<Group, number>
  pack_sha256: string; built: string
  sources: { file: string; sha256: string; url: string }[]
}

interface Series { days: number; n: number; data: Float64Array }
type Chunk = Partial<Record<Stored, Series>>

export class CoverageError extends Error {}
export class NotLoaded extends Error {}

export class Ephemeris {
  readonly jdMin: number
  readonly jdMax: number
  private chunks = new Map<string, Chunk>()
  private pending = new Map<string, Promise<void>>()
  private tmp = new Float64Array(6)

  constructor(readonly manifest: Manifest, private load: (file: string) => Promise<Uint8Array>, private keep = 40) {
    this.jdMin = manifest.jd0
    this.jdMax = manifest.jd0 + manifest.chunk_days * manifest.chunks
  }

  chunkOf(jd: number): number {
    if (!(jd >= this.jdMin && jd < this.jdMax))
      throw new CoverageError(`JD ${jd} is outside ${this.jdMin}..${this.jdMax}`)
    return Math.floor((jd - this.jdMin) / this.manifest.chunk_days)
  }
  chunkStart = (i: number) => this.jdMin + i * this.manifest.chunk_days

  ready(jd: number, groups: Group[] = ['p', 'm']): boolean {
    if (!(jd >= this.jdMin && jd < this.jdMax)) return false
    const i = this.chunkOf(jd)
    return groups.every((g) => this.chunks.has(g + i))
  }

  /** Load everything needed between two dates. */
  async ensure(a: number, b = a, groups: Group[] = ['p', 'm']): Promise<void> {
    const jobs: Promise<void>[] = []
    for (let i = this.chunkOf(Math.min(a, b)); i <= this.chunkOf(Math.max(a, b)); i++)
      for (const g of groups) jobs.push(this.fetchChunk(g, i))
    await Promise.all(jobs)
  }

  private fetchChunk(g: Group, i: number): Promise<void> {
    const key = g + i
    const have = this.chunks.get(key)
    if (have) {
      this.chunks.delete(key) // refresh its place in the eviction order
      this.chunks.set(key, have)
      return Promise.resolve()
    }
    let job = this.pending.get(key)
    if (!job) {
      job = this.load(`${g}${String(i).padStart(3, '0')}.bin`)
        .then((bytes) => {
          this.chunks.set(key, this.decode(g, bytes))
          while (this.chunks.size > this.keep) this.chunks.delete(this.chunks.keys().next().value!)
        })
        .finally(() => this.pending.delete(key))
      this.pending.set(key, job)
    }
    return job
  }

  private decode(g: Group, bytes: Uint8Array): Chunk {
    const out: Chunk = {}
    const { chunk_days, quantum_km } = this.manifest
    let p = 0
    for (const { name, days, coef } of this.manifest.groups[g]) {
      const count = chunk_days / days
      const data = new Float64Array(count * 3 * coef)
      for (let c = 0; c < 3; c++)
        for (let k = 0; k < coef; k++)
          for (let i = 0; i < count; i++) {
            let v = 0, scale = 1, b: number
            do {
              b = bytes[p++]
              v += (b & 127) * scale
              scale *= 128
            } while (b & 128)
            data[(i * 3 + c) * coef + k] = (v % 2 ? -(v + 1) / 2 : v / 2) * quantum_km
          }
      out[name] = { days, n: coef, data }
    }
    if (p !== bytes.length) throw new Error(`Ephemeris chunk is damaged (${p} of ${bytes.length} bytes read)`)
    return out
  }

  private raw(name: Stored, jd: number, out: Float64Array): void {
    const i = this.chunkOf(jd)
    const s = this.chunks.get((name === 'moon' ? 'm' : 'p') + i)?.[name]
    if (!s) throw new NotLoaded(`${name} at JD ${jd} is not loaded`)
    const dt = jd - this.chunkStart(i)
    const iv = Math.floor(dt / s.days)
    const x = (2 * (dt - iv * s.days)) / s.days - 1
    const { n, data } = s
    for (let c = 0; c < 3; c++) {
      const o = (iv * 3 + c) * n
      // Clenshaw recurrence for the series and its derivative together
      let b1 = 0, b2 = 0, d1 = 0, d2 = 0
      for (let k = n - 1; k > 0; k--) {
        const d0 = 2 * b1 + 2 * x * d1 - d2
        const b0 = data[o + k] + 2 * x * b1 - b2
        b2 = b1; b1 = b0; d2 = d1; d1 = d0
      }
      out[c] = data[o] + x * b1 - b2
      out[c + 3] = ((b1 + x * d1 - d2) * 2) / s.days
    }
  }

  /** Sun-centred geometric position and velocity. */
  state(body: Body, jd: number, out: Float64Array): Float64Array {
    if (body === 'sun') return out.fill(0)
    if (body === 'earth' || body === 'moon') {
      const r = this.manifest.earth_moon_mass_ratio
      const w = body === 'earth' ? -1 / (1 + r) : r / (1 + r)
      this.raw('moon', jd, this.tmp)
      this.raw('emb', jd, out)
      for (let i = 0; i < 6; i++) out[i] += w * this.tmp[i]
      return out
    }
    this.raw(body, jd, out)
    return out
  }

  /** Earth–Moon barycentre: within 4,700 km of Earth, and needs no Moon data. */
  emb(jd: number, out: Float64Array): Float64Array {
    this.raw('emb', jd, out)
    return out
  }
}

/** Fetch loader. Chunks are gzip data with a neutral name, so servers leave them alone. */
export function httpLoader(base: string, version: string) {
  return async (file: string): Promise<Uint8Array> => {
    let last: unknown
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(`${base}${file}?v=${version}`)
        if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`)
        const buf = new Uint8Array(await r.arrayBuffer())
        if (buf[0] !== 0x1f || buf[1] !== 0x8b) return buf
        const body = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))
        return new Uint8Array(await new Response(body).arrayBuffer())
      } catch (e) {
        last = e
        await new Promise((ok) => setTimeout(ok, 400 * 2 ** attempt))
      }
    }
    throw last
  }
}
export async function openHttp(base: string, keep?: number): Promise<Ephemeris> {
  const r = await fetch(`${base}manifest.json`, { cache: 'no-cache' })
  if (!r.ok) throw new Error(`Planet data could not be loaded (HTTP ${r.status})`)
  const m = (await r.json()) as Manifest
  return new Ephemeris(m, httpLoader(base, m.pack_sha256.slice(0, 12)), keep)
}
