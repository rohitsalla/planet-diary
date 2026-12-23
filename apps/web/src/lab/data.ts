// Files the lab needs, fetched once and only when an experiment asks for them.
import { decodeCurves, decodeNights, type PatternMeta } from '../engine/patterns'

const V = '?v=1' // change when the .bin files change: saved copies are kept for good
const at = (f: string) => new URL(`pat/${f}`, document.baseURI).href
const once = <T,>(f: () => Promise<T>) => { let p: Promise<T> | null = null; return () => (p ??= f().catch((e) => { p = null; throw e })) }
const ok = (r: Response) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r }
async function unzip(f: string): Promise<Uint8Array> {
  const b = new Uint8Array(await ok(await fetch(at(f) + V)).arrayBuffer())
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b // the server already unpacked it
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
export const patterns = once<PatternMeta>(async () => ok(await fetch(at('patterns.json') + V)).json())
export const curves = once(async () => { const [m, b] = await Promise.all([patterns(), unzip('cycles.bin')]); return { meta: m, curves: decodeCurves(b, m) } })
export const nights = once(async () => { const [m, b] = await Promise.all([patterns(), unzip('nights.bin')]); return { meta: m, nights: decodeNights(b, m) } })
export interface City { name: string; plain: string; country: string; lat: number; lon: number; zone: string }
export const cities = once<City[]>(async () => {
  const d = await ok(await fetch(at('cities.json') + V)).json() as { zones: string[]; cities: [string, string, string, number, number, number][] }
  return d.cities.map(([name, plain, country, lat, lon, z]) => ({ name, plain: plain || name, country, lat, lon, zone: d.zones[z] }))
})
export interface NearStar { name: string; at: [number, number, number]; ly: number; mag: number; bv: number; proper: boolean }
export const nearStars = once<NearStar[]>(async () => {
  const d = await ok(await fetch(at('near.json') + V)).json() as [string, number, number, number, number, number, number, number][]
  return d.map(([name, x, y, z, ly, mag, bv, p]) => ({ name, at: [x, y, z], ly, mag, bv, proper: !!p }))
})
