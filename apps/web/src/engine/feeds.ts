// Live public data, read straight from the agencies that publish it.
// Every reader checks what it got and returns the time the data was measured.
export interface Reading<T> { value: T; at: number } // at: Unix ms of the newest measurement
const utc = (s: string) => Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z')
const need = (ok: unknown, what: string) => { if (!ok) throw new Error(`Unexpected ${what} data`) }
const n = (x: unknown) => (x === null || x === '' ? NaN : Number(x))
type J = any // outside data; each reader below checks the parts it uses

export interface Flare { peak: number; size: string }
export const flareClass = (f: number) => { const k = f >= 1e-4 ? 'X' : f >= 1e-5 ? 'M' : f >= 1e-6 ? 'C' : f >= 1e-7 ? 'B' : 'A', b = { X: 1e-4, M: 1e-5, C: 1e-6, B: 1e-7, A: 1e-8 }[k]; return `${k}${(f / b).toFixed(1)}` }
export function readXray(d: J): Reading<{ t: number; f: number }[]> {
  const v = (d as J[]).filter((r) => r.energy === '0.1-0.8nm' && r.flux > 0).map((r) => ({ t: utc(r.time_tag), f: n(r.flux) })).filter((r) => r.t && r.f)
  need(v.length > 10, 'X-ray')
  return { value: v, at: v.at(-1)!.t }
}
export function readFlares(d: J): Reading<Flare[]> {
  const v = (d as J[]).filter((r) => r.max_time && r.max_class).map((r) => ({ peak: utc(r.max_time), size: String(r.max_class) })).sort((a, b) => b.peak - a.peak)
  return { value: v, at: v[0]?.peak ?? 0 }
}
export function readKp(d: J): Reading<{ t: number; kp: number; seen: boolean }[]> {
  const v = (d as J[]).map((r) => ({ t: utc(r.time_tag), kp: n(r.kp ?? r.Kp), seen: r.observed !== 'predicted' })).filter((r) => r.t && r.kp >= 0)
  need(v.length > 5, 'Kp')
  return { value: v, at: v.filter((r) => r.seen).at(-1)?.t ?? v[0].t }
}
export function readWind(speed: J, mag: J): Reading<{ speed: number; bt: number; bz: number }> {
  const s = speed.at(-1), m = mag.at(-1), v = { speed: n(s?.proton_speed), bt: n(m?.bt), bz: n(m?.bz_gsm) }
  need(v.speed > 100 && v.speed < 4000 && Number.isFinite(v.bz), 'solar wind')
  return { value: v, at: utc(s.time_tag) }
}
/** Chance of aurora overhead, on a 1° grid: [longitude + 360 × (latitude + 90)]. */
export function readAurora(d: J): Reading<Float32Array> {
  const g = new Float32Array(360 * 181)
  for (const [lon, lat, p] of d.coordinates as number[][]) if (lon >= 0 && lon < 360 && Math.abs(lat) <= 90) g[lon + 360 * (lat + 90)] = p
  need(d.coordinates.length > 60000, 'aurora')
  return { value: g, at: utc(d['Observation Time']) }
}
export interface Quake { lat: number; lon: number; km: number; mag: number; place: string; t: number; url: string }
export function readQuakes(d: J): Reading<Quake[]> {
  const v = (d.features as J[]).filter((f) => Number.isFinite(f.properties.mag)).map((f) => ({ lon: n(f.geometry.coordinates[0]), lat: n(f.geometry.coordinates[1]), km: n(f.geometry.coordinates[2]), mag: n(f.properties.mag), place: String(f.properties.place ?? 'Unknown place'), t: n(f.properties.time), url: String(f.properties.url) }))
  return { value: v.sort((a, b) => b.mag - a.mag), at: n(d.metadata.generated) }
}
export interface Event { kind: string; title: string; lat: number; lon: number; t: number }
export function readEvents(d: J): Reading<Event[]> {
  const v: Event[] = []
  for (const e of d.events as J[]) {
    const g = e.geometry?.at(-1)
    if (g?.type === 'Point') v.push({ kind: String(e.categories?.[0]?.title ?? 'Event'), title: String(e.title), lon: n(g.coordinates[0]), lat: n(g.coordinates[1]), t: utc(g.date) })
  }
  need(v.length, 'natural event')
  return { value: v, at: Math.max(...v.map((e) => e.t)) }
}
export interface Launch { name: string; t: number; exact: boolean; status: string }
export function readLaunches(d: J): Reading<Launch[]> {
  const v = (d.results as J[]).map((r) => ({ name: String(r.name), t: utc(r.net), exact: /^(Second|Minute|Hour)$/.test(r.net_precision?.name ?? ''), status: String(r.status?.name ?? '') }))
  need(v.length, 'launch')
  return { value: v, at: Math.max(...(d.results as J[]).map((r) => utc(r.last_updated))) }
}
export interface Dish { station: string; dish: string; craft: string; id: string; km: number; down: boolean; up: boolean; az: number; el: number }
const NOT_CRAFT = /^(DSN|DSS|TEST|RSTS|VLBI|GBRA|EGS|TDR|M20X)/i
export function readDishes(xml: Document): Reading<Dish[]> {
  const v: Dish[] = []
  let station = '', at = 0
  for (const e of xml.documentElement.children) {
    if (e.tagName === 'station') { station = e.getAttribute('friendlyName') ?? ''; at = Math.max(at, n(e.getAttribute('timeUTC')) || 0) }
    if (e.tagName !== 'dish') continue
    for (const t of e.querySelectorAll('target')) {
      const id = t.getAttribute('name') ?? ''
      if (!id || NOT_CRAFT.test(id) || v.some((d) => d.id === id && d.station === station)) continue
      const on = (k: string) => [...e.querySelectorAll(k)].some((s) => s.getAttribute('spacecraft') === id && s.getAttribute('active') === 'true')
      v.push({ station, dish: e.getAttribute('name') ?? '', craft: CRAFT[id] ?? id, id, km: Math.max(n(t.getAttribute('downlegRange')) || 0, n(t.getAttribute('uplegRange')) || 0), down: on('downSignal'), up: on('upSignal'), az: n(e.getAttribute('azimuthAngle')), el: n(e.getAttribute('elevationAngle')) })
    }
  }
  need(at, 'antenna')
  return { value: v, at }
}
const CRAFT: Record<string, string> = {
  VGR1: 'Voyager 1', VGR2: 'Voyager 2', JWST: 'James Webb telescope', MRO: 'Mars Reconnaissance Orbiter', M01O: 'Mars Odyssey', MSL: 'Curiosity rover', JNO: 'Juno', NHPC: 'New Horizons',
  LRO: 'Lunar Reconnaissance Orbiter', MVN: 'MAVEN', TGO: 'ExoMars orbiter', MEX: 'Mars Express', SPP: 'Parker Solar Probe', SOHO: 'SOHO', ACE: 'ACE', WIND: 'Wind', CHDR: 'Chandra', EURC: 'Europa Clipper',
  MMX: 'MMX', THB: 'THEMIS-B', THC: 'THEMIS-C', GAIA: 'Gaia', EUCL: 'Euclid', SOLO: 'Solar Orbiter', IMAP: 'IMAP', CHD3: 'Chandrayaan-3', DSCO: 'DSCOVR', MMS1: 'MMS 1', MMS2: 'MMS 2', MMS3: 'MMS 3', MMS4: 'MMS 4', INTG: 'Integral', XMM: 'XMM-Newton', PLC: 'Akatsuki', GTL: 'Geotail', SWFO: 'SWFO-L1',
  PSYC: 'Psyche', LUCY: 'Lucy', BEPI: 'BepiColombo', JUIC: 'JUICE', HYB2: 'Hayabusa2', STB: 'STEREO-A', STA: 'STEREO-A', ORX: 'OSIRIS-APEX', EMM: 'Hope Mars orbiter', CAPS: 'CAPSTONE', TESS: 'TESS', KPLO: 'Danuri', CH2O: 'Chandrayaan-2', HERA: 'Hera', ESCB: 'ESCAPADE Blue', ESCG: 'ESCAPADE Gold',
}
export interface Rock { name: string; jd: number; au: number; near: number; far: number; kms: number; h: number | null; km: number | null; sure: string }
export const readRocks = (d: J): Reading<Rock[]> => ({ at: Date.parse(d.fetched), value: (d.rows as J[]).map(([name, jd, au, near, far, kms, h, km, sure]) => ({ name, jd, au, near, far, kms, h, km, sure })) })
/** Width in metres from brightness, for dark (5%) to bright (25%) surfaces. */
export const widths = (h: number): [number, number] => [0.25, 0.05].map((p) => (1329000 / Math.sqrt(p)) * 10 ** (-h / 5)) as [number, number]
export interface World { name: string; star: string; ra: number; dec: number; mag: number; pc: number | null; period: number; eP: number | null; t0: number; e0: number | null; hours: number | null; k: number; a: number; b: number | null; radius: number; teff: number; rstar: number; heat: number | null; year: number }
export const readWorlds = (d: J): Reading<World[]> => ({ at: Date.parse(d.fetched), value: (d.rows as J[]).map(([name, star, ra, dec, mag, pc, period, eP, t0, e0, hours, k, a, b, radius, teff, rstar, heat, year]) => ({ name, star, ra, dec, mag, pc, period, eP: eP === null ? null : Math.abs(eP), t0, e0: e0 === null ? null : Math.abs(e0), hours, k, a, b, radius, teff, rstar, heat, year })) })

// ---- Where they come from ---------------------------------------------------------------
const SW = 'https://services.swpc.noaa.gov/'
export const SUN_IMAGES: [string, string, string][] = [['171', '600,000 °C', 'Loops of the quiet corona'], ['195', '1.5 million °C', 'The corona, flares and coronal holes'], ['304', '50,000 °C', 'The lower atmosphere and filaments']]
export const sunImage = (band: string) => `${SW}images/animations/suvi/primary/${band}/latest.png?t=${Math.floor(Date.now() / 6e5)}`
async function grab(url: string): Promise<Response> {
  const r = await fetch(url, { signal: AbortSignal.timeout(25000), referrerPolicy: 'no-referrer', credentials: 'omit' })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r
}
const json = async (u: string) => (await grab(u)).json()
const local = (f: string) => json(new URL(`live/${f}`, document.baseURI).href)
export interface Nova { id: string; kind: string; ra: number; dec: number; first: number; last: number; sure: number }
const mjd = (x: unknown) => (n(x) - 40587) * 864e5
/** Exploding stars found by the Zwicky Transient Facility and sorted by machine, newest first. */
export function readNovae(d: J): Reading<Nova[]> {
  const kinds: Record<string, string> = { SNIa: 'Exploding white dwarf', SNII: 'Collapsing giant star' }
  const v = (d.rows as J[]).map((r) => ({ id: String(r[0]), kind: kinds[r[1]] ?? 'Exploding star', ra: n(r[2]), dec: n(r[3]), first: mjd(r[4]), last: mjd(r[5]), sure: n(r[6]) })).filter((r) => /^ZTF\w+$/.test(r.id) && r.ra >= 0 && r.ra <= 360 && Math.abs(r.dec) <= 90 && r.first > 0)
  need(v.length, 'supernova')
  return { value: v, at: Date.parse(d.fetched) }
}
export const FEEDS = {
  novae: async () => readNovae(await local('novae.json')),
  xray: async () => readXray(await json(`${SW}json/goes/primary/xrays-1-day.json`)),
  flares: async () => readFlares(await json(`${SW}json/goes/primary/xray-flares-7-day.json`)),
  kp: async () => readKp(await json(`${SW}products/noaa-planetary-k-index-forecast.json`)),
  wind: async () => { const [a, b] = await Promise.all([json(`${SW}products/summary/solar-wind-speed.json`), json(`${SW}products/summary/solar-wind-mag-field.json`)]); return readWind(a, b) },
  aurora: async () => readAurora(await json(`${SW}json/ovation_aurora_latest.json`)),
  quakes: async () => readQuakes(await json('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson')),
  events: async () => readEvents(await json('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=120')),
  launches: async () => readLaunches(await json('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=6&mode=list')),
  dishes: async () => readDishes(new DOMParser().parseFromString(await (await grab(`https://eyes.nasa.gov/dsn/data/dsn.xml?r=${Math.floor(Date.now() / 5000)}`)).text(), 'text/xml')),
  stations: async () => { const d = await json('https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json') as J[]; const v = d.filter((x) => x.OBJECT_NAME === 'ISS (ZARYA)' || x.OBJECT_NAME === 'CSS (TIANHE)'); need(v.length, 'space station'); return { value: v, at: Math.max(...v.map((x) => utc(x.EPOCH))) } },
  rocks: async () => readRocks(await local('asteroids.json')),
  worlds: async () => readWorlds(await local('planets.json')),
}
export type FeedId = keyof typeof FEEDS
const got = new Map<string, { t: number; p: Promise<unknown> }>()
/** Fetch once and share for `keep` minutes, so switching pages never hammers a source. */
export function feed<K extends FeedId>(id: K, keep = 5): ReturnType<(typeof FEEDS)[K]> {
  const c = got.get(id)
  if (c && Date.now() - c.t < keep * 60000) return c.p as ReturnType<(typeof FEEDS)[K]>
  const p = FEEDS[id]() as Promise<unknown>
  got.set(id, { t: Date.now(), p })
  p.catch(() => got.delete(id))
  return p as ReturnType<(typeof FEEDS)[K]>
}
