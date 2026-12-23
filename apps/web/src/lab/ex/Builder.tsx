import { useEffect, useMemo, useState } from 'react'
import { runtime } from '../../runtime'
import * as THREE from 'three'
import { bareHeat } from '../../engine/cosmos'
import { check, cosmicTwin, pack, unpack, type World } from '../../engine/worlds'
import { notify } from '../../store'
import { corona, ringMesh, sunSurface } from '../../view/cinema'
import { airGlow, planetSkin, rockMesh, sphere, starColor } from '../paint'
import { Facts, num, Pick, Slider, useScene } from '../parts'
import type { Stage } from '../stage'

const EARTH: World = { name: 'Another Earth', star: 1, d: 1, mass: 1, water: 0.71, air: 1, tilt: 23.4, day: 24, moon: true, moonAt: 60.3, rings: false, twin: 0, seed: 4 }
const MADE: [string, Partial<World>][] = [['Earth again', {}], ['Ocean world', { name: 'Pelagia', mass: 1.4, water: 1, air: 1.4, d: 1.05, seed: 21 }], ['Desert', { name: 'Arid', water: 0.05, d: 0.98, air: 0.6, moon: false, seed: 9 }], ['Snowball', { name: 'Boreas', d: 1.45, air: 0.8, seed: 33 }], ['Red-dwarf world', { name: 'Vesper', star: 0.2, d: 0.105, water: 0.6, moon: false, seed: 12 }], ['Lava world', { name: 'Cinder', d: 0.02, mass: 2, water: 0, air: 0.02, moon: false, seed: 17 }], ['Ringed giant', { name: 'Aurelia', mass: 150, d: 6, rings: true, air: 90, water: 0, day: 10, moonAt: 12, seed: 50 }], ['Two suns', { name: 'Doublet', twin: 0.25, d: 1.45, star: 1, air: 2, seed: 77 }]]
const MARK = { yes: ['✓', '#7ee2a8'], strained: ['!', '#ffc46b'], no: ['✕', '#ff8f7a'] } as const
const shared = () => (runtime.sharedWorld ? unpack(runtime.sharedWorld) : null)
export default function Builder({ stage }: { stage: Stage }) {
  const [w, setW] = useState<World>(() => shared() ?? { ...EARTH, name: 'Aelora', d: 0.98, mass: 1.25, water: 0.62, air: 1.2, rings: true, moonAt: 34, seed: 28 }), r = useMemo(() => check(w), [w]), put = (p: Partial<World>) => setW((o) => ({ ...o, ...p }))
  const gas = r.r > 1.8 && w.mass > 6, airless = w.air < 0.01 || r.verdicts.some((v) => v.title === 'The air escapes')
  const looks = useMemo(() => ({ gas, water: r.temp > 110 ? 0 : airless ? 0 : w.water, temp: Math.round(r.temp / 2) * 2, molten: Math.min(1, Math.max(0, (r.temp - 700) / 500)), life: r.verdicts.every((v) => v.ok !== 'no') && r.temp > -12 && r.temp < 52 && !gas && w.water > 0.02 && !airless ? 1 : 0, air: airless ? 0 : Math.min(3, w.air), locked: r.locked }), [r, w.water, w.air, gas, airless])
  useEffect(() => stage.view({ pos: [0.9, -3.5, 0.9], min: 1.4, max: 24 }), [stage])
  useScene(stage, () => {
    const hue = starColor(r.heat), sunAt = [-62, -46, 20]; stage.lamp(sunAt); stage.cine.glow(0.45, 0.6)
    const size = Math.min(9, Math.max(0.5, 0.0046505 * r.starR / w.d * 76 * 1.6)), star = (at: number[], s: number) => { const m = sunSurface(stage.light), h = m.uniforms.heat.value as THREE.Color; h.setRGB(hue.r, hue.g / 0.86, hue.b / 0.62).multiplyScalar(1.1 / Math.max(hue.r, hue.g / 0.86, hue.b / 0.62)); const o = stage.add(new THREE.Mesh(sphere(false), m)); o.position.set(at[0], at[1], at[2]); o.scale.setScalar(s); const c = corona(stage.light, 5, hue); (c.material as THREE.ShaderMaterial).uniforms.power.value = 0.8; o.add(c) }
    star(sunAt.map((v) => -v * 1.0).map((v, i) => (i === 1 ? 74 : i === 0 ? 34 : v * -0.55)), size); if (w.twin) star([52, 70, 21], size * 0.8)
    const dusty = r.temp > 60, haze = gas ? (r.temp < -100 ? 0x9fd0ff : 0xffd9a8) : dusty ? 0xffb070 : w.star < 0.5 ? 0x8fc0ff : 0x5fa8ff, m = planetSkin(stage, { water: looks.water, temp: looks.temp, molten: looks.molten, life: looks.life, air: looks.air, gas: gas ? 1 : 0, seed: (w.seed % 997) * 0.37, star: new THREE.Color(1, 1, 1).lerp(hue, 0.55), haze, hazeK: Math.min(2.2, 0.15 + looks.air * 0.8), locked: looks.locked })
    const tilt = stage.add(new THREE.Group()); tilt.rotation.y = (w.tilt * Math.PI) / 180; const o = new THREE.Mesh(sphere(), m); o.scale.z = gas ? 0.94 : 1; tilt.add(o)
    if (looks.air > 0.01 || gas) { const a = new THREE.Mesh(sphere(false), airGlow(stage, haze, Math.min(1.3, 0.25 + looks.air * 0.5))); a.scale.setScalar(1.1); tilt.add(a) }
    if (w.rings) { const g = ringMesh(stage.light, stage.tex.get); g.scale.setScalar(0.95); tilt.add(g) }
    const moon = w.moon && !r.verdicts.some((v) => /steals|breaks up/.test(v.title)) ? stage.add(rockMesh(stage, w.seed)) : null, far = 2.4 + 0.9 * Math.log10(Math.max(1.2, w.moonAt)); if (moon) { moon.scale.setScalar(0.16); stage.circle(far, '#8e9bd0', { opacity: 0.18 }) }
    let t = 0.8; const spin = looks.locked ? 0 : Math.min(0.5, 2.2 / Math.max(2, w.day)); const move = () => { o.rotation.z = t * spin; moon?.position.set(far * Math.cos(t * 0.13 + 3.6), far * Math.sin(t * 0.13 + 3.6), 0.12 * far) }; move()
    stage.tick = (dt) => { if (stage.calm) return; t += dt; move(); return true }
  }, [looks.water, looks.temp, looks.molten, looks.life, looks.air, looks.locked, gas, w.star, w.d, w.rings, w.moon, w.moonAt, w.tilt, w.twin, w.seed, w.day])
  const no = r.verdicts.filter((v) => v.ok === 'no').length, hard = r.verdicts.filter((v) => v.ok === 'strained').length, temp = r.temp
  useEffect(() => { runtime.sharedWorld = null }, [])
  const share = async () => { const url = `${location.origin}${location.pathname}#lab=build&world=${pack(w)}`; try { await navigator.clipboard.writeText(url); notify('Link copied. It opens this world.') } catch { prompt('Copy this link', url) } }
  const log = (l: string, k: 'star' | 'd' | 'mass' | 'day' | 'moonAt', lo: number, hi: number, text: string) => <Slider label={l} value={Math.log10(w[k])} min={Math.log10(lo)} max={Math.log10(hi)} step={0.005} text={text} onChange={(v) => put({ [k]: 10 ** v })} />
  return (
    <>
      <p className="quiet">Design a planet. Physics decides whether it can work.</p>
      <label className="field">Name<input maxLength={24} value={w.name} onChange={(e) => put({ name: e.target.value })} /></label>
      <div aria-live="polite"><p className="big">{no ? `${w.name || 'It'} can’t have oceans or life as we know it` : hard ? `${w.name || 'It'} might work, with difficulty` : `${w.name || 'It'} could be a home`}</p></div>
      <ul className="verdicts">{r.verdicts.map((v) => <li key={v.title}><b style={{ color: MARK[v.ok][1] }} aria-label={v.ok === 'yes' ? 'Works' : v.ok === 'no' ? 'Fails' : 'Difficult'}>{MARK[v.ok][0]}</b><span><strong>{v.title}</strong> {v.why}</span></li>)}</ul>
      <div className="row"><button className="btn primary" onClick={() => setW(cosmicTwin(Math.random))}>Find a cosmic twin</button><button className="btn" onClick={() => void share()}>Share this world</button></div>
      {log('Star’s mass', 'star', 0.1, 8, `${num(w.star, 2)} Suns`)}
      {log('Distance from the star', 'd', 0.01, 30, `${num(w.d, w.d < 1 ? 3 : 2)} × Earth’s`)}
      {log('Planet’s mass', 'mass', 0.05, 5000, `${num(w.mass, w.mass < 10 ? 2 : 0)} Earths`)}
      {!gas && <Slider label="Water" value={w.water} min={0} max={1} step={0.01} text={`${num(w.water * 100)}% of the surface`} onChange={(v) => put({ water: v })} />}
      {!gas && <Slider label="Air" value={Math.sqrt(w.air)} min={0} max={9.5} step={0.02} text={w.air < 0.005 ? 'none' : `${num(w.air, w.air < 10 ? 2 : 0)} × Earth’s`} onChange={(v) => put({ air: v * v })} />}
      <Slider label="Tilt" value={w.tilt} min={0} max={90} text={`${num(w.tilt)}°`} onChange={(v) => put({ tilt: v })} />
      {!r.locked && log('Length of a day', 'day', 1, 2400, w.day < 72 ? `${num(w.day, w.day < 10 ? 1 : 0)} hours` : `${num(w.day / 24)} days`)}
      <div className="row"><button className="btn" aria-pressed={w.moon} onClick={() => put({ moon: !w.moon })}>Moon</button><button className="btn" aria-pressed={w.rings} onClick={() => put({ rings: !w.rings })}>Rings</button><button className="btn" aria-pressed={!!w.twin} onClick={() => put({ twin: w.twin ? 0 : 0.25 })}>Second sun</button></div>
      {w.moon && log('Moon’s distance', 'moonAt', 1.5, 400, `${num(w.moonAt, w.moonAt < 10 ? 1 : 0)} planet radii`)}
      {!!w.twin && <Slider label="Gap between the suns" value={Math.log10(w.twin)} min={-1.3} max={2} step={0.01} text={`${num(w.twin, w.twin < 10 ? 2 : 0)} AU`} onChange={(v) => put({ twin: 10 ** v })} />}
      <Pick legend="Start from" value="" options={MADE.map(([n]) => [n, n])} onChange={(n) => setW({ ...EARTH, ...MADE.find((m) => m[0] === n)![1] })} />
      <h3>Life there</h3>
      <Facts rows={[['A year', r.year < 2 ? `${num(r.year * 24)} hours` : r.year < 900 ? `${num(r.year)} days` : `${num(r.year / 365.25)} Earth years`], ['Average temperature', gas ? `${num(bareHeat(r.light, w.d))} °C near the cloud tops` : `${num(temp)} °C`], ['Width', `${num(r.r, 1)} Earths`], ['You would weigh', `${num(r.g * 100)}% of now`], ['The sun looks', `${num((r.starR / w.d) * 100)}% of its size here`], ...(looks.life ? [['Things growing there might be', w.star < 0.6 ? 'dark, to catch dim red light' : r.g > 1.6 ? 'low and sturdy' : r.g < 0.6 ? 'tall and thin' : 'much like ours']] as [string, string][] : [])]} />
      <p className="quiet small"><b>Imagined:</b> land, clouds and colours are invented. The rules are real but simple: how stars shine, how far oceans can last (Kopparapu 2013), how air escapes, how tides stop a spin and where orbits stay steady. Real climates depend on much more. Whether life would begin, nobody knows.</p>
    </>
  )
}
