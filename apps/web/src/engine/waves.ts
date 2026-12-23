// Gravitational waves from two black holes, to the leading order in Einstein's equations.
const SUN_S = 4.925490947e-6, MPC_S = 1.02927125e14
export interface Merger { name: string; year: number; m1: number; m2: number; left: number; mpc: number; z: number; snr: number }
export const chirpMass = (a: number, b: number) => (a * b) ** 0.6 / (a + b) ** 0.2
/** Frequency of the wave (Hz) heard `t` seconds before the end; `m` is the chirp mass as detected, in Suns. */
export const pitch = (t: number, m: number) => (1 / Math.PI) * (5 / (256 * Math.max(t, 1e-6))) ** 0.375 * (m * SUN_S) ** -0.625
/** Seconds left when the wave has this frequency. */
export const timeLeft = (f: number, m: number) => (5 / 256) * (Math.PI * f) ** (-8 / 3) * (m * SUN_S) ** (-5 / 3)
/** Where the smooth approach ends, Hz, for the total detected mass. */
export const plunge = (total: number) => 1 / (Math.PI * 6 ** 1.5 * total * SUN_S)
/** Tone of the finished black hole settling down; spin 0.69 is typical. */
export const ring = (left: number, spin = 0.69) => { const f = (1.5251 - 1.1568 * (1 - spin) ** 0.1292) / (2 * Math.PI * left * SUN_S), q = 0.7 + 1.4187 * (1 - spin) ** -0.499; return { f, tau: q / (Math.PI * f) } }
/** Stretch of space at Earth, as a fraction, for a system seen face on. */
export const strain = (f: number, m: number, mpc: number) => (4 * (m * SUN_S) ** (5 / 3) * (Math.PI * f) ** (2 / 3)) / (mpc * MPC_S)
/** The wave itself from `low` Hz to silence: samples in −1..1, with the merger at `peak` seconds. */
export function wave(e: Merger, rate: number, low = 25, most = 6): { data: Float32Array; peak: number; seconds: number } {
  const k = 1 + e.z, m = chirpMass(e.m1, e.m2) * k, total = (e.m1 + e.m2) * k, r = ring(e.left * k), end = Math.min(plunge(total) * 1.6, r.f), t0 = Math.min(most, timeLeft(low, m)), stop = timeLeft(end, m), n = Math.ceil((t0 + 12 * r.tau + 0.08) * rate), out = new Float32Array(n)
  let ph = 0, last = 0, amp = 0, f = 0
  const top = end ** (2 / 3)
  for (let i = 0; i < n; i++) {
    const left = t0 - i / rate
    if (left > stop) { f = pitch(left, m); amp = f ** (2 / 3) / top; last = i }
    else { const s = (i - last) / rate, g = 1 - Math.exp(-s / r.tau); f = f + (r.f - f) * Math.min(1, g * 0.2); amp = (1 + 0.25 * Math.sin(Math.min(Math.PI, s / r.tau * 2))) * Math.exp(-Math.max(0, s - r.tau * 0.4) / r.tau) }
    ph += (2 * Math.PI * f) / rate
    out[i] = Math.sin(ph) * amp * 0.8 * Math.min(1, i / (0.02 * rate))
  }
  return { data: out, peak: last / rate, seconds: n / rate }
}
