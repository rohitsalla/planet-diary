// Reads FITS, the file format of telescope images, and measures the stars in it.
export interface Image { w: number; h: number; data: Float32Array; head: Record<string, string>; sky: ((x: number, y: number) => [number, number]) | null }
const SIZE: Record<number, number> = { 8: 1, 16: 2, 32: 4, [-32]: 4, [-64]: 8 }
export function readFits(buf: ArrayBuffer): Image {
  const b = new Uint8Array(buf), text = (a: number, n: number) => String.fromCharCode(...b.subarray(a, a + n))
  if (b.length < 2880 || text(0, 6) !== 'SIMPLE') throw new Error('This isn’t a FITS file.')
  let at = 0
  while (at < b.length) {
    const head: Record<string, string> = {}; let end = false
    for (; !end; at += 2880) { if (at + 2880 > b.length) throw new Error('The file is cut short.'); for (let c = 0; c < 2880; c += 80) { const l = text(at + c, 80), k = l.slice(0, 8).trim(); if (k === 'END') { end = true; break } if (l[8] === '=') { const v = l.slice(10).trim(); head[k] = v[0] === "'" ? v.slice(1, v.indexOf("'", 1)).trim() : v.split('/')[0].trim() } } }
    const bit = Number(head.BITPIX), n = Number(head.NAXIS || 0), w = Number(head.NAXIS1 || 0), h = Number(head.NAXIS2 || 0), s = SIZE[bit]
    let cells = n ? 1 : 0; for (let i = 1; i <= n; i++) cells *= Number(head[`NAXIS${i}`])
    if (n >= 2 && w > 1 && h > 1 && s && !/TABLE/.test(head.XTENSION ?? '')) {
      if (w * h > 1e8 || at + w * h * s > b.length) throw new Error('The picture inside is damaged or too large.')
      const v = new DataView(buf, at), get = { 8: (i: number) => v.getUint8(i), 16: (i: number) => v.getInt16(i * 2), 32: (i: number) => v.getInt32(i * 4), [-32]: (i: number) => v.getFloat32(i * 4), [-64]: (i: number) => v.getFloat64(i * 8) }[bit]!
      const k = Number(head.BSCALE ?? 1) || 1, z = Number(head.BZERO ?? 0) || 0, join = Math.max(1, Math.ceil(Math.max(w, h) / 512)), W = Math.floor(w / join), H = Math.floor(h / join), data = new Float32Array(W * H), blank = head.BLANK === undefined ? NaN : Number(head.BLANK)
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let q = 0, m = 0; for (let j = 0; j < join; j++) for (let i = 0; i < join; i++) { const r = get((y * join + j) * w + x * join + i); if (isFinite(r) && r !== blank) { q += r; m++ } } data[y * W + x] = m ? (q / m) * k + z : NaN }
      return { w: W, h: H, data, head, sky: wcs(head, join) }
    }
    at += Math.ceil((cells * Math.abs(bit || 8)) / 8 / 2880) * 2880
  }
  throw new Error('No picture was found in this file.')
}
function wcs(h: Record<string, string>, join: number): Image['sky'] {
  const g = (k: string) => Number(h[k]), r = Math.PI / 180
  if (!/TAN/.test(h.CTYPE1 ?? '') || !/^RA/.test(h.CTYPE1)) return null
  const cd = isFinite(g('CD1_1')) ? [g('CD1_1'), g('CD1_2') || 0, g('CD2_1') || 0, g('CD2_2')] : [g('CDELT1'), 0, 0, g('CDELT2')], a0 = g('CRVAL1') * r, d0 = g('CRVAL2') * r
  if (cd.some((x) => !isFinite(x)) || !isFinite(a0 + d0)) return null
  return (x, y) => { const p = (x + 0.5) * join + 0.5 - g('CRPIX1'), q = (y + 0.5) * join + 0.5 - g('CRPIX2'), X = (cd[0] * p + cd[1] * q) * r, Y = (cd[2] * p + cd[3] * q) * r, f = Math.cos(d0) - Y * Math.sin(d0); return [(((a0 + Math.atan2(X, f)) / r) % 360 + 360) % 360, Math.atan2(Math.sin(d0) + Y * Math.cos(d0), Math.hypot(X, f)) / r] }
}
export interface Spot { x: number; y: number; light: number; peak: number; /** width at half height, pixels */ wide: number }
export function background(m: Image): { level: number; noise: number } { const v: number[] = [], s = Math.max(1, Math.floor(m.data.length / 20000)); for (let i = 0; i < m.data.length; i += s) if (isFinite(m.data[i])) v.push(m.data[i]); v.sort((a, b) => a - b); const med = v[v.length >> 1], dev = v.map((x) => Math.abs(x - med)).sort((a, b) => a - b); return { level: med, noise: dev[dev.length >> 1] * 1.4826 || 1e-9 } }
/** Bright points that rise above the noise, brightest first. */
export function spots(m: Image, sigma = 6, most = 400): Spot[] {
  const { w, h, data } = m, { level, noise } = background(m), out: Spot[] = [], cut = level + sigma * noise
  for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) {
    const p = data[y * w + x]; if (!(p > cut)) continue
    let top = true; for (let j = -2; j <= 2 && top; j++) for (let i = -2; i <= 2; i++) { const q = data[(y + j) * w + x + i]; if (q > p || (q === p && (j < 0 || (j === 0 && i < 0)))) { top = false; break } }
    if (!top) continue
    const rim: number[] = []; for (let k = 0; k < 16; k++) { const v = data[Math.round(y + 4 * Math.sin((k * Math.PI) / 8)) * w + Math.round(x + 4 * Math.cos((k * Math.PI) / 8))]; if (isFinite(v)) rim.push(v) }
    rim.sort((a, b) => a - b); const base = rim[rim.length >> 1]; if (p - base < sigma * noise * 0.7) continue
    let s = 0, sx = 0, sy = 0, half = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { if (i * i + j * j > 12) continue; const v = Math.max(0, data[(y + j) * w + x + i] - base); s += v; sx += v * i; sy += v * j; if (v > (p - base) / 2) half++ }
    out.push({ x: x + sx / s, y: y + sy / s, light: s, peak: p, wide: 2 * Math.sqrt(half / Math.PI) })
  }
  return out.sort((a, b) => b.light - a.light).slice(0, most)
}
