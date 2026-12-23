import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { chirpMass, pitch, plunge, ring, strain, timeLeft, wave, type Merger } from '../../engine/waves'
import { mergers } from '../data'
import { surface, sphere } from '../paint'
import { Facts, Key, Loading, num, PATTERN, Pick, TRUE, useLoad, useScene } from '../parts'
import { Plot } from '../plot'
import type { Stage } from '../stage'

type Event = Merger & { known: boolean }
const FAMOUS: [string, string][] = [['GW150914', 'The first ever heard, on 14 September 2015.'], ['GW170817', 'Two neutron stars. Telescopes saw the flash too, and gold being made.'], ['GW190521', 'So heavy that it left a middle-sized black hole.'], ['GW190814', 'Its lighter partner is either the heaviest neutron star or the lightest black hole.'], ['GW230529_181500', 'A neutron star and something in the gap where nothing was expected.'], ['GW250114_082203', 'The clearest signal so far.']]
const SEE = 10 // seconds the approach takes on screen
export default function Waves({ stage }: { stage: Stage }) {
  const all = useLoad(mergers)
  return (
    <>
      <p className="quiet">When black holes collide, space itself rings. These are real events, felt by detectors on Earth.</p>
      {Array.isArray(all) ? <Merge stage={stage} all={all} /> : <Loading of={all} />}
    </>
  )
}
/** Cycles still to come `t` seconds before the end. */
const cycles = (t: number, m: number) => 1.6 * pitch(t, m) * t
function Merge({ stage, all }: { stage: Stage; all: Event[] }) {
  const [name, setName] = useState('GW150914'), [mode, setMode] = useState<'one' | 'all'>('one'), [again, setAgain] = useState(0), [tone, setTone] = useState<1 | 2>(1), [sound, setSound] = useState(''), ear = useRef<AudioContext | null>(null)
  const e = all.find((x) => x.name === name) ?? all[0], k = 1 + e.z, m = chirpMass(e.m1, e.m2) * k, total = (e.m1 + e.m2) * k, bell = ring(e.left * k), small = e.m1 < 3
  const clip = useMemo(() => wave(e, 22050, small ? 60 : 25, 6), [e, small])
  useEffect(() => () => { void ear.current?.close(); ear.current = null }, [])
  const listen = () => {
    try {
      const a = (ear.current ??= new AudioContext()); void a.resume(); const b = a.createBuffer(1, clip.data.length, 22050); b.copyToChannel(clip.data as Float32Array<ArrayBuffer>, 0); const s = a.createBufferSource(), g = a.createGain(); s.buffer = b; s.playbackRate.value = tone === 2 ? Math.max(1.4, Math.min(6, 420 / bell.f)) : 1; g.gain.value = 0.7; s.connect(g).connect(a.destination); s.start(); setSound('Playing. The rising note is the approach; it stops when they merge.')
      setAgain((q) => q + 1); setMode('one')
    } catch { setSound('This browser can’t play the sound.') }
  }
  useEffect(() => stage.view(mode === 'one' ? { pos: [0, -7.6, 4.2], min: 1.5, max: 22 } : { pos: [0, -9.5, 4.4], target: [0, 0, 0.9], min: 2, max: 30, spin: true }), [stage, mode])
  useScene(stage, () => {
    stage.cine.glow(0.18, 0.4)
    if (mode === 'all') { graveyard(stage, all, (n) => { setName(n); setMode('one') }, name); return }
    stage.galaxy(0.8)
    // One second on screen is a tiny moment in reality; the first 9 loops fill the time.
    let far = 3; for (let i = 0; i < 60; i++) { const t = far * 0.8; if (cycles(t, m) < 18) break; far = t } if (cycles(far, m) < 18) while (cycles(far, m) < 18) far *= 1.1
    const slow = SEE / far, end = plunge(total), stop = timeLeft(end * 1.4, m), N = 1024, back = SEE * 0.62, hist = new Float32Array(N * 4), map = new THREE.DataTexture(hist, N, 1, THREE.RGBAFormat, THREE.FloatType)
    const size = stage.cine.level === 2 ? 260 : 150, geo = new THREE.PlaneGeometry(15, 15, size, size), sheet = surface(stage, '', {}), D = `uniform sampler2D past; uniform float hole; uniform vec2 p1, p2; uniform vec2 r12;
      vec4 at(float r){ return texelFetch(past, ivec2(int(clamp(r/7.2,0.,.999)*${N}.),0),0); }
      float lift(vec2 q){ float r=length(q), a=atan(q.y,q.x); vec4 h=at(r); float w=h.y*cos(2.*a-h.x)*smoothstep(.35,1.5,r)*(1.15/(1.+r*.42)); float d1=length(q-p1), d2=length(q-p2); return w*.34-.34*r12.x*exp(-d1*d1/(.35*r12.x+.05))-.34*r12.y*exp(-d2*d2/(.35*r12.y+.05)); }`
    sheet.dispose()
    const mat = new THREE.ShaderMaterial({ uniforms: { past: { value: map }, hole: { value: 0 }, p1: { value: new THREE.Vector2() }, p2: { value: new THREE.Vector2() }, r12: { value: new THREE.Vector2() } }, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        varying vec2 vQ; varying float vH; ${D}
        void main(){ vQ=position.xy; vH=lift(vQ); gl_Position=projectionMatrix*modelViewMatrix*vec4(position.xy,vH,1.);
        #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec2 vQ; varying float vH; ${D}
        void main(){
        #include <logdepthbuf_fragment>
        vec2 g=abs(fract(vQ*2.-.5)-.5)/fwidth(vQ*2.); float grid=1.-min(min(g.x,g.y),1.), r=length(vQ), fade=smoothstep(7.3,4.2,r); vec4 h=at(r); float a=atan(vQ.y,vQ.x), w=h.y*cos(2.*a-h.x)*smoothstep(.35,1.5,r);
        vec3 c=vec3(.045,.1,.3)+vec3(.18,.36,.95)*grid*.55+vec3(.35,.65,1.)*max(w,0.)*1.5+vec3(1.,.42,.12)*max(-w,0.)*1.1; gl_FragColor=vec4(c,(.3+.55*grid+abs(w)*.75)*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` })
    const o = stage.add(new THREE.Mesh(geo, mat)); o.frustumCulled = false
    const hole = () => { const g = new THREE.Group(), s = new THREE.Mesh(sphere(false), new THREE.MeshBasicMaterial({ color: 0x000000 })), q = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 }, c: { value: new THREE.Color(small ? 0x9fd0ff : 0xffb066) } }, vertexShader: 'varying vec2 vQ; void main(){ vQ=position.xy; vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.); float s=length(modelMatrix[0].xyz); gl_Position=projectionMatrix*(c+vec4(position.xy*s,0.,0.)); }', fragmentShader: `varying vec2 vQ; uniform float k; uniform vec3 c; void main(){ float r=length(vQ); vec3 g=c*(exp(-pow((r-1.12)*8.,2.))*1.5+exp(-max(r-1.,0.)*4.)*.4*step(1.,r)); gl_FragColor=vec4(g*k*smoothstep(2.2,1.6,r),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); g.add(s, q); s.renderOrder = 2; q.renderOrder = 3; return stage.add(g) }
    const h1 = hole(), h2 = hole(), one = 0.2 * (e.m1 / e.m1) ** 0.5 + 0.06, two = 0.26 * (e.m2 / e.m1) ** 0.6 + 0.02
    let t = 0, ph = 0
    const run = (dt: number) => {
      const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps
      for (let s = 0; s < steps; s++) {
        t += h; const left = far - t / slow, done = left < stop, f = done ? bell.f : Math.min(bell.f, pitch(left, m)), since = Math.max(0, (t - (far - stop) * slow)) / slow
        ph += (2 * Math.PI * f * h) / slow; const amp = done ? Math.exp(-since / bell.tau) : Math.min(1, (f / (end * 1.4)) ** (2 / 3)) * Math.min(1, t * 2)
        const shift = Math.max(1, Math.round((h / back) * N)); hist.copyWithin(4 * shift, 0); for (let i = 0; i < shift; i++) { hist[4 * i] = ph; hist[4 * i + 1] = amp }
      }
      const left = far - t / slow, f = pitch(Math.max(left, stop), m), sep = left > stop ? Math.max(0.24, 1.75 * (pitch(far, m) / f) ** (2 / 3)) : 0, q = e.m2 / (e.m1 + e.m2), a = ph / 2
      const A = [Math.cos(a) * sep * q, Math.sin(a) * sep * q], B = [-Math.cos(a) * sep * (1 - q), -Math.sin(a) * sep * (1 - q)], u = mat.uniforms, joined = left <= stop, g = joined ? 1.16 : 1
      h1.position.set(A[0], A[1], 0.05); h2.position.set(B[0], B[1], 0.05); h1.scale.setScalar(one * g); h2.scale.setScalar(two); h2.visible = !joined
      u.p1.value.set(...A as [number, number]); u.p2.value.set(...B as [number, number]); u.r12.value.set(one * 3.2 * g, joined ? 0 : two * 3.2); map.needsUpdate = true
    }
    for (let i = 0; i < 40; i++) run(stage.calm ? SEE / 41 : 0.02)
    stage.tick = (dt) => { if (stage.calm) return; if (t < SEE + 5) run(dt); else if (t < SEE + 8) { t += dt } else { t = 0; ph = 0 } return true }
  }, [e, mode, again])
  const lost = e.m1 + e.m2 - e.left, far = (e.mpc * 3.2616) / 1000, pts = useMemo(() => { const o: [number, number][] = [], n = 700, start = Math.max(0, clip.peak - (small ? 0.12 : 0.22)); for (let i = 0; i <= n; i++) { const t = start + (i / n) * (clip.peak + 0.03 - start); o.push([(t - clip.peak) * 1000, clip.data[Math.round(t * 22050)] ?? 0]) } return o }, [clip, small])
  return (
    <>
      <Pick legend="Show" value={mode} options={[['one', 'One collision'], ['all', `All ${all.length} so far`]]} onChange={setMode} />
      {mode === 'all' && <><Key items={[[PATTERN, 'Before'], [TRUE, 'After']]} /><p>Each arch is one event: two objects become one. Higher is heavier. Click any to hear it.</p></>}
      <label className="field">Event<select value={name} onChange={(v) => { setName(v.target.value); setMode('one'); setSound('') }}><optgroup label="Famous">{FAMOUS.filter((f) => all.some((x) => x.name === f[0])).map((f) => <option key={f[0]}>{f[0]}</option>)}</optgroup><optgroup label="All, newest first">{[...all].reverse().filter((x) => !FAMOUS.some((f) => f[0] === x.name)).map((x) => <option key={x.name}>{x.name}</option>)}</optgroup></select></label>
      <div><p className="big">{num(e.m1, e.m1 < 10 ? 1 : 0)} + {num(e.m2, e.m2 < 10 ? 1 : 0)} Suns become {num(e.left, e.left < 10 ? 1 : 0)}</p><p>{FAMOUS.find((f) => f[0] === e.name)?.[1] ?? (e.m1 < 3 ? 'Two neutron stars.' : e.m2 < 3 ? 'A neutron star and a black hole.' : 'Two black holes.')}</p></div>
      <Pick legend="Sound" value={tone} options={[[1, 'As it was'], [2, 'Higher, for small speakers']]} onChange={setTone} />
      <div className="row"><button className="btn primary" onClick={listen}>Hear it</button><button className="btn" onClick={() => { setAgain(again + 1); setMode('one') }}>Watch again</button></div>
      <p className="quiet small" role="status">{sound}</p>
      <Plot title="The wave, thousandths of a second from the merger" label="A wave that rises in pitch and strength, then stops." series={[{ pts, color: PATTERN, width: 1.5 }]} x={[pts[0][0], pts[pts.length - 1][0]]} y={[-1.1, 1.1]} xt={(small ? [-100, -50, 0] : [-200, -100, 0]).map((v) => [v, String(v)])} yt={[[0, '0']]} read={(x) => `${num(x)} ms, about ${num(x < 0 ? Math.min(bell.f, pitch(-x / 1000, m)) : bell.f)} vibrations a second`} note="Worked out from the measured masses, not the raw recording." />
      <Facts rows={[['How far away', far < 1 ? `${num(far * 1000)} million light-years` : `${num(far, 1)} billion light-years`], ['Turned into waves', e.known && lost > 0 ? `about ${num(lost, 1)} Suns of matter` : 'not measured'], ['Stretched Earth by', `up to ${num((strain(end(total), m, e.mpc) * 1.2742e7) / 1e-15, 0)} millionths of a billionth of a metre`], ['Signal strength', `${num(e.snr, 1)} × the noise`]]} />
      <p className="quiet small">Masses and distances: <a href="https://gwosc.org/eventapi/html/GWTC/" target="_blank" rel="noreferrer">Gravitational Wave Open Science Center</a>, best estimates with wide margins, often a tenth or more. The sheet is a picture of the ripples, hugely exaggerated and slowed; real ones pass through space in every direction. Black holes are drawn larger than life.</p>
    </>
  )
}
const end = (total: number) => plunge(total)
function graveyard(stage: Stage, all: Event[], go: (n: string) => void, chosen: string) {
  stage.galaxy(0.4)
  const s = [...all].sort((a, b) => a.m1 + a.m2 - b.m1 - b.m2), n = s.length, z = (m: number) => Math.log10(m) * 1.55 - 0.2, pre: number[] = [], post: number[] = [], P = new THREE.Color(PATTERN), T = new THREE.Color(TRUE), line: number[] = [], col: number[] = []
  s.forEach((e, i) => {
    const a = i * 2.39996, r = 0.5 + 3.6 * Math.sqrt((n - i) / n), w = 0.09, x = r * Math.cos(a), y = r * Math.sin(a), dx = -Math.sin(a) * w, dy = Math.cos(a) * w, A = [x - dx, y - dy, z(e.m1)], B = [x + dx, y + dy, z(e.m2)], C = [x, y, z(e.left)], hot = e.name === chosen ? 2.2 : 1
    pre.push(...A, ...B); post.push(...C)
    for (const q of [A, B]) { line.push(...q, ...C); col.push(P.r * 0.5 * hot, P.g * 0.5 * hot, P.b * 0.5 * hot, T.r * 0.8 * hot, T.g * 0.8 * hot, T.b * 0.8 * hot) }
    const text = `${e.name}\n${num(e.m1, 1)} + ${num(e.m2, 1)} → ${num(e.left, 1)} Suns`; stage.tips.push({ at: C, text, go: () => go(e.name) }, { at: A, text, go: () => go(e.name) })
  })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(line, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); stage.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))).frustumCulled = false
  stage.dots(Float32Array.from(pre), PATTERN, 7); stage.dots(Float32Array.from(post), TRUE, 10)
  for (const m of [1, 10, 100]) { stage.circle(4.3, '#8e9bd0', { opacity: 0.3 }, z(m)); stage.labels.push({ at: [4.3, 0, z(m)], text: m === 1 ? '1 Sun' : `${m} Suns` }) }
}
