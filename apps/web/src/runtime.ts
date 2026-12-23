// The clock and the frame loop. React only reads from it a few times a second.
import { useSyncExternalStore } from 'react'
import { BODIES } from './bodies'
import { openHttp, type Body, type Ephemeris } from './engine/ephemeris'
import { astrometric, AU, lonLat, toEcliptic, visibility, type Visibility } from './engine/sky'
import { isCivil, nowJd, withYear, yearOf, formatDate } from './engine/time'
import { get, notify, set, subscribe } from './store'
import { Catalog, loadCatalog } from './view/catalog'
import { SkyStrip } from './view/skyStrip'
import { between, snapshot, type Snapshot } from './view/snapshot'
import type { Space3D } from './view/space3d'

export const SPEEDS: { rate: number; name: string }[] = [
  { rate: 1 / 86400, name: 'Real time' }, { rate: 1 / 24, name: '1 hour a second' }, { rate: 1, name: '1 day a second' },
  { rate: 7, name: '1 week a second' }, { rate: 30.44, name: '1 month a second' }, { rate: 365.25, name: '1 year a second' },
  { rate: 3652.5, name: '10 years a second' },
]
export interface Tick { jd: number; live: boolean; playing: boolean; speed: number; back: boolean; travelling: boolean }
export interface Seen { body: Body; au: number; minutes: number; constellation: string; vis: Visibility | null; lon: number }

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const asset = (p: string) => new URL(p, document.baseURI).href
export const EPH_BASE = () => asset('eph/')

class Runtime {
  eph!: Ephemeris
  catalog!: Catalog
  jd = 0
  jdMin = 0
  jdMax = 0
  private live = true
  private playing = false
  private speed = 3
  private back = false
  private until: { jd: number; text: string } | null = null
  private warp: { a: Snapshot; b: Snapshot; t0: number; ms: number; then: () => void } | null = null
  private ticket = 0
  space: Space3D | null = null
  strip: SkyStrip | null = null
  private last = 0
  private drawn = 0
  private told = 0
  private stale = true
  private subs = new Set<() => void>()
  tick: Tick = { jd: 0, live: true, playing: false, speed: 3, back: false, travelling: false }

  async start() {
    set({ phase: 'loading' })
    try {
      const [eph, cat] = await Promise.all([openHttp(EPH_BASE()), loadCatalog(asset('cat/'))])
      this.eph = eph
      this.catalog = cat
      const now = nowJd()
      this.jdMin = eph.jdMin + 1
      this.jdMax = Math.min(eph.jdMax - 2, withYear(now, yearOf(now) + 5000))
      const link = this.readLink()
      const at = link ?? now
      this.live = link === null
      await eph.ensure(at)
      this.jd = at
      this.tell()
      set({ phase: 'ready' })
      subscribe(() => { this.stale = true })
      requestAnimationFrame(this.frame)
    } catch (e) {
      console.error(e)
      set({ phase: 'error' })
    }
  }

  // ---- Controls ---------------------------------------------------------------
  subscribe = (f: () => void) => (this.subs.add(f), () => void this.subs.delete(f))
  private tell() {
    this.tick = { jd: this.jd, live: this.live, playing: this.playing, speed: this.speed, back: this.back, travelling: !!this.warp }
    this.told = performance.now()
    this.subs.forEach((f) => f())
  }
  clamp(jd: number): number {
    if (jd < this.jdMin) { notify(`The planet data starts on ${formatDate(this.jdMin)}, so that is as far back as you can go.`); return this.jdMin }
    if (jd > this.jdMax) { notify(`The timeline ends on ${formatDate(this.jdMax)}, 5,000 years from today.`); return this.jdMax }
    return jd
  }
  toggle() {
    this.until = null
    this.playing = !this.playing
    this.live = false
    this.last = 0
    this.tell()
  }
  setSpeed(i: number) { this.speed = i; this.tell() }
  reverse() { this.back = !this.back; this.until = null; this.tell() }
  async step(days: number) { await this.jump(this.jd + days, { quick: true }) }
  async now() { await this.jump(nowJd(), { then: () => { this.live = true } }) }

  /** Travel to a date. `quick` skips the animation, for scrubbing and small steps. */
  async jump(to: number, o: { quick?: boolean; then?: () => void } = {}) {
    const jd = this.clamp(to), me = ++this.ticket
    this.playing = false
    this.live = false
    this.until = null
    if (!this.eph.ready(jd)) set({ waiting: true })
    try {
      await this.eph.ensure(jd)
    } catch {
      if (me === this.ticket) { set({ waiting: false }); notify('That part of the timeline couldn’t be downloaded. Check your connection and try again.') }
      return
    }
    if (me !== this.ticket) return
    set({ waiting: false })
    const finish = () => { this.jd = jd; this.warp = null; o.then?.(); this.stale = true; this.tell() }
    const gap = Math.abs(jd - this.jd)
    if (o.quick || gap < 2 || calm()) return finish()
    if (!this.eph.ready(this.jd)) await this.eph.ensure(this.jd)
    if (me !== this.ticket) return
    const from = this.warp ? this.warp.b : snapshot(this.eph, this.jd)
    this.warp = { a: from, b: snapshot(this.eph, jd), t0: performance.now(), ms: gap < 400 ? 900 : Math.min(2600, 1300 + 330 * Math.log10(gap / 400)), then: finish }
    this.tell()
  }
  /** Jump to a date and play to another, then stop and say something. */
  async story(from: number, to: number, speed: number, text: string) {
    await this.jump(from, { then: () => { this.speed = speed; this.back = false; this.playing = true; this.last = 0; this.until = { jd: to, text } } })
  }

  // ---- Frame loop ---------------------------------------------------------------
  private frame = (t: number) => {
    requestAnimationFrame(this.frame)
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 0
    this.last = t
    let snap: Snapshot | null = null
    if (this.warp) {
      const x = Math.min(1, (performance.now() - this.warp.t0) / this.warp.ms)
      if (x >= 1) this.warp.then()
      else { snap = between(this.warp.a, this.warp.b, x); this.jd = snap.jd }
    } else if (this.live) {
      const n = nowJd()
      if (this.eph.ready(n)) this.jd = n
      else void this.eph.ensure(n).catch(() => {})
    } else if (this.playing && !get().lab) this.advance(dt)

    if (get().lab) { if (t - this.told > 1000) this.tell(); return } // the lab covers the map
    const moving = this.playing || !!this.warp || this.stale || this.space?.dirty || this.strip?.dirty
    if (moving || t - this.drawn > 400) {
      this.drawn = t
      this.stale = false
      this.draw(snap)
    }
    if (t - this.told > (this.playing || this.warp ? 90 : 400)) this.tell()
  }

  private advance(dt: number) {
    const rate = SPEEDS[this.speed].rate * (this.back ? -1 : 1)
    let next = this.jd + rate * dt
    if (this.until && next >= this.until.jd) {
      const text = this.until.text
      next = this.until.jd
      this.playing = false
      this.until = null
      notify(text)
    }
    if (next < this.jdMin || next > this.jdMax) { next = this.clamp(next); this.playing = false }
    // Read ahead in the direction of travel. If data is late, time waits for it.
    const span = this.eph.manifest.chunk_days * Math.sign(rate)
    for (const k of Math.abs(rate) > 1000 ? [1, 2, 3] : [1]) {
      const a = next + span * k
      if (a > this.eph.jdMin && a < this.eph.jdMax && !this.eph.ready(a)) void this.eph.ensure(a).catch(() => {})
    }
    if (this.eph.ready(next)) { this.jd = next; if (get().waiting) set({ waiting: false }) }
    else {
      if (!get().waiting) set({ waiting: true })
      void this.eph.ensure(next).catch(() => {
        this.playing = false
        set({ waiting: false })
        notify('Playback stopped because the next part of the timeline couldn’t be downloaded.')
      })
    }
  }

  private draw(given: Snapshot | null) {
    if (!given && !this.eph.ready(this.jd)) { void this.eph.ensure(this.jd).then(() => { this.stale = true }, () => {}); return }
    const s = given ?? snapshot(this.eph, this.jd), a = get()
    const against = given || a.selected === a.observer ? '' : this.catalog.constellation(astrometric(this.eph, a.selected, this.jd, a.observer).u)
    this.space?.draw(s, {
      view: a.view, selected: a.selected, observer: a.observer, follow: a.follow, trueDistances: a.trueDistances, trueSizes: a.trueSizes,
      constellations: a.constellations, against, rate: this.playing ? SPEEDS[this.speed].rate : 0,
    })
    this.strip?.draw(s, a.selected, a.observer)
  }

  async mount(space: HTMLCanvasElement, over: HTMLCanvasElement, strip: HTMLCanvasElement): Promise<() => void> {
    const pick = (b: Body, fly = false) => set({ selected: b, ...(fly ? { follow: true, view: 'space' as const } : {}) })
    this.strip = new SkyStrip(strip, this.catalog, this.eph, (b) => pick(b))
    let gone = false
    const { Space3D } = await import('./view/space3d')
    if (!gone) this.space = new Space3D(space, over, this.catalog, this.eph, pick, calm())
    this.stale = true
    const ro = new ResizeObserver(() => { this.stale = true })
    ro.observe(space); ro.observe(strip)
    return () => { gone = true; ro.disconnect(); this.space?.destroy(); this.strip?.destroy(); this.space = this.strip = null }
  }

  // ---- Facts for the panels --------------------------------------------------
  look(jd: number, observer: Body, bodies: Body[]): Seen[] {
    if (!this.eph.ready(jd)) return []
    const sun = observer === 'sun' ? null : astrometric(this.eph, 'sun', jd, observer).u
    return bodies.filter((b) => b !== observer).map((body) => {
      const { u, km } = astrometric(this.eph, body, jd, observer)
      return {
        body, au: km / AU, minutes: km / 299792.458 / 60, constellation: this.catalog.constellation(u), lon: lonLat(toEcliptic(u))[0],
        vis: sun && observer === 'earth' && body !== 'sun' ? visibility(body, u, sun) : null,
      }
    })
  }
  glyph(jd: number): number[] {
    const s = snapshot(this.eph, jd).state
    return (['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as Body[]).map((b) => Math.round(lonLat(s[b])[0]))
  }

  // ---- Links --------------------------------------------------------------------
  link(): string {
    const a = get()
    const q = new URLSearchParams({ jd: this.jd.toFixed(5), body: a.selected, from: a.observer, view: a.view })
    return `${location.origin}${location.pathname}#${q}`
  }
  /** An invented world carried by a link, waiting for the world builder to open. */
  sharedWorld: string | null = null
  private readLink(): number | null {
    const q = new URLSearchParams(location.hash.slice(1))
    if (q.has('lab')) { this.sharedWorld = q.get('world'); set({ lab: q.get('lab') || 'flowers' }); history.replaceState(null, '', location.pathname + location.search); return null }
    const jd = Number(q.get('jd'))
    if (!q.has('jd') || !Number.isFinite(jd)) return null
    const known = (v: string | null): v is Body => !!v && Object.hasOwn(BODIES, v)
    const body = q.get('body'), from = q.get('from')
    set({ ...(known(body) ? { selected: body } : {}), ...(known(from) ? { observer: from } : {}), view: q.get('view') === 'sky' ? 'sky' : 'space' })
    history.replaceState(null, '', location.pathname + location.search)
    return this.clamp(jd)
  }
}

export const runtime = new Runtime()
export const useTick = (): Tick => useSyncExternalStore(runtime.subscribe, () => runtime.tick)

/** DE440, JPL's model for the present era, ends in 2650. Past that only the long-run model reaches. */
export const status = (jd: number) =>
  yearOf(jd) >= 2650
    ? { word: 'Projected', why: 'Far future: a long-range projection by JPL’s DE441 model' }
    : { word: 'Calculated', why: `Calculated from JPL’s DE441 model${isCivil(jd) ? '' : ', shown in TDB, the time scale the model uses'}` }
