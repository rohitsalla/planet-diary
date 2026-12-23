import { useEffect, useMemo, useRef, useState } from 'react'
import { BODIES } from '../bodies'
import { newId, saveDiary } from '../diary'
import { separations } from '../engine/search'
import { angle, astrometric, toEcliptic } from '../engine/sky'
import { formatDate, formatTime } from '../engine/time'
import { runtime } from '../runtime'
import { get, notify, set, type Comparison } from '../store'
import { comparisonFit, drawComparison } from '../view/compareChart'
import { closeness, offBy, seeing } from './FindPanel'

export function Compare({ c }: { c: Comparison }) {
  const dlg = useRef<HTMLDialogElement>(null), cv = useRef<HTMLCanvasElement>(null)
  const [split, setSplit] = useState(0.5)
  const [ready, setReady] = useState(false)
  const [saved, setSaved] = useState(false)
  const close = () => set({ compare: null })
  useEffect(() => {
    dlg.current?.showModal()
    void Promise.all([runtime.eph.ensure(c.refJd), runtime.eph.ensure(c.match.jd)]).then(() => setReady(true), () => { notify('That night couldn’t be downloaded. Try again.'); close() })
  }, [c])
  const skies = useMemo(() => {
    if (!ready) return null
    const at = (jd: number) => ({ jd, dirs: c.bodies.map((b) => toEcliptic(astrometric(runtime.eph, b, jd).u)) })
    return { a: at(c.refJd), b: at(c.match.jd) }
  }, [ready, c])
  useEffect(() => {
    if (!skies || !cv.current) return
    const draw = () => cv.current && drawComparison(cv.current, runtime.catalog, skies.a, skies.b, c.bodies, c.mode, split)
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(cv.current)
    return () => ro.disconnect()
  }, [skies, split, c])
  const rows = useMemo(() => {
    if (!skies) return []
    if (c.mode === 'place') return c.bodies.map((b, i) => ({ name: BODIES[b].name, a: 0, b: 0, d: angle(skies.a.dirs[i], skies.b.dirs[i]) }))
    const a = separations(skies.a.dirs), b = separations(skies.b.dirs), n = c.bodies.map((x) => BODIES[x].name)
    return [[0, 1], [0, 2], [1, 2]].map(([i, j], k) => ({ name: `${n[i]} to ${n[j]}`, a: a[k], b: b[k], d: Math.abs(a[k] - b[k]) }))
  }, [skies, c])
  const flipped = skies && comparisonFit(skies.a, skies.b, c.mode).mirrored
  const save = () => {
    const ok = saveDiary([...get().entries, {
      id: newId(), kind: 'prediction', title: `${c.refTitle}, again`, note: '', place: '', jd: c.match.jd, zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      observer: 'earth', bodies: c.bodies, glyph: runtime.glyph(c.match.jd), model: `DE441 pack ${runtime.eph.manifest.pack_sha256.slice(0, 12)}`, created: new Date().toISOString(),
      match: { refTitle: c.refTitle, refJd: c.refJd, score: c.match.score, mode: c.mode },
    }])
    setSaved(true)
    notify(ok ? 'Saved to your diary as a prediction. Come back that night and write what you saw.' : 'Added for now, but this browser won’t store it. Export your diary to keep it.')
  }
  return (
    <dialog ref={dlg} className="compare" onClose={close} aria-label="Compare two skies">
      <header>
        <div><small>{c.refTitle}</small><strong>{formatDate(c.refJd)}</strong></div>
        <button className="btn" onClick={() => dlg.current?.close()}>Close</button>
        <div className="right"><small>{offBy(c.match.score)} off</small><strong>{formatDate(c.match.jd)}</strong></div>
      </header>
      <div className="chart">
        <canvas ref={cv} />
        <input type="range" min={0} max={1} step={0.005} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Slide between the two nights" />
        <i className="handle" style={{ left: `${split * 100}%` }} aria-hidden="true">‹ ›</i>
      </div>
      <div className="facts">
        <div>
          <p>{closeness(c.match.score)} {flipped && 'The match is a mirror image of your sky, so the dotted outline won’t line up.'}</p>
          <p className="quiet">That night, at {formatTime(c.match.jd)}: {skies && seeing(c.match.jd, c.bodies)}. The dotted triangle is your saved sky{c.mode === 'shape' ? ', and the match is turned to line up with it' : ''}.</p>
          <div className="row">
            <button className="btn primary" disabled={saved || !ready} onClick={save}>{saved ? 'Saved' : 'Save to diary'}</button>
            <button className="btn" onClick={() => { set({ view: 'sky', observer: 'earth', selected: c.bodies[0] }); void runtime.jump(c.match.jd); dlg.current?.close() }}>Go there</button>
          </div>
        </div>
        <table>
          <thead><tr><th>{c.mode === 'shape' ? 'Gap' : 'Body'}</th>{c.mode === 'shape' && <><th>Then</th><th>Match</th></>}<th>{c.mode === 'shape' ? 'Difference' : 'Moved by'}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}</td>{c.mode === 'shape' && <><td>{r.a.toFixed(1)}°</td><td>{r.b.toFixed(1)}°</td></>}<td>{r.d.toFixed(2)}°</td></tr>)}</tbody>
        </table>
      </div>
    </dialog>
  )
}
