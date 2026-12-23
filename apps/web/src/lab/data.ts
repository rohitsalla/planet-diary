// Files the lab needs, fetched once and only when an experiment asks for them.
import { decodeBelt } from '../engine/belt'
import { messier } from '../engine/tonight'
import type { Curve } from '../engine/lightcurve'
import type { Spectrum } from '../engine/spectra'
import type { Merger } from '../engine/waves'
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
export interface Finds { scan: { tests: number; luck: number; under: number; first: Row[]; second: Row[] }; shapes: Record<string, { learn: (number | null)[]; test: (number | null)[] }>; rotation: { learn: number[]; test: number[] }; belt: { count: number; edges: [number, number]; hist: number[]; gaps: { a: number; learn: number; test: number; ratio: string; at: number }[] }; valley: { r: number[]; all: number[]; old: number[]; new: number[]; at: number[]; depth: number[]; n: number[]; cut: number }; ratios: Record<string, { old: number[]; new: number[] }> & { hist: { from: number; step: number; n: number[] } }; siblings: Record<'old' | 'new', number[]>; seats: { named: number; filled: unknown[]; hidden: number; guessed: number; err: number; within15: number; luck: [number, number]; now: [string, number, number, number, number, [string, number, number | null][]][] }; sources: Record<string, number>; made: string }
/** record, clock, correlation on unseen years, z, p, survives */
export type Row = [string, string, number, number, number, boolean]
export const finds = once<Finds>(async () => ok(await fetch(at('finds.json'))).json())
export const belt = once(async () => decodeBelt(await unzip('belt.bin')))
export const deepSky = once(async () => messier(await ok(await fetch(at('messier.json') + V)).json()))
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

export const mergers = once<(Merger & { known: boolean })[]>(async () => {
  const d = await ok(await fetch(at('waves.json') + V)).json() as [string, number, number, number, number, number, number, number, number][]
  return d.map(([name, year, m1, m2, left, mpc, z, snr, k]) => ({ name, year, m1, m2, left, mpc, z, snr, known: !!k }))
})
/** Four stars as Kepler measured them for four years. */
export const starlight = once<Curve[]>(async () => {
  const b = await unzip('kepler.bin'), v = new DataView(b.buffer, b.byteOffset), n = v.getUint32(0, true), h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as (Curve & { n: number })[]
  let o = 4 + n
  return h.map((c) => { const f = new Int16Array(c.n); for (let i = 0; i < c.n; i++) f[i] = v.getInt16(o + 2 * i, true); o += 2 * c.n; return { ...c, f } })
})
export const spectra = once<Spectrum[]>(async () => (await ok(await fetch(at('spectra.json') + V))).json())
const picture = (f: string) => once(async () => { const b = await unzip(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer })
export const m51 = picture('m51.fits.gz.bin'), m13 = picture('m13.fits.gz.bin')
