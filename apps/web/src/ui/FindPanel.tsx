import { useEffect, useRef, useState } from 'react'
import { BODIES, MATCHABLE } from '../bodies'
import type { Body } from '../engine/ephemeris'
import type { Match, MatchMode, MatchResult } from '../engine/search'
import { formatDate, nowJd, yearOf } from '../engine/time'
import { EPH_BASE, runtime, useTick } from '../runtime'
import { set, useStore } from '../store'

const REACH = [100, 1000, 5000]
const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`)

export const offBy = (d: number) => `${d < 1 ? d.toFixed(2) : d.toFixed(1)}°`
export function closeness(d: number): string {
  if (d < 0.5) return 'Almost identical. The difference is less than the width of a full Moon.'
  if (d < 2) return 'Very close. You would struggle to tell them apart by eye.'
  if (d < 6) return 'Close. A few finger-widths at arm’s length away.'
  if (d < 15) return 'A family resemblance, about a fist at arm’s length off.'
  return 'Only loosely alike. This arrangement is rare in the span you searched.'
}
/** “Venus in the evening sky, Mars and Jupiter in the morning sky” */
export function seeing(jd: number, bodies: Body[]): string {
  const g = new Map<string, string[]>()
  for (const s of runtime.look(jd, 'earth', bodies)) if (s.vis) g.set(s.vis.short, [...(g.get(s.vis.short) ?? []), BODIES[s.body].name])
  return [...g].map(([k, v]) => `${list(v)} ${k.startsWith('up') || k.startsWith('in ') ? k : `in the ${k}`}`).join('; ')
}

export function FindPanel() {
  const t = useTick()
  const entries = useStore((s) => s.entries), from = useStore((s) => s.findFrom)
  const entry = entries.find((e) => e.id === from)
  const [bodies, setBodies] = useState<Body[]>(['venus', 'mars', 'jupiter'])
  const [mode, setMode] = useState<MatchMode>('shape')
  const [years, setYears] = useState(1000)
  const [gap, setGap] = useState(1)
  const [run, setRun] = useState<{ year: number; best: Match[] } | null>(null)
  const [out, setOut] = useState<(MatchResult & { refJd: number; title: string; bodies: Body[]; mode: MatchMode; years: number }) | null>(null)
  const [bad, setBad] = useState('')
  const worker = useRef<Worker | null>(null)
  const stop = () => { worker.current?.terminate(); worker.current = null; setRun(null); set({ sweep: null }) }
  useEffect(() => () => { worker.current?.terminate(); set({ sweep: null }) }, [])

  const refJd = entry?.jd ?? t.jd
  const go = () => {
    stop()
    setOut(null); setBad('')
    const start = Math.max(nowJd(), refJd + gap * 365.25), end = Math.min(runtime.jdMax, nowJd() + years * 365.2425)
    if (start >= end) return setBad(`That night is too close to the end of the span to look ahead. Choose a longer search or an earlier night.`)
    const title = entry?.title ?? 'The sky on the map'
    const w = (worker.current = new Worker(new URL('../engine/search.worker.ts', import.meta.url), { type: 'module' }))
    setRun({ year: yearOf(start), best: [] })
    set({ marks: [], sweep: [start, start] })
    w.onmessage = ({ data }) => {
      if (data.type === 'progress') { setRun({ year: yearOf(data.jd), best: data.best }); set({ sweep: [start, data.jd] }) }
      else if (data.type === 'done') {
        const r = data.result as MatchResult
        // Load what the result cards need before showing them.
        void Promise.all([refJd, ...r.matches.map((m) => m.jd)].map((j) => runtime.eph.ensure(j))).then(() => {
          stop()
          setOut({ ...r, refJd, title, bodies: [...bodies], mode, years })
          set({ marks: r.matches })
        }, () => { stop(); setBad('The search finished but its results couldn’t be downloaded. Try again.') })
      } else { stop(); setBad('The search stopped because part of the timeline couldn’t be downloaded. Check your connection and try again.') }
    }
    w.onerror = () => { stop(); setBad('The search couldn’t start in this browser. Try reloading the page.') }
    w.postMessage({ base: EPH_BASE(), query: { bodies, refJd, mode, from: start, to: end, gapDays: gap * 365.25 } })
  }
  const mb = (y: number) => Math.max(0.1, (runtime.eph.manifest.bytes.p + (bodies.includes('moon') ? runtime.eph.manifest.bytes.m : 0)) / 1e6 * (y / 5158))

  return (
    <div className="pane">
      <h2>Find my sky again</h2>
      <p>Choose a night and three bodies. We search the years ahead for the next times they line up the same way.</p>
      <form onSubmit={(e) => { e.preventDefault(); go() }}>
        <label className="field">The night
          <select value={entry ? from : 'map'} onChange={(e) => set({ findFrom: e.target.value })}>
            <option value="map">On the map now: {formatDate(t.jd)}</option>
            {entries.map((e) => <option key={e.id} value={e.id}>{e.title}, {formatDate(e.jd, 'short')}</option>)}
          </select>
        </label>
        <fieldset>
          <legend>Three bodies <span className="quiet">({bodies.length} chosen)</span></legend>
          <div className="chips">
            {MATCHABLE.map((b) => {
              const on = bodies.includes(b)
              return <button key={b} type="button" className="chip" aria-pressed={on} disabled={!on && bodies.length === 3} onClick={() => setBodies(on ? bodies.filter((x) => x !== b) : MATCHABLE.filter((x) => x === b || bodies.includes(x)))}>
                <i style={{ background: BODIES[b].color }} />{BODIES[b].name}</button>
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend>What should match</legend>
          <label className="radio"><input type="radio" name="mode" checked={mode === 'shape'} onChange={() => setMode('shape')} /><span><b>The triangle they make</b><small>Same gaps between them, anywhere in the sky. It may be turned or mirrored.</small></span></label>
          <label className="radio"><input type="radio" name="mode" checked={mode === 'place'} onChange={() => setMode('place')} /><span><b>Their places among the stars</b><small>Each one back in front of the same stars. Much rarer.</small></span></label>
        </fieldset>
        <div className="two">
          <label className="field">Look ahead
            <select value={years} onChange={(e) => setYears(Number(e.target.value))}>{REACH.map((y) => <option key={y} value={y}>{y.toLocaleString('en')} years ({mb(y).toFixed(mb(y) < 1 ? 1 : 0)} MB)</option>)}</select>
          </label>
          <label className="field">Keep results apart
            <select value={gap} onChange={(e) => setGap(Number(e.target.value))}><option value={1}>1 year</option><option value={10}>10 years</option><option value={100}>100 years</option></select>
          </label>
        </div>
        {run ? (
          <div className="running" role="status">
            <p>Searching <strong>{run.year}</strong>{run.best[0] && <>, best so far {offBy(run.best[0].score)} off</>}</p>
            <button type="button" className="btn" onClick={stop}>Stop</button>
          </div>
        ) : <button className="btn primary wide" disabled={bodies.length !== 3}>{bodies.length === 3 ? 'Find my sky again' : 'Choose three bodies'}</button>}
        {bad && <p className="bad" role="alert">{bad}</p>}
      </form>
      {out && (
        <section className="results" aria-live="polite">
          <h3>{out.matches.length ? `Closest to ${formatDate(out.refJd)}` : 'No return found'}</h3>
          {!out.matches.length && <p>These bodies never came back close to that arrangement in the next {out.years.toLocaleString('en')} years. Try a longer search or other bodies.</p>}
          {out.matches.map((m, i) => (
            <article key={m.jd} className="result">
              <h4>{formatDate(m.jd)}</h4>
              <p><strong>{offBy(m.score)} off.</strong> {closeness(m.score)}</p>
              <p className="quiet">{seeing(m.jd, out.bodies)}.</p>
              <div className="row">
                <button className={`btn ${i === 0 ? 'primary' : ''}`} onClick={() => set({ compare: { refJd: out.refJd, refTitle: out.title, match: m, bodies: out.bodies, mode: out.mode } })}>Compare</button>
                <button className="btn" onClick={() => { set({ view: 'sky', observer: 'earth', selected: out.bodies[0] }); void runtime.jump(m.jd) }}>Go there</button>
              </div>
            </article>
          ))}
          {!!out.matches.length && <p className="quiet small">Each date is the moment of closest match. Searched {out.years.toLocaleString('en')} years with no gaps: a match more than {out.resolutionDeg}° better cannot have been missed. “Off” is the typical (root-mean-square) difference in {out.mode === 'shape' ? 'the three gaps' : 'the three positions'}.</p>}
        </section>
      )}
    </div>
  )
}
