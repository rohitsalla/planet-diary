// The city the live tools use. Starts from the browser's time zone, and stays in this browser.
import { useSyncExternalStore } from 'react'
import type { Place } from '../engine/local'
import { cities } from './data'

const KEY = 'lab-place'
const read = (): Place | null => { try { const p = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && p.zone ? p : null } catch { return null } }
let place: Place | null = read(), asked = false
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
export function setPlace(p: Place) {
  place = { name: p.name, lat: p.lat, lon: p.lon, zone: p.zone }
  try { localStorage.setItem(KEY, JSON.stringify(place)) } catch { /* private window */ }
  tell()
}
export function usePlace(): Place | null {
  const p = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => place)
  if (!p && !asked) {
    asked = true
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone, want = z.split('/').at(-1)!.replace(/_/g, ' ')
    const plain: Place = { name: 'Greenwich', lat: 51.48, lon: 0, zone: 'Europe/London' }
    cities().then((l) => { const same = l.filter((c) => c.zone === z); const c = same.find((x) => x.plain === want) ?? same[0]; place ??= c ? { name: c.name, lat: c.lat, lon: c.lon, zone: c.zone } : plain; tell() }, () => { place ??= plain; tell() })
  }
  return p
}
