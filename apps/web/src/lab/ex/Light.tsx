import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { toEcliptic } from '../../engine/sky'
import { formatDate, nowJd } from '../../engine/time'
import { useBirth } from '../birth'
import { nearStars, type NearStar } from '../data'
import { BirthForm, Facts, Loading, num, PLAIN, Slider, useLoad, useScene } from '../parts'
import type { Stage } from '../stage'

const LY = 365.25
const hasName = (s: NearStar) => s.proper && !/ G\. /.test(s.name) // skip catalogue numbers such as 268 G. Cet
export default function Light({ stage }: { stage: Stage }) {
  const data = useLoad(nearStars)
  return (
    <>
      <p className="quiet">Light that left Earth when you were born is still travelling. This bubble shows how far it has got.</p>
      <BirthForm withPlace={false} />
      {data && data !== 'failed' ? <Bubble stage={stage} stars={data} /> : <Loading of={data} />}
    </>
  )
}
function Bubble({ stage, stars }: { stage: Stage; stars: NearStar[] }) {
  const b = useBirth(), now = nowJd(), age = (now - b.jd) / LY
  const [extra, setExtra] = useState(0), r = Math.min(129, Math.max(0, age + extra))
  useEffect(() => setExtra(0), [b])
  useEffect(() => { const d = Math.max(14, age * 2.7); stage.view({ pos: [d * 0.35, -d, d * 0.5], min: 4, max: 420, spin: true }) }, [stage, b])
  const placed = useMemo(() => stars.map((s) => toEcliptic(s.at)), [stars])
  useScene(stage, () => {
    const lim = Math.max(20, r * 1.5), pos: number[] = [], col: number[] = [], warm = new THREE.Color('#ffd9a0'), cold = new THREE.Color('#5d74c4')
    let named = 0
    stars.forEach((s, i) => {
      if (s.ly > lim) return
      const c = s.ly <= r ? warm : cold
      pos.push(...placed[i]); col.push(c.r, c.g, c.b)
      if (s.proper || s.ly < 13) stage.tips.push({ at: placed[i], text: `${s.name}\n${num(s.ly, 1)} light-years\n${s.ly <= r ? `Reached on ${formatDate(b.jd + s.ly * LY, 'short')}` : `Arrives on ${formatDate(b.jd + s.ly * LY, 'short')}`}` })
      if (hasName(s) && s.mag < 3.5 && named++ < 24) stage.labels.push({ at: placed[i], text: s.name, strong: s.ly <= r })
    })
    stage.dots(Float32Array.from(pos), '#fff', 7, Float32Array.from(col))
    if (r > 0.05) {
      const m = stage.add(new THREE.Mesh(new THREE.SphereGeometry(r, 64, 40), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })))
      m.renderOrder = -1
      stage.circle(r, '#ffd9a0', { opacity: 0.7, width: 1.6 })
      const u = stage.circle(r, '#ffd9a0', { opacity: 0.35 }); u.rotation.x = Math.PI / 2
      const v = stage.circle(r, '#ffd9a0', { opacity: 0.35 }); v.rotation.y = Math.PI / 2
    }
    stage.circle(lim, PLAIN, { opacity: 0.12 })
    stage.marker([0, 0, 0], '#ffffff', 12)
    stage.labels.push({ at: [0, 0, 0], text: 'Us', strong: true })
  }, [stars, placed, r, b])
  const inside = stars.filter((s) => s.ly <= r), next = stars.find((s) => s.ly > r && hasName(s)) ?? stars.find((s) => s.ly > r), last = inside.filter(hasName).at(-1)
  return (
    <>
      <Slider label="Wait longer" value={extra} min={0} max={Math.max(1, Math.floor(129 - age))} text={extra ? `${extra} year${extra > 1 ? 's' : ''} from now` : 'Today'} onChange={setExtra} />
      <p className="big">{extra ? 'Your light will have passed' : 'Your light has passed'} {num(inside.length)} known star{inside.length === 1 ? '' : 's'}</p>
      <Facts rows={[['Distance travelled', `${num(r, 1)} light-years`], ...(last ? [['Last named star reached', `${last.name}, ${num(last.ly, 1)} ly`]] as [string, string][] : []), ...(next ? [['Next named star', next.name], ['Light arrives', formatDate(b.jd + next.ly * LY, 'short')]] as [string, string][] : [])]} />
      <p className="quiet small">Tap a star for its date. Anyone there would see Earth as one faint point, not a person. Many dim stars are missing from this catalogue, distances are uncertain by about 1% or more for some, and each star is drawn where it was in 2000. Star data: HYG database, CC BY-SA 4.0.</p>
    </>
  )
}
