import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type LazyExoticComponent } from 'react'
import { runtime } from '../runtime'
import { Catch } from '../ui/Catch'
import { notify, set, useStore } from '../store'
import './lab.css'
import { Stage } from './stage'

export type Exp = ComponentType<{ stage: Stage }>
const load = (f: () => Promise<{ default: Exp }>): LazyExoticComponent<Exp> => lazy(f)
export const EXPERIMENTS: [string, string, LazyExoticComponent<Exp>, string][] = [
  ['flowers', 'Orbit flowers', load(() => import('./ex/Flowers')), 'Find patterns'],
  ['cycles', 'Cycle hunter', load(() => import('./ex/Cycles')), 'Find patterns'],
  ['guess', 'Beat the pattern', load(() => import('./ex/Guess')), 'Find patterns'],
  ['cloud', 'Every sky at once', load(() => import('./ex/Cloud')), 'Find patterns'],
  ['meet', 'Planet meetings', load(() => import('./ex/Meet')), 'Predict'],
  ['hidden', 'Hidden planet', load(() => import('./ex/Hidden')), 'Predict'],
  ['whatif', 'What if?', load(() => import('./ex/WhatIf')), 'Predict'],
  ['birthsky', 'Your birth sky', load(() => import('./ex/BirthSky')), 'Your place in it'],
  ['life', 'Your life in orbits', load(() => import('./ex/Life')), 'Your place in it'],
  ['light', 'Your light', load(() => import('./ex/Light')), 'Your place in it'],
]
const GROUPS = [...new Set(EXPERIMENTS.map((e) => e[3]))]

export default function Lab({ id }: { id: string }) {
  const [, name, Body] = EXPERIMENTS.find((e) => e[0] === id) ?? EXPERIMENTS[0]
  const cv = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), title = useRef<HTMLHeadingElement>(null)
  const [stage, setStage] = useState<Stage | null>(null), [flat, setFlat] = useState(false)
  const notice = useStore((s) => s.notice)
  useEffect(() => {
    let s: Stage | null = null
    try { s = new Stage(cv.current!, over.current!, runtime.catalog); setStage(s) } catch (e) { console.error(e); setFlat(true) }
    return () => { setStage(null); s?.destroy() }
  }, [])
  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [id])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') set({ lab: null }) }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const share = async () => {
    const url = `${location.origin}${location.pathname}#lab=${id}`
    try { await navigator.clipboard.writeText(url); notify('Link copied. It opens this experiment.') } catch { prompt('Copy this link', url) }
  }
  return (
    <div className="lab" role="dialog" aria-modal="true" aria-label="Lab">
      <header>
        <h1>Lab</h1>
        <select aria-label="Experiment" value={id} onChange={(e) => set({ lab: e.target.value })}>
          {GROUPS.map((g) => <optgroup key={g} label={g}>{EXPERIMENTS.filter((e) => e[3] === g).map((e) => <option key={e[0]} value={e[0]}>{e[1]}</option>)}</optgroup>)}
        </select>
        <span />
        <button className="btn" onClick={() => void share()}>Copy link</button>
        <button className="btn primary" onClick={() => set({ lab: null })}>Back to the map</button>
      </header>
      <nav aria-label="Experiments">
        {GROUPS.map((g) => (
          <section key={g}><h2>{g}</h2>
            {EXPERIMENTS.filter((e) => e[3] === g).map((e) => <button key={e[0]} aria-current={e[0] === id ? 'page' : undefined} onClick={() => set({ lab: e[0] })}>{e[1]}</button>)}
          </section>
        ))}
      </nav>
      <div className="labstage">
        <canvas ref={cv} role="img" aria-label={`3D view: ${name}. The panel beside it gives the results as text.`} />
        <canvas ref={over} className="over" aria-hidden="true" />
        {flat && <p className="nogl">This browser can’t show 3D graphics, so the lab can’t run here.</p>}
        <div className="labzoom">
          <button className="btn" aria-label="Zoom in" onClick={() => stage?.zoom(1.35)}>+</button>
          <button className="btn" aria-label="Zoom out" onClick={() => stage?.zoom(1 / 1.35)}>−</button>
          <button className="btn" onClick={() => stage?.recentre()}>Reset</button>
        </div>
      </div>
      <div className="labpanel" key={id}>
        <h2 ref={title} tabIndex={-1}>{name}</h2>
        {stage && <Catch lab={id}><Suspense fallback={<p className="quiet" role="status">Opening…</p>}><Body stage={stage} /></Suspense></Catch>}
      </div>
      {notice && <p className="notice" role="status">{notice}</p>}
    </div>
  )
}
