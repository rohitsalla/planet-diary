import { BODIES } from '../bodies'
import type { Body } from '../engine/ephemeris'

export type Ctx = CanvasRenderingContext2D
export const FONT = "'Instrument Sans Variable', system-ui, sans-serif"
export const rgba = (c: [number, number, number], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`
const mix = (c: [number, number, number], to: number, k: number): [number, number, number] =>
  c.map((v) => Math.round(v + (to - v) * k)) as [number, number, number]

/** Match the backing store to the element. Returns false when it has no size yet. */
export function fit(cv: HTMLCanvasElement): { ctx: Ctx; w: number; h: number; dpr: number } | null {
  const w = cv.clientWidth, h = cv.clientHeight
  if (!w || !h) return null
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr)
    cv.height = Math.round(h * dpr)
  }
  const ctx = cv.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { ctx, w, h, dpr }
}

export function drawSun(ctx: Ctx, x: number, y: number, r: number, reach = 9) {
  const g = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * reach)
  g.addColorStop(0, 'rgba(255,226,150,.62)')
  g.addColorStop(0.12, 'rgba(255,196,104,.26)')
  g.addColorStop(0.4, 'rgba(255,170,90,.07)')
  g.addColorStop(1, 'rgba(255,160,80,0)')
  ctx.fillStyle = g
  ctx.beginPath(); ctx.arc(x, y, r * reach, 0, 7); ctx.fill()
  const c = ctx.createRadialGradient(x, y, 0, x, y, r)
  c.addColorStop(0, '#fffdf2'); c.addColorStop(0.55, '#ffe9ae'); c.addColorStop(1, '#ffc65e')
  ctx.fillStyle = c
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill()
}

/** A lit globe. (lx, ly) is the on-screen direction of sunlight's source, length up to 1. */
export function drawGlobe(ctx: Ctx, body: Body, x: number, y: number, r: number, lx: number, ly: number) {
  const { rgb, color } = BODIES[body]
  if (r < 1.6) {
    ctx.fillStyle = color
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill()
    return
  }
  const ring = (front: boolean) => {
    ctx.save()
    ctx.translate(x, y); ctx.rotate(-0.32); ctx.scale(1, 0.36)
    for (const [k, w, a] of [[1.55, 0.3, 0.75], [1.98, 0.32, 0.5]]) {
      ctx.strokeStyle = rgba(mix(rgb, 255, 0.1), a)
      ctx.lineWidth = r * w
      ctx.beginPath(); ctx.arc(0, 0, r * k, front ? 0 : Math.PI, front ? Math.PI : 2 * Math.PI); ctx.stroke()
    }
    ctx.restore()
  }
  if (body === 'saturn' && r > 4) ring(false)
  const g = ctx.createRadialGradient(x + lx * r * 0.62, y + ly * r * 0.62, r * 0.05, x + lx * r * 0.3, y + ly * r * 0.3, r * 1.42)
  g.addColorStop(0, rgba(mix(rgb, 255, 0.45), 1))
  g.addColorStop(0.4, color)
  g.addColorStop(0.78, rgba(mix(rgb, 8, 0.68), 1))
  g.addColorStop(1, rgba(mix(rgb, 8, 0.86), 1))
  ctx.fillStyle = g
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill()
  if (body === 'jupiter' && r > 7) {
    ctx.save()
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip()
    for (const [dy, h, a] of [[-0.42, 0.16, 0.2], [0.14, 0.2, 0.26], [0.58, 0.12, 0.16]]) {
      ctx.fillStyle = `rgba(120,66,36,${a})`
      ctx.fillRect(x - r, y + dy * r, 2 * r, h * r)
    }
    ctx.restore()
  }
  if (body === 'saturn' && r > 4) ring(true)
}

/** The Moon with its real phase. `lit` is the lit fraction, `toSun` the on-screen angle to the Sun. */
export function drawMoon(ctx: Ctx, x: number, y: number, r: number, lit: number, toSun: number) {
  ctx.save()
  ctx.translate(x, y); ctx.rotate(toSun)
  ctx.fillStyle = '#39415f'
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill()
  ctx.fillStyle = '#eef0f7'
  ctx.beginPath()
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2)
  const k = 1 - 2 * lit
  ctx.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0)
  ctx.fill()
  ctx.restore()
}

export function label(ctx: Ctx, text: string, x: number, y: number, color: string, size = 12, weight = 500, align: CanvasTextAlign = 'center') {
  ctx.font = `${weight} ${size}px ${FONT}`
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(8,13,38,.75)'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}
