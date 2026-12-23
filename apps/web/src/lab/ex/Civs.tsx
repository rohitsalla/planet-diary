import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { drake, gap, HOME, live, settle, start, talk, type Rules } from '../../engine/civs'
import { toEcliptic } from '../../engine/sky'
import { nearStars, type NearStar } from '../data'
import { sparks } from '../paint'
import { Facts, Key, Loading, num, Pick, Slider, TRUE, useLoad, useScene, YOU } from '../parts'
import type { P3, Stage } from '../stage'

const MOOD: [string, Rules][] = [['Crowded', { births: 300, life: 1e6, spread: 0.05, speed: 0.01 }], ['Lonely', { births: 0.5, life: 1e4, spread: 0, speed: 0.01 }], ['Brief flashes', { births: 2000, life: 3000, spread: 0, speed: 0.01 }], ['One takes it all', { births: 3, life: 2e7, spread: 0.5, speed: 0.02 }]]
const years = (y: number) => (y >= 1e6 ? `${num(y / 1e6, y < 1e7 ? 1 : 0)} million years` : `${num(y >= 1e4 ? Math.round(y / 1000) * 1000 : Math.round(y))} years`)
export default function Civs({ stage }: { stage: Stage }) {
  const [mode, setMode] = useState<'them' | 'us'>('them')
  return (
    <>
      <p className="quiet">Are we alone? Choose how often others appear and how long they last, and watch a galaxy decide.</p>
      <Pick legend="Watch" value={mode} options={[['them', 'The whole galaxy'], ['us', 'If it were us']]} onChange={setMode} />
      {mode === 'them' ? <Them stage={stage} /> : <Us stage={stage} />}
    </>
  )
}
/** A spiral of invented stars, 50 thousand light-years in radius, drawn 3.4 units wide. */
const S = 3.4 / 50
function disc(stage: Stage) {
  const n = stage.cine.level === 2 ? 34000 : 16000, p = new Float32Array(n * 3), c = new Float32Array(n * 3), g = () => Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * Math.cos(6.283 * Math.random())
  for (let i = 0; i < n; i++) {
    const core = Math.random() < 0.16; let x, y, z, warm
    if (core) { const r = 4.5 * Math.random() ** 1.3, a = 6.283 * Math.random(); x = r * Math.cos(a) * 1.7; y = r * Math.sin(a) * 0.8; const q = 0.47; [x, y] = [x * q - y * 0.88, x * 0.88 + y * q]; z = g() * 1.3 * Math.exp(-r / 4); warm = 1 }
    else { const r = Math.min(49, -12.5 * Math.log(1 - Math.random() * 0.98) + 3), arm = Math.random() < 0.72, k = Math.floor(Math.random() * 4) * 1.5708, a = arm ? k + Math.log(r / 4.5) / Math.tan(0.22) * -1 + g() * (0.16 + 1.2 / r) : 6.283 * Math.random(); x = r * Math.cos(a); y = r * Math.sin(a); z = g() * 0.35; warm = arm ? 0.15 + 0.5 * Math.random() : 0.75 }
    p.set([x * S, y * S, z * S], 3 * i); const b = (0.24 + 0.8 * Math.random() ** 3) * (core ? 0.6 : 1); c.set([b * (0.55 + 0.6 * warm), b * (0.62 + 0.2 * warm), b * (1.25 - 0.75 * warm)], 3 * i)
  }
  return sparks(stage, p, c, 1.5)
}
function Them({ stage }: { stage: Stage }) {
  const [k, setK] = useState<Rules>(MOOD[0][1]), [on, setOn] = useState(true), [go, setGo] = useState(0), [r, setR] = useState({ t: 0, now: 0, total: 0, meet: 0, us: null as number | null, most: 0 }), rules = useRef(k), run = useRef(on); rules.current = k; run.current = on
  useEffect(() => stage.view({ pos: [0.6, -6.6, 5.4], min: 1.2, max: 20, spin: true }), [stage])
  useScene(stage, () => {
    stage.cine.glow(0.55, 0.6); stage.galaxy(0.2); stage.starSize(0.5); disc(stage)
    const MAX = 600, pos = new Float32Array(MAX * 3).fill(1e6), col = new Float32Array(MAX * 3), pts = sparks(stage, pos, col, 5.2), g = start(), home: P3 = [HOME[0] * S, HOME[1] * S, 0]; (pts.material as THREE.ShaderMaterial).vertexShader = (pts.material as THREE.ShaderMaterial).vertexShader.replace('1.1,9.', '4.,22.'); pts.renderOrder = 6
    stage.marker(home, '#ffffff', 12, true); stage.labels.push({ at: home, text: 'Us', strong: true })
    const N = 90, circles = Array.from({ length: N }, () => { const q: number[] = []; for (let i = 0; i <= 72; i++) q.push(Math.cos((i / 36) * Math.PI), Math.sin((i / 36) * Math.PI), 0); const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); const o = new THREE.LineLoop(b, new THREE.LineBasicMaterial({ color: YOU, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })); o.visible = false; return stage.add(o) })
    let told = 1
    const show = () => {
      const c = g.now.slice(0, MAX); let used = 0; pos.fill(1e6)
      c.forEach((q, i) => { pos.set([q.x * S, q.y * S, 0.03], 3 * i); const age = Math.min(1, (g.t - q.born) / 0.05), m = q.met !== null; col.set(m ? [2.4 * age, 1.15 * age, 0.25 * age] : [0.25 * age, 1.9 * age, 1.5 * age], 3 * i) })
      for (const q of c) if (q.spreads && q.radius > 0.4 && used < N) { const o = circles[used++]; o.visible = true; o.position.set(q.x * S, q.y * S, 0.02); o.scale.setScalar(q.radius * S); (o.material as THREE.LineBasicMaterial).color.set(q.met !== null ? TRUE : YOU) }
      for (let i = used; i < N; i++) circles[i].visible = false
      pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.hue.needsUpdate = true
    }
    for (let i = 0; i < 400; i++) live(g, rules.current, Math.min(0.05, rules.current.life / 1e6 / 4), Math.random)
    show()
    stage.tick = (dt) => { if (!run.current) return; const pace = Math.min(2.5, Math.max(0.004, (rules.current.life / 1e6) * 0.6)), n = 4; for (let i = 0; i < n; i++) live(g, rules.current, (dt * pace) / n, Math.random); show(); told += dt; if (told > 0.25) { told = 0; setR({ t: g.t, now: g.now.length, total: g.total, meet: g.meetings, us: g.everUs, most: Math.max(0, ...g.now.map((q) => q.radius)) }) } return true }
  }, [go, k.births, k.life, k.spread, k.speed])
  const n = drake(k), d = gap(n), chat = talk(k), set = (p: Partial<Rules>) => setK((o) => ({ ...o, ...p }))
  return (
    <>
      <div><p className="big" role="status">{r.now === 0 ? 'Nobody else right now' : r.now === 1 ? '1 other civilisation right now' : `${num(r.now)} others right now`}</p><Facts rows={[['Time passed', years(r.t * 1e6)], ['Have ever lived', num(r.total)], ['Have met another', num(r.meet)], ['Have reached our spot', r.us === null ? 'nobody yet' : 'yes']]} /></div>
      <Pick legend="Try" value={MOOD.find((m) => m[1] === k)?.[0] ?? ''} options={MOOD.map((m) => [m[0], m[0]])} onChange={(m) => { setK(MOOD.find((q) => q[0] === m)![1]); setGo(go + 1) }} />
      <Slider label="New civilisations" value={Math.log10(k.births)} min={-1.5} max={3.5} step={0.02} text={k.births < 1 ? `one in ${years(1e6 / k.births)}` : `${num(k.births)} in a million years`} onChange={(v) => set({ births: 10 ** v })} />
      <Slider label="How long each lasts" value={Math.log10(k.life)} min={2.5} max={7.7} step={0.02} text={years(k.life)} onChange={(v) => set({ life: 10 ** v })} />
      <Slider label="Share that settle other stars" value={k.spread} min={0} max={1} step={0.01} text={`${num(k.spread * 100)}%`} onChange={(v) => set({ spread: v })} />
      {k.spread > 0 && <Slider label="Speed of spreading" value={Math.log10(k.speed)} min={-4} max={-0.3} step={0.02} text={`${num(k.speed * 100, k.speed < 0.01 ? 2 : 0)}% of light speed`} onChange={(v) => set({ speed: 10 ** v })} />}
      <div className="row"><button className="btn primary" onClick={() => setOn(!on)}>{on ? 'Pause' : 'Play'}</button><button className="btn" onClick={() => setGo(go + 1)}>A new galaxy</button></div>
      <Key items={[['#3fd9b4', 'Civilisation'], [TRUE, 'Has met another'], ['#ffffff', 'Us', true]]} />
      <Facts rows={[['On average, at any moment', num(n, n < 10 ? 1 : 0)], ['Typical gap to a neighbour', d > 1e5 ? 'wider than the galaxy' : `${num(Math.round(d / 10) * 10)} light-years`], ['Both alive for one question and answer', `${num(chat * 100, chat < 0.1 && chat > 0 ? 1 : 0)}%`]]} />
      <p className="quiet small"><b>Pure imagination:</b> we know of exactly one civilisation, so every number on these sliders is a guess and any answer is possible. What is real is the arithmetic, known as the Drake equation, and the lesson that how long they last matters most. The galaxy’s stars are invented and do not turn.</p>
    </>
  )
}
function Us({ stage }: { stage: Stage }) { const near = useLoad(nearStars); return Array.isArray(near) ? <Settlers stage={stage} near={near} /> : <Loading of={near} /> }
function Settlers({ stage, near }: { stage: Stage; near: NearStar[] }) {
  const [speed, setSpeed] = useState(-1), [hop, setHop] = useState(10), [pause, setPause] = useState(300), [on, setOn] = useState(true), [t, setT] = useState(0), v = 10 ** speed, time = useRef(0), run = useRef(on); run.current = on
  const at = useMemo(() => near.filter((s) => s.ly > 1 && s.ly < 70), [near]), p = useMemo(() => at.map((s) => toEcliptic(s.at) as P3), [at]), when = useMemo(() => settle(p, v, hop, pause), [p, v, hop, pause])
  const known = when.map((w) => w.year).filter(isFinite), last = Math.max(1, ...known), got = known.filter((y) => y <= t).length, stop = last < 1e9 && got === known.length
  useEffect(() => stage.view({ pos: [0.5, -7, 3.6], min: 0.8, max: 20, spin: true }), [stage])
  useEffect(() => { time.current = 0; setT(0); setOn(!stage.calm); if (stage.calm) { time.current = last; setT(last) } }, [when, last, stage])
  useScene(stage, () => {
    stage.cine.glow(0.5, 0.6); const K = 3.1 / 70, n = at.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3); p.forEach((q, i) => pos.set(q.map((x) => x * K), 3 * i)); const pts = sparks(stage, pos, col, 4)
    stage.marker([0, 0, 0], '#ffffff', 12); stage.labels.push({ at: [0, 0, 0], text: 'Earth', strong: true })
    const link: number[] = [], lc = new Float32Array(n * 6); when.forEach((w, i) => link.push(...(w.from < 0 ? [0, 0, 0] : p[w.from].map((x) => x * K)), ...p[i].map((x) => x * K))); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(link, 3)); g.setAttribute('color', new THREE.BufferAttribute(lc, 3)); stage.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))).frustumCulled = false
    at.forEach((s, i) => { stage.tips.push({ at: pos.slice(3 * i, 3 * i + 3), text: `${s.name}\n${num(s.ly, 1)} light-years\n${isFinite(when[i].year) ? `Reached after ${years(when[i].year)}` : 'Too far from any other star to reach'}` }); if (s.proper && s.mag < 1.3) stage.labels.push({ at: pos.slice(3 * i, 3 * i + 3), text: s.name }) })
    let told = 0
    const show = () => { when.forEach((w, i) => { const y = time.current - w.year, a = y > 0, f = a ? Math.exp(-y / (last * 0.03)) : 0; col.set(a ? [0.25 + 2 * f, 1 + 1.6 * f, 0.8 + 1.4 * f] : [0.2, 0.24, 0.42], 3 * i); const b = a ? 0.32 : 0; lc.set([0.1 * b, b, 0.8 * b, 0.1 * b, b, 0.8 * b], 6 * i) }); pts.geometry.attributes.hue.needsUpdate = g.attributes.color.needsUpdate = true }
    show(); stage.tick = (dt) => { if (!run.current || time.current >= last) return; time.current = Math.min(last, time.current + (dt * last) / 18); show(); told += dt; if (told > 0.12 || time.current >= last) { told = 0; setT(time.current) } return true }
  }, [when, last])
  return (
    <>
      <div><p className="big" role="status">{num(got)} of {num(at.length)} stars reached</p><Facts rows={[['After', years(t)], ['Never reachable with this ship', num(at.length - known.length)], ['The whole galaxy at this pace', known.length < 3 ? 'never' : `about ${years((52000 / Math.max(1, Math.max(...at.filter((_, i) => isFinite(when[i].year)).map((s) => s.ly)))) * last)}`]]} /></div>
      <Slider label="Speed of the ships" value={speed} min={-3.5} max={-0.05} step={0.01} text={`${num(v * 100, v < 0.01 ? 2 : v < 0.1 ? 1 : 0)}% of light speed`} onChange={setSpeed} />
      <Slider label="Longest single trip" value={hop} min={4} max={25} step={0.5} text={`${num(hop, 1)} light-years`} onChange={setHop} />
      <Slider label="Rest and build before moving on" value={pause} min={0} max={5000} step={50} text={years(pause)} onChange={setPause} />
      <div className="row"><button className="btn primary" onClick={() => { if (stop) time.current = 0; setOn(stop ? true : !on) }}>{stop ? 'Play again' : on ? 'Pause' : 'Play'}</button><button className="btn" onClick={() => { setSpeed(Math.log10(17 / 299792)); setHop(10) }}>At Voyager’s speed</button></div>
      <p className="quiet small">Real stars at real distances, from the HYG catalogue, which lists few of the faint red dwarfs that fill the gaps. The ships are imagined. The first trip to the nearest star would take {years(4.25 / v)}. For comparison, the galaxy is over 13 billion years old, which is why its silence is a puzzle.</p>
    </>
  )
}
