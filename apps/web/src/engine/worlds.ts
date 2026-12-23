// Would this invented world work? Simple physics, each rule with its reason.
export interface World { name: string; /** Suns */ star: number; /** AU */ d: number; /** Earths */ mass: number; /** share of the surface */ water: number; /** Earth atmospheres */ air: number; /** degrees */ tilt: number; /** hours */ day: number; moon: boolean; /** planet radii */ moonAt: number; rings: boolean; /** second star at this many AU, 0 for none */ twin: number; seed: number }
export interface Verdict { ok: 'yes' | 'strained' | 'no'; title: string; why: string }
export interface Report { light: number; heat: number; starR: number; life: number; r: number; g: number; escape: number; year: number; temp: number; zone: [number, number]; locked: boolean; tide: number; moonDays: number; verdicts: Verdict[] }
const starLight = (m: number) => (m < 0.43 ? 0.23 * m ** 2.3 : m < 2 ? m ** 4 : 1.4 * m ** 3.5)
export const starHeat = (m: number) => { const r = starRadius(m); return 5772 * (starLight(m) / r ** 2) ** 0.25 }
export const starRadius = (m: number) => (m < 1 ? m ** 0.8 : m ** 0.57)
/** Distances where liquid water can last on an Earth-like world (Kopparapu et al. 2013: runaway and maximum greenhouse), AU. */
export function zone(light: number, heat: number): [number, number] {
  const t = Math.min(1500, Math.max(-3180, heat - 5780)), inner = 1.0512 + 1.3242e-4 * t + 1.5418e-8 * t ** 2 - 7.9895e-12 * t ** 3 - 1.8328e-15 * t ** 4, outer = 0.3438 + 5.8942e-5 * t + 1.6558e-9 * t ** 2 - 3.0045e-12 * t ** 3 - 5.2983e-16 * t ** 4
  return [Math.sqrt(light / inner), Math.sqrt(light / outer)]
}
export function check(w: World): Report {
  const light = starLight(w.star), heat = starHeat(w.star), starR = starRadius(w.star), life = 10 * (w.star / light), r = w.mass < 2 ? w.mass ** 0.279 : w.mass < 130 ? 0.808 * w.mass ** 0.589 : 17.7 * w.mass ** -0.044 // Chen & Kipping 2017
  const g = w.mass / r ** 2, escape = 11.186 * Math.sqrt(w.mass / r), year = 365.25 * Math.sqrt(w.d ** 3 / w.star), z = zone(light, heat)
  const bare = 278.5 * (light * 0.7) ** 0.25 / Math.sqrt(w.d), temp = bare + 33 * Math.min(14, w.air ** 0.55) * (0.55 + 0.45 * Math.min(1, w.water * 1.4 + 0.1)) - 273.15
  const age = Math.min(life * 0.5, 4.5), locked = w.d < 0.46 * Math.cbrt(w.star) * (age / 4.5) ** (1 / 6) // Kasting et al. 1993
  const hill = (w.d * 149597870.7 * Math.cbrt((3.003e-6 * w.mass) / (3 * w.star))) / (r * 6371), moonKm = w.moonAt * r * 6371, moonDays = (2 * Math.PI * Math.sqrt(moonKm ** 3 / (398600 * w.mass))) / 86400, tide = w.moon ? (60.3 / w.moonAt) ** 3 / (w.mass / r ** 3) : 0
  const v: Verdict[] = [], say = (ok: Verdict['ok'], title: string, why: string) => v.push({ ok, title, why }), gas = r > 1.8 // above the dip in planet sizes, worlds keep deep hydrogen skies
  if (life < 1) say('no', 'The star dies too soon', `It shines for only ${(life * 1000).toFixed(0)} million years. Life on Earth needed longer than that to leave clear traces.`)
  else say(life < 4 ? 'strained' : 'yes', life < 4 ? 'The star is in a hurry' : 'The star lasts', `It shines steadily for about ${life > 100 ? 'hundreds of' : life.toFixed(0)} billion years.`)
  if (w.d * 215.03 < starR * 2.5) say('no', 'The planet is torn apart', 'It is so close that the star’s pull across it is stronger than its own gravity.')
  if (w.d < z[0]) say('no', 'Too close for oceans', 'Water would boil into the sky and be lost to space.')
  else if (w.d > z[1]) say('no', 'Too far for oceans', 'Even a thick blanket of carbon dioxide could not keep water liquid.')
  else say(temp < -5 || temp > 45 ? 'strained' : 'yes', temp < -5 ? 'Right distance, but frozen' : temp > 45 ? 'Right distance, but hot' : 'Water can stay liquid', temp < -5 ? 'It needs a thicker atmosphere to hold more warmth.' : temp > 45 ? 'A thinner atmosphere would cool it.' : 'It sits where an Earth-like world can keep oceans.')
  if (gas) say(w.mass > 4500 ? 'no' : 'strained', w.mass > 4500 ? 'That is a star, not a planet' : 'Probably no ground to stand on', w.mass > 4500 ? 'Above about 13 Jupiters it starts to fuse deuterium.' : 'Worlds this large usually keep deep hydrogen skies over any rock.')
  const T = Math.max(150, bare * (w.d < z[0] ? 3 : 2.9)), hold = (escape * 1000) / Math.sqrt((3 * 8.314 * T) / 0.028) // nitrogen in the thin, hot upper air
  if (!gas) { if (w.air < 0.01) say('strained', 'No air to speak of', 'Liquid water boils away without pressure on it.'); else if (hold < 6) say('no', 'The air escapes', 'Gravity is too weak to hold nitrogen for billions of years.'); else if (hold < 11) say('strained', 'The air leaks', 'It loses air slowly, as Mars did.'); else say('yes', 'It keeps its air', `You need ${escape.toFixed(1)} km/s to leave.`) }
  if (locked) say('strained', 'One side always faces the star', 'Tides have stopped its spin: endless noon on one side, endless night on the other.')
  else if (w.day < 2.2 * Math.sqrt(r ** 3 / w.mass) * 0.64) say('no', 'It spins itself apart', 'At the equator, the spin throws rock outward faster than gravity holds it.')
  if (w.tilt > 54) say('strained', 'Extreme seasons', 'The poles get more sunlight over a year than the equator, with months of day and night.')
  if (w.moon) {
    if (w.moonAt < 2.6) say('no', 'The moon breaks up', 'So close, it is pulled into rings.')
    else if (w.moonAt > hill * 0.49) say('no', 'The star steals the moon', `Moons stay only within about ${(hill * 0.49).toFixed(0)} planet radii here.`)
    else if (locked) say('strained', 'The moon won’t last', 'Around a planet that has stopped spinning, a big moon spirals in.')
    else say('yes', 'The moon holds', `It goes round in ${moonDays < 2 ? `${(moonDays * 24).toFixed(0)} hours` : `${moonDays.toFixed(1)} days`} and raises tides ${tide < 0.1 ? 'too small to notice' : `${tide < 10 ? tide.toFixed(1) : tide.toFixed(0)} times ours`}.`)
  }
  if (w.rings) say(bare > 170 ? 'strained' : 'yes', bare > 170 ? 'Rings of rock, not ice' : 'Rings can last', bare > 170 ? 'Ice would turn to vapour this close, so they would be dark and dusty.' : 'It is cold enough here for bright ice.')
  if (w.twin) { // Holman & Wiegert 1999, for two stars on a mildly oval path
    const e = 0.2, mu = 0.5, far = (0.464 - 0.38 * mu - 0.631 * e + 0.586 * mu * e + 0.15 * e * e - 0.198 * mu * e * e) * w.twin, near = (1.6 + 5.1 * e - 2.22 * e * e + 4.12 * mu - 4.27 * e * mu - 5.09 * mu * mu + 4.61 * e * e * mu * mu) * w.twin
    if (w.d < far) say('yes', 'Two suns, safely', 'The second star stays far enough away to leave the orbit alone.')
    else if (w.d > near) say('yes', 'A sunset with two suns', 'The planet circles both stars at once, like Kepler-16 b.')
    else say('no', 'The two suns throw it out', `With stars ${w.twin} AU apart, orbits last only inside ${far.toFixed(2)} AU or beyond ${near.toFixed(1)} AU.`)
  }
  return { light, heat, starR, life, r, g, escape, year, temp, zone: z, locked, tide, moonDays, verdicts: v }
}
const ORDER: (keyof World)[] = ['star', 'd', 'mass', 'water', 'air', 'tilt', 'day', 'moonAt', 'twin', 'seed']
/** A world as a short piece of a web address, and back. */
export const pack = (w: World) => [...ORDER.map((k) => +Number(w[k]).toPrecision(4)), w.moon ? 1 : 0, w.rings ? 1 : 0, encodeURIComponent(w.name.slice(0, 24))].join('_')
export function unpack(s: string): World | null {
  const p = s.split('_'); if (p.length < 13) return null
  const n = p.slice(0, 12).map(Number); if (n.some((x) => !isFinite(x))) return null
  const lim: [number, number][] = [[0.1, 8], [0.01, 50], [0.02, 5000], [0, 1], [0, 90], [0, 90], [1, 2400], [1.2, 400], [0, 100], [0, 1e6]], c = n.slice(0, 10).map((x, i) => Math.min(lim[i][1], Math.max(lim[i][0], x)))
  let name = 'Shared world'; try { name = decodeURIComponent(p.slice(12).join('_')).slice(0, 24) || name } catch { /* keep the default */ }
  return { star: c[0], d: c[1], mass: c[2], water: c[3], air: c[4], tilt: c[5], day: c[6], moonAt: c[7], twin: c[8], seed: c[9], moon: !!n[10], rings: !!n[11], name }
}
const A = ['Ael', 'Bor', 'Cy', 'Dru', 'Es', 'Fen', 'Gal', 'Hy', 'Ix', 'Kor', 'Lu', 'Mer', 'Ny', 'Or', 'Pra', 'Quo', 'Rha', 'Sol', 'Tal', 'Um', 'Vey', 'Zan'], B = ['ara', 'eth', 'ion', 'ora', 'ys', 'une', 'ake', 'iri', 'os', 'andel', 'ume', 'ista']
export const nameFor = (rnd: () => number) => A[(rnd() * A.length) | 0] + B[(rnd() * B.length) | 0]
/** A world like ours around another star: what planet-hunters hope to find. */
export function cosmicTwin(rnd: () => number): World {
  for (let k = 0; ; k++) {
    const star = 0.62 + 0.55 * rnd(), l = starLight(star), z = zone(l, starHeat(star)), w: World = { name: nameFor(rnd), star, d: z[0] + (z[1] - z[0]) * (0.08 + 0.4 * rnd()), mass: 0.6 + 1.2 * rnd(), water: 0.35 + 0.55 * rnd(), air: 0.6 + 1.6 * rnd(), tilt: 45 * rnd(), day: 14 + 30 * rnd(), moon: rnd() < 0.6, moonAt: 25 + 40 * rnd(), rings: rnd() < 0.25, twin: 0, seed: Math.floor(rnd() * 1e5) }
    if (k > 60 || check(w).verdicts.every((v) => v.ok === 'yes')) return w
  }
}
