import { useEffect, useMemo, useState } from 'react'
import { AGE, redshift, redshiftFor } from '../../engine/cosmos'
import { galaxyDust } from '../paint'
import { nearStars, type NearStar } from '../data'
import { Facts, num, Pick, Slider, useLoad, useScene } from '../parts'
import type { P3, Stage } from '../stage'

/** Things we see, with how long their light took, in years. */
const SEEN: [string, number, string][] = [
  ['The Moon', 1.28 / 31557600, 'You see it 1.3 seconds ago.'], ['The Sun', 499 / 31557600, 'If it went out, you would not know for 8 minutes.'], ['Neptune', 4.1 / 8766, 'Radio orders to a spacecraft there take over four hours.'],
  ['Proxima Centauri', 4.25, 'The nearest star after the Sun.'], ['Pleiades', 444, 'This light left as the telescope was about to be invented.'], ['Betelgeuse', 550, 'It could already have exploded, and we could not know. The distance is uncertain by about a fifth.'], ['Crab Nebula', 6500, 'People saw the star explode in 1054. It had really happened thousands of years earlier.'],
  ['Centre of the Milky Way', 26700, 'This light left during the last ice age.'], ['Andromeda galaxy', 2.5e6, 'Our ancestors were making their first stone tools.'], ['Virgo cluster', 5.4e7, 'Not long after the dinosaurs.'], ['Quasar 3C 273', 2.4e9, 'Life on Earth was still single cells.'],
  ['Galaxy MoM-z14', 1.353e10, 'One of the most distant galaxies confirmed, seen about 280 million years after the Big Bang.'], ['First light', 1.379e10, 'The glow of the whole young universe. No light can come from earlier.'],
]
const EARTH: [number, string][] = [[1, 'this year'], [30, 'the early web spreading around the world'], [57, 'people walking on the Moon'], [82, 'the end of the Second World War'], [120, 'the first aeroplanes'], [240, 'the first hot-air balloons'], [420, 'Galileo turning his telescope to Jupiter'], [700, 'the Black Death approaching Europe'], [1000, 'Viking ships crossing the Atlantic'], [2050, 'the Roman Empire'], [4600, 'the great pyramids being built'], [12000, 'the first farms'], [3e4, 'people painting caves in an ice age'], [3e5, 'the first modern humans'], [3e6, 'early ancestors walking upright'], [66.1e6, 'the last dinosaurs'], [2.3e8, 'the first dinosaurs'], [5.4e8, 'animals appearing in the sea'], [4.5e9, 'a world of oceans and single cells'], [1.4e10, 'nothing at all: the Earth did not exist yet']]
const agoText = (y: number) => (y < 1 / 8766 ? `${num(y * 31557600, 1)} seconds` : y < 1 / 365 ? `${num(y * 8766, 1)} hours` : y < 1e4 ? `${num(y, y < 10 ? 2 : 0)} years` : y < 1e6 ? `${num(y / 1000, y < 1e5 ? 1 : 0)} thousand years` : y < 1e9 ? `${num(y / 1e6, y < 1e7 ? 1 : 0)} million years` : `${num(y / 1e9, 2)} billion years`)
const R0 = Math.log10(1e-8), R1 = Math.log10(1.379e10), shell = (y: number) => 0.35 + 3.4 * ((Math.log10(Math.max(1e-8, y)) - R0) / (R1 - R0))
const DIR: P3[] = SEEN.map((_, i) => { const a = i * 2.39996; return [Math.cos(a), Math.sin(a), 0] })

export default function Lookback({ stage }: { stage: Stage }) {
  const [i, setI] = useState(7), [z, setZ] = useState(0.3), near = useLoad(nearStars)
  const s = SEEN[i], y = s[1], far = redshift(z), they = EARTH.find((e) => y <= e[0]) ?? EARTH[EARTH.length - 1]
  useEffect(() => stage.view({ pos: [2.2, -7.4, 4.3], min: 0.6, max: 26, spin: true }), [stage])
  useScene(stage, () => {
    stage.cine.glow(0.5, 0.6); stage.galaxy(0.35); stage.lamp([-20, -30, 12]); stage.ball('earth', 0.13)
    stage.labels.push({ at: [0, 0, 0], text: 'You, now', strong: true, dy: 24 })
    {
      // Shells of time: each ring is one moment in the past, and the light you see now left it then.
      SEEN.forEach(([, t], k) => { const r = shell(t), on = k === i; stage.circle(r, on ? '#ffd18a' : '#5b8cff', { opacity: on ? 0.95 : 0.22, width: on ? 2.4 : 1.1 }) })
      const last = shell(1.379e10), wall = galaxyDust(stage, last); stage.add(wall)
      const p = DIR[i].map((v) => v * shell(y)), n = 40, line: number[] = [], col: number[] = []
      for (let q = 0; q <= n; q++) { const f = 1 - q / n; line.push(p[0] * f, p[1] * f, p[2] * f); col.push(1, 0.75, 0.4) }
      stage.line(line, '#fff', { colors: col, width: 1.6, opacity: 0.55 })
      const beads = [0, 1, 2, 3, 4].map((k) => ({ o: stage.marker(p, '#fff1cf', 7), k: k / 5 })); let t = 0
      stage.tick = (dt) => { t += dt * 0.12; for (const b of beads) { const f = 1 - ((t + b.k) % 1); stage.move(b.o, p.map((v) => v * f)) } return !stage.calm }
    }
    SEEN.forEach(([name, t], k) => {
      const p = DIR[k].map((v) => v * shell(t)), star = k > 2
      stage.marker(p, k === i ? '#ffd18a' : star ? '#cdd8ff' : '#8e9bd0', k === i ? 13 : 8)
      stage.labels.push({ at: p, text: name, strong: k === i }); stage.tips.push({ at: p, text: `${name}\nSeen as it was ${agoText(t)} ago`, go: () => setI(k) })
    })
  }, [i])
  const stars = useMemo(() => (Array.isArray(near) ? view(near) : []), [near])
  return (
    <>
      <p className="quiet">Light takes time, so looking far away is looking into the past. Each ring is an older moment, all reaching you now.</p>
      <Pick legend="Look at" value={i} options={SEEN.map((q, k) => [k, q[0]])} onChange={setI} />
      <div aria-live="polite"><p className="big">You see it {agoText(y)} ago</p><p>{s[2]}</p></div>
      <Facts rows={[['What you see', `light that left ${agoText(y)} ago`], ['What it is like now', y < 1 ? 'almost surely the same' : 'worked out from models, never seen'], ['Looking back at you, now, they see', they[1]]]} />
      <h3>Who can see your lifetime?</h3>
      {stars.length ? <Facts rows={stars.map((q) => [q.name, `${new Date().getFullYear() - Math.round(q.ly)} on Earth`])} /> : <p className="quiet">{near === 'failed' ? 'The list of nearby stars couldn’t be downloaded.' : 'Loading nearby stars…'}</p>}
      <p className="quiet small">Someone on a planet at each star, with an impossibly good telescope, would be watching that year today.</p>
      <h3>Distance and redshift</h3>
      <Slider label="Light stretched by" value={Math.log10(z)} min={-2} max={Math.log10(1090)} step={0.005} text={`${num(1 + z, z < 1 ? 2 : z < 20 ? 1 : 0)} times`} onChange={(v) => setZ(10 ** v)} />
      <Facts rows={[['Redshift', num(z, z < 1 ? 3 : z < 20 ? 2 : 0)], ['Light left', `${num(far.back, 2)} billion years ago`], ['It was then', `${num(far.then, 2)} billion light-years away`], ['It is now', `${num(far.now, 1)} billion light-years away`], ['Its distance grows at', `${num(far.speed, 2)} × light speed`]]} />
      <div className="row"><button className="btn" onClick={() => setZ(redshiftFor(5))}>5 billion years ago</button><button className="btn" onClick={() => setZ(14.44)}>MoM-z14</button><button className="btn" onClick={() => setZ(1089)}>First light</button></div>
      <p className="quiet small">Growing faster than light breaks no rule: space itself is stretching, and nothing is overtaking light nearby. Uses the Planck 2018 measurements, an age of {num(AGE, 2)} billion years. Rings are spaced by powers of ten and directions are arranged for reading.</p>
    </>
  )
}
function view(near: NearStar[]) { return near.filter((s) => s.proper && s.ly > 4 && s.ly < 110 && s.mag < 2.2).sort((a, b) => a.ly - b.ly).slice(0, 10) }
