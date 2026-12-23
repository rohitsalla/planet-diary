// Messages in the style of the 1974 Arecibo broadcast: a string of bits that is a picture only at the right width.
const PRIMES = [23, 29, 31, 37, 41, 43, 47, 53]
export interface Message { bits: Uint8Array; w: number; h: number; planets: number; home: number; count: number; arms: number }
const put = (b: Uint8Array, w: number, h: number, x: number, y: number) => { if (x >= 0 && x < w && y >= 0 && y < h) b[y * w + x] = 1 }
export function compose(rnd: () => number): Message {
  const w = PRIMES[Math.floor(rnd() * 5)], h = PRIMES[4 + Math.floor(rnd() * 4)], b = new Uint8Array(w * h), planets = 3 + Math.floor(rnd() * 5), home = 1 + Math.floor(rnd() * planets), count = 3 + Math.floor(rnd() * 7), arms = 1 + Math.floor(rnd() * 3), on = (x: number, y: number) => put(b, w, h, Math.round(x), Math.round(y)), mid = (w - 1) / 2
  // 1. counting, one to seven in binary, over a marker line
  for (let n = 1; n <= 7; n++) { for (let k = 0; k < 3; k++) if ((n >> k) & 1) on(1 + (n - 1) * 3, 4 - k); on(1 + (n - 1) * 3, 6) }
  // 2. the sender: a round head, a body and pairs of arms
  const top = 10; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y <= 5 && !(Math.abs(x) === 1 && y === 0)) on(mid + x, top + y)
  for (let y = 3; y < 13; y++) on(mid, top + y)
  for (let a = 0; a < arms; a++) for (let s = 1; s <= 4; s++) { on(mid + s, top + 5 + a * 3 - (s > 2 ? 1 : 0)); on(mid - s, top + 5 + a * 3 - (s > 2 ? 1 : 0)) }
  for (let s = 1; s <= 3; s++) { on(mid + s, top + 12 + s); on(mid - s, top + 12 + s) }
  // 3. their solar system; the home world is raised
  const base = h - 5; for (let y = -2; y <= 2; y++) for (let x = 0; x < 3; x++) if (Math.abs(y) + x < 4) on(x, base + y)
  for (let p = 1; p <= planets; p++) { const x = 3 + p * 2; on(x, base - (p === home ? 2 : 0)); if (p % 3 === 0) on(x, base + 1 - (p === home ? 2 : 0)) }
  // 4. how many of them there are, as a power of ten, in dots down the side
  for (let k = 0; k < count; k++) on(w - 2, 9 + k * 2)
  return { bits: b, w, h, planets, home, count, arms }
}
/** Widths that could work: only two, if the length is a product of two primes. */
export const widths = (n: number) => { const o = []; for (let i = 2; i < n; i++) if (n % i === 0) o.push(i); return o }
