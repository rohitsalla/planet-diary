import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { set } from '../../store'
import { finds, type Finds as Data, type Row } from '../data'
import { Facts, Key, Loading, num, PATTERN, Pick, PLAIN, TRUE, useLoad, useScene, YOU } from '../parts'
import { Bars, Plot } from '../plot'
import type { Stage } from '../stage'

type Tab = 'sky' | 'seats' | 'worlds'
export default function Finds({ stage }: { stage: Stage }) {
  const d = useLoad(finds), [tab, setTab] = useState<Tab>('sky')
  return (
    <>
      <p className="quiet">The lab searched public catalogues for patterns, then checked each one on data it had not used.</p>
      <Pick legend="Question" value={tab} options={[['sky', 'Do planets affect us?'], ['seats', 'Is a planet missing?'], ['worlds', 'Rules other worlds follow']]} onChange={setTab} />
      {d && d !== 'failed' ? tab === 'sky' ? <Influence stage={stage} d={d} /> : tab === 'seats' ? <Seats stage={stage} d={d} /> : <Rules stage={stage} d={d} /> : <Loading of={d} />}
    </>
  )
}
const SHORT: Record<string, string> = { 'sunspot numbers': 'Sunspots', 'magnetic storminess': 'Magnetic storms', 'earthquakes of magnitude 7 and up': 'Earthquakes 7+', 'earthquakes of magnitude 6 and up': 'Earthquakes 6+', 'bright fireballs': 'Fireballs', 'small asteroids seen passing Earth': 'Small asteroids' }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
function why([rec, clock]: Row, second: boolean): string {
  if (second) return clock.startsWith('Saturn') ? 'Saturn takes 378 days to return to the same place beside the Sun, almost a year. This is most likely a leftover of the seasons, not Saturn.' : 'Not strong enough to stand out from chance.'
  if (rec.startsWith('small') && clock.includes('phase')) return 'Moonlight hides faint asteroids from telescopes. The rhythm is in our looking, not in the asteroids.'
  if (rec.startsWith('small') && clock.includes('time of year')) return 'Survey telescopes lose nights to summer cloud and gain them in long winter nights. Again, the rhythm is mostly in our looking.'
  if (rec.startsWith('magnetic')) return 'Real physics: around the equinoxes Earth’s magnetic field links more easily with the Sun’s. Known since the 1800s.'
  if (rec.startsWith('small')) return `${/^(Uranus|Neptune)/.test(clock) ? 'Seen from Earth, this planet returns to the same place beside the Sun almost once a year, so it copies the seasons. ' : ''}It fades once the seasons and the Moon’s phase are removed, so the planet is not needed to explain it.`
  return 'Not strong enough to stand out from chance.'
}
function Influence({ stage, d }: { stage: Stage; d: Data }) {
  const [clean, setClean] = useState(false), rows = clean ? d.scan.second : d.scan.first, [sel, setSel] = useState<string | null>(null)
  const recs = Object.keys(SHORT), clocks = useMemo(() => [...new Set(d.scan.first.map((r) => r[1]))].sort(), [d]), kept = rows.filter((r) => r[5]), pick = rows.find((r) => r[0] + r[1] === sel) ?? kept[0]
  useEffect(() => stage.view({ pos: [7.2, -10.8, 6.6], target: [1, 0, 0.6], min: 3, max: 24, spin: true }), [stage])
  useScene(stage, () => {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), n = rows.length, mk = (glow: number) => new THREE.ShaderMaterial({ uniforms: { glow: { value: glow } }, vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vN, vC; varying float vH; void main(){ vC=instanceColor; vN=normal; vH=position.z; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      #include <logdepthbuf_vertex>
      }`, fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vN, vC; varying float vH; uniform float glow; void main(){
      #include <logdepthbuf_fragment>
      float l=.45+.55*max(0.,dot(normalize(vN),normalize(vec3(.4,-.5,.8)))); gl_FragColor=vec4(vC*l*(.35+.65*vH)*glow,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })
    const o = new THREE.InstancedMesh(box, mk(1.5), n), M = new THREE.Matrix4(), c = new THREE.Color()
    rows.forEach((r, i) => {
      const x = (clocks.indexOf(r[1]) - (clocks.length - 1) / 2) * 0.3, y = (recs.indexOf(r[0]) - 2.5) * 0.72, h = Math.max(0.02, Math.max(0, r[3]) * 0.24)
      M.makeScale(0.2, 0.42, h).setPosition(x, y, 0); o.setMatrixAt(i, M); o.setColorAt(i, c.set(r === pick ? '#ffffff' : r[5] ? TRUE : '#4a62c8'))
      stage.tips.push({ at: [x, y, h], text: `${SHORT[r[0]]} and ${r[1]}\n${r[5] ? 'Stands out' : 'No better than chance'}`, go: () => setSel(r[0] + r[1]) })
    })
    stage.add(o)
    recs.forEach((r, i) => stage.labels.push({ at: [clocks.length * 0.15 + 0.15, (i - 2.5) * 0.72, 0], text: SHORT[r], strong: true }))
  }, [rows, pick])
  const shape = pick && d.shapes[`${pick[0]}|${pick[1]}`]
  return (
    <>
      <p className="big">No sign that planets stir up sunspots, storms or earthquakes</p>
      <p>Six records were tested against {clocks.length} sky clocks: the seasons, the Moon and the planets. Each rhythm was learned on the first half of a record and scored on the second half. Taller bars match better than chance.</p>
      <Pick legend="Bars show" value={clean ? 1 : 0} options={[[0, 'Everything'], [1, 'Seasons and Moon removed']]} onChange={(v) => { setClean(!!v); setSel(null) }} />
      <Key items={[[TRUE, `Stands out (${kept.length})`], ['#4a62c8', 'No better than chance']]} />
      <div className="picks">{kept.map((r) => <button key={r[0] + r[1]} aria-pressed={r === pick} onClick={() => setSel(r[0] + r[1])}><b>{SHORT[r[0]]}</b><small>{r[1]}</small></button>)}</div>
      {pick && <p><b>{SHORT[pick[0]]} and {pick[1]}.</b> {why(pick, clean)}</p>}
      {shape && <Bars title={`${cap(pick[0])}, on the unseen years`} label="Average level in twelve equal steps of the cycle, 1 is normal" max={Math.max(1.6, ...shape.test.map((v) => v ?? 0))} line={[1, 'Average']} rows={shape.test.map((v, i) => ({ v: v ?? 0, color: TRUE, name: pick[1].includes('phase') ? ({ 0: 'New', 6: 'Full' } as Record<number, string>)[i] ?? '' : ({ 0: 'Mar', 3: 'Jun', 6: 'Sep', 9: 'Dec' } as Record<number, string>)[i] ?? '' }))} read={(i) => `${num(100 * (shape.test[i] ?? 0))}% of average`} note={pick[1].includes('phase') ? 'From new Moon, through full, back to new.' : 'Each bar is about a month, starting at the March equinox.'} />}
      <Plot title="Magnetic storms repeat every 27 days" label="How well the storm level matches itself after each wait, peaking at 27 days" series={[{ pts: d.rotation.learn.map((v, i) => [i + 1, v]), color: PATTERN, name: 'First half' }, { pts: d.rotation.test.map((v, i) => [i + 1, v]), color: TRUE, name: 'Unseen half' }]} x={[1, 90]} y={[0, 0.7]} xt={[[1, '1'], [27, '27'], [54, '54'], [81, '81 days']]} yt={[[0, '0'], [0.5, '0.5']]} read={(x) => `After ${Math.round(x)} days: ${num(d.rotation.test[Math.round(x) - 1], 2)}`} note="The Sun turns once in about 27 days, bringing the same stormy spots back round to face us." />
      <Facts rows={[['Pairs tested', num(d.scan.tests)], ['Expected to look good by luck', `about ${num(d.scan.luck)}`], ['Records', `${num(d.sources.earthquakes)} earthquakes, ${num(d.sources.flybys)} asteroid passes, ${num(d.sources.sunspotDays)} days of sunspots`]]} />
      <p className="quiet small">Chance was measured with 320 wrong clocks for each pair, running 4 to 30% too fast or slow, and the bar for “stands out” allows for testing many pairs at once. A weak real effect could still be hiding below what this can see.</p>
      <Sources d={d} />
    </>
  )
}
function Seats({ stage, d }: { stage: Stage; d: Data }) {
  const list = d.seats.now, [name, setName] = useState(list[0][0]), s = list.find((x) => x[0] === name)!, [, , guess, a, b, planets] = s
  useEffect(() => stage.view({ pos: [0, -5.4, 3.8], min: 1.2, max: 14 }), [stage])
  useScene(stage, () => {
    const far = Math.max(...planets.map((p) => p[1])), R = (P: number) => 0.45 + 2 * (Math.log(P / planets[0][1]) / Math.log(far / planets[0][1]) || 0)
    stage.ball('sun', 0.16); stage.lamp()
    const all = planets.map((p, i) => { const r = R(p[1]); stage.circle(r, PLAIN, { opacity: 0.4 }); const o = stage.ball((p[2] ?? 5) > 8 ? 'jupiter' : (p[2] ?? 3) > 2.5 ? 'neptune' : (p[2] ?? 3) > 1.6 ? 'uranus' : 'mars', 0.035 + 0.012 * Math.sqrt(p[2] ?? 2)), l = { at: [0, 0, 0] as ArrayLike<number>, text: p[0].replace(name, '').trim() || p[0], strong: true }; stage.labels.push(l); return { o, l, r, P: p[1], f: i * 2.4 } })
    const gr = R(guess); stage.circle(gr, YOU, { opacity: 0.95, width: 2.4 })
    const ghost = stage.marker([gr, 0, 0], YOU, 22, true), gl = { at: [gr, 0, 0] as ArrayLike<number>, text: 'Empty seat?', strong: true }; stage.labels.push(gl)
    let t = 0
    const go = () => { for (const q of all) { const w = q.f + (t * 2.2) / Math.sqrt(q.P / planets[0][1]) ; q.o.position.set(q.r * Math.cos(w), q.r * Math.sin(w), 0); q.l.at = [q.r * Math.cos(w), q.r * Math.sin(w), 0] } const w = 1 + (t * 2.2) / Math.sqrt(guess / planets[0][1]), p = [gr * Math.cos(w), gr * Math.sin(w), 0]; stage.move(ghost, p); gl.at = p }
    go()
    if (!stage.calm) stage.tick = (dt) => { t += dt * 0.35; go(); return true }
  }, [name])
  const days = (P: number) => `${num(P, P < 10 ? 2 : P < 100 ? 1 : 0)} days`
  return (
    <>
      <p className="big">{num(100 * d.seats.within15)}% of its guesses landed within 15%</p>
      <p>Planets around one star are often evenly spaced, like beads. Where one gap is about twice the rest, a planet may be sitting there unseen. To test that, the lab hid known planets one at a time and guessed where they were.</p>
      <Facts rows={[['Planets hidden', num(d.seats.hidden)], ['Clear enough to guess', num(d.seats.guessed)], ['Typical miss', `${num(100 * d.seats.err)}% of its year`], ['Random guess in the same gap', `${num(100 * d.seats.luck[0])}%`]]} />
      <h3>Where a planet may be missing</h3>
      <div className="picks">{list.map((x) => <button key={x[0]} aria-pressed={x === s} onClick={() => setName(x[0])}><b>{x[0]}</b><small>a year of about {days(x[2])}</small></button>)}</div>
      <Facts rows={[['Known planets', num(planets.length)], ['Gap', `${days(a)} to ${days(b)}`], ['Best guess for its year', days(guess)]]} />
      <p className="quiet small"><b>These are guesses, not discoveries.</b> When the same rule was applied to what was known in each past year, it named {d.seats.named} seats, and only {d.seats.filled.length} has been filled since: Kepler-20 g, 10% away from the guess. The rest may be empty, too small, or tilted so they never cross their star. The idea is old: astronomers have used spacing rules since Titius and Bode in the 1700s. Orbits here are evenly stretched to show the spacing, not to scale.</p>
      <Sources d={d} />
    </>
  )
}
function Rules({ stage, d }: { stage: Stage; d: Data }) {
  const v = d.valley, top = Math.max(...v.new, ...v.old) * 1.08, h = d.ratios.hist
  useEffect(() => stage.view({ pos: [0.6, -7.6, 2.8], target: [0, 0, 0.75], min: 2, max: 18 }), [stage])
  useScene(stage, () => {
    stage.lamp([-20, -30, 18])
    for (let i = 0; i < v.r.length; i += 5) {
      const r = v.r[i]; if (r < 0.95 || r > 4.2) continue
      const x = (Math.log(r / 2) / Math.log(4.2 / 2)) * 3.3, z = v.all[i] / top, s = r * 0.055, dip = r > 1.62 && r < 2.02
      stage.line([x, 0, 0, x, 0, z * 2.2], dip ? '#ff8a5c' : PATTERN, { width: 5, opacity: 0.55 })
      stage.ball(r < 1.7 ? 'mars' : 'neptune', s, [x, 0, z * 2.2 + s])
      stage.tips.push({ at: [x, 0, z * 2.2 + s], text: `${num(r, 1)} × Earth’s width\n${num((100 * v.all[i]) / Math.max(...v.all))}% as common as the most common size` })
    }
    const at = (r: number) => (Math.log(r / 2) / Math.log(4.2 / 2)) * 3.3
    stage.labels.push({ at: [at(1.82), 0, 0], text: 'The dip', strong: true, dy: 22 }, { at: [at(1.25), 0, 0], text: 'Rocky', dy: 22 }, { at: [at(2.9), 0, 0], text: 'Puffy, with deep air', dy: 22 })
    stage.line([-3.6, 0, 0, 3.6, 0, 0], PLAIN, { opacity: 0.4, width: 1.2 })
  }, [d])
  const R = (k: string, w: 'old' | 'new') => d.ratios[k][w]
  return (
    <>
      <p className="big">Planet sizes dip at 1.8 times Earth’s width</p>
      <p>Around Sun-like stars, planets favour two sizes, with fewer in between. The likely reason: worlds caught in the middle lose their air to their star and shrink to bare rock.</p>
      <Plot title="How common each size is" label="Planet sizes, with a dip near 1.8 Earth widths in both older and newer discoveries" series={[{ pts: v.r.map((r, i) => [Math.log(r), v.old[i]]), color: PATTERN, name: `Found by ${v.cut}` }, { pts: v.r.map((r, i) => [Math.log(r), v.new[i]]), color: TRUE, name: 'Found since' }]} x={[Math.log(0.8), Math.log(5)]} y={[0, top]} xt={[[0, '1'], [Math.log(2), '2'], [Math.log(3), '3'], [Math.log(5), '5 × Earth']]} yt={[]} bands={[[Math.log(1.62), Math.log(2.02), 'rgba(255,138,92,.14)']]} read={(x) => `${num(Math.exp(x), 1)} × Earth`} note={`The dip sits at ${v.at[1]} in older finds and ${v.at[2]} in newer ones.`} />
      <p className="quiet small">In the newer planets the dip is deeper than in all 1,000 smoothed copies tried. In the older ones it is shallow, because sizes were measured less well.</p>
      <h3>Neighbours avoid perfect rhythm</h3>
      <Plot title="A planet’s year, compared with its inner neighbour’s" label="Number of neighbouring pairs by ratio of their years, peaking just outside 1.5 and 2" series={[{ pts: h.n.map((n, i) => [h.from + (i + 0.5) * h.step, n]), color: PATTERN, fill: true }]} x={[1, 3.6]} y={[0, Math.max(...h.n)]} xt={[[1, '1'], [1.5, '1.5'], [2, '2'], [3, '3 times']]} yt={[[0, '0'], [40, '40']]} read={(x) => `${num(x, 2)} times as long: ${h.n[Math.min(h.n.length - 1, Math.floor((x - h.from) / h.step))]} pairs`} note="Look just to the right of 1.5 and 2." />
      <Facts rows={[['Just above 1.5, newer finds', `${R('1.5', 'new')[0]} pairs`], ['Just below 1.5', `${R('1.5', 'new')[1]} pairs`], ['Just above 2, newer finds', `${R('2.0', 'new')[0]} pairs`], ['Just below 2', `${R('2.0', 'new')[1]} pairs`]]} />
      <p>Planets pile up slightly outside simple rhythms and leave the inside nearly empty. Tides and gas may have nudged them apart.</p>
      <h3>Neighbours match in size</h3>
      <p>Knowing one planet’s size tells you a lot about the next: the match is {num(d.siblings.new[0], 2)} out of 1 on {d.siblings.new[2]} newer pairs, where chance stays below {num(d.siblings.new[1], 2)}.</p>
      <h3>Gaps in the asteroid belt</h3>
      <p>The search also found {d.belt.gaps.length} lanes that Jupiter has cleared.</p>
      <div className="row"><button className="btn" onClick={() => set({ lab: 'belt' })}>See the gaps</button></div>
      <p className="quiet small">All of these were known before. The lab was not told them. It learned from planets found by {v.cut} and checked on {num(v.n[2])} found since. Telescopes find big, close-in planets most easily, so none of these charts is a fair count of the galaxy.</p>
      <Sources d={d} />
    </>
  )
}
const Sources = ({ d }: { d: Data }) => (
  <p className="quiet small">Data: <a href="https://exoplanetarchive.ipac.caltech.edu/" target="_blank" rel="noreferrer">NASA Exoplanet Archive</a>, <a href="https://ssd-api.jpl.nasa.gov/" target="_blank" rel="noreferrer">JPL</a>, <a href="https://earthquake.usgs.gov/" target="_blank" rel="noreferrer">USGS</a>, <a href="https://www.sidc.be/SILSO/" target="_blank" rel="noreferrer">WDC-SILSO, Royal Observatory of Belgium</a>, <a href="https://kp.gfz.de/" target="_blank" rel="noreferrer">GFZ Potsdam</a>. Searched on {new Date(d.made).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
)
