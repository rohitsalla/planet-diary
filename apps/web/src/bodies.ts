import type { Body } from './engine/ephemeris'

export interface BodyInfo {
  name: string; color: string; rgb: [number, number, number]; radiusKm: number
  px: number // drawn radius when sizes are enlarged
  target: string // what the position actually refers to
}
const b = (name: string, rgb: [number, number, number], radiusKm: number, px: number, target: string): BodyInfo =>
  ({ name, rgb, color: `rgb(${rgb})`, radiusKm, px, target })

export const BODIES: Record<Body, BodyInfo> = {
  sun: b('Sun', [255, 222, 140], 695700, 15, 'Sun (10)'),
  mercury: b('Mercury', [186, 178, 170], 2439.7, 4, 'Mercury (199)'),
  venus: b('Venus', [244, 228, 188], 6051.8, 6.2, 'Venus (299)'),
  earth: b('Earth', [104, 172, 255], 6371, 6.6, 'Earth (399)'),
  moon: b('Moon', [214, 219, 232], 1737.4, 2.4, 'Moon (301)'),
  mars: b('Mars', [231, 116, 74], 3389.5, 5.2, 'Mars system barycentre (4)'),
  jupiter: b('Jupiter', [222, 184, 142], 69911, 14, 'Jupiter system barycentre (5)'),
  saturn: b('Saturn', [232, 208, 146], 58232, 11.5, 'Saturn system barycentre (6)'),
  uranus: b('Uranus', [158, 224, 226], 25362, 8.4, 'Uranus system barycentre (7)'),
  neptune: b('Neptune', [112, 142, 255], 24622, 8.2, 'Neptune system barycentre (8)'),
  pluto: b('Pluto', [206, 184, 166], 1188.3, 3, 'Pluto system barycentre (9)'),
}
export const ALL = Object.keys(BODIES) as Body[]
export const ORBITING: Body[] = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']
export const MATCHABLE: Body[] = ['moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
export const TURNERS: Body[] = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']
export const theName = (x: Body) => (x === 'sun' || x === 'moon' ? `the ${BODIES[x].name}` : BODIES[x].name)
export const ACCENT = '#ffb454'
