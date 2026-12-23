import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { redshift } from '../../engine/cosmos'
import { bestFit, bumps, fit, LINES, nmAt, type Spectrum } from '../../engine/spectra'
import { spectra } from '../data'
import { Facts, Key, Loading, num, Pick, Slider, useLoad, useScene } from '../parts'
import type { Stage } from '../stage'

const GLOW = '#8ff0c0', DARK = '#ff9d8a', NAME: Record<string, string> = { hot: 'Hot star', sun: 'Star like the Sun', red: 'Red dwarf', old: 'Old galaxy', young: 'Star-forming galaxy', agn: 'Active galaxy', qso: 'Quasar', far: 'Distant quasar' }
/** Rough colour of light at a wavelength in nm; beyond what eyes see it fades to dim violet or red. */
function hue(nm: number): [number, number, number] {
  const g = (m: number, a: number, b: number) => Math.exp(-0.5 * ((nm - m) / (nm < m ? a : b)) ** 2), r = 1.06 * g(600, 38, 34) + 0.36 * g(442, 16, 27), y = 0.82 * g(569, 47, 41) + 0.29 * g(531, 16, 31), b = 1.22 * g(437, 12, 36) + 0.68 * g(459, 26, 14)
  const c = [Math.max(0, 3.24 * r - 1.54 * y - 0.5 * b), Math.max(0, -0.97 * r + 1.88 * y + 0.04 * b), Math.max(0, 0.06 * r - 0.2 * y + 1.06 * b)], m = Math.max(...c, 0.35), dim = nm < 420 ? [0.16, 0.09, 0.34] : nm > 670 ? [0.34, 0.05, 0.04] : [0, 0, 0]
  return c.map((v, i) => Math.max(v / m, dim[i])) as [number, number, number]
}
const L0 = Math.log10(360), L1 = Math.log10(1000), X = (nm: number) => ((Math.log10(nm) - L0) / (L1 - L0) - 0.5) * 8.4
export default function Starlight({ stage }: { stage: Stage }) {
  const all = useLoad(spectra)
  return (
    <>
      <p className="quiet">Split light into colours and it tells you what something is made of and how far away it is. These are real measurements.</p>
      {Array.isArray(all) ? <Bench stage={stage} all={all} /> : <Loading of={all} />}
    </>
  )
}
function Bench({ stage, all }: { stage: Stage; all: Spectrum[] }) {
  const [id, setId] = useState('young'), [q, setQ] = useState(0), [kind, setKind] = useState<'glow' | 'dark'>('glow'), [told, setTold] = useState<ReturnType<typeof bestFit> | null>(null)
  const s = all.find((x) => x.id === id)!, z = Math.exp(q) - 1, b = useMemo(() => bumps(s), [s]), score = fit(s, b, z, kind), star = Math.abs(s.z) < 0.003, right = Math.abs(z - s.z) / (1 + s.z) < 0.004, d = redshift(Math.max(1e-6, z))
  useEffect(() => stage.view({ pos: [0.8, -9.8, 4.6], target: [0, 0, 0.75], min: 2, max: 22 }), [stage])
  useScene(stage, () => {
    // The spectrum as a lit landscape: along is colour, height is brightness.
    stage.galaxy(0.25); stage.cine.glow(0.5, 0.6)
    const n = s.flux.length, D = 26, pos = new Float32Array(n * D * 3), col = new Float32Array(n * D * 3), idx: number[] = []
    const top = [...s.flux].sort((a, c) => a - c)[Math.floor(n * 0.995)] || 1
    for (let i = 0; i < n; i++) {
      const nm = nmAt(s, i), c = hue(nm), h = Math.min(1.12, Math.max(0, s.flux[i]) / top), light = 0.12 + 1.5 * h ** 1.6
      for (let j = 0; j < D; j++) { const k = i * D + j, v = j / (D - 1), e = Math.sin(v * Math.PI) ** 0.35; pos.set([X(nm), (v - 0.5) * 2.3, h * 1.9 * (0.35 + 0.65 * e)], 3 * k); const f = light * (0.35 + 0.65 * e) * (0.8 + 0.2 * Math.sin(j * 5 + i * 0.4)); col.set([c[0] * f, c[1] * f, c[2] * f], 3 * k); if (i && j) idx.push(k, k - 1, k - D, k - 1, k - D - 1, k - D) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx)
    stage.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })))
    const edge: number[] = [], ec: number[] = []; for (let i = 0; i < n; i++) { const k = 3 * (i * D); edge.push(pos[k], pos[k + 1], pos[k + 2] + 0.006); const c = hue(nmAt(s, i)); ec.push(...c.map((v) => 0.35 + v * 0.65)) } stage.line(edge, '#fff', { colors: ec, width: 1.7 })
    for (const nm of [400, 500, 600, 700, 800, 900]) { const x = X(nm); stage.line([x, -1.15, 0, x, -1.32, 0], '#8e9bd0', { width: 1.4 }); stage.labels.push({ at: [x, -1.42, 0], text: nm === 400 ? '400 nm, violet' : nm === 700 ? '700, deep red' : String(nm), dy: 8 }) }
  }, [s])
  useEffect(() => { // the comb of known lines, moved by the slider
    const hold = new THREE.Group(); const mine: { at: number[]; text: string; strong?: boolean }[] = []
    const c = new THREE.Color(kind === 'glow' ? GLOW : DARK), id = setTimeout(() => {
      for (const l of LINES) { if (l.kind !== kind) continue; const nm = l.nm * (1 + z); if (nm < nmAt(s, 0) || nm > nmAt(s, s.flux.length - 1)) continue; const x = X(nm), o = stage.line([x, -1.15, 0, x, -1.15, 2.25, x, 1.15, 2.25], c.getHex(), { width: 1.6, opacity: 0.35 + 0.6 * Math.min(1, l.w) }); hold.userData[l.nm] = o; mine.push({ at: [x, -1.15, 2.3], text: l.name, strong: l.w >= 1 }) }
      stage.labels.push(...mine)
    }, 0)
    return () => { clearTimeout(id); for (const o of Object.values(hold.userData)) stage.drop(o as THREE.Object3D); stage.labels = stage.labels.filter((l) => !(mine as unknown[]).includes(l)) }
  }, [stage, s, z, kind])
  const choose = (i: string) => { setId(i); setQ(0); setTold(null); setKind(['young', 'agn', 'qso', 'far'].includes(i) ? 'glow' : 'dark') }
  return (
    <>
      <Pick legend="Light from" value={id} options={all.map((x) => [x.id, NAME[x.id] ?? x.what])} onChange={choose} />
      <Pick legend="Look for" value={kind} options={[['glow', 'Glowing gas'], ['dark', 'Missing colours']]} onChange={(k) => { setKind(k); setTold(null) }} />
      <Slider label="Slide the lines until they match" value={q} min={0} max={Math.log(4.2)} step={0.0005} text={`stretched ${num(1 + z, 3)} ×`} onChange={(v) => { setQ(v); setTold(null) }} />
      <div aria-live="polite"><p className="big">{score > 1.4 && right ? (star ? 'It fits without any stretching' : 'That’s it: the lines fit') : score > 0.8 ? 'Getting warm' : 'The lines don’t match yet'}</p>
        <div className="meter" role="img" aria-label={`Match ${num(Math.max(0, Math.min(1, score / 2.4)) * 100)}%`}><i style={{ width: `${Math.max(3, Math.min(1, score / 2.4) * 100)}%` }} /></div></div>
      <div className="row"><button className="btn primary" onClick={() => { const r = bestFit(s); setKind(r.kind); setQ(Math.max(0, Math.log(1 + r.z))); setTold(r) }}>Find it for me</button></div>
      {told && <p className="quiet small">Tried about 10,000 positions. {Math.abs(told.z - s.z) / (1 + s.z) < 0.006 ? `The survey’s own answer is ${num(1 + s.z, 3)} ×. They agree.` : `The survey’s own answer is ${num(1 + s.z, 3)} ×. This quick search got it wrong: it only knows a few lines, and this object has many others.`}</p>}
      {right && score > 0.8 && <Facts rows={star ? [['Where', 'inside our own galaxy'], ['Made of', 'mostly hydrogen and helium, with traces of the metals marked']] : [['Moving away because space stretched by', `${num(z * 100, 1)}%`], ['Light left it', `${num(d.back, 2)} billion years ago`], ['It is now', `${num(d.now, 2)} billion light-years away`]]} />}
      <p>{s.what}.</p>
      <Key items={[[kind === 'glow' ? GLOW : DARK, kind === 'glow' ? 'Colours that glowing gas adds' : 'Colours that cooler gas removes']]} />
      <p className="quiet small">Real spectrum: <a href={`https://skyserver.sdss.org/dr17/VisualTools/explore/summary?plate=${s.plate.split('-')[0]}&mjd=${s.plate.split('-')[1]}&fiber=${Number(s.plate.split('-')[2])}`} target="_blank" rel="noreferrer">Sloan Digital Sky Survey, {s.plate}</a>. The full range runs past what eyes can see at both ends, shown here as dim violet and dim red.</p>
    </>
  )
}
