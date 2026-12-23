// Finding planets in starlight: fold the brightness on a trial period and look for a box-shaped dip.
export interface Curve { id: string; name: string; star: string; r: number; t0: number; /** days between samples */ dt: number; /** brightness minus 1, in parts per 100,000; -32768 is missing */ f: Int16Array; truth: [name: string, period: number, note: string][] }
export interface Dip { period: number; epoch: number; hours: number; depth: number; score: number }
/** Best box dip at one period. Depth is a fraction; score is signal to noise. */
export function boxAt(c: Curve, P: number, noise: number, bins = 240): Dip {
  const s = new Float64Array(bins * 2), n = new Float64Array(bins * 2), k = c.dt / P
  let ph = 0
  for (let i = 0; i < c.f.length; i++) { if (c.f[i] !== -32768) { const b = (ph * bins) | 0; s[b] += c.f[i]; n[b]++ } ph += k; if (ph >= 1) ph -= Math.floor(ph) }
  for (let b = 0; b < bins; b++) { s[bins + b] = s[b]; n[bins + b] = n[b] }
  let best: Dip = { period: P, epoch: 0, hours: 0, depth: 0, score: 0 }
  const most = Math.max(2, Math.min(bins * 0.12, Math.ceil(((0.16 * P ** (1 / 3)) / P) * bins * 1.6)))
  for (let w = 1; w <= most; w = Math.max(w + 1, Math.round(w * 1.35))) {
    let a = 0, m = 0; for (let b = 0; b < w; b++) { a += s[b]; m += n[b] }
    for (let b = 0; b < bins; b++) { if (m > 4) { const d = -a / m, q = (d * Math.sqrt(m)) / noise; if (q > best.score) best = { period: P, epoch: (((b + w / 2) / bins) % 1) * P, hours: (w / bins) * P * 24, depth: d / 1e5, score: q } } a += s[b + w] - s[b]; m += n[b + w] - n[b] }
  }
  return best
}
export function noiseOf(c: Curve): number { const v = Array.from(c.f).filter((x) => x !== -32768 && x < 0).map((x) => -x).sort((a, b) => a - b); return (v[v.length >> 1] || 1) * 1.4826 }
/** Same brightness with neighbouring samples averaged, for long periods where dips last hours. */
function halve(c: Curve): Curve { const f = new Int16Array(c.f.length >> 1); for (let i = 0; i < f.length; i++) { const a = c.f[2 * i], b = c.f[2 * i + 1]; f[i] = a === -32768 ? b : b === -32768 ? a : (a + b) / 2 } return { ...c, f, dt: c.dt * 2 } }
/** Search every period; calls back between slices so the page can breathe. */
export async function search(c: Curve, from = 0.7, to = 45, wait?: (done: number, sofar: Dip) => Promise<void> | void): Promise<{ best: Dip; power: [number, number][] }> {
  const T = c.f.length * c.dt, noise = noiseOf(c), half = halve(c), quiet = noiseOf(half), power: [number, number][] = []; let best: Dip = { period: 1, epoch: 0, hours: 0, depth: 0, score: 0 }, f = 1 / to, k = 0, bin = -1
  const f1 = 1 / from, span = Math.log(f1 / f)
  while (f < f1) {
    const slow = f < 0.45, d = boxAt(slow ? half : c, 1 / f, slow ? quiet : noise, slow ? 200 : 120); if (d.score > best.score) best = d
    const b = Math.floor((Math.log(f * to) / span) * 220); if (b !== bin) { bin = b; power.push([Math.log(1 / f), d.score]) } else if (d.score > power[power.length - 1][1]) power[power.length - 1] = [Math.log(1 / f), d.score]
    f += (0.5 * 0.07 * (1 / f) ** (1 / 3) * f) / T
    if (++k % 150 === 0) await wait?.(Math.log(f * to) / span, best)
  }
  let r = best; for (let q = -60; q <= 60; q++) { const d = boxAt(c, best.period * (1 + (q * 0.05 * best.hours) / 24 / T / 3), noise, 400); if (d.score > r.score) r = d }
  return { best: r, power: power.reverse() }
}
/** How sure the dip is, judged by how alike the samples inside it are: a wrong period mixes dimmed and normal light. */
export function steady(c: Curve, d: Dip): number { let n = 0, s = 0, q = 0; for (let i = 0; i < c.f.length; i++) { if (c.f[i] === -32768) continue; const t = (i * c.dt - d.epoch) / d.period; if (Math.abs(t - Math.round(t)) * d.period * 24 < d.hours * 0.4) { n++; s += c.f[i]; q += c.f[i] ** 2 } } if (n < 10) return 0; const m = s / n; return -m / Math.sqrt(Math.max(1, q / n - m * m) / n) }
/** Rows of the folded curve, one per orbit, for a picture where a true period makes a straight valley. */
export function stack(c: Curve, P: number, cols: number, most: number): { rows: Float32Array[]; mean: Float32Array } {
  const n = Math.min(most, Math.floor((c.f.length * c.dt) / P)), join = Math.max(1, Math.ceil((c.f.length * c.dt) / P / most)), rows: Float32Array[] = [], ms = new Float64Array(cols), mn = new Float64Array(cols)
  for (let r = 0; r < n; r++) rows.push(new Float32Array(cols))
  const cnt = rows.map(() => new Uint16Array(cols))
  for (let i = 0; i < c.f.length; i++) { if (c.f[i] === -32768) continue; const q = (i * c.dt) / P, o = Math.floor(q), col = Math.floor((q - o) * cols), row = Math.floor(o / join); ms[col] += c.f[i]; mn[col]++; if (row < n) { rows[row][col] += c.f[i]; cnt[row][col]++ } }
  rows.forEach((r, k) => { let last = 0; for (let j = 0; j < cols; j++) { if (cnt[k][j]) last = r[j] / cnt[k][j]; r[j] = cnt[k][j] ? last : last * 0.6 } })
  return { rows, mean: Float32Array.from(ms, (v, j) => (mn[j] ? v / mn[j] : 0)) }
}
/** Depth of odd and even dips: unequal ones give away two stars. */
export function oddEven(c: Curve, d: Dip): [number, number] { const s = [0, 0], n = [0, 0]; for (let i = 0; i < c.f.length; i++) { if (c.f[i] === -32768) continue; const t = (i * c.dt - d.epoch) / d.period, k = Math.round(t); if (Math.abs(t - k) * d.period * 24 < d.hours * 0.35) { const j = Math.abs(k % 2); s[j] += c.f[i]; n[j]++ } } return [-s[0] / n[0] / 1e5, -s[1] / n[1] / 1e5] }
