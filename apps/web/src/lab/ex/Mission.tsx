import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { FEEDS, feed, flareClass, SUN_IMAGES, sunImage, widths, type FeedId } from '../../engine/feeds'
import { groundFrame } from '../../engine/local'
import { AU, DEG, fromEcliptic, fromRaDec, toEcliptic } from '../../engine/sky'
import { formatDate, nowJd, unixToJd } from '../../engine/time'
import { satellite } from '../../engine/tonight'
import { runtime } from '../../runtime'
import { CitySearch, Facts, Key, num, PATTERN, Pick, PLAIN, TRUE, useScene } from '../parts'
import { setPlace, usePlace } from '../place'
import { ago, Bars, Plot, Source, span } from '../plot'
import type { Stage } from '../stage'

type Got<K extends FeedId> = Awaited<ReturnType<(typeof FEEDS)[K]>>
/** Reads one feed, refreshes it while the page is open, and keeps the last good copy if a refresh fails. */
function useFeed<K extends FeedId>(id: K, minutes: number, on = true): { d: Got<K> | null; bad: boolean } {
  const [s, setS] = useState<{ d: Got<K> | null; bad: boolean }>({ d: null, bad: false })
  useEffect(() => {
    if (!on) return
    let live = true
    const go = () => { if (document.hidden) return; (feed(id, minutes * 0.9) as Promise<Got<K>>).then((d) => { if (live) setS((o) => (o.d === d ? o : { d, bad: false })) }, (e) => { console.warn(id, e); if (live) setS((o) => ({ d: o.d, bad: true })) }) }
    go()
    const t = setInterval(go, minutes * 60000)
    return () => { live = false; clearInterval(t) }
  }, [id, minutes, on])
  return s
}
const Wait = ({ f, what }: { f: { d: unknown; bad: boolean }; what: string }) => f.d ? (f.bad ? <p className="quiet small">Couldn’t refresh just now. Showing the last copy.</p> : null) : f.bad ? <p className="bad small">{what} couldn’t be reached. It will be tried again.</p> : <p className="quiet small" role="status">Loading {what.toLowerCase()}…</p>
const KIND: Record<string, string> = { Wildfires: '#ff8a3d', Volcanoes: '#ff4d4d', 'Severe Storms': '#7fd4ff', 'Sea and Lake Ice': '#dff3ff' }
const NOVA: Record<string, string> = { 'Exploding white dwarf': '#8fd3ff', 'Collapsing giant star': '#ff9a5c' }
const QUAKE = '#ffd84d', ISS = '#7dffb2'
const on = (lat: number, lon: number, r = 1.006) => { const a = lat / DEG, o = lon / DEG; return [r * Math.cos(a) * Math.cos(o), r * Math.cos(a) * Math.sin(o), r * Math.sin(a)] }
const DISHES: Record<string, [number, number]> = { Goldstone: [35.43, -116.89], Madrid: [40.43, -4.25], Canberra: [-35.4, 148.98] }
const LD = 384400 / AU
type Tab = 'sun' | 'earth' | 'rocks' | 'craft' | 'novae'

export default function Mission({ stage }: { stage: Stage }) {
  const [tab, setTab] = useState<Tab>('sun')
  const aurora = useFeed('aurora', 10), quakes = useFeed('quakes', 10), events = useFeed('events', 60), stations = useFeed('stations', 180), dishes = useFeed('dishes', 1, tab === 'craft'), rocks = useFeed('rocks', 720, tab === 'rocks'), novae = useFeed('novae', 720, tab === 'novae')
  const space = tab === 'rocks', soon = useMemo(() => rocks.d?.value.filter((r) => r.jd > nowJd() - 0.5) ?? [], [rocks.d])
  useEffect(() => { if (tab === 'novae') return stage.view({ pos: [0.004, -0.009, -0.002], inside: true, fov: 80 }); stage.view(space ? { pos: [0, -13, 15], min: 2, max: 60 } : { pos: [2.4, -1.1, 1.25], min: 1.25, max: 14, spin: true, fov: 40 }) }, [stage, space, tab === 'novae'])
  const error = useScene(stage, async (alive) => {
    if (tab === 'novae') { // the sky all around, with each new light where it was found
      stage.galaxy(1.2); const list = novae.d?.value ?? [], at = (r: { ra: number; dec: number }) => toEcliptic(fromRaDec(r.ra, r.dec)).map((v) => v * 40)
      stage.pins(list.map((r) => ({ at: at(r), color: NOVA[r.kind] ?? '#fff', px: 11 }))); list.forEach((r, i) => { stage.tips.push({ at: at(r), text: `${r.id}\nLikely: ${r.kind.toLowerCase()}\nFirst seen ${ago(r.first)}`, go: () => open(`https://alerce.online/object/${r.id}`, '_blank', 'noopener') }); if (i < 6) stage.labels.push({ at: at(r), text: r.id }) })
      stage.tick = () => !stage.calm; return
    }
    const { eph } = runtime, st = new Float64Array(6)
    await eph.ensure(nowJd() - 1, nowJd() + 1)
    if (!alive()) return
    if (space) {
      stage.lamp([-40, 30, 8])
      stage.ball('earth', 0.35); stage.labels.push({ at: [0, 0, 0], text: 'Earth', strong: true, dy: 26 })
      const R = (ld: number) => 1.55 * Math.sqrt(ld), t0 = nowJd()
      for (const l of [1, 5, 10, 20]) { stage.circle(R(l), l === 1 ? '#dfe6ff' : PLAIN, { opacity: l === 1 ? 0.7 : 0.25 }); stage.labels.push({ at: [0, -R(l), 0], text: l === 1 ? 'As far as the Moon' : `${l} times as far` }) }
      const at = (r: { jd: number; au: number }) => { const a = Math.PI / 2 - ((r.jd - t0) / 60) * 2 * Math.PI, q = R(r.au / LD); return [q * Math.cos(a), q * Math.sin(a), 0] }
      stage.pins(soon.map((r) => ({ at: at(r), color: r.au < LD ? '#ff6a4d' : '#ffcf8a', px: Math.min(20, Math.max(7, 30 - (r.h ?? 26))) })))
      soon.forEach((r, i) => { const [a, b] = r.h ? widths(r.h) : [0, 0]; stage.tips.push({ at: at(r), text: `${r.name}\n${formatDate(r.jd, 'short')}\n${num(r.au / LD, 1)} times as far as the Moon${a ? `\nabout ${size(a)} to ${size(b)}` : ''}` }); if (i < 3 || r.au < LD * 1.5) stage.labels.push({ at: at(r), text: r.name.replace(/[()]/g, '') }) })
      stage.tick = () => !stage.calm
      return
    }
    stage.solid = 0.995; stage.galaxy(0.7)
    stage.ball('earth', 1, [0, 0, 0], true)
    const aim = () => {
      const jd = nowJd(), g = groundFrame(jd), e = eph.state('earth', jd, st), s = g([-e[0], -e[1], -e[2]])
      stage.lamp(s.map((v) => (v / AU) * 500))
      const c = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => new THREE.Vector3(...g(fromEcliptic(v))))
      stage.sky.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(c[0], c[1], c[2]))
    }
    aim()
    if (aurora.d) {
      const d = new Float32Array(360 * 181 * 4)
      for (let la = 0; la < 181; la++) for (let lo = 0; lo < 360; lo++) d[4 * (la * 360 + ((lo + 180) % 360))] = aurora.d.value[la * 360 + lo] / 100
      const t = new THREE.DataTexture(d, 360, 181, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; t.wrapS = THREE.RepeatWrapping
      const half = new THREE.DataTexture(Uint8Array.from(d, (v) => Math.min(255, v * 255)), 360, 181); half.magFilter = half.minFilter = THREE.LinearFilter; half.wrapS = THREE.RepeatWrapping; half.needsUpdate = true; t.dispose()
      for (let i = 0; i < 7; i++) { // thin shells stacked into a curtain
        const m = new THREE.ShaderMaterial({ uniforms: { map: { value: half }, time: stage.light.time, h: { value: i / 6 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
          vertexShader: `#include <common>
            #include <logdepthbuf_pars_vertex>
            varying vec2 vU; varying vec3 vO; void main(){ vU=uv; vO=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            #include <logdepthbuf_vertex>
            }`,
          fragmentShader: `#include <common>
            #include <logdepthbuf_pars_fragment>
            varying vec2 vU; varying vec3 vO; uniform sampler2D map; uniform float time, h; void main(){
            #include <logdepthbuf_fragment>
            float p=texture2D(map,vU).r; float a=atan(vO.y,vO.x); float w=.55+.45*sin(a*90.+sin(a*23.+time*.35)*3.+time*.5)*sin(a*41.-time*.3);
            gl_FragColor=vec4(mix(vec3(.12,1.,.45),vec3(.85,.16,.55),h*h)*pow(p,1.15)*(1.-h*.72)*w*1.15,1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            }` })
        stage.add(new THREE.Mesh(new THREE.SphereGeometry(1.012 + i * 0.006, 180, 90).rotateX(Math.PI / 2), m)).renderOrder = 3
      }
    }
    if (tab !== 'craft') {
      const q = quakes.d?.value ?? [], ev = events.d?.value ?? []
      stage.pins([...ev.map((e) => ({ at: on(e.lat, e.lon), color: KIND[e.kind] ?? '#c5cffb', px: e.kind === 'Wildfires' ? 6 : 10 })), ...q.map((e) => ({ at: on(e.lat, e.lon), color: QUAKE, px: 7 + (e.mag - 4.5) * 6 }))])
      ev.forEach((e) => stage.tips.push({ at: on(e.lat, e.lon), text: `${e.title}\n${e.kind}, ${ago(e.t)}` }))
      q.forEach((e, i) => { stage.tips.push({ at: on(e.lat, e.lon), text: `Magnitude ${num(e.mag, 1)}\n${e.place}\n${num(e.km)} km deep, ${ago(e.t)}` }); if (i < 2) stage.labels.push({ at: on(e.lat, e.lon), text: `Magnitude ${num(e.mag, 1)}` }) })
      ev.filter((e) => e.kind === 'Severe Storms').forEach((e) => stage.labels.push({ at: on(e.lat, e.lon), text: e.title }))
    } else {
      for (const [name, [lat, lon]] of Object.entries(DISHES)) {
        const o = on(lat, lon, 1.002), up = on(lat, lon, 1), E = [-Math.sin(lon / DEG), Math.cos(lon / DEG), 0], N = [-Math.sin(lat / DEG) * Math.cos(lon / DEG), -Math.sin(lat / DEG) * Math.sin(lon / DEG), Math.cos(lat / DEG)]
        stage.pins([{ at: o, color: '#ffffff', px: 8 }]); stage.labels.push({ at: o, text: name, strong: true })
        for (const d of dishes.d?.value.filter((x) => x.station === name) ?? []) {
          const a = d.az / DEG, h = d.el / DEG, v = [0, 1, 2].map((i) => Math.cos(h) * (Math.sin(a) * E[i] + Math.cos(a) * N[i]) + Math.sin(h) * up[i]), col: number[] = [], p: number[] = [], c = new THREE.Color(d.down ? '#7fe0ff' : '#ffb454')
          for (let i = 0; i <= 24; i++) { const s = (i / 24) * 2.6, k = (1 - i / 24) ** 1.5; p.push(o[0] + v[0] * s, o[1] + v[1] * s, o[2] + v[2] * s); col.push(c.r * k, c.g * k, c.b * k) }
          stage.line(p, '#fff', { colors: col, width: 2.4 }).material.blending = THREE.AdditiveBlending
          stage.labels.push({ at: o.map((x, i) => x + v[i] * 0.75), text: d.craft })
        }
      }
    }
    const sat = stations.d?.value.map((o) => ({ name: /ISS/.test(o.OBJECT_NAME) ? 'Space Station' : 'Tiangong', at: satellite(eph, o) })) ?? []
    const live = sat.map((s) => {
      const p: number[] = [], t0 = nowJd()
      for (let i = -46; i <= 46; i++) { const q = s.at(t0 + i / 1440); if (q) p.push(...on(q.lat, q.lon, 1 + q.km / 6371)) }
      if (p.length > 5) stage.line(p, ISS, { width: 1.5, opacity: 0.5 })
      const dot = stage.pins([{ at: [2, 0, 0], color: ISS, px: 9 }]), l = { at: [0, 0, 0] as ArrayLike<number>, text: s.name, strong: true }
      stage.labels.push(l)
      return { ...s, dot, l }
    })
    let slow = 99
    stage.tick = (dt) => {
      slow += dt
      if (slow > 1) {
        slow = 0; aim()
        for (const s of live) { const q = s.at(nowJd()); if (q) { const p = on(q.lat, q.lon, 1 + q.km / 6371); s.l.at = p; const a = s.dot.geometry.attributes.position as THREE.BufferAttribute; a.setXYZ(0, p[0], p[1], p[2]); a.needsUpdate = true } }
        if (stage.calm) return true
      }
      return !stage.calm
    }
  }, [space, tab === 'craft', aurora.d, quakes.d, events.d, stations.d, dishes.d, soon, tab === 'novae', novae.d])
  return (
    <>
      <p className="quiet">{space ? 'Known asteroids passing Earth in the next 60 days.' : tab === 'novae' ? 'The newest exploding stars, found in the last weeks. Drag to look around the sky.' : 'Earth right now: real sunlight, live aurora, earthquakes, storms, fires and the space stations.'}</p>
      <Pick legend="Show" value={tab} options={[['sun', 'Sun and aurora'], ['earth', 'Earth'], ['craft', 'Spacecraft'], ['rocks', 'Asteroids'], ['novae', 'New discoveries']]} onChange={setTab} />
      {error && <p className="bad">{error}</p>}
      {tab === 'sun' && <SunNow aurora={aurora} />}
      {tab === 'earth' && (
        <>
          <Key items={[[QUAKE, 'Earthquake'], [KIND.Wildfires, 'Wildfire'], [KIND.Volcanoes, 'Volcano'], [KIND['Severe Storms'], 'Storm']]} />
          <h3>Strongest earthquakes today</h3>
          <Wait f={quakes} what="Earthquakes" />
          {quakes.d && (quakes.d.value.length ? <Facts rows={quakes.d.value.slice(0, 6).map((q) => [<a href={q.url} target="_blank" rel="noreferrer">{q.place}</a>, `${num(q.mag, 1)}, ${ago(q.t)}`])} /> : <p>None above magnitude 4.5 in the last day.</p>)}
          {quakes.d && <Source href="https://earthquake.usgs.gov/" name="US Geological Survey" at={quakes.d.at} made="updated" />}
          <h3>Under way</h3>
          <Wait f={events} what="Natural events" />
          {events.d && <Facts rows={Object.entries(events.d.value.reduce<Record<string, number>>((a, e) => ({ ...a, [e.kind]: (a[e.kind] ?? 0) + 1 }), {}))} />}
          {events.d && <Source href="https://eonet.gsfc.nasa.gov/" name="NASA EONET" at={events.d.at} made="latest report" />}
        </>
      )}
      {tab === 'craft' && <Craft dishes={dishes} />}
      {tab === 'novae' && (
        <>
          <Wait f={novae} what="New discoveries" />
          {novae.d && (
            <>
              <p className="big">{novae.d.value.length} stars that may have just exploded</p>
              <Key items={Object.entries(NOVA).map(([k, c]) => [c, k])} />
              <Facts rows={novae.d.value.slice(0, 10).map((r) => [<a href={`https://alerce.online/object/${r.id}`} target="_blank" rel="noreferrer">{r.id}</a>, <>{ago(r.first)}<br /><small className="quiet">{num(r.sure * 100)}% sure of the kind</small></>])} />
              <p className="quiet small">A telescope in California photographs the northern sky every two nights, and a computer sorts what changed. These are its guesses, not confirmed discoveries. Most lie in galaxies far too faint to see here. Astronomers and careful amateurs check them.</p>
              <Source href="https://alerce.online/" name="ALeRCE, from the Zwicky Transient Facility" at={novae.d.at} made="copied" />
            </>
          )}
        </>
      )}
      {tab === 'rocks' && (
        <>
          <Wait f={rocks} what="Asteroids" />
          {rocks.d && (
            <>
              <p className="big">{soon.length} known passes, {soon.filter((r) => r.au < LD).length || 'none'} inside the Moon’s distance</p>
              <Facts rows={soon.slice(0, 12).map((r) => { const [a, b] = r.h ? widths(r.h) : [0, 0]; return [<>{r.name.replace(/[()]/g, '')}<br /><small className="quiet">{formatDate(r.jd, 'short')}</small></>, <>{num(r.au / LD, 1)} × Moon<br /><small className="quiet">{r.km ? `${num(r.km * 1000)} m` : a ? `${size(a)} to ${size(b)}` : 'Size unknown'}, {num(r.kms)} km/s</small></>] })} />
              <p className="quiet small">{soon.every((r) => r.near * AU > 6378 * 2) ? 'All will miss Earth, even allowing for uncertainty. ' : ''}On the map, distance is real (squeezed), and the direction shows the date, clockwise from the top. Sizes are guesses from brightness.</p>
              <Source href="https://cneos.jpl.nasa.gov/ca/" name="NASA/JPL CNEOS" at={rocks.d.at} made="copied" />
            </>
          )}
        </>
      )}
    </>
  )
}
const size = (m: number) => (m >= 1000 ? `${num(m / 1000, 1)} km` : `${num(Number(m.toPrecision(m < 10 ? 1 : 2)))} m`)
const G = ['', 'minor storm', 'moderate storm', 'strong storm', 'severe storm', 'extreme storm']
const storm = (kp: number) => (kp >= 5 ? G[Math.min(5, Math.floor(kp) - 4)] : kp >= 4 ? 'unsettled' : 'quiet')

function SunNow({ aurora }: { aurora: { d: Got<'aurora'> | null; bad: boolean } }) {
  const xray = useFeed('xray', 5), flares = useFeed('flares', 15), kp = useFeed('kp', 30), wind = useFeed('wind', 3), place = usePlace(), [band, setBand] = useState('171'), [q, setQ] = useState<string | null>(null), [lost, setLost] = useState(false)
  const last = xray.d?.value.at(-1), now = kp.d?.value.filter((k) => k.seen).at(-1), bars = useMemo(() => { const v = kp.d?.value ?? [], i = v.findIndex((k) => !k.seen); return i < 0 ? v.slice(-16) : v.slice(Math.max(0, i - 8), i + 16) }, [kp.d])
  const chance = aurora.d && place ? aurora.d.value[((Math.round(place.lon) + 360) % 360) + 360 * (Math.round(place.lat) + 90)] : null
  const t1 = last?.t ?? 0, hour = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const when = (t: number) => new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
  return (
    <>
      <figure className="sunpic">
        {lost ? <p className="quiet">The Sun picture couldn’t be loaded.</p> : <img key={band} src={sunImage(band)} alt={`The Sun now in extreme ultraviolet light: ${SUN_IMAGES.find((s) => s[0] === band)![2]}`} referrerPolicy="no-referrer" onError={() => setLost(true)} />}
        <figcaption className="quiet small">{SUN_IMAGES.find((s) => s[0] === band)![2]}, at about {SUN_IMAGES.find((s) => s[0] === band)![1]}. Colours are added.</figcaption>
      </figure>
      <Pick legend="See the Sun in" value={band} options={SUN_IMAGES.map((s) => [s[0], `${Number(s[0]) / 10} nm`])} onChange={(b) => { setLost(false); setBand(b) }} />
      <Wait f={xray} what="Solar X-rays" />
      {xray.d && last && (
        <>
          <Plot title="X-rays from the Sun, last 24 hours" label={`Solar X-ray level over the last day, now ${flareClass(last.f)}`} series={[{ pts: xray.d.value.map((r) => [r.t, Math.log10(r.f)]), color: TRUE, width: 1.6 }]} x={[t1 - 864e5, t1]} y={[-8, -3]} xt={[[t1 - 864e5, hour(t1 - 864e5)], [t1 - 432e5, hour(t1 - 432e5)], [t1, hour(t1)]]} yt={[[-7, 'B'], [-6, 'C'], [-5, 'M'], [-4, 'X']]}
            read={(x) => { const r = xray.d!.value.reduce((a, b) => (Math.abs(b.t - x) < Math.abs(a.t - x) ? b : a)); return `${hour(r.t)}: ${flareClass(r.f)}` }} note={`Now ${flareClass(last.f)}. Each letter is ten times stronger than the one below.`} />
          {flares.d && <p className="quiet small">{flares.d.value.length ? `Biggest flare in 7 days: ${flares.d.value.reduce((a, b) => (rankOf(b.size) > rankOf(a.size) ? b : a)).size}. Latest: ${flares.d.value[0].size}, ${ago(flares.d.value[0].peak)}.` : 'No flares in the last 7 days.'}</p>}
        </>
      )}
      <Wait f={wind} what="Solar wind" />
      {wind.d && <Facts rows={[['Solar wind speed', `${num(wind.d.value.speed)} km/s`], ['Its magnetic field', `${num(wind.d.value.bt, 0)} nT, pointing ${wind.d.value.bz < 0 ? 'south' : 'north'}`]]} />}
      {wind.d && <p className="quiet small">{wind.d.value.bz < -5 && wind.d.value.speed > 400 ? 'A strong southward field is feeding energy into Earth’s. Aurora is more likely.' : 'A strong southward field with fast wind is what sets off aurora. That isn’t happening now.'}</p>}
      <Wait f={kp} what="Magnetic storm level" />
      {kp.d && now && <Bars title={`Earth’s magnetic field is ${storm(now.kp)}`} label={`Kp index every three hours. Now ${now.kp}`} max={9} line={[5, 'Storm level']} rows={bars.map((k) => ({ v: k.kp, color: k.seen ? TRUE : PATTERN, name: '' }))} read={(i) => `${when(bars[i].t)}: Kp ${num(bars[i].kp, 1)}, ${storm(bars[i].kp)}${bars[i].seen ? '' : ' (forecast)'}`} note="Orange is measured, blue is NOAA’s forecast. Three hours a bar." />}
      <CitySearch label="Aurora over" q={q ?? place?.name ?? ''} setQ={setQ} choose={(c) => { setPlace(c); setQ(null) }} />
      {aurora.d && place && chance !== null && <p className="big">{chance < 1 ? 'No aurora overhead' : `${num(chance)}% chance overhead`}</p>}
      <p className="quiet small">For about the next hour, and only when it is dark. Strong aurora can be seen low in the sky from several hundred kilometres away.</p>
      <Source href="https://www.swpc.noaa.gov/" name="NOAA Space Weather Prediction Center" at={xray.d?.at} />
    </>
  )
}
const rankOf = (s: string) => 'ABCMX'.indexOf(s[0]) * 10 + Math.min(9.99, Number(s.slice(1)) || 0)
function Craft({ dishes }: { dishes: { d: Got<'dishes'> | null; bad: boolean } }) {
  const launches = useFeed('launches', 60), [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((v) => v + 1), 30000); return () => clearInterval(t) }, [])
  const list = [...(dishes.d?.value ?? [])].filter((d) => d.km > 0 || d.down || d.up).sort((a, b) => b.km - a.km)
  const far = (km: number) => (km < 2e6 ? `${num(km / 299792.458, 1)} light-seconds` : km < 299792.458 * 5400 ? `${num(km / 299792.458 / 60, 0)} light-minutes` : `${num(km / 299792.458 / 3600, 1)} light-hours`)
  return (
    <>
      <h3>Talking to NASA’s big dishes now</h3>
      <Wait f={dishes} what="NASA’s Deep Space Network" />
      {dishes.d && (list.length ? <Facts rows={list.map((d) => [<>{d.craft}<br /><small className="quiet">{d.station}{d.km > 0 ? `, ${far(d.km)} away` : ''}</small></>, d.down && d.up ? 'Both ways' : d.down ? 'Receiving' : d.up ? 'Sending' : 'Pointing'])} /> : <p>No spacecraft is listed this minute.</p>)}
      {dishes.d && <Source href="https://eyes.nasa.gov/dsn/dsn.html" name="NASA Deep Space Network" at={dishes.d.at} made="updated" />}
      <h3>Next launches</h3>
      <Wait f={launches} what="Launches" />
      {launches.d && <Facts rows={launches.d.value.filter((l) => l.t > Date.now() - 36e5).slice(0, 5).map((l) => [<>{l.name}<br /><small className="quiet">{l.status}</small></>, l.exact ? `${new Date(l.t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, in ${span(Math.max(0, Math.round((l.t - Date.now()) / 60000)))}` : `${formatDate(unixToJd(l.t / 1000), 'short')}, time not set`])} />}
      {launches.d && <Source href="https://thespacedevs.com/llapi" name="The Space Devs" at={launches.d.at} made="updated" />}
      <p className="quiet small">The green tracks are the International Space Station and China’s Tiangong. Orbits: <a href="https://celestrak.org/" target="_blank" rel="noreferrer">CelesTrak</a>.</p>
    </>
  )
}
