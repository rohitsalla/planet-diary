import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { ageAt, AGE, bareHeat, SUN_LIFE, sunAt } from '../../engine/cosmos'
import { corona, sunSurface } from '../../view/cinema'
import { airGlow, planetSkin, sphere, starColor } from '../paint'
import { Facts, num, Pick, Slider, useScene } from '../parts'
import type { Stage } from '../stage'

type Era = 'dawn' | 'young' | 'drift' | 'sun' | 'end'
type Fate = 'fade' | 'rip' | 'crunch'
const ERAS: [Era, string][] = [['dawn', 'First light'], ['young', 'Young Earth'], ['drift', 'Drifting continents'], ['sun', 'The Sun’s future'], ['end', 'The end']]
const SURE: Record<Era, string> = { dawn: 'Well measured. The first moments before this are not.', young: 'Pieced together from rocks and models. Dates are good to a few percent; the look is invented.', drift: 'Reconstructed from magnetism locked in rocks. Less certain the further back you go.', sun: 'Worked out from how stars like it are seen to age. Ages are good to roughly a tenth.', end: 'Speculation. Nobody knows which, if any, is right.' }
const EON = [[0, 4.52], [0.06, 4.5], [0.14, 4.45], [0.24, 4.38], [0.4, 3.5], [0.55, 2.85], [0.68, 2.4], [0.78, 2.2], [0.85, 0.75], [0.96, 0.62], [1, 0.6]], eon = (x: number) => lerp(EON, x)
const lerp = (rows: number[][], x: number) => { const i = Math.max(1, rows.findIndex((r) => r[0] >= x)), a = rows[i - 1] ?? rows[0], b = rows[i] ?? rows[rows.length - 1]; return a[1] + ((b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0] || 1)))) }
const MOON = [[0, 60.3], [0.62, 58], [2.46, 50.5], [3.2, 45], [4, 35], [4.4, 20], [4.5, 5]], DAY = [[0, 24], [0.62, 21.9], [2.46, 16.9], [3.2, 14], [4, 10], [4.5, 5]]
/** [position on the slider, title, story] */
const STORY: Record<Era, [number, string, string][]> = {
  dawn: [[0, 'The fog clears', 'Space cools enough for light to travel freely. We still receive that light today, as faint microwaves from every direction.'], [0.33, 'The dark ages', 'No stars yet. Gravity slowly gathers gas along invisible threads.'], [0.6, 'The first stars', 'Gas collapses and lights up. Within a few hundred million years there are galaxies.'], [0.86, 'Peak of star birth', 'Stars form about ten times faster than today, along the threads of the cosmic web.'], [0.97, 'The Sun is born', 'In one ordinary galaxy, a cloud collapses into a star and its planets.']],
  young: [[0, 'The Moon forms', 'A world the size of Mars strikes the young Earth. The debris gathers into the Moon, many times closer than now.'], [0.14, 'A sea of lava', 'The surface is molten and glowing, then slowly crusts over.'], [0.24, 'First oceans', 'Tiny crystals from this time show that liquid water was already here.'], [0.4, 'Life', 'The oldest widely accepted signs of life are about this old.'], [0.55, 'An orange sky', 'With no oxygen in the air, methane haze may have tinted the sky.'], [0.68, 'Oxygen', 'Tiny ocean life fills the air with oxygen. The planet freezes soon after.'], [0.86, 'Snowball Earth', 'Ice reaches the equator, or close to it, twice.']],
  drift: [[0.1, 'Life explodes', 'Around 540 million years ago most kinds of animal appear in the sea.'], [0.38, 'Plants take the land', 'Forests spread, and the first four-legged animals follow.'], [0.58, 'The Great Dying', 'About 252 million years ago huge eruptions wipe out most species.'], [0.63, 'Pangaea', 'Almost all land is one continent. The first dinosaurs walk across it.'], [0.7, 'The Atlantic opens', 'Pangaea tears apart. Africa and the Americas drift away from each other.'], [0.89, 'The impact', '66 million years ago an asteroid about 10 km wide ends the age of dinosaurs.'], [0.917, 'India meets Asia', 'The collision raises the Himalayas. They are still growing.'], [1, 'Today', 'You are here. Plates still move as fast as fingernails grow.']],
  sun: [[0, 'Today', 'The Sun is about halfway through its steady life.'], [0.066, 'Oceans at risk', 'In about a billion years it shines 10% brighter. That is probably enough to dry out the Earth.'], [0.2, 'The core runs out', 'Hydrogen is used up at the centre. The Sun begins to swell.'], [0.53, 'Red giant', 'It swallows Mercury and Venus, and probably Earth.'], [0.8, 'A glowing shell', 'It sheds its outer layers. The bare core lights them up for a few thousand years.'], [0.88, 'White dwarf', 'What remains is as heavy as half a Sun and as small as the Earth. It only cools from now on.']],
  end: [],
}
const ENDS: Record<Fate, { name: string; what: string; rows: [number, string, string][] }> = {
  fade: { name: 'It fades', what: 'What today’s measurements point to, if dark energy never changes.', rows: [[0, 'Galaxies drift apart', 'Beyond our own group, every galaxy fades out of view.'], [0.05, 'The last stars', 'After about 100 trillion years the smallest red dwarfs go out.'], [0.3, 'Dark remains', 'Only cold dead stars and black holes are left, and matter itself may slowly decay.'], [0.62, 'Black holes evaporate', 'Even they leak away. The largest last around 10¹⁰⁰ years.'], [0.96, 'Heat death', 'A thin, even, freezing glow. Nothing further can happen.']] },
  rip: { name: 'It rips', what: 'If dark energy grows stronger over time. Measurements allow it but do not suggest it.', rows: [[0, 'Faster and faster', 'Space expands ever more quickly.'], [0.5, 'Galaxies come apart', 'About 60 million years before the end, the Milky Way is pulled to pieces.'], [0.85, 'Planets, then atoms', 'In the last months planets leave their stars. In the last instant atoms are torn open.']] },
  crunch: { name: 'It collapses', what: 'If dark energy weakens and reverses. Some recent hints that it is changing keep this open.', rows: [[0, 'Expansion slows', 'Galaxies pause, then begin to fall back together.'], [0.5, 'The sky warms', 'Light from every direction is squeezed bluer and hotter.'], [0.85, 'The Big Crunch', 'Everything meets in heat and density like the beginning.']] },
}
const say = (years: number) => (years >= 1e9 ? `${num(years / 1e9, years < 1e10 ? 1 : 0)} billion` : years >= 1e6 ? `${num(years / 1e6)} million` : `${num(Math.round(years / 1000) * 1000)}`)
function when(era: Era, x: number, fate: Fate): string {
  if (era === 'dawn') return `${say(3.8e5 * (9.2e9 / 3.8e5) ** x)} years after the Big Bang`
  if (era === 'young') return `${num(eon(x), 2)} billion years ago`
  if (era === 'drift') return x > 0.999 ? 'Today' : `${num(600 * (1 - x))} million years ago`
  if (era === 'sun') { const y = sunAge(x) - 4.567; return y < 0.01 ? 'Today' : `In ${num(y, 2)} billion years` }
  const p = 10.5 + 90 * x; return fate === 'fade' ? `In about 10${[...String(Math.round(p))].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]).join('')} years` : fate === 'rip' ? `In at least ${num(20 + 5 * x)} billion years` : `In perhaps ${num(20 + 10 * x)} billion years`
}
const sunAge = (x: number) => { const q = 3 + x * (SUN_LIFE.length - 4), i = Math.min(SUN_LIFE.length - 2, Math.floor(q)); return SUN_LIFE[i][0] + (SUN_LIFE[i + 1][0] - SUN_LIFE[i][0]) * (q - i) }

export default function TimeMachine({ stage }: { stage: Stage }) {
  const [era, setEra] = useState<Era>('drift'), [x, setX] = useState(0.6), [on, setOn] = useState(true), [fate, setFate] = useState<Fate>('fade'), [lost, setLost] = useState(false)
  const live = useRef({ x: 0.6, on: true, jolt: 0 })
  live.current.on = on
  const go = (v: number, play = false) => { live.current.x = v; setX(v); setOn(play); stage.dirty = true }
  const open = (e: Era) => { setEra(e); go(0, !stage.calm) }
  useEffect(() => { if (stage.calm) setOn(false) }, [stage])
  useEffect(() => stage.view(era === 'dawn' || era === 'end' ? { pos: [0, -3.1, 0.9], min: 0.6, max: 8, fov: 55, spin: true } : era === 'sun' ? { pos: [0, -7.2, 3.1], min: 2, max: 40 } : { pos: [1.35, -2.7, 0.75], min: 1.4, max: 12 }), [stage, era])
  useScene(stage, () => {
    const pace = { dawn: 34, young: 38, drift: 46, sun: 40, end: 26 }[era]; let told = 0
    const draw = era === 'dawn' || era === 'end' ? web(stage, era === 'end' ? fate : null) : era === 'sun' ? dying(stage) : earth(stage, era, setLost)
    draw(live.current.x, 0)
    stage.tick = (dt) => {
      const l = live.current
      if (l.on) { l.x = Math.min(1, l.x + dt / pace); if (l.x >= 1) setOn(false) }
      draw(l.x, dt); told += dt
      if (told > 0.12 && l.on) { told = 0; setX(l.x) }
      return !stage.calm || l.on
    }
  }, [era, era === 'end' ? fate : ''])
  const rows = era === 'end' ? ENDS[fate].rows : STORY[era], at = rows.filter((r) => r[0] <= x + 0.004).at(-1) ?? rows[0]
  return (
    <>
      <p className="quiet">From the first light in the universe to its possible ends. Press play, or drag through time.</p>
      <Pick legend="Travel to" value={era} options={ERAS} onChange={open} />
      {era === 'end' && <Pick legend="How might it end?" value={fate} options={(Object.keys(ENDS) as Fate[]).map((f) => [f, ENDS[f].name])} onChange={(f) => { setFate(f); go(0, !stage.calm) }} />}
      <div aria-live="polite"><p className="big">{at[1]}</p><p>{at[2]}</p></div>
      <Slider label="Time" value={x} min={0} max={1} step={0.001} text={when(era, x, fate)} onChange={(v) => go(v)} />
      <div className="row"><button className="btn primary" onClick={() => { if (!on && x >= 1) go(0, true); else setOn(!on) }}>{on ? 'Pause' : 'Play'}</button></div>
      <div className="picks">{rows.map((r) => <button key={r[1]} aria-pressed={r === at} onClick={() => go(r[0])}><b>{r[1]}</b><small>{when(era, r[0], fate)}</small></button>)}</div>
      {era === 'drift' && lost && <p className="bad" role="alert">The map of ancient coastlines couldn’t be downloaded, so the land shown here is invented. Check your connection, then open this again.</p>}
      {era === 'dawn' && <Facts rows={dawnFacts(x)} />}
      {era === 'young' && <Facts rows={[['Length of a day', `about ${num(lerp(DAY, eon(x)))} hours`], ['The Moon’s distance', `about ${num((lerp(MOON, eon(x)) / 60.3) * 100)}% of today’s`]]} />}
      {era === 'sun' && <Facts rows={sunFacts(x)} />}
      <p className="quiet small"><b>How sure is this?</b> {SURE[era]} {era === 'end' ? ENDS[fate].what : ''}</p>
      {era === 'drift' && <p className="quiet small">Today’s coastlines, carried back on their plates, by Merdith and others (2021) through the <a href="https://gws.gplates.org/" target="_blank" rel="noreferrer">GPlates Web Service</a>, CC BY 4.0. Real shorelines rose and fell with the sea. Colours, clouds and ice are illustrative.</p>}
      {era === 'young' && <p className="quiet small">The continents shown before 600 million years ago are invented. The Moon is drawn closer than it was.</p>}
      {era === 'sun' && <p className="quiet small">Sizes of the Sun and orbits are to scale with each other. Orbits also widen as the Sun loses mass, which is not shown.</p>}
      {era === 'dawn' && <p className="quiet small">The web of matter grows here by a real approximation, Zel’dovich’s, from invented starting ripples.</p>}
    </>
  )
}
function dawnFacts(x: number): [string, string][] { const t = (3.8e5 * (9.2e9 / 3.8e5) ** x) / 1e9; let lo = 1e-4, hi = 1; for (let i = 0; i < 40; i++) { const m = Math.sqrt(lo * hi); if (ageAt(m) < t) lo = m; else hi = m } const T = 2.725 / lo; return [['Everything was closer by', `${num(1 / lo, 1 / lo < 10 ? 1 : 0)} times`], ['Glow of space', T > 300 ? `${num(T - 273)} °C` : `${num(T, 0)} degrees above absolute zero`], ['Age of the universe now', `${num(AGE, 1)} billion years`]] }
function sunFacts(x: number): [string, string][] { const s = sunAt(sunAge(x)), T = bareHeat(s.light, 1) + 33; return [['Stage', s.stage], ['Brightness', s.light < 0.01 ? 'less than 1% of today' : `${num(s.light, s.light < 10 ? 2 : 0)} × today`], ['Width', s.radius < 0.2 ? 'about the size of Earth' : `${num(s.radius, s.radius < 10 ? 2 : 0)} × today`], ['Surface', `${num(Math.round((s.heat - 273) / 100) * 100)} °C`], ['Earth, if it survived', s.light > 1.15 ? `above ${num(Math.round(T / 10) * 10)} °C` : `about ${num(T)} °C`]] }

function earth(stage: Stage, era: 'young' | 'drift', lost: (v: boolean) => void) {
  stage.lamp([-60, -90, 34])
  const m = planetSkin(stage, { water: 0.8, temp: 16, molten: 0, life: 1, air: 1, gas: 0, seed: 4.2 }), u = m.uniforms, o = stage.add(new THREE.Mesh(sphere(), m)), glow = airGlow(stage, 0x5fa8ff, 1), h = new THREE.Mesh(sphere(false), glow); h.scale.setScalar(1.12); o.add(h); o.rotation.x = 0.2
  stage.tex.get('continents', (t) => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.anisotropy = 1; t.needsUpdate = true; u.sheet.value = t; if (era === 'drift') u.mapK.value = 1; lost(false) }, () => lost(true))
  const moon = era === 'young' ? stage.ball('moon', 0.27) : null, tag = { at: [9, 9, 9] as ArrayLike<number>, text: 'Moon' }; if (moon) stage.labels.push(tag)
  const n = 2600, pos = new Float32Array(n * 3), rnd = Array.from({ length: n }, () => [Math.random(), Math.random() * 6.283, Math.random() - 0.5]), belt = era === 'young' ? stage.dots(pos, '#ff9a4d', 2.4) : null
  const lat = 22 / 57.3, lon = -68 / 57.3; u.hitAt.value.set(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat))
  let spin = era === 'drift' ? -0.9 : 0, ang = 0, was = -1, boom = 9
  return (x: number, dt: number) => {
    if (era === 'drift') {
      const age = 600 * (1 - x), k = age / 20, a = Math.min(30, Math.floor(k)); u.tileA.value = a; u.tileB.value = Math.min(30, a + 1); u.blend.value = k - a
      const land = age < 430 ? Math.min(1, (430 - age) / 60) : 0; u.life.value = land; u.dry.value = age > 200 && age < 330 ? 0.5 : 0.15; u.temp.value = lerp([[0, 14], [34, 18], [50, 27], [90, 28], [180, 22], [252, 29], [300, 13], [340, 15], [440, 12], [500, 24], [600, 16]], age)
      if (was >= 0 && was < 0.89 && x >= 0.89 && x < 0.9) boom = 0
      if (Math.abs(x - 0.89) < 0.0005 && Math.abs(was - 0.89) > 0.0005) boom = 0
      boom += dt; u.hit.value = boom < 6 ? Math.max(0.001, boom / 6) : 0; if (boom < 6) { const to = -Math.PI / 2 + 0.35 - lon; spin += (((to - spin + Math.PI) % 6.283 + 6.283) % 6.283 - Math.PI) * Math.min(1, dt * 3) }
    } else {
      const age = eon(x), ice = (age < 0.72 && age > 0.655) || (age < 0.65 && age > 0.63) || (age < 2.35 && age > 2.2), haze = Math.max(0, 1 - Math.abs(age - 2.85) / 0.45)
      u.molten.value = Math.min(1, Math.max(0, (age - 4.385) / 0.05)); u.water.value = age > 4.4 ? 0.05 : lerp([[0.6, 0.72], [2.5, 0.8], [3.8, 0.95], [4.3, 0.98]], age); u.life.value = 0; u.temp.value = ice ? -48 : age > 4.4 ? 300 : 24; u.dry.value = 0.4
      ;(u.haze.value as THREE.Color).set(0x5fa8ff).lerp(new THREE.Color(0xff8a3c), haze); u.hazeK.value = 1 + haze * 1.1; (glow.uniforms.color.value as THREE.Color).copy(u.haze.value as THREE.Color)
      ang += dt * 0.35; const near = 1.5 + 2.1 * Math.sqrt(Math.max(0, lerp(MOON, age) - 4) / 56), born = Math.min(1, Math.max(0, (4.495 - age) / 0.03)); moon!.visible = born > 0; moon!.scale.setScalar(0.27 * Math.max(0.05, born)); const p = [near * Math.cos(ang), near * Math.sin(ang), 0.12 * near * Math.sin(ang)]; moon!.position.set(p[0], p[1], p[2]); tag.at = born > 0.5 ? p : [1e6, 0, 0]
      belt!.visible = born < 1; if (born < 1) { rnd.forEach((q, i) => { const r = 1.3 + 1.1 * q[0], a = q[1] + (ang * 3) / r ** 1.5; pos.set([r * Math.cos(a), r * Math.sin(a), q[2] * 0.22 * r], 3 * i) }); belt!.geometry.attributes.position.needsUpdate = true }
    }
    if (!stage.calm && boom > 6) spin += dt * 0.07
    o.rotation.z = spin; was = x
  }
}
function dying(stage: Stage) {
  const m = sunSurface(stage.light), o = stage.add(new THREE.Mesh(sphere(), m)), c = corona(stage.light, 4.5), cu = (c.material as THREE.ShaderMaterial).uniforms, AU = 1.55 // drawing units in one Earth distance
  o.add(c); stage.lamp()
  const P = [['mercury', 0.387, 'Mercury'], ['venus', 0.723, 'Venus'], ['earth', 1, 'Earth'], ['mars', 1.524, 'Mars']] as const, balls = P.map(([b, a, n], i) => { stage.circle(a * AU, '#8e9bd0', { opacity: 0.35 }); const q = stage.ball(b, 0.045 + (b === 'earth' ? 0.015 : 0)), l = { at: [0, 0, 0] as ArrayLike<number>, text: n, strong: b === 'earth' }; stage.labels.push(l); return { q, a, l, f: i * 1.9 + 0.6 } })
  const shell = stage.add(new THREE.Mesh(sphere(), new THREE.ShaderMaterial({ uniforms: { time: stage.light.time, k: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vO, vN, vW; void main(){ vO=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vO, vN, vW; uniform float time, k;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.98,78.23,37.71)))*43758.5); } float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float s=0.; for(int a=0;a<8;a++){ vec3 o=vec3(mod(float(a),2.),mod(floor(float(a)/2.),2.),floor(float(a)/4.)); vec3 w=mix(1.-f,f,o); s+=w.x*w.y*w.z*h(i+o); } return s; }
      void main(){ vec3 p=normalize(vO); float r=pow(1.-abs(dot(normalize(vN),normalize(cameraPosition-vW))),1.5), f=.5*n3(p*4.+time*.03)+.3*n3(p*9.)+.2*n3(p*21.); gl_FragColor=vec4(mix(vec3(.1,.75,.7),vec3(1.,.22,.3),smoothstep(.35,.95,r))*r*(.3+1.6*f*f)*k,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })))
  let t = 0
  return (x: number, dt: number) => {
    t += stage.calm ? 0 : dt * 0.25
    const s = sunAt(sunAge(x)), r = Math.max(0.035, s.radius * 0.00465 * AU * (s.radius < 30 ? 12 - (11 * Math.min(30, s.radius)) / 30 : 1)), hue = starColor(Math.min(30000, Math.max(2600, s.heat))), h = m.uniforms.heat.value as THREE.Color
    h.setRGB(hue.r, hue.g / 0.86, hue.b / 0.62).multiplyScalar(1.1 / Math.max(hue.r, hue.g / 0.86, hue.b / 0.62) * Math.min(1.4, 0.6 + 0.4 * s.light ** 0.1)); (cu.heat.value as THREE.Color).copy(hue); cu.power.value = s.radius < 0.2 ? 0.4 : 0.9
    o.scale.setScalar(r)
    for (const b of balls) { const a = b.f + t / b.a ** 1.5, p = [b.a * AU * Math.cos(a), b.a * AU * Math.sin(a), 0]; b.q.position.set(p[0], p[1], p[2]); b.l.at = p; const gone = r > b.a * AU * 0.97; if (gone) b.q.userData.gone = x; const was = b.q.userData.gone as number | undefined; if (was !== undefined && x < was) b.q.userData.gone = undefined; b.q.visible = b.q.userData.gone === undefined && x < (b.a < 1.1 ? 0.57 : 2); b.l.at = b.q.visible ? p : [1e6, 0, 0] }
    const neb = Math.min(1, Math.max(0, (x - 0.8) / 0.12)); shell.visible = neb > 0; shell.scale.setScalar(0.6 + neb * 4 + Math.max(0, x - 0.92) * 20); (shell.material as THREE.ShaderMaterial).uniforms.k.value = neb * Math.max(0, 1 - Math.max(0, x - 0.92) / 0.08) * 0.9
  }
}
/** Matter gathering into a web: particles pushed along invented ripples, seen in a box that keeps pace with space. */
function web(stage: Stage, fate: Fate | null) {
  const n = 42, N = n ** 3, pos = new Float32Array(N * 3), R = Math.random; let k = 0
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (let c = 0; c < n; c++) for (const q of [a, b, c]) pos[k++] = ((q + 0.5 + (R() - 0.5) * 0.9) / n) * 2.6 - 1.3
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), W = 22, waves = Array.from({ length: W }, () => { const v = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(3 + 8 * rnd() ** 1.4); return new THREE.Vector4(v.x, v.y, v.z, rnd() * 6.283) })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const m = new THREE.ShaderMaterial({ uniforms: { w: { value: waves }, D: { value: 0 }, stars: { value: 0 }, warm: { value: 1 }, dim: { value: 1 }, grow: { value: 1 }, tear: { value: 0 }, k: { value: Math.min(devicePixelRatio || 1, 2) }, time: stage.light.time }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec4 w[${W}]; uniform float D, stars, warm, dim, grow, k, tear, time; varying vec3 vC; float h(vec3 p){ return fract(sin(dot(p,vec3(12.98,78.23,37.71)))*43758.5); }
      void main(){ vec3 q=position, d=vec3(0.); float rho=0.; for(int i=0;i<${W};i++){ float kk=length(w[i].xyz), a=.052*pow(3./kk,.35), ph=dot(w[i].xyz,q)+w[i].w; d+=w[i].xyz/kk*a*sin(ph)*D; rho-=a*kk*cos(ph)*D; }
      float edge=smoothstep(1.75,1.15,length(q)), id=h(q); vec3 x=(q+d+(vec3(h(q+1.),h(q+2.),h(q+3.))-.5)*tear)*grow; vec4 e=modelViewMatrix*vec4(x,1.); gl_Position=projectionMatrix*e;
      float dense=clamp(rho*.85+.25,0.,2.6), lit=stars*step(.62-dense*.3,id)*dense; vec3 gas=mix(vec3(.13,.18,.42),vec3(1.,.42,.12),warm); vec3 st=mix(vec3(1.,.72,.45),vec3(.62,.78,1.),fract(id*7.));
      vC=(gas*(.1+.42*dense*dense)*(1.-stars*.3)+st*lit*1.5*(.75+.25*sin(time*2.+id*40.)))*edge*dim; gl_PointSize=clamp((1.7+2.6*lit)*k*2.6/max(.35,-e.z),1.,10.); }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2., a=smoothstep(1.,0.,d); gl_FragColor=vec4(vC*a*a,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })
  const o = stage.add(new THREE.Points(g, m)); o.frustumCulled = false; stage.sky.visible = false; stage.cine.glow(0.55, 0.7)
  const u = m.uniforms, back = new THREE.Color()
  return (x: number) => {
    if (!fate) {
      const t = 3.8e5 * (9.2e9 / 3.8e5) ** x, T = 2971 * (3.8e5 / t) ** (2 / 3), hot = Math.max(0, Math.min(1, (T - 500) / 2470))
      u.D.value = 0.05 + 1.25 * (t / 9.2e9) ** (1 / 2.4); u.stars.value = Math.min(1, Math.max(0, (Math.log10(t) - 8) / 0.9)); u.warm.value = Math.min(1, hot * 1.4); u.dim.value = 0.55 + 0.45 * Math.min(1, x * 3)
      back.setRGB(1 * hot ** 1.3, 0.38 * hot ** 1.9, 0.1 * hot ** 3).multiplyScalar(0.95); back.r += 0.002; back.g += 0.003; back.b += 0.008
    } else {
      u.D.value = 1.3; u.stars.value = fate === 'fade' ? Math.max(0, 1 - x * 7) : 1; u.warm.value = fate === 'fade' ? 0.7 * Math.min(1, x * 5) : fate === 'crunch' ? x : 0; u.dim.value = fate === 'fade' ? Math.max(0.02, (1 - x) ** 2.2) : fate === 'crunch' ? 1 + 2.5 * x ** 4 : 1
      u.grow.value = fate === 'fade' ? 1 + x * 1.6 : fate === 'rip' ? 1 + (1 / (1.03 - x) - 1) * 0.12 : Math.max(0.05, 1 - x ** 2.2 * 0.95); u.tear.value = fate === 'rip' ? Math.max(0, x - 0.45) ** 2 * 2.5 : 0
      const h = fate === 'crunch' ? Math.max(0, x - 0.6) / 0.4 : 0; back.setRGB(0.9 * h ** 2 + 0.002, 0.55 * h ** 3 + 0.003, 0.3 * h ** 4 + 0.008)
    }
    stage.backdrop(back.getHex())
  }
}
