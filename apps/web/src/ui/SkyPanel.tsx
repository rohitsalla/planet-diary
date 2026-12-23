import { useEffect, useMemo, useState } from 'react'
import { ALL, BODIES, theName, TURNERS } from '../bodies'
import type { Body } from '../engine/ephemeris'
import { findStations, type Station } from '../engine/search'
import { calendarToJd, formatDate } from '../engine/time'
import { runtime, SPEEDS, useTick, type Seen } from '../runtime'
import { set, useStore } from '../store'

export function distance(s: Seen): string {
  const mkm = s.au * 149.5978707
  return mkm < 5 ? `${Math.round(mkm * 1e6 / 100) * 100 >= 1e6 ? `${mkm.toFixed(1)} million` : (Math.round(mkm * 1e4) * 100).toLocaleString('en')} km` : `${mkm >= 1000 ? `${(mkm / 1000).toFixed(2)} billion` : `${Math.round(mkm)} million`} km`
}
const light = (m: number) => (m < 1.5 ? `${(m * 60).toFixed(1)} seconds` : m < 90 ? `${Math.round(m)} minutes` : `${(m / 60).toFixed(1)} hours`)
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

export function SkyPanel() {
  const t = useTick()
  const sel = useStore((s) => s.selected), obs = useStore((s) => s.observer), follow = useStore((s) => s.follow), view = useStore((s) => s.view)
  const fast = t.playing && SPEEDS[t.speed].rate > 40
  const seen = t.travelling ? [] : runtime.look(t.jd, obs, ALL)
  const me = seen.find((s) => s.body === sel)
  return (
    <div className="pane">
      <article className="card">
        <h2>{BODIES[sel].name}</h2>
        {sel === obs ? <p>You are looking out from here. Pick another body to see where it stands.</p> : me ? (
          <>
            <p>
              In {me.constellation}, {distance(me)} from {theName(obs)}. Its light took {light(me.minutes)} to arrive.
              {me.vis && <> {me.vis.text}.</>}
            </p>
          </>
        ) : <p className="quiet">Travelling…</p>}
        <div className="row">
          <button className="btn" aria-pressed={follow && view === 'space'} onClick={() => set({ follow: !(follow && view === 'space'), view: 'space' })}>
            {follow && view === 'space' ? 'Back to the Sun' : `Fly to ${theName(sel)}`}
          </button>
          {sel !== obs && view === 'space' && <button className="btn" onClick={() => set({ view: 'sky' })}>See it from {theName(obs)}</button>}
        </div>
        {TURNERS.includes(sel) && obs === 'earth' && !fast && !t.travelling && <Turns body={sel} jd={t.jd} />}
      </article>
      <h3>Seen from {theName(obs)}</h3>
      <ul className="bodies">
        {ALL.filter((b) => b !== obs).map((b) => {
          const s = seen.find((x) => x.body === b)
          return (
            <li key={b}>
              <button aria-pressed={b === sel} onClick={() => set({ selected: b })}>
                <i style={{ background: BODIES[b].color }} />
                <span><b>{BODIES[b].name}</b>{s && <small>{s.constellation}{s.vis ? `, ${s.vis.short}` : ''}</small>}</span>
                <em>{s ? `${s.au < 0.1 ? s.au.toFixed(4) : s.au.toFixed(2)} AU` : ''}</em>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="quiet small">An AU is Earth’s average distance from the Sun, about 150 million km. The evening and morning notes hold wherever you live, but they don’t check your own horizon or weather.</p>
    </div>
  )
}

/** When the planet next appears to stop and go backwards. */
function Turns({ body, jd }: { body: Body; jd: number }) {
  const [found, setFound] = useState<{ body: Body; from: number; list: Station[] } | null>(null)
  const current = found && found.body === body && jd >= found.from - 1 && found.list[0] && jd < found.list[0].jd ? found.list : null
  const need = !current
  const bucket = Math.floor(jd / 3)
  useEffect(() => {
    if (!need) return
    let gone = false
    const from = jd, to = Math.min(runtime.eph.jdMax - 3, jd + (body === 'mars' ? 830 : body === 'venus' ? 630 : body === 'mercury' ? 150 : 430))
    void findStations(runtime.eph, body, from + 0.2, to, 'earth', 2).then((list) => { if (!gone && list.length) setFound({ body, from, list }) }, () => {})
    return () => { gone = true }
    // Recomputed when the body changes or the clock leaves the interval already searched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, need, bucket])
  const name = BODIES[body].name
  const story = useMemo(() => body === 'mars', [body])
  if (!current) return null
  const [a, b] = current
  return (
    <div className="turns">
      <p>
        {a.kind === 'retrograde' ? <>{name} next turns backward against the stars on <Jump s={a} />{b && <>, then forward again on <Jump s={b} /></>}.</>
          : <>{name} is moving backward against the stars. It turns forward again on <Jump s={a} />.</>}
      </p>
      {story && <button className="btn" onClick={() => {
        set({ selected: 'mars', observer: 'earth', view: 'sky' })
        void runtime.story(calendarToJd(2024, 10, 1), calendarToJd(2025, 5, 1), 3, 'Mars turned back in early December 2024 and forward again in late February 2025, as Earth overtook it.')
      }}>{cap('watch the 2024–25 turnaround')}</button>}
    </div>
  )
}
const Jump = ({ s }: { s: Station }) => <button className="link" onClick={() => void runtime.jump(s.jd)}>{formatDate(s.jd)}</button>
