import { ACCENT, ALL, BODIES } from '../bodies'
import type { Body, Ephemeris } from '../engine/ephemeris'
import { DEG, dot, lonLat, wrap180, type Vec } from '../engine/sky'
import type { Catalog } from './catalog'
import { drawGlobe, drawMoon, drawSun, fit, label } from './draw'
import { lookAt, type Snapshot } from './snapshot'
import { Track } from './track'

/** The band of sky the planets travel through, laid flat. East is left, as it is when you face south. */
export class SkyStrip {
  dirty = true
  centre = 180
  private held = false // the visitor has dragged away from the selected body
  private last: { sel: Body; obs: Body } | null = null
  private bg: { key: string; cv: HTMLCanvasElement } | null = null
  private track: Track
  private spots: { body: Body; x: number; y: number; r: number }[] = []
  private drag: { x: number; moved: number } | null = null
  private ppd = 4
  private off: (() => void)[] = []

  constructor(private cv: HTMLCanvasElement, private catalog: Catalog, eph: Ephemeris, private onPick: (b: Body) => void) {
    this.track = new Track(eph, () => { this.dirty = true })
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => {
      cv.addEventListener(k, f)
      this.off.push(() => cv.removeEventListener(k, f))
    }
    on('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); this.drag = { x: e.offsetX, moved: 0 } })
    on('pointermove', (e) => {
      if (!this.drag) { cv.style.cursor = this.hit(e.offsetX, e.offsetY) ? 'pointer' : 'grab'; return }
      const dx = e.offsetX - this.drag.x
      this.drag.x = e.offsetX
      this.drag.moved += Math.abs(dx)
      if (this.drag.moved > 5) { this.held = true; this.centre = this.centre + dx / this.ppd; this.dirty = true }
    })
    on('pointerup', (e) => {
      const b = this.drag && this.drag.moved < 6 ? this.hit(e.offsetX, e.offsetY) : null
      this.drag = null
      if (b) { this.held = false; this.onPick(b) }
    })
    on('pointercancel', () => { this.drag = null })
  }
  destroy() { this.off.forEach((f) => f()) }
  recentre() { this.held = false; this.dirty = true }

  private hit(x: number, y: number): Body | null {
    let best: Body | null = null, d = 18
    for (const s of this.spots) { const q = Math.hypot(s.x - x, s.y - y) - s.r; if (q < d) { d = q; best = s.body } }
    return best
  }

  private background(h: number, ppd: number, dpr: number, jd: number): HTMLCanvasElement {
    const key = [h, ppd, dpr, this.catalog.decade(jd)].join()
    if (this.bg?.key === key) return this.bg.cv
    const cv = this.bg?.cv ?? document.createElement('canvas')
    const W = 360 * ppd
    cv.width = Math.round(W * dpr); cv.height = Math.round(h * dpr)
    const ctx = cv.getContext('2d')!
    ctx.setTransform(cv.width / W, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, h)
    const dirs = this.catalog.directions(jd).map(lonLat)
    const X = (lon: number) => (360 - lon) * ppd, Y = (lat: number) => h / 2 - lat * ppd
    const half = h / 2 / ppd
    const taken: [number, number][] = []
    for (const [id, seg] of this.catalog.lines) {
      ctx.strokeStyle = 'rgba(140,162,232,.34)'; ctx.lineWidth = 1
      let sx = 0, sy = 0, sb = 0, n = 0
      ctx.beginPath()
      for (let i = 0; i < seg.length; i += 2) {
        const a = dirs[seg[i]], b = dirs[seg[i + 1]]
        if (Math.min(Math.abs(a[1]), Math.abs(b[1])) > 60) continue
        const xa = X(a[0]), xb = xa - wrap180(b[0] - a[0]) * ppd
        for (const o of [-W, 0, W]) { ctx.moveTo(xa + o, Y(a[1])); ctx.lineTo(xb + o, Y(b[1])) }
        for (const p of [a, b]) if (Math.abs(p[1]) < half) { sx += Math.cos(p[0] / DEG); sy += Math.sin(p[0] / DEG); sb += p[1]; n++ }
      }
      ctx.stroke()
      if (n > 3) {
        const lon = (Math.atan2(sy, sx) * DEG + 360) % 360
        const y = Math.min(h - 12, Math.max(12, Y(sb / n) + 15))
        const name = this.catalog.constellationName(id)
        if (taken.some(([a, b]) => Math.abs(a - X(lon)) < 76 && Math.abs(b - y) < 14)) continue
        taken.push([X(lon), y])
        for (const o of [-W, 0, W]) label(ctx, name, X(lon) + o, y, 'rgba(150,170,232,.72)', 11.5, 500)
      }
    }
    dirs.forEach(([lon, lat], i) => {
      if (Math.abs(lat) > half + 1) return
      const { mag, color } = this.catalog.stars[i]
      ctx.fillStyle = `rgba(${color},${Math.min(1, Math.max(0.3, 1.08 - mag * 0.14))})`
      ctx.beginPath(); ctx.arc(X(lon), Y(lat), Math.max(0.55, 2.5 - 0.4 * mag), 0, 7); ctx.fill()
      const name = this.catalog.names.get(i)
      if (name && ppd > 5) label(ctx, name, X(lon) + 7, Y(lat), 'rgba(206,214,244,.7)', 11, 450, 'left')
    })
    this.bg = { key, cv }
    return cv
  }

  draw(s: Snapshot, selected: Body, observer: Body): void {
    this.dirty = false
    const f = fit(this.cv)
    if (!f) return
    const { ctx, w, h, dpr } = f
    const ppd = (this.ppd = Math.max(3.4, h > 260 ? h / 62 : h / 46))
    if (this.last?.sel !== selected || this.last?.obs !== observer) { this.held = false; this.last = { sel: selected, obs: observer } }
    const look = new Map<Body, { ll: [number, number]; u: Vec }>()
    for (const b of ALL) if (b !== observer) { const { u } = lookAt(s, b, observer); look.set(b, { ll: lonLat(u), u }) }
    const aim = look.get(selected === observer ? 'sun' : selected)
    if (aim && !this.held) {
      const d = wrap180(aim.ll[0] - this.centre)
      if (Math.abs(d) > 0.05) { this.centre += Math.abs(d) < 0.3 ? d : d * 0.16; this.dirty = true }
    }
    this.centre = ((this.centre % 360) + 360) % 360
    const X = (lon: number) => w / 2 - wrap180(lon - this.centre) * ppd, Y = (lat: number) => h / 2 - lat * ppd

    ctx.clearRect(0, 0, w, h)
    const sun = look.get('sun')
    if (sun) {
      const x = X(sun.ll[0]), g = ctx.createRadialGradient(x, h / 2, 0, x, h / 2, 46 * ppd)
      g.addColorStop(0, 'rgba(120,150,240,.42)'); g.addColorStop(0.35, 'rgba(96,120,214,.2)'); g.addColorStop(1, 'rgba(80,100,190,0)')
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
    }
    const bg = this.background(h, ppd, dpr, s.jd)
    const W = 360 * ppd
    let x0 = (w / 2 - (360 - this.centre) * ppd) % W
    if (x0 > 0) x0 -= W
    for (let x = x0; x < w; x += W) ctx.drawImage(bg, x, 0, W, h)
    ctx.strokeStyle = 'rgba(168,186,244,.22)'; ctx.setLineDash([1, 5])
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke(); ctx.setLineDash([])

    if (!s.travelling)
      for (const p of this.track.get(s.jd, selected, observer)) {
        const [lon, lat] = lonLat(p.u)
        ctx.fillStyle = `rgba(255,180,84,${Track.alpha(p, s.jd, selected)})`
        ctx.beginPath(); ctx.arc(X(lon), Y(lat), p.jd <= s.jd ? 1.6 : 1.1, 0, 7); ctx.fill()
      }
    this.spots = []
    const names: [number, number][] = []
    const order = [...look.keys()].sort((a, b) => Number(a === selected) - Number(b === selected) || BODIES[a].px - BODIES[b].px)
    for (const b of ['sun' as Body, ...order.filter((x) => x !== 'sun')]) {
      const p = look.get(b)
      if (!p) continue
      const x = X(p.ll[0]), y = Y(p.ll[1])
      if (x < -60 || x > w + 60) continue
      const r = b === 'sun' ? 10 : b === 'moon' ? 8 : 2.2 + BODIES[b].px * 0.27
      const toSun = sun ? [X(sun.ll[0]) - x, Y(sun.ll[1]) - y] : [0, 0]
      if (b === 'sun') drawSun(ctx, x, y, r, 5)
      else if (b === 'moon' && observer === 'earth' && sun) drawMoon(ctx, x, y, r, (1 - dot(p.u, sun.u)) / 2, Math.atan2(toSun[1], toSun[0]))
      else drawGlobe(ctx, b, x, y, r, 0, 0)
      this.spots.push({ body: b, x, y, r })
      if (b === selected) { ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 4.5, 0, 7); ctx.stroke() }
    }
    for (const { body, x, y, r } of [...this.spots].reverse()) {
      const above = y - r - 11 > 8
      let ly = above ? y - r - (body === selected ? 14 : 10) : y + r + 13
      while (names.some(([nx, ny]) => Math.abs(nx - x) < 52 && Math.abs(ny - ly) < 13) && ly > 14) ly -= 13
      names.push([x, ly])
      label(ctx, BODIES[body].name, x, ly, body === selected ? ACCENT : '#dfe5fb', 12.5, body === selected ? 650 : 500)
    }
  }
}
