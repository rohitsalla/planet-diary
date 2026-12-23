import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { BODIES, ORBITING } from '../../bodies'
import { eclipses, localSolar } from '../../engine/eclipses'
import type { Body } from '../../engine/ephemeris'
import { astrometric, AU, angle, toEcliptic } from '../../engine/sky'
import { CIVIL_END_JD, formatDate, nowJd } from '../../engine/time'
import { trips } from '../../engine/patterns'
import { runtime } from '../../runtime'
import { useBirth } from '../birth'
import { nearStars } from '../data'
import { surface } from '../paint'
import { BirthForm, Facts, MONTHS, num, useLoad, useScene } from '../parts'
import type { P3, Stage } from '../stage'

interface Sheet { phase: number; waxing: boolean; moonKm: number; closest: [string, number]; spot: Record<string, P3>; laps: number; km: number; }
const squeeze = (v: ArrayLike<number>, k = 1): P3 => { const r = Math.hypot(v[0], v[1], v[2]), f = r ? (k * r ** 0.48) / r : 0; return [v[0] * f, v[1] * f, v[2] * f] }
const moonName = (p: number, up: boolean) => (p < 0.02 ? 'New Moon, unseen' : p > 0.98 ? 'Full Moon' : `${num(p * 100)}% lit and ${up ? 'growing' : 'shrinking'}`)
function measure(b: ReturnType<typeof useBirth>): Sheet {
  const { eph } = runtime, now = nowJd(), sun = astrometric(eph, 'sun', b.jd), moon = astrometric(eph, 'moon', b.jd), later = astrometric(eph, 'moon', b.jd + 0.2), dir = (q: unknown) => (q as { u: P3 }).u
  const lit = (1 - Math.cos(angle(dir(sun), dir(moon)) / 57.29578)) / 2, grow = angle(dir(astrometric(eph, 'sun', b.jd + 0.2)), dir(later)) > angle(dir(sun), dir(moon)), e = eph.state('earth', b.jd, new Float64Array(6))
  const spot: Record<string, P3> = {}; let near: [string, number] = ['', Infinity]
  for (const x of ORBITING) { const s = eph.state(x, b.jd, new Float64Array(6)); spot[x] = toEcliptic(s).map((v) => v / AU) as P3; if (x !== 'earth') { const d = Math.hypot(s[0] - e[0], s[1] - e[1], s[2] - e[2]) / AU; if (d < near[1]) near = [BODIES[x].name, d] } }
  const laps = trips(eph, 'earth', b.jd, now)
  return { phase: lit, waxing: grow, moonKm: (moon as { km: number }).km, closest: near, spot, laps, km: laps * 9.4e8 }
}
export default function Certificate({ stage }: { stage: Stage }) {
  const b = useBirth(), stars = useLoad(nearStars), [name, setName] = useState(''), [s, setS] = useState<Sheet | null>(null), [bad, setBad] = useState(false), [seen, setSeen] = useState<{ past: number; next: string | null; total: string | null } | null>(null), pic = useRef<HTMLCanvasElement>(null)
  useEffect(() => { let on = true; setBad(false); setSeen(null); void (async () => { const now = nowJd(); await runtime.eph.ensure(b.jd, now + 1); if (on) setS(measure(b)) })().catch(() => on && setBad(true)); return () => { on = false } }, [b])
  useEffect(() => { // eclipses in this lifetime, and the next ones over the birthplace
    let on = true; const tick = async () => { await new Promise<void>((r) => setTimeout(r)); if (!on) throw new Error('left') }
    void (async () => { const { eph } = runtime, now = nowJd(), past = (await eclipses(eph, b.jd, now, tick)).length, ahead = (await eclipses(eph, now, CIVIL_END_JD - 5, tick)).filter((e) => e.type === 'solar').map((e) => ({ e, l: localSolar(eph, e, b.place) })), hit = ahead.find((x) => x.l && x.l.cover > 0.05), full = ahead.find((x) => x.e.kind === 'total' || x.e.kind === 'hybrid'); if (on) setSeen({ past, next: hit ? `${formatDate(hit.e.jd, 'short')}, ${num(hit.l!.cover * 100)}% covered` : null, total: full ? formatDate(full.e.jd, 'short') : null }) })().catch(() => {})
    return () => { on = false }
  }, [b])
  const reach = useMemo(() => { if (!Array.isArray(stars)) return null; const ly = (nowJd() - b.jd) / 365.25, r = stars.filter((x) => x.ly <= ly), named = r.filter((x) => x.proper && !/ G\. /.test(x.name)); return { ly, n: r.length, last: named.at(-1)?.name ?? null } }, [stars, b])
  useEffect(() => stage.view({ pos: [0.6, -5.8, 4.1], min: 0.8, max: 20, spin: true }), [stage])
  useScene(stage, () => {
    if (!s) return
    stage.lamp(); stage.cine.glow(0.5, 0.6); stage.ball('sun', 0.12)
    const K = 0.42; for (const x of ORBITING) { const q = squeeze(s.spot[x], K), r = Math.hypot(...q), size: Partial<Record<Body, number>> = { jupiter: 0.1, saturn: 0.085, uranus: 0.065, neptune: 0.065, pluto: 0.025, mercury: 0.032 }; stage.ball(x, size[x] ?? 0.045, q); stage.circle(r, BODIES[x].color, { opacity: x === 'earth' ? 0.8 : 0.32, width: x === 'earth' ? 2 : 1.2 }); stage.labels.push({ at: q, text: x === 'earth' ? 'You began here' : BODIES[x].name, strong: x === 'earth' }) }
    // Light that left Earth at that moment, still spreading.
    const e = squeeze(s.spot.earth, K), m = stage.add(new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), surface(stage, 'float r=pow(1.-abs(dot(normalize(vN),normalize(cameraPosition-vW))),3.); gl_FragColor=vec4(vec3(1.,.72,.36)*(.012+.8*r)*k,1.);', { k: { value: 0.6 } }, { transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }, 'uniform float k;'))); m.position.set(...e); let t = 0
    stage.tick = (dt) => { t = (t + dt * 0.16) % 1; m.scale.setScalar(0.05 + t * 5); (m.material as THREE.ShaderMaterial).uniforms.k.value = 1 - t; return !stage.calm }
    if (stage.calm) m.scale.setScalar(1.4)
  }, [s])
  const when = `${b.d} ${MONTHS[b.m - 1]} ${b.y}, ${b.time}`
  const rows: [string, string][] = s ? [['The Moon', moonName(s.phase, s.waxing)], ['Its distance', `${num(s.moonKm)} km`], ['Nearest planet', `${s.closest[0]}, ${num(s.closest[1] * 149.6)} million km`], ['Trips round the Sun since', num(s.laps, 2)], ['Distance travelled on Earth’s orbit', `${num(s.km / 1e9, 1)} billion km`], ...(reach ? [['Your light has reached', `${num(reach.n)} stars${reach.last ? `, as far as ${reach.last}` : ''}`]] as [string, string][] : []), ...(seen ? [['Eclipses somewhere on Earth so far', num(seen.past)], [`Next in ${b.place.name}`, seen.next ?? 'none before 2036'], ['Next total eclipse of the Sun anywhere', seen.total ?? 'after 2035']] as [string, string][] : [])] : []
  useEffect(() => { if (s && pic.current) void document.fonts.ready.then(() => pic.current && draw(pic.current, s, rows, name, when, b.place.name)) }) // redrawn whenever anything shown changes
  const save = () => pic.current?.toBlob((x) => { if (!x) return; const a = document.createElement('a'); a.href = URL.createObjectURL(x); a.download = 'cosmic-certificate.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) })
  return (
    <>
      <p className="quiet">The state of the Solar System at the moment you arrived, worked out from real positions. No fortune-telling, only facts.</p>
      <BirthForm withPlace />
      <label className="field">Name on the certificate<input maxLength={40} value={name} placeholder="Optional" onChange={(e) => setName(e.target.value)} /></label>
      {bad && <p className="bad" role="alert">The planet positions couldn’t be downloaded. Check your connection, then open this again.</p>}
      {s ? <><canvas ref={pic} width={1200} height={1600} className="paper" role="img" aria-label={`Certificate for ${when}. The same facts are listed below.`} /><div className="row"><button className="btn primary" onClick={save}>Save as a picture</button></div><Facts rows={rows} /></> : !bad && <p className="quiet" role="status">Working out the positions…</p>}
      <p className="quiet small">{b.example ? 'Showing an example until you enter your own moment. ' : ''}The picture is made in your browser and nothing is sent. Eclipse views count a flat horizon and no clouds. Your light is any light that left Earth then.</p>
    </>
  )
}
/** The certificate as a picture: the real layout of the planets, seen from above. */
function draw(c: HTMLCanvasElement, s: Sheet, rows: [string, string][], name: string, when: string, place: string) {
  const x = c.getContext('2d')!, W = c.width, H = c.height, serif = "'Newsreader Variable', Georgia, serif", sans = "'Instrument Sans Variable', system-ui, sans-serif"
  const g = x.createRadialGradient(W / 2, 640, 40, W / 2, 640, 1150); g.addColorStop(0, '#1b2766'); g.addColorStop(0.45, '#0c1339'); g.addColorStop(1, '#050817'); x.fillStyle = g; x.fillRect(0, 0, W, H)
  runtime.catalog.directions(2461000).forEach((d, i) => { const q = runtime.catalog.stars[i]; if (d[2] < 0) return; const r = Math.acos(d[2]) / (Math.PI / 2) * 900, a = Math.atan2(d[1], d[0]), X = W / 2 + r * Math.cos(a), Y = 640 - r * Math.sin(a); x.fillStyle = `rgba(${q.color},${Math.max(0.06, 0.55 - q.mag * 0.08)})`; x.beginPath(); x.arc(X, Y, Math.max(0.7, 2.7 - q.mag * 0.36), 0, 7); x.fill() })
  x.strokeStyle = 'rgba(255,209,138,.55)'; x.lineWidth = 2; x.strokeRect(40, 40, W - 80, H - 80); x.strokeStyle = 'rgba(255,209,138,.22)'; x.strokeRect(52, 52, W - 104, H - 104)
  x.textAlign = 'center'; x.fillStyle = '#ffd18a'; x.font = `500 25px ${sans}`; x.fillText('A place in the Solar System', W / 2, 124)
  x.fillStyle = '#edf0fd'; let size = 78; const title = name.trim() || 'A new inhabitant of Earth'; do { x.font = `400 ${size}px ${serif}`; size -= 3 } while (x.measureText(title).width > W - 200 && size > 30); x.fillText(title, W / 2, 210)
  x.fillStyle = '#b7c2ec'; x.font = `450 29px ${sans}`; x.fillText(`${when}, ${place}`, W / 2, 264)
  const cx = W / 2, cy = 640, K = 330 / 39 ** 0.48; const glow = x.createRadialGradient(cx, cy, 2, cx, cy, 90); glow.addColorStop(0, '#fff3d0'); glow.addColorStop(0.12, '#ffc766'); glow.addColorStop(1, 'rgba(255,160,60,0)'); x.fillStyle = glow; x.beginPath(); x.arc(cx, cy, 90, 0, 7); x.fill()
  for (const b of ORBITING) {
    const [px, py] = squeeze(s.spot[b], K), r = Math.hypot(px, py), me = b === 'earth'; x.strokeStyle = me ? 'rgba(105,196,255,.95)' : 'rgba(142,155,208,.35)'; x.lineWidth = me ? 2.5 : 1.4; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke()
    const R = b === 'jupiter' ? 15 : b === 'saturn' ? 13 : b === 'uranus' || b === 'neptune' ? 11 : me ? 10 : 7; x.fillStyle = BODIES[b].color; x.beginPath(); x.arc(cx + px, cy - py, R, 0, 7); x.fill(); if (b === 'saturn') { x.strokeStyle = BODIES[b].color; x.lineWidth = 3; x.beginPath(); x.ellipse(cx + px, cy - py, 25, 7, -0.35, 0, 7); x.stroke() }
    x.font = `${me ? 600 : 450} 21px ${sans}`; x.fillStyle = me ? '#edf0fd' : '#b7c2ec'; x.textAlign = px < 0 ? 'right' : 'left'; x.fillText(me ? 'Earth, and you' : BODIES[b].name, cx + px + (px < 0 ? -R - 9 : R + 9), cy - py + 7)
  }
  let y = 1062; for (const [k, v] of rows) { x.textAlign = 'left'; x.fillStyle = '#b7c2ec'; x.font = `450 25px ${sans}`; x.fillText(k, 118, y); x.textAlign = 'right'; x.fillStyle = '#edf0fd'; x.font = `500 25px ${sans}`; x.fillText(v, W - 118, y); x.strokeStyle = 'rgba(142,155,208,.22)'; x.lineWidth = 1; x.beginPath(); x.moveTo(118, y + 15); x.lineTo(W - 118, y + 15); x.stroke(); y += 48 }
  x.textAlign = 'center'; x.fillStyle = '#8e9bd0'; x.font = `450 19px ${sans}`; x.fillText('Positions from NASA JPL DE441. Orbits are squeezed to fit. Made with Planet Diary.', W / 2, H - 74)
}
