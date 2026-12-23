import { useRef, useState } from 'react'
import { exportDiary, importDiary, newId, saveDiary, type Entry } from '../diary'
import { formatDate, formatTime, nowJd } from '../engine/time'
import { runtime, useTick } from '../runtime'
import { get, notify, set, useStore } from '../store'
import { useDateFields } from './DateFields'
import { offBy } from './FindPanel'
import { Glyph } from './Glyph'

export function DiaryPanel() {
  const entries = useStore((s) => s.entries), draft = useStore((s) => s.draft)
  const [editing, setEditing] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  return (
    <div className="pane">
      <h2>Diary</h2>
      {draft ? <Form close={() => set({ draft: false })} /> : (
        <>
          <p>{entries.length ? 'Every emblem shows where the planets stood that night.' : 'Save a night that matters to you: a birthday, a move, a first kiss. The planets were somewhere, and we can show you where.'}</p>
          <button className="btn primary wide" onClick={() => { setEditing(null); set({ draft: true }) }}>Add a night</button>
        </>
      )}
      <ol className="entries">
        {entries.map((e) => <li key={e.id}>{editing === e.id ? <Form entry={e} close={() => setEditing(null)} /> : <Item e={e} edit={() => { set({ draft: false }); setEditing(e.id) }} />}</li>)}
      </ol>
      <div className="row">
        {!!entries.length && <button className="btn" onClick={exportDiary}>Export</button>}
        <button className="btn" onClick={() => file.current?.click()}>Import</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(ev) => {
          const f = ev.target.files?.[0]
          ev.target.value = ''
          if (f) void importDiary(f).then(notify)
        }} />
      </div>
      <p className="quiet small">Your diary stays in this browser and is never uploaded. Clearing site data erases it, so export a copy now and then.</p>
    </div>
  )
}

function Item({ e, edit }: { e: Entry; edit: () => void }) {
  const [sure, setSure] = useState(false)
  const ahead = e.jd > nowJd()
  return (
    <article className="entry">
      <button className="recall" onClick={() => { set({ observer: e.observer, marks: [] }); void runtime.jump(e.jd) }} aria-label={`Open ${e.title}`}>
        <Glyph lon={e.glyph} size={58} />
        <span><b>{e.title}</b><time>{formatDate(e.jd)}, {formatTime(e.jd)}</time>{e.place && <small>{e.place}</small>}</span>
      </button>
      {e.match && <p className="quiet">Predicted return of {formatDate(e.match.refJd)}, {offBy(e.match.score)} off.{!ahead && !e.note && ' It has passed. What did you see?'}</p>}
      {e.note && <p className="note">{e.note}</p>}
      <div className="row">
        {sure ? <><button className="btn danger" onClick={() => { saveDiary(get().entries.filter((x) => x.id !== e.id)); notify(`Deleted “${e.title}”.`) }}>Delete for good</button><button className="btn" onClick={() => setSure(false)}>Keep it</button></>
          : <><button className="btn" onClick={() => set({ tab: 'find', findFrom: e.id })}>Find again</button><button className="btn" onClick={edit}>Edit</button><button className="btn" onClick={() => setSure(true)}>Delete</button></>}
      </div>
    </article>
  )
}

function Form({ entry, close }: { entry?: Entry; close: () => void }) {
  const { fields, read, reset } = useDateFields(entry?.jd ?? runtime.jd)
  const [title, setTitle] = useState(entry?.title ?? ''), [place, setPlace] = useState(entry?.place ?? ''), [note, setNote] = useState(entry?.note ?? '')
  const [bad, setBad] = useState(''), [busy, setBusy] = useState(false)
  const t = useTick()
  const submit = async () => {
    const jd = read(runtime.jdMin, runtime.jdMax)
    if (typeof jd === 'string') return setBad(jd)
    setBusy(true)
    try {
      await runtime.eph.ensure(jd)
    } catch {
      setBusy(false)
      return setBad('The planets for that date couldn’t be downloaded. Check your connection and save again.')
    }
    const moved = !entry || Math.abs(entry.jd - jd) > 1 / 1440
    const e: Entry = {
      kind: 'memory', observer: 'earth', bodies: ['venus', 'mars', 'jupiter'], created: new Date().toISOString(), ...entry,
      id: entry?.id ?? newId(), title: title.trim() || formatDate(jd), place: place.trim(), note: note.trim(),
      jd: moved ? jd : entry!.jd, glyph: moved ? runtime.glyph(jd) : entry!.glyph, zone: entry?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      model: `DE441 pack ${runtime.eph.manifest.pack_sha256.slice(0, 12)}`,
      match: moved ? undefined : entry?.match,
    }
    const ok = saveDiary([...get().entries.filter((x) => x.id !== e.id), e])
    notify(ok ? 'Saved to your diary.' : 'Added for now, but this browser won’t store it. Export your diary to keep it.')
    close()
    if (!entry) { set({ findFrom: e.id }); void runtime.jump(jd) }
  }
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <label className="field">Title<input value={title} maxLength={120} autoFocus placeholder="The night I moved to a new city" onChange={(e) => setTitle(e.target.value)} /></label>
      {fields}
      {!entry && <button type="button" className="link" onClick={() => reset(t.jd)}>Use the date on the map</button>}
      <label className="field">Place <span className="quiet">(optional, a city is enough)</span><input value={place} maxLength={80} onChange={(e) => setPlace(e.target.value)} /></label>
      <label className="field">Note<textarea rows={3} value={note} maxLength={4000} onChange={(e) => setNote(e.target.value)} /></label>
      {bad && <p className="bad" role="alert">{bad}</p>}
      <div className="row"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
    </form>
  )
}
