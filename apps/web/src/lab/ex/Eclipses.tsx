import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { bodies, eclipses, localSolar, lunarPath, shadowAt, spinDoubt, type Eclipse } from '../../engine/eclipses'
import { clockIn } from '../../engine/local'
import { calendarToJd, formatDate, isCivil, nowJd, yearOf } from '../../engine/time'
import { runtime } from '../../runtime'
import { surface, sphere } from '../paint'
import { CitySearch, Facts, goToMap, num, Pick, Slider, useScene, YOU } from '../parts'
import { setPlace, usePlace } from '../place'
import type { P3, Stage } from '../stage'

const DEG = 180 / Math.PI, on = (lat: number, lon: number, r = 1): P3 => [r * Math.cos(lat / DEG) * Math.cos(lon / DEG), r * Math.cos(lat / DEG) * Math.sin(lon / DEG), r * Math.sin(lat / DEG)]
const pause = () => new Promise<void>((r) => setTimeout(r))
const KIND: Record<string, string> = { total: 'Total', annular: 'Ring', hybrid: 'Total and ring', partial: 'Partial', penumbral: 'Faint' }
interface Track { t: number; lat: number; lon: number; umbra: number }

export default function Eclipses({ stage }: { stage: Stage }) {
  const { eph } = runtime, here = usePlace(), [q, setQ] = useState(here?.name ?? '')
  const [year, setYear] = useState(() => yearOf(nowJd())), [type, setType] = useState<'solar' | 'lunar'>('solar'), [list, setList] = useState<Eclipse[] | null>(null), [bad, setBad] = useState(false), [pick, setPick] = useState<Eclipse | null>(null), [x, setX] = useState(0.5), [play, setPlay] = useState(false)
  useEffect(() => {
    let live = true; setBad(false); setList(null)
    const from = Math.max(calendarToJd(year, 1, 1), year === yearOf(nowJd()) ? nowJd() - 1 : 0), id = setTimeout(() => void eclipses(eph, from, calendarToJd(year + 12, 1, 1), async () => { await pause(); if (!live) throw new Error('left') }).then((l) => { if (!live) return; setList(l); setPick(l.find((e) => e.type === type && e.kind !== (type === 'lunar' ? 'penumbral' : 'partial')) ?? l[0]) }, () => live && setBad(true)), 250)
    return () => { live = false; clearTimeout(id) }
  }, [year, eph])
  const shown = list?.filter((e) => e.type === type) ?? []
  const track = useMemo((): Track[] => { if (!pick || pick.type !== 'solar') return []; const o: Track[] = []; for (let i = 0; i <= 260; i++) { const t = pick.jd + (i / 260 - 0.5) * 0.18, s = shadowAt(eph, t); if (s) o.push({ t, ...s }) } return o }, [pick, eph])
  const half = pick?.type === 'solar' ? 0.115 : 0.13, at = pick ? pick.jd + (x - 0.5) * 2 * half : 0, live = useRef({ x, play }); live.current = { x, play }
  const put = useRef<((x: number) => void) | null>(null)
  useEffect(() => { put.current?.(x); stage.dirty = true }, [x, stage])
  useEffect(() => { setX(0.5) }, [pick])
  useEffect(() => { if (type === 'solar') { const m = track[track.length >> 1] ?? { lat: 20, lon: 0 }; stage.view({ pos: on(m.lat * 0.7 + 8, m.lon, 3.5), min: 1.3, max: 9 }) } else stage.view({ pos: [0, -7, 0.7], min: 1.6, max: 20, fov: 40 }) }, [stage, type, track])
  const error = useScene(stage, () => {
    if (!pick) return
    put.current = null
    if (pick.type === 'solar') {
      const night = { value: null as THREE.Texture | null }, day = { value: null as THREE.Texture | null }, S = { value: new THREE.Vector3(1, 0, 0) }, M = { value: new THREE.Vector3(1, 0, 0) }, rs = { value: 0.0046 }, rm = { value: 0.0046 }
      const m = surface(stage, `vec3 p=normalize(vO); float alt=dot(p,normalize(sunAt)); vec3 toM=moonAt-p, toS=normalize(sunAt-p); float dm=length(toM), sep=acos(clamp(dot(toM/dm,toS),-1.,1.)), a=rs, b=rm/dm;
        // share of the Sun left uncovered at this spot
        float hid; if(sep>=a+b) hid=0.; else if(sep<=abs(a-b)) hid=b>=a?1.:(b*b)/(a*a); else { float d2=sep*sep, u=clamp((d2+a*a-b*b)/(2.*sep*a),-1.,1.), v=clamp((d2+b*b-a*a)/(2.*sep*b),-1.,1.); hid=(a*a*(acos(u)-u*sqrt(1.-u*u))+b*b*(acos(v)-v*sqrt(1.-v*v)))/(3.14159265*a*a); }
        vec3 c=texture2D(day,vU).rgb, n=texture2D(night,vU).rgb; float lit=smoothstep(-.08,.35,alt)*max(1.-hid,.0); lit=lit*(1.-.35*smoothstep(0.,.5,hid));
        vec3 V=normalize(cameraPosition-vW); float rim=pow(1.-clamp(dot(p,V),0.,1.),3.);
        gl_FragColor=vec4(c*lit*1.5+n*vec3(1.,.72,.4)*1.2*smoothstep(.12,-.1,alt)+vec3(.2,.45,1.)*rim*smoothstep(-.15,.4,alt)*(.25+.75*(1.-hid))*.8+vec3(1.,.6,.25)*exp(-pow((sep-abs(a-b))/(.12*a),2.))*step(.6,hid)*step(0.,alt)*.18,1.);`,
      { day, night, sunAt: S, moonAt: M, rs, rm }, {}, 'uniform sampler2D day, night; uniform vec3 sunAt, moonAt; uniform float rs, rm;')
      stage.tex.get('earth_hd', (t) => { day.value = t }); stage.tex.get('night', (t) => { night.value = t })
      stage.add(new THREE.Mesh(sphere(), m)); stage.solid = 0.99
      const p: number[] = []; for (const k of track) p.push(...on(k.lat, k.lon, 1.003)); if (p.length > 5) stage.line(p, '#ffb454', { width: 2.6, opacity: 0.85 })
      const dot = stage.marker([9, 9, 9], '#ffffff', 11, true), tag = { at: [9, 9, 9] as ArrayLike<number>, text: 'Shadow', strong: true }; stage.labels.push(tag)
      if (here) { const c = on(here.lat, here.lon, 1.004); stage.pins([{ at: c, color: YOU, px: 9 }]); stage.labels.push({ at: c, text: here.name, strong: true }) }
      put.current = (v) => {
        const t = pick.jd + (v - 0.5) * 2 * half, g = bodies(eph, t); S.value.set(...g.s); M.value.set(...g.m); rs.value = 696000 / 6378.137 / Math.hypot(...g.s); rm.value = 1737.4 / 6378.137
        const s = shadowAt(eph, t), a = s ? on(s.lat, s.lon, 1.004) : ([9, 9, 9] as P3); stage.move(dot, a); tag.at = s ? a : [1e6, 0, 0]
      }
    } else {
      // Looking from Earth at the Moon crossing Earth's shadow; sizes and path are true to scale.
      const g = lunarPath(eph, pick.jd), u = { value: new THREE.Vector2() }, m = surface(stage, `vec3 N=normalize(vN), V=normalize(cameraPosition-vW); vec3 c=texture2D(map,vU).rgb*hasMap; vec2 q=off+N.xz*1.; float d=length(q), dark=1.-smoothstep(U-.05,U+.05,d), pen=1.-smoothstep(U,P,d);
        float n=max(0.,dot(N,normalize(vec3(.12,-1.,.1)))); vec3 full=c*2.1*(1.-pen*.72), red=c*vec3(1.1,.24,.07)*(.3+.9*smoothstep(0.,U,d)); gl_FragColor=vec4(mix(full,red,dark)*pow(n,.35),1.);`,
      { map: { value: null }, hasMap: { value: 0 }, off: u, U: { value: g.U }, P: { value: g.P } }, {}, 'uniform sampler2D map; uniform float hasMap, U, P; uniform vec2 off;')
      const o = stage.add(new THREE.Mesh(sphere(), m)); o.rotation.z = -Math.PI / 2; stage.tex.get('moon', (t) => { m.uniforms.map.value = t; m.uniforms.hasMap.value = 1 })
      const ring = (r: number, c: string, op: number) => { const a: number[] = []; for (let i = 0; i <= 160; i++) { const w = (i / 80) * Math.PI; a.push(r * Math.cos(w), 1.4, r * Math.sin(w)) } return stage.line(a, c, { width: 1.6, opacity: op }) }, a = ring(g.U, '#ff9a5c', 0.8), b = ring(g.P, '#8e9bd0', 0.5), la = { at: [0, 0, 0] as ArrayLike<number>, text: 'Earth’s full shadow' }, lb = { at: [0, 0, 0] as ArrayLike<number>, text: 'Partial shadow' }; stage.labels.push(la, lb)
      put.current = (v) => { const [px, pz] = g.at(pick.jd + (v - 0.5) * 2 * half); u.value.set(px, pz); for (const l of [a, b]) l.position.set(-px, 0, -pz); la.at = [-px, 1.4, g.U - pz]; lb.at = [-px, 1.4, g.P - pz] }
    }
    put.current!(live.current.x)
    stage.tick = (dt) => { if (!live.current.play) return; const v = live.current.x + dt / 14; if (v >= 1) { setPlay(false); setX(1) } else setX(v); return true }
  }, [pick, track, here])
  const mine = useMemo(() => (here && pick?.type === 'solar' && isCivil(pick.jd) ? localSolar(eph, pick, here) : null), [here, pick, eph]), doubt = pick ? spinDoubt(pick.jd) : 0
  const next = useMemo(() => (here && list ? list.filter((e) => e.type === 'solar' && isCivil(e.jd)).map((e) => ({ e, l: localSolar(eph, e, here) })).filter((z) => z.l && z.l.cover > 0.01) : []), [here, list, eph])
  const clock = (jd: number) => (here && isCivil(jd) ? clockIn(here.zone, jd) : new Date((jd - 2440587.5) * 864e5).toISOString().slice(11, 16))
  return (
    <>
      <p className="quiet">Every eclipse for the next five thousand years, worked out from the positions of the Sun, Earth and Moon.</p>
      <Slider label="Starting from" value={year} min={yearOf(nowJd())} max={7040} text={String(year)} onChange={setYear} />
      <Pick legend="Eclipses of the" value={type} options={[['solar', 'Sun'], ['lunar', 'Moon']]} onChange={(t) => { setType(t); const e = list?.find((z) => z.type === t && z.kind !== (t === 'lunar' ? 'penumbral' : 'partial')); if (e) setPick(e) }} />
      {(bad || error) && <p className="bad" role="alert">The planet positions for that time couldn’t be downloaded. Check your connection, then choose another year.</p>}
      {pick && (
        <div>
          <p className="big">{formatDate(pick.jd)}</p>
          <Facts rows={[['Kind', pick.type === 'solar' ? `${KIND[pick.kind]} eclipse of the Sun` : `${KIND[pick.kind]} eclipse of the Moon`], [pick.type === 'solar' ? 'Moon’s width against the Sun’s' : pick.kind === 'penumbral' ? 'In partial shadow' : 'In full shadow', pick.type === 'solar' && pick.kind !== 'partial' ? `${num(pick.mag * 100, 1)}%` : `${num(Math.min(1, pick.mag) * 100)}% of its width`], ...(here && pick.type === 'solar' && isCivil(pick.jd) ? [[`From ${here.name}`, mine ? `${num(mine.cover * 100)}% covered at ${clock(mine.max)}` : 'not visible'], ...(mine && mine.mins ? [[mine.total ? 'Totality there' : 'Ring there', `${num(mine.mins, 1)} minutes`]] : [])] as [string, string][] : [])]} />
        </div>
      )}
      <Slider label="Time" value={x} min={0} max={1} step={0.001} text={pick ? `${clock(at)}${here && isCivil(at) ? ` in ${here.name}` : isCivil(at) ? ' UTC' : ' (Earth’s spin uncertain)'}` : ''} onChange={(v) => { setPlay(false); setX(v) }} />
      <div className="row"><button className="btn primary" disabled={!pick} onClick={() => { if (x > 0.98) setX(0); setPlay(!play) }}>{play ? 'Pause' : 'Play'}</button>{pick && <button className="btn" onClick={() => goToMap(pick.jd)}>See it on the map</button>}</div>
      <CitySearch label="See it from" q={q} setQ={setQ} choose={(c) => { setPlace(c); setQ(c.name) }} />
      {here && next.length > 0 && <><h3>Coming to {here.name}</h3><div className="picks">{next.slice(0, 5).map(({ e, l }) => <button key={e.jd} aria-pressed={e === pick} onClick={() => { setType('solar'); setPick(e) }}><b>{formatDate(e.jd, 'short')}</b><small>{l!.total ? 'total' : l!.ring ? 'ring' : `${num(l!.cover * 100)}% covered`}</small></button>)}</div></>}
      <h3>{year} to {year + 11}</h3>
      {list ? <div className="picks">{shown.map((e) => <button key={e.jd} aria-pressed={e === pick} onClick={() => setPick(e)}><b>{formatDate(e.jd, 'short')}</b><small>{KIND[e.kind]}</small></button>)}</div> : !bad && <p className="quiet" role="status">Working out the shadows…</p>}
      {doubt > 1 && pick?.type === 'solar' && <p className="bad small">The date is firm, but where the shadow falls is not. Earth’s spin changes slightly and nobody can predict it: by {yearOf(pick.jd)} the track may sit about {num((doubt / 1440) * 360, doubt < 40 ? 1 : 0)}° further east or west, or more.</p>}
      <p className="quiet small">Checked against NASA’s eclipse catalogues for 1901–2100 and 2901–3000: the same eclipses, within a minute and a half. Never look at the Sun without proper eclipse glasses.</p>
    </>
  )
}
