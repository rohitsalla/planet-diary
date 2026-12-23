// Reading a spectrum: matching known lines to find how far its light has been stretched.
export interface Line { nm: number; name: string; kind: 'glow' | 'dark'; w: number }
/** Laboratory wavelengths in nanometres, in vacuum. */
export const LINES: Line[] = [
  { nm: 121.57, name: 'Hydrogen Lyα', kind: 'glow', w: 1.4 }, { nm: 139.98, name: 'Silicon', kind: 'glow', w: 0.4 }, { nm: 154.95, name: 'Carbon', kind: 'glow', w: 1 }, { nm: 190.87, name: 'Carbon', kind: 'glow', w: 0.8 }, { nm: 279.91, name: 'Magnesium', kind: 'glow', w: 0.9 },
  { nm: 372.85, name: 'Oxygen', kind: 'glow', w: 0.8 }, { nm: 410.29, name: 'Hydrogen Hδ', kind: 'glow', w: 0.2 }, { nm: 434.17, name: 'Hydrogen Hγ', kind: 'glow', w: 0.4 }, { nm: 486.27, name: 'Hydrogen Hβ', kind: 'glow', w: 0.8 }, { nm: 496.03, name: 'Oxygen', kind: 'glow', w: 0.6 }, { nm: 500.82, name: 'Oxygen', kind: 'glow', w: 1.2 }, { nm: 656.46, name: 'Hydrogen Hα', kind: 'glow', w: 1.4 }, { nm: 671.83, name: 'Sulphur', kind: 'glow', w: 0.3 },
  { nm: 393.48, name: 'Calcium', kind: 'dark', w: 1 }, { nm: 396.96, name: 'Calcium', kind: 'dark', w: 1 }, { nm: 410.29, name: 'Hydrogen Hδ', kind: 'dark', w: 0.7 }, { nm: 430.56, name: 'CH molecule', kind: 'dark', w: 0.7 }, { nm: 434.17, name: 'Hydrogen Hγ', kind: 'dark', w: 0.7 }, { nm: 486.27, name: 'Hydrogen Hβ', kind: 'dark', w: 0.8 }, { nm: 517.66, name: 'Magnesium', kind: 'dark', w: 0.9 }, { nm: 589.56, name: 'Sodium', kind: 'dark', w: 0.7 }, { nm: 656.46, name: 'Hydrogen Hα', kind: 'dark', w: 0.8 },
]
export interface Spectrum { id: string; what: string; kind: string; z: number; /** first log10 of wavelength in nm, and step */ l0: number; dl: number; flux: number[]; plate: string }
export const nmAt = (s: Spectrum, i: number) => 10 ** (s.l0 + s.dl * i)
/** Bumps and dips once the smooth glow is divided out. */
export function bumps(s: Spectrum, half = 55): Float64Array {
  const n = s.flux.length, c = new Float64Array(n + 1), o = new Float64Array(n); for (let i = 0; i < n; i++) c[i + 1] = c[i] + s.flux[i]
  let v = 0
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - half), b = Math.min(n, i + half + 1), m = (c[b] - c[a]) / (b - a); o[i] = m > 0 ? s.flux[i] / m - 1 : 0; v += Math.min(o[i] ** 2, 0.04) }
  const k = Math.sqrt(v / n) || 1; for (let i = 0; i < n; i++) o[i] = Math.max(-5, Math.min(5, o[i] / k)); return o
}
/** How well a set of lines fits at redshift z; about 1 or more is convincing. */
export function fit(s: Spectrum, b: Float64Array, z: number, kind: 'glow' | 'dark'): number {
  let sum = 0, w = 0
  for (const l of LINES) {
    if (l.kind !== kind) continue
    const i = (Math.log10(l.nm * (1 + z)) - s.l0) / s.dl, r = l.nm < 300 ? 10 : 3
    if (i < r + 2 || i > b.length - r - 3) continue
    let m = 0; for (let k = -r; k <= r; k++) m += b[Math.round(i) + k]; m /= 2 * r + 1
    sum += l.w * Math.max(-1, Math.min(2.5, kind === 'glow' ? m : -m)); w += l.w
  }
  return w > 1 ? sum / Math.sqrt(w + 1.5) : 0
}
export function bestFit(s: Spectrum, top = 3.5): { z: number; kind: 'glow' | 'dark'; score: number } {
  const b = bumps(s); let best = { z: 0, kind: 'glow' as 'glow' | 'dark', score: -1 }
  for (const kind of ['glow', 'dark'] as const) for (let q = Math.log(1 - 0.002); q < Math.log(1 + (kind === 'dark' ? Math.min(top, 0.6) : top)); q += 0.0003) { const z = Math.exp(q) - 1, f = fit(s, b, z, kind); if (f > best.score) best = { z, kind, score: f } }
  return best
}
