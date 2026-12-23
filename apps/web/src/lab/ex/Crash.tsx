import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { begin, discs, drift, odds, step, type Pairing } from '../../engine/crash'
import { corona } from '../../view/cinema'
import { sparks } from '../paint'
import { Facts, num, Pick, Slider, useScene } from '../parts'
import type { Stage } from '../stage'

const S = 1 / 60 // drawing units per kiloparsec
export default function Crash({ stage }: { stage: Stage }) {
  const [side, setSide] = useState(17), [from, setFrom] = useState<'near' | 'now'>('near'), [on, setOn] = useState(true), [go, setGo] = useState(0), [rate, setRate] = useState(0.25), [r, setR] = useState({ t: 0, d: 770, close: 0, merged: null as number | null }), [luck, setLuck] = useState<ReturnType<typeof odds> | null>(null)
  const live = useRef({ on, rate }); live.current = { on, rate }
  useEffect(() => stage.view({ pos: [0, -7.4, 3.6], min: 1, max: 60, fov: 40 }), [stage])
  useEffect(() => { let on = true; const parts: ReturnType<typeof odds>[] = []; const more = (k: number) => { if (!on) return; parts.push(odds(25, 11 + k * 977)); if (k < 11) setTimeout(more, 30, k + 1); setLuck({ merged: parts.reduce((s, p) => s + p.merged, 0) / parts.length, miss: parts.reduce((s, p) => s + p.miss, 0) / parts.length, first: parts.flatMap((p) => p.first) }) }; const id = setTimeout(more, 1500, 0); return () => { on = false; clearTimeout(id) } }, [])
  useScene(stage, () => {
    stage.cine.glow(0.6, 0.6); stage.galaxy(0.25)
    let p: Pairing = begin(side), told = 0
    if (from === 'near') while (p.d > 140 && p.t < 6 && !p.close.length) step(p, 0.01)
    let view = p.d; stage.cam.position.setLength(view * S * 1.45 + 1.1)
    const n = stage.cine.level === 2 ? 26000 : 13000, s = discs(p, n, Math.random), pos = new Float32Array(n * 3), pts = sparks(stage, pos, s.col.map((v) => v * 0.95), 0.8)
    const cores = [0, 1].map((i) => { const c = corona(stage.light, 5, i ? 0xffc890 : 0xffd9a8); c.scale.setScalar(i ? 0.05 : 0.04); (c.material as THREE.ShaderMaterial).uniforms.power.value = 1.5; const o = new THREE.Group(); o.add(c); return stage.add(o) })
    const tags = ['Milky Way', 'Andromeda'].map((text) => ({ at: [0, 0, 0] as ArrayLike<number>, text, strong: true, dy: 26 })); stage.labels.push(...tags)
    const put = () => {
      for (let i = 0; i < pos.length; i++) pos[i] = s.x[i] * S
      pts.geometry.attributes.position.needsUpdate = true
      p.g.forEach((g, i) => { const q = g.x.map((v) => v * S); cores[i].position.set(q[0], q[1], q[2]); tags[i].at = q }); const far = stage.cam.position.length(); (pts.material as THREE.ShaderMaterial).uniforms.gain.value = Math.min(1, (5 / far) ** 1.1); for (const c of cores) ((c.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.power.value = Math.min(0.8, 3 / far); if (p.merged !== null) { tags[0].text = 'One galaxy'; tags[1].text = '' }
    }
    const tell = () => setR({ t: p.t, d: p.d, close: p.close.length, merged: p.merged })
    put(); tell()
    stage.tick = (dt) => {
      if (!live.current.on || p.t > 13) return false
      const want = Math.max(80, p.d); view += (want - view) * Math.min(1, dt * 0.8); const c = stage.cam.position, k = Math.min(1.04, Math.max(0.96, ((view * S * 1.45 + 1.1) / c.length()) ** (dt * 0.9))); c.multiplyScalar(k) // follow the pair in
      let left = Math.min(0.05, dt * live.current.rate * Math.max(1, Math.min(5, p.d / 160))); const t0 = performance.now()
      while (left > 1e-6 && performance.now() - t0 < 24) { const h = Math.min(left, 0.0022); step(p, h); drift(p, s, h); left -= h }
      put(); told += dt; if (told > 0.15) { told = 0; tell() }
      return true
    }
  }, [side, go, from])
  return (
    <>
      <p className="quiet">Our galaxy and Andromeda are falling towards each other. Watch what may follow over the next ten billion years.</p>
      <div><p className="big" role="status">{r.merged !== null ? `They become one after ${num(r.merged, 1)} billion years` : r.close ? `They have swept past each other ${r.close === 1 ? 'once' : `${r.close} times`}` : 'Falling closer'}</p>
        <Facts rows={[['From now', `${num(r.t, 2)} billion years`], ['Between their centres', `${num((r.d * 3.2616) / 1000, 2)} million light-years`]]} /></div>
      <div className="row"><button className="btn primary" onClick={() => setOn(!on)}>{on ? 'Pause' : 'Play'}</button><button className="btn" onClick={() => { setGo(go + 1); setOn(true) }}>Start over</button></div>
      <Pick legend="Start" value={from} options={[['near', 'Just before they meet'], ['now', 'Today']]} onChange={setFrom} />
      <Pick legend="Speed" value={rate} options={[[0.08, 'Slow'], [0.25, 'Normal'], [0.6, 'Fast']]} onChange={setRate} />
      <Slider label="Andromeda’s sideways speed" value={side} min={0} max={120} text={`${side} km/s`} onChange={setSide} />
      <p className="quiet small">This is the number that decides everything, and it is hard to measure: about 57 km/s, give or take 31. An older estimate was 17. Slower means a direct hit.</p>
      <h3>So will they merge?</h3>
      <p>{luck ? `In ${num((luck.merged ?? 0) * 100)}% of the quick trials here, using the measured speeds and weights with their errors, they merge within 10 billion years.` : 'Running trials…'} A detailed 2025 study that also counted neighbouring galaxies put it at about half.</p>
      <p className="quiet small"><b>Simulation:</b> each galaxy pulls as one spread-out mass, slowed by invisible dark matter, and tens of thousands of test stars follow. There is no gas, no star birth and no other galaxy. Stars themselves almost never collide: the gaps between them are too large. By then the Sun will be a red giant or gone.</p>
    </>
  )
}
