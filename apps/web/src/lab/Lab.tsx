import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type LazyExoticComponent } from 'react'
import { runtime } from '../runtime'
import { Catch } from '../ui/Catch'
import { notify, set, useStore } from '../store'
import { quality, setQuality, type Quality } from '../view/cinema'
import './lab.css'
import { Stage } from './stage'

export type Exp = ComponentType<{ stage: Stage }>
const load = (f: () => Promise<{ default: Exp }>): LazyExoticComponent<Exp> => lazy(f)
type Kind = 'live' | 'real' | 'sim' | 'fiction'
const KIND: Record<Kind, string> = { live: 'Live measurements', real: 'Real data and calculated positions', sim: 'Simulation of real physics', fiction: 'Imagined, following real physics' }
export const EXPERIMENTS: [string, string, LazyExoticComponent<Exp>, string, Kind][] = [
  ['mission', 'Mission control', load(() => import('./ex/Mission')), 'Live now', 'live'],
  ['tonight', 'What’s up tonight', load(() => import('./ex/Tonight')), 'Live now', 'real'],
  ['blackhole', 'Black hole', load(() => import('./ex/BlackHole')), 'Deep space', 'sim'],
  ['flight', 'Near light speed', load(() => import('./ex/Flight')), 'Deep space', 'sim'],
  ['lookback', 'Looking back in time', load(() => import('./ex/Lookback')), 'Deep space', 'real'],
  ['transits', 'Other worlds', load(() => import('./ex/Transits')), 'Deep space', 'real'],
  ['belt', 'Asteroid belt', load(() => import('./ex/Belt')), 'Deep space', 'real'],
  ['time', 'Time machine', load(() => import('./ex/TimeMachine')), 'Time', 'sim'],
  ['crash', 'When galaxies collide', load(() => import('./ex/Crash')), 'Time', 'sim'],
  ['detective', 'Hunt for planets', load(() => import('./ex/Detective')), 'Work with real data', 'real'],
  ['spectra', 'Read the starlight', load(() => import('./ex/Starlight')), 'Work with real data', 'real'],
  ['waves', 'Ripples in space', load(() => import('./ex/Waves')), 'Work with real data', 'real'],
  ['pictures', 'Telescope pictures', load(() => import('./ex/Pictures')), 'Work with real data', 'real'],
  ['finds', 'What the data says', load(() => import('./ex/Finds')), 'Find patterns', 'real'],
  ['flowers', 'Orbit flowers', load(() => import('./ex/Flowers')), 'Find patterns', 'real'],
  ['cycles', 'Cycle hunter', load(() => import('./ex/Cycles')), 'Find patterns', 'real'],
  ['guess', 'Beat the pattern', load(() => import('./ex/Guess')), 'Find patterns', 'real'],
  ['cloud', 'Every sky at once', load(() => import('./ex/Cloud')), 'Find patterns', 'real'],
  ['eclipses', 'Eclipses', load(() => import('./ex/Eclipses')), 'Predict', 'real'],
  ['voyage', 'Plan a mission', load(() => import('./ex/Voyage')), 'Predict', 'real'],
  ['deflect', 'Save the Earth', load(() => import('./ex/Deflect')), 'Predict', 'sim'],
  ['meet', 'Planet meetings', load(() => import('./ex/Meet')), 'Predict', 'real'],
  ['hidden', 'Hidden planet', load(() => import('./ex/Hidden')), 'Predict', 'real'],
  ['whatif', 'What if?', load(() => import('./ex/WhatIf')), 'Predict', 'sim'],
  ['wormhole', 'Through a wormhole', load(() => import('./ex/Wormhole')), 'Imagine', 'fiction'],
  ['build', 'Build a world', load(() => import('./ex/Builder')), 'Imagine', 'fiction'],
  ['civs', 'Are we alone?', load(() => import('./ex/Civs')), 'Imagine', 'fiction'],
  ['message', 'Decode a message', load(() => import('./ex/Message')), 'Imagine', 'fiction'],
  ['certificate', 'Cosmic birth certificate', load(() => import('./ex/Certificate')), 'Your place in it', 'real'],
  ['birthsky', 'Your birth sky', load(() => import('./ex/BirthSky')), 'Your place in it', 'real'],
  ['life', 'Your life in orbits', load(() => import('./ex/Life')), 'Your place in it', 'real'],
  ['light', 'Your light', load(() => import('./ex/Light')), 'Your place in it', 'real'],
]
const read = (): string[] => { try { const v = JSON.parse(localStorage.getItem('visited') ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
const GROUPS = [...new Set(EXPERIMENTS.map((e) => e[3]))]

export default function Lab({ id }: { id: string }) {
  const [, name, Body, , kind] = EXPERIMENTS.find((e) => e[0] === id) ?? EXPERIMENTS[0]
  const cv = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), title = useRef<HTMLHeadingElement>(null)
  const [stage, setStage] = useState<Stage | null>(null), [flat, setFlat] = useState(false), [look, setLook] = useState<Quality>(quality)
  const [been, setBeen] = useState(read), count = EXPERIMENTS.filter((e) => been.includes(e[0])).length
  useEffect(() => { const t = setTimeout(() => setBeen((b) => { if (b.includes(id)) return b; const n = [...b, id]; try { localStorage.setItem('visited', JSON.stringify(n)) } catch { /* private window: forgotten on closing */ } return n }), 4000); return () => clearTimeout(t) }, [id])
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
            {EXPERIMENTS.filter((e) => e[3] === g).map((e) => <button key={e[0]} aria-current={e[0] === id ? 'page' : undefined} onClick={() => set({ lab: e[0] })}>{e[1]}{been.includes(e[0]) && <i title="Explored" aria-label=", explored">✓</i>}</button>)}
          </section>
        ))}
        <p className="quiet small">{count === EXPERIMENTS.length ? 'You have explored all of it' : `${count} of ${EXPERIMENTS.length} explored`}</p>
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
        <p className={`kind ${kind}`}>{KIND[kind]}</p>
        {stage && <Catch lab={id}><Suspense fallback={<p className="quiet" role="status">Opening…</p>}><Body key={look} stage={stage} /></Suspense></Catch>}
        <div className="field gfx"><label htmlFor="gfx">Graphics</label>
          <select id="gfx" value={look} onChange={(e) => { const q = e.target.value as Quality; setQuality(q); setLook(q) }}>
            <option value="auto">Automatic</option><option value="full">Best</option><option value="light">Light, saves battery</option>
          </select>
        </div>
      </div>
      {notice && <p className="notice" role="status">{notice}</p>}
    </div>
  )
}
