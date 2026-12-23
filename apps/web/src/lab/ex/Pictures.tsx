import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { background, readFits, spots, type Image } from '../../engine/fits'
import { m13, m51 } from '../data'
import { Facts, num, Pick, Slider, useScene, YOU } from '../parts'
import type { Stage } from '../stage'

const RAMP = [[0.004, 0.006, 0.02], [0.05, 0.04, 0.2], [0.35, 0.08, 0.32], [0.95, 0.35, 0.14], [1.15, 0.85, 0.4], [1.5, 1.45, 1.3]]
const ramp = (v: number) => { const q = Math.max(0, Math.min(0.9999, v)) * 5, i = Math.floor(q), f = q - i; return [0, 1, 2].map((k) => RAMP[i][k] + (RAMP[i + 1][k] - RAMP[i][k]) * f) }
const hms = (ra: number, dec: number) => { const h = ra / 15, a = Math.abs(dec); return `${Math.floor(h)}h ${num((h % 1) * 60, 1)}m, ${dec < 0 ? '−' : '+'}${Math.floor(a)}° ${num((a % 1) * 60)}′` }
type Which = 'm51' | 'm13' | 'yours'
export default function Pictures({ stage }: { stage: Stage }) {
  const [which, setWhich] = useState<Which>('m51'), [img, setImg] = useState<Image | null>(null), [name, setName] = useState(''), [bad, setBad] = useState(''), [soft, setSoft] = useState(0.5), [tall, setTall] = useState(1), [marks, setMarks] = useState(false)
  useEffect(() => {
    if (which === 'yours') return
    let on = true; setBad(''); setImg(null)
    ;(which === 'm51' ? m51 : m13)().then((b) => on && setImg(readFits(b)), () => on && setBad('The picture couldn’t be downloaded. Check your connection, then choose it again.'))
    return () => { on = false }
  }, [which])
  const bg = useMemo(() => (img ? background(img) : null), [img]), stars = useMemo(() => (img ? spots(img) : []), [img])
  const open = async (f: File | undefined) => { if (!f) return; setBad(''); try { if (f.size > 3e8) throw new Error('That file is over 300 MB, too large to open here.'); const raw = new Uint8Array(await f.arrayBuffer()), buf = raw[0] === 0x1f && raw[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw.buffer as ArrayBuffer; const m = readFits(buf); setImg(m); setWhich('yours'); setName(f.name) } catch (e) { setBad(e instanceof Error ? e.message : 'That file couldn’t be opened.') } }
  useEffect(() => stage.view({ pos: [0, -6.2, 5.4], min: 1.2, max: 24, spin: true }), [stage, img])
  useScene(stage, () => {
    if (!img || !bg) return
    stage.galaxy(0.12); stage.starSize(0.5); stage.cine.glow(0.5, 0.6)
    const { w, h, data } = img, S = 5.2 / Math.max(w, h), pos = new Float32Array(w * h * 3), col = new Float32Array(w * h * 3), idx = new Uint32Array((w - 1) * (h - 1) * 6), sorted = Array.from(data).filter((v) => isFinite(v)).sort((a, b) => a - b), top = sorted[Math.floor(sorted.length * 0.9995)] - bg.level, a = 10 ** (3.2 * (1 - soft)) / Math.max(top / bg.noise, 1) / 1, scale = Math.asinh(top / bg.noise * a) || 1
    const lift = (v: number) => Math.max(0, Math.min(1.15, Math.asinh(Math.max(-1, (v - bg.level) / bg.noise) * a) / scale))
    const z = new Float32Array(w * h); for (let i = 0; i < z.length; i++) z[i] = isFinite(data[i]) ? lift(data[i]) : 0
    for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k++) { pos[3 * k] = (x - w / 2) * S; pos[3 * k + 1] = (y - h / 2) * S; pos[3 * k + 2] = z[k] * 1.1 * tall; const sl = x && y ? (z[k] - z[k - 1]) * 1.2 + (z[k - w] - z[k]) * 0.6 : 0, c = ramp(z[k]), g = Math.max(0.35, Math.min(1.7, 1 + sl * tall * 3)); col[3 * k] = c[0] * g; col[3 * k + 1] = c[1] * g; col[3 * k + 2] = c[2] * g }
    let q = 0; for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) { const k = y * w + x; idx[q++] = k; idx[q++] = k - 1; idx[q++] = k - w; idx[q++] = k - 1; idx[q++] = k - w - 1; idx[q++] = k - w }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); stage.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })))
    const at = (s: { x: number; y: number }) => [(s.x - w / 2) * S, (s.y - h / 2) * S, z[Math.round(s.y) * w + Math.round(s.x)] * 1.1 * tall + 0.03]
    if (marks) for (const s of stars.slice(0, 140)) stage.marker(at(s), YOU, 13, 'thin')
    stars.slice(0, 200).forEach((s, i) => { const r = img.sky?.(s.x, s.y); stage.tips.push({ at: at(s), text: `Bright spot ${i + 1}\n${num(s.light / stars[0].light * 100, 1)}% as bright as the brightest${r ? `\n${hms(...r)}` : ''}` }) })
    if (which === 'm51') stage.labels.push({ at: [0, 0, 1.25 * tall], text: 'M51', strong: true })
  }, [img, bg, soft, tall, marks])
  const mid = img?.sky?.(img.w / 2 - 0.5, img.h / 2 - 0.5), wide = img?.sky ? (() => { const a = img.sky!(0, img.h / 2), b = img.sky!(img.w - 1, img.h / 2), d = Math.abs(((a[0] - b[0] + 540) % 360) - 180) * Math.cos((a[1] * Math.PI) / 180); return d })() : null
  return (
    <>
      <p className="quiet">Telescopes don’t save photos. They save numbers. Here brightness becomes height, so you can walk through the raw data.</p>
      <Pick legend="Picture" value={which} options={[['m51', 'Whirlpool Galaxy'], ['m13', 'Hercules star cluster'], ...(name ? [['yours', name.slice(0, 22)] as [Which, string]] : [])]} onChange={(v) => { if (v !== 'yours') setWhich(v) }} />
      <label className="field">Open your own FITS file<input type="file" accept=".fits,.fit,.fts,.gz,.bin" onChange={(e) => void open(e.target.files?.[0])} /></label>
      <p className="quiet small">Your file stays on your device. Nothing is uploaded.</p>
      {bad && <p className="bad" role="alert">{bad}</p>}
      {!img && !bad && <p className="quiet" role="status">Opening the picture…</p>}
      <Slider label="Bring out faint light" value={1 - soft} min={0} max={1} step={0.02} text={`${num((1 - soft) * 100)}%`} onChange={(v) => setSoft(1 - v)} />
      <Slider label="Height" value={tall} min={0} max={2} step={0.05} text={tall === 0 ? 'flat' : `${num(tall, 1)} ×`} onChange={setTall} />
      <div className="row"><button className="btn" aria-pressed={marks} onClick={() => setMarks(!marks)}>Mark the bright spots</button><button className="btn" onClick={() => { setTall(0); stage.view({ pos: [0, -0.02, 7.4], min: 1.2, max: 24 }) }}>From above</button></div>
      {img && bg && <><h3>What the numbers say</h3><Facts rows={[['Bright spots found', num(stars.length)], ['Empty sky level', num(bg.level, 1)], ['Noise', `± ${num(bg.noise, 2)}`], ['Faintest one found, above noise', stars.length ? `${num(Math.min(...stars.map((s) => s.peak)) / bg.noise, 1)} ×` : 'none'], ...(mid ? [['Centre', hms(...mid)]] : []) as [string, string][], ...(wide ? [['Width on the sky', wide > 1 ? `${num(wide, 1)}°` : `${num(wide * 60)} arcminutes`]] : []) as [string, string][], ...['TELESCOP', 'SURVEY', 'FILTER', 'DATE-OBS', 'OBJECT'].filter((k) => img.head[k]).slice(0, 3).map((k) => [k === 'TELESCOP' ? 'Telescope' : k === 'SURVEY' ? 'Survey' : k === 'FILTER' ? 'Filter' : k === 'OBJECT' ? 'Object' : 'Taken', img.head[k].slice(0, 28)] as [string, string])]} /></>}
      <p className="quiet small">{which === 'm51' ? <>M51 in red light from the <a href="https://www.sdss.org/" target="_blank" rel="noreferrer">Sloan Digital Sky Survey</a></> : which === 'm13' ? <>M13 in infrared from <a href="https://www.ipac.caltech.edu/2mass/" target="_blank" rel="noreferrer">2MASS</a></> : 'Your picture'}{which !== 'yours' && <>, through NASA’s <a href="https://skyview.gsfc.nasa.gov/" target="_blank" rel="noreferrer">SkyView</a></>}. Height is brightness, not depth. The colours are chosen, not real. Point at a peak for its position. In crowded places, one bright spot can be several stars.</p>
    </>
  )
}
