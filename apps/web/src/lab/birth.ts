// The visitor's birth moment, shared by three experiments. It stays in this tab's memory and is never stored or sent.
import { useSyncExternalStore } from 'react'
import { clockToJd, type Place } from '../engine/local'

export interface Birth { y: number; m: number; d: number; time: string; place: Place; jd: number; note: string; example: boolean }
const LONDON: Place = { name: 'London', lat: 51.509, lon: -0.126, zone: 'Europe/London' }
export function makeBirth(y: number, m: number, d: number, time: string, place: Place, example = false): Birth {
  const [hh, mm] = time.split(':').map(Number)
  return { y, m, d, time, place, ...clockToJd(place.zone, y, m, d, hh, mm), example }
}
let birth = makeBirth(2000, 1, 1, '18:00', LONDON, true)
const subs = new Set<() => void>()
export const setBirth = (b: Birth) => { birth = b; subs.forEach((f) => f()) }
export const useBirth = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => birth)
