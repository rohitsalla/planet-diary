import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { compose, widths, type Message } from '../../engine/message'
import { num, Pick, Slider, useScene } from '../parts'
import type { Stage } from '../stage'

export default function Signal({ stage }: { stage: Stage }) {
  const [m, setM] = useState<Message>(() => compose(Math.random)), [w, setW] = useState(20), [said, setSaid] = useState<Record<string, number>>({}), [hint, setHint] = useState(false), at = useRef<{ mesh: THREE.InstancedMesh; now: Float32Array; ones: number[] } | null>(null), width = useRef(w); width.current = w
  const n = m.bits.length, ok = w === m.w, side = w === m.h && !ok, both = widths(n)
  useEffect(() => stage.view({ pos: [0.8, -7.6, 0.8], min: 2, max: 30, fov: 42 }), [stage])
  useScene(stage, () => {
    stage.cine.glow(0.6, 0.6); stage.galaxy(0.5)
    const ones = [...m.bits.keys()].filter((i) => m.bits[i]), mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.5, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), ones.length), dim = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 1), new THREE.MeshBasicMaterial({ color: 0x18225a }), n - ones.length), zeros = [...m.bits.keys()].filter((i) => !m.bits[i]); mesh.frustumCulled = dim.frustumCulled = false; stage.add(mesh); stage.add(dim)
    const now = new Float32Array(n * 3), M = new THREE.Matrix4(), c = new THREE.Color(); for (let i = 0; i < n; i++) now.set([(i / n - 0.5) * 34, 6 + 5 * Math.sin(i * 0.05), 2 * Math.cos(i * 0.031)], 3 * i)
    at.current = { mesh, now, ones }; let t = 0
    const seen = (dt: number) => {
      const W = width.current, H = Math.ceil(n / W), s = Math.min(4.6 / H, 5.4 / W), k = stage.calm ? 1 : 1 - Math.exp(-dt * 5); let far = 0
      for (let i = 0; i < n; i++) { const x = ((i % W) - (W - 1) / 2) * s, z = ((H - 1) / 2 - Math.floor(i / W)) * s, a = 3 * i, q = k * (0.55 + 0.45 * Math.sin(i * 12.9)) + (stage.calm ? 0 : k * 0.3), f = stage.calm ? 1 : Math.min(1, q); now[a] += (x - now[a]) * f; now[a + 1] += (0 - now[a + 1]) * f; now[a + 2] += (z - now[a + 2]) * f; far = Math.max(far, Math.abs(x - now[a]) + Math.abs(now[a + 1])) }
      const right = W === m.w, put = (o: THREE.InstancedMesh, list: number[], lit: boolean) => { list.forEach((i, j) => { M.makeScale(s * 0.86, s * 0.86, s * 0.86).setPosition(now[3 * i], now[3 * i + 1], now[3 * i + 2]); o.setMatrixAt(j, M); if (lit) { const w = 0.75 + 0.25 * Math.sin(t * 2.2 + i * 0.013); if (right) c.setRGB(1.5 * w, 0.95 * w, 0.42 * w); else c.setRGB(0.4 * w, 0.75 * w, 1.35 * w); o.setColorAt(j, c) } }); o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true }
      put(mesh, ones, true); put(dim, zeros, false); return far > 0.002
    }
    seen(0); stage.tick = (dt) => { t += stage.calm ? 0 : dt; const moving = seen(Math.max(dt, 0.001)); return moving || !stage.calm }
  }, [m])
  useEffect(() => { stage.dirty = true }, [w, stage])
  const bits = useMemo(() => [...m.bits.slice(0, 160)].join(''), [m]), ask: [string, string, number, [number, string][]][] = useMemo(() => { const opts = (r: number, lo: number, hi: number, f: (x: number) => string): [number, string][] => { const s = new Set([r]); let d = 1; while (s.size < 4) { for (const x of [r - d, r + d]) if (x >= lo && x <= hi && s.size < 4) s.add(x); d++; if (d > 20) break } return [...s].sort((a, b) => a - b).map((x) => [x, f(x)]) }; return [['planets', 'How many planets does their star have?', m.planets, opts(m.planets, 1, 12, String)], ['home', 'Which one do they live on?', m.home, opts(m.home, 1, m.planets, (x) => ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'][x])], ['arms', 'How many arms do they have?', m.arms * 2, [2, 4, 6].map((x) => [x, String(x)])], ['count', 'How many of them are there?', m.count, opts(m.count, 1, 12, (x) => num(10 ** x))]] }, [m])
  const good = ask.filter((q) => said[q[0]] === q[2]).length
  return (
    <>
      <p className="quiet">A signal arrives: {num(n)} pulses, some strong, some weak. The invented senders assume you know mathematics. Can you read it?</p>
      <p className="bits" aria-label={`The first 160 of ${n} pulses`}>{bits}…</p>
      <Slider label="Pulses in each row" value={w} min={8} max={64} text={num(w)} onChange={setW} />
      <div aria-live="polite"><p className="big">{ok ? 'It’s a picture' : side ? 'Close. Try the other way round' : 'Just noise, so far'}</p>
        <p>{ok ? 'You found the width. Now, what does it say?' : hint ? `${num(n)} = ${both[0]} × ${both[1]}, and both are prime. So only two widths can fill a complete rectangle.` : 'Stack the pulses in rows. At one width, and only one, they line up.'}</p></div>
      <div className="row">{!ok && !hint && <button className="btn" onClick={() => setHint(true)}>Give me a hint</button>}<button className="btn" onClick={() => { setM(compose(Math.random)); setW(20); setSaid({}); setHint(false) }}>A different message</button></div>
      {ok && <>
        <p>From the top: numbers one to seven, written in twos. Then someone. Beside them, dots counting how many zeros are in their number. At the bottom, a star and its planets, with one raised.</p>
        {ask.map(([k, q, right, o]) => <div key={k}><Pick legend={q} value={said[k] ?? -1} options={o} onChange={(v) => setSaid((s) => ({ ...s, [k]: v }))} />{said[k] !== undefined && <p className="quiet small" role="status">{said[k] === right ? 'Yes, that is what it says.' : 'Look again.'}</p>}</div>)}
        {good === ask.length && <p className="big" role="status">You read a message from strangers</p>}
      </>}
      <p className="quiet small"><b>Imagined,</b> but the idea is real. In 1974 the Arecibo telescope sent 1,679 pulses, which is 23 × 73, towards the star cluster M13. They make a picture of numbers, DNA, a person and our Solar System. It will arrive in about 22,000 years.</p>
    </>
  )
}
