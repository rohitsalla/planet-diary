import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BODIES } from '../bodies'
import type { Body } from '../engine/ephemeris'
import { formatDate, formatTime, formatWeekday } from '../engine/time'
import { runtime, SPEEDS, status, useTick } from '../runtime'
import { get, notify, set, useStore, type Tab } from '../store'
import { Catch } from './Catch'
import { Compare } from './Compare'
import { DiaryPanel } from './DiaryPanel'
import { FindPanel } from './FindPanel'
import { SciencePanel } from './SciencePanel'
import { SkyPanel } from './SkyPanel'
import { TimeBar } from './TimeBar'

const Lab = lazy(() => import('../lab/Lab'))
const TABS: [Tab, string][] = [['sky', 'Planets'], ['find', 'Find again'], ['diary', 'Diary'], ['science', 'Science']]
const OBSERVERS: Body[] = ['earth', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']

export function App() {
  const phase = useStore((s) => s.phase)
  if (phase === 'ready') return <Main />
  return (
    <main className="splash">
      <h1>Planet Diary</h1>
      {phase === 'loading' ? <p role="status">Placing the planets…</p> : (
        <><p role="alert">The planet data couldn’t be loaded. Check your connection, then try again.</p><button className="btn primary" onClick={() => void runtime.start()}>Try again</button></>
      )}
    </main>
  )
}

function Main() {
  const tab = useStore((s) => s.tab), compare = useStore((s) => s.compare), notice = useStore((s) => s.notice), lab = useStore((s) => s.lab), waiting = useStore((s) => s.waiting)
  const space = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), strip = useRef<HTMLCanvasElement>(null)
  const [flat, setFlat] = useState(false)
  useEffect(() => {
    let off: (() => void) | null = null, gone = false
    runtime.mount(space.current!, over.current!, strip.current!).then((f) => { if (gone) f(); else off = f }, (e) => { console.error(e); setFlat(true) })
    return () => { gone = true; off?.() }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || get().compare || get().lab || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return
      if (e.key === ' ' && el.tagName !== 'BUTTON') runtime.toggle()
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') void runtime.step((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 30 : 1))
      else if (e.key === 'n') void runtime.now()
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return (
    <>
    <div className="app" inert={!!lab}>
      <div className="stage">
        <div className="space">
          <canvas ref={space} className="gl" aria-label="3D view of the Solar System. The Planets tab lists the same positions as text." role="img" />
          <canvas ref={over} className="over" aria-hidden="true" />
          {flat && <p className="nogl">This browser can’t show the 3D view. The sky band, the planet list and the search still work.</p>}
          <Hero />
          <Views />
          {waiting && <p className="waiting" role="status">Loading that era…</p>}
        </div>
        <Strip canvas={strip} />
        <TimeBar />
      </div>
      <aside className={tab ? 'panel open' : 'panel'}>
        <nav aria-label="Sections">
          {TABS.map(([id, name]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => set({ tab: tab === id && matchMedia('(max-width: 900px)').matches ? null : id })}>{name}</button>)}
        </nav>
        <div className="scroll">
          {tab === 'sky' && <SkyPanel />}
          {/* Kept mounted so a running search and its results survive a tab change. */}
          <div hidden={tab !== 'find'}><FindPanel /></div>
          {tab === 'diary' && <DiaryPanel />}
          {tab === 'science' && <SciencePanel />}
        </div>
      </aside>
      {notice && !lab && <p className="notice" role="status">{notice}</p>}
      {compare && <Compare c={compare} />}
    </div>
    {lab && <Catch lab={lab} cover><Suspense fallback={<div className="splash cover"><p role="status">Opening the lab…</p></div>}><Lab id={lab} /></Suspense></Catch>}
    </>
  )
}

function Hero() {
  const t = useTick()
  const how = t.travelling ? 'Travelling' : t.live ? 'Live' : t.playing ? SPEEDS[t.speed].name + (t.back ? ', backwards' : '') : 'Paused'
  const st = status(t.jd)
  const share = async () => {
    const url = runtime.link()
    try { await navigator.clipboard.writeText(url); notify('Link copied. It opens this date and view, and carries nothing from your diary.') }
    catch { prompt('Copy this link', url) }
  }
  return (
    <div className="hero">
      <h1>Planet Diary</h1>
      <p className="date"><span>{formatWeekday(t.jd)}</span>{formatDate(t.jd)}</p>
      <p className="clock"><b className={t.live ? 'live' : ''}>{how}</b> {formatTime(t.jd, t.live)} <span title={st.why}>{t.travelling ? 'Illustrative' : st.word}</span></p>
      <div className="row">
        <button className="btn primary" onClick={() => set({ lab: 'mission' })}>Open the lab</button>
        <button className="btn" onClick={() => set({ tab: 'diary', draft: true })}>Save this sky</button>
        <button className="btn" onClick={() => void share()}>Copy link</button>
      </div>
    </div>
  )
}

function Views() {
  const { view, observer, trueDistances, trueSizes, constellations } = { view: useStore((s) => s.view), observer: useStore((s) => s.observer), trueDistances: useStore((s) => s.trueDistances), trueSizes: useStore((s) => s.trueSizes), constellations: useStore((s) => s.constellations) }
  return (
    <>
      <div className="views" role="group" aria-label="View">
        <button aria-pressed={view === 'space'} onClick={() => set({ view: 'space' })}>Orbits</button>
        <button aria-pressed={view === 'sky'} onClick={() => set({ view: 'sky' })}>From {BODIES[observer].name}</button>
      </div>
      <div className="scale">
        {view === 'space' ? (
          <>
            <button className="btn" aria-pressed={trueDistances} onClick={() => set({ trueDistances: !trueDistances })}>True distances</button>
            <button className="btn" aria-pressed={trueSizes} onClick={() => set({ trueSizes: !trueSizes })}>True sizes</button>
            <button className="btn" aria-pressed={constellations} onClick={() => set({ constellations: !constellations })}>Constellations</button>
            <small>{trueDistances ? (trueSizes ? 'Everything to scale' : 'Globes enlarged') : trueSizes ? 'Distances squeezed, bodies shown as dots' : 'Distances squeezed, globes enlarged'}</small>
          </>
        ) : <small>Drag to look around. No ground or horizon is drawn.</small>}
      </div>
      <div className="zoom">
        <button className="btn" aria-label="Zoom in" onClick={() => runtime.space?.zoomBy(1.6)}>+</button>
        <button className="btn" aria-label="Zoom out" onClick={() => runtime.space?.zoomBy(1 / 1.6)}>−</button>
        <button className="btn reset" onClick={() => { if (view === 'space') set({ follow: false }); runtime.space?.recentre() }}>Reset</button>
      </div>
    </>
  )
}

function Strip({ canvas }: { canvas: React.RefObject<HTMLCanvasElement | null> }) {
  const observer = useStore((s) => s.observer)
  return (
    <section className="strip" aria-label="The band of sky the planets travel through">
      <canvas ref={canvas} role="img" aria-label="Band of sky with planets among the constellations" />
      <label><span>The sky from</span>
        <select value={observer} onChange={(e) => set({ observer: e.target.value as Body })}>{OBSERVERS.map((b) => <option key={b} value={b}>{BODIES[b].name}</option>)}</select>
      </label>
      <span className="compass">← East</span>
    </section>
  )
}
