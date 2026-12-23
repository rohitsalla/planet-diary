import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { calendarToJd, formatDate, withYear, yearOf } from '../engine/time'
import { runtime, SPEEDS, useTick } from '../runtime'
import { useStore } from '../store'
import { useDateFields } from './DateFields'

export function TimeBar() {
  const t = useTick()
  const [open, setOpen] = useState(false)
  return (
    <section className="timebar" aria-label="Time controls">
      <div className="transport">
        <button className={`play ${t.playing ? 'on' : ''}`} onClick={() => runtime.toggle()} aria-label={t.playing ? 'Pause' : 'Play'} title="Space">
          <svg viewBox="0 0 24 24" aria-hidden="true">{t.playing ? <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" /> : t.back ? <path d="M17 4.6v14.8L5.6 12z" /> : <path d="M7 4.6v14.8L18.4 12z" />}</svg>
        </button>
        <label className="speed">
          <span>{SPEEDS[t.speed].name}{t.back ? ', backwards' : ''}</span>
          <input type="range" min={0} max={SPEEDS.length - 1} step={1} value={t.speed} onChange={(e) => runtime.setSpeed(Number(e.target.value))} aria-label="Speed" aria-valuetext={SPEEDS[t.speed].name} />
        </label>
        <button className="btn" aria-pressed={t.back} onClick={() => runtime.reverse()}>Reverse</button>
        <span className="gap" />
        <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>Go to<span className="long"> a date</span></button>
        <button className={`btn now ${t.live ? 'live' : ''}`} onClick={() => void runtime.now()}>Now</button>
      </div>
      {open && <GoTo close={() => setOpen(false)} />}
      <Ruler />
    </section>
  )
}

function GoTo({ close }: { close: () => void }) {
  const { fields, read } = useDateFields(runtime.jd)
  const [bad, setBad] = useState('')
  const box = useRef<HTMLFormElement>(null)
  useEffect(() => {
    box.current?.querySelector('input')?.select()
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && close()
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [close])
  return (
    <form ref={box} className="goto" onSubmit={(e) => {
      e.preventDefault()
      const jd = read(runtime.jdMin, runtime.jdMax)
      if (typeof jd === 'string') return setBad(jd)
      close()
      void runtime.jump(jd)
    }}>
      {fields}
      {bad && <p className="bad" role="alert">{bad}</p>}
      <div className="row"><button className="btn primary">Go</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
    </form>
  )
}

function Ruler() {
  const t = useTick()
  const entries = useStore((s) => s.entries), marks = useStore((s) => s.marks), sweep = useStore((s) => s.sweep)
  const el = useRef<HTMLDivElement>(null)
  const a = calendarToJd(1900, 1, 1), b = runtime.jdMax
  const pct = (jd: number) => `${Math.min(100, Math.max(0, ((jd - a) / (b - a)) * 100))}%`
  const year = yearOf(t.jd)
  const goYear = (y: number, quick = true) => void runtime.jump(withYear(runtime.jd, Math.min(yearOf(b), Math.max(1900, y))), { quick })
  const drag = (e: PointerEvent) => {
    const r = el.current!.getBoundingClientRect()
    const y = Math.round(1900 + ((e.clientX - r.left) / r.width) * (yearOf(b) - 1900))
    if (y !== yearOf(runtime.jd)) goYear(y)
  }
  const key = (e: KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 100, PageDown: -100 }[e.key]
    if (e.key === 'Home') goYear(1900)
    else if (e.key === 'End') goYear(9999)
    else if (d) goYear(year + d)
    else return
    e.preventDefault(); e.stopPropagation()
  }
  const ticks = []
  for (let y = 2000; y <= yearOf(b); y += 100) ticks.push(y)
  return (
    <div className="ruler" ref={el} role="slider" tabIndex={0} aria-label="Year" aria-valuemin={1900} aria-valuemax={yearOf(b)} aria-valuenow={year} aria-valuetext={formatDate(t.jd)}
      onKeyDown={key} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e) }} onPointerMove={(e) => e.buttons && drag(e)}>
      {ticks.map((y) => <i key={y} className={y % 1000 ? 'tick' : 'tick big'} style={{ left: pct(calendarToJd(y, 1, 1)) }}>{y % 1000 ? null : <b>{y}</b>}</i>)}
      {sweep && <i className="sweep" style={{ left: pct(sweep[0]), width: `calc(${pct(sweep[1])} - ${pct(sweep[0])})` }} />}
      {entries.map((e) => <i key={e.id} className="dot saved" style={{ left: pct(e.jd) }} />)}
      {marks.map((m) => <i key={m.jd} className="dot match" style={{ left: pct(m.jd) }} />)}
      <i className="needle" style={{ left: pct(t.jd) }}><b>{year}</b></i>
    </div>
  )
}
