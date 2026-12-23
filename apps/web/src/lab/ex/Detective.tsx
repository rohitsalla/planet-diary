import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { boxAt, noiseOf, oddEven, search, stack, steady, type Curve, type Dip } from '../../engine/lightcurve'
import { starlight } from '../data'
import { Facts, Loading, num, Pick, Slider, TRUE, useLoad, useScene } from '../parts'
import { Plot } from '../plot'
import type { Stage } from '../stage'

const R_SUN_EARTH = 109.1, A = Math.log(0.7), B = Math.log(45), breathe = () => new Promise<void>((r) => setTimeout(r))
export default function Detective({ stage }: { stage: Stage }) {
  const all = useLoad(starlight)
  return (
    <>
      <p className="quiet">A planet crossing its star dims it slightly, again and again. Find the rhythm in four years of real measurements.</p>
      {Array.isArray(all) ? <Case stage={stage} all={all} /> : <Loading of={all} />}
    </>
  )
}
function Case({ stage, all }: { stage: Stage; all: Curve[] }) {
  const [i, setI] = useState(0), [q, setQ] = useState(Math.log(5)), [scan, setScan] = useState<{ done: number; best: Dip | null; power: [number, number][] } | null>(null), [open, setOpen] = useState(false)
  const c = all[i], P = Math.exp(q), noise = useMemo(() => noiseOf(c), [c]), dip = useMemo(() => boxAt(c, P, noise), [c, P, noise]), sure = useMemo(() => steady(c, dip), [c, dip]), found = sure > 24, oe = useMemo(() => (found ? oddEven(c, dip) : null), [found, c, dip])
  const job = useRef(0), high = useRef(0)
  useEffect(() => () => { job.current++ }, [])
  useEffect(() => stage.view({ pos: [1.2, -7.4, 5.6], target: [0, 0, 0.3], min: 2, max: 24 }), [stage])
  const mesh = useRef<{ geo: THREE.BufferGeometry; row: THREE.Line; tag: { at: number[]; text: string; strong: boolean } } | null>(null), C = 200, R = 72
  useScene(stage, () => {
    stage.galaxy(0.3); stage.cine.glow(0.22, 0.9)
    const g = new THREE.BufferGeometry(), idx: number[] = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(C * R * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C * R * 3), 3))
    for (let r = 1; r < R; r++) for (let k = 1; k < C; k++) { const a = r * C + k; idx.push(a, a - 1, a - C, a - 1, a - C - 1, a - C) }
    g.setIndex(idx); stage.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))).frustumCulled = false
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(C * 3), 3)); const row = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xffd18a })); row.frustumCulled = false; stage.add(row)
    const tag = { at: [0, -2.9, 0.5], text: 'All of them averaged', strong: true }; stage.labels.push(tag, { at: [-3.6, 2.1, 0], text: 'Later laps' }, { at: [-3.6, -2.1, 0], text: 'First laps' })
    mesh.current = { geo: g, row, tag }; draw(); return
  }, [c])
  const draw = () => {
    const m = mesh.current; if (!m) return
    const { rows, mean } = stack(c, P, C, R), p = m.geo.attributes.position.array as Float32Array, k = m.geo.attributes.color.array as Float32Array, l = m.row.geometry.attributes.position.array as Float32Array, sorted = [...mean].sort((a, b) => a - b), depth = Math.max(noise * (i === 2 ? 0.25 : 1.4), -sorted[Math.floor(C * 0.006)]), off = Math.round(((dip.epoch / P) % 1) * C) - C / 2, n = rows.length
    for (let r = 0; r < R; r++) for (let x = 0; x < C; x++) {
      const src = rows[Math.min(n - 1, Math.floor((r / R) * n))], v = (src?.[(x + off + 2 * C) % C] ?? 0) / Math.max(depth, noise * 0.9), h = Math.max(-1.5, Math.min(0.8, v)), a = 3 * (r * C + x)
      p[a] = (x / (C - 1) - 0.5) * 7; p[a + 1] = (r / (R - 1) - 0.5) * 4; p[a + 2] = -h * 0.75
      const d = Math.max(0, -h); k[a] = 0.05 + d * 0.9 + Math.max(0, h) * 0.1; k[a + 1] = 0.1 + d * 0.38 + Math.max(0, h) * 0.22; k[a + 2] = 0.3 + Math.max(0, h) * 0.5 - Math.min(0.24, d * 0.3)
    }
    for (let x = 0; x < C; x++) { l[3 * x] = (x / (C - 1) - 0.5) * 7; l[3 * x + 1] = -2.7; l[3 * x + 2] = Math.max(-1.8, Math.min(1, mean[(x + off + 2 * C) % C] / depth)) * -0.75 }
    m.geo.attributes.position.needsUpdate = m.geo.attributes.color.needsUpdate = m.row.geometry.attributes.position.needsUpdate = true; stage.dirty = true
  }
  useEffect(draw)
  const hunt = async () => {
    const me = ++job.current; high.current = 0; setScan({ done: 0, best: null, power: [] })
    const r = await search(c, 0.7, 45, async (done, best) => { if (performance.now() - high.current > 90) { high.current = performance.now(); if (me === job.current) { setScan({ done, best, power: [] }); setQ(Math.log(best.period)) } await breathe() } if (me !== job.current) throw new Error('left') }).catch(() => null)
    if (r && me === job.current) { setScan({ done: 1, best: r.best, power: r.power }); setQ(Math.log(r.best.period)) }
  }
  const pick = (k: number) => { job.current++; setI(k); setScan(null); setOpen(false); setQ(Math.log(5)) }
  const half = found && oe && Math.min(oe[0], oe[1]) < 0.3 * Math.max(oe[0], oe[1]), wide = Math.sqrt(dip.depth) * c.r * R_SUN_EARTH, stars = found && (dip.depth > 0.04 || (oe && Math.abs(oe[0] - oe[1]) > 0.12 * dip.depth && dip.depth > 0.01)), top = scan?.power.length ? Math.max(...scan.power.map((p) => p[1])) : 1
  return (
    <>
      <Pick legend="Star" value={i} options={all.map((x, k) => [k, open ? x.name : `Star ${k + 1}`])} onChange={pick} />
      <Slider label="Try a rhythm" value={q} min={A} max={B} step={0.0001} text={`every ${num(P, 4)} days`} onChange={(v) => { job.current++; setQ(v); setScan((s) => (s?.done === 1 ? s : null)) }} />
      <div className="row"><button className="btn" aria-label="A little shorter" onClick={() => setQ(q - 0.0002)}>−</button><button className="btn" aria-label="A little longer" onClick={() => setQ(q + 0.0002)}>+</button><button className="btn primary" disabled={!!scan && scan.done < 1} onClick={() => void hunt()}>{scan && scan.done < 1 ? `Searching ${num(scan.done * 100)}%` : 'Search every rhythm'}</button></div>
      <div aria-live="polite"><p className="big">{!found ? (sure > 15 ? 'Something faint, but not certain' : 'No steady dip at this rhythm') : half ? 'Close: this is half the true rhythm' : stars ? 'Something large passes in front' : `A planet, about ${num(wide, wide < 3 ? 1 : 0)} Earths wide`}</p>
        <p>{!found ? 'When the rhythm is right, the dips from every lap line up into a straight ridge.' : half ? 'Only every other lap shows a dip, so the real gap is twice as long.' : stars ? 'Too deep for a planet. These are two stars circling each other, the most common false alarm in planet hunting.' : `The star dims by ${num(dip.depth * 100, dip.depth < 0.001 ? 3 : 2)}% for ${num(dip.hours, 1)} hours each time.`}</p></div>
      {scan && scan.power.length > 0 && <Plot title="How clearly each rhythm shows" label={`Strongest at ${num(scan.best!.period, 4)} days.`} series={[{ pts: scan.power, color: TRUE, fill: true, width: 1.5 }]} x={[A, B]} y={[0, top * 1.08]} xt={[1, 3, 10, 30].map((d) => [Math.log(d), `${d} ${d === 1 ? 'day' : 'days'}`])} yt={[[0, '0'], [top, num(top)]]} now={q} read={(x) => `Every ${num(Math.exp(x), 2)} days`} note="The other peaks are echoes at half, double and triple the true rhythm, or other planets. Click to try one." pick={(x) => { const n = scan.power.filter((p) => Math.abs(p[0] - x) < 0.05).reduce((a, b) => (b[1] > a[1] ? b : a), [x, 0]); setQ(n[0]) }} />}
      {found && oe && <Facts rows={[['How steady the dips are', `${num(sure)} × chance`], ['Odd laps dim by', `${num(oe[0] * 100, 3)}%`], ['Even laps dim by', `${num(oe[1] * 100, 3)}%`]]} />}
      {open ? <div><h3>{c.name}</h3><p>{c.star}</p><Facts rows={c.truth.map((t) => [t[0], `${num(t[1], 4)} days`])} />{c.truth.map((t) => <p key={t[0]} className="quiet small">{t[2]}</p>)}</div> : <button className="btn" onClick={() => setOpen(true)}>Show what astronomers found</button>}
      <p className="quiet small">Real brightness measured by NASA’s <a href="https://archive.stsci.edu/missions-and-data/kepler" target="_blank" rel="noreferrer">Kepler</a> between 2009 and 2013, with slow drifts removed and averaged to about an hour. Each row of the landscape is one or more laps, and higher means dimmer. Star 3 is the hard one: its planet is far too faint to see in any single lap.</p>
    </>
  )
}
