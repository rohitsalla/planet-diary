import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { BELT_EPOCH, type Belt as Data } from '../../engine/belt'
import type { Body } from '../../engine/ephemeris'
import { AU, toEcliptic } from '../../engine/sky'
import { formatDate, nowJd } from '../../engine/time'
import { runtime } from '../../runtime'
import { belt, finds, type Finds } from '../data'
import { Facts, Key, Loading, num, Pick, PLAIN, Slider, useLoad, useScene } from '../parts'
import { Plot } from '../plot'
import type { Stage } from '../stage'

const HUES = { belt: '#c9a27a', near: '#ff7a5c', trojan: '#5fd0c0', hilda: '#a58bff' }
const both = async () => ({ b: await belt(), f: await finds() })
export default function Belt({ stage }: { stage: Stage }) {
  const d = useLoad(both)
  return (
    <>
      <p className="quiet">Every dot is a real asteroid on its real orbit. Straighten the orbits and the gaps that Jupiter cleared appear.</p>
      {d && d !== 'failed' ? <Swarm stage={stage} b={d.b} f={d.f} /> : <Loading of={d} />}
    </>
  )
}
function Swarm({ stage, b, f }: { stage: Stage; b: Data; f: Finds }) {
  const [flat, setFlat] = useState(false), [rate, setRate] = useState(60), [jd, setJd] = useState(nowJd), [gap, setGap] = useState<number | null>(null)
  const s = useRef({ jd, flat: 0, want: 0, rate, gap: null as number | null })
  s.current.want = flat ? 1 : 0; s.current.rate = rate; s.current.gap = gap
  useEffect(() => stage.view({ pos: [2.5, -9, 5.2], min: 1.5, max: 30 }), [stage])
  const error = useScene(stage, async (alive) => {
    const { eph } = runtime
    await eph.ensure(nowJd())
    if (!alive()) return
    const el = new Float32Array(b.n * 4), el2 = new Float32Array(b.n * 2), col = new Float32Array(b.n * 3), C = Object.fromEntries(Object.entries(HUES).map(([k, v]) => [k, new THREE.Color(v)])) as Record<keyof typeof HUES, THREE.Color>
    for (let k = 0; k < b.n; k++) {
      el.set([b.a[k], b.e[k], b.i[k], b.om[k]], 4 * k); el2.set([b.w[k], b.m[k]], 2 * k)
      const c = b.a[k] * (1 - b.e[k]) < 1.3 ? C.near : b.a[k] > 5 && b.a[k] < 5.4 ? C.trojan : b.a[k] > 3.8 && b.a[k] < 4.1 ? C.hilda : C.belt
      col.set([c.r, c.g, c.b], 3 * k)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.n * 3), 3)); g.setAttribute('el', new THREE.BufferAttribute(el, 4)); g.setAttribute('el2', new THREE.BufferAttribute(el2, 2)); g.setAttribute('hue', new THREE.BufferAttribute(col, 3))
    const u = { t: { value: 0 }, flat: { value: 0 }, k: { value: Math.min(devicePixelRatio || 1, 2) }, gap: { value: 0 } }
    const m = new THREE.ShaderMaterial({ uniforms: { t: u.t, sq: u.flat, k: u.k, gap: u.gap }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 el; attribute vec2 el2; attribute vec3 hue; varying vec3 vC; uniform float t, sq, k, gap;
        void main(){ float a=el.x, e=el.y, M=mod(el2.y+.01720209895/(a*sqrt(a))*t,6.2831853), E=M+e*sin(M); for(int i=0;i<5;i++) E-=(E-e*sin(E)-M)/(1.-e*cos(E));
          vec2 p=a*vec2(cos(E)-e,sqrt(1.-e*e)*sin(E)); p=mix(p,a*vec2(cos(M),sin(M)),sq);
          float cw=cos(el2.x), sw=sin(el2.x), co=cos(el.w), so=sin(el.w), in_=el.z*(1.-sq), ci=cos(in_), si=sin(in_); vec2 q=vec2(p.x*cw-p.y*sw,p.x*sw+p.y*cw);
          vec4 mv=modelViewMatrix*vec4(co*q.x-so*ci*q.y,so*q.x+co*ci*q.y,si*q.y,1.);
          vC=hue*(1.+.15*sq); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(9./-mv.z,1.,3.2)*k;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec3 vC; void main(){
          #include <logdepthbuf_fragment>
          float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC*smoothstep(1.,.2,d),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })
    const pts = stage.add(new THREE.Points(g, m)); pts.frustumCulled = false
    stage.ball('sun', 0.13); stage.lamp()
    const who: [Body, number][] = [['mercury', 0.02], ['venus', 0.035], ['earth', 0.037], ['mars', 0.03], ['jupiter', 0.12]], st = new Float64Array(6)
    const balls = who.map(([w, r]) => { const l = { at: [0, 0, 0] as ArrayLike<number>, text: w[0].toUpperCase() + w.slice(1), strong: w === 'jupiter' }; stage.labels.push(l); return { w, o: stage.ball(w, r), l } })
    ;[0.387, 0.723, 1, 1.524, 5.203].forEach((r) => stage.circle(r, PLAIN, { opacity: 0.22 }))
    const ring = stage.circle(1, '#ffffff', { opacity: 0.95, width: 2 }); ring.visible = false
    let told = 0
    const place = () => {
      const c = s.current
      u.t.value = c.jd - BELT_EPOCH; u.flat.value = c.flat * c.flat * (3 - 2 * c.flat)
      if (eph.ready(c.jd)) for (const q of balls) { const p = toEcliptic(eph.state(q.w, c.jd, st)).map((v) => v / AU); q.o.position.set(p[0], p[1], p[2]); q.l.at = p }
      else void eph.ensure(c.jd).catch(() => {})
      ring.visible = c.gap !== null; if (c.gap !== null) ring.scale.setScalar(c.gap)
    }
    place()
    stage.tick = (dt) => {
      const c = s.current, step = stage.calm ? 1 : dt / 1.6, d = c.want - c.flat
      c.flat += Math.sign(d) * Math.min(Math.abs(d), step); c.jd += dt * c.rate; told += dt
      if (c.jd > nowJd() + 36500) c.jd = nowJd()
      if (told > 0.25) { told = 0; setJd(c.jd) }
      place()
      return true
    }
  }, [b])
  const h = f.belt.hist, x0 = f.belt.edges[0], dx = f.belt.edges[1], top = Math.max(...h)
  const near = (x: number) => f.belt.gaps.reduce((p, q) => (Math.abs(q.at - x) < Math.abs(p.at - x) ? q : p))
  return (
    <>
      <Pick legend="Show each asteroid" value={flat ? 1 : 0} options={[[0, 'Where it is'], [1, 'At its average distance']]} onChange={(v) => { setFlat(!!v); if (v) stage.view({ pos: [0, -4.4, 8.6], min: 1.5, max: 30 }); else setGap(null) }} />
      <Slider label="Speed" value={rate} min={0} max={400} step={10} text={rate ? `${rate} days a second` : 'Paused'} onChange={setRate} />
      <Key items={[[HUES.belt, 'Main belt'], [HUES.near, 'Comes near Earth’s orbit'], [HUES.hilda, 'Hildas'], [HUES.trojan, 'Jupiter’s Trojans']]} />
      <Plot title="How many, at each average distance" label={`Number of asteroids by average distance from the Sun, with gaps at ${f.belt.gaps.map((g) => g.a).join(', ')} AU`} series={[{ pts: h.map((n, i) => [x0 + (i + 0.5) * dx, n] as [number, number]), color: HUES.belt, fill: true, width: 1.6 }]} x={[2, 3.6]} y={[0, top]} xt={[[2, '2 AU'], [2.5, '2.5'], [3, '3'], [3.5, '3.5']]} yt={[[0, '0'], [Math.round(top / 200) * 100, num(Math.round(top / 200) * 100)]]} now={gap ?? undefined}
        read={(x) => `${num(x, 2)} AU: ${num(h[Math.min(h.length - 1, Math.max(0, Math.floor((x - x0) / dx)))])} asteroids`} note="Choose a gap below to mark it." pick={(x) => { setGap(near(x).at); setFlat(true) }} />
      <div className="picks">{f.belt.gaps.map((g) => <button key={g.a} aria-pressed={gap === g.at} onClick={() => { setGap(g.at); setFlat(true) }}><b>{num(g.a, 2)} AU</b><small>{g.ratio.replace(':', ' laps to Jupiter’s ')}</small></button>)}</div>
      {error && <p className="bad">{error}</p>}
      <Facts rows={[['Date shown', formatDate(jd, 'short')], ['Asteroids drawn', num(b.n)]]} />
      <p className="quiet small"><b>Real data</b> from JPL’s Small-Body Database: the largest known asteroids out to Jupiter, roughly 5 km across and up. The gaps were found by the lab’s search on a random half of the catalogue and checked on the other half. Daniel Kirkwood first noticed them in 1866. The dots follow fixed ellipses, which drift from the truth over decades. Dot sizes are not to scale.</p>
    </>
  )
}
