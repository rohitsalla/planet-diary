// A toy galaxy where civilisations appear, spread and vanish. Every number about life is a guess.
export interface Rules { /** new civilisations per million years, whole galaxy */ births: number; /** average years one lasts */ life: number; /** share that settle other stars */ spread: number; /** speed of settling, share of light speed */ speed: number }
export interface Civ { id: number; x: number; y: number; born: number; dies: number; spreads: boolean; radius: number; met: number | null }
export interface Galaxy { t: number; now: Civ[]; past: number; total: number; next: number; meetings: number; peak: number; everUs: number | null }
/** The Sun's place, in thousands of light-years from the centre. */
export const HOME: [number, number] = [0, -26.7]
export const RIM = 50
export const start = (): Galaxy => ({ t: 0, now: [], past: 0, total: 0, next: 0, meetings: 0, peak: 0, everUs: null })
export function place(rnd: () => number): [number, number] { let r = 0; do r = -11 * Math.log(1 - rnd()) - 11 * Math.log(1 - rnd()) * 0.6; while (r > RIM * 0.95 || r < 5); const a = 6.2831853 * rnd(); return [r * Math.cos(a), r * Math.sin(a)] }
/** Move on by `dt` million years. */
export function live(g: Galaxy, k: Rules, dt: number, rnd: () => number) {
  g.next -= dt * k.births
  while (g.next < 0) { const [x, y] = place(rnd); g.now.push({ id: g.total++, x, y, born: g.t, dies: g.t - Math.log(1 - rnd()) * (k.life / 1e6), spreads: rnd() < k.spread, radius: 0, met: null }); g.next += -Math.log(1 - rnd()) }
  g.t += dt
  const n = g.now.length; g.now = g.now.filter((c) => c.dies > g.t); g.past += n - g.now.length
  for (const c of g.now) if (c.spreads) c.radius = Math.min(2 * RIM, (g.t - c.born) * 1000 * k.speed) // a light-year a year is a thousand thousand light-years per million years
  for (let i = 0; i < g.now.length && g.now.length < 600; i++) for (let j = i + 1; j < g.now.length; j++) { const a = g.now[i], b = g.now[j]; if (a.met === null || b.met === null) if (Math.hypot(a.x - b.x, a.y - b.y) < Math.max(a.radius, b.radius)) { if (a.met === null && b.met === null) g.meetings++; a.met ??= g.t; b.met ??= g.t } }
  if (g.everUs === null && g.now.some((c) => Math.hypot(c.x - HOME[0], c.y - HOME[1]) < c.radius)) g.everUs = g.t
  g.peak = Math.max(g.peak, g.now.length)
}
/** Drake's sum: how many share the galaxy at any moment, on average. */
export const drake = (k: Rules) => (k.births * k.life) / 1e6
/** Average gap between neighbours, light-years, for n spread through the disc. */
export const gap = (n: number) => 1000 * 0.5 * Math.sqrt((Math.PI * 38 ** 2) / Math.max(n, 0.01))
/** Chance that two neighbours' lifetimes leave time for one question and answer by radio. */
export const talk = (k: Rules) => { const n = drake(k); return n < 1 ? 0 : Math.exp((-2 * gap(n)) / k.life) }
/** When a wave of settlers from Earth reaches each star: hop, pause to build, hop on. Years from the start. */
export function settle(at: [number, number, number][], speed: number, hop: number, pause: number): { year: number; from: number }[] {
  const n = at.length, out = at.map(() => ({ year: Infinity, from: -1 })), done = new Uint8Array(n), d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  at.forEach((p, i) => { const r = Math.hypot(...p); if (r <= hop) out[i] = { year: r / speed, from: -1 } })
  for (;;) { let k = -1; for (let i = 0; i < n; i++) if (!done[i] && out[i].year < Infinity && (k < 0 || out[i].year < out[k].year)) k = i; if (k < 0) return out; done[k] = 1; for (let i = 0; i < n; i++) if (!done[i]) { const r = d(at[i], at[k]); if (r <= hop && out[k].year + pause + r / speed < out[i].year) out[i] = { year: out[k].year + pause + r / speed, from: k } } }
}
