import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { BODIES } from '../../bodies'
import type { Body } from '../../engine/ephemeris'
import { findMeetings, FIVE, rank, skyLon, stretch, YEAR, type Meeting } from '../../engine/patterns'
import { AU, DEG, sightline, toEcliptic } from '../../engine/sky'
import { formatDate, formatTime, nowJd } from '../../engine/time'
import { runtime } from '../../runtime'
import { patterns } from '../data'
import { Facts, goToMap, Loading, num, Pick, useLoad, useScene, zodiac } from '../parts'
import type { Stage } from '../stage'

const PAIR: Body[] = ['moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
export default function Meet({ stage }: { stage: Stage }) {
  const [mode, setMode] = useState<'pair' | 'five'>('pair'), [jd, setJd] = useState(() => runtime.jd)
  const [a, setA] = useState<Body>('jupiter'), [b, setB] = useState<Body>('saturn')
  const meta = useLoad(patterns)
  const cast = useMemo<Body[]>(() => (mode === 'pair' ? [a, b] : FIVE), [mode, a, b])
  const [now, setNow] = useState<{ arc: number; lons: number[]; jd: number; cast: Body[] } | null>(null)
  useEffect(() => stage.view({ pos: [0, -4, 3.5], min: 0.6, max: 12 }), [stage])
  const error = useScene(stage, async (alive) => {
    const { eph } = runtime, o = new Float64Array(6)
    await eph.ensure(jd - 1, jd + 1)
    if (!alive()) return
    eph.state('earth', jd, o)
    const lons = cast.map((x) => skyLon(eph, x, jd)), arc = stretch(lons)
    stage.circle(2, '#8e9bd0'); zodiac(stage, 2)
    stage.ball('earth', 0.09); stage.labels.push({ at: [0, 0, 0], text: 'Earth', strong: true })
    const all = new Set<Body>(['sun', ...cast])
    for (const x of all) {
      const { u, km } = sightline(eph, x, jd, o), d = toEcliptic(u), r = x === 'moon' ? 0.28 : 0.72 * Math.min(2.6, (km / AU) ** 0.32)
      const at: [number, number, number] = [d[0] * r, d[1] * r, d[2] * r]
      stage.ball(x, x === 'sun' ? 0.09 : x === 'jupiter' ? 0.08 : x === 'saturn' ? 0.065 : 0.045, at)
      stage.labels.push({ at, text: BODIES[x].name, strong: cast.includes(x) })
      if (cast.includes(x)) stage.line([0, 0, 0, d[0] * 2, d[1] * 2, d[2] * 2], BODIES[x].color, { width: 1.8, opacity: 0.85 })
      stage.tips.push({ at, text: `${BODIES[x].name}\n${num(km / AU, x === 'moon' ? 4 : 2)} AU away` })
    }
    // The wedge of sky that holds them all.
    const s = [...lons].sort((p, q) => p - q)
    let from = s[0], gap = s[0] + 360 - s[s.length - 1]
    for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] > gap) { gap = s[i] - s[i - 1]; from = s[i] }
    if (arc < 180) {
      const m = stage.add(new THREE.Mesh(new THREE.CircleGeometry(2, 64, from / DEG, Math.max(0.004, arc / DEG)), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })))
      m.position.z = -0.002
    }
    setNow({ arc, lons, jd, cast })
  }, [jd, cast])
  return (
    <>
      <p className="quiet">When planets meet in our sky they only line up from Earth. In space they stay far apart. Directions here are exact; distances are squeezed.</p>
      <Pick legend="Look for" value={mode} options={[['pair', 'Two meeting'], ['five', 'All five together']]} onChange={setMode} />
      {mode === 'pair' ? <Pairs {...{ a, b, setA, setB, jd, setJd }} /> : (
        meta && meta !== 'failed' ? (
          <>
            {now && now.cast === cast && (() => { const p = rank(now.arc, meta.rarity.arc, meta.rarity.p); return (
              <>
                <p className="big">{p < 1e-5 ? 'Among the very tightest nights in 5,000 years' : p < 0.2 ? `This tight or tighter: 1 night in ${num(1 / p)}` : 'An ordinary spread'}</p>
                <Facts rows={[['Date', formatDate(now.jd, 'short')], ['Stretch of sky holding all five', `${num(now.arc, 1)}°`], ['Nights with a tighter group', p < 0.01 ? `${num(p * 100, 3)}%` : `${num(p * 100, 0)}%`]]} />
              </>) })()}
            <div className="row"><button className="btn" onClick={() => setJd(nowJd())}>Tonight</button><button className="btn" onClick={() => goToMap(jd)}>See this date on the map</button></div>
            <h3>The 12 tightest groups, 1900 to 7026</h3>
            <div className="picks">{meta.gatherings.map((g) => <button key={g.jd} aria-pressed={Math.abs(jd - g.jd) < 1} onClick={() => setJd(g.jd)}><b>{formatDate(g.jd)}</b><small>within {num(g.arc, 1)}°</small></button>)}</div>
            <p className="quiet small">Mercury, Venus, Mars, Jupiter and Saturn, measured along the zodiac on all {num(meta.rarity.nights)} nights. A tight group can still be lost in the Sun’s glare.</p>
          </>
        ) : <Loading of={meta} />
      )}
      {error && <p className="bad">{error}</p>}
    </>
  )
}

function Pairs({ a, b, setA, setB, jd, setJd }: { a: Body; b: Body; setA: (b: Body) => void; setB: (b: Body) => void; jd: number; setJd: (n: number) => void }) {
  const moon = a === 'moon' || b === 'moon'
  const [years, setYears] = useState(100), [under, setUnder] = useState(10), [list, setList] = useState<Meeting[] | null | 'failed'>(null)
  const job = useRef(0), span = moon ? Math.min(years, 2) : years
  useEffect(() => {
    const me = ++job.current, from = runtime.tick.live ? nowJd() : runtime.jd
    setList(null)
    const t = setTimeout(() => {
      findMeetings(runtime.eph, a, b, from, Math.min(runtime.jdMax - 2, from + span * YEAR), under).then((m) => { if (me === job.current) { setList(m); if (m.length) setJd(m[0].jd) } }, () => { if (me === job.current) setList('failed') })
    }, 30)
    return () => { clearTimeout(t); job.current++ }
  }, [a, b, span, under])
  const best = Array.isArray(list) && list.length ? list.reduce((p, q) => (q.gap < p.gap ? q : p)) : null
  const sel = (l: string, v: Body, no: Body, f: (b: Body) => void) => <label className="field">{l}<select value={v} onChange={(e) => f(e.target.value as Body)}>{PAIR.filter((x) => x !== no).map((x) => <option key={x} value={x}>{BODIES[x].name}</option>)}</select></label>
  const gap = (g: number) => (g < 1 ? `${num(g * 60, g < 0.1 ? 1 : 0)} arcminutes` : `${num(g, 1)}°`)
  return (
    <>
      <div className="two">{sel('First', a, b, setA)}{sel('Second', b, a, setB)}</div>
      <Pick legend="From the map’s date, over the next" value={span} options={moon ? [[1, '1 year'], [2, '2 years']] : [[10, '10 years'], [100, '100 years'], [300, '300 years']]} onChange={setYears} />
      <Pick legend="Closer than" value={under} options={[[10, '10°'], [5, '5°'], [1, '1°'], [0.25, '¼°']]} onChange={setUnder} />
      {list === null ? <p className="quiet" role="status">Searching…</p> : list === 'failed' ? <p className="bad" role="alert">The search stopped because some years couldn’t be downloaded. Change a setting to try again.</p> : !list.length ? <p>They don’t pass that close in this span. Allow a wider gap or more years.</p> : (
        <>
          <p className="big">{list.length} {list.length === 1 ? 'meeting' : 'meetings'}</p>
          {best && list.length > 1 && <p className="quiet">The closest is on {formatDate(best.jd)}, at {gap(best.gap)}.</p>}
          <div className="picks">{list.slice(0, 200).map((m) => <button key={m.jd} aria-pressed={m.jd === jd} onClick={() => setJd(m.jd)}><b>{formatDate(m.jd, 'short')} {formatTime(m.jd)}</b><small>{gap(m.gap)}{m.elong < 12 ? ', in the Sun’s glare' : m.elong < 20 ? ', low in twilight' : ''}</small></button>)}</div>
          <button className="btn" onClick={() => goToMap(jd)}>See this date on the map</button>
          <p className="quiet small">Each entry is the closest moment as one passes the other, seen from Earth’s centre. {moon ? 'The Moon can look up to 1° away from this, depending on where you stand. ' : ''}The Moon’s full disc is about 30 arcminutes wide.</p>
        </>
      )}
    </>
  )
}
