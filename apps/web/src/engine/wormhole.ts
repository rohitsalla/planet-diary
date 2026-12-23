// Light through an Ellis wormhole of throat radius 1: r² = l² + 1, with l negative on the far side.
/** Follow a ray inward from distance `l`, at angle `a` from straight ahead (towards the throat); says which side it ends on and where. */
export function ray(l: number, a: number, h = 0.02): { side: 1 | -1; turn: number } {
  const B = Math.sqrt(l * l + 1) * Math.sin(a); let v = -Math.cos(a) * (l >= 0 ? 1 : -1), x = l, psi = 0
  for (let i = 0; i < 60000 && Math.abs(x) < 200; i++) { const d = h * Math.max(1, Math.abs(x) * 0.4), q = x + v * d * 0.5, w = v + ((B * B * x) / (x * x + 1) ** 2) * d * 0.5; psi += (B / (q * q + 1)) * d; x += w * d; v += ((B * B * q) / (q * q + 1) ** 2) * d }
  return { side: x > 0 ? 1 : -1, turn: psi }
}
/** Angular radius of the mouth, degrees: rays aimed inside it come out on the far side. */
export const mouth = (l: number) => (Math.asin(1 / Math.sqrt(l * l + 1)) * 180) / Math.PI
