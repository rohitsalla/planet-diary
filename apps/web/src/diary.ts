import type { Body } from './engine/ephemeris'
import { get, set } from './store'

export interface Entry {
  id: string
  kind: 'memory' | 'prediction'
  title: string
  note: string
  place: string
  jd: number // TDB
  zone: string // the time zone the visitor was in when saving
  observer: Body
  bodies: Body[]
  glyph: number[] // heliocentric longitudes, Mercury to Neptune, for the little emblem
  model: string
  created: string
  match?: { refTitle: string; refJd: number; score: number; mode: string }
}
const KEY = 'planet-diary/v1'

function valid(e: unknown): e is Entry {
  const x = e as Entry
  return !!x && typeof x.id === 'string' && typeof x.title === 'string' && Number.isFinite(x.jd) && Array.isArray(x.glyph) && Array.isArray(x.bodies)
}
export function loadDiary() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    set({ entries: Array.isArray(raw) ? raw.filter(valid) : [] })
  } catch {
    set({ entries: [] })
  }
}
/** Returns false when the browser refuses to store it, for example in private mode. */
export function saveDiary(entries: Entry[]): boolean {
  set({ entries: [...entries].sort((a, b) => a.jd - b.jd) })
  try {
    localStorage.setItem(KEY, JSON.stringify(get().entries))
    return true
  } catch {
    return false
  }
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
export function exportDiary() {
  const blob = new Blob([JSON.stringify({ app: 'planet-diary', version: 1, entries: get().entries }, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'planet-diary.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export async function importDiary(file: File): Promise<string> {
  let list: unknown
  try {
    list = JSON.parse(await file.text())?.entries
  } catch {
    return 'That file isn’t a Planet Diary export, so nothing was added.'
  }
  const good = Array.isArray(list) ? list.filter(valid) : []
  if (!good.length) return 'No diary entries were found in that file.'
  const byId = new Map(get().entries.map((e) => [e.id, e]))
  const fresh = good.filter((e) => !byId.has(e.id)).length
  good.forEach((e) => byId.set(e.id, e))
  const ok = saveDiary([...byId.values()])
  return ok ? `Restored ${good.length} ${good.length === 1 ? 'entry' : 'entries'}, ${fresh} of them new.` : 'Added for now, but this browser won’t store them.'
}
