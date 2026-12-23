import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { burn, during, fromShip, gamma } from '../../engine/relativity'
import { toEcliptic, type Vec } from '../../engine/sky'
import { runtime } from '../../runtime'
import { GALAXY } from '../../view/cinema'
import { nearStars, type NearStar } from '../data'
import { Facts, Loading, num, Pick, Slider, useLoad, useScene } from '../parts'
import type { Stage } from '../stage'

const TO = ['Rigil Kentaurus', 'Sirius', 'Epsilon Eridani', 'Tau Ceti', 'Procyon', 'Vega', 'Fomalhaut', 'Arcturus', 'Capella', 'Aldebaran']
const PLAY = 26 // seconds for a whole journey
const heat = (bv: number) => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) // Ballesteros 2012
const PLANCK = `float bb(float l,float T){ return 1./(exp(min(14388./(l*T),70.))-1.); }
vec3 hue(float T){ vec3 c=vec3(bb(.61,T)*1.59,bb(.55,T)*2.67,bb(.465,T)*6.17)/vec3(bb(.61,5800.)*1.59,bb(.55,5800.)*2.67,bb(.465,5800.)*6.17); return c/max(c.r,max(c.g,c.b)); }`
const VERT = `attribute float mag; attribute float temp; attribute float far; varying vec3 vC; varying float vS; uniform vec3 ship, head; uniform float b, k;
${PLANCK}
void main(){
  vec3 q=far>.5?position:position-ship; float d=length(q); vec3 u=q/max(d,1e-6); float m=far>.5?mag:mag+5.*log(max(d,1e-3))/2.302585;
  float c=dot(u,head), g=1./sqrt(1.-b*b), s=1.+b*c, D=g*s; u=u/(g*s)+head*((c+b)/s-c/(g*s));
  // A hot body still looks like a hot body, only at D times the temperature and squeezed into 1/D² of the area.
  float gain=bb(.55,temp*D)/max(bb(.55,temp),1e-9)/(D*D); m-=2.5*log(max(gain,1e-12))/2.302585;
  float z=clamp(6.9-m*.92,0.,17.); vS=z; vC=hue(clamp(temp*D,900.,60000.))*clamp(1.15-m*.15,.1,3.4);
  gl_Position=projectionMatrix*viewMatrix*vec4(u*900.,1.); gl_PointSize=z<.7||d<.004?0.:max(1.6,z)*k; if(z<.7||d<.004) gl_Position=vec4(2.,2.,2.,1.);
}`
const FRAG = `varying vec3 vC; varying float vS; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,0.,d); gl_FragColor=vec4(vC*(a*a*a*2.+smoothstep(.42,.1,d)*.9),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const BACK = `varying vec3 vD; uniform sampler2D map; uniform vec3 head; uniform float b;${GALAXY}
${PLANCK}
void main(){ vec3 w=normalize(vD); float c=dot(w,head), g=1./sqrt(1.-b*b), s=1.-b*c; vec3 u=w/(g*s)+head*((c-b)/s-c/(g*s)); float D=1./(g*s); // where this light would come from at rest
  vec3 m=galaxy(map,normalize(u)); float gain=clamp(bb(.55,5200.*D)/bb(.55,5200.),0.,14.);
  gl_FragColor=vec4(m*(.25+m)*.95*gain*mix(vec3(1.),hue(clamp(5200.*D,900.,60000.)),step(.0001,b)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
export default function Flight({ stage }: { stage: Stage }) {
  const data = useLoad(nearStars)
  return (
    <>
      <p className="quiet">Close to the speed of light the whole sky slides forward and changes colour. These are real stars at their real distances.</p>
      {data && data !== 'failed' ? <Ship stage={stage} stars={data} /> : <Loading of={data} />}
    </>
  )
}
function Ship({ stage, stars }: { stage: Stage; stars: NearStar[] }) {
  const goals = useMemo(() => TO.map((n) => stars.find((s) => s.proper && s.name === n)).filter((s): s is NearStar => !!s), [stars])
  const [mode, setMode] = useState<'speed' | 'trip'>('speed'), [k, setK] = useState(38), [to, setTo] = useState(0), [g, setG] = useState(1), [x, setX] = useState(0), [on, setOn] = useState(false)
  const goal = goals[to], trip = burn(goal.ly, g), at = during(goal.ly, g, x * trip.ship), b = mode === 'speed' ? 1 - 10 ** (-k / 20) : at.b
  const head = useMemo(() => { const v = toEcliptic(goal.at), n = Math.hypot(...v); return v.map((q) => q / n) as Vec }, [goal])
  const ref = useRef<{ set: (b: number, ly: number) => void } | null>(null), play = useRef({ on: false, x: 0 }), latest = useRef({ b, ly: 0 })
  latest.current = { b, ly: mode === 'trip' ? at.ly : 0 }
  useEffect(() => { stage.view({ pos: [-head[0] * 0.01, -head[1] * 0.01, -head[2] * 0.01], inside: true, fov: 78 }) }, [stage, head])
  useScene(stage, () => {
    stage.sky.visible = false
    stage.cine.glow(0.7, 0.7)
    const { catalog } = runtime, dirs = catalog.directions(2461000), pos: number[] = [], mag: number[] = [], temp: number[] = [], far: number[] = []
    const near = stars.map((s) => { const e = toEcliptic(s.at); return { e, u: e.map((v) => v / s.ly), s } }), bright = near.filter((n) => n.s.mag < 7)
    for (const n of near) { pos.push(...n.e); mag.push(n.s.mag - 5 * Math.log10(n.s.ly)); temp.push(heat(Math.min(1.9, Math.max(-0.3, n.s.bv ?? 0.7)))); far.push(0) }
    if (!stars.some((s) => s.ly < 0.01)) { pos.push(0, 0, 0); mag.push(4.83 - 5 * Math.log10(32.6156)); temp.push(5772); far.push(0) } // the Sun, seen from outside
    const TONE: Record<string, number> = { '178,200,255': 14000, '208,222,255': 9000, '244,244,255': 7000, '255,240,214': 5600, '255,220,178': 4500, '255,202,156': 3700 }
    dirs.forEach((d, i) => {
      const m = catalog.stars[i].mag
      if (bright.some((n) => Math.abs(n.s.mag - m) < 0.8 && n.u[0] * d[0] + n.u[1] * d[1] + n.u[2] * d[2] > 0.9999985)) return // already placed in 3D
      pos.push(...d); mag.push(m); temp.push(TONE[catalog.stars[i].color] ?? 6000); far.push(1)
    })
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('mag', new THREE.Float32BufferAttribute(mag, 1)); geo.setAttribute('temp', new THREE.Float32BufferAttribute(temp, 1)); geo.setAttribute('far', new THREE.Float32BufferAttribute(far, 1))
    const u = { ship: { value: new THREE.Vector3() }, head: { value: new THREE.Vector3(...head) }, b: { value: 0 }, k: { value: Math.min(devicePixelRatio || 1, stage.cine.level === 2 ? 2 : 1.25) } }
    const pts = stage.add(new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending })))
    pts.frustumCulled = false
    const bm = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, head: u.head, b: u.b }, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: BACK, side: THREE.BackSide, depthTest: false, depthWrite: false })
    stage.tex.get('milkyway', (t) => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; bm.uniforms.map.value = t })
    const sky = stage.add(new THREE.Mesh(new THREE.SphereGeometry(950, 48, 32), bm)); sky.renderOrder = -20; sky.frustumCulled = false
    const named = near.filter((n) => n.s.proper && n.s.mag < 1.4 && !/ G\. /.test(n.s.name)), far1 = [...catalog.names].filter(([i, n]) => catalog.stars[i].mag < 1.2 && !named.some((q) => q.s.name === n))
    ref.current = { set: (b, ly) => {
      u.b.value = b; u.ship.value.set(head[0] * ly, head[1] * ly, head[2] * ly)
      const put = (d: ArrayLike<number>, text: string, strong = false) => { const v = fromShip(d, head, b).u; return { at: v.map((q) => q * 800), text, strong } }
      stage.labels = [...named.map((n) => { const r = n.e.map((v, i) => v - head[i] * ly), d = Math.hypot(...r); return put(r.map((v) => v / d), n.s.name) }), ...far1.map(([i, n]) => put(dirs[i], n))]
      const left = goal.ly - ly
      stage.labels = stage.labels.filter((l) => l.text !== goal.name)
      stage.labels.push({ at: head.map((q) => q * 800), text: left > 0.01 ? goal.name : `${goal.name}, arrived`, strong: true })
      if (ly > 0.05) stage.labels.push({ at: head.map((q) => -q * 800), text: 'The Sun', strong: true })
      stage.dirty = true
    } }
    ref.current.set(latest.current.b, latest.current.ly)
    stage.tick = (dt) => { if (!play.current.on) return false; const n = Math.min(1, play.current.x + dt / PLAY); play.current.x = n; setX(n); if (n >= 1) { play.current.on = false; setOn(false) } return true }
  }, [stars, head])
  useEffect(() => { ref.current?.set(latest.current.b, latest.current.ly) })
  const run = (v: boolean) => { if (v && x >= 1) { play.current.x = 0; setX(0) } play.current.on = v; setOn(v); stage.dirty = true }
  const seek = (v: number) => { play.current.x = v; setX(v) }
  const pct = (b: number) => `${num(b * 100, b > 0.9999 ? 4 : b > 0.99 ? 3 : b > 0.9 ? 2 : 1)}%`
  return (
    <>
      <Pick legend="Try" value={mode} options={[['speed', 'Any speed'], ['trip', 'Fly to a star']]} onChange={(m) => { setMode(m); run(false) }} />
      <fieldset><legend>Heading for</legend><div className="chips">{goals.map((s, i) => <button key={s.name} type="button" className="chip plain" aria-pressed={i === to} onClick={() => { setTo(i); seek(0); run(false) }}>{s.name === 'Rigil Kentaurus' ? 'Alpha Centauri' : s.name}</button>)}</div></fieldset>
      {mode === 'speed' ? (
        <>
          <Slider label="Speed" value={k} min={0} max={80} step={0.5} text={`${pct(b)} of light speed`} onChange={setK} />
          <p className="big">{b < 0.005 ? 'Standing still' : `1 year aboard, ${num(gamma(b), gamma(b) < 10 ? 2 : 0)} years at home`}</p>
          <Facts rows={[['Light from ahead', b < 0.005 ? 'Unchanged' : `${num(gamma(b) * (1 + b), 1)} times bluer`], ['Light from behind', b < 0.005 ? 'Unchanged' : `${num(gamma(b) * (1 + b), 1)} times redder`], ['Half of all stars crowd within', `${num((Math.acos(b) * 180) / Math.PI, 0)}° of dead ahead`]]} />
        </>
      ) : (
        <>
          <Slider label="Push" value={g} min={0.1} max={3} step={0.1} text={`${num(g, 1)} g${g === 1 ? ', like standing on Earth' : ''}`} onChange={setG} />
          <p className="big">{num(trip.ship, 1)} years for you, {num(trip.earth, 1)} on Earth</p>
          <div className="row"><button className="btn primary" onClick={() => run(!on)}>{on ? 'Pause' : x >= 1 ? 'Fly again' : x > 0 ? 'Carry on' : 'Launch'}</button></div>
          <Slider label="Journey" value={Math.round(x * 1000)} min={0} max={1000} text={x >= 1 ? 'Arrived' : x > 0.5 ? 'Slowing down' : 'Speeding up'} onChange={(v) => seek(v / 1000)} />
          <Facts rows={[['Speed now', `${pct(at.b)} of light speed`], ['Aged aboard', `${num(x * trip.ship, 2)} years`], ['Passed at home', `${num(at.earth, 2)} years`], ['Distance left', `${num(Math.max(0, goal.ly - at.ly), 2)} light-years`]]} />
        </>
      )}
      <p className="quiet small"><b>Physics:</b> exact special relativity. No engine known could do this: even perfect fuel would need to outweigh the ship many times over. Stars are treated as smooth glowing bodies, so their colours are close but not exact. Stars beyond 130 light-years stay put, because the nearby catalogue ends there.</p>
    </>
  )
}
