import { ACCENT, BODIES } from '../bodies'
import type { Body } from '../engine/ephemeris'
import type { MatchMode } from '../engine/search'
import { cross, dot, norm, DEG, type Vec } from '../engine/sky'
import type { Catalog } from './catalog'
import { drawGlobe, fit, label, type Ctx } from './draw'

export interface ChartSky { jd: number; dirs: Vec[] } // ecliptic directions of the three bodies
type P2 = [number, number]

const unit = (v: number[]): Vec => { const n = norm(v) || 1; return [v[0] / n, v[1] / n, v[2] / n] }
const middle = (d: Vec[]) => unit([0, 1, 2].map((i) => d.reduce((s, v) => s + v[i], 0)))

/** Azimuthal equidistant projection: distances from the centre stay true at any width. */
function projector(c: Vec, turn: number) {
  const up = Math.abs(c[2]) > 0.98 ? ([0, 1, 0] as Vec) : ([0, 0, 1] as Vec)
  const west = unit(cross(c, up)), north = cross(west, c)
  const ct = Math.cos(turn), st = Math.sin(turn)
  return (v: ArrayLike<number>): P2 | null => {
    const x = dot(v, west), y = -dot(v, north), s = Math.hypot(x, y)
    const a = Math.atan2(s, dot(v, c)) * DEG
    if (a > 150) return null
    const k = s > 1e-9 ? a / s : 0
    return [(x * ct - y * st) * k, (x * st + y * ct) * k]
  }
}

export interface Fit { turn: number; mirrored: boolean }
/** Turn (and if needed mirror) that lays the match's triangle over the saved one. */
export function align(a: P2[], b: P2[]): Fit {
  const solve = (m: number) => {
    let c = 0, s = 0
    a.forEach((p, i) => { const q = [b[i][0] * m, b[i][1]]; c += p[0] * q[0] + p[1] * q[1]; s += p[1] * q[0] - p[0] * q[1] })
    return { turn: Math.atan2(s, c), fit: Math.hypot(c, s) }
  }
  const plain = solve(1), flip = solve(-1)
  return flip.fit > plain.fit * 1.002 ? { turn: plain.turn, mirrored: true } : { turn: plain.turn, mirrored: false }
}

export function comparisonFit(saved: ChartSky, match: ChartSky, mode: MatchMode): Fit {
  if (mode === 'place') return { turn: 0, mirrored: false }
  const flat = (s: ChartSky) => { const p = projector(middle(s.dirs), 0); return s.dirs.map((d) => p(d) ?? ([0, 0] as P2)) }
  return align(flat(saved), flat(match))
}

export function drawComparison(cv: HTMLCanvasElement, cat: Catalog, saved: ChartSky, match: ChartSky, bodies: Body[], mode: MatchMode, split: number) {
  const f = fit(cv)
  if (!f) return
  const { ctx, w, h } = f
  ctx.clearRect(0, 0, w, h)
  const cSaved = middle(saved.dirs)
  const { turn } = comparisonFit(saved, match, mode)
  const pS = projector(cSaved, 0), pM = projector(mode === 'place' ? cSaved : middle(match.dirs), turn)
  const reach = Math.max(9, ...saved.dirs.map((d) => Math.hypot(...(pS(d) ?? [150, 0]))), ...match.dirs.map((d) => Math.hypot(...(pM(d) ?? [150, 0]))))
  const k = (Math.min(w, h) / 2 - 46) / reach
  const cut = split * w
  const at = ([x, y]: P2): P2 => [w / 2 + x * k, h / 2 + y * k]
  const side = (s: ChartSky, p: (v: ArrayLike<number>) => P2 | null, x0: number, x1: number, tint: string, ghost: Vec[] | null, ghostP: typeof p) => {
    ctx.save()
    ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, h); ctx.clip()
    ctx.fillStyle = tint; ctx.fillRect(x0, 0, x1 - x0, h)
    stars(ctx, cat, s.jd, p, at, w, h, k)
    if (ghost) triangle(ctx, ghost.map((d) => ghostP(d)), at, 'rgba(190,206,255,.5)', [3, 5])
    triangle(ctx, s.dirs.map((d) => p(d)), at, ACCENT)
    s.dirs.forEach((d, i) => {
      const q = p(d)
      if (!q) return
      const [x, y] = at(q), r = 4 + BODIES[bodies[i]].px * 0.35
      drawGlobe(ctx, bodies[i], x, y, r, 0, 0)
      label(ctx, BODIES[bodies[i]].name, x, y - r - 12, '#eef1fd', 13, 600)
    })
    ctx.restore()
  }
  side(saved, pS, 0, cut, '#0b1335', null, pS)
  side(match, pM, cut, w, '#121b49', saved.dirs, pS)
  ctx.strokeStyle = '#eef1fd'; ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.moveTo(cut, 0); ctx.lineTo(cut, h); ctx.stroke()
}

function triangle(ctx: Ctx, pts: (P2 | null)[], at: (p: P2) => P2, color: string, dash: number[] = []) {
  if (pts.some((p) => !p)) return
  ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.setLineDash(dash)
  ctx.beginPath(); pts.forEach((p, i) => { const q = at(p!); if (i) ctx.lineTo(...q); else ctx.moveTo(...q) }); ctx.closePath(); ctx.stroke(); ctx.setLineDash([])
}

function stars(ctx: Ctx, cat: Catalog, jd: number, p: (v: ArrayLike<number>) => P2 | null, at: (p: P2) => P2, w: number, h: number, k: number) {
  const dirs = cat.directions(jd)
  const pos = dirs.map((d) => { const q = p(d); return q ? at(q) : null })
  const inside = (q: P2 | null): q is P2 => !!q && q[0] > -20 && q[1] > -20 && q[0] < w + 20 && q[1] < h + 20
  for (const [id, seg] of cat.lines) {
    ctx.strokeStyle = 'rgba(140,162,232,.28)'; ctx.lineWidth = 1
    let sx = 0, sy = 0, n = 0
    ctx.beginPath()
    for (let i = 0; i < seg.length; i += 2) {
      const a = pos[seg[i]], b = pos[seg[i + 1]]
      if (!a || !b || (!inside(a) && !inside(b)) || Math.hypot(a[0] - b[0], a[1] - b[1]) > 45 * k) continue
      ctx.moveTo(...a); ctx.lineTo(...b)
      sx += a[0] + b[0]; sy += a[1] + b[1]; n += 2
    }
    ctx.stroke()
    if (n > 5) label(ctx, cat.constellationName(id), sx / n, sy / n + 12, 'rgba(150,170,232,.62)', 11.5, 450)
  }
  pos.forEach((q, i) => {
    if (!inside(q)) return
    const { mag, color } = cat.stars[i]
    ctx.fillStyle = `rgba(${color},${Math.min(1, Math.max(0.28, 1.05 - mag * 0.14))})`
    ctx.beginPath(); ctx.arc(q[0], q[1], Math.max(0.6, 2.7 - 0.42 * mag), 0, 7); ctx.fill()
  })
}
