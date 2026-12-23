// Distances and ages in an expanding universe (flat, Planck 2018 values), and the Sun's life.
export const H0 = 67.66, OM = 0.3111, OR = 9.1e-5, OL = 1 - OM - OR
const MPC_LY = 3.2615638e6, C = 299792.458, HT = 977.792 / H0 // 1/H0 in billions of years
const E = (a: number) => Math.sqrt(OR / a ** 4 + OM / a ** 3 + OL)
function sum(f: (x: number) => number, a: number, b: number, n = 400) { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return (s * h) / 3 }
/** Age of the universe, in billions of years, when it was `a` times its present size. */
export const ageAt = (a: number) => HT * sum((x) => { const q = a * x * x; return (2 * a * x) / (q * E(q)) }, 1e-6, 1)
export const AGE = ageAt(1)
export interface Far { /** light's travel time, billions of years */ back: number; /** distance now, billions of light-years */ now: number; /** distance when the light left */ then: number; /** speed of recession now, in light speeds */ speed: number }
export function redshift(z: number): Far {
  const a = 1 / (1 + z), d = (C / H0) * sum((u) => { const x = Math.exp(u); return 1 / (x * E(x)) }, Math.log(a), 0) * MPC_LY * 1e-9
  return { back: AGE - ageAt(a), now: d, then: d * a, speed: (d / (MPC_LY * 1e-9)) * H0 / C }
}
/** Redshift of light that has travelled for `gyr` billion years. */
export function redshiftFor(gyr: number): number { let lo = 0, hi = 3000; for (let i = 0; i < 60; i++) { const m = i < 20 ? Math.sqrt((lo + 1e-4) * hi) : (lo + hi) / 2; if (AGE - ageAt(1 / (1 + m)) < gyr) lo = m; else hi = m } return (lo + hi) / 2 }

/** The Sun from birth to white dwarf: age (billion years), light, radius (today = 1), surface °K, stage. After Sackmann et al. 1993 and Schröder & Smith 2008. */
export const SUN_LIFE: [number, number, number, number, string][] = [
  [0, 0.7, 0.9, 5590, 'A young star'], [1, 0.76, 0.91, 5640, 'A young star'], [2.5, 0.85, 0.94, 5710, 'A steady star'], [4.567, 1, 1, 5772, 'The Sun today'], [5.7, 1.1, 1.05, 5790, 'A steady star, slowly brightening'], [7.6, 1.33, 1.18, 5820, 'A steady star, slowly brightening'],
  [10, 1.84, 1.36, 5751, 'Its core runs out of hydrogen'], [11, 2.3, 1.8, 5300, 'Swelling'], [11.6, 2.7, 2.3, 4900, 'Swelling into a red giant'], [12, 34, 10.5, 4550, 'A red giant'], [12.13, 300, 50, 4000, 'A red giant'], [12.167, 2730, 256, 2602, 'A red giant at its largest'],
  [12.17, 54, 11, 4700, 'Burning helium'], [12.27, 110, 20, 4400, 'Burning helium'], [12.29, 2090, 149, 3200, 'A giant again, losing its outer layers'], [12.2905, 3500, 0.1, 100000, 'The bare core lights its own shed gas'], [12.3, 0.1, 0.013, 25000, 'A white dwarf the size of Earth'], [14, 0.001, 0.0125, 9000, 'A cooling white dwarf'], [30, 0.00002, 0.0125, 3500, 'A cooling white dwarf']]
export function sunAt(age: number): { light: number; radius: number; heat: number; stage: string } {
  const t = Math.max(0, Math.min(30, age)), i = Math.max(1, SUN_LIFE.findIndex((r) => r[0] >= t)), a = SUN_LIFE[i - 1], b = SUN_LIFE[i], k = (t - a[0]) / (b[0] - a[0]), mix = (x: number, y: number) => Math.exp(Math.log(x) * (1 - k) + Math.log(y) * k)
  return { light: mix(a[1], b[1]), radius: mix(a[2], b[2]), heat: mix(a[3], b[3]), stage: k > 0.999 ? b[4] : a[4] }
}
/** Average temperature of a rocky world without any greenhouse, °C, `d` in AU. */
export const bareHeat = (light: number, d: number, albedo = 0.3) => 278.5 * (light * (1 - albedo)) ** 0.25 / Math.sqrt(d) - 273.15
