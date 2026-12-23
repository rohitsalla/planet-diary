import { useSyncExternalStore } from 'react'
import type { Body } from './engine/ephemeris'
import type { Match, MatchMode } from './engine/search'
import type { Entry } from './diary'

export type Tab = 'sky' | 'find' | 'diary' | 'science'
export interface Comparison { refJd: number; refTitle: string; match: Match; bodies: Body[]; mode: MatchMode }
export interface State {
  phase: 'loading' | 'ready' | 'error'
  selected: Body
  observer: Body
  trueDistances: boolean
  trueSizes: boolean
  follow: boolean
  view: 'space' | 'sky'
  constellations: boolean
  tab: Tab | null
  waiting: boolean
  notice: string
  compare: Comparison | null
  entries: Entry[]
  marks: Match[]
  sweep: [number, number] | null
  draft: boolean
  findFrom: string // entry id, or 'map'
  lab: string | null // the open experiment
}
let state: State = {
  phase: 'loading', selected: 'mars', observer: 'earth', trueDistances: false, trueSizes: false, follow: false, view: 'space', constellations: false,
  tab: 'sky', waiting: false, notice: '', compare: null, entries: [], marks: [], sweep: null, draft: false, findFrom: 'map', lab: null,
}
const subs = new Set<() => void>()
export const get = () => state
export function set(p: Partial<State>) {
  state = { ...state, ...p }
  subs.forEach((f) => f())
}
export const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))
export const useStore = <T,>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state))

let timer = 0
export function notify(text: string) {
  set({ notice: text })
  clearTimeout(timer)
  timer = window.setTimeout(() => set({ notice: '' }), 6000)
}
